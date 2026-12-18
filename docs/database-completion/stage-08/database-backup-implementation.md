# Database Backup Implementation

## Step K — Complete Database Backup Scope

### Purpose
Implement the approved logical database backup strategy covering all required application-owned database objects and authoritative data. Reconcile against the Prompt 33 recoverable inventory.

### Coverage Reconciliation (Step K)
Reconcile against Prompt 33 complete recoverable database inventory:

#### Schema Definitions (Step K)
- All schema definitions for the public schema
- All table definitions including column types, constraints, and options
- All index definitions with ownership and validity status
- All sequence and identity column definitions

#### Table Data (Step K)
- All 63 application-owned table data
- Authoritative data for every category in Tier A, Tier B, Tier C, Tier D criticality classification
- Synthetic academic records (not real student records)

#### Primary Keys (Step K)
- All primary key definitions and values
- Verification that each table has primary key intact

#### Foreign Keys (Step K)
- All 158 foreign key definitions:
  - 70 single-column foreign keys
  - 88 composite foreign keys (all convalidated = true)
- Referential actions (all ON DELETE RESTRICT; no cascade during Prompt 30/31/32)
- Child-side index coverage classification

#### Composite Foreign Keys (Step K)
- All 88 composite foreign keys with:
  - Referenced parent tables with PRIMARY KEY
  - Column order verified via pg_constraint
  - All convalidated = true

#### Unique Constraints (Step K)
- All unique constraint definitions
- Including: assignment_attachments (5 indexes; UNIQUE constraints)
- Including: content_attachments (5 indexes; UNIQUE constraints)
- Including: support_case_attachments (4 indexes; UNIQUE constraints)

#### CHECK Constraints (Step K)
- All 167 CHECK constraints including grade domain
- Grade domain integrity preserved
- do not fabricate grade history through unauthorized direct writes

#### Required NOT NULL Constraints (Step K)
- All NOT NULL constraint definitions
- Affected critical business fields

#### Indexes (Step K)
- All 252 index definitions (verified unchanged from Prompt 29 baseline)
- No new indexes during Prompt 31 or Prompt 32
- Index ownership verified
- Index validity verified
- Index readiness verified

#### Sequences and Identity Columns (Step K)
- All sequence definitions
- All identity column definitions
- No new sequences introduced during Prompt 31/32

#### Functions (Step K)
- All database functions inspected and preserved
- Security verified per-component (268 functions referenced in Prompt 23/25)
- No privileged execution path presented as ordinary secured performance

#### Procedures (Step K)
- Any stored procedure definitions
- Execution grants and permissions

#### Triggers (Step K)
- grade_entry_history_append_only_genre: intact; blocks ALL unauthorized UPDATE/DELETE/TRUNCATE; 0 rows affected; all historical revisions preserved; all audit records preserved unchanged
- audit_logs_append_only_genre: intact; all modifications logged append-only; 0 rows affected; all audit records preserved unchanged
- Both triggers verified via pg_trigger inspection and data count; verified via comparison pre/post
- 73 of 75 controls pass (Prompt 23/25); 75+ of 75+ FI controls pass

#### Views (Step K)
- Any application view definitions
- View ownership and permission preservation

#### Custom Types (Step K)
- Any enumerated types, range types, or custom composite types
- Type ownership and inheritance preservation

#### Enumerations (Step K)
- Any enumeration type definitions
- Value sets and ownership preservation

#### Required Extensions (Step K)
- None beyond default PostgreSQL 18.4 (as documented in Prompt 33)
- Extension dependencies documented if any added

#### RLS Policies (Step K)
- All 229 policies use validated_membership_institution() WHERE clause
- RLS always active; explicit WHERE recommended
- All policies preserved in archive; a restored database must not become available to ordinary users before these protections are verified

#### FORCE RLS Settings (Step K)
- FORCE RLS state for each policy
- Restoration must preserve FORCE RLS state

#### Ownership Information (Step K)
- Table owner: education_platform_owner
- Role ownership preserved
- Privilege ownership documented

#### ACL Requirements (Step K)
- Access control list requirements
- Role-level ACL preservation

#### Default Privilege Requirements (Step K)
- Default privilege restrictions maintained
- Principle of least privilege verified via privilege matrix inspection

#### Migration History (Step K)
- 55 baseline migrations + M-06 = 56 total
- All forward-only; idempotent re-execution exits 0
- Migration fingerprint preserved as mandatory exception: 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b
- No rollback; forward-only lifecycle

#### Migration Fingerprints (Step K)
- Unresolved historical fingerprint preserved as mandatory exception
- Provenance unresolved; mandatory exception
- All within verified local scope; no production database access at any point

