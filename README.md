# Operations Hub

An internal management web app for a property management company that runs several residential buildings. It replaces spreadsheets and scattered Apps Script tools with one hub for budgets, approval documents, site patrols, equipment schedules and task assignment.

> Personal portfolio project. Company, building and people names are fictional; all data is demo data.

The budget and receivables tables behind this hub are modeled into a tested data warehouse and Power BI dashboard in [property-finance-dwh](https://github.com/Handae1803/property-finance-dwh).

## Modules

| Module | What it does |
| --- | --- |
| **Budget & receivables** | Monthly budget plans per project, spending requests with approval, overspend reasons, receivables by unit and month, 12-month cash flow forecast and report |
| **Approval documents** | Pick the right template through a short questionnaire, fill it in with live preview and auto-calculated tables, export an A4 PDF |
| **Equipment ON/OFF schedule** | Catalog of lighting and equipment on/off times per building, tiered approval with versions, daily run lists and KPIs |
| **Patrol management** | QR checkpoints by zone and floor, shift coverage (required vs. scanned points), open issues with owner and deadline |
| **Patrol scanning** | Mobile QR scan with an in-place photo at each checkpoint; offline-safe resubmission without duplicates |
| **Task assignment** | Tasks and sub-tasks, deadlines, reminders, comments and a personal inbox |

Platform features: login with scrypt password hashes and signed sessions, role and per-project permissions with an audit log, activity log, notifications, Vietnamese / English / Korean interface, and a dashboard overview.

## Tech stack

- **Frontend & backend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS
- **Database:** Supabase (PostgreSQL, row-level security, SQL migrations in `supabase/migrations`)
- **Other:** QR generation and scanning (`qrcode`, `@zxing/browser`), Excel export (`xlsx`)

## Run locally

```bash
npm install
cp .env.example .env.local   # set HUB_ENABLE_DEMO=true for the demo sign-in buttons
npm run dev
```

Open http://localhost:3000 and use a demo account on the login page.

Without Supabase settings the hub runs on local JSON files, which covers navigation, tasks and patrol. The budget and cash flow modules read from Supabase: create a project, run the files in `supabase/migrations` in order, then fill in `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY`. The `demo_project` migration loads a sample budget.

## Project structure

```
app/          routes, pages and API handlers
components/   UI components per module
lib/          business logic, permissions, data access
public/       static assets, translations, embedded finance and task screens
supabase/     database migrations
```
