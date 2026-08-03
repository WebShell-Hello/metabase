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

  it("should copy results to the clipboard as tab-separated values", async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    setup({
      result: createMockDataset({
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
      }),
    });

    await userEvent.click(getIcon("download"));
    await userEvent.click(await screen.findByTestId("copy-results-button"));

    expect(writeText).toHaveBeenCalledWith("Name\tTotal\nWidget\t10.5");

    await waitFor(() => {
      expect(
        screen.queryByTestId("copy-results-button"),
      ).not.toBeInTheDocument();
    });
  });
});
