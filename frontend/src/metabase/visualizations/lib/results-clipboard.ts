import type { ContentTranslationFunction } from "metabase/content-translation/types";
import { extractRemappedColumns } from "metabase/visualizations";
import * as DataGrid from "metabase/visualizations/lib/data_grid";
import { formatValue } from "metabase/visualizations/lib/formatting";
import {
  getTitleForColumn,
  isPivoted,
} from "metabase/visualizations/lib/settings/column";
import { getComputedSettingsForSeries } from "metabase/visualizations/lib/settings/visualization";
import type { ComputedVisualizationSettings } from "metabase/visualizations/types";
import { findColumnIndexesForColumnSettings } from "metabase-lib/v1/queries/utils/dataset";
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
  formatted: boolean;
  pivoted?: boolean;
  translate?: ContentTranslationFunction;
}

interface ResultsClipboardText {
  text: string;
  rowCount: number;
}

type VisibleTableData = Pick<DatasetData, "cols" | "rows">;

// Tabs, newlines, and quotes would break the pasted table shape, so cells
// containing them are quoted the way spreadsheets expect on paste.
const CHARACTERS_REQUIRING_QUOTES = /[\t\n\r"]/;

const identityTranslate: ContentTranslationFunction = (value) => value;

export function getResultsClipboardText({
  card,
  data,
  formatted,
  pivoted = false,
  translate = identityTranslate,
}: ResultsClipboardParams): ResultsClipboardText {
  // The rendered table works on remapping-extracted data (helper columns
  // folded into their source column), so the copy must too.
  const series: RawSeries = [{ card, data: extractRemappedColumns(data) }];
  const settings = getComputedSettingsForSeries(series);

  if (pivoted && card.display === "pivot") {
    const grid = getPivotGrid(series, settings, translate);
    if (grid) {
      return { text: toTsv(grid.lines), rowCount: grid.bodyRowCount };
    }
  }

  const { cols, rows } = getVisibleTableData(series, settings);

  const headers = cols.map((col) =>
    String(translate(getTitleForColumn(col, series, settings))),
  );
  const formatOptions = cols.map((col) => ({
    column: col,
    ...settings.column?.(col),
    type: "cell",
  }));

  const getCellText = (value: RowValue, columnIndex: number): string => {
    if (!formatted) {
      return formatRawValue(value);
    }
    if (value == null) {
      return "";
    }
    return String(formatValue(translate(value), formatOptions[columnIndex]));
  };

  const lines = [headers, ...rows.map((row) => row.map(getCellText))];

  return { text: toTsv(lines), rowCount: rows.length };
}

function toTsv(lines: string[][]): string {
  return lines.map((cells) => cells.map(quoteCell).join("\t")).join("\n");
}

interface PivotGridItem {
  depth: number;
  maxDepthBelow: number;
  offset: number;
  value: string | null;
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
  ) => Pick<PivotGridItem, "value">[];
}

// Serializes the same grid the pivot table renders: multi-level top and left
// headers placed by their offset/depth geometry, subtotal and grand-total
// rows included. Values come out of multiLevelPivot already formatted, so
// the pivoted copy is always "as displayed". Content translation applies to
// top header values and row-dimension titles only, matching the renderer
// (TopHeaderCell and PivotTableInner translate those cells; left header
// values and body cells are rendered untranslated).
function getPivotGrid(
  series: RawSeries,
  settings: ComputedVisualizationSettings,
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

  const topRowCount =
    columnIndexes.length + (valueIndexes.length > 1 ? 1 : 0) || 1;
  const leftColumnCount = rowIndexes.length;
  const bodyColumnCount = columnCount * valueIndexes.length;

  const headerLines = Array.from({ length: topRowCount }, () =>
    new Array<string>(leftColumnCount + bodyColumnCount).fill(""),
  );
  for (const item of topHeaderItems) {
    const lineIndex = topRowCount - item.maxDepthBelow - 1;
    headerLines[lineIndex][leftColumnCount + item.offset] = String(
      translate(item.value ?? ""),
    );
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
        line.push(cell.value ?? "");
      }
    }
    bodyLines.push(line);
  }
  for (const item of leftHeaderItems) {
    if (bodyLines[item.offset]) {
      bodyLines[item.offset][item.depth] = item.value ?? "";
    }
  }

  return { lines: [...headerLines, ...bodyLines], bodyRowCount: rowCount };
}

// Mirrors what the table visualization renders: the classic pivoted layout
// when "table.pivot" is on, otherwise the "table.columns" visibility & order.
function getVisibleTableData(
  series: RawSeries,
  settings: ComputedVisualizationSettings,
): VisibleTableData {
  const [{ data: rawData }] = series;
  const data = flattenPivotGroupedData(rawData);

  if (isPivoted(series, settings)) {
    const pivotIndex = data.cols.findIndex(
      (col) => col.name === settings["table.pivot_column"],
    );
    const cellIndex = data.cols.findIndex(
      (col) => col.name === settings["table.cell_column"],
    );
    const normalIndex = data.cols.findIndex(
      (_col, index) => index !== pivotIndex && index !== cellIndex,
    );
    return DataGrid.pivot(data, normalIndex, pivotIndex, cellIndex, settings);
  }

  const columnSettings = settings["table.columns"];
  if (!columnSettings) {
    return { cols: data.cols, rows: data.rows };
  }

  const columnIndexes = findColumnIndexesForColumnSettings(
    data.cols,
    columnSettings,
  ).filter(
    (columnIndex, settingIndex) =>
      columnIndex >= 0 &&
      data.cols[columnIndex].visibility_type !== "details-only" &&
      columnSettings[settingIndex].enabled,
  );

  return {
    cols: columnIndexes.map((index) => data.cols[index]),
    rows: data.rows.map((row) => columnIndexes.map((index) => row[index])),
  };
}

// Pivot query results carry a pivot-grouping column plus extra subtotal
// rows; a flat copy wants only the base rows, without the grouping column.
function flattenPivotGroupedData(data: DatasetData): DatasetData {
  const groupIndex = data.cols.findIndex(DataGrid.isPivotGroupColumn);
  if (groupIndex < 0) {
    return data;
  }
  return {
    ...data,
    cols: data.cols.filter((_col, index) => index !== groupIndex),
    rows: data.rows
      .filter((row) => row[groupIndex] === 0)
      .map((row) => row.filter((_value, index) => index !== groupIndex)),
  };
}

// Same raw-copy semantics as the data grid's cell-selection copy.
function formatRawValue(value: RowValue): string {
  if (value == null) {
    return "null";
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return String(value);
}

function quoteCell(text: string): string {
  if (!CHARACTERS_REQUIRING_QUOTES.test(text)) {
    return text;
  }
  return `"${text.replaceAll('"', '""')}"`;
}
