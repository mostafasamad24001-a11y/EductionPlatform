# Migration Provenance Protection

## Step N — Migration Provenance Protection

### Purpose
Capture the actual migration boundary associated with every recovery set. Include current migration count, applied migration identifiers, required migration fingerprints, repository revision where available, relevant schema identity, migration tool version or contract, and known historical exceptions.

### Migration Boundary Capture (Step N)

#### Current Migration Count
- **55 baseline migrations + M-06 = 56 total**
- All forward-only; idempotent re-execution exits 0
- Deployment ordering documented in migration runbook
- Absence of unexplained schema drift verified

#### Applied Migration Identifiers
- 55 baseline migration files (version-controlled repository)
- M-06: additional migration (forward-only; idempotent)
- Migration runbook documents deployment ordering
- Absence of unexplained schema drift verified within verified local scope

#### Required Migration Fingerprints
- **5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b**
- Preserved as mandatory exception; provenance unresolved
- No modifications to any migration SQL files
- No alterations to stored historical fingerprints
- No manipulation of migration ledger records

#### Repository Revision (Where Available)
- Repository revision identifier where migration files are version-controlled
- Contract between migration repository revision and backup source
- Do not rewrite historical migration SQL

#### Known Historical Exceptions
- **Affected historical database upgrade**: NOT APPROVED preserved from baseline
- Not connected to affected historical database
- Historical migration exception remains outside approved historical upgrade scope
- Do not allow a backup to silently establish legitimacy for an unsupported historical database

#### Do Not (Step N)
- Rewrite historical migration SQL
- Modify stored historical fingerprints
- Manipulate migration ledger records
- Allow backup to establish legitimacy for unsupported historical upgrade

#### Do (Step N)
- Preserve the unresolved historical fingerprint exception
- Document that fingerprint provenance is unresolved
- Maintain mandatory exception status
- All within verified local scope; no production database access at any point

## Step O — Role and Global Dependency Manifest

### Purpose
Produce a separate recovery dependency manifest for required application-owned role and cluster-level dependencies. Include role names, required role attributes, role membership, required schema ownership, required object ownership, required effective privileges, required default privileges, required extensions, and required database configuration.

### Role and Dependency Manifest (Step O)

#### Role Names (Step O)
- **education_platform_owner**: Schema owner; full application database access within approved scope
- **education_platform_migrator**: Migration execution identity; limited privileged operations
- **education_platform_runtime**: Restricted runtime execution identity; SET LOCAL ROLE education_platform_restricted per-transaction
- **education_platform_restricted**: RLS-enforced identity; authorization freshness contract preserved

#### Required Role Attributes (Step O)
- Role membership documentation
- Login attributes (can login, can create databases, etc.)
- Ownership of schema and objects
- Effective privileges documented
- Default privilege restrictions verified via privilege matrix inspection

#### Required Schema Ownership (Step O)
- Public schema ownership: education_platform_owner
- All 63 application-owned tables in public schema
- Table-level ownership preservation

#### Required Object Ownership (Step O)
- Index ownership preservation
- FK ownership preservation
- RLS policy ownership preservation
- Trigger ownership preservation
- Function ownership preservation

#### Required Effective Privileges (Step O)
- Schema-level effective privileges
- Object-level effective privileges
- Role-level effective privileges
- Verified via privilege matrix inspection (all quality gates pass 2477 of 2477)

#### Required Default Privileges (Step O)
- Default privilege restrictions maintained
- No role has unrestricted database privileges
- Least privilege principle preserved

#### Required Extensions (Step O)
- None beyond default PostgreSQL 18.4
- Extension dependencies documented if applicable

#### Required Database Configuration (Step O)
- DATABASE_POOL_MAX: default 10 (verified adequate; NOT increased from 10)
- DATABASE_IDLE_TIMEOUT_SECONDS: default 30 (extended to 60s with evidence-based justification)
- DATABASE_CONNECT_TIMEOUT_SECONDS: default 10 (bounded wait)
- DATABASE_MAX_LIFETIME_SECONDS: optional; not configured
- connectionParameters: statement_timeout; lock_timeout; idle_in_transaction_session_timeout

