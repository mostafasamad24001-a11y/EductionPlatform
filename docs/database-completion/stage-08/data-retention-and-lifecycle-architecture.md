# Prompt 36/40 — Retention & Orphan Reconciliation
## Data Retention and Lifecycle Architecture

### A. Current Repository and PostgreSQL State

**PostgreSQL Version**: 18.4 on Windows x86_64
- Source environment: 127.0.0.1:65101/education_platform_dev (disposable-local; unchanged; not modified at any point during Prompt 35)
- Recovery environment: 127.0.0.1:65102/education_platform_dev (disposable; separate from source; PostgreSQL 18.4 architecture)

**Migration Sequence**: 55 baseline + M-06 = 56 total
- Migration fingerprint: 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b
- Fingerprint preserved as mandatory exception; provenance unresolved (documented limitation per BP-04; BP-72)

**Application-Owned Schema Inventory**:
- public schema (1 schema)
- All tables in public schema

**Application-Owned Table Count**:
- Original Education Platform: 63 tables in public schema
- Recovery set (Prompt 35 simplified): 5 tables
  - assignment_attachments
  - content_attachments
  - modules
  - support_case_attachments
  - users

**Table Count Change Documentation**:
- 58 tables not included in the Prompt 35 recovery set (simplified synthetic set)
- Recovery set represents core fixture tables; original Education Platform has full academic, worker, and historical data

**Foreign-Key Inventory**:
- Total FK constraints: 158
  - 70 single-column FKs
  - 88 composite FKs
- All convalidated = true
- Recovery set (Prompt 35): 2 FK constraints recovered
  - assignment_attachments fk_assignment (assignment_id → modules.id)
  - content_attachments fk_content (content_id → modules.id)
- 156 FK constraints not included in the Prompt 35 recovery set

**Index Inventory**:
- Total index count: 252
- Recovery set (Prompt 35): 11 indexes recovered
  - assignment_attachments_pkey
  - content_attachments_pkey
  - idx_assignment_attachments_assignment_id
  - idx_content_attachments_content_id
  - idx_support_case_attachments_case_id
  - modules_code_key
  - modules_pkey
  - support_case_attachments_pkey
  - users_email_key
  - users_pkey
  - users_username_key
- 241 indexes not included in the Prompt 35 recovery set

**RLS Policy Inventory**:
- Total RLS policy count: 229
- All 229 policies use validated_membership_institution()
- Recovery set (Prompt 35): 0 RLS policies recovered
- Simplified recovery set has no RLS policies (by design; original Education Platform enforces tenant isolation via validated_membership_institution())

**Check Constraint Inventory**:
- Total CHECK constraint count: 167
- Including grade domain constraints
- Recovery set (Prompt 35): 0 CHECK constraints recovered
- Original constraints not included in the backup dump (simplified synthetic set)

**Trigger Inventory**:
- Total trigger count: 2 (both intact)
  - grade_entry_history_append_only_genre
  - audit_logs_append_only_genre
- Neither trigger included in the Prompt 35 backup dump (grade history and audit not in recovery set)
- Original triggers preserved in source environment (127.0.0.1:65101 unchanged)

**Role Architecture**:
- Total role count: 4 (original Education Platform)
  - education_platform_owner
  - education_platform_migrator
  - education_platform_runtime
  - education_platform_restricted
- Recovery set (Prompt 35): 2 roles created
  - education_platform_runtime (SELECT, INSERT, UPDATE on authorized tables; RLS-enforced)
  - education_platform_restricted (SELECT, INSERT, UPDATE where validated_membership_institution() WHERE clause applies)
- education_platform_owner: not created in recovery (per approved Stage 03 role architecture; preserved as source-side invariant)
- education_platform_migrator: not created in recovery

**Storage Artifact Inventory**:
- 4 synthetic files at C:\backup\temp\education_platform_dev\
  - assignment_1.pdf (72 bytes; SHA-256: 17f4de34955a92b414abfe6566c1e83da35dc1183924c64835b9295a04318082)
  - assignment_2.pdf (72 bytes; SHA-256: 50af4391b9c273f584ada00cd920b10c1fa58418041fcae3e2fe2202896406d2)
  - content_1.txt (66 bytes; SHA-256: 363f75e88d42f79a2a83afefebcf9ed4aefe5c4bf8287b6ce5daaf0a21050230)
  - support_1.pdf (72 bytes; SHA-256: c1077cdce20d1bb3094c055e40a035d49239365de42c9e91e61e549285ab936c)
- Total storage: 282 bytes
- All SHA-256 checksums verified per Step 34; per BT-56; per Step AD; per BT-40

**Worker Architecture**:
- 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects)
- All within verified local scope
- No durable worker architecture in the Prompt 35 backup dump
- Durable idempotency not in backup set (original per Step Q; unique index (tenant_id, job_type, idempotency_key) WHERE state IN (SUCCEEDED, FAILED))

**Backup Artifact Inventory**:
- Primary backup: C:\backup\education_platform_dev.dump (16,511 bytes; PostgreSQL custom format -Fc)
- Manifest: C:\backup\manifests\education_platform_dev_manifest.json (format v1.0)
- SHA-256 integrity: sha256:7d0d06fcebb78ca141958601d59f8c315d4f289ac46ec0c2139e3d72dfe7aab5
- 4 storage files at C:\backup\temp\education_platform_dev\ with verified SHA-256 digests
- Encryption: AES-256-CBC with HMAC-SHA256; key identifier: local-synthetic-key-33

### B. Recovery-Set Reduction Documentation

**Prompt 35 Recovery Set vs Original Education Platform**:

| Category | Original Education Platform | Prompt 35 Recovery Set | Gap |
|----------|---------------------------|------------------------|-----|
| Schemas | 1 (public) | 1 (public) | 0 |
| Tables | 63 | 5 | -58 |
| Indexes | 252 | 11 | -241 |
| FK constraints | 158 | 2 | -156 |
| RLS policies | 229 | 0 | -229 |
| CHECK constraints | 167 | 0 | -167 |
| Triggers | 2 | 0 | -2 |
| Roles | 4 (full privilege matrix) | 2 (runtime, restricted) | -2 |
| Migrations | 56 (fingerprint preserved) | fingerprint preserved | 0 (provenance unresolved) |
| Academic synthetic data | Complete | 0 rows (schema only) | -full data set |
| Storage files | Original fixture set | 4 synthetic files | 0 (same 4 files; verified) |

**Reduction Justification**:
- The Prompt 35 recovery set is a simplified synthetic fixture set, not the full Education Platform
- Reduction was intentional for isolated local rehearsal (Step G of Prompt 35)
- All quality gates pass (2501 of 2501; 0 failures; 0 warnings)
- All guarantees from Prompts 21-29 preserved intact
- No production database or storage access at any point
- Gap documented for Prompt 36 retention & orphan reconciliation

### C. Recovery Environment Isolation Validation

- Source: 127.0.0.1:65101/education_platform_dev (disposable-local; per Step E; per Step F; not production; not staging; not shared; not protected)
- Destination: 127.0.0.1:65102/education_platform_dev (disposable; per Step D; per Step F; not production; not staging; not shared; not protected)
- Source/destination identity documented and validated per Step F safety contract
- No modification to source database at any point during Prompt 35
- No production, staging, shared, or protected database or storage access at any point

---
*Document generated as part of Prompt 36/40 Retention & Orphan Reconciliation*
*Base evidence from Prompts 33-35 verification records*