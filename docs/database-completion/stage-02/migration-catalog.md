# Migration Catalog — Prompt 05/40 (hash method corrected in Prompt 06)

**Evidence date:** 2026-11-26 (Asia/Baghdad)
**Canonical source:** `packages/database/drizzle/`
**Hash contract:** SHA-256 over the JavaScript string returned by
`readFileSync(sqlFile, 'utf8')`, passed to Node `crypto.update(string)`. Invalid
UTF-8 bytes are replaced with U+FFFD before hashing; there is no newline or
whitespace normalization.
**Scope:** Read-only source and local migration-ledger inspection. No migration
was executed during Prompt 05.

The journal has 47 entries and each entry maps one-to-one to a SQL file. This
catalog records the exact runner fingerprint for each file. For migration
0041, the raw file-byte digest differs because the SQL comment contains an
invalid UTF-8 byte; the raw digest and the overlap with the declared alias are
noted under that row. Snapshot absence is represented by `—`; it does not mean
that a SQL migration is absent.

| # / Journal index | Migration file | Journal `when` | Current runner SHA-256 | Snapshot | Purpose; affected objects; dependency / compatibility notes |
|---|---|---:|---|---|---|
| 0000 / 0 | `0000_omniscient_morlun.sql` | 1787159795339 | `94bd371e5afb66c5d03dd509dd59e6a09bec87002d8372844fe0674c24962689` | `0000_snapshot.json` | Initial identity, institution and RBAC schema: `application_users`, `institution_memberships`, `institutions`, `membership_roles`, `permissions`, `platform_administrators`, `role_permissions`, `roles`. Foundational FKs, uniqueness and indexes; later migrations depend broadly on these tables. |
| 0001 / 1 | `0001_grey_blue_shield.sql` | 1787160888473 | `e825458fb3eaad61dfa365cb6aeb010c722ecaac2cf64a6ae10dd66a5eb3ec2a` | `0001_snapshot.json` | Revises identity nullability and email uniqueness on `application_users`. Drops an index and sets `preferred_language` NOT NULL; existing nulls would prevent upgrade. |
| 0002 / 2 | `0002_sweet_ricochet.sql` | 1787171128041 | `a586303ed9d1938d48f345dcfb6d995ff9f8363b28e51a20c2d34f6e3e30ef8f` | `0002_snapshot.json` | Adds `application_users.auth_user_id` reference to host-provided `auth.users`; fresh installation requires the external auth schema/table precondition. |
| 0003 / 3 | `0003_add_check_constraints.sql` | 1787171200000 | `2ee1194f86739a12deaccf070fe968b08063448b780fbf248d0de73376877dce` | — | Adds status, language and slug CHECK constraints to identity, institution, membership and platform-admin tables. Existing values must satisfy all checks. |
| 0004 / 4 | `0004_add_composite_pkeys.sql` | 1787172900000 | `8fd99f74de6795aa968a4a2581b67f7f1c5a7b9e9381cf06ca12859c3a3047ac` | `0004_snapshot.json` | Adds composite primary keys to `role_permissions` and `membership_roles`. Existing duplicates or nulls would block an upgrade; snapshot predecessor is missing. |
| 0005 / 5 | `0005_add_invitations.sql` | 1787260000000 | `96fcd56515da3f8bb9e1b2761d6c44f3e7e50b0436a7adcae46e8d32b589a43d` | `0005_snapshot.json` | Creates `invitations`, token/pending indexes and membership relationships; depends on identity and role tables. |
| 0006 / 6 | `0006_busy_mentor.sql` | 1787491247928 | `4d7e6fb1ae6876223e4f235ef9e4406db87f02bf4dd26834273f47451d8e9e6d` | `0006_snapshot.json` | Creates academic years, terms, programs, levels, cohorts, subjects and offerings with tenant keys, FKs, uniqueness and indexes. Existing-data upgrade checks are required for added constraints. |
| 0007 / 7 | `0007_academic_permissions.sql` | 1787497449315 | `7ce8ca6868adcd5ec5980ecc60ac5e6e026f70137d5115d0767f2fc89e6051d4` | `0007_snapshot.json` | Adds academic permission catalog and role mappings. Data-only migration; verify conflict/idempotence semantics when rehearsing upgrades. |
| 0008 / 8 | `0008_crazy_blizzard.sql` | 1787523756996 | `87fb74a3fdc995771b4896f2076284b4b55e0394731f03c9cfd37922cc4b8318` | `0008_snapshot.json` | Creates academic/offering enrollments and teaching assignments, with institution-scoped keys, FKs and indexes; depends on migrations 0000 and 0006. |
| 0009 / 9 | `0009_sweet_makkari.sql` | 1787929985600 | `eb3706e50936bd21319e23f30834400b275610d489528737c43f2284a840d85c` | `0009_snapshot.json` | Creates scheduled sessions and session-teacher links with date, offering and tenant constraints; depends on academic offerings and memberships. |
| 0010 / 10 | `0010_known_bloodaxe.sql` | 1788046979996 | `62476f358023f56dbdd203b7cd7d7f7e4c5e871771e6c73f0639cd85579cdfb4` | `0010_snapshot.json` | Creates recurrence rules, weekdays and teacher assignments; extends scheduled sessions for recurrence/idempotency and adds indexes. |
| 0011 / 11 | `0011_red_ricochet.sql` | 1788138833622 | `5b96639344cd1d5dd6060f13c6fa0b8e424b889b4d2698414844f5dccb9864c9` | `0011_snapshot.json` | Creates tenant rooms and extends recurring/scheduled sessions with room references and conflict indexes. |
| 0012 / 12 | `0012_greedy_silhouette.sql` | 1788179119528 | `2ec649baaae1f1ad1e4fe2c46a74213b3ddcf6ba6a7c785f88afbaabe55aa62c` | `0012_snapshot.json` | Creates recurrence exceptions and session types; adds relationships and indexes to recurrence/session objects. |
| 0013 / 13 | `0013_optimal_spencer_smythe.sql` | 1788206966256 | `89b4d922ad7a8297466db78851e65189128849456558e3bb06596f33ddb80fdf` | `0013_snapshot.json` | Creates `attendance_records`; adds composite unique indexes to enrollment/session parents and tenant-aware attendance FKs. Existing duplicate attendance pairs would block upgrade. |
| 0014 / 14 | `0014_optimal_senator_kelly.sql` | 1788218916555 | `6bb968ceb608cbec50ad1cdd3909ed9d57eba00fc25701b82ca5ba9ec44c7dd8` | `0014_snapshot.json` | Creates assignments and assignment submissions with tenant/enrollment FKs and student/management indexes. |
| 0015 / 15 | `0015_true_gauntlet.sql` | 1788285048323 | `76397eb4adb7894726a028a60148b6a75f8718d3211918527ff70eb8574c67ac` | `0015_snapshot.json` | Creates assessments, questions/choices, attempts, answers and selected-choice records; adds composite constraints and assessment/attempt indexes. |
| 0016 / 16 | `0016_quick_arachne.sql` | 1788904978401 | `f8b87b7b4d23bc2fe95afabc1b2c321bd10ca882ef318cd24d2b923348122183` | `0016_snapshot.json` | Creates grade items, entries and entry history; links grading to academic/assessment records and adds history/query indexes. Existing-data FK/unique constraints need preflight. |
| 0017 / 17 | `0017_content_domain.sql` | 1789163369909 | `79aab4d84d3d44e3837d3108f87ccebeeda034b19efceb996ab837f5c2e73150` | `0017_snapshot.json` | Creates content items and content attachments with tenant/offering ownership and list indexes; storage bytes remain external to PostgreSQL. |
| 0018 / 18 | `0018_notifications.sql` | 1789243632025 | `e4b4277d26a676db0e710bf6a9696ad5763d2a5dad256c5c1d69e08a3a8eb3c0` | `0018_snapshot.json` | Creates notifications and notification recipients with unique delivery/recipient keys and unread/list indexes; depends on memberships. |
| 0019 / 19 | `0019_lowly_ikaris.sql` | 1789707669242 | `45fe143ba177dd82d52a617355886c148df536779dd55d5b14f0aebe27aca870` | `0019_snapshot.json` | Creates announcements, indexes and permission grants; data changes rely on known permission/role seed identities. |
| 0020 / 20 | `0020_neat_agent_brand.sql` | 1790059542165 | `c678dcb4b56d4cc5dd60024a6f9a8e2481f7dc6111932b2e48e9884827aee1d2` | `0020_snapshot.json` | Creates `audit_logs`, allowed-value constraints, indexes, append-only function and trigger. Existing audit values must match constraints. |
| 0021 / 21 | `0021_database_security_context.sql` | 1790804246811 | `c36e75406bfa4a1c5c456f46297415e9c5036a5c30b27fb40bc601c68b7a57d0` | `0021_snapshot.json` | Creates `app_security` schema and identity/claim helper functions and grants. Depends on identity tables and platform auth integration. |
| 0022 / 22 | `0022_direct_tenant_row_level_security.sql` | 1790811244719 | `33d74402397ab3566e0481cf836efee1742d54609052b93564bec4118939124e` | `0022_snapshot.json` | Adds direct-tenant helper and RLS policies across application tenant tables. Changes database access behavior; policy integration is not proved by static checking. |
| 0023 / 23 | `0023_transitive_tenant_row_level_security.sql` | 1790853185577 | `b5bfa3815f7c6357b1acf89a469ca6ad41edfab50cbc9b707757ded8fc3e4d42` | `0023_snapshot.json` | Adds membership ownership helper and policies for transitive objects including invitations and membership roles; depends on 0021/0022. |
| 0024 / 24 | `0024_identity_self_boundary.sql` | 1790858534918 | `2e620e008c3606e69e1710400845e256d92fae8a1085dd5e8ff8766d5ff47ba8` | `0024_snapshot.json` | Adds self-identity helper and self/platform boundary policies on application users, institutions and administrators. |
| 0025 / 25 | `0025_postgrest_claim_compatibility.sql` | 1790862419523 | `1de81124c8531c16c2b7ee25c90b408c1080e04d6b919b15218c0624a8553f1b` | `0025_snapshot.json` | Adds request-role and claim compatibility helper functions; depends on PostgreSQL settings and authenticated claim conventions. |
| 0026 / 26 | `0026_institution_configuration.sql` | 1791319782107 | `cf5c8bf7d565d1f52a804af04e5ef68afdade4c99c962f3cdbb71e8e84d265fb` | `0026_snapshot.json` | Creates `institution_configs`, updates audit constraints and adds tenant policies. Existing audit values must satisfy the revised checks. |
| 0027 / 27 | `0027_institution_config_branding_logo.sql` | 1791365318682 | `7b234d0783d5af3dd9d7da9c7da392f4a3fc18a72a5d2ece336220c538156e2b` | `0027_snapshot.json` | Adds nullable logo object-key, content-type and byte-size metadata to `institution_configs`; file bytes are not migrated. |
| 0028 / 28 | `0028_audit_platform_actor.sql` | 1791480111615 | `2414c5404f959700f59d57b02059ae2141c3309cbec7a53aea4799d6dfdf6273` | `0028_snapshot.json` | Expands allowed audit actions/targets and makes `actor_membership_id` nullable for platform actors. Existing values and check replacement are compatibility-sensitive. |
| 0029 / 29 | `0029_kindly_aurora.sql` | 1791661693863 | `4eb39fd8c6d60c446c54429838914f5cb0da6455526627809c2c5a973da56353` | `0029_snapshot.json` | Drops/recreates `academic_years.lifecycle_status` and its enum, backfills from date using server `CURRENT_DATE`, adds a partial unique index, trigger and CHECK. Replaying against an existing schema could erase lifecycle state; never repair or edit in place. |
| 0030 / 30 | `0030_academic_year_rollover.sql` | 1791661693863 | `2c1546fad7e9996d1c2151d07fd56a24919c80a0d90cc11e6986c7990bb1a192` | — | Creates `academic_year_rollovers`, supporting indexes, tenant FKs and RLS policies. Timestamp duplicates 0029; source is array-ordered by the custom runner. |
| 0031 / 31 | `0031_calendar_events.sql` | 1791715681894 | `348516f00067c1982a2c47cbbbe45ce21857ad653dc93ec654fcca6747f5325c` | `0031_snapshot.json` | Creates calendar events, updates audit action/target checks, adds tenant/year/term FKs, indexes and policies. Check additions can reject legacy audit values; snapshot predecessor is missing. |
| 0032 / 32 | `0032_fresh_marvel_boy.sql` | 1791737779185 | `8d822cc7e013ab644e78078df6786aba8f2ab36fa7e133ffcd7dccae46341a56` | `0032_snapshot.json` | Creates tenant holidays with academic year/term links and date/list indexes. Existing-data risk is limited to incompatible referenced records if upgraded from a noncanonical state. |
| 0033 / 33 | `0033_assignment_attachments.sql` | 1791800000000 | `b9af8a1aa76235a285aa29b3b4bdb08d776447b610dfd1c039443df6feb1f4c0` | — | Creates `assignment_attachments` and assignment/institution/position indexes; depends on assignment schema. No snapshot is recorded. |
| 0035 / 35 | `0035_teacher_feedback.sql` | 1791900000000 | `cdd1694eb92088eb7634567e07636a658473a999cca4ad0432c69a57dabda8bc` | — | Adds nullable teacher feedback to `grade_entries`; existing rows remain null. |
| 0036 / 36 | `0036_prompt1_question_bank.sql` | 1792000000000 | `2616b702cd131ea854c03570c250c50be070ce6c71f0bba3aead03f5443f1558` | — | Creates questions and question versions, adds version linkage/index to assessment questions. Existing linkage is nullable; depends on assessment tables. |
| 0037 / 37 | `0037_prompt2_assessment_composition.sql` | 1792500000000 | `201dff7debd6c45eaba818caf7dcd3f8f28dedea62d33f5b8b553b4351d033a5` | — | Current SQL contains only comments; no executable DDL/DML. It still receives a journal/hash ledger entry in the custom runner. |
| 0038 / 38 | `0038_attendance_risk_policy.sql` | 1792600000000 | `368f5365176eb8161df6461572c1e8ad1f4e8785653ca301196b6eb29125102b` | — | Creates SQL-owned `attendance_risk_policies`, its constraints/FKs and tenant RLS policies. Intentional exception tracked by DB-SCHEMA-001; not Drizzle-owned. |
| 0039 / 39 | `0039_attendance_alerts.sql` | 1792700000000 | `fff265fff128dbf37d32c5b01634caadda773d4c1020888590bab8d23df2e4cf` | — | Creates SQL-owned `attendance_alerts`, integrity constraints, partial/open-episode and list indexes, FKs and tenant RLS policies. Intentional DB-SCHEMA-001 exception. |
| 0040 / 40 | `0040_notification_delivery.sql` | 1792800000000 | `cdb258cc19bca7f27656442e48b4ae7b3baa230e4f3f839a9d6578eaeceefd32` | `0040_snapshot.json` | Creates notification delivery intents and attempts with deduplication, status indexes, FKs and tenant policies; depends on notifications. |
| 0041 / 41 | `0041_notification_retry_scheduling.sql` | 1792900000000 | `67473a891076d807503498d644f096a219870dbe81fc5b3970ae66a07f220ddd` | `0041_snapshot.json` | Adds retry/reminder schedule records and nullable lease/retry columns, status checks and policies. Raw file-byte digest is `8dd4e6dbc30ff7de7c803d77739284a67aba5d892b8c95df63600fc37834ffef`; invalid byte `0x97` in a comment is replaced during UTF-8 decoding. The declared alias equals this current runner fingerprint; it is not a distinct digest. |
| 0042 / 42 | `0042_support_requests.sql` | 1793000000000 | `fc588277fc3e5529f49be78cdbd164645177be4d92ae8fbbe0e2d3d90cbc8942` | `0042_snapshot.json` | Creates support cases, number counters, messages, status history and attachments; adds tenant FKs, indexes and policies. Existing-data changes are not rehearsed. |
| 0043 / 43 | `0043_soft_quicksilver.sql` | 1792593122316 | `6e6fc55ab61c9163f8ccd854a1f998b230a80c548d15f83380300af27c0eaa82` | `0043_snapshot.json` | Adds two support-case list indexes. Non-concurrent index creation takes PostgreSQL locks; timestamp decreases relative to 0042, but custom execution order is still journal-array order. |
| 0044 / 44 | `0044_audit_check_phase8.sql` | 1793200000000 | `8fd7536285c41776dad80e71627dfdad3e4b29c3c1a06cffd6e282a8d555eaa4` | — | Rebuilds `audit_logs` action/target CHECK constraints for later event types. Existing audit values outside the expanded lists could prevent upgrade. |
| 0045 / 45 | `0045_default_year_trigger_repair.sql` | 1792690221864 | `ba30bb3757685006744a45ea5f1fd2d59d6ea25dd87f65c821aef943951815a2` | — | Replaces the `app_security.ensure_default_year_is_current` function with a schema-qualified enum reference; timestamp decreases relative to 0044. Forward repair is documented; do not rewrite 0029. |
| 0046 / 46 | `0046_tenant_table_rls_closure.sql` | 1793200000001 | `62fbc7a9f0b9ca462d9586e8206db57c93d1f53777440aa6b7cbd65d5c40fae2` | — | Enables RLS and replaces tenant policies for `holidays`, `questions` and `question_versions`; policy behavior needs restricted-role runtime verification. |
| 0047 / 47 | `0047_assignment_attachments_rls.sql` | 1793200001000 | `5f37f84a47172fd999114381d622060f0dce35e5ea2f258e80227ce9f7c7f267` | — | Enables RLS and defines tenant policies for `assignment_attachments`; depends on migration 0033 and validated tenant context. |

## Inventory interpretation

- SQL files, journal entries and unique migration tags: **47 / 47 / 47**.
- Journal `idx` values are 0–47 except 34; the matching SQL number 0034 is absent.
- No file is missing a journal entry; no journal entry lacks its SQL file.
- All 47 current runner hashes are unique. The local development ledger has 47
  exact current-runner matches and one additional unknown hash. The one
  declared 0041 alias overlaps the current runner hash; the local ledger has no
  distinct alias-only entry (see the reconciliation matrix and Prompt 06
  investigation).
- There are 35 snapshots. Twelve journal entries have no same-numbered
  snapshot; many are SQL-only policy/function/check changes or documented
  SQL-owned tables, but the repository does not provide a generated-vs-handwritten
  provenance marker for every file.
- No migration contains transaction-control statements, `CREATE INDEX
  CONCURRENTLY`, `VACUUM`, `CREATE DATABASE`, or role creation/alteration.
- The only confirmed column/type removal is migration 0029's
  `lifecycle_status`/enum replacement. Policy drops are paired with policy
  creation in the same migration and are not schema-object deletion.
