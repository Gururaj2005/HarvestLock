# HarvestLock — Smart Pesticide Application and Harvest Traceability Platform

**From Pesticide Application to Harvest Traceability.**

HarvestLock is a full-stack agricultural technology (AgriTech) web application designed to help farmers, farm supervisors, Farmer Producer Organizations (FPOs), agricultural consultants, and buyers digitize crop-treatment records, monitor verified Pre-Harvest Intervals (PHIs), and link harvest batches to originating farm plots.

> **Current Project Scope & Status:** HarvestLock currently implements the **complete production-oriented authentication, email OTP verification, session security, and protected dashboard foundation**. Domain modules for pesticide application logging, PHI countdown/review calculations, and QR-based harvest batch traceability are **planned on the development roadmap** and are not yet implemented.
>
> **Compliance Principle:** HarvestLock is designed to support agricultural recordkeeping and label-based PHI verification. It must **never** claim that produce is safe for consumption solely because a pre-harvest interval has elapsed, and it does not replace independent food-safety certification.

---

## Table of Contents

1. [The Real-World Problem](#the-real-world-problem)
2. [Proposed Solution](#proposed-solution)
3. [Implemented Features vs. Planned Features](#implemented-features-vs-planned-features)
4. [Technology Stack](#technology-stack)
5. [System Architecture](#system-architecture)
6. [Local Installation & Setup](#local-installation--setup)
7. [Environment Variables](#environment-variables)
8. [Available Scripts & Verification](#available-scripts--verification)
9. [Future Development Roadmap](#future-development-roadmap)

---

## The Real-World Problem

Across small- and mid-scale farms as well as multi-farm FPO networks, crop-treatment recordkeeping is often paper-based, fragmented, or error-prone:

- **Manual Recordkeeping Errors:** Paper spray logs are easily lost, illegible, or disconnected from specific farm plots and application dates.
- **Pre-Harvest Interval (PHI) Blind Spots:** Without structured tracking against product-label waiting periods, teams risk scheduling harvests before a plot's verification window has elapsed.
- **Opaque Post-Harvest Lineage:** When produce is aggregated into harvest batches, buyers and FPO representatives lack reliable, plot-level treatment history tied to each batch.
- **Multi-Stakeholder Access Gaps:** Farmers, supervisors, FPOs, consultants, and buyers need role-scoped access to records without compromising account security.

---

## Proposed Solution

HarvestLock addresses these gaps with a structured digital ledger connecting plot-level pesticide applications to harvest batch traceability:

1. **Plot-Scoped Application Records:** Record which product was applied, on which farm plot, on what date, and its label-specified PHI.
2. **PHI Monitoring & Review Workflows:** Track waiting periods per plot and flag plots requiring additional review prior to harvest.
3. **QR-Linked Batch Traceability:** Connect harvested produce batches back to originating plots and treatment logs via scannable QR identifiers.
4. **Role-Enforced Security Foundation:** Authenticate agricultural stakeholders (`farmer`, `farm_supervisor`, `fpo_representative`, `agricultural_consultant`, `buyer`) through verified email ownership, Argon2id password security, and server-enforced authorization.

---

## Implemented Features vs. Planned Features

### Currently Implemented

- **Two-Column Responsive Authentication UI** (`/login`, `/signup`, `/verify-otp`, `/create-password`, `/forgot-password`, `/reset-password`)
  - HarvestLock forest/emerald/sage branding, custom SVG emblem, optimized agricultural visual, and responsive desktop/tablet/mobile layouts.
  - Clear `Login` / `Sign Up` navigation switcher for unauthenticated visitors.
  - Inline validation, accessible labels, reduced-motion support, and show/hide password toggles.
- **Email OTP Registration Flow**
  - Six-digit numeric OTP generation (`crypto.randomInt`) sent over **Gmail SMTP** (`nodemailer`, TLS `465` / STARTTLS `587`).
  - Five-minute OTP expiry, HMAC-SHA256 hashed OTP storage (never plaintext), max 5 incorrect attempts, 60-second resend cooldown, previous-OTP invalidation on resend, and per-email/IP rate limiting.
  - Route-guarded password creation (`/create-password`) unlocked only by a short-lived, single-use post-OTP authorization token.
  - Minimum 12-character passphrase policy (up to 128 characters, supporting spaces and special characters while rejecting common weak patterns).
  - Redirects to `/login` with the registered email prefilled and the password field blank (no automatic login after signup).
- **Session-Secured Login & Logout**
  - Timing-safe **Argon2id** password verification (`argon2`).
  - `HttpOnly; SameSite=Lax` cookie sessions (`hl_session`) stored hashed (`SHA-256`) in the database (`24h` standard or `30d` when **Remember me** is checked).
  - CSRF token protection (`hl_csrf` / `X-CSRF-Token`) on session logout (`POST /api/auth/logout`).
- **Forgot Password & Password Reset Flow**
  - Non-enumerating forgot-password endpoint returning a neutral response regardless of email existence.
  - Email OTP verification, single-use reset token, Argon2id re-hashing, automatic revocation of all prior active sessions, and password-changed notification email.
- **Protected Dashboard Shell (`/dashboard`)**
  - Protected by client-side `ProtectedRoute` and server-side session verification (`GET /api/dashboard/summary`).
  - Displays the authenticated stakeholder's identity, backend-assigned role, and functional logout button, plus summary cards previewing upcoming platform modules.
- **Popup Toast Notification System**
  - Accessible `aria-live` success, error, warning, and info toasts for all authentication stages.
- **Dual Persistence Layer (`AuthStore`)**
  - **Local SQLite** (`node:sqlite` `DatabaseSync` with SQL migrations) for zero-config local execution and isolated `:memory:` tests.
  - **Supabase PostgreSQL** (`@supabase/supabase-js` + `supabase/migrations/001_initial_auth.sql`) with Row Level Security (RLS) enabled on all auth tables and `SECURITY DEFINER` atomic RPCs restricted to `service_role`.

### Planned Features (Not Yet Implemented)

- Farm & individual plot management CRUD (boundaries, crops, acreage).
- Pesticide product registry & label-based PHI reference catalog.
- Pesticide application logging and automated PHI countdown / pre-harvest review alerts.
- Harvest batch creation and QR-code generation/scanning for farm-to-batch traceability.
- Role-specific dashboards and permissions enforcement across `farm_supervisor`, `fpo_representative`, `agricultural_consultant`, and `buyer` workflows.

---

## Technology Stack

### Frontend
- **Framework & Build:** React `19.1.0`, TypeScript `~5.8.3`, Vite `7.3.8` (`@vitejs/plugin-react`)
- **Routing:** `react-router-dom` `7.6.0`
- **Styling & Icons:** Tailwind CSS `3.4.17`, PostCSS `8.5.3`, Autoprefixer `10.4.21`, `lucide-react` `0.511.0`, `Inter` font

### Backend & Security
- **Runtime & Server:** Node.js (with `tsx` `4.19.4`), Express `5.1.0`, `helmet` `8.1.0`, `cookie-parser` `1.4.7`
- **Password & Token Security:** `argon2` `0.43.0` (Argon2id), Node `node:crypto` (HMAC-SHA256 OTP hashing, SHA-256 token hashing, `timingSafeEqual`, `randomInt`)
- **Email Delivery:** `nodemailer` `7.0.3` (Gmail SMTP with certificate verification enabled)
- **Database:** Node built-in `node:sqlite` (`DatabaseSync`) and `@supabase/supabase-js` `2.120.0` (PostgreSQL + RLS)

### Testing & Tooling
- **Testing:** Vitest `3.1.3`, Supertest `7.1.1`, `@testing-library/react` `16.3.0`, `@testing-library/user-event` `14.6.1`, `@testing-library/jest-dom` `6.6.3`, `jsdom` `26.1.0`
- **Linting & Process Runner:** ESLint `9.25.0`, `typescript-eslint` `8.30.1`, `concurrently` `9.1.2`

---

## System Architecture

```text
HarvestLock/
├── public/images/                # Optimized agricultural hero imagery
├── src/                          # React + TypeScript frontend
│   ├── components/               # AuthLayout, AuthBrandPanel, FormField, OtpInput,
│   │                             # PasswordSetupForm, ProtectedRoute, ToastContainer
│   ├── context/                  # AuthContext, ToastContext
│   ├── pages/                    # LoginPage, SignupPage, VerifyOtpPage, CreatePasswordPage,
│   │                             # ForgotPasswordPage, ResetPasswordPage, DashboardPage
│   ├── services/                 # authService.ts (fetch + validation), authFlowStorage.ts
│   └── types/                    # Stakeholder roles & API response types
├── server/src/                   # Express TypeScript backend API
│   ├── db/
│   │   ├── migrations/           # SQLite schema migration (001_initial_auth.sql)
│   │   ├── authStore.ts          # Storage interface
│   │   ├── sqliteAuthStore.ts    # node:sqlite implementation
│   │   └── supabaseAuthStore.ts  # @supabase/supabase-js + RPC implementation
│   ├── security/                 # Argon2id/OTP crypto helpers & rate limiter
│   ├── services/                 # authLogic.ts (business rules) & emailService.ts (Gmail SMTP)
│   ├── app.ts                    # Express app factory & routes
│   └── index.ts                  # Server bootstrap & DB selection
└── supabase/migrations/          # Postgres + RLS + atomic RPC migration (001_initial_auth.sql)
```

### API Endpoints (`server/src/app.ts`)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Reports API, active database backend (`sqlite` \| `supabase`), and SMTP status |
| `POST` | `/api/auth/signup/request-otp` | Validates email, checks duplicates, enforces cooldown/rate limits, sends signup OTP |
| `POST` | `/api/auth/signup/verify-otp` | Verifies 6-digit signup OTP and returns single-use `actionToken` |
| `POST` | `/api/auth/signup/complete` | Verifies `actionToken`, validates passphrase, hashes with Argon2id, creates user |
| `POST` | `/api/auth/login` | Authenticates user and sets `HttpOnly` session + CSRF cookies |
| `GET` | `/api/auth/me` | Returns current authenticated user and CSRF token |
| `POST` | `/api/auth/logout` | Validates `X-CSRF-Token`, revokes server session, clears cookies |
| `POST` | `/api/auth/password/forgot` | Neutral password-reset OTP request endpoint |
| `POST` | `/api/auth/password/verify-otp` | Verifies 6-digit reset OTP and returns single-use `actionToken` |
| `POST` | `/api/auth/password/reset` | Updates password hash, invalidates reset OTPs, and revokes all prior sessions |
| `GET` | `/api/dashboard/summary` | Protected endpoint demonstrating server-enforced session validation |

---

## Local Installation & Setup

### Prerequisites
- **Node.js 24+** (required for built-in `node:sqlite`) and **npm**
- A **Gmail account with an App Password** (for sending real OTP emails)
- *(Optional)* A **Supabase project** if using PostgreSQL storage instead of local SQLite

### 1. Clone and Install Dependencies
```bash
git clone https://github.com/Gururaj2005/HarvestLock.git
cd HarvestLock
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and populate your local values (never commit `.env`):
```bash
cp .env.example .env
```

### 3. (Optional) Initialize Supabase PostgreSQL Storage
If connecting to Supabase:
1. Open your **Supabase Dashboard → SQL Editor**.
2. Execute the full contents of [`supabase/migrations/001_initial_auth.sql`](./supabase/migrations/001_initial_auth.sql) to create the tables, enable RLS, and install the `service_role` RPC functions.
3. Add `supabaseUrl`, `supabase_key`, and `SUPABASE_SECRET_KEY` to `.env`.

If `SUPABASE_SECRET_KEY` is omitted, the backend automatically uses local SQLite at `server/data/harvestlock.db`.

### 4. Run the Application
Start both the Vite frontend (`http://localhost:5173`) and Express API server (`http://127.0.0.1:4000`, proxied via `/api`):
```bash
npm run dev
```

---

## Environment Variables

Refer to [`.env.example`](./.env.example). **Never commit `.env` or expose server secrets with `VITE_` prefixes.**

| Variable | Scope | Description |
| :--- | :--- | :--- |
| `SMTP_USER` | Backend | Gmail address used for SMTP authentication and sender address |
| `SMTP_PASS` | Backend | Gmail App Password for `smtp.gmail.com` |
| `SMTP_HOST` | Backend | SMTP server host (defaults to `smtp.gmail.com`) |
| `SMTP_PORT` | Backend | SMTP port (`465` for implicit TLS or `587` for STARTTLS) |
| `supabaseUrl` | Backend | Supabase project URL (`https://<project-ref>.supabase.co`) |
| `supabase_key` | Client/Public | Supabase publishable key (`sb_publishable_...`) |
| `SUPABASE_SECRET_KEY` | Backend | Supabase secret / service-role key (`sb_secret_...`) required for server DB access behind RLS |
| `API_PORT` | Backend | Express server port (defaults to `4000`) |
| `CLIENT_ORIGIN` | Backend | Allowed frontend origin for CORS with credentials (defaults to `http://localhost:5173`) |
| `AUTH_SECRET` | Backend | Secret key (`>= 32` chars) used for OTP HMAC hashing (auto-generated locally in dev if unset) |
| `DATABASE_PATH` | Backend | SQLite database file path when running in SQLite mode (defaults to `server/data/harvestlock.db`) |
| `VITE_API_BASE_URL` | Frontend | Optional API base URL override when frontend and backend are hosted on separate origins |

---

## Available Scripts & Verification

```bash
npm run dev       # Run Vite web app + Express API concurrently
npm run dev:web   # Run Vite frontend only
npm run dev:api   # Run Express backend API only
npm run lint      # Run ESLint across frontend and backend
npm test          # Run Vitest unit & integration suites
npm run build     # Type-check with TypeScript and build production frontend bundle
npm run preview   # Preview production frontend build
```

---

## Future Development Roadmap

1. **Farm & Plot Registry:** Create and manage farm profiles, plot boundaries, crop varieties, and planting seasons.
2. **Pesticide Application Ledger:** Digitally log product name, active ingredient, dosage, applicator, target plot, and application timestamp.
3. **Label-Based PHI Monitoring Engine:** Store verified product-label PHI durations, calculate remaining waiting periods per plot, and flag plots requiring review prior to harvest.
4. **Harvest Batch & QR Traceability:** Generate harvest batch records linked to originating plots and treatment logs, with scannable QR verification views for buyers and FPOs.
5. **Role-Scoped Stakeholder Portals:** Dedicated workflows and backend authorization policies for `farmer`, `farm_supervisor`, `fpo_representative`, `agricultural_consultant`, and `buyer` roles.
