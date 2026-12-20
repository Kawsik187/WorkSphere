# WorkSphere

[![Verify WorkSphere](https://github.com/Kawsik187/WorkSphere/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/Kawsik187/WorkSphere/actions/workflows/verify.yml)

WorkSphere is a multi-tenant project management application. People can use one account across several organizations, with a separate role, work profile, and project access in each workspace. Teams can plan assignments, track tasks on a live Kanban board, and review delivery risks.

[Quick start](#quick-start) · [Demo workspaces](#demo-workspaces) · [Architecture](ARCHITECTURE.md) · [Security](SECURITY.md) · [Deployment](docs/DEPLOYMENT.md)

![WorkSphere dashboard showing workspace activity and project progress](docs/screenshots/overview.png)

[Kanban board](docs/screenshots/board.png) · [Workload](docs/screenshots/workload.png) · [Analytics](docs/screenshots/analytics.png) · [Mobile dashboard](docs/screenshots/employee-overview.png) · [Mobile task details](docs/screenshots/task-mobile.png)

## Quick start

Use **Node.js 24** and **npm** to match [GitHub Actions](.github/workflows/verify.yml). The default development setup runs without a `.env` file, Docker, or external services. On Windows, use `npm.cmd` and `npx.cmd` if PowerShell blocks scripts.

**1. Install dependencies and start MongoDB** in your first terminal.

```sh
git clone https://github.com/Kawsik187/WorkSphere.git
cd WorkSphere
npm ci
npm run db
```

If you already have a checkout, start with `npm ci` at the repository root. Wait for the replica set URI and leave the terminal running. The [database helper](server/scripts/db.js) starts a single-node replica set on port `27081` and stores data in `.local/mongo`. It uses the default Windows MongoDB 8.3 installation when available. Otherwise, it may download MongoDB on first use. Set `MONGOD` to the full path of an installed executable to select it explicitly.

**2. Start the API and web client** in a second terminal at the repository root.

```sh
npm run dev
```

Open [WorkSphere](http://localhost:5173) using `localhost` to match the configured browser origin. The landing page board uses sample data. Sign in to work with persisted projects.

**3. Create a workspace** or [load the demo accounts](#demo-workspaces).

1. [Register](http://localhost:5173/register) and open the newest verification message in `.local/mail/`. Copy the entire link, including the fragment after `#`.
2. Visit [Workspaces](http://localhost:5173/workspaces) to create an organization, invite teammates, and start a project from a template.
3. To test an invitation, open its link in a separate browser profile. Sign in with the invited address, verify it if needed, then return to the invitation and select **Join workspace**.

> Keep `.local/` private. It contains development mail, password reset links, generated credentials, uploads, and database files.

## Demo workspaces

With the default local database running, use a separate terminal to create verified accounts and sample projects. The seed script preserves existing accounts and workspace edits.

**PowerShell**

```powershell
$env:ENABLE_DEMO_MODE = 'true'
npm.cmd run seed
Remove-Item Env:ENABLE_DEMO_MODE
```

**macOS or Linux**

```sh
ENABLE_DEMO_MODE=true npm run seed
```

Open `.local/demo.json` for Hari’s generated credentials and `.local/team.json` for the other team members. The separate platform administrator account is in `.local/admin.json`.

| Account                 | [TechNova Solutions](http://localhost:5173/app/technova/dashboard) | [CreativeLabs Studio](http://localhost:5173/app/creativelabs/dashboard) |
| ----------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| `hari@worksphere.test`  | Owner                                                              | Manager                                                                 |
| `priya@worksphere.test` | Manager                                                            | Owner                                                                   |
| `raj@worksphere.test`   | Employee                                                           | No access                                                               |
| `kumar@worksphere.test` | No access                                                          | Employee                                                                |

### Try a two-person workflow

1. Sign in as Hari. On the [TechNova board](http://localhost:5173/app/technova/board), create a task, assign it to Raj, and set a deadline.
2. Sign in as Raj in a second browser profile. Open **My Tasks**, change the task status, and mention Hari in a comment.
3. Return to Hari’s board to see the live update. Switch to CreativeLabs to compare Hari’s permissions and project list across workspaces.

Use **Ctrl+K** or **Cmd+K** to search records you can access. To reorder cards with a keyboard, focus the drag handle and press **Alt+↑** or **Alt+↓**.

## Workspace features

| Area           | What you can do                                                                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Projects       | Create workspace or private projects, manage participants, and organize milestones. Private projects require explicit membership.                                                    |
| Tasks          | Assign work, track hours, link dependencies, add subtasks, attach files, and discuss changes. The API rejects circular and cross-project dependencies.                               |
| Reporting      | Filter dashboards and calendars by date, project, or team member. Export filtered analytics as CSV.                                                                                  |
| Planning       | Compare skills and available capacity, review suggested assignees, and inspect the tasks behind a project risk score. Save the task to confirm an assignment.                        |
| Notifications  | Configure quiet hours and daily digests. Use automation rules to escalate overdue work to a project manager.                                                                         |
| Administration | Manage invitations, transfer ownership, review audit events, and inspect subscription usage. Platform administrators can monitor organizations and job health at `/admin/dashboard`. |

**How to read analytics.** Dashboard totals describe current work. The date selector changes trends and activity. Analytics counts a task once if it was created, due, or completed within the selected dates in the workspace time zone. A task created last month and due today appears in this week’s report with its current status.

**Plan availability.** Free includes Kanban, basic analytics, and the Security Center. Pro adds workload planning, recommendations, advanced analytics, risk detection, and automations. Enterprise adds branding and extended reporting. See the [local plans endpoint](http://localhost:5173/api/v1/plans) for current prices and quotas.

## Architecture

WorkSphere uses npm workspaces and a shared lockfile. During development, Vite proxies `/api` and `/socket.io` to Express. The API runs the background worker and scheduler in the same process.

| Path                                        | Responsibility                                                                                                  |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| [client/src](client/src)                    | React, React Router, TanStack Query, Tailwind CSS, and the Socket.IO client                                     |
| [server/src](server/src)                    | Express routes, Zod validation, authorization, tenant-scoped repositories, Mongoose models, and background jobs |
| [server/scripts](server/scripts)            | Local database, demo data, SMTP diagnostics, and deployment checks                                              |
| [server/tests](server/tests) and [e2e](e2e) | Vitest, Supertest, Playwright, and axe accessibility checks                                                     |

Read the [architecture guide](ARCHITECTURE.md) for transaction boundaries, real-time updates, and planning calculations. The [security guide](SECURITY.md) covers access controls and file handling.

### Local API

| Endpoint                                                                | Purpose                                                                        |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| [`GET /api/v1/health`](http://127.0.0.1:4100/api/v1/health)             | Check whether the API process responds.                                        |
| [`GET /api/v1/ready`](http://127.0.0.1:4100/api/v1/ready)               | Check for a writable MongoDB primary and, when configured, Redis connectivity. |
| [`GET /api/v1/openapi.json`](http://localhost:5173/api/v1/openapi.json) | Inspect the OpenAPI specification through the Vite proxy.                      |

Browser writes require the configured origin and the `X-WorkSphere: 1` header. Send JSON, including `{}` for actions without fields. Uploads use `multipart/form-data` with a single `file` field. If a stale task edit returns `409 Conflict`, reload the latest version before reapplying the change.

## Configuration

To override development defaults, copy [`.env.example`](.env.example) to `.env` at the repository root and restart the dev server. Keep credentials out of tracked files.

| Setting                                                     | Development behavior                                                                                                                         |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLIENT_URL`, `PORT`                                        | The browser origin defaults to `http://localhost:5173` and the API listens on `4100`. Omit the trailing slash from the origin.               |
| `MONGODB_URI`                                               | Defaults to `mongodb://127.0.0.1:27081/worksphere?replicaSet=rs0`. A standalone MongoDB instance cannot run the required transactions.       |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`                   | Use two distinct random values of at least 32 characters. Omitted keys are generated at startup, so restarting the API invalidates sessions. |
| `ACCESS_TOKEN_EXPIRY`, `REFRESH_TOKEN_EXPIRY`               | Default lifetimes are `15m` and `14d`.                                                                                                       |
| `UPLOAD_DIRECTORY`, `MAX_UPLOAD_SIZE`, `MAX_TENANT_STORAGE` | Local uploads default to `.local/uploads`, 5 MiB per file, and 100 MiB per workspace.                                                        |
| `ENABLE_DEMO_MODE`                                          | Enables local seeding and simulated plan changes when Stripe is unconfigured. Production rejects demo mode.                                  |

<details>
<summary>SMTP delivery</summary>

Without `SMTP_HOST`, development mail goes to `.local/mail/`. To use a relay, configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `EMAIL_FROM`. Run `npm run mail:check` to check connectivity and authentication without sending mail.

An SMTP `535` response means the relay rejected the credentials. After correcting them, restart the API and request a fresh verification link from **Account**. Resending invalidates the previous link.

</details>

<details>
<summary>Redis and BullMQ</summary>

Development uses a single-process fallback when `REDIS_URL` is empty. To exercise Redis-backed jobs, start a disposable instance in another terminal.

```sh
docker run --rm -p 127.0.0.1:6379:6379 redis:7-alpine
```

Set `REDIS_URL=redis://127.0.0.1:6379` in `.env` and restart the API. A configured Redis server must be reachable at startup. A platform administrator can inspect job health at `/admin/system-health`.

</details>

<details>
<summary>Billing simulation and Stripe test mode</summary>

For local simulation, start the API with `ENABLE_DEMO_MODE=true` and an empty `STRIPE_SECRET_KEY`. Sign in as a workspace owner and change the plan under **Billing**. The change persists in MongoDB. Switch back to Free before disabling demo mode to restore the original limits.

For Stripe checkout, use a separate Free workspace. WorkSphere accepts Stripe **test keys only**, including in production.

1. Create monthly INR test prices for Pro and Enterprise matching [the plans API](http://localhost:5173/api/v1/plans). Enable plan changes and cancellations in the test customer portal.
2. Run the webhook listener in another terminal.

   ```sh
   stripe login
   stripe listen --forward-to http://127.0.0.1:4100/api/v1/webhooks/stripe
   ```

3. Set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRO_PRICE_ID`, and `STRIPE_ENTERPRISE_PRICE_ID` in `.env`. Use the listener’s signing secret and restart the API.
4. Complete test checkout from **Billing**. Verify the plan, billing history, and audit event. Use **Manage subscription** to test changes or cancellation.

</details>

## Testing

Run these commands from the repository root with `npm run db` running. The browser suite uses ports `4101` and `4175`. Tests create isolated databases and remove them during normal teardown.

```sh
npm run lint
npm audit --audit-level=high
npm test -- --coverage
npx playwright install chromium
npm run test:e2e
```

- **Redis coverage** — To match CI, start a disposable Redis instance and set `TEST_REDIS_URL` in the test shell before running the suites. Use `$env:TEST_REDIS_URL = 'redis://127.0.0.1:6379'` in PowerShell or `export TEST_REDIS_URL=redis://127.0.0.1:6379` in a POSIX shell.
- **Browser tests** — `npm run test:e2e` builds the client, starts a preview, and refreshes tracked images in [docs/screenshots](docs/screenshots). Review screenshot changes before committing.
- **Mobile accessibility** — After `npm run build`, run `npx playwright test workspace-review` to check 16 workspace pages at 360 × 800 for overflow, browser errors, failed API requests, and axe violations.

## Deployment

With Docker and Compose available and ports `8080` and `8443` free, run `npm run test:deploy`. The check builds the images, starts a disposable HTTPS environment, and tests routing, authenticated requests, WebSockets, and recovery after a Redis outage.

For a deployment, start with the [deployment guide](docs/DEPLOYMENT.md) and [production environment template](.env.production.example). The production stack needs external MongoDB, Redis, and SMTP services. Review the guide’s backup and rollback procedures before releasing.
