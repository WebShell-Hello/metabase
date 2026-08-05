import userEvent from "@testing-library/user-event";

import { setupLastDownloadFormatEndpoints } from "__support__/server-mocks";
import { mockSettings } from "__support__/settings";
import { createMockEntitiesState } from "__support__/store";
import { getIcon, renderWithProviders, screen } from "__support__/ui";
import {
  createMockQueryBuilderState,
  createMockQueryBuilderUIControlsState,
  createMockState,
} from "metabase/redux/store/mocks";
import { registerVisualizations } from "metabase/visualizations/register";
import type { Card, Dataset } from "metabase-types/api";
import {
  createMockCard,
  createMockColumn,
  createMockDataset,
  createMockStructuredDatasetQuery,
} from "metabase-types/api/mocks";
import { ORDERS_ID, SAMPLE_DB_ID } from "metabase-types/api/mocks/presets";

import { ViewFooterDownloadWidget } from "./ViewFooterDownloadWidget";

registerVisualizations();

const PIVOT_CARD = createMockCard({
  display: "pivot",
  dataset_query: createMockStructuredDatasetQuery({
    database: SAMPLE_DB_ID,
    query: { "source-table": ORDERS_ID },
  }),
  visualization_settings: {
    "pivot_table.column_split": {
      rows: ["CATEGORY"],
      columns: ["VENDOR"],
      values: ["COUNT"],
    },
    "pivot.show_row_totals": false,
    "pivot.show_column_totals": false,
  },
});

const PIVOT_RESULT = createMockDataset({
  data: {
    cols: [
      createMockColumn({
        name: "CATEGORY",
        display_name: "Category",
        base_type: "type/Text",
        source: "breakout",
      }),
      createMockColumn({
        name: "VENDOR",
        display_name: "Vendor",
        base_type: "type/Text",
        source: "breakout",
      }),
      createMockColumn({
        name: "COUNT",
        display_name: "Count",
        base_type: "type/Integer",
        source: "aggregation",
      }),
      createMockColumn({
        name: "pivot-grouping",
        display_name: "pivot-grouping",
        base_type: "type/Integer",
      }),
    ],
    rows: [
      ["Doohickey", "Alpha", 10, 0],
      ["Doohickey", "Beta", 20, 0],
      [null, "Alpha", 30, 1],
    ],
  },
});

const LINE_CARD = createMockCard({
  display: "line",
  dataset_query: createMockStructuredDatasetQuery({
    database: SAMPLE_DB_ID,
    query: { "source-table": ORDERS_ID },
  }),
});

const setup = ({
  isShowingRawTable,
  card = PIVOT_CARD,
  result = PIVOT_RESULT,
}: {
  isShowingRawTable: boolean;
  card?: Card;
  result?: Dataset;
}) => {
  const writeText = jest.fn().mockResolvedValue(undefined);
  Object.assign(navigator, { clipboard: { writeText } });

  const state = createMockState({
    entities: createMockEntitiesState({ questions: [card] }),
    settings: mockSettings({ "enable-pivoted-exports": true }),
    qb: createMockQueryBuilderState({
      card,
      lastRunCard: card,
      queryResults: [result],
      uiControls: createMockQueryBuilderUIControlsState({ isShowingRawTable }),
    }),
  });

  setupLastDownloadFormatEndpoints();

  renderWithProviders(<ViewFooterDownloadWidget />, {
    storeInitialState: state,
  });

  return { writeText };
};

describe("ViewFooterDownloadWidget", () => {
  it("offers pivoted copy when the pivot visualization is shown", async () => {
    setup({ isShowingRawTable: false });

    await userEvent.click(getIcon("download"));

    expect(
      await screen.findByLabelText("Keep the data pivoted"),
    ).toBeInTheDocument();
  });

  it("copies the flat table when the raw data view is shown", async () => {
    const { writeText } = setup({ isShowingRawTable: true });

    await userEvent.click(getIcon("download"));

    expect(
      await screen.findByTestId("copy-results-button"),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Keep the data pivoted"),
    ).not.toBeInTheDocument();

    await userEvent.click(screen.getByTestId("copy-results-button"));

    // jsdom has no ClipboardItem, so this exercises the writeText fallback
    expect(writeText).toHaveBeenCalledWith(
      ["Category,Vendor,Count", "Doohickey,Alpha,10", "Doohickey,Beta,20"].join(
        "\n",
      ),
    );
  });

  it("offers png for the chart view", async () => {
    setup({ isShowingRawTable: false, card: LINE_CARD });

    await userEvent.click(getIcon("download"));

    expect(await screen.findByText(/csv/)).toBeInTheDocument();
    expect(screen.getByText(/png/)).toBeInTheDocument();
  });

  it("derives download formats from the rendered raw table", async () => {
    setup({ isShowingRawTable: true, card: LINE_CARD });

    await userEvent.click(getIcon("download"));

    expect(await screen.findByText(/csv/)).toBeInTheDocument();
    expect(screen.getByText(/xlsx/)).toBeInTheDocument();
    expect(screen.getByText(/json/)).toBeInTheDocument();
    expect(screen.queryByText(/png/)).not.toBeInTheDocument();
  });
});
