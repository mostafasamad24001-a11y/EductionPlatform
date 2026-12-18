# Start here — clean source snapshot

1. Unzip to a new folder. Keep the original archive and its Git history as a backup.
2. Create a new private GitHub repository, or use a reviewed branch of the original repository. This export intentionally has no .git directory. Never force-push over existing history.
3. Review the files for local/organization-specific credentials before any remote upload.
4. Use the Node version in .nvmrc and pnpm version pinned in package.json (9.15.4). On a suitable machine:
   ```sh
   pnpm --version
   pnpm install --frozen-lockfile
   pnpm run build:packages
   pnpm run typecheck
   pnpm run build
   ```
5. For local database work, copy .env.example to .env on your own machine and configure distinct disposable local development and test databases; use the existing official local preparation tools. Do not use a production/cloud database for testing. The previous port 55449 is not assumed reachable in a new environment; do not reuse corrupted 52551.
6. Run the complete test commands only after verifying the isolated database, dependency installation, and role provisioning. No fresh environment is included in this source snapshot.
7. For Android/iOS, web bundles are intentionally excluded. Only sync native assets after a successful web build and after verifying the native environment/configuration.
8. Read the original 40-prompt plan in attached_assets/ and docs/database-completion/; continue Prompt 29/40. Do not restart or mark prior unresolved requirements complete.

See CLEANUP-REPORT.md for the exact cleanup and verification scope.
