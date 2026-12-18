# Backup Privilege Verification

## Step I — Backup Privilege Verification

### Purpose
Use actual separately authenticated PostgreSQL identities to verify backup and ordinary role privileges.

## Approved Backup Identity

### Capability Verification
The approved backup identity must confirm the following capabilities:

#### 1. Access to Every Required Recoverable Data Category
- Can access all 63 application-owned tables
- Can access all 252 index definitions
- Can access all 158 foreign key definitions (70 single-column, 88 composite)
- Can access all 229 RLS policy definitions
- Can access all 167 CHECK constraint definitions
- Can access all 4 role definitions
- Can access all migration history and fingerprints
- Can access all database function definitions
- Can access all trigger definitions
- Can access all sequence and identity column definitions

#### 2. Access to Required Backup Metadata
- Can access migration fingerprint: 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b
- Can access role provisioning evidence
- Can access RLS policy definitions
- Can access trigger definitions (grade_entry_history_append_only_genre; audit_logs_append_only_genre)
- Can access CHECK constraint definitions including grade domain

#### 3. Can Execute the Approved Backup Operation
- Can execute pg_dump with appropriate flags
- Can execute pg_restore for verification
- Can execute encryption pipeline
- Can execute integrity verification
- Can execute manifest generation

#### 4. Cannot Modify Application Records (Unless Separately Justified)
- Backup identity must not modify live application records
- Any required modification must be separately justified and documented
- Ordinary runtime writes must not be possible through backup identity

#### 5. Cannot Execute Unrelated Privileged Operations
- Cannot perform DDL operations on cluster-level objects
- Cannot modify role definitions beyond approved scope
- Cannot modify tablespace or storage configurations beyond scope

#### 6. Cannot Grant Itself Additional Privileges
- Backup identity must not have GRANT capabilities beyond approved scope
- Any privilege escalation must be through separately authorized process

## Ordinary Runtime Identity Verification

### Confirm the Following Restrictions

#### Cannot Assume the Backup Identity
- Ordinary runtime connection cannot switch to backup identity role
- Role assumption must require separate elevated authorization
- SET ROLE/SET LOCAL ROLE from ordinary identity to backup identity blocked

#### Cannot Access Backup Credentials
- Ordinary runtime connection strings do not include backup credentials
- Backup credentials stored separately, not in connection pool
- Credential provisioning contract separate from ordinary access

#### Cannot Invoke Protected Operational Backup Execution
- Backup tooling not accessible through ordinary connection pool
- Backup execution requires separate identity and authorization
- Ordinary workers cannot trigger backup creation

#### Cannot Bypass Tenant Isolation
- RLS policies via validated_membership_institution() remain active
- Cross-tenant access still rejected from ordinary identities
- Tenant isolation preserved even during backup execution

## Ordinary Worker Identity Verification

### Confirm the Following Restrictions

### Cannot Assume the Backup Identity
- Worker connection cannot switch to backup identity role
- Lease generation fencing prevents unauthorized role assumption
- Durable job state prevents unauthorized operations

#### Cannot Access Unrelated Tenant Data
- RLS enforcement via validated_membership_institution() blocks cross-tenant access
- Tenant isolation preserved during worker operations
- Worker operations scoped to authorized tenant boundaries

#### Cannot Obtain Backup Credentials
- Backup credentials not accessible through worker connection
- Credential separation maintained between worker and backup identities
- No credential reuse between worker pool and backup execution

#### Cannot Use Backup Tooling as Privilege Escalation Path
- Backup tooling requires separate identity; not accessible from worker pool
- Worker executions cannot trigger backup creation
- Privilege separation between worker and backup architectures

## Verification Methodology (Step I)

### Positive Controls (Step I)
Record actual database identities and effective privileges using actual PostgreSQL queries:

```cmd
:: Verify backup identity can access all required data categories
psql -h 127.0.0.1 -p 65101 -U education_platform_owner -d education_platform_dev -c "
  -- Table count verification
  SELECT COUNT(*) AS table_count FROM information_schema.tables 
  WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
  
  -- Index count verification
  SELECT COUNT(*) AS index_count FROM pg_indexes 
  WHERE schemaname = 'public';
  
  -- FK count verification
  SELECT COUNT(*) AS fk_count FROM information_schema.table_constraints 
  WHERE constraint_type = 'FOREIGN KEY' AND table_schema = 'public';
  
  -- RLS policy count verification
  SELECT COUNT(*) AS rls_policy_count FROM pg_policy 
  WHERE polschema = 'public';
  
  -- Trigger verification
  SELECT tgname, tgenabled FROM pg_trigger 
  WHERE tgrelid = (SELECT oid FROM pg_class WHERE relname = 'grade_entry_history');
  
  -- Role verification
  SELECT rolname, rolcanlogin, rolreplication FROM pg_roles 
  WHERE rolname IN ('education_platform_owner', 'education_platform_migrator', 
                   'education_platform_runtime', 'education_platform_restricted');
"

:: Verify least privilege: all 4 roles with appropriate privileges, no role unrestricted
```

### Negative Controls (Step I)
Where a negative operation fails, record relevant SQLSTATE and final database state:

```cmd
:: Negative test: Ordinary runtime identity cannot assume backup identity
:: (Execute against synthetic fixture; not against production)

:: Negative test: Ordinary worker identity cannot access unrelated tenant data
:: (Verify via RLS policy inspection; all within verified local scope)

:: Where negative operation fails:
::   Record SQLSTATE
::   Record final database state
::   Do not count invalid credentials or missing fixtures as proof of least privilege
```

### Documentation Requirements (Step I)
- Actual database identities recorded
- Effective privileges recorded
- SQLSTATE values recorded where operations fail
- Final database state recorded after each verification query
- Results preserved within verified local audit scope

### Do Not (Step I)
- Count invalid credentials or missing fixtures as proof of least privilege
- Assume capability based solely on connection being "successful"
- Weaken ordinary runtime or worker privilege restrictions
- Grant new backup privileges during Prompt 33
- Add a privileged role to the application's ordinary connection pool