import type { ContentTranslationFunction } from "metabase/content-translation/types";
import { registerVisualizations } from "metabase/visualizations/register";
import {
  createMockCard,
  createMockColumn,
  createMockDatasetData,
} from "metabase-types/api/mocks";

import { getResultsClipboardText } from "./results-clipboard";

registerVisualizations();

const NAME_COLUMN = createMockColumn({
  name: "NAME",
  display_name: "Name",
  base_type: "type/Text",
});

const TOTAL_COLUMN = createMockColumn({
  name: "TOTAL",
  display_name: "Total",
  base_type: "type/Float",
});

const TEST_CARD = createMockCard({ display: "table" });

const TEST_DATA = createMockDatasetData({
  cols: [NAME_COLUMN, TOTAL_COLUMN],
  rows: [
    ["Widget", 1234.5],
    ["Gadget", 3],
  ],
});

describe("getResultsClipboardText", () => {
  it("serializes headers and formatted rows as tab-separated values", () => {
    const { text, rowCount } = getResultsClipboardText({
      card: TEST_CARD,
      data: TEST_DATA,
      formatted: true,
    });

    expect(text).toBe("Name\tTotal\nWidget\t1,234.5\nGadget\t3");
    expect(rowCount).toBe(2);
  });

  it("serializes raw values when formatting is disabled", () => {
    const { text } = getResultsClipboardText({
      card: TEST_CARD,
      data: TEST_DATA,
      formatted: false,
    });

    expect(text).toBe("Name\tTotal\nWidget\t1234.5\nGadget\t3");
  });

  it("serializes only the header row when there are no rows", () => {
    const { text, rowCount } = getResultsClipboardText({
      card: TEST_CARD,
      data: createMockDatasetData({
        cols: [NAME_COLUMN, TOTAL_COLUMN],
        rows: [],
      }),
      formatted: true,
    });

    expect(text).toBe("Name\tTotal");
    expect(rowCount).toBe(0);
  });

  it("serializes null cells as empty strings when formatted and as 'null' when raw", () => {
    const data = createMockDatasetData({
      cols: [NAME_COLUMN, TOTAL_COLUMN],
      rows: [["Widget", null]],
    });

    const formatted = getResultsClipboardText({
      card: TEST_CARD,
      data,
      formatted: true,
    });
    expect(formatted.text).toBe("Name\tTotal\nWidget\t");

    const raw = getResultsClipboardText({
      card: TEST_CARD,
      data,
      formatted: false,
    });
    expect(raw.text).toBe("Name\tTotal\nWidget\tnull");
  });

  it("applies column formatting settings only when formatted", () => {
    const card = createMockCard({
      display: "table",
      visualization_settings: {
        column_settings: {
          '["name","TOTAL"]': { number_style: "percent" },
        },
      },
    });
    const data = createMockDatasetData({
      cols: [NAME_COLUMN, TOTAL_COLUMN],
      rows: [["Widget", 0.5]],
    });

    const formatted = getResultsClipboardText({ card, data, formatted: true });
    expect(formatted.text).toBe("Name\tTotal\nWidget\t50%");

    const raw = getResultsClipboardText({ card, data, formatted: false });
    expect(raw.text).toBe("Name\tTotal\nWidget\t0.5");
  });

  it("uses renamed column titles in the header row", () => {
    const card = createMockCard({
      display: "table",
      visualization_settings: {
        column_settings: {
          '["name","TOTAL"]': { column_title: "Revenue" },
        },
      },
    });

    const { text } = getResultsClipboardText({
      card,
      data: TEST_DATA,
      formatted: true,
    });

    expect(text).toBe("Name\tRevenue\nWidget\t1,234.5\nGadget\t3");
  });

  it("respects column visibility and order from table.columns settings", () => {
    const card = createMockCard({
      display: "table",
      visualization_settings: {
        "table.columns": [
          { name: "TOTAL", enabled: true },
          { name: "NAME", enabled: false },
        ],
      },
    });

    const { text } = getResultsClipboardText({
      card,
      data: TEST_DATA,
      formatted: true,
    });

    expect(text).toBe("Total\n1,234.5\n3");
  });

  it("quotes cells containing tabs, newlines, or quotes", () => {
    const data = createMockDatasetData({
      cols: [NAME_COLUMN, TOTAL_COLUMN],
      rows: [
        ["multi\nline", 1],
        ["tab\there", 2],
        ['say "hi"', 3],
      ],
    });

    const { text } = getResultsClipboardText({
      card: TEST_CARD,
      data,
      formatted: true,
    });

    expect(text).toBe(
      [
        "Name\tTotal",
        '"multi\nline"\t1',
        '"tab\there"\t2',
        '"say ""hi"""\t3',
      ].join("\n"),
    );
  });

  it("serializes the pivoted layout when table.pivot is enabled", () => {
    const card = createMockCard({
      display: "table",
      visualization_settings: {
        "table.pivot": true,
        "table.pivot_column": "VENDOR",
        "table.cell_column": "COUNT",
      },
    });
    const data = createMockDatasetData({
      cols: [
        createMockColumn({
          name: "CATEGORY",
          display_name: "Category",
          base_type: "type/Text",
        }),
        createMockColumn({
          name: "VENDOR",
          display_name: "Vendor",
          base_type: "type/Text",
        }),
        createMockColumn({
          name: "COUNT",
          display_name: "Count",
          base_type: "type/Integer",
        }),
      ],
      rows: [
        ["Doohickey", "Alpha", 10],
        ["Doohickey", "Beta", 20],
        ["Gizmo", "Alpha", 30],
      ],
    });

    const { text, rowCount } = getResultsClipboardText({
      card,
      data,
      formatted: true,
    });

    expect(text).toBe(
      ["Category\tAlpha\tBeta", "Doohickey\t10\t20", "Gizmo\t30\t"].join("\n"),
    );
    expect(rowCount).toBe(2);
  });

  it("copies remapped columns as displayed, without the helper column", () => {
    const data = createMockDatasetData({
      cols: [
        createMockColumn({
          name: "PRODUCT_ID",
          display_name: "Product ID",
          base_type: "type/Integer",
          remapped_to: "PRODUCT_NAME",
        }),
        createMockColumn({
          name: "PRODUCT_NAME",
          display_name: "Product Name",
          base_type: "type/Text",
          remapped_from: "PRODUCT_ID",
        }),
        TOTAL_COLUMN,
      ],
      rows: [
        [1, "Awesome Bronze Plate", 99.5],
        [2, "Mediocre Wool Toucan", 42],
      ],
    });

    const formatted = getResultsClipboardText({
      card: TEST_CARD,
      data,
      formatted: true,
    });
    expect(formatted.text).toBe(
      [
        "Product Name\tTotal",
        "Awesome Bronze Plate\t99.5",
        "Mediocre Wool Toucan\t42",
      ].join("\n"),
    );

    const raw = getResultsClipboardText({
      card: TEST_CARD,
      data,
      formatted: false,
    });
    expect(raw.text).toBe(
      ["Product Name\tTotal", "1\t99.5", "2\t42"].join("\n"),
    );
  });

  it("follows the auto-pivot default for aggregated questions", () => {
    const card = createMockCard({ display: "table" });
    const data = createMockDatasetData({
      cols: [
        createMockColumn({
          name: "CATEGORY",
          display_name: "Category",
          base_type: "type/Text",
          source: "breakout",
        }),
        createMockColumn({
          name: "QUARTER",
          display_name: "Quarter",
          base_type: "type/Date",
          source: "breakout",
        }),
        createMockColumn({
          name: "COUNT",
          display_name: "Count",
          base_type: "type/Integer",
          semantic_type: "type/Quantity",
          source: "aggregation",
        }),
      ],
      rows: [
        ["Doohickey", "2025-04-01", 15],
        ["Doohickey", "2025-07-01", 51],
        ["Doohickey", "2025-10-01", 111],
        ["Gadget", "2025-04-01", 15],
        ["Gadget", "2025-07-01", 57],
      ],
    });

    const { text } = getResultsClipboardText({ card, data, formatted: true });

    expect(text).toBe(
      [
        "Quarter\tDoohickey\tGadget",
        "April 1, 2025\t15\t15",
        "July 1, 2025\t51\t57",
        "October 1, 2025\t111\t",
      ].join("\n"),
    );
  });

  describe("pivot table display", () => {
    const PIVOT_CARD = createMockCard({
      display: "pivot",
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

    const PIVOT_DATA = createMockDatasetData({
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
        ["Gizmo", "Alpha", 30, 0],
        [null, "Alpha", 40, 1],
      ],
    });

    it("serializes the rendered grid when copying pivoted", () => {
      const { text, rowCount } = getResultsClipboardText({
        card: PIVOT_CARD,
        data: PIVOT_DATA,
        formatted: true,
        pivoted: true,
      });

      expect(text).toBe(
        ["Category\tAlpha\tBeta", "Doohickey\t10\t20", "Gizmo\t30\t"].join(
          "\n",
        ),
      );
      expect(rowCount).toBe(2);
    });

    it("content-translates top headers and dimension titles like the renderer", () => {
      const shout: ContentTranslationFunction = (value) =>
        typeof value === "string" ? value.toUpperCase() : value;

      const { text } = getResultsClipboardText({
        card: PIVOT_CARD,
        data: PIVOT_DATA,
        formatted: true,
        pivoted: true,
        translate: shout,
      });

      expect(text).toBe(
        ["CATEGORY\tALPHA\tBETA", "Doohickey\t10\t20", "Gizmo\t30\t"].join(
          "\n",
        ),
      );
    });

    it("serializes flat base rows without the pivot-grouping column when not pivoted", () => {
      const { text, rowCount } = getResultsClipboardText({
        card: PIVOT_CARD,
        data: PIVOT_DATA,
        formatted: true,
        pivoted: false,
      });

      expect(text).toBe(
        [
          "Category\tVendor\tCount",
          "Doohickey\tAlpha\t10",
          "Doohickey\tBeta\t20",
          "Gizmo\tAlpha\t30",
        ].join("\n"),
      );
      expect(rowCount).toBe(3);
    });
  });

  it("serializes all columns for non-table displays", () => {
    const card = createMockCard({ display: "line" });

    const { text } = getResultsClipboardText({
      card,
      data: TEST_DATA,
      formatted: true,
    });

    expect(text).toBe("Name\tTotal\nWidget\t1,234.5\nGadget\t3");
  });
});
