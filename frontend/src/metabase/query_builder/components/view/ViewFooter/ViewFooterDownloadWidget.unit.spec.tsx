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

const setup = ({ isShowingRawTable }: { isShowingRawTable: boolean }) => {
  const writeText = jest.fn().mockResolvedValue(undefined);
  Object.assign(navigator, { clipboard: { writeText } });

  const state = createMockState({
    entities: createMockEntitiesState({ questions: [PIVOT_CARD] }),
    settings: mockSettings({ "enable-pivoted-exports": true }),
    qb: createMockQueryBuilderState({
      card: PIVOT_CARD,
      lastRunCard: PIVOT_CARD,
      queryResults: [PIVOT_RESULT],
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

    expect(writeText).toHaveBeenCalledWith(
      [
        "Category\tVendor\tCount",
        "Doohickey\tAlpha\t10",
        "Doohickey\tBeta\t20",
      ].join("\n"),
    );
  });
});
