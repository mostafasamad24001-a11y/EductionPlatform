---
name: Imported setup boundaries
description: Why the imported project's Replit demo remains local-only and is not a release-ready deployment.
---

Preserve the imported platform's loopback-only development authentication contract.
Do not relax its database or caller checks merely to use hosted infrastructure.

**Why:** The request was to run the existing import with minimal changes, not to migrate authentication, storage, or the database. A workspace demo must not imply production readiness.

**How to apply:** Follow the setup boundaries in replit.md. Any move to hosted authentication or durable production data is separate work requiring explicit scope. Runtime smoke success is not evidence that the broader imported code passes release gates.

Production web builds must require hosted authentication plus valid HTTPS API and Supabase public settings. Only the explicit native-development target may include local endpoints or local demo auth.

**Why:** Vite previously completed a production-mode build when those public settings were absent, leaving a bundle that could fail only when opened.

**How to apply:** Keep the release check in the build configuration and test both missing-setting rejection and the local-development exception. Never substitute example values for real production settings.

For Capacitor development auth, keep the rotating refresh credential in the canonical HttpOnly cookie and keep access/CSRF values in memory. Adapt only the native cookie transport; do not add Preferences, localStorage, or another token store unless explicitly authorized.

**Why:** The native integration must preserve the existing session and CSRF safeguards rather than create a second authentication architecture.

**How to apply:** Native origin detection may adjust Secure/SameSite cookie attributes and enable a CSRF bootstrap, but must never grant identity or bypass loopback, CSRF, or authorization checks.

Serialize Replit's local PostgreSQL status-check/start sequence across concurrent workflow launches with an OS file lock around the same data directory.

**Why:** Concurrent startup attempts can both observe a missing postmaster marker and race while PostgreSQL creates it, leaving the sign-in API unavailable.

**How to apply:** Keep the lock limited to checking or starting the existing local database; never initialize a second data directory or remove a lock file while a database process may still own it.
