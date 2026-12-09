CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Users (RBAC: ADMIN, AUDITOR, VIEWER)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'VIEWER' CHECK (role IN ('ADMIN', 'AUDITOR', 'VIEWER')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Refresh Tokens (1:N with users, supports rotation & revocation)
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id ON refresh_tokens(user_id);

-- 3. Calls (1:N with users via uploaded_by)
CREATE TABLE IF NOT EXISTS calls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id VARCHAR(64) NOT NULL UNIQUE,
  agent_name VARCHAR(120) NOT NULL DEFAULT 'Agent',
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  audio_url TEXT NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'PROCESSING', 'AUDITED', 'NEEDS_REVIEW', 'COMPLETED', 'FAILED')),
  score NUMERIC(5,1) NOT NULL DEFAULT 0,
  risk_level VARCHAR(10) NOT NULL DEFAULT 'LOW' CHECK (risk_level IN ('LOW', 'MEDIUM', 'HIGH')),
  is_automatic_fail BOOLEAN NOT NULL DEFAULT FALSE,
  transcript JSONB,
  audio_data BYTEA,
  audio_mime VARCHAR(100),
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE calls ADD COLUMN IF NOT EXISTS audio_data BYTEA;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS audio_mime VARCHAR(100);
CREATE INDEX IF NOT EXISTS idx_calls_status ON calls(status);
CREATE INDEX IF NOT EXISTS idx_calls_risk_level ON calls(risk_level);
CREATE INDEX IF NOT EXISTS idx_calls_created_at ON calls(created_at DESC);

-- 4. Checklist Rules
CREATE TABLE IF NOT EXISTS checklist_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  required_phrase VARCHAR(255) NOT NULL,
  category VARCHAR(60) NOT NULL DEFAULT 'General',
  points INT NOT NULL DEFAULT 10 CHECK (points >= 0),
  is_critical_fail BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rules_active ON checklist_rules(is_active);

-- 5. Call Rule Results (M:N join table between calls and checklist_rules)
CREATE TABLE IF NOT EXISTS call_rule_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id UUID NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
  rule_id UUID NOT NULL REFERENCES checklist_rules(id) ON DELETE CASCADE,
  ai_status VARCHAR(10) NOT NULL CHECK (ai_status IN ('PASSED', 'FAILED')),
  ai_reason TEXT NOT NULL DEFAULT '',
  override_status VARCHAR(10) CHECK (override_status IN ('PASSED', 'FAILED')),
  override_justification TEXT,
  overridden_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (call_id, rule_id)
);
CREATE INDEX IF NOT EXISTS idx_call_rule_results_call_id ON call_rule_results(call_id);

-- 6. Call Notes (1:N with calls and users)
CREATE TABLE IF NOT EXISTS call_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id UUID NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
  author_id UUID REFERENCES users(id) ON DELETE SET NULL,
  timestamp_ms INT NOT NULL DEFAULT 0 CHECK (timestamp_ms >= 0),
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_call_notes_call_id ON call_notes(call_id);

-- 7. Audit Jobs (1:N with calls — background processing queue)
CREATE TABLE IF NOT EXISTS audit_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id UUID NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED')),
  error_message TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_jobs_call_id ON audit_jobs(call_id);

-- 8. Activity Logs (1:N with users — real audit trail)
CREATE TABLE IF NOT EXISTS activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id VARCHAR(80),
  details TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_activity_logs_created_at ON activity_logs(created_at DESC);
