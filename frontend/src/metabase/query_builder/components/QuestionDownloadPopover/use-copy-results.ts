import { useCallback } from "react";
import { msgid, ngettext, t } from "ttag";

import type { ExportFormat } from "metabase/common/types/export";
import { waitUntilNextFramePainted } from "metabase/common/utils/wait-until-next-frame-paints";
import { useTranslateContent } from "metabase/content-translation/hooks";
import { useDispatch, useSelector } from "metabase/redux";
import { addUndo } from "metabase/redux/undo";
import { getTokenFeature } from "metabase/settings";
import { getChartSelector } from "metabase/visualizations/lib/image-exports";
import { getResultsClipboardContent } from "metabase/visualizations/lib/results-clipboard";
import { getChartImageBlob } from "metabase/visualizations/lib/save-chart-image";
import type Question from "metabase-lib/v1/Question";
import type { Dataset } from "metabase-types/api";

interface UseCopyResultsParams {
  question: Question;
  result: Dataset;
}

export interface CopyResultsOpts {
  type: ExportFormat;
  enableFormatting: boolean;
  enablePivot: boolean;
}

export const useCopyResults = ({ question, result }: UseCopyResultsParams) => {
  const dispatch = useDispatch();
  const translate = useTranslateContent();
  const isWhitelabeled = useSelector((state) =>
    getTokenFeature(state, "whitelabel"),
  );

  return useCallback(
    async ({
      type,
      enableFormatting,
      enablePivot,
    }: CopyResultsOpts): Promise<boolean> => {
      try {
        if (type === "png") {
          await copyChartImage(question, !isWhitelabeled);
          dispatch(addUndo({ message: t`Copied the chart to the clipboard` }));
          return true;
        }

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
    [dispatch, question, result, translate, isWhitelabeled],
  );
};

async function copyChartImage(question: Question, includeBranding: boolean) {
  if (typeof ClipboardItem === "undefined") {
    throw new Error("Clipboard images are not supported in this browser");
  }

  // Long-running main thread blocking render incoming; let the button's
  // loading state paint first.
  await waitUntilNextFramePainted();

  const blob = getChartImageBlob({
    selector: getChartSelector({ cardId: question.id() }),
    includeBranding,
  }).then((blob) => {
    if (!blob) {
      throw new Error("No chart to copy");
    }
    return blob;
  });

  // The blob goes in as a promise so the clipboard write starts inside the
  // click's user activation; Safari rejects it after a timeout otherwise.
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}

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
