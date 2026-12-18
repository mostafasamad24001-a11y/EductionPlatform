# Default Privilege Security Contract — Prompt 12

**Status:** `IMPLEMENTED` and `LOCALLY VERIFIED` for the disposable PostgreSQL 18.4 target; `DOCUMENTED` for hosted-provider limitations and request-role residuals.

This contract defines how privileges are assigned to objects created after Prompt 12. It does not alter provider-managed defaults, does not create roles, and does not grant broad compatibility privileges.

## 1. Actual object-creation identities

| Identity | Attributes | Role in creation | Default ACL scope |
|---|---|---|---|
| `education_platform_migrator` | LOGIN, NOINHERIT, non-superuser, SET-only membership in `education_platform_owner` | Migration login; can create objects directly after `RESET ROLE` | Global defaults installed `FOR ROLE education_platform_migrator` |
| `education_platform_owner` | NOLOGIN, non-superuser, designated object owner | Assumed by the migration session through `SET ROLE`; owns application objects | Global defaults installed `FOR ROLE education_platform_owner` |
| `education_platform_runtime` | LOGIN, NOINHERIT, SET-only membership in `education_platform_restricted` | Application runtime; not an object creator in the verified path | No default ACL policy installed; no object ownership found |
| `education_platform_restricted` | NOLOGIN, NOINHERIT, non-superuser | Request-scoped application role; not an object creator | No default ACL policy installed |
| `p10_cluster_admin` | Disposable-cluster administrator | Provisioning/verification only; no application object creation in the hardened migration path | Out of application contract |

PostgreSQL applies default ACLs according to the role that actually creates an object. Membership is not sufficient to inherit another role's defaults, so both real creation identities were configured explicitly.

## 2. Baseline findings

- Before `0054`, `pg_default_acl` contained **0** rows.
- New functions consequently received the built-in PUBLIC EXECUTE privilege.
- New types received implicit PUBLIC USAGE where applicable.
- The migrator's defaults could not be inferred from the owner role's defaults because `NOINHERIT` and `SET`-only membership prevent implicit application.
- Schema-specific REVOKEs alone would not have removed effective privileges inherited from global defaults, so the migration uses global default privilege statements.

## 3. Final policy

Migration `0054_public_privilege_hardening.sql` installs, for the active creation identity and for both named creation roles:

```sql
ALTER DEFAULT PRIVILEGES REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES REVOKE ALL ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES REVOKE ALL ON TYPES FROM PUBLIC;
```

The role-specific statements are guarded by role existence because cluster-level role provisioning can occur separately from schema migration.

Final catalog state in both `education_platform_dev` and `education_platform_test`:

| Grantor | Schema scope | Object type | Grantee | Privilege |
|---|---|---|---|---|
| `education_platform_migrator` | global (`-`) | `T` tables | `education_platform_migrator` | USAGE |
| `education_platform_migrator` | global (`-`) | `f` functions | `education_platform_migrator` | EXECUTE |
| `education_platform_owner` | global (`-`) | `T` tables | `education_platform_owner` | USAGE |
| `education_platform_owner` | global (`-`) | `f` functions | `education_platform_owner` | EXECUTE |

PUBLIC entries: **0**. Schema-specific default ACL entries: **0** in the verified target. The four rows above are PostgreSQL's explicit representation of creator self-privileges after PUBLIC defaults are revoked.

## 4. Future-object rules

| New object category | Default for PUBLIC | Default for low-privilege login | Required path for access |
|---|---|---|---|
| Table | No SELECT/INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER | none | Explicit minimal grant to an approved role |
| Sequence | No USAGE/SELECT/UPDATE | none | Explicit minimal grant |
| Function or procedure | No EXECUTE | none | Explicit grant to the exact signature and approved role |
| Type | No USAGE | none | Explicit grant where required |
| View | No SELECT (built from restricted base objects) | none | Explicit grant after verifying underlying-object access |
| Schema | No CREATE for untrusted roles in restricted application schemas | none | Provisioning contract only |

`GRANT ALL` is not used as a compatibility mechanism. Replacement grants must be minimal and traceable to the runtime privilege inventory.

## 5. Function execution defaults

