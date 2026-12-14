# WorkSphere

Manage smarter. Collaborate better. Deliver faster.

WorkSphere helps teams keep projects, membership and work profiles separate across organizations. Phase 2 supports verified accounts, three-step onboarding, workspace switching, invitations, role management, private projects and template tasks. The landing page board remains a local demonstration.

[Owner overview](docs/screenshots/workspace.png) · [Employee view on mobile](docs/screenshots/employee.png)

![Desktop landing page](docs/screenshots/home.png)

[Mobile screenshot](docs/screenshots/mobile.png) · [Phase checklist](TASKS.md) · [Architecture](ARCHITECTURE.md) · [Security](SECURITY.md)

## Run locally

Use Node 24 LTS and npm. Run these commands from the worksphere directory. On Windows, use npm.cmd if PowerShell blocks npm.ps1.

```sh
npm ci
npm run db
```

Keep this terminal open. Wait for the replica-set URI. The helper uses the installed Windows MongoDB 8.3 binary when present. Set MONGOD to the full path of a compatible mongod executable to select another installation. Otherwise the helper will try to download MongoDB on first use. It stores local data under .local/mongo and listens on loopback port 27081. Use this only for local development.

In another terminal run

```sh
npm run dev
```

- [Application](http://localhost:5173) and [sign up](http://localhost:5173/register). Use localhost exactly to match CLIENT_URL.
- [Express health](http://127.0.0.1:4100/api/v1/health) and [database readiness](http://127.0.0.1:4100/api/v1/ready).
- [OpenAPI 3.1 JSON](http://localhost:5173/api/v1/openapi.json). The client proxies /api to Express. Writes require the configured Origin, X-WorkSphere header set to 1 and JSON, including an empty object for bodyless actions.

After registration, open the newest verification message in .local/mail and visit the full link including its fragment. This directory is a development mailbox. Never share it. Password reset links also arrive here. The authenticated app opens at /app and includes profile, appearance, password and session controls. Use [Workspaces](http://localhost:5173/workspaces) to create or switch organizations. New users can continue onboarding in the original tab after verification. Step 2 sends invitations individually and step 3 creates a template project. Resume from the workspace overview if you exit early.

To try an invitation, open its local mail link in a separate browser profile. Sign in or register with the exact recipient address. Verify in a second tab, return to the open invitation and choose Join workspace. Reopen the original invitation link if you closed its tab. Use Team to change a role, remove someone or resend a pending invitation. Settings supports password-confirmed ownership transfer and soft deletion. Private projects are visible only to explicit participants.

### Optional demo account

With the default local replica set running, use PowerShell in the project root.

```powershell
$env:ENABLE_DEMO_MODE = 'true'
npm.cmd run seed
Remove-Item Env:ENABLE_DEMO_MODE
Get-Content .local/demo.json
Get-Content .local/team.json
```

The seed creates verified local accounts with random passwords. It preserves existing accounts and skips existing workspace slugs. Password files are ignored by Git. Disabling seeding does not delete records. There is no administrator shortcut.

| Account | TechNova Solutions | CreativeLabs Studio |
| --- | --- | --- |
| hari@worksphere.test | Owner | Manager |
| priya@worksphere.test | Manager | Owner |
| raj@worksphere.test | Employee | No membership |
| kumar@worksphere.test | No membership | Employee |

Sign in as Hari and open [TechNova](http://localhost:5173/app/technova/dashboard) or [CreativeLabs](http://localhost:5173/app/creativelabs/dashboard). Each organization starts with its own team, project and three tasks. The initial Free plan allows five active members and three active projects. Full task editing is planned for Phase 3.

### Configuration

Defaults work without .env. Copy .env.example to .env in the root for overrides.

| Setting | Purpose |
| --- | --- |
| NODE_ENV, CLIENT_URL, PORT | Development defaults to the local Vite origin and API port 4100. Use an exact origin without a trailing slash. |
| MONGODB_URI | Use the local replica set or a dedicated Atlas replica set with transaction permissions. |
| JWT_ACCESS_SECRET, JWT_REFRESH_SECRET | Two independent random secrets of at least 32 characters. Development generates ephemeral keys if omitted. Restarting the API then invalidates sessions. |
| ACCESS_TOKEN_EXPIRY, REFRESH_TOKEN_EXPIRY | Defaults are 15m and 14d. Refresh extends the session. |
| SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM | Supply a test SMTP relay and sender to use Nodemailer. Mailpit commonly listens on port 1025. Without a host, development writes messages to disk. |
| ENABLE_DEMO_MODE | Enables the local seed command only. |
| Other example variables | Reserved for later phases. Leave blank or at defaults. |

### Verification

Keep npm run db running with default configuration and no SMTP host. Install Chromium with npx playwright install chromium if local Chrome is unavailable. Playwright uses separate ports 4101 and 4175. Tests create unique databases on the local replica set and remove them after normal teardown.

```sh
npm run lint
npm test -- --coverage
npm run build
npm run test:e2e
```

The browser suite builds the frontend, serves a preview, opens Chrome or Chromium and writes desktop and mobile screenshots. See TASKS.md for recorded results. Performance targets have not been measured.

### Structure

- client/src contains React pages, authentication forms, UI components, state providers, the API client and Tailwind CSS.
- server/src contains Express routes, policy middleware, Zod schemas, Mongoose models, services, repository helpers and the API specification.
- server/scripts holds the database runner and seed script. server/tests and e2e hold Vitest, Supertest and Playwright checks.

### Hosting direction

Build with npm ci and npm run build. Host client/dist behind HTTPS with SPA fallback and proxy /api to the Node service before applying the fallback. Run npm start with NODE_ENV=production, an exact HTTPS client origin, Atlas URI, separate persistent signing keys and configured SMTP. Check proxy origin forwarding and per-client rate limiting in staging. Do not copy local data, credentials or test fixtures. Distributed infrastructure, broader testing of future tenant modules and production hardening remain outstanding. No cloud deployment has been performed.
