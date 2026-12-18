import { queryHandlers } from "./assessment-management.service.query.js";
import { crudHandlers } from "./assessment-management.service.crud.js";
import { studentHandlers } from "./assessment-management.service.student.js";

export const assessmentManagementService = {
  ...queryHandlers,
  ...crudHandlers,
  ...studentHandlers,
};