The important default is PUBLIC EXECUTE on newly created functions. This is denied for both creation identities.

The final catalog contains **69** application-owned functions: 68 in `app_security` and one trigger function in `public`. Of the 68 `app_security` functions, 57 are SECURITY DEFINER and 11 are SECURITY INVOKER. All 69 are owner-owned and pinned to `search_path=pg_catalog, pg_temp`; 0 have PUBLIC EXECUTE; 0 are directly executable by the runtime login.

`0054` removed the 16 baseline PUBLIC EXECUTEs and conditionally restored approved role grants. `0055` created seven new worker functions under the no-PUBLIC default policy; those functions were explicitly revoked from PUBLIC and direct runtime and granted only to `education_platform_restricted`. This is positive evidence that the default policy applies to later migrations.

## 6. Migration compatibility

- The default-ACL statements run inside the forward-only migration sequence and are repeatable.
- Fresh replay on the marked disposable cluster: `55 applied, 0 skipped (already applied)`.
- Repeated development migration run: `0 applied, 55 skipped (already applied)`.
- Role provisioning repeat: `already present education_platform_restricted (56 tenant tables + 1 read-only, 68 functions granted)`.
- Migration-runner and upgrade tests: 10/10 passed; migration validation: 8/8 passed.
- Existing ledger structure protection remains active. The PG18 compatibility fix restricts primary-key inspection to `c.contype = 'p'`; it does not bypass ledger validation.
- Historical migration SQL, fingerprints, ledger rows, and snapshots were not modified.

## 7. Verified future-object behavior

`packages/database/tests/default-privilege-hardening.db.test.ts` created real objects using the actual identities:

- Owner-created objects in `public`: table, sequence, enum type, SQL function, view.
- Migrator-created SQL function in a temporary schema owned by the migrator.
- Effective privilege inspection for PUBLIC, an unprivileged probe login, the restricted runtime path, and the approved roles.
- Minimal explicit grants were then applied to the restricted role and the authorized path was exercised.
- All controlled objects and the probe role were removed in cleanup.

Result: `3/3` tests in the focused default-privilege suite; `14/14` across the three Prompt 12 suites. Final evidence: `p12-new-tests-final.txt`.

## 8. Request-role grant classification

The no-PUBLIC default policy governs only PUBLIC. It does not narrow grants to `education_platform_authenticated` or `education_platform_anon`, which retain EXECUTE on 68/68 `app_security` functions from `0054`.

Classification:

- **Required (14 functions):** claim and RLS policy helpers — `application_user_id()`, `auth_subject()`, `institution_id()`, `is_platform_admin()`, `jwt_claims()`, `jwt_source()`, `membership_id()`, `parse_claims(text)`, `request_role()`, `safe_uuid(text)`, `session_request_role()`, `validated_membership_institution()`, `owns_membership(uuid)`, `self_application_user_id()`.
- **Overbroad residual (54 functions):** privileged worker, platform-admin, request, and guard functions not referenced by RLS policy expressions. They are fail-closed by role/session guards, but repository call paths use them through `education_platform_restricted`, not through request roles. Forward-only narrowing is recommended as a separately authorized change; it was not performed in Prompt 12.

## 9. PostgreSQL version and hosted limitations

- Locally verified on PostgreSQL 18.4 (`server_version_num=180004`).
- `ALTER DEFAULT PRIVILEGES` is per creating role and per database; it does not modify roles in other databases or hosted provider-owned defaults.
- Hosted Supabase creation identities, provider-managed roles, and extension-owned defaults were not contacted or changed. Their behavior is `NOT VERIFIED` and must be checked during production-specific verification.
- Future migrations executed by an unapproved identity would not inherit this policy; the provisioning contract must continue to use the designated migrator and owner identities.
- The readiness manifest contains stale wording about role grants and a local-only provisioning step; it is documented as a limitation and was not used as a production runbook.

## 10. Evidence references

- `C:\Users\Lenovo\AppData\Local\Temp\p12-final-inventory-dev.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-final-inventory-test.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-new-tests-final.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-migration-repeat-dev.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-role-prep-repeat.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-migration-tests-final.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-migration-validation-final.txt`
