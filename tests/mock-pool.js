import crypto from 'crypto';

/** Lightweight in-memory PostgreSQL pool mock for running API integration tests without external DB. */
export function createInMemoryPool() {
  const state = {
    users: [],
    refresh_tokens: [],
    calls: [],
    checklist_rules: [],
    call_rule_results: [],
    call_notes: [],
    audit_jobs: [],
    activity_logs: [],
  };

  return {
    state,
    async query(sql, params = []) {
      const q = sql.replace(/\s+/g, ' ').trim();

      if (q === 'SELECT 1') return { rows: [{ '?column?': 1 }], rowCount: 1 };

      // USERS
      if (q.startsWith('SELECT id FROM users WHERE email =')) {
        const rows = state.users.filter((u) => u.email === params[0]).map((u) => ({ id: u.id }));
        return { rows, rowCount: rows.length };
      }
      if (q.startsWith('SELECT id, name, email, password_hash, role FROM users WHERE email =')) {
        const rows = state.users.filter((u) => u.email === params[0]);
        return { rows, rowCount: rows.length };
      }
      if (q.startsWith('INSERT INTO users')) {
        const user = {
          id: crypto.randomUUID(),
          name: params[0],
          email: params[1],
          password_hash: params[2],
          role: params[3] || 'VIEWER',
          created_at: new Date().toISOString(),
        };
        state.users.push(user);
        return { rows: [user], rowCount: 1 };
      }
      if (q.startsWith('SELECT id, name, email, role, created_at FROM users')) {
        return { rows: state.users, rowCount: state.users.length };
      }
      if (q.startsWith('UPDATE users SET role =')) {
        const u = state.users.find((x) => x.id === params[1]);
        if (!u) return { rows: [], rowCount: 0 };
        u.role = params[0];
        return { rows: [u], rowCount: 1 };
      }

      // REFRESH TOKENS
      if (q.startsWith('INSERT INTO refresh_tokens')) {
        const rt = {
          id: crypto.randomUUID(),
          user_id: params[0],
          token_hash: params[1],
          expires_at: params[2],
          revoked: false,
        };
        state.refresh_tokens.push(rt);
        return { rows: [rt], rowCount: 1 };
      }
      if (q.includes('FROM refresh_tokens rt JOIN users u')) {
        const rt = state.refresh_tokens.find((t) => t.token_hash === params[0]);
        if (!rt) return { rows: [], rowCount: 0 };
        const u = state.users.find((x) => x.id === rt.user_id);
        return {
          rows: [{ ...rt, name: u.name, email: u.email, role: u.role }],
          rowCount: 1,
        };
      }
      if (q.startsWith('UPDATE refresh_tokens SET revoked = TRUE WHERE id =')) {
        const rt = state.refresh_tokens.find((t) => t.id === params[0]);
        if (rt) rt.revoked = true;
        return { rows: [], rowCount: rt ? 1 : 0 };
      }
      if (q.startsWith('UPDATE refresh_tokens SET revoked = TRUE WHERE token_hash =')) {
        const rt = state.refresh_tokens.find((t) => t.token_hash === params[0]);
        if (rt) rt.revoked = true;
        return { rows: [], rowCount: rt ? 1 : 0 };
      }

      // CHECKLIST RULES
      if (q.startsWith('SELECT * FROM checklist_rules WHERE is_active = TRUE')) {
        const rows = state.checklist_rules.filter((r) => r.is_active);
        return { rows, rowCount: rows.length };
      }
      if (q.startsWith('SELECT * FROM checklist_rules WHERE id =')) {
        const rows = state.checklist_rules.filter((r) => r.id === params[0]);
        return { rows, rowCount: rows.length };
      }
      if (q.startsWith('INSERT INTO checklist_rules')) {
        const rule = {
          id: crypto.randomUUID(),
          name: params[0],
          description: params[1],
          required_phrase: params[2],
          category: params[3],
          points: params[4],
          is_critical_fail: params[5],
          is_active: true,
          created_at: new Date().toISOString(),
        };
        state.checklist_rules.push(rule);
        return { rows: [rule], rowCount: 1 };
      }
      if (q.startsWith('UPDATE checklist_rules')) {
        const r = state.checklist_rules.find((x) => x.id === params[6]);
        if (!r) return { rows: [], rowCount: 0 };
        Object.assign(r, {
          name: params[0],
          description: params[1],
          required_phrase: params[2],
          category: params[3],
          points: params[4],
          is_critical_fail: params[5],
        });
        return { rows: [r], rowCount: 1 };
      }
      if (q.startsWith('DELETE FROM checklist_rules')) {
        const idx = state.checklist_rules.findIndex((x) => x.id === params[0]);
        if (idx === -1) return { rows: [], rowCount: 0 };
        state.checklist_rules.splice(idx, 1);
        return { rows: [], rowCount: 1 };
      }

      // CALLS (pagination + filters)
      if (q.startsWith('SELECT COUNT(*)::int AS total FROM calls')) {
        const filtered = filterCalls(state.calls, q, params);
        return { rows: [{ total: filtered.length }], rowCount: 1 };
      }
      if (q.startsWith('SELECT id, external_id, agent_name, audio_url, status, score, risk_level')) {
        const limit = params[params.length - 2];
        const offset = params[params.length - 1];
        const filterParams = params.slice(0, params.length - 2);
        const filtered = filterCalls(state.calls, q, filterParams);
        const sliced = filtered.slice(offset, offset + limit);
        return { rows: sliced, rowCount: sliced.length };
      }
      if (q.startsWith('SELECT id, external_id, agent_name, uploaded_by') || q.startsWith('SELECT * FROM calls WHERE id =')) {
        const rows = state.calls.filter((c) => c.id === params[0]);
        return { rows, rowCount: rows.length };
      }
      if (q.startsWith('SELECT id FROM calls WHERE id =')) {
        const rows = state.calls.filter((c) => c.id === params[0]).map((c) => ({ id: c.id }));
        return { rows, rowCount: rows.length };
      }
      if (q.startsWith('DELETE FROM calls WHERE id =')) {
        const idx = state.calls.findIndex((c) => c.id === params[0]);
        if (idx === -1) return { rows: [], rowCount: 0 };
        const [removed] = state.calls.splice(idx, 1);
        return { rows: [removed], rowCount: 1 };
      }
      if (q.startsWith('UPDATE calls SET score =')) {
        const c = state.calls.find((x) => x.id === params[3]);
        if (!c) return { rows: [], rowCount: 0 };
        c.score = params[0];
        c.risk_level = params[1];
        c.is_automatic_fail = params[2];
        return { rows: [c], rowCount: 1 };
      }
      if (q.startsWith("UPDATE calls SET status = 'COMPLETED'")) {
        const c = state.calls.find((x) => x.id === params[0]);
        if (!c) return { rows: [], rowCount: 0 };
        c.status = 'COMPLETED';
        c.submitted_at = new Date().toISOString();
        return { rows: [c], rowCount: 1 };
      }

      // CALL RULE RESULTS & NOTES
      if (q.startsWith('UPDATE call_rule_results')) {
        const r = state.call_rule_results.find((x) => x.call_id === params[3] && x.rule_id === params[4]);
        if (!r) return { rows: [], rowCount: 0 };
        r.override_status = params[0];
        r.override_justification = params[1];
        r.overridden_by = params[2];
        return { rows: [{ id: r.id }], rowCount: 1 };
      }
      if (q.startsWith('SELECT crr.ai_status, crr.override_status')) {
        const rows = state.call_rule_results
          .filter((x) => x.call_id === params[0])
          .map((x) => {
            const rule = state.checklist_rules.find((r) => r.id === x.rule_id);
            return { ...x, points: rule?.points || 0, is_critical_fail: rule?.is_critical_fail || false };
          });
        return { rows, rowCount: rows.length };
      }
      if (q.startsWith('INSERT INTO call_notes')) {
        const note = {
          id: crypto.randomUUID(),
          call_id: params[0],
          author_id: params[1],
          timestamp_ms: params[2],
          text: params[3],
          created_at: new Date().toISOString(),
        };
        state.call_notes.push(note);
        return { rows: [note], rowCount: 1 };
      }

      // ACTIVITY LOGS
      if (q.startsWith('INSERT INTO activity_logs')) {
        const log = {
          id: crypto.randomUUID(),
          user_id: params[0],
          action: params[1],
          entity_type: params[2],
          entity_id: params[3] || null,
          details: params[4] || '',
          created_at: new Date().toISOString(),
        };
        state.activity_logs.push(log);
        return { rows: [log], rowCount: 1 };
      }

      return { rows: [], rowCount: 0 };
    },
  };
}

function filterCalls(calls, q, params) {
  let result = [...calls];
  let idx = 0;
  if (q.includes('ILIKE')) {
    const term = params[idx++].replace(/%/g, '').toLowerCase();
    result = result.filter(
      (c) => c.external_id.toLowerCase().includes(term) || c.agent_name.toLowerCase().includes(term),
    );
  }
  if (q.includes('risk_level =')) {
    const risk = params[idx++];
    result = result.filter((c) => c.risk_level === risk);
  }
  if (q.includes('status =')) {
    const st = params[idx++];
    result = result.filter((c) => c.status === st);
  }
  return result;
}
