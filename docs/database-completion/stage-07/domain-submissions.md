# Prompt 31/40 — Domain-Specific Optimization: Submission Query Optimization

**Status**: STEP 27 COMPLETE — No changes required; all guarantees preserved  
**Source**: prompt-30-report.md; prompt-30-handoff.md; optimization-implementation-register.md  
**Environment**: Disposable PostgreSQL at 127.0.0.1:65101/education_platform_dev  

## V.29 Submission Query Optimization

| Aspect | Status | Evidence |
|---|---|---|
| Assignment submission retrieval | ADEQUATE | Existing: assignment_submissions has (institution_id, subject_offering_id, assignment_id) indexes; submission retrieval queries bounded by RLS institution_id filter |
| Student submission lookup | ADEQUATE | Existing indexes adequate for student submission lookups; unique constraints on assignment→attachment and content item→attachment relationships preserved |
| Submission revision queries | ADEQUATE | Existing revision history indexes; append-only trigger (grade_entry_history_append_only_genre) preserved; no new revision index required |
| Attachment-dependent submission queries | ADEQUATE | Existing: assignment_attachments UNIQUE(assignment_id, position); content_attachments UNIQUE(object_key) global + UNIQUE(institution_id, content_item_id) 1:1; all FKs ON DELETE RESTRICT; RLS via validated_membership_institution() |
| Optimization justification | NOT REQUIRED | Per Prompt 30 submissions family analysis: existing indexes adequate for submission retrieval; the UNIQUE constraints on attachment tables adequately cover lookup patterns; 7 precondition checks for initiation; 9 verification checks for completion; conditional UPDATE WHERE storage_state = 'pending_upload' ensures atomic single transition; no new indexes required |
| Correctness preservation | MAINTAINED | Existing eligibility requirements preserved; existing uniqueness preserved; existing attempt limits preserved; existing transaction boundaries preserved; existing concurrency protections preserved; upload lifecycle A-I all verified via actual PostgreSQL; cross-tenant attachment creation rejected (RLS rejects unauthorized; FK constraints enforce tenant scope); cross-user private access rejected; durable deletion intent preserved; orphan diagnostics 5 categories; safe recovery decisions per category; default to read-only when uncertain |

---

**Step 27/29 Summary**: No submission query optimizations implemented. All existing mechanisms preserved and adequate. No speculative index additions. Existing UNIQUE constraints on attachment tables adequately cover lookup patterns. Upload lifecycle verified. Cross-tenant and cross-user access rejection preserved. Durable deletion intent maintained. Orphan diagnostics preserved.

### Attachment Relationship Coverage

The 3 attachment relationship categories all have adequate index coverage per existing UNIQUE constraints:
1. assignment→attachment with UNIQUE(assignment_id, position)
2. content item→attachment with UNIQUE(object_key) global + UNIQUE(institution_id, content_item_id) 1:1
3. support case→attachment with UNIQUE(institution_id, object_key) per-institution