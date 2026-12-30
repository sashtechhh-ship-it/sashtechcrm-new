# Dependency security update — 26 October 2026

## Changes and advisory verification

- Next.js and eslint-config-next: 15.5.27 -> 15.5.28. No framework major upgrade; React remains 18.2.0. GHSA-2464-fhr4-w9xw affects Next.js 10.0.0–15.5.27; GHSA-p3m5-59mp-jv5r / CVE-2026-94482 affects 13.0.0–15.5.27 (both also affect the separate 16.x line). Both are patched in 15.5.28.
- Sharp: already installed at 0.35.5; added an exact override so installs cannot resolve Next.js's allowed older 0.34.x line. The image advisory requires at least 0.35.5.
- Nodemailer: 10.0.16 -> 10.1.7. GHSA-8c8m-p3m8-cjg8, GHSA-m943-m63m-w62w and GHSA-85x2-q946-cp5h affect >=3.0.0 <10.1.4. All are patched from 10.1.4. Existing SMTP transport options and application code remain unchanged.
- Zod 3.23.8 and @hookform/resolvers 3.9.0: removed unused dependencies after checking source imports. React Hook Form remains installed. CVE-2023-54404 affects Zod <4.6.6. Reviewed the Zod 4 migration guide: changed error APIs and defaults, and resolver compatibility, would require attention if schemas were present. No schema or resolver is used here, so removal avoids an unnecessary major migration.
- ESLint: 8.57.1 -> 9.39.5, supported by eslint-config-next 15.5.x's peer range. Converted the existing next/core-web-vitals configuration to flat config using an explicit @eslint/eslintrc dependency. CVE-2025-50537 originally listed <9.26.0, but was withdrawn on 3 February 2026 because it concerns development RuleTester errors. ESLint 9 is retained for Next.js 15 compatibility; npm marks this line unsupported. A future tooling upgrade should address its lifecycle.
- Renamed the reset-password component to ResetPassword to satisfy the existing React hook lint rule.
- Next.js added .next-verify generated route types to tsconfig.json during the isolated build.

## Verification

- Full npm audit and npm audit --omit=dev: zero vulnerabilities.
- TypeScript: checked with tsc --noEmit.
- Lint: passes with 10 image/hook dependency warnings; no rules disabled. next lint remains supported but deprecated in Next.js 15.
- Existing test:security: passes using mocked database/authentication dependencies.
- Nodemailer: all three advisory address-parser examples and offline MIME/envelope composition pass, using streamTransport without sending mail.
- Production build: Next.js 15.5.28 successfully compiled and generated all 29 static pages in .next-verify; API and dynamic routes were included.

Database records, migrations, SMTP delivery, calendar operations, website submissions, and live authenticated workflows were not exercised. No database mutations, environment-file edits, commits, or deployments were performed. Build and static checks do not replace staging integration testing.

## Manual deployment after review

1. Review and commit only the intended source/configuration, package.json, package-lock.json and this report. Keep environment files and build output excluded.
2. Use the same supported Node version on build and runtime (verification used Node 24.14.1). Ensure Linux deployment installs optional native Sharp/SWC dependencies; do not upload Windows node_modules.
3. On the build host, install from the committed lockfile with npm ci, including development dependencies for validation. Keep existing Hostinger environment settings unchanged.
4. Run npm audit, npm run typecheck, npm run lint, npm run test:security and npm run build. Leave CRM_BUILD_DIR unset for Hostinger's normal .next output. Ensure the hosting build command uses the updated lockfile and does not reuse old dependencies.
5. After approval, deploy the rebuilt artifact and restart using npm start. No database migration is required.
6. Verify login/MFA, dashboard and reset-password navigation, Supabase reads, scheduling availability, and website integrations. Use designated test data for booking submissions, SMTP delivery, and calendar checks.
7. Rerun Hostinger's security scan. An old deployed artifact will keep reporting old versions until replaced. Investigate any remaining ESLint alert against the withdrawn advisory linked below.

## Official sources

- https://github.com/vercel/next.js/security/advisories/GHSA-2464-fhr4-w9xw
- https://github.com/advisories/GHSA-p3m5-59mp-jv5r
- https://github.com/advisories/GHSA-8c8m-p3m8-cjg8
- https://github.com/advisories/GHSA-m943-m63m-w62w
- https://github.com/advisories/GHSA-85x2-q946-cp5h
- https://github.com/nodemailer/nodemailer/releases
- https://github.com/advisories/GHSA-mrhx-c7xc-m3w5
- https://zod.dev/v4/changelog
- https://github.com/advisories/GHSA-p5wg-g6qr-c7cg
- https://eslint.org/docs/latest/use/migrate-to-9.0.0
