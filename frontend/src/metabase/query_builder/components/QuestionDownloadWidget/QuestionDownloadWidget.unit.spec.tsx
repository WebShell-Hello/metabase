import userEvent from "@testing-library/user-event";
import fetchMock from "fetch-mock";

import {
  setupCardQueryDownloadEndpoint,
  setupLastDownloadFormatEndpoints,
} from "__support__/server-mocks";
import { mockSettings } from "__support__/settings";
import { createMockEntitiesState } from "__support__/store";
import { renderWithProviders, screen, waitFor } from "__support__/ui";
import { QuestionDownloadWidget } from "metabase/common/components/QuestionDownloadWidget";
import { createMockState } from "metabase/redux/store/mocks";
import { getMetadata } from "metabase/selectors/metadata";
import { checkNotNull } from "metabase/utils/types";
import { registerVisualizations } from "metabase/visualizations/register";
import type { Card, Dataset } from "metabase-types/api";
import {
  createMockCard,
  createMockDataset,
  createMockStructuredDatasetQuery,
} from "metabase-types/api/mocks";
import { ORDERS_ID, SAMPLE_DB_ID } from "metabase-types/api/mocks/presets";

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
  settings?: Record<string, unknown>;
  withCopy?: boolean;
}

const setup = ({
  card = TEST_CARD,
  result = TEST_RESULT,
  settings = { "enable-pivoted-exports": true },
  withCopy = false,
}: SetupOpts = {}) => {
  const onDownload = jest.fn();
  const onCopyResults = jest.fn();

  const state = createMockState({
    entities: createMockEntitiesState({
      questions: [card],
    }),
    settings: mockSettings(settings),
  });

  const metadata = getMetadata(state);
  const question = checkNotNull(metadata.question(card.id));

  setupCardQueryDownloadEndpoint(card, "json");
  setupLastDownloadFormatEndpoints();

  renderWithProviders(
    <QuestionDownloadWidget
      question={question}
      result={result}
      onDownload={onDownload}
      onCopyResults={withCopy ? onCopyResults : undefined}
    />,
    {
      storeInitialState: state,
    },
  );

  return { onDownload, onCopyResults };
};

