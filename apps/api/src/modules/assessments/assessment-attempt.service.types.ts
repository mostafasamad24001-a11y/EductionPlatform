import type { DbExecutor } from "../../lib/db/db-executor.js";
import type { StudentSubmittedAttemptResult } from "@education-template/shared";
import type { AttemptRowFull } from "./assessment-attempt.repository.js";

export interface AttemptServiceSelf {
  finalizeInTransaction(
    tx: DbExecutor,
    attempt: AttemptRowFull,
    useExpiresAt: boolean,
  ): Promise<{ submitted: true; result: StudentSubmittedAttemptResult }>;
}
