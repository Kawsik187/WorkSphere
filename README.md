# WorkSphere

Manage smarter. Collaborate better. Deliver faster.

WorkSphere helps teams keep projects, membership and work profiles separate across organizations. Phase 3 includes verified accounts, workspace switching, private projects, task assignment, live Kanban boards, deadlines, files and team discussions. The landing page board remains a local demonstration.

[Kanban board](docs/screenshots/board.png) · [Mobile board](docs/screenshots/board-mobile.png) · [Employee task drawer](docs/screenshots/task-mobile.png)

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
- [OpenAPI 3.1 JSON](http://localhost:5173/api/v1/openapi.json). The client proxies /api to Express. Writes require the configured Origin, X-WorkSphere header set to 1 and JSON, including an empty object for bodyless actions. File upload uses multipart/form-data with a single file field.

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

The seed creates verified local accounts with random passwords. It preserves existing accounts. For matching demo workspaces with the original owner, seeded memberships and named public project, it adds sample work once. Repeated runs retain edits. Password files are ignored by Git. Disabling seeding does not delete records. There is no administrator shortcut.

| Account | TechNova Solutions | CreativeLabs Studio |
| --- | --- | --- |
| hari@worksphere.test | Owner | Manager |
| priya@worksphere.test | Manager | Owner |
| raj@worksphere.test | Employee | No membership |
| kumar@worksphere.test | No membership | Employee |

Sign in as Hari and open [TechNova](http://localhost:5173/app/technova/dashboard) or [CreativeLabs](http://localhost:5173/app/creativelabs/dashboard). Each newly seeded organization starts with its own team, project, three template tasks and five example tasks covering all statuses. The initial Free plan allows five active members and three active projects.

### Try project management

1. Open the [TechNova board](http://localhost:5173/app/technova/board) as Hari. Create a task, assign it to Raj and add a deadline. Use the project Team tab to add eligible assignees.
2. Drag the dotted handle to move cards. For keyboard ordering, focus the handle and use Alt + Up or Down. Open the task to change status, add subtasks, dependencies or labels, and record hours.
3. Sign in as Raj in another browser profile. Open My Tasks, update status, add a comment, mention Hari or attach a file. The manager can open the mention from the bell.
4. Use Ctrl+K or Cmd+K to search for authorized records. The Calendar shows project deadlines, milestones and dated tasks. Use the archived filter in Projects to restore a project.

The server rejects circular task links and cross-project dependencies. Deleting a task requires removing attached files, subtasks and incoming dependencies first. A stale edit returns HTTP 409. Load the latest version and reapply the change. See SECURITY.md for file-handling limits.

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
| UPLOAD_DIRECTORY, MAX_UPLOAD_SIZE, MAX_TENANT_STORAGE | Private local file directory, 5 MiB per upload and 100 MiB per tenant by default. |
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

Build with npm ci and npm run build. Host client/dist behind HTTPS with SPA fallback and proxy /api and WebSocket upgrades for /socket.io to the same Node service before applying the fallback. Run npm start with NODE_ENV=production, an exact HTTPS client origin, Atlas URI, separate persistent signing keys and configured SMTP. Keep protected uploads on a private persistent volume outside the web root. Provide malware scanning before accepting public uploads. Use a single API process until distributed Socket.IO, rate limits and storage are configured. Check proxy origin forwarding and per-client rate limiting in staging. Do not copy local data, credentials or test fixtures. Distributed infrastructure, broader testing of future tenant modules and production hardening remain outstanding. No cloud deployment has been performed.
