# WorkSphere

Manage smarter. Collaborate better. Deliver faster.

WorkSphere helps teams keep projects, membership and work profiles separate across organizations. It includes verified accounts, workspace switching, private projects, task assignment, live Kanban boards, deadlines, files, discussions and role-specific reports. The landing page board remains a local demonstration.

[Workspace dashboard](docs/screenshots/overview.png) · [Employee dashboard on mobile](docs/screenshots/employee-overview.png) · [Analytics](docs/screenshots/analytics.png)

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
- [OpenAPI 3.1 JSON](http://localhost:5173/api/v1/openapi.json). The client proxies /api to Express. Browser writes require the configured Origin, X-WorkSphere header set to 1 and JSON, including an empty object for bodyless actions. File upload uses multipart/form-data with a single file field.

After registration, open the newest verification message in .local/mail and visit the full link including its fragment. This directory is a development mailbox. Never share it. Password reset links also arrive here. The authenticated app opens at /app and includes profile, appearance, password and session controls. Use [Workspaces](http://localhost:5173/workspaces) to create or switch organizations. Step 2 sends invitations individually and step 3 creates a template project. Resume from the workspace overview if you exit early.

To try an invitation, open its local mail link in a separate browser profile. Sign in or register with the exact recipient address. Verify in a second tab, return to the open invitation and choose Join workspace. Reopen the original invitation link if you closed its tab. Use Team to change a role, remove someone or resend a pending invitation. Settings supports password-confirmed ownership transfer and soft deletion. Private projects are visible only to explicit participants.

### Check SMTP delivery

Put real settings in the ignored root `.env` file. Keep the example files free of credentials. Run `npm run mail:check` from the repository root to test the configured SMTP connection and authentication without sending a message. For Brevo, use the SMTP login and matching SMTP key from the provider's SMTP settings. A 535 response means the relay rejected authentication. Restart the development server after changing settings.

Use a verified sender and test receipt separately in an inbox you control. On a failed verification send the account stays unverified. Sign in and request a fresh link from **Account** once the relay works. A resend invalidates the prior link. Localhost links must be opened on the machine running WorkSphere. Automated tests isolate mail from the configured relay.

### Optional demo account

With the default local replica set running, use PowerShell in the project root.

```powershell
$env:ENABLE_DEMO_MODE = 'true'
npm.cmd run seed
Remove-Item Env:ENABLE_DEMO_MODE
Get-Content .local/demo.json
Get-Content .local/team.json
```

The seed creates verified local accounts with random passwords. It preserves existing accounts. For matching demo workspaces with the original owner, seeded memberships and named public project, it adds sample work once. Repeated runs retain edits. Password files are ignored by Git. Disabling seeding does not delete records. A separate verified local Super Admin uses .local/admin.json and the regular login page. Keep all three files private.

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

### Explore dashboards and reports

Open the dashboard to see current totals. Employees see their own assignments and actions. Managers and owners see team progress and workload across projects they can access. Owners also see plan and seat usage. Changing the dashboard date range updates trends and activity while the totals stay current.

As a manager or owner, open Analytics and select 7, 30 or 90 days, or a custom range of up to 366 days. The report counts each task once if it was created, due or completed during those dates in the workspace time zone. Filter by project or team member and choose **Export CSV** to download the filtered report. A member filter uses the current assignee for tasks and the author for activity.

For example, a task created last month and due today appears in this week's report. If it is still open, it becomes overdue tomorrow. The report uses its current status even when you select a past week.

Use Calendar to switch to Agenda, filter by project or event type, jump to a date or select **My deadlines**.

### Workspace plans and administration

Open **Billing** as an owner. Free includes core work, basic analytics and essential security. Pro unlocks team planning, recommendations, advanced reports, risk monitoring and rules. Enterprise adds branding, larger quotas and extended audit reporting. The API returns authoritative workspace prices and limits. Prices are illustrative monthly INR amounts. See **Security Center** for the timeline, audit filters and CSV export. Sign in separately as a Super Admin and open /admin/dashboard for organization status, subscription mix, platform events and job health.

For local simulation leave STRIPE_SECRET_KEY blank and start the API with ENABLE_DEMO_MODE=true. Use a local demo workspace. Confirm a plan change in Billing. Changes persist in MongoDB. Return to Free before disabling demo mode if you want to restore the initial limits. Production rejects demo mode and ignores simulated entitlements.

#### Stripe test mode

Create two monthly INR test prices at ₹499 and ₹1,499 per workspace. Enable plan changes and cancellations for these prices in the test customer portal. Run the [Stripe webhook listener](https://docs.stripe.com/webhooks) in a separate terminal.

```powershell
stripe login
stripe listen --forward-to http://127.0.0.1:4100/api/v1/webhooks/stripe
```

Set STRIPE_SECRET_KEY to a test key, STRIPE_WEBHOOK_SECRET to the listener signing secret and STRIPE_PRO_PRICE_ID and STRIPE_ENTERPRISE_PRICE_ID to the corresponding price IDs in the ignored root .env. Restart the API. Use a separate Free workspace, choose Pro and complete hosted checkout using Stripe test data. Check the confirmation state, plan, history and audit log. Change or cancel through Manage subscription. Checkout reservations last one hour. Reopen the same plan to resume. Production configuration also accepts only test keys. No live payment support is enabled.

#### Redis and BullMQ

For a disposable development instance run the following in another terminal. An existing local Redis server also works.

```powershell
docker run --rm -p 127.0.0.1:6379:6379 redis:7-alpine
```

Run the following in the API terminal. The API starts the worker and scheduler. Check /admin/system-health. Omit REDIS_URL for the single-process development fallback. A configured but unavailable Redis server causes startup to fail.

```powershell
$env:REDIS_URL='redis://127.0.0.1:6379'
npm.cmd run dev
```

Run the integration checks in a separate terminal with the local MongoDB replica set running. TEST_REDIS_URL opts into the two-node test and Redis-backed browser server. Use a disposable loopback server. Tests use isolated databases, ephemeral browser signing keys, a simulated browser plan and signed Stripe fixtures with stubbed provider calls.

```powershell
$env:TEST_REDIS_URL='redis://127.0.0.1:6379'
npm.cmd run lint
npm.cmd test -- --coverage
npm.cmd run test:e2e
npm.cmd run build
git diff --check
```

### Plan assignments and monitor delivery

The planning and analytics walkthroughs below require a paid plan or a local demo upgrade.

Open **My profile** and enter skills, relevant experience and weekly capacity. From **Workload**, select the next seven or thirty days and open a member to see their assignments. Managers can start an assignment from this drawer. [View the workload dashboard](docs/screenshots/workload.png).

In a new or existing task, enter the required skills, hours, priority and dates. Choose **Suggest assignees**, expand **Why this score?** and review the capacity warnings. Selecting a candidate changes the draft. Save the task to confirm. Refresh the preview after changing inputs.

Managers and owners can open **Risk Center** to inspect current project pressure. Filter by severity or project. Open the score breakdown to review affected tasks. Scores support planning and do not guarantee a delivery date.

The bell shows recent notifications. The @ button still opens mentions. In **Notifications**, filter by priority and read state or open **Preferences** to set quiet hours, mute ordinary categories and opt into a daily email digest. Critical messages bypass quiet hours. Development emails go to the existing local mailbox unless SMTP is configured.

In **Automations**, managers and owners can use a template or create a rule. For example, choose **Escalate overdue work** to notify the project manager about high or urgent overdue tasks. Review the preview before saving. Limits apply per workspace across all creators. Free has zero slots, Pro has 20 and Enterprise has 200. The browser tests provision a separate Pro fixture. Local demo workspaces keep their existing subscriptions.

The server starts a local assessment worker automatically. No external AI service or extra worker command is required. See [architecture](ARCHITECTURE.md) for calculations, delivery timing and operational limits.

### Configuration

Defaults work without .env. Copy .env.example to .env in the root for overrides.

| Setting | Purpose |
| --- | --- |
| NODE_ENV, CLIENT_URL, PORT | Development defaults to the local Vite origin and API port 4100. Use an exact origin without a trailing slash. |
| MONGODB_URI | Use the local replica set or a dedicated Atlas replica set with transaction permissions. |
| JWT_ACCESS_SECRET, JWT_REFRESH_SECRET | Two independent random secrets of at least 32 characters. Development generates ephemeral keys if omitted. Restarting the API then invalidates sessions. |
| ACCESS_TOKEN_EXPIRY, REFRESH_TOKEN_EXPIRY | Defaults are 15m and 14d. Refresh extends the session. |
| SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM | Supply a test SMTP relay and sender to use Nodemailer. Mailpit commonly listens on port 1025. Without a host, development writes messages to disk. |
| ENABLE_DEMO_MODE | Allows local seeding and development billing simulation when Stripe is absent. |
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

The browser suite builds the frontend, serves a preview, opens Chrome or Chromium and writes desktop and mobile screenshots. See TASKS.md for recorded results. The deployment check measures a short mixed HTTPS workload.

### Structure

- client/src contains React pages, authentication forms, UI components, state providers, the API client and Tailwind CSS.
- server/src contains Express routes, policy middleware, Zod schemas, Mongoose models, services, repository helpers and the API specification.
- server/scripts holds the database runner and seed script. server/tests and e2e hold Vitest, Supertest and Playwright checks.

### Deployment

Run `npm run test:deploy` with Docker running to build and verify the HTTPS stack on loopback. See the [deployment guide](docs/DEPLOYMENT.md) for production configuration, release checks, monitoring, backups and rollback. The production Compose file expects external MongoDB, Redis and SMTP. The local check provisions disposable data services.

### Verification on 15 December 2026

The Redis-enabled review run passed 149 Vitest checks in 12 files and 10 Playwright journeys in Chrome. The Vitest total includes 81 checks that documented bearer-protected API operations reject anonymous requests. Those checks only verify the authentication boundary. Separate integration fixtures exercise allowed and denied operations, including cross-workspace data access, private projects, role changes, quotas, payments in test mode and live updates.

The mobile sweep checked 16 owner pages at 360 × 800 for page overflow, browser errors, API errors and automated axe findings. Login and registration have separate keyboard and axe checks. The marketing board is explicitly sample data. Workspace dashboards and reports query MongoDB. The dashboard date selector changes the trends and activity window, while current totals remain current.

The production-mode Docker rehearsal passed twice. The repeat served 200 mixed requests with 10 concurrent clients at 122 requests/s, p95 192 ms and p99 290 ms. The first run overlapped regression testing and measured 83 requests/s, p95 321 ms and p99 405 ms. Half the requests were readiness probes and half were authenticated dashboard reads for a workspace with 500 tasks. These samples do not predict sustained throughput. See [the review log](TASKS.md#repository-review--15-december-2026) for coverage and remaining limitations.

To reproduce the full checks on Windows, start Docker Desktop and keep `npm.cmd run db` running in the first terminal. Use Node 24 and install dependencies with `npm.cmd ci` before starting the database. In another PowerShell window at the repository root, use local defaults with SMTP and Stripe disabled. The browser suite builds the production frontend and refreshes sample screenshots.

```powershell
docker run --rm -d --name worksphere-review -p 127.0.0.1:16379:6379 redis:7-alpine
$env:TEST_REDIS_URL = 'redis://127.0.0.1:16379'
npx.cmd playwright install chromium
npm.cmd run lint
npm.cmd audit
npm.cmd test -- --coverage
npm.cmd run test:e2e
npm.cmd run test:deploy
docker stop worksphere-review
Remove-Item Env:TEST_REDIS_URL
```

Use free ports 4101 and 4175 for browser tests and 8080 and 8443 for the isolated deployment. The check uses temporary databases. Keep production secrets and databases out of these commands.
