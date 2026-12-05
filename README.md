# VoiceGuard — Call Quality & Compliance Auditing Platform

VoiceGuard is a full-stack call-center compliance auditing web application built with **Next.js**, **Express (`/api/v1`)**, **PostgreSQL**, **WebSockets (`ws`)**, and **Deepgram / OpenRouter AI**.

---

## Live Deployment URLs

- **Frontend (Vercel):** `https://<your-vercel-app>.vercel.app`
- **Backend API (Render / Railway):** `https://<your-api-service>.onrender.com`
- **Health Check:** `https://<your-api-service>.onrender.com/api/health`

---

## Demo Test Credentials (All 3 RBAC Roles)

| Role | Email | Password | Permissions |
|------|-------|----------|-------------|
| **ADMIN** | `admin@voiceguard.ai` | `Admin123!` | Full access: manage users, rules, delete calls, view activity logs |
| **AUDITOR** | `auditor@voiceguard.ai` | `Auditor123!` | Upload recordings, override rule decisions, add notes, submit audits |
| **VIEWER** | `viewer@voiceguard.ai` | `Viewer123!` | Read-only access to dashboard, calls, transcripts, and compliance rules |

---

## System Architecture

```mermaid
flowchart LR
  User["Browser (Next.js App)"] -- "HTTPS REST /api/v1 + JWT" --> API["Express API + Middleware (CORS, Rate Limit, XSS, RBAC)"]
  User <-- "WSS /ws Real-Time Alerts" --> API
  API --> Worker["Background Audit Job Queue"]
  Worker --> Deepgram["Deepgram Nova-2 STT API"]
  Worker --> OpenRouter["OpenRouter LLM Compliance Audit"]
  API --> DB[("PostgreSQL (8 Normalized Tables)")]
```

### Database Schema (8 Normalized Entities)

```mermaid
erDiagram
  users ||--o{ refresh_tokens : has
  users ||--o{ calls : uploads
  users ||--o{ call_notes : writes
  users ||--o{ activity_logs : triggers
  calls ||--o{ call_rule_results : evaluated_by
  checklist_rules ||--o{ call_rule_results : applied_to
  calls ||--o{ call_notes : contains
  calls ||--o{ audit_jobs : processed_by
```

---

## Key Features

- **RBAC Authentication & Security**: Salted `bcrypt` password hashing, short-lived JWT access tokens + rotating refresh tokens (`refresh_tokens` table), strict backend role middleware (`ADMIN`, `AUDITOR`, `VIEWER`), strict CORS, XSS input sanitization, security headers, and rate limiting.
- **Background Job Processing**: Uploaded recordings return `202 Accepted` immediately while an async job (`audit_jobs`) runs transcription, AI compliance evaluation, and weighted risk scoring.
- **Real-Time WebSocket Feed**: Connected dashboards receive live `CALL_AUDITED`, `CALL_UPDATED`, and `HIGH_RISK_ALERT` events over `/ws`.
- **Interactive Dashboard & Filtering**: Aggregated SQL analytics charts, server-side pagination, multi-criteria filtering (`search`, `riskLevel`, `status`), and responsive design (`375px` mobile, `768px` tablet, `1440px` desktop).
- **Automated Testing & CI**: 18 automated tests (`node --test`) and GitHub Actions CI workflow (`.github/workflows/ci.yml`).

---

## Local Setup

1. **Start PostgreSQL** (via Docker, or point `DATABASE_URL` to Neon/Supabase):
   ```bash
   docker compose up -d
   ```

2. **Configure environment variables**:
   Copy `.env.example` to `.env` and adjust `DATABASE_URL`, `JWT_SECRET`, and optional `DEEPGRAM_API_KEY` / `OPENROUTER_API_KEY`.

3. **Run migrations & seed demo data**:
   ```bash
   npm run migrate
   npm run seed
   ```

4. **Start API (`:3001`) and Web (`:3000`)**:
   ```bash
   npm run dev
   ```

5. **Run automated tests & production build**:
   ```bash
   npm test
   npm run build
   ```

---

## Cloud Deployment Guide

1. **Managed PostgreSQL (Neon / Supabase)**: Create a Postgres database and copy its `DATABASE_URL`.
2. **Backend (Render / Railway)**: Deploy `api/` with build command `npm install` and start command `node api/index.js`. Set `DATABASE_URL`, `DATABASE_SSL=true`, `JWT_SECRET`, and `CORS_ORIGIN=https://<your-vercel-app>.vercel.app`.
3. **Frontend (Vercel)**: Deploy `web/` with `NEXT_PUBLIC_API_URL=https://<your-api-service>.onrender.com` and `NEXT_PUBLIC_WS_URL=wss://<your-api-service>.onrender.com/ws`.
