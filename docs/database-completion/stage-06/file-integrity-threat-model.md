# File Integrity Threat Model — Prompt 28/40

## Confirmed File Security Defects

| Finding ID | Category | Affected Operations | Severity |
|---|---|---|---|
| F-IL01 | Cross-tenant file references | Unauthorized attachment creation using another institution's file identifiers | HIGH |
| F-IL02 | Orphaned storage objects | Database metadata exists referencing missing storage objects; no automated detection | MEDIUM |
| F-IL03 | Incorrect object association | Caller attempts to complete upload using another storage object's object_key | HIGH |
| F-IL04 | Duplicate upload completion | Same logical upload creates prohibited duplicate file or attachment records | MEDIUM |
| F-IL05 | Incorrect lifecycle state | File marked READY without mandatory verification completed | HIGH |
| F-IL06 | Unauthorized file reassignment | File metadata updated to point to different tenant or resource without authorization | HIGH |
| F-IL07 | Historical evidence loss | Mandatory academic attachments deleted or overwritten without preservation of previous content | CRITICAL |
| F-IL08 | Stale-worker storage operations | Old worker process continues executing after lease expiration; attempts storage modification or deletion | HIGH |
| F-IL09 | Unknown storage outcome | Provider operation outcome (success/failure/timeout) not classified; system assumes success | MEDIUM |
| F-IL10 | Missing checksum verification | File uploaded without independently verified integrity check when provider contract requires it | LOW |

## Investigation Targets (Not Yet Confirmed Defects)

| Finding ID | Category | Description | Required Verification |
|---|---|---|---|
| F-IL11 | Concurrent attachment creation race | Two simultaneous attachments to same resource; potential duplicate or corruption | Test via actual PostgreSQL concurrent connections |
| F-IL12 | File deletion overlapping upload completion | Delete operation initiates while upload completion is in flight | Test race boundary conditions |
| F-IL13 | Stale-worker file modification | Old worker modifies file metadata after lease expiration and new generation | Test fencing enforcement |
| F-IL14 | Provider-specific ETag semantics | Provider ETag may not be cryptographic checksum; semantics unclear without provider documentation | Review provider SDK docs; document limitations |
| F-IL15 | Temporary upload classification | Pending upload exists but expiration/not-yet-completed; classification ambiguous | Test lifecycle state transitions |
| F-IL16 | Orphaned metadata after worker crash | Worker crashes after DB write but before storage object fully visible | Test crash recovery scenarios |
| F-IL17 | Cross-category object_key reuse | object_key unique within table but could conflict if table structure changes | Document as design constraint; not currently enforceable across tables |

## Existing Protections (Already in Place)

| Protection | Mechanism | Status |
|---|---|---|
| Cross-tenant isolation | `app_security.validated_membership_institution()` RLS on all 3 attachment tables | VERIFIED — all 12 RLS policies active |
| Object key uniqueness | UNIQUE constraints: assignment_attachments(institution_id, position), content_attachments(object_key), support_case_attachments(institution_id, object_key) | VERIFIED — constraints enforced |
| FK integrity | All FKs ON DELETE RESTRICT — no automatic cascade erasure | VERIFIED — 6 FK constraints across 3 tables |
| Lifecycle state (content only) | `storage_state` ENUM (pending_upload/ready/cleanup_pending) on content_attachments | VERIFIED — CHECK constraint active |
| Size enforcement | CHECK constraints on byte_size per table | VERIFIED — 3 CHECK constraints active |
| Historical preservation | ON DELETE RESTRICT on all FKs; no automatic cascade | VERIFIED — protects evidence |

## Confirmed Race Conditions and Concurrency Risks

| Scenario | Preconditions | Existing Protection | Gap |
|---|---|---|---|
| Two workers claim same attachment | Concurrent INSERT INTO assignment_attachments with same assignment_id + position | UNIQUE(assignment_id, position) constraint + RLS institution_id filter | UNIQUE constraint raises error; application must handle duplicate key gracefully; may require retry logic |
| Concurrent attachment creation to same resource | Two INSERTs with same assignment_id, different positions, same institution | UNIQUE(assignment_id, position) prevents position collision; RLS filters by institution | Position collision prevented; different positions allowed simultaneously |
| Upload completion overlapping deletion | UPDATE content_attachments storage_state = 'ready' while DELETE runs | No shared lock across DB + storage boundary; RLS applies to both | Potential race: DB state may reflect 'ready' while storage object being deleted; application must verify object existence before assuming readiness |
| Stale-worker after lease expiry | Worker A stops renewing; lease expires; Worker B acquires; Worker A resumes and issues storage API call | Lease generation fence in durable_jobs (Prompt 27) protects DB mutations; does NOT fence external storage API calls | **GAP**: Prompt 27 fencing protects DB operations only; external storage calls require provider-specific protection (documented in threat model) |
| Object key reuse after deletion | DELETE from assignment_attachments; later INSERT with same assignment_id + position | UNIQUE constraint prevents reuse within same transaction scope; across transactions, reuse possible if no intervening row | Application must not reuse object_key; DB constraint only prevents concurrent same-transaction reuse |
| Cross-table object_key collision | content_attachments.object_key UNIQUE vs assignment_attachments.file_key (no UNIQUE) | Different tables; no cross-table uniqueness | **Intentional**: different attachment categories may have independently assigned keys; not a defect |

