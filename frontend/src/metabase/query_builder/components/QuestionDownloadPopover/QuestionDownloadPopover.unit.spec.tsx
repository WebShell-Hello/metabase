import userEvent from "@testing-library/user-event";

import {
  setupCardQueryDownloadEndpoint,
  setupLastDownloadFormatEndpoints,
} from "__support__/server-mocks";
import { createMockEntitiesState } from "__support__/store";
import { getIcon, renderWithProviders, screen, waitFor } from "__support__/ui";
import { createMockState } from "metabase/redux/store/mocks";
import { getMetadata } from "metabase/selectors/metadata";
import { checkNotNull } from "metabase/utils/types";
import { getChartImageBlob } from "metabase/visualizations/lib/save-chart-image";
import { registerVisualizations } from "metabase/visualizations/register";
import type { Card, Dataset } from "metabase-types/api";
import {
  createMockCard,
  createMockColumn,
  createMockDataset,
  createMockStructuredDatasetQuery,
} from "metabase-types/api/mocks";
import { ORDERS_ID, SAMPLE_DB_ID } from "metabase-types/api/mocks/presets";

import { QuestionDownloadPopover } from "./QuestionDownloadPopover";

jest.mock("metabase/visualizations/lib/save-chart-image", () => ({
  ...jest.requireActual("metabase/visualizations/lib/save-chart-image"),
  getChartImageBlob: jest.fn(),
}));

registerVisualizations();

const TEST_CARD = createMockCard({
  dataset_query: createMockStructuredDatasetQuery({
    database: SAMPLE_DB_ID,
    query: {
      "source-table": ORDERS_ID,
    },
  }),
});

const TEST_RESULT = createMockDataset();

const COPY_RESULT = createMockDataset({
  data: {
    cols: [
      createMockColumn({
        name: "NAME",
        display_name: "Name",
        base_type: "type/Text",
      }),
      createMockColumn({
        name: "TOTAL",
        display_name: "Total",
        base_type: "type/Float",
      }),
    ],
    rows: [["Widget", 10.5]],
  },
});

// jsdom has no ClipboardItem; a stub that keeps its input is enough
class FakeClipboardItem {
  constructor(readonly parts: Record<string, Blob | Promise<Blob>>) {}
}

// jsdom's Blob has no .text()
const readBlob = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });

interface SetupOpts {
  card?: Card;
  result?: Dataset;
}

const setup = ({ card = TEST_CARD, result = TEST_RESULT }: SetupOpts = {}) => {
  const state = createMockState({
    entities: createMockEntitiesState({
      questions: [card],
    }),
  });

  const metadata = getMetadata(state);
  const question = checkNotNull(metadata.question(card.id));

  setupCardQueryDownloadEndpoint(card, "json");

  setupLastDownloadFormatEndpoints();

  renderWithProviders(
    <QuestionDownloadPopover question={question} result={result} />,
  );
};

describe("QuestionDownloadPopover", () => {
  it("should display query export options", async () => {
    setup();

    await userEvent.click(getIcon("download"));

    expect(
      await screen.findByRole("heading", { name: /download/i }),
    ).toBeInTheDocument();
  });

  it("should copy text and html flavors in the selected format and close on success", async () => {
    const write = jest.fn().mockResolvedValue(undefined);
    Object.assign(window, { ClipboardItem: FakeClipboardItem });
    Object.assign(navigator, { clipboard: { write } });

    setup({ result: COPY_RESULT });

    await userEvent.click(getIcon("download"));
    await userEvent.click(await screen.findByTestId("copy-results-button"));

    expect(write).toHaveBeenCalledTimes(1);
    const item: FakeClipboardItem = write.mock.calls[0][0][0];
    expect(await readBlob(await item.parts["text/plain"])).toBe(
      "Name,Total\nWidget,10.5",
    );
    expect(await readBlob(await item.parts["text/html"])).toBe(
      "<table><tbody><tr><td>Name</td><td>Total</td></tr><tr><td>Widget</td><td>10.5</td></tr></tbody></table>",
    );

    await waitFor(() => {
      expect(
        screen.queryByTestId("copy-results-button"),
      ).not.toBeInTheDocument();
    });
  });

  it("should copy the chart image when png is selected", async () => {
    const write = jest.fn().mockResolvedValue(undefined);
    Object.assign(window, { ClipboardItem: FakeClipboardItem });
    Object.assign(navigator, { clipboard: { write } });
    jest
      .mocked(getChartImageBlob)
      .mockResolvedValue(new Blob(["png-bytes"], { type: "image/png" }));

    setup({ card: { ...TEST_CARD, display: "line" } });

    await userEvent.click(getIcon("download"));
    await userEvent.click(await screen.findByLabelText(".png"));
    await userEvent.click(screen.getByTestId("copy-results-button"));

    await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    const item: FakeClipboardItem = write.mock.calls[0][0][0];
    expect(await readBlob(await item.parts["image/png"])).toBe("png-bytes");
  });

  it("should stay open when the copy fails", async () => {
    const write = jest.fn().mockRejectedValue(new Error("denied"));
    Object.assign(window, { ClipboardItem: FakeClipboardItem });
    Object.assign(navigator, { clipboard: { write } });

    setup({ result: COPY_RESULT });

    await userEvent.click(getIcon("download"));
    await userEvent.click(await screen.findByTestId("copy-results-button"));

    expect(write).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("copy-results-button")).toBeInTheDocument();
  });
});
