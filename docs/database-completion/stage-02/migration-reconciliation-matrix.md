# Migration Reconciliation Matrix — Prompt 05/40 (corrected in Prompt 06)

**Observed target:** local `education_platform_dev` on loopback PostgreSQL
16.9.
**Evidence method:** one explicit `BEGIN TRANSACTION READ ONLY` session, limited
to `drizzle.__drizzle_migrations` metadata; no business tables were queried.
The query verified `transaction_read_only = on`.
**Source of runner fingerprints:** [`migration-catalog.md`](migration-catalog.md).

The custom ledger stores only `id`, `hash`, and `created_at`; it does not store
the migration tag or journal index. Mapping is therefore made by comparing each
current runner fingerprints and the explicitly tag-scoped aliases to observed
ledger hashes. The runner inserts the journal entry's `when` value into
`created_at`; it is not the migration execution time and cannot independently
prove the migration tag.

| Migration | Source file | Journal entry | Current fingerprint | Local ledger status | Ledger `created_at` |
|---|---|---:|---|---|---:|
| 0000 | `0000_omniscient_morlun.sql` | 0 | Exact current hash | EXACT CURRENT MATCH | 1787159795339 |
| 0001 | `0001_grey_blue_shield.sql` | 1 | Exact current hash | EXACT CURRENT MATCH | 1787160888473 |
| 0002 | `0002_sweet_ricochet.sql` | 2 | Exact current hash | EXACT CURRENT MATCH | 1787171128041 |
| 0003 | `0003_add_check_constraints.sql` | 3 | Exact current hash | EXACT CURRENT MATCH | 1787171200000 |
| 0004 | `0004_add_composite_pkeys.sql` | 4 | Exact current hash | EXACT CURRENT MATCH | 1787172900000 |
| 0005 | `0005_add_invitations.sql` | 5 | Exact current hash | EXACT CURRENT MATCH | 1787260000000 |
| 0006 | `0006_busy_mentor.sql` | 6 | Exact current hash | EXACT CURRENT MATCH | 1787491247928 |
| 0007 | `0007_academic_permissions.sql` | 7 | Exact current hash | EXACT CURRENT MATCH | 1787497449315 |
| 0008 | `0008_crazy_blizzard.sql` | 8 | Exact current hash | EXACT CURRENT MATCH | 1787523756996 |
| 0009 | `0009_sweet_makkari.sql` | 9 | Exact current hash | EXACT CURRENT MATCH | 1787929985600 |
| 0010 | `0010_known_bloodaxe.sql` | 10 | Exact current hash | EXACT CURRENT MATCH | 1788046979996 |
| 0011 | `0011_red_ricochet.sql` | 11 | Exact current hash | EXACT CURRENT MATCH | 1788138833622 |
| 0012 | `0012_greedy_silhouette.sql` | 12 | Exact current hash | EXACT CURRENT MATCH | 1788179119528 |
| 0013 | `0013_optimal_spencer_smythe.sql` | 13 | Exact current hash | EXACT CURRENT MATCH | 1788206966256 |
| 0014 | `0014_optimal_senator_kelly.sql` | 14 | Exact current hash | EXACT CURRENT MATCH | 1788218916555 |
| 0015 | `0015_true_gauntlet.sql` | 15 | Exact current hash | EXACT CURRENT MATCH | 1788285048323 |
| 0016 | `0016_quick_arachne.sql` | 16 | Exact current hash | EXACT CURRENT MATCH | 1788904978401 |
| 0017 | `0017_content_domain.sql` | 17 | Exact current hash | EXACT CURRENT MATCH | 1789163369909 |
| 0018 | `0018_notifications.sql` | 18 | Exact current hash | EXACT CURRENT MATCH | 1789243632025 |
| 0019 | `0019_lowly_ikaris.sql` | 19 | Exact current hash | EXACT CURRENT MATCH | 1789707669242 |
| 0020 | `0020_neat_agent_brand.sql` | 20 | Exact current hash | EXACT CURRENT MATCH | 1790059542165 |
| 0021 | `0021_database_security_context.sql` | 21 | Exact current hash | EXACT CURRENT MATCH | 1790804246811 |
| 0022 | `0022_direct_tenant_row_level_security.sql` | 22 | Exact current hash | EXACT CURRENT MATCH | 1790811244719 |
| 0023 | `0023_transitive_tenant_row_level_security.sql` | 23 | Exact current hash | EXACT CURRENT MATCH | 1790853185577 |
| 0024 | `0024_identity_self_boundary.sql` | 24 | Exact current hash | EXACT CURRENT MATCH | 1790858534918 |
| 0025 | `0025_postgrest_claim_compatibility.sql` | 25 | Exact current hash | EXACT CURRENT MATCH | 1790862419523 |
| 0026 | `0026_institution_configuration.sql` | 26 | Exact current hash | EXACT CURRENT MATCH | 1791319782107 |
| 0027 | `0027_institution_config_branding_logo.sql` | 27 | Exact current hash | EXACT CURRENT MATCH | 1791365318682 |
| 0028 | `0028_audit_platform_actor.sql` | 28 | Exact current hash | EXACT CURRENT MATCH | 1791480111615 |
| 0029 | `0029_kindly_aurora.sql` | 29 | Exact current hash | EXACT CURRENT MATCH | 1791661693863 |
| 0030 | `0030_academic_year_rollover.sql` | 30 | Exact current hash | EXACT CURRENT MATCH | 1791661693863 |
| 0031 | `0031_calendar_events.sql` | 31 | Exact current hash | EXACT CURRENT MATCH | 1791715681894 |
| 0032 | `0032_fresh_marvel_boy.sql` | 32 | Exact current hash | EXACT CURRENT MATCH | 1791737779185 |
| 0033 | `0033_assignment_attachments.sql` | 33 | Exact current hash | EXACT CURRENT MATCH | 1791800000000 |
| 0035 | `0035_teacher_feedback.sql` | 35 | Exact current hash | EXACT CURRENT MATCH | 1791900000000 |
| 0036 | `0036_prompt1_question_bank.sql` | 36 | Exact current hash | EXACT CURRENT MATCH | 1792000000000 |
| 0037 | `0037_prompt2_assessment_composition.sql` | 37 | Exact current hash | EXACT CURRENT MATCH | 1792500000000 |
| 0038 | `0038_attendance_risk_policy.sql` | 38 | Exact current hash | EXACT CURRENT MATCH | 1792600000000 |
| 0039 | `0039_attendance_alerts.sql` | 39 | Exact current hash | EXACT CURRENT MATCH | 1792700000000 |
| 0040 | `0040_notification_delivery.sql` | 40 | Exact current hash | EXACT CURRENT MATCH | 1792800000000 |
| 0041 | `0041_notification_retry_scheduling.sql` | 41 | Exact current runner hash; declared alias has same value | EXACT CURRENT RUNNER MATCH; alias overlap | 1792900000000 |
| 0042 | `0042_support_requests.sql` | 42 | Exact current hash | EXACT CURRENT MATCH | 1793000000000 |
| 0043 | `0043_soft_quicksilver.sql` | 43 | Exact current hash | EXACT CURRENT MATCH | 1792593122316 |
| 0044 | `0044_audit_check_phase8.sql` | 44 | Exact current hash | EXACT CURRENT MATCH | 1793200000000 |
| 0045 | `0045_default_year_trigger_repair.sql` | 45 | Exact current hash | EXACT CURRENT MATCH | 1792690221864 |
| 0046 | `0046_tenant_table_rls_closure.sql` | 46 | Exact current hash | EXACT CURRENT MATCH | 1793200000001 |
| 0047 | `0047_assignment_attachments_rls.sql` | 47 | Exact current hash | EXACT CURRENT MATCH | 1793200001000 |

