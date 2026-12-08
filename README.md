# LeadZam CRM — Multi-Tenant SaaS CRM with Dynamic RBAC

A production-quality, multi-tenant SaaS CRM platform featuring dynamic Role-Based Access Control (RBAC), configurable permission templates, record-level lead visibility, and strict backend tenant isolation.

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Problem Statement](#problem-statement)
3. [Key Features](#key-features)
4. [Technology Stack](#technology-stack)
5. [Architecture Overview](#architecture-overview)
6. [Database Design](#database-design)
7. [Installation & Local Setup](#installation--local-setup)
8. [Environment Variables](#environment-variables)
9. [Prisma Migrations & Database Seeding](#prisma-migrations--database-seeding)
10. [Running the Application](#running-the-application)
11. [Demo Login Credentials](#demo-login-credentials)
12. [Permission System & Record-Level Visibility](#permission-system--record-level-visibility)
13. [Security Implementation](#security-implementation)
14. [API Endpoint Documentation](#api-endpoint-documentation)
15. [Testing](#testing)
16. [Known Limitations](#known-limitations)

---

## Project Overview

**LeadZam CRM** enables multiple independent organisations to manage their sales leads, team members, and custom permission templates from a single unified web application. Instead of hardcoding static roles like "Junior Caller" or "Manager" in application code, organisation owners define unlimited custom role templates with granular permissions and record-level visibility rules (`ASSIGNED_ONLY` or `ALL_ORG`).

## Problem Statement

Traditional CRMs often hardcode role names in UI conditionals or store static permission claims inside JWT tokens. This leads to:
- Code deployments whenever an organisation wants a new role.
- Stale permissions after an admin updates a role until a user logs out and back in.
- IDOR and cross-tenant data leaks when frontend filtering is mistaken for security.

LeadZam CRM solves these by evaluating live permissions and tenant/record-level scopes directly from PostgreSQL on every API request.

## Key Features

- **Multi-Tenant Organisation Isolation**: Strict server-side scoping using the authenticated user's `organisationId`. Client-supplied tenant identifiers are never trusted.
- **Dynamic Role & Permission Management**:
  - Central server-side permission registry (`PERMISSION_REGISTRY`) synced to PostgreSQL.
  - Custom role creation/editing with grouped permission checkboxes (`LEADS`, `TEAM`, `ROLES`, `ORGANISATION`).
  - Record-level lead visibility per role (`ASSIGNED_ONLY` vs `ALL_ORG`).
  - Safe role deletion protection (blocks deleting roles currently assigned to employees).
  - Immediate permission propagation on subsequent API requests (zero permission caching inside JWTs).
- **Complete Lead Management**:
  - Create, view, edit, delete, and assign leads.
  - Search by name, email, company, or phone.
  - Filter by status (`NEW`, `CONTACTED`, `QUALIFIED`, `CONVERTED`, `LOST`), priority (`LOW`, `MEDIUM`, `HIGH`), and assigned employee.
  - Sortable columns and server-side pagination.
  - RFC 4180 CSV export respecting both tenant isolation and record-level visibility.
- **Dynamic CRM Dashboard**:
  - Real-time KPI cards, status distribution, source distribution, recent accessible leads, and team activity (shown only when authorised).
- **Team Management**:
  - Searchable team directory, employee creation, profile editing, account activation/deactivation, role assignment, and effective permission inspection.

## Technology Stack

### Frontend
- React 18 + TypeScript + Vite
- Tailwind CSS
- React Router v6
- TanStack Query v5
- React Hook Form + Zod
- Lucide React Icons
- Axios

### Backend
- Node.js + NestJS + TypeScript
- REST API Architecture
- JWT Authentication (`@nestjs/jwt`, `passport-jwt`)
- `bcrypt` password hashing
- NestJS Guards (`JwtAuthGuard`, `PermissionsGuard`) & Custom Decorators (`@RequirePermissions`, `@RequireOwner`, `@CurrentUser`, `@Public`)
- `class-validator` + `class-transformer`

### Database & Testing
- PostgreSQL + Prisma ORM
- Jest + Supertest + React Testing Library
- ESLint + Prettier

## Architecture Overview

```text
crm-rbac-assignment/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma          # Normalised PostgreSQL schema
│   │   └── seed.ts                # Multi-org demo seed data
│   ├── src/
│   │   ├── auth/                  # Login, JWT strategy (live DB lookup), /me, logout
│   │   ├── common/                # Global guards, decorators, exception filter, tenant scope util
│   │   ├── dashboard/             # Role-scoped dashboard aggregations
│   │   ├── leads/                 # CRUD, search, filter, sort, pagination, CSV export
│   │   ├── organisations/         # Tenant profile & owner settings
│   │   ├── permissions/           # Single source-of-truth permission registry & API
│   │   ├── prisma/                # PrismaService lifecycle management
│   │   ├── roles/                 # Dynamic role templates CRUD & user assignment
│   │   ├── users/                 # Team member management & role assignment
│   │   ├── app.module.ts
│   │   └── main.ts
│   └── test/                      # Unit & Supertest E2E security tests
└── frontend/
    └── src/
        ├── components/            # Reusable UI primitives, layout, route guards
        ├── context/               # AuthContext (session restore) & ToastContext
        ├── lib/                   # Axios client, permission helpers
        ├── pages/                 # Login, Dashboard, Leads, Team, Roles, Settings
        ├── test/                  # Jest + React Testing Library tests
        └── types/                 # Shared API TypeScript types
```

## Database Design

Normalised PostgreSQL schema managed via Prisma:

- **Organisation**: `id`, `name`, `ownerId` (unique), `createdAt`, `updatedAt`
- **User**: `id`, `email` (unique), `passwordHash`, `firstName`, `lastName`, `jobTitle`, `phone`, `isActive`, `isOwner`, `organisationId`, `roleId` (`onDelete: Restrict`)
- **Role**: `id`, `name`, `description`, `leadVisibility` (`ASSIGNED_ONLY` | `ALL_ORG`), `organisationId`, `@@unique([organisationId, name])`
- **Permission**: `id`, `key` (unique), `group` (`LEADS` | `TEAM` | `ROLES` | `ORGANISATION`), `label`, `description`, `ownerOnly`
- **RolePermission**: composite PK `(roleId, permissionId)` linking roles and permissions
- **Lead**: `id`, `firstName`, `lastName`, `email`, `phone`, `companyName`, `jobTitle`, `source`, `status`, `priority`, `description`, `organisationId`, `assignedToId`, `@@unique([organisationId, email])`

## Installation & Local Setup

### Prerequisites
- Node.js 18+ (tested on Node 26)
- npm 9+
- PostgreSQL 14+

### 1. Install Dependencies

```bash
npm --prefix backend install
npm --prefix frontend install
```

### 2. Configure Environment Variables

Copy the example environment files:

```bash
# macOS / Linux
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

```powershell
# Windows PowerShell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```

Update `backend/.env` with your PostgreSQL connection string (`DATABASE_URL`) and **replace `JWT_SECRET` with a strong secret** (at least 16 characters in development, 32+ characters in production — startup validation rejects placeholder secrets):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Environment Variables

### Backend (`backend/.env`)

| Variable | Description | Example |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection URL | `postgresql://postgres:postgres@localhost:5432/leadzam_crm?schema=public` |
| `JWT_SECRET` | Secret used to sign JWTs (required, no default fallback) | `<generated-64-char-hex-secret>` |
| `JWT_EXPIRES_IN` | JWT expiration duration | `1d` |
| `PORT` | Backend API port | `3001` |
| `CORS_ORIGIN` | Allowed frontend origin | `http://localhost:5173` |

### Frontend (`frontend/.env`)

| Variable | Description | Example |
|---|---|---|
| `VITE_API_URL` | Optional API base URL (defaults to `/api` Vite proxy in dev) | `http://localhost:3001/api` |

## Prisma Migrations & Database Seeding

Ensure PostgreSQL is running and the target database (e.g. `leadzam_crm`) exists, then run:

```bash
# Generate Prisma Client
npm --prefix backend run prisma:generate

# Apply included Prisma migrations
npm --prefix backend run prisma:migrate:deploy

# Seed Organisations A & B, demo roles, users, and leads
npm --prefix backend run prisma:seed
```

## Running the Application

Start both servers in separate terminals:

```bash
# Terminal 1: NestJS API (http://localhost:3001/api)
npm run dev:backend

# Terminal 2: React Vite UI (http://localhost:5173)
npm run dev:frontend
```

## Demo Login Credentials

All seeded demo accounts use the password: **`Password@123`**

### Organisation A — Acme Cloud Technologies

| Name | Email | Role | Lead Visibility |
|---|---|---|---|
| Saumya Kashyap | `saumya.kashyap@acmecloud.in` | Organisation Owner | All Organisation Leads |
| Neha Verma | `neha.verma@acmecloud.in` | Manager | All Organisation Leads |
| Amit Kumar | `amit.kumar@acmecloud.in` | Senior Caller | Assigned Leads Only |
| Priya Singh | `priya.singh@acmecloud.in` | Junior Caller | Assigned Leads Only |

### Organisation B — NovaFin Solutions

| Name | Email | Role | Lead Visibility |
|---|---|---|---|
| Ankit Gupta | `ankit.gupta@novafin.in` | Organisation Owner | All Organisation Leads |
| Rohan Das | `rohan.das@novafin.in` | Sales Representative | Assigned Leads Only |

## Permission System & Record-Level Visibility

### Permission Groups

- **Group A — Leads**: `leads.view`, `leads.create`, `leads.edit`, `leads.delete`, `leads.assign`, `leads.export`
- **Group B — Team**: `team.view`, `team.create`, `team.edit`, `team.delete`, `team.assign_roles`
- **Group C — Roles**: `roles.view`, `roles.create`, `roles.edit`, `roles.delete`, `roles.assign`
- **Group D — Organisation**: `organisation.view`, `organisation.update`

### Record-Level Visibility

- **`ASSIGNED_ONLY`**: Queries (`GET /leads`, `GET /leads/:id`, `PATCH /leads/:id`, `DELETE /leads/:id`, `GET /leads/export`, and dashboard metrics) append `assignedToId = user.id` inside the PostgreSQL `WHERE` clause.
- **`ALL_ORG`**: Users can access all leads scoped to their `organisationId`.

## Security Implementation

1. **Strict Environment Validation & JWT Security**: Startup fails safely (`validateEnv`) if `DATABASE_URL` or `JWT_SECRET` is missing, weak, or uses placeholder values. No hardcoded fallback secrets exist in `JwtStrategy` or `AuthModule`.
2. **Minimal JWT Payload**: Tokens carry only `{ sub: userId, organisationId }`. Permissions, role assignment, and `isActive` status are fetched fresh from PostgreSQL on every request in `JwtStrategy.validate`.
3. **Global Guards**: `JwtAuthGuard` and `PermissionsGuard` protect all endpoints by default (opt-out only via `@Public()`).
4. **Owner Principal Protection**: Only `user.isOwner === true` can create/edit/delete roles, assign roles, or update organisation settings. Owner-reserved permissions (`team.assign_roles`, `roles.create`, `roles.edit`, `roles.delete`, `roles.assign`, `organisation.update`) cannot be selected in the UI or saved via the API for custom roles, and custom role names cannot impersonate the Organisation Owner.
5. **Self-Modification Protection**: Users cannot change their own role, grant themselves permissions, deactivate themselves, or delete their own account.
6. **IDOR & Cross-Tenant Prevention**: Every single record lookup includes `organisationId: user.organisationId` (and `assignedToId: user.id` when `ASSIGNED_ONLY`). Inaccessible resources return `404 Not Found`. Client-supplied `organisationId` or `isOwner` fields are rejected by strict DTO validation (`forbidNonWhitelisted: true`).
7. **CSV Formula Injection Protection**: CSV exports sanitise spreadsheet-bound values against `=`, `+`, `-`, `@`, `\t`, `\r`, and leading whitespace formula prefixes while preserving legitimate numeric values and RFC 4180 escaping.

## API Endpoint Documentation

All endpoints are prefixed with `/api`.

### Auth
- `POST /api/auth/login` — Authenticate with email & password, returns `{ accessToken, user }`
- `GET /api/auth/me` — Fetch current authenticated user profile & live permissions
- `POST /api/auth/logout` — Confirm logout

### Dashboard
- `GET /api/dashboard` — Role- and visibility-scoped KPIs, distributions, recent leads, and team activity

### Leads
- `GET /api/leads` — List paginated leads (`search`, `status`, `priority`, `assignedToId`, `sortBy`, `sortOrder`, `page`, `limit`)
- `GET /api/leads/export` — Export accessible leads as RFC 4180 CSV (`leads.export`)
- `GET /api/leads/:id` — View lead detail (`leads.view` + visibility check)
- `POST /api/leads` — Create lead (`leads.create`)
- `PATCH /api/leads/:id` — Edit lead (`leads.edit` + visibility check)
- `PATCH /api/leads/:id/assign` — Assign lead to org member (`leads.assign`)
- `DELETE /api/leads/:id` — Delete lead (`leads.delete` + visibility check)

### Team Members
- `GET /api/team/assignees` — Active org members for lead assignment dropdowns (`leads.view`)
- `GET /api/team` — List/search org team members (`team.view`)
- `GET /api/team/:id` — Get team member details & effective permissions (`team.view`)
- `POST /api/team` — Create team member (`team.create`)
- `PATCH /api/team/:id` — Edit team member (`team.edit`)
- `PATCH /api/team/:id/role` — Assign/change role (`Owner` + `team.assign_roles`)
- `PATCH /api/team/:id/status` — Activate/deactivate account (`team.edit`)
- `DELETE /api/team/:id` — Delete non-owner team member (`team.delete`)

### Roles & Permissions
- `GET /api/permissions` — List grouped permission registry (`roles.view`)
- `GET /api/roles` — List organisation roles with assigned users (`roles.view`)
- `GET /api/roles/:id` — Get role details (`roles.view`)
- `POST /api/roles` — Create custom role (`Owner` + `roles.create`)
- `PATCH /api/roles/:id` — Update custom role & permissions (`Owner` + `roles.edit`)
- `DELETE /api/roles/:id` — Delete unassigned role (`Owner` + `roles.delete`)
- `POST /api/roles/:id/assign` — Assign role to employee (`Owner` + `roles.assign`)

### Organisation
- `GET /api/organisation` — Get current organisation profile (`organisation.view`)
- `PATCH /api/organisation` — Update organisation name (`Owner` + `organisation.update`)

## Testing

```bash
# Run backend unit & Supertest E2E security tests (requires PostgreSQL)
npm run test:backend

# Run frontend Jest + React Testing Library tests
npm run test:frontend

# Run linting & production builds
npm run lint
npm run build
```

## Known Limitations

- Refresh tokens and password-reset email flows are out of scope for this demo; authentication uses standard bearer JWTs with configurable expiry (`JWT_EXPIRES_IN`).
- Self-service organisation sign-up is not exposed publicly; new organisations are provisioned via database seed or administrative tooling.
