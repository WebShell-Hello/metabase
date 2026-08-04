import cx from "classnames";
import { useMemo } from "react";

import CS from "metabase/css/core/index.css";
import { QuestionDownloadPopover } from "metabase/query_builder/components/QuestionDownloadPopover";
import {
  getFirstQueryResult,
  getQuestion,
  getRawSeries,
  getVisualizationSettings,
} from "metabase/query_builder/selectors";
import { useSelector } from "metabase/redux";

export const ViewFooterDownloadWidget = () => {
  const question = useSelector(getQuestion);
  const result = useSelector(getFirstQueryResult);
  const rawSeries = useSelector(getRawSeries);
  const visualizationSettings = useSelector(getVisualizationSettings);

  // getRawSeries carries the card actually being rendered; in the raw data
  // view it differs from the saved question (display forced to table, pivot
  // and column formatting cleared), and copying must follow the screen.
  const renderedQuestion = useMemo(() => {
    const renderedCard = rawSeries?.[0]?.card;
    return question != null && renderedCard != null
      ? question.setCard(renderedCard)
      : question;
  }, [question, rawSeries]);

  return (
    renderedQuestion &&
    result &&
    QuestionDownloadPopover.shouldRender({ result }) && (
      <QuestionDownloadPopover
        className={cx(CS.hide, CS.smShow)}
        question={renderedQuestion}
        result={result}
        visualizationSettings={visualizationSettings}
        dashcardId={renderedQuestion.card().dashcardId}
        dashboardId={renderedQuestion.card().dashboardId}
        variant="viewFooter"
      />
    )
  );
};
