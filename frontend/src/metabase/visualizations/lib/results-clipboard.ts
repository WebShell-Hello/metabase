import type { TableExportFormat } from "metabase/common/types/export";
import type { ContentTranslationFunction } from "metabase/content-translation/types";
import {
  type ClipboardDelimiter,
  formatCellValueForCopy,
  serializeDelimited,
} from "metabase/data-grid/utils/formatting";
import { extractRemappedColumns } from "metabase/visualizations";
import * as DataGrid from "metabase/visualizations/lib/data_grid";
import { createPlainCellFormatter } from "metabase/visualizations/lib/formatting";
import { isPivotDetailRow } from "metabase/visualizations/lib/no-results";
import {
  getTitleForColumn,
  isPivoted,
} from "metabase/visualizations/lib/settings/column";
import { getComputedSettingsForSeries } from "metabase/visualizations/lib/settings/visualization";
import {
  getTableCellClickedObject,
  getTableClickedObjectRowData,
} from "metabase/visualizations/lib/table";
import { getVisibleTableData } from "metabase/visualizations/lib/visible-table-data";
import type { ComputedVisualizationSettings } from "metabase/visualizations/types";
import {
  getTopHeaderRowIndex,
  getTopHeaderRowsCount,
} from "metabase/visualizations/visualizations/PivotTable/utils";
import type {
  Card,
  DatasetColumn,
  DatasetData,
  RawSeries,
  RowValue,
} from "metabase-types/api";

interface ResultsClipboardParams {
  card: Card;
  data: DatasetData;
  format: TableExportFormat;
  formatted: boolean;
  pivoted?: boolean;
  translate: ContentTranslationFunction;
}

interface ResultsClipboardContent {
  text: string;
  html?: string;
  rowCount: number;
}

export function getResultsClipboardContent({
  card,
  data,
  format,
  formatted,
  pivoted = false,
  translate,
}: ResultsClipboardParams): ResultsClipboardContent {
  // The rendered table works on remapping-extracted data, so the copy must too.
  const series: RawSeries = [{ card, data: extractRemappedColumns(data) }];
  const settings = getComputedSettingsForSeries(series);

  if (pivoted && format !== "json" && card.display === "pivot") {
    const grid = getPivotGrid(series, settings, formatted, translate);
    if (grid) {
      return {
        ...serializeLines(grid.lines, format),
        rowCount: grid.bodyRowCount,
      };
    }
  }

  const [{ data: remappedData }] = series;
  const flatSeries: RawSeries = [
    { card, data: flattenPivotGroupedData(remappedData) },
  ];
  const visibleData = getVisibleTableData({ series: flatSeries, settings });
  const { cols, rows } = visibleData;
  const isClassicPivot = isPivoted(flatSeries, settings);

  const headers = cols.map((col) =>
    String(translate(getTitleForColumn(col, series, settings))),
  );
  const formatters = cols.map((col, columnIndex) =>
    createPlainCellFormatter({
      columnSettings: settings.column?.(col),
      translate,
      getClicked: (rowIndex) =>
        getTableCellClickedObject(
          visibleData,
          settings,
          rowIndex,
          columnIndex,
          isClassicPivot,
          getTableClickedObjectRowData(
            flatSeries,
            rowIndex,
            columnIndex,
            isClassicPivot,
            visibleData,
          ),
        ),
    }),
  );
  const getCellText = (
    value: RowValue,
    rowIndex: number,
    columnIndex: number,
  ) =>
    formatCellValueForCopy(
      value,
      formatted ? formatters[columnIndex] : undefined,
      rowIndex,
      cols[columnIndex].name,
    );

  if (format === "json") {
    const jsonRows = rows.map((row, rowIndex) =>
      Object.fromEntries(
        row.map((value, columnIndex) => [
          headers[columnIndex],
          formatted ? getCellText(value, rowIndex, columnIndex) : value,
        ]),
      ),
    );
    return { text: JSON.stringify(jsonRows, null, 2), rowCount: rows.length };
  }

  const lines = [
    headers,
    ...rows.map((row, rowIndex) =>
      row.map((value, columnIndex) =>
        getCellText(value, rowIndex, columnIndex),
      ),
    ),
  ];
  return { ...serializeLines(lines, format), rowCount: rows.length };
}

const EXPORT_DELIMITERS: Record<"csv" | "xlsx", ClipboardDelimiter> = {
  csv: ",",
  xlsx: "\t",
};

function serializeLines(lines: string[][], format: "csv" | "xlsx") {
  return {
    text: serializeDelimited(lines, EXPORT_DELIMITERS[format]),
    html: serializeHtmlTable(lines),
  };
}