## Unidentified local entry

| Ledger id | Classification | Hash | `created_at` | Result |
|---:|---|---|---:|---|
| 67 | UNKNOWN LEDGER ENTRY | `5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b` | 1792857426383 | Does not equal any current runner hash or declared alias. `created_at` is journal metadata, not execution time. Provenance remains unknown; it is not attributed to migration 0034. |

## Reconciliation totals and limitations

| Item | Historical observation | Current local observation | Classification |
|---|---:|---:|---|
| Canonical migration SQL files | 47 | 47 | SOURCE VERIFIED |
| Journal entries | 47 | 47 | SOURCE VERIFIED |
| Snapshots | 35 | 35 | SOURCE VERIFIED |
| Exact current runner-hash matches | 47 | 47 | LOCAL RUNTIME VERIFIED |
| Declared historical aliases | 1 | 1 | SOURCE VERIFIED; 0041 alias equals current runner hash |
| Distinct alias-only ledger entries | Not reported | 0 | LOCAL RUNTIME VERIFIED |
| Unidentified local hashes | 1 | 1 | UNKNOWN LEDGER ENTRY |
| Total local development ledger entries | 48 | 48 | LOCAL RUNTIME VERIFIED |
| Duplicate local hashes | Not reported | 0 | LOCAL RUNTIME VERIFIED |
| Current migrations without a matching local entry | Not reported | 0 | LOCAL RUNTIME VERIFIED |

The runner test target is separate from this development database. Prompt 04's
fresh isolated target and Prompt 02's retained test target have historical
47-row evidence; neither substitutes for this read-only development-ledger
reconciliation. No database writes, resets, migrations or business-record
queries were performed.
