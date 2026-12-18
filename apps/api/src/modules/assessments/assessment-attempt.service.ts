import { contextHandlers } from "./assessment-attempt.service.context.js";
import { startHandlers } from "./assessment-attempt.service.start.js";
import { answerFlowHandlers } from "./assessment-attempt.service.answers.js";
import { finalizeHandlers } from "./assessment-attempt.service.finalize.js";
import { historyHandlers } from "./assessment-attempt.service.history.js";

export const attemptService = {
  ...contextHandlers,
  ...startHandlers,
  ...answerFlowHandlers,
  ...finalizeHandlers,
  ...historyHandlers,
};