/**
 * Historical hashes observed in existing databases whose schema effects were
 * verified against the current migration. Keep aliases narrowly scoped by
 * migration tag: replaying the changed file is not safe on those databases.
 */
export const LEGACY_MIGRATION_HASHES = {
  "0041_notification_retry_scheduling": [
    "67473a891076d807503498d644f096a219870dbe81fc5b3970ae66a07f220ddd",
  ],
};
