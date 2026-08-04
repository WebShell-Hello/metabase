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
  DatasetData,
  RawSeries,
  RowValue,
} from "metabase-types/api";

interface ResultsClipboardParams {
  card: Card;
  data: DatasetData;
  formatted: boolean;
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
  translate = identityTranslate,
}: ResultsClipboardParams): ResultsClipboardText {
  // The rendered table works on remapping-extracted data (helper columns
  // folded into their source column), so the copy must too.
  const series: RawSeries = [{ card, data: extractRemappedColumns(data) }];
  const settings = getComputedSettingsForSeries(series);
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

  const lines = [headers, ...rows.map((row) => row.map(getCellText))].map(
    (cells) => cells.map(quoteCell).join("\t"),
  );

  return { text: lines.join("\n"), rowCount: rows.length };
}

// Mirrors what the table visualization renders: the classic pivoted layout
// when "table.pivot" is on, otherwise the "table.columns" visibility & order.
function getVisibleTableData(
  series: RawSeries,
  settings: ComputedVisualizationSettings,
): VisibleTableData {
  const [{ data }] = series;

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
