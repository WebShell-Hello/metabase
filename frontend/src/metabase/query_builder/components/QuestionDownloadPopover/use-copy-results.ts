import { useAsyncFn } from "react-use";
import type { AsyncFnReturn } from "react-use/lib/useAsyncFn";
import { msgid, ngettext, t } from "ttag";

import { useTranslateContent } from "metabase/content-translation/hooks";
import { useDispatch } from "metabase/redux";
import { addUndo } from "metabase/redux/undo";
import { getResultsClipboardText } from "metabase/visualizations/lib/results-clipboard";
import type Question from "metabase-lib/v1/Question";
import type { Dataset } from "metabase-types/api";

interface UseCopyResultsParams {
  question: Question;
  result: Dataset;
}

interface HandleCopyResultsParams {
  enableFormatting: boolean;
  enablePivot: boolean;
}

export const useCopyResults = ({
  question,
  result,
}: UseCopyResultsParams): AsyncFnReturn<
  (options: HandleCopyResultsParams) => Promise<void>
> => {
  const dispatch = useDispatch();
  const translate = useTranslateContent();

  return useAsyncFn(
    async ({ enableFormatting, enablePivot }: HandleCopyResultsParams) => {
      const { text, rowCount } = getResultsClipboardText({
        card: question.card(),
        data: result.data,
        formatted: enableFormatting,
        pivoted: enablePivot,
        translate,
      });

      try {
        await navigator.clipboard.writeText(text);
      } catch {
        dispatch(
          addUndo({
            icon: "warning",
            message: t`Couldn't copy to the clipboard.`,
          }),
        );
        return;
      }

      const message = result.data.rows_truncated
        ? t`Copied the first ${rowCount} rows to the clipboard`
        : ngettext(
            msgid`Copied ${rowCount} row to the clipboard`,
            `Copied ${rowCount} rows to the clipboard`,
            rowCount,
          );
      dispatch(addUndo({ message }));
    },
    [dispatch, question, result, translate],
  );
};
