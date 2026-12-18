import { academicIdParamSchema } from "@education-template/shared";
import { toJsonSchemaForValidation } from "../openapi/index.js";

/** Build the shared UUID path-parameter schema for academic `:id` routes. */
export function academicIdParamsJsonSchema() {
  return toJsonSchemaForValidation(academicIdParamSchema);
}
