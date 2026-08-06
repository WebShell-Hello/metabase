import type { TableExportFormat } from "metabase/common/types/export";
import type { ContentTranslationFunction } from "metabase/content-translation/types";
import { registerVisualizations } from "metabase/visualizations/register";
import type {
  Card,
  DatasetData,
  VisualizationSettings,
} from "metabase-types/api";
import {
  createMockCard,
  createMockColumn,
  createMockDatasetData,
} from "metabase-types/api/mocks";

import { getResultsClipboardContent } from "./results-clipboard";

registerVisualizations();

const identity: ContentTranslationFunction = (value) => value;

const NAME = createMockColumn({
  name: "NAME",
  display_name: "Name",
  base_type: "type/Text",
});

const TOTAL = createMockColumn({
  name: "TOTAL",
  display_name: "Total",
  base_type: "type/Float",
});

const CATEGORY = createMockColumn({
  name: "CATEGORY",
  display_name: "Category",
  base_type: "type/Text",
  source: "breakout",
});

const VENDOR = createMockColumn({
  name: "VENDOR",
  display_name: "Vendor",
  base_type: "type/Text",
  source: "breakout",
});

const COUNT = createMockColumn({
  name: "COUNT",
  display_name: "Count",
  base_type: "type/Integer",
  source: "aggregation",
});

const TOTAL_AGG = createMockColumn({
  name: "TOTAL",
  display_name: "Total",
  base_type: "type/Float",
  source: "aggregation",
});

const PIVOT_GROUPING = createMockColumn({
  name: "pivot-grouping",
  display_name: "pivot-grouping",
  base_type: "type/Integer",
});

const tableCard = (visualization_settings: VisualizationSettings = {}) =>
  createMockCard({ display: "table", visualization_settings });

const TEST_DATA = createMockDatasetData({
  cols: [NAME, TOTAL],
  rows: [
    ["Widget", 1234.5],
    ["Gadget", 3],
  ],
});

interface CopyOpts {
  card?: Card;
  data?: DatasetData;
  format?: TableExportFormat;
  formatted?: boolean;
  pivoted?: boolean;
  translate?: ContentTranslationFunction;
}

const copy = ({
  card = tableCard(),
  data = TEST_DATA,
  format = "xlsx",
  formatted = true,
  pivoted = false,
  translate = identity,
}: CopyOpts = {}) =>
  getResultsClipboardContent({
    card,
    data,
    format,
    formatted,
    pivoted,
    translate,
  });