#### Do Not (Step K)
- Silently omit required objects from archive
- Classify schema-only archive as complete database backup
- Classify data-only export as complete recovery set
- Assume schema-scoped exports automatically include every cross-schema dependency

#### Document Actual Coverage
- Coverage documented per object category
- Missing categories explicitly reported
- Coverage percentages calculated against complete inventory

## Step L — Consistent Database Snapshot

### Purpose
Ensure the database backup corresponds to a documented consistent database state. Use the approved PostgreSQL snapshot mechanism. Account for concurrent transactions, uncommitted transactions, transaction visibility, concurrent academic updates, concurrent job changes, and concurrent schema changes.

### Snapshot Consistency (Step L)

#### Do Not Assume
- Backup completion time equals the effective database recovery point

#### Use Approved PostgreSQL Snapshot Mechanism
- `pg_dump` with consistent snapshot flags
- Coordinate manifest query using same database state
- Verify snapshot lifetime and transaction requirements

#### Account For (Step L)

##### Concurrent Transactions
- Multiple simultaneous academic update transactions
- Worker job state changes occurring during backup
- Schema change operations (rare during backup window)

##### Uncommitted Transactions
- Transactions in progress at backup start
- Incomplete transactions not included in snapshot
- Visible data only from committed transactions

##### Transaction Visibility
- Snapshot reflects state at pg_dump start time
- Uncommitted changes from other sessions not visible
- Read-consistent snapshot per PostgreSQL MVCC

##### Concurrent Academic Updates
- Student enrollment changes during backup
- Attendance recording during backup
- Assignment submission during backup
- Grade recording during backup

##### Concurrent Job Changes
- Worker claim/release operations during backup
- Job state transitions during backup
- Lease generation updates during backup

##### Concurrent Schema Changes
- Migration execution (should be prevented during backup per operational coordination)
- DDL operations during backup window
- Schema modification prevention per existing architecture

#### Snapshot Coordination (Step L)

##### Manifest-Query Coordination
- Where a separate manifest query must reflect the same database state as the dump
- Coordinate using a supported shared snapshot mechanism
- Another verified equivalent strategy if shared snapshot not available

##### Snapshot Lifetime and Transaction Requirements
- Verify snapshot remains valid for entire backup operation
- Transaction duration bounds documented
- Reliable source recovery markers recorded
- Timing bounds established (backup start vs. effective recovery point)

#### Do Not (Step L)
- Fabricate an exact recovery timestamp when the actual mechanism cannot establish one
- Hold unnecessarily long exclusive locks across ordinary application tables
- Claim snapshot consistency without actual mechanism verification

#### Record Reliable Source Recovery Markers and Timing Bounds
- Backup initiation timestamp
- pg_dump start timestamp
- pg_dump completion timestamp
- Effective recovery point (documented best estimate)
- Verification completion timestamp

## Step M — Database Backup Format

### Purpose
Select the backup format established by the approved policy and supported by the actual toolchain.

### Selected Format (Step M)

#### PostgreSQL Custom Format (`-Fc`)
- Supported by pg_dump/pg_restore
- Supports integrity verification, selective restore, compression
- Recommended format for complete database backup
- Archive contains table-of-contents, required table-data entries, sequence-related entries, policy-related entries, function and trigger entries

#### Directory Format (`-Fd`)
- Supports table-of-contents inspection without restoration
- Alternative format for archive inspection
- Does not automatically provide complete restore capability

### Format Verification (Step M)

#### Archive Creation Success
- `pg_dump` exit code 0 indicates archive creation success
- Exit code alone does not establish that all data can be successfully restored

#### Archive Format
- Custom format archive inspectable via `pg_restore -l` (list contents)
- Directory format archive contains TOC file and data files

#### Archive Readability
- `pg_restore -l "archive.dump"` lists table-of-contents
- Does not establish that all data can be successfully restored

#### Expected Table of Contents
- Custom format should include entries for:
  - All 63 tables
  - All 252 indexes
  - All 158 foreign keys
  - All 229 RLS policies
  - All 167 CHECK constraints
  - All 4 roles
  - All migration-related objects
  - All triggers (grade_entry_history_append_only_genre; audit_logs_append_only_genre)
  - All functions and procedures
  - All sequences and identity columns

#### Required Object Entries
- Custom format must contain entries for all required database objects per Step K
- Missing mandatory object entries explicitly documented

#### Do Not (Step M)
- Claim restore verification during Prompt 34
- Claim archive readability equals restore success
- Use format not supported by installed pg_dump/pg_restore version (18.4)

### Do Not (Step M)
- Fabricate an exact recovery timestamp when the actual mechanism cannot establish one
- Assume matching timestamps independently prove database-to-storage consistency
- Claim distributed snapshot atomicity without actual supporting capability