import type { CreateSessionTypeRequest, SessionTypeResponse, UpdateSessionTypeRequest } from "@education-template/shared";

export interface SessionTypeFormValue { name: string; code: string }
const normalizeCode = (value: string) => value.trim() || null;

export function sessionTypeCreatePayload(value: SessionTypeFormValue): CreateSessionTypeRequest {
  return { name: value.name.trim(), code: normalizeCode(value.code) };
}

export function sessionTypeUpdatePayload(
  current: SessionTypeResponse,
  value: SessionTypeFormValue,
): UpdateSessionTypeRequest {
  const patch: UpdateSessionTypeRequest = {};
  const name = value.name.trim();
  const code = normalizeCode(value.code);
  if (name !== current.name) patch.name = name;
  if (code !== current.code) patch.code = code;
  return patch;
}