describe("QuestionDownloadWidget", () => {
  it("should display download options", async () => {
    setup();

    expect(screen.getByText(/csv/)).toBeInTheDocument();
    expect(screen.getByText(/xlsx/)).toBeInTheDocument();
    expect(screen.getByText(/json/)).toBeInTheDocument();
  });

  it("should suggest PNG downloads for compatible visualizations", async () => {
    setup({ card: { ...TEST_CARD, display: "line" } });
    expect(screen.getByText(/png/)).toBeInTheDocument();
  });

  it("should not suggest PNG downloads for incompatible visualizations", async () => {
    setup({ card: { ...TEST_CARD, display: "table" } });
    expect(screen.queryByText(/png/)).not.toBeInTheDocument();
  });

  it("should trigger download on click", async () => {
    const { onDownload } = setup();
    await userEvent.click(screen.getByText(/csv/));
    await userEvent.click(await screen.findByTestId("download-results-button"));
    expect(onDownload).toHaveBeenCalledWith({
      type: "csv",
      enableFormatting: true,
      enablePivot: false,
    });
  });

  it.each(["csv", "json", "xlsx"])(
    "should trigger unformatted download for %s format",
    async (format) => {
      const { onDownload } = setup();

      await userEvent.click(screen.getByLabelText(`.${format}`));
      await userEvent.click(screen.getByLabelText("Keep the data formatted"));
      expect(
        screen.getByText("E.g. 2024-09-06 or 187.50, like in the database"),
      ).toBeInTheDocument();
      expect(
        screen.queryByLabelText("Keep the data pivoted"),
      ).not.toBeInTheDocument();
      await userEvent.click(
        await screen.findByTestId("download-results-button"),
      );

      expect(onDownload).toHaveBeenCalledWith({
        type: format,
        enableFormatting: false,
        enablePivot: false,
      });
    },
  );

  it.each(["csv", "json", "xlsx"])(
    "should trigger formatted download for %s format",
    async (format) => {
      const { onDownload } = setup();

      await userEvent.click(screen.getByLabelText(`.${format}`));
      expect(
        screen.getByText("E.g. September 6, 2024 or $187.50, like in Metabase"),
      ).toBeInTheDocument();
      expect(
        screen.queryByLabelText("Keep the data pivoted"),
      ).not.toBeInTheDocument();
      await userEvent.click(
        await screen.findByTestId("download-results-button"),
      );

      expect(onDownload).toHaveBeenCalledWith({
        type: format,
        enableFormatting: true,
        enablePivot: false,
      });
    },
  );

  it("should not trigger unformatted download for png format", async () => {
    const format = "png";
    const { onDownload } = setup({ card: { ...TEST_CARD, display: "line" } });

    await userEvent.click(screen.getByLabelText(`.${format}`));
    expect(screen.getByLabelText(`Keep the data formatted`)).not.toBeVisible();
    expect(
      screen.queryByLabelText("Keep the data pivoted"),
    ).not.toBeInTheDocument();
    await userEvent.click(await screen.findByTestId("download-results-button"));

    expect(onDownload).toHaveBeenCalledWith({
      type: format,
      enableFormatting: true,
      enablePivot: false,
    });
  });

  it("keeps the formatting checkbox mounted but hidden on png so the popover height stays constant", async () => {
    setup({ card: { ...TEST_CARD, display: "line" } });

    expect(screen.getByLabelText("Keep the data formatted")).toBeVisible();

    await userEvent.click(screen.getByLabelText(".png"));

    expect(
      screen.getByLabelText("Keep the data formatted"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Keep the data formatted")).not.toBeVisible();
  });

  it("keeps the pivot checkbox mounted but hidden on json for pivot questions", async () => {
    setup({ card: { ...TEST_CARD, display: "pivot" } });

    expect(screen.getByLabelText("Keep the data pivoted")).toBeVisible();

    await userEvent.click(screen.getByLabelText(".json"));

    expect(screen.getByLabelText("Keep the data pivoted")).toBeInTheDocument();
    expect(screen.getByLabelText("Keep the data pivoted")).not.toBeVisible();
  });

  it.each(["csv", "xlsx"])(
    "allows configure pivoting for %s format",
    async (format) => {
      const { onDownload } = setup({
        card: {
          ...TEST_CARD,
          display: "pivot",
        },
      });

      await userEvent.click(screen.getByLabelText(`.${format}`));
      await userEvent.click(screen.getByLabelText(`Keep the data formatted`));
      await userEvent.click(
        await screen.findByTestId("download-results-button"),
      );

      expect(onDownload).toHaveBeenCalledWith({
        type: format,
        enableFormatting: false,
        enablePivot: true,
      });
    },
  );

  it("should hide 'Keep the data pivoted' option when enable-pivoted-exports setting is false", async () => {
    setup({
      card: { ...TEST_CARD, display: "pivot" },
      settings: { "enable-pivoted-exports": false },
    });

    await userEvent.click(screen.getByLabelText(".csv"));
    expect(
      screen.queryByLabelText("Keep the data pivoted"),
    ).not.toBeInTheDocument();
  });

  describe("format preference persistence", () => {
    const putCalls = () =>
      fetchMock.callHistory.calls(
        "path:/api/user-key-value/namespace/last_download_format/key/download_format_preference",
        { method: "PUT" },
      );

    it("does not persist when downloading with the format that is already saved", async () => {
      // setup() has the server already storing csv, also the preselected format.
      const { onDownload } = setup();

      await userEvent.click(
        await screen.findByTestId("download-results-button"),
      );

      await waitFor(() => expect(onDownload).toHaveBeenCalled());
      expect(putCalls()).toHaveLength(0);
    });

    it("persists once when downloading with a changed format, even repeatedly", async () => {
      const { onDownload } = setup();

      await userEvent.click(screen.getByLabelText(".json"));
      await userEvent.click(
        await screen.findByTestId("download-results-button"),
      );
      await userEvent.click(screen.getByTestId("download-results-button"));

      await waitFor(() => expect(onDownload).toHaveBeenCalledTimes(2));
      expect(putCalls()).toHaveLength(1);
    });

    it("persists each new format the user exports with", async () => {
      setup();

      await userEvent.click(screen.getByLabelText(".xlsx"));
      await userEvent.click(
        await screen.findByTestId("download-results-button"),
      );
      await waitFor(() => expect(putCalls()).toHaveLength(1));

      await userEvent.click(screen.getByLabelText(".json"));
      await userEvent.click(screen.getByTestId("download-results-button"));

      await waitFor(() => expect(putCalls()).toHaveLength(2));
    });

    it("persists the format on copy the same way as on download", async () => {
      setup({ withCopy: true });

      await userEvent.click(screen.getByLabelText(".xlsx"));
      await userEvent.click(screen.getByTestId("copy-results-button"));

      await waitFor(() => expect(putCalls()).toHaveLength(1));
    });
  });

  it("should not render the copy button without an onCopyResults handler", () => {
    setup();

    expect(screen.queryByTestId("copy-results-button")).not.toBeInTheDocument();
  });

  it("should trigger a formatted copy by default", async () => {
    const { onCopyResults } = setup({ withCopy: true });

    await userEvent.click(screen.getByTestId("copy-results-button"));

    expect(onCopyResults).toHaveBeenCalledWith({
      type: "csv",
      enableFormatting: true,
      enablePivot: false,
    });
  });

  it("should pass the selected format to the copy handler", async () => {
    const { onCopyResults } = setup({ withCopy: true });

    await userEvent.click(screen.getByLabelText(".xlsx"));
    await userEvent.click(screen.getByTestId("copy-results-button"));

    expect(onCopyResults).toHaveBeenCalledWith({
      type: "xlsx",
      enableFormatting: true,
      enablePivot: false,
    });
  });

  it("should copy the chart image when the png format is selected", async () => {
    const { onCopyResults } = setup({
      card: { ...TEST_CARD, display: "line" },
      withCopy: true,
    });

    await userEvent.click(screen.getByLabelText(".png"));
    await userEvent.click(screen.getByTestId("copy-results-button"));

    expect(onCopyResults).toHaveBeenCalledWith({
      type: "png",
      enableFormatting: true,
      enablePivot: false,
    });
  });

  it("should trigger an unformatted copy when formatting is toggled off", async () => {
    const { onCopyResults } = setup({ withCopy: true });

    await userEvent.click(screen.getByLabelText("Keep the data formatted"));
    await userEvent.click(screen.getByTestId("copy-results-button"));

    expect(onCopyResults).toHaveBeenCalledWith({
      type: "csv",
      enableFormatting: false,
      enablePivot: false,
    });
  });

  it("should copy the pivoted layout by default for pivot tables", async () => {
    const { onCopyResults } = setup({
      card: { ...TEST_CARD, display: "pivot" },
      withCopy: true,
    });

    await userEvent.click(screen.getByTestId("copy-results-button"));

    expect(onCopyResults).toHaveBeenCalledWith({
      type: "csv",
      enableFormatting: true,
      enablePivot: true,
    });
  });

  it("should copy flat rows when the pivot toggle is off", async () => {
    const { onCopyResults } = setup({
      card: { ...TEST_CARD, display: "pivot" },
      withCopy: true,
    });

    await userEvent.click(screen.getByLabelText("Keep the data pivoted"));
    await userEvent.click(screen.getByTestId("copy-results-button"));

    expect(onCopyResults).toHaveBeenCalledWith({
      type: "csv",
      enableFormatting: true,
      enablePivot: false,
    });
  });

  it("should show maximum download size text only for xlsx format when results are truncated", async () => {
    const truncatedResult = createMockDataset({
      data: {
        rows: [],
        cols: [],
        rows_truncated: 1000000,
      },
    });

    setup({ result: truncatedResult });

    expect(
      screen.getByText(/maximum download size is 1 million rows/),
    ).not.toBeVisible();

    await userEvent.click(screen.getByLabelText(".xlsx"));
    expect(
      screen.getByText(/maximum download size is 1 million rows/),
    ).toBeVisible();

    await userEvent.click(screen.getByLabelText(".csv"));
    expect(
      screen.getByText(/maximum download size is 1 million rows/),
    ).not.toBeVisible();
  });
});