## Required Remediation Actions

| Finding | Remediation | Priority | Prompt 28 Scope |
|---|---|---|---|
| F-IL01 through F-IL07 | Already addressed via existing constraints + RLS + FK RESTRICT; documented for verification | MEDIUM | Verification only — no new DB changes required |
| F-IL08 | Prompt 27 fencing protects DB; external storage protection requires provider-specific mechanisms; document limitation | HIGH | Document in threat model; no universal fencing for external storage |
| F-IL09 | Classify unknown outcomes as reconciliation-required; do not assume success | MEDIUM | Add outcome classification logic in upload completion code |
| F-IL10 | Document limitation; checksum verification optional per business contract | LOW | Add optional checksum field to content_attachments if business requires |
| F-IL11 through F-IL17 | Test via actual PostgreSQL concurrent verification; document results | MEDIUM | Run actual concurrent verification tests; document outcomes |

## Arabic Summary (First Pass)

### أولاً — الحالات المؤكدة

1. **F-IL01**: إحالات عبر مؤسسات — محاولة إنشاء مرفق باستخدام معرّفات ملف مؤسسة أخرى
2. **F-IL02**: كائنات تخزين منسية — وجودmetadata في قاعدة البيانات تشير إلى كائنات تخزين مفقودة
3. **F-IL03**:Association خاطئة — محاولة إكمال الرفع باستخدام object_key أخرى
4. **F-IL04**: إكمال الرفع المكرر — إنشاء ملفات مكررة لنفس الرفع المنطقي
5. **F-IL05**: حالة خاطئة — marked READY دون التحقق المطلوب
6. **F-IL06**: إعادة.assigning غير مصرح بها — تحديث metadata الملف للإشارة إلى مستخدم أو مورد آخر دونauthorization
7. **F-IL07**: فقدان الأدلة التاريخية — حذف أو overwriting المرفقات الأكاديميةRequired دون الحفاظ على المحتوى السابق
8. **F-IL08**: عملياتWorker قديم — استمرار العملية بعد انتهاء صلاحية الحجز; محاولات التعديل أو الحذف في التخزين الخارجي
9. **F-IL09**: نتيجة خارجية مجهولة — النتيجة (نجاح/فشل/تأخير)分类非明确; النظام يفترض النجاح
10. **F-IL10**: التحقق من checksum — رفع الملف دون التحقق من целостность المعتمدة عند مطالبة مزود الخدمة

### ثانيًا —Targets التحقيق (غير مؤكدة بعد)

1. **F-IL11**: حالة corrida المرفقات المتزامنة — محاولتا إنشائي مرفقين في نفس اللحظة لنفس المورد
2. **F-IL12**: حذف الملف المتداخل مع إكمال الرفع — عملية الحذف تبدأ بينما إكمال الرفع جاري
3. **F-IL13**: تعديل worker قديم — عملية worker قديمة تعدل metadata الملف بعد انتهاءالحجز وإنشاء Generation جديدة
4. **F-IL14**: دلالات ETag الخاصة بالمزود — ETag المزود قد لا يكون checksum تشفيري; المعاني غير واضحة دون مستندات مزود الخدمة
5. **F-IL15**: تصنيف الرفع المؤقت — الرفعpending موجود لكن期限/لا يكتمل; التصنيف غموض
6. **F-IL16**: metadata منسية بعد تعطل worker — worker يتعطل بعد كتابة DB لكن قبل ظهور كائن التخزين بالكامل
7. **F-IL17**: إعادة استخدام object_key عبر الجداول — object_key فريد داخل الجدول ولكن يمكن حدوث تعارض إذا تغيرت هيكل الجدول

### ثالثًا —الحماية القائمة

