import { questionHandlers } from "./assessment-question.service.questions.js";
import { choiceHandlers } from "./assessment-question.service.choices.js";

export const questionManagementService = {
  ...questionHandlers,
  ...choiceHandlers,
};
