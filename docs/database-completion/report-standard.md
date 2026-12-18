# Database Completion Program — Prompt Report Standard

Create one factual report for every authorized numbered prompt at
`stage-NN/prompt-NN-report.md`. Do not create future completion reports before
those prompts are authorized and completed. Use the exact status and readiness
decision required by that prompt.

## Required report sections

1. **Identification:** prompt number, stage, objective, actual completion
   status.
2. **Starting state:** branch, HEAD, working-tree status, and prior evidence.
3. **Evidence:** inspected paths, source references, historical records,
   current verification, and unavailable evidence.
4. **Implementation:** changed files and database objects, security and
   compatibility impact. If documentation-only, say so explicitly.
5. **Verification:** commands/tests actually run, exact outcomes, failures,
   skipped checks, and checks not run.
6. **Handoff:** findings, dependencies, production limitations, prerequisites
   for the next prompt, readiness decision.
7. **Safety:** source/database/production changes, credentials, Git operations,
   and deployment.

## Evidence labels

Use the labels defined in [README](README.md): `SOURCE VERIFIED`,
`HISTORICAL AUDIT EVIDENCE`, `SUPPLIED REPORT EVIDENCE`, `LOCAL RUNTIME
VERIFIED`, `AUTOMATED TEST VERIFIED`, `RESTRICTED-ROLE VERIFIED`,
`DOCUMENTATION ONLY`, `NOT VERIFIED`, `NOT APPLICABLE`, and `BLOCKED`.

Clearly separate historic results from fresh execution. A plan, prompt, or
documentation entry is not proof that its implementation occurred.

## Reporting rules

- Do not claim a test, migration, database connection, restore, or benchmark
  passed unless it was actually executed against the named safe target.
- Record prohibited or intentionally skipped operations as not run and state
  why.
- Never include secrets, connection strings, credentials, tokens, or real
  learner/user records.
- Preserve production verification as a separate status.
- A documentation-only prompt does not resolve the findings it records.
- Preserve initial and final Git state; do not imply a clean tree when authorized
  documentation changes remain.
- End with the precise readiness decision required by the prompt. Do not start
  the following prompt automatically.