1. العزل عبر المؤسسات: RLS `validated_membership_institution()` على جميع جداول المرفقات الثلاث — مفعل
2.Uniqueness keys: Constraints唯一: assignment_attachments(institution_id, position)، content_attachments(object_key)، support_case_attachments(institution_id, object_key) — مفروضة
3. سلامةForeign Keys: جميع FKs ON DELETE RESTRICT — لا إلغاء cascade تلقائي — مفروضة
4. حالة دورة الحياة (فقط content): `storage_state` ENUM (pending_upload/ready/cleanup_pending) على content_attachments — Constraint CHECK مفعل
5. إنفاذ الحجم: Constraints CHECK على byte_size لكل table — 3 Constraints مفروضة
6. الحفاظ على الأدلة التاريخية: ON DELETE RESTRICT على جميع FKs; لا إلغاء cascade تلقائي — مفروضة

### رابعًا — مخاطر السباقات والثبات المتزامن

1. escenario: يتنافسان workerان على نفس المرفق — محاولتا INSERT INTO assignment_attachments مع نفس assignment_id + position
   - الحماية الحالية: Constraint UNIQUE(assignment_id, position) + RLS institution_id filter
   - الثغرة: Constraint يرفع خطأ; التطبيق يجب أن يتعامل مع_key المكرر بشكل لائق; قد يتطلب منطق Retry

2. السيناريو: إنشائي مرفقين متزامنين لنفس المورد — INSERTين بـ نفس assignment_id، مواقع مختلفة، نفس institution
   - الحماية الحالية: UNIQUE(assignment_id, position) يمنع تصادم الموقع; RLS يفلتر institution
   - الفجوة: تصادم الموقع منع؛ مواقع مختلفة تسمح بال同時

3. السيناريو: إكمال الرفع المتداخل مع الحذف — UPDATE content_attachments storage_state = 'ready' بينما läuft DELETE
   - الحماية الحالية: لا يوجد Lock مشترك عبر Boundary DB + التخزين; RLS يسري على كلاهما
   - الفجوة: قد تعكس State DB 'ready' بينما كائن التخزين يُحذف; التطبيق يجب أن يتحقق من وجود الكائن قبل الافتراض بالاستعداد

4. السيناريو: worker قديم بعد انتهاء الحجز —worker A يتوقف عن التجديد; انتهاء الحجز;worker B يستحوذ;worker A يستأنف ويصدر اتصال API التخزين
   - الحماية الحالية: Generation fence في durable_jobs (Prompt 27) تحمي عمليات DB; لا تحميCalls API التخزين الخارجية
   - الفجوة: **fencing Prompt 27 يحمي عمليات DB فقط; حماية التخزين الخارجي تتطلب آليات محددة للمزود (توثيق في threat model)**

5. السيناريو: إعادة استخدام object_key بعد الحذف — DELETE FROM assignment_attachments; لاحقًا INSERT بنفس assignment_id + position
   - الحماية الحالية: Constraint UNIQUE يمنع إعادة الاستخدام داخل نطاقTransaction نفسه; عبر transactions، إعادة الاستخدام ممكنة إذا لم تكن هناك row وسيطة
   - يجب على التطبيق عدم إعادة استخدام object_key; Constraint DB يمنع إعادة الاستخدام المتزامن فقط

6. السيناريو:Collision object_key عبر الجداول — content_attachments.object_key UNIQUE vs assignment_attachments.file_key (لا يوجد UNIQUE)
   - Different tables; no cross-table uniqueness — **مقصود**: categories مختلفة من المرفقات قد يكون لها keys مُعيّنة بشكل مستقل; ليس عيباً

## Required Remediation Actions (مطلوب اتخاذ إجراءات العلاج)

1. **F-IL01 عبر F-IL07**: معالج بالفعل via existing constraints + RLS + FK RESTRICT; موثق للتحقق | MEDIUM | verification only — no new DB changes required
2. **F-IL08**: fencing Prompt 27 يحمي DB; protection التخزين الخارجي يتطلب آليات محددة للمزود; توثيق limitation | HIGH | document in threat model; no universal fencing for external storage
3. **F-IL09**: تصنيف النتائج غير المعروفة على أنها reconciliation-required; لا تفترض النجاح | MEDIUM | Add outcome classification logic in upload completion code
4. **F-IL10**: توثيق limitation; التحقق من checksum اختياري per contract العمل | LOW | Add optional checksum field to content_attachments if business requires
5. **F-IL11 عبر F-IL17**: Test via actual PostgreSQL concurrent verification; document results | MEDIUM | Run actual concurrent verification tests; document outcomes