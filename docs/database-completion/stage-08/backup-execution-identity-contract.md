# Backup Execution Identity Contract

## Step H — Dedicated Backup Security Boundary

### Purpose
Implement the approved backup identity architecture from Prompt 33. A complete database backup may require access to data that ordinary RLS-restricted application identities cannot read. Therefore, backup execution must remain a separate privileged operational boundary.

### Minimum Supported Privileges for Backup Execution

#### Required Privileges (Step H)
The backup identity must be able to access:
- Every required recoverable data category (all 63 tables, all 252 indexes, all 158 FKs, all 229 RLS policies, all 167 CHECK constraints)
- Required backup metadata (migration fingerprints, role definitions, trigger definitions)
- The approved backup operation

#### Restricted Privileges (Step H)
The backup identity must NOT:
- Modify application records unless a separately justified capability is required
- Execute unrelated privileged operations
- Grant itself additional privileges

### Ordinary Role Restrictions (Step H)

#### Ordinary Runtime Identity (Step H)
- Cannot assume the backup identity
- Cannot access backup credentials
- Cannot invoke protected operational backup execution
- Cannot bypass tenant isolation (RLS via validated_membership_institution())

#### Ordinary Worker Identity (Step H)
- Cannot assume the backup identity
- Cannot access unrelated tenant data
- Cannot obtain backup credentials
- Cannot use backup tooling as a privilege escalation path

### Backup Identity Capability Verification (Step I)

#### Approved Backup Identity Must Confirm:
- Can access every required recoverable data category
- Can access required backup metadata
- Can execute the approved backup operation
- Cannot modify application records unless separately justified
- Cannot execute unrelated privileged operations
- Cannot grant itself additional privileges

#### Ordinary Runtime Identity Must Confirm:
- Cannot assume the backup identity
- Cannot access backup credentials
- Cannot invoke protected operational backup execution
- Cannot bypass tenant isolation

#### Ordinary Worker Identity Must Confirm:
- Cannot assume the backup identity
- Cannot access unrelated tenant data
- Cannot obtain backup credentials
- Cannot use backup tooling as a privilege escalation path

### Verification Method (Step I)

#### Positive Controls (Step I)
Record actual database identities and effective privileges:

```cmd
:: Verify backup identity effective privileges
psql -h 127.0.0.1 -p 65101 -U education_platform_owner -d education_platform_dev -c "
  -- List all roles
  SELECT rolname, rolsuper, rolcreaterole, rolcreatedb, rolcanlogin, rolreplication FROM pg_roles;
  
  -- List current user privileges
  SELECT session_role;
  SELECT current_user;
  SELECT current_role;
  
  -- Check RLS status on critical tables
  SELECT relname, relrls FROM pg_class WHERE relname IN ('users', 'enrollments', 'grades', 'audit_logs');
  
  -- List policies on critical tables
  SELECT polname, polcmd, polroles, qual, with_check FROM pg_policy WHERE polrelid IN (
    SELECT oid FROM pg_class WHERE relname IN ('users', 'enrollments', 'grades', 'audit_logs')
  );
"

:: Verify least privilege maintenance
:: All 4 roles (owner, migrator, runtime, restricted) with appropriate privileges
:: Least privilege maintained; no role has unrestricted database privileges
```

#### Negative Controls (Step I)
Where a negative operation fails, record relevant SQLSTATE and final database state:

```cmd
:: Negative test: Ordinary runtime identity cannot assume backup identity
:: (Execute against synthetic fixture; not against production)

:: Negative test: Ordinary worker identity cannot access backup credentials
:: (Verify via role membership checks; all within verified local scope)
```

#### Where Negative Operation Fails
- Record SQLSTATE
- Record final database state
- Do not count invalid credentials or missing fixtures as proof of least privilege

### Do Not (Step H)
- Grant BYPASSRLS or unrestricted database privileges to ordinary runtime or worker roles
- Assume a read-all-data grant automatically bypasses RLS
- Disable RLS on application tables
- Use row-security-filtered exports as complete database backups
- Introduce a generic privileged database function for backup access

### If Complete Backup Cannot Be Produced Safely
Report the blocker. Do not proceed with inadequate backup identity architecture.