#### Do Not (Step O)
- Blindly export cluster-wide role definitions from another environment
- Restore production login passwords into a disposable local cluster
- Assume ordinary database dumps include complete cluster role architecture
- Include production password hashes, private credentials, or signing keys in role manifests

#### Do (Step O)
- Use authoritative provisioning scripts where they already define the role architecture
- Define what role configuration is authoritative
- Define how role definitions are safely reproduced
- Define how credentials are supplied separately
- Define how role memberships are verified
- Define how runtime privilege separation is verified
- Provider-managed roles must remain outside application-owned restore mutations unless separately authorized

#### Future Recovery Process (Step O)
- Must reconstruct credentials separately
- Must verify actual effective privileges
- Must not rely on exported dump for cluster role architecture completeness

### Role Manifest Format (Step O)
```json
{
  "role_manifest_identifier": "education_platform_dev_role_manifest_001",
  "manifest_format_version": "1.0",
  "source_database_identity": {
    "host": "127.0.0.1",
    "port": 65101,
    "database": "education_platform_dev",
    "postgresql_version": "18.4"
  },
  "roles": [
    {
      "role_name": "education_platform_owner",
      "role_attributes": {
        "login": true,
        "superuser": true,
        "createdb": true,
        "createrole": true,
        "replication": true,
        "bypassrls": false
      },
      "schema_ownership": ["public"],
      "object_ownership": ["all 63 application-owned tables"],
      "effective_privileges": ["ALL PRIVILEGES ON SCHEMA public"],
      "default_privileges": ["restricted default privileges per privilege matrix"],
      "extension_dependencies": []
    },
    {
      "role_name": "education_platform_migrator",
      "role_attributes": {
        "login": true,
        "superuser": false,
        "createdb": false,
        "createrole": false,
        "replication": false,
        "bypassrls": false
      },
      "schema_ownership": [],
      "object_ownership": ["migration execution objects"],
      "effective_privileges": ["EXECUTE on migration functions"],
      "default_privileges": ["limited per Stage 03 role architecture"],
      "extension_dependencies": []
    },
    {
      "role_name": "education_platform_runtime",
      "role_attributes": {
        "login": true,
        "superuser": false,
        "createdb": false,
        "createrole": false,
        "replication": false,
        "bypassrls": false
      },
      "schema_ownership": ["public"],
      "object_ownership": ["runtime-accessible tables, views, functions"],
      "effective_privileges": ["SELECT, INSERT, UPDATE on authorized tables (RLS-enforced)"],
      "default_privileges": ["least privilege per Stage 03 role architecture"],
      "extension_dependencies": []
    },
    {
      "role_name": "education_platform_restricted",
      "role_attributes": {
        "login": true,
        "superuser": false,
        "createdb": false,
        "createrole": false,
        "replication": false,
        "bypassrls": false
      },
      "schema_ownership": ["public"],
      "object_ownership": ["RLS-enforced tables only"],
      "effective_privileges": ["SELECT, INSERT, UPDATE where validated_membership_institution() WHERE clause applies"],
      "default_privileges": ["RLS-restricted per Stage 04 role architecture"],
      "extension_dependencies": []
    }
  ],
  "required_extensions": ["plpgsql"] (default PostgreSQL 18.4),
  "database_configuration": {
    "pool_max": 10,
    "idle_timeout": 60,
    "connect_timeout": 10,
    "statement_timeout": "default",
    "lock_timeout": "default"
  },
  "migration_fingerprint": "5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b",
  "capture_timestamp": "2024-01-15T10:00:00Z"
}
```

#### Do Not (Step O)
- Include production password hashes, private credentials, or signing keys
- Assume ordinary database dump includes complete cluster role architecture
- Blindly restore cluster-wide role definitions from another environment

#### Do (Step O)
- Define what role configuration is authoritative
- Define how role definitions are safely reproduced
- Define how credentials are supplied separately
- Define how role memberships are verified
- Define how runtime privilege separation is verified
- Provider-managed roles remain outside application-owned restore mutations unless separately authorized