describe("getResultsClipboardContent", () => {
  it("serializes headers and rows as tab-separated values for xlsx, formatted or raw", () => {
    const formatted = copy();
    expect(formatted.text).toBe("Name\tTotal\nWidget\t1,234.5\nGadget\t3");
    expect(formatted.rowCount).toBe(2);

    const raw = copy({ formatted: false });
    expect(raw.text).toBe("Name\tTotal\nWidget\t1234.5\nGadget\t3");
  });

  it("serializes comma-separated values for csv, quoting cells containing commas", () => {
    const data = createMockDatasetData({
      cols: [NAME, TOTAL],
      rows: [["Widget, deluxe", 1234.5]],
    });

    const formatted = copy({ data, format: "csv" });
    expect(formatted.text).toBe('Name,Total\n"Widget, deluxe","1,234.5"');

    const raw = copy({ data, format: "csv", formatted: false });
    expect(raw.text).toBe('Name,Total\n"Widget, deluxe",1234.5');
  });

  it("serializes json objects keyed by column title, formatted strings or raw values", () => {
    const formatted = copy({ format: "json" });
    expect(JSON.parse(formatted.text)).toEqual([
      { Name: "Widget", Total: "1,234.5" },
      { Name: "Gadget", Total: "3" },
    ]);
    expect(formatted.html).toBeUndefined();

    const raw = copy({ format: "json", formatted: false });
    expect(JSON.parse(raw.text)).toEqual([
      { Name: "Widget", Total: 1234.5 },
      { Name: "Gadget", Total: 3 },
    ]);
  });

  it("attaches an html table flavor for csv and xlsx so spreadsheets paste a grid", () => {
    const expected =
      "<table><tbody>" +
      "<tr><td>Name</td><td>Total</td></tr>" +
      "<tr><td>Widget</td><td>1,234.5</td></tr>" +
      "<tr><td>Gadget</td><td>3</td></tr>" +
      "</tbody></table>";

    expect(copy().html).toBe(expected);
    expect(copy({ format: "csv" }).html).toBe(expected);
  });

  it("escapes html in the html flavor", () => {
    const data = createMockDatasetData({
      cols: [NAME, TOTAL],
      rows: [["<b>bold & brash</b>", 1]],
    });

    expect(copy({ data }).html).toContain(
      "<td>&lt;b&gt;bold &amp; brash&lt;/b&gt;</td>",
    );
  });

  it("serializes only the header row when there are no rows", () => {
    const { text, rowCount } = copy({
      data: createMockDatasetData({ cols: [NAME, TOTAL], rows: [] }),
    });

    expect(text).toBe("Name\tTotal");
    expect(rowCount).toBe(0);
  });

  it("serializes null cells as empty strings when formatted and as 'null' when raw", () => {
    const data = createMockDatasetData({
      cols: [NAME, TOTAL],
      rows: [["Widget", null]],
    });

    expect(copy({ data }).text).toBe("Name\tTotal\nWidget\t");
    expect(copy({ data, formatted: false }).text).toBe(
      "Name\tTotal\nWidget\tnull",
    );
  });

  it("applies column formatting settings only when formatted", () => {
    const card = tableCard({
      column_settings: { '["name","TOTAL"]': { number_style: "percent" } },
    });
    const data = createMockDatasetData({
      cols: [NAME, TOTAL],
      rows: [["Widget", 0.5]],
    });

    expect(copy({ card, data }).text).toBe("Name\tTotal\nWidget\t50%");
    expect(copy({ card, data, formatted: false }).text).toBe(
      "Name\tTotal\nWidget\t0.5",
    );
  });

  it("uses renamed column titles in the header row", () => {
    const card = tableCard({
      column_settings: { '["name","TOTAL"]': { column_title: "Revenue" } },
    });

    expect(copy({ card }).text).toBe(
      "Name\tRevenue\nWidget\t1,234.5\nGadget\t3",
    );
  });

  it("respects column visibility and order from table.columns settings", () => {
    const card = tableCard({
      "table.columns": [
        { name: "TOTAL", enabled: true },
        { name: "NAME", enabled: false },
      ],
    });

    expect(copy({ card }).text).toBe("Total\n1,234.5\n3");
  });

  it("quotes cells containing tabs, newlines, or quotes", () => {
    const data = createMockDatasetData({
      cols: [NAME, TOTAL],
      rows: [
        ["multi\nline", 1],
        ["tab\there", 2],
        ['say "hi"', 3],
      ],
    });

    expect(copy({ data }).text).toBe(
      [
        "Name\tTotal",
        '"multi\nline"\t1',
        '"tab\there"\t2',
        '"say ""hi"""\t3',
      ].join("\n"),
    );
  });

  it("serializes the pivoted layout when table.pivot is enabled", () => {
    const card = tableCard({
      "table.pivot": true,
      "table.pivot_column": "VENDOR",
      "table.cell_column": "COUNT",
    });
    const data = createMockDatasetData({
      cols: [CATEGORY, VENDOR, COUNT],
      rows: [
        ["Doohickey", "Alpha", 10],
        ["Doohickey", "Beta", 20],
        ["Gizmo", "Alpha", 30],
      ],
    });

    const { text, rowCount } = copy({ card, data });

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
        TOTAL,
      ],
      rows: [
        [1, "Awesome Bronze Plate", 99.5],
        [2, "Mediocre Wool Toucan", 42],
      ],
    });

    expect(copy({ data }).text).toBe(
      [
        "Product Name\tTotal",
        "Awesome Bronze Plate\t99.5",
        "Mediocre Wool Toucan\t42",
      ].join("\n"),
    );
    expect(copy({ data, formatted: false }).text).toBe(
      ["Product Name\tTotal", "1\t99.5", "2\t42"].join("\n"),
    );
  });

  it("follows the auto-pivot default for aggregated questions", () => {
    const data = createMockDatasetData({
      cols: [
        CATEGORY,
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

    expect(copy({ data }).text).toBe(
      [
        "Quarter\tDoohickey\tGadget",
        "April 1, 2025\t15\t15",
        "July 1, 2025\t51\t57",
        "October 1, 2025\t111\t",
      ].join("\n"),
    );
  });

  it("serializes all columns for non-table displays", () => {
    const card = createMockCard({ display: "line" });

    expect(copy({ card }).text).toBe("Name\tTotal\nWidget\t1,234.5\nGadget\t3");
  });

  it("renders custom click-behavior link text like the table does", () => {
    const card = tableCard({
      column_settings: {
        '["name","NAME"]': {
          click_behavior: {
            type: "link",
            linkType: "url",
            linkTemplate: "https://example.com/{{NAME}}",
            linkTextTemplate: "open {{NAME}}",
          },
        },
      },
    });

    expect(copy({ card }).text).toBe(
      "Name\tTotal\nopen Widget\t1,234.5\nopen Gadget\t3",
    );
    expect(copy({ card, formatted: false }).text).toBe(
      "Name\tTotal\nWidget\t1234.5\nGadget\t3",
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
      cols: [CATEGORY, VENDOR, COUNT, PIVOT_GROUPING],
      rows: [
        ["Doohickey", "Alpha", 10, 0],
        ["Doohickey", "Beta", 20, 0],
        ["Gizmo", "Alpha", 30, 0],
        [null, "Alpha", 40, 1],
      ],
    });

    const copyPivot = (opts: CopyOpts = {}) =>
      copy({ card: PIVOT_CARD, data: PIVOT_DATA, pivoted: true, ...opts });

    it("serializes the rendered grid when copying pivoted", () => {
      const { text, rowCount } = copyPivot();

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

      expect(copyPivot({ translate: shout }).text).toBe(
        ["CATEGORY\tALPHA\tBETA", "Doohickey\t10\t20", "Gizmo\t30\t"].join(
          "\n",
        ),
      );
    });

    it("serializes flat base rows without the pivot-grouping column when not pivoted", () => {
      const { text, rowCount } = copyPivot({ pivoted: false });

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

    it("filters subtotal rows even when the grouping values are string-typed", () => {
      const data = createMockDatasetData({
        cols: [CATEGORY, VENDOR, COUNT, PIVOT_GROUPING],
        rows: [
          ["Doohickey", "Alpha", 10, "0"],
          [null, "Alpha", 40, "1"],
        ],
      });

      expect(copyPivot({ data, pivoted: false }).text).toBe(
        ["Category\tVendor\tCount", "Doohickey\tAlpha\t10"].join("\n"),
      );
    });

    it("serializes flat json even when pivoted, matching json downloads", () => {
      expect(JSON.parse(copyPivot({ format: "json" }).text)).toEqual([
        { Category: "Doohickey", Vendor: "Alpha", Count: "10" },
        { Category: "Doohickey", Vendor: "Beta", Count: "20" },
        { Category: "Gizmo", Vendor: "Alpha", Count: "30" },
      ]);
    });

    it("copies raw grid values when formatting is off", () => {
      const card = createMockCard({
        display: "pivot",
        visualization_settings: {
          "pivot_table.column_split": {
            rows: ["CATEGORY"],
            columns: ["VENDOR"],
            values: ["TOTAL"],
          },
          "pivot.show_row_totals": false,
          "pivot.show_column_totals": false,
        },
      });
      const data = createMockDatasetData({
        cols: [CATEGORY, VENDOR, TOTAL_AGG, PIVOT_GROUPING],
        rows: [
          ["Doohickey", "Alpha", 1234.5, 0],
          ["Gizmo", "Alpha", 6789.1, 0],
        ],
      });

      expect(copy({ card, data, pivoted: true }).text).toBe(
        ["Category\tAlpha", "Doohickey\t1,234.5", "Gizmo\t6,789.1"].join("\n"),
      );
      expect(copy({ card, data, pivoted: true, formatted: false }).text).toBe(
        ["Category\tAlpha", "Doohickey\t1234.5", "Gizmo\t6789.1"].join("\n"),
      );
    });

    it("serializes multi-measure grids with subtotal and grand-total rows", () => {
      const card = createMockCard({
        display: "pivot",
        visualization_settings: {
          "pivot_table.column_split": {
            rows: ["CATEGORY"],
            columns: ["VENDOR"],
            values: ["COUNT", "TOTAL"],
          },
        },
      });
      const data = createMockDatasetData({
        cols: [CATEGORY, VENDOR, COUNT, TOTAL_AGG, PIVOT_GROUPING],
        rows: [
          ["Doohickey", "Alpha", 10, 100.5, 0],
          ["Doohickey", "Beta", 20, 200.5, 0],
          ["Gizmo", "Alpha", 30, 300.5, 0],
          ["Doohickey", null, 30, 301, 2],
          ["Gizmo", null, 30, 300.5, 2],
          [null, "Alpha", 40, 401, 1],
          [null, "Beta", 20, 200.5, 1],
          [null, null, 60, 601.5, 3],
        ],
      });

      const { text, rowCount } = copy({ card, data, pivoted: true });

      expect(text).toBe(
        [
          "\tAlpha\t\tBeta\t\tRow totals\t",
          "Category\tCount\tTotal\tCount\tTotal\tCount\tTotal",
          "Doohickey\t10\t100.5\t20\t200.5\t30\t301",
          "Gizmo\t30\t300.5\t\t\t30\t300.5",
          "Grand totals\t40\t401\t20\t200.5\t60\t601.5",
        ].join("\n"),
      );
      expect(rowCount).toBe(3);
    });
  });
});
