# VoiceGuard — NestJS Call Quality & Compliance Auditing Platform

VoiceGuard is a unified **NestJS** full-stack web application with **PostgreSQL (Neon)**, **WebSockets (`ws`)**, **Deepgram / OpenRouter AI**, and a responsive SPA frontend served directly by NestJS (no Next.js).

---

## Live Deployment URLs

- **Live App (Vercel):** `https://<your-vercel-app>.vercel.app`
- **Health Check:** `https://<your-vercel-app>.vercel.app/api/health`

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
  User["Browser SPA (public/)"] -- "HTTPS REST /api/v1 + JWT" --> Nest["NestJS Application (src/ + api/[[...slug]].ts)"]
  User <-- "WS /ws Real-Time Alerts" --> Nest
  Nest --> Worker["Background Audit Job Queue (audit_jobs)"]
  Worker --> Deepgram["Deepgram Nova-2 STT API"]
  Worker --> OpenRouter["OpenRouter LLM Compliance Audit"]
  Nest --> DB[("PostgreSQL / Neon (8 Normalized Tables)")]
```

---

## Local Setup

1. **Start PostgreSQL** (via Docker, or set `DATABASE_URL` to Neon in `.env`):
   ```bash
   docker compose up -d
   ```
2. **Run NestJS (compiles TypeScript & starts on `http://localhost:3000`)**:
   ```bash
   npm run dev
   ```
3. **Run automated tests**:
   ```bash
   npm run build
   npm test
   ```