function serializeHtmlTable(lines: string[][]): string {
  const rows = lines
    .map(
      (cells) =>
        `<tr>${cells.map((cell) => `<td>${escapeHtmlCell(cell)}</td>`).join("")}</tr>`,
    )
    .join("");
  return `<table><tbody>${rows}</tbody></table>`;
}

function escapeHtmlCell(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\n", "<br>");
}

interface PivotGridItem {
  depth: number;
  maxDepthBelow: number;
  offset: number;
  value: string | null;
  rawValue?: RowValue;
  isSubtotal?: boolean;
  isGrandTotal?: boolean;
}

interface MultiLevelPivotResult {
  topHeaderItems: PivotGridItem[];
  leftHeaderItems: PivotGridItem[];
  rowCount: number;
  columnCount: number;
  rowIndexes: number[];
  columnIndexes: number[];
  valueIndexes: number[];
  columnsWithoutPivotGroup: DatasetColumn[];
  getRowSection: (
    columnIndex: number,
    rowIndex: number,
  ) => Pick<PivotGridItem, "value" | "rawValue">[];
}

// The grid the pivot table renders, subtotal and grand-total rows included.
// Values come out of multiLevelPivot formatted, with the raw value alongside
// for unformatted copies; content translation applies where the renderer
// applies it (top header values and row-dimension titles).
function getPivotGrid(
  series: RawSeries,
  settings: ComputedVisualizationSettings,
  formatted: boolean,
  translate: ContentTranslationFunction,
): { lines: string[][]; bodyRowCount: number } | null {
  const [{ data }] = series;
  const pivoted: MultiLevelPivotResult | null = DataGrid.multiLevelPivot(
    data,
    settings,
  );
  if (!pivoted) {
    return null;
  }

  const getItemText = (item: Pick<PivotGridItem, "value" | "rawValue">) =>
    formatted || item.rawValue === undefined
      ? (item.value ?? "")
      : formatCellValueForCopy(item.rawValue);

  // Subtotal and grand-total labels ("Totals for X") have no raw form.
  const getHeaderItemText = (item: PivotGridItem) =>
    item.isSubtotal || item.isGrandTotal
      ? (item.value ?? "")
      : getItemText(item);

  const {
    topHeaderItems,
    leftHeaderItems,
    rowCount,
    columnCount,
    rowIndexes,
    columnIndexes,
    valueIndexes,
    columnsWithoutPivotGroup,
    getRowSection,
  } = pivoted;

  const topRowCount = getTopHeaderRowsCount(columnIndexes, valueIndexes);
  const leftColumnCount = rowIndexes.length;
  const bodyColumnCount = columnCount * valueIndexes.length;

  const headerLines = Array.from({ length: topRowCount }, () =>
    new Array<string>(leftColumnCount + bodyColumnCount).fill(""),
  );
  for (const item of topHeaderItems) {
    const lineIndex = getTopHeaderRowIndex(item, topRowCount);
    headerLines[lineIndex][leftColumnCount + item.offset] = formatted
      ? String(translate(item.value ?? ""))
      : getHeaderItemText(item);
  }
  rowIndexes.forEach((columnIndex, position) => {
    headerLines[topRowCount - 1][position] = String(
      translate(
        getTitleForColumn(
          columnsWithoutPivotGroup[columnIndex],
          series,
          settings,
        ),
      ),
    );
  });

  const bodyLines: string[][] = [];
  for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
    const line = new Array<string>(leftColumnCount).fill("");
    for (let columnIndex = 0; columnIndex < columnCount; columnIndex++) {
      for (const cell of getRowSection(columnIndex, rowIndex)) {
        line.push(getItemText(cell));
      }
    }
    bodyLines.push(line);
  }
  for (const item of leftHeaderItems) {
    if (bodyLines[item.offset]) {
      bodyLines[item.offset][item.depth] = getHeaderItemText(item);
    }
  }

  return { lines: [...headerLines, ...bodyLines], bodyRowCount: rowCount };
}

// Pivot query results carry a pivot-grouping column plus subtotal rows; a
// flat copy wants only the detail rows, without the grouping column.
function flattenPivotGroupedData(data: DatasetData): DatasetData {
  const groupIndex = data.cols.findIndex(DataGrid.isPivotGroupColumn);
  if (groupIndex < 0) {
    return data;
  }
  return {
    ...data,
    cols: data.cols.filter((col) => !DataGrid.isPivotGroupColumn(col)),
    rows: data.rows
      .filter((row) => isPivotDetailRow(row, groupIndex))
      .map((row) => row.filter((_value, index) => index !== groupIndex)),
  };
}
