import { useCallback } from "react";
import { msgid, ngettext, t } from "ttag";

import type { TableExportFormat } from "metabase/common/types/export";
import { useTranslateContent } from "metabase/content-translation/hooks";
import { useDispatch } from "metabase/redux";
import { addUndo } from "metabase/redux/undo";
import { getResultsClipboardContent } from "metabase/visualizations/lib/results-clipboard";
import type Question from "metabase-lib/v1/Question";
import type { Dataset } from "metabase-types/api";

interface UseCopyResultsParams {
  question: Question;
  result: Dataset;
}

export interface CopyResultsOpts {
  type: TableExportFormat;
  enableFormatting: boolean;
  enablePivot: boolean;
}

export const useCopyResults = ({ question, result }: UseCopyResultsParams) => {
  const dispatch = useDispatch();
  const translate = useTranslateContent();

  return useCallback(
    async ({
      type,
      enableFormatting,
      enablePivot,
    }: CopyResultsOpts): Promise<boolean> => {
      try {
        const { text, html, rowCount } = getResultsClipboardContent({
          card: question.card(),
          data: result.data,
          format: type,
          formatted: enableFormatting,
          pivoted: enablePivot,
          translate,
        });
        await writeToClipboard(text, html);

        const message = result.data.rows_truncated
          ? t`Copied the first ${rowCount} rows to the clipboard`
          : ngettext(
              msgid`Copied ${rowCount} row to the clipboard`,
              `Copied ${rowCount} rows to the clipboard`,
              rowCount,
            );
        dispatch(addUndo({ message }));
        return true;
      } catch (error) {
        console.warn("Copying results to the clipboard failed", error);
        dispatch(
          addUndo({
            icon: "warning",
            message: t`Couldn't copy to the clipboard.`,
          }),
        );
        return false;
      }
    },
    [dispatch, question, result, translate],
  );
};

// Spreadsheets prefer the html flavor on paste, so the copy lands there as a
// grid even when the text flavor is CSV.
async function writeToClipboard(text: string, html?: string) {
  if (
    html != null &&
    typeof ClipboardItem !== "undefined" &&
    navigator.clipboard.write != null
  ) {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/plain": new Blob([text], { type: "text/plain" }),
        "text/html": new Blob([html], { type: "text/html" }),
      }),
    ]);
  } else {
    await navigator.clipboard.writeText(text);
  }
}
