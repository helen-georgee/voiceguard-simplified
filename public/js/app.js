import { apiFetch, clearSession, esc, formatTime, getUser, setSession, TOKEN_KEYS, validateEmail, validatePassword } from './api.js';
import { renderCharts } from './charts.js';

const root = document.getElementById('app');
let wsClient = null;
let liveEvents = [];

function navigate(path) {
  if (window.location.pathname !== path) history.pushState({}, '', path);
  renderRoute();
}

window.addEventListener('popstate', renderRoute);
window.addEventListener('vg-auth-expired', () => navigate('/login'));

function startLiveFeed(onUpdate) {
  if (wsClient) {
    wsClient.close();
    wsClient = null;
  }
  const isLocal = ['localhost', '127.0.0.1'].includes(window.location.hostname);
  if (isLocal) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    wsClient = new WebSocket(`${proto}//${window.location.host}/ws`);
    wsClient.onmessage = (msg) => {
      try {
        const ev = JSON.parse(msg.data);
        liveEvents = [ev, ...liveEvents].slice(0, 6);
        onUpdate?.();
      } catch {}
    };
  }
}

function renderShell(activePath, contentHtml) {
  const user = getUser();
  const navLinks = [
    { href: '/', label: 'Overview' },
    { href: '/workspace', label: 'Audit Workspace' },
    { href: '/compliance', label: 'Compliance Rules' },
    ...(user?.role === 'ADMIN' ? [{ href: '/admin', label: 'Admin & Logs' }] : []),
  ];

  root.innerHTML = `
    <div class="shell">
      <header class="mobile-bar">
        <img src="/logo.png" alt="VoiceGuard" />
        <button id="menuOpenBtn" class="menu-btn" aria-label="Open navigation menu">Menu</button>
      </header>
      <aside id="sidebar" class="sidebar" aria-label="Primary Navigation">
        <div class="sidebar-header">
          <img src="/logo.png" alt="VoiceGuard" />
          <button id="menuCloseBtn" class="menu-btn" style="display:none;" aria-label="Close menu">✕</button>
        </div>
        <nav class="nav">
          ${navLinks
            .map((l) => {
              const active = l.href === '/' ? activePath === '/' : activePath.startsWith(l.href);
              return `<a href="${l.href}" data-nav class="${active ? 'active' : ''}">${l.label}</a>`;
            })
            .join('')}
        </nav>
        <div class="sidebar-footer">
          <div style="font-weight:700;">${esc(user?.name)}</div>
          <div class="role-tag">${esc(user?.role)}</div>
          <button id="logoutBtn" class="btn btn-outline btn-full">Sign Out</button>
        </div>
      </aside>
      <main class="main">${contentHtml}</main>
    </div>
  `;

  root.querySelectorAll('[data-nav]').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      navigate(a.getAttribute('href'));
    });
  });

  const sidebar = document.getElementById('sidebar');
  const closeBtn = document.getElementById('menuCloseBtn');
  document.getElementById('menuOpenBtn')?.addEventListener('click', () => {
    sidebar.classList.add('open');
    closeBtn.style.display = 'inline-flex';
  });
  closeBtn?.addEventListener('click', () => sidebar.classList.remove('open'));
  document.getElementById('logoutBtn')?.addEventListener('click', async () => {
    const refreshToken = localStorage.getItem(TOKEN_KEYS.refresh);
    if (refreshToken) {
      await fetch('/api/v1/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      }).catch(() => {});
    }
    clearSession();
    navigate('/login');
  });
}

function renderAuth(isRegister = false) {
  root.innerHTML = `
    <div class="auth-wrap">
      <div class="auth-card">
        <div style="text-align:center;margin-bottom:20px;">
          <img src="/logo.png" alt="VoiceGuard" style="height:46px;margin-bottom:8px;" />
          <h1 style="font-size:20px;margin:0 0 4px;">${isRegister ? 'Create an Account' : 'Sign in to VoiceGuard'}</h1>
          <p style="font-size:12px;color:var(--muted);margin:0;">${isRegister ? 'New accounts start with Viewer access' : 'Call quality & compliance auditing platform'}</p>
        </div>
        <form id="authForm" novalidate>
          ${isRegister ? `<div class="field"><label for="nameInput">Full Name</label><input id="nameInput" class="input" placeholder="Jane Smith"/><div id="nameErr" class="error-text"></div></div>` : ''}
          <div class="field"><label for="emailInput">Email Address</label><input id="emailInput" type="email" class="input" placeholder="admin@voiceguard.ai"/><div id="emailErr" class="error-text"></div></div>
          <div class="field"><label for="passInput">Password</label><input id="passInput" type="password" class="input" placeholder="••••••"/><div id="passErr" class="error-text"></div></div>
          <div id="serverErr" class="alert-error" style="display:none;"></div>
          <button id="authSubmit" class="btn btn-primary btn-full" type="submit">${isRegister ? 'Create Account' : 'Sign In'}</button>
        </form>
        ${
          !isRegister
            ? `<div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border-light);">
                <div style="text-align:center;font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;">Quick Demo Accounts</div>
                <div class="demo-grid">
                  <button type="button" class="btn btn-outline demo-btn" data-email="admin@voiceguard.ai" data-pass="Admin123!">Admin</button>
                  <button type="button" class="btn btn-outline demo-btn" data-email="auditor@voiceguard.ai" data-pass="Auditor123!">Auditor</button>
                  <button type="button" class="btn btn-outline demo-btn" data-email="viewer@voiceguard.ai" data-pass="Viewer123!">Viewer</button>
                </div>
              </div>`
            : ''
        }
        <p style="text-align:center;font-size:12px;color:var(--muted);margin:16px 0 0;">
          ${isRegister ? 'Already registered? <a href="/login" data-nav style="color:var(--primary);font-weight:600;">Sign in</a>' : 'Need an account? <a href="/register" data-nav style="color:var(--primary);font-weight:600;">Register</a>'}
        </p>
      </div>
    </div>
  `;

  root.querySelectorAll('[data-nav]').forEach((a) =>
    a.addEventListener('click', (e) => {
      e.preventDefault();
      navigate(a.getAttribute('href'));
    }),
  );

  root.querySelectorAll('.demo-btn').forEach((btn) =>
    btn.addEventListener('click', () => {
      document.getElementById('emailInput').value = btn.dataset.email;
      document.getElementById('passInput').value = btn.dataset.pass;
    }),
  );

  const emailEl = document.getElementById('emailInput');
  const passEl = document.getElementById('passInput');
  const nameEl = document.getElementById('nameInput');

  emailEl.addEventListener('input', () => (document.getElementById('emailErr').textContent = validateEmail(emailEl.value) || ''));
  passEl.addEventListener('input', () => (document.getElementById('passErr').textContent = validatePassword(passEl.value) || ''));

  document.getElementById('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const eErr = validateEmail(emailEl.value);
    const pErr = validatePassword(passEl.value);
    const nErr = isRegister && !nameEl.value.trim() ? 'Full name is required' : null;
    document.getElementById('emailErr').textContent = eErr || '';
    document.getElementById('passErr').textContent = pErr || '';
    if (isRegister) document.getElementById('nameErr').textContent = nErr || '';
    if (eErr || pErr || nErr) return;

    const errBox = document.getElementById('serverErr');
    errBox.style.display = 'none';
    try {
      const endpoint = isRegister ? '/api/v1/auth/register' : '/api/v1/auth/login';
      const payload = isRegister
        ? { name: nameEl.value.trim(), email: emailEl.value.trim(), password: passEl.value }
        : { email: emailEl.value.trim(), password: passEl.value };
      const data = await apiFetch(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      setSession(data);
      navigate('/');
    } catch (err) {
      errBox.textContent = err.message;
      errBox.style.display = 'block';
    }
  });
}

async function renderDashboard() {
  const user = getUser();
  const canUpload = user?.role === 'ADMIN' || user?.role === 'AUDITOR';
  renderShell('/', `<p>Loading dashboard...</p>`);

  const [analytics, callsPage] = await Promise.all([
    apiFetch('/api/v1/calls/analytics'),
    apiFetch('/api/v1/calls?page=1&limit=5'),
  ]);
  const s = analytics.summary;

  const recentHtml = callsPage.items
    .map(
      (c) => `<li class="list-item">
        <div>
          <a href="/workspace/${c.id}" data-nav style="font-weight:700;font-size:14px;">${esc(c.external_id)}</a>
          <div style="font-size:12px;color:var(--muted);">${esc(c.agent_name)} · ${esc(c.status)}</div>
        </div>
        <div style="display:flex;align-items:center;gap:10px;">
          <strong>${c.score}%</strong>
          <span class="badge badge-${esc(c.risk_level)}">${esc(c.risk_level)}</span>
        </div>
      </li>`,
    )
    .join('');

  const feedItems = (liveEvents.length ? liveEvents : callsPage.items.slice(0, 4).map((c) => ({
    callId: c.id,
    externalId: c.external_id,
    agentName: c.agent_name,
    score: c.score,
    riskLevel: c.risk_level,
    type: c.risk_level === 'HIGH' ? 'HIGH_RISK_ALERT' : 'CALL_AUDITED',
  })))
    .map(
      (ev) => `<li class="list-item">
        <div>
          <a href="/workspace/${ev.callId}" data-nav style="font-weight:700;font-size:13px;">${esc(ev.externalId)} · ${esc(ev.agentName)}</a>
          <div style="font-size:11px;color:var(--muted);">${ev.type === 'HIGH_RISK_ALERT' ? 'High-risk violation detected' : 'Audit completed'}</div>
        </div>
        <span class="badge badge-${esc(ev.riskLevel)}">${ev.score}% · ${esc(ev.riskLevel)}</span>
      </li>`,
    )
    .join('');

  renderShell(
    '/',
    `
    <h1 class="page-title">Compliance Dashboard</h1>
    <p class="page-sub">Aggregated compliance analytics, call uploads, and live audit feed.</p>
    <div class="grid-3">
      <div class="card"><div class="kpi-label">Total Calls</div><div class="kpi-value">${s.total_calls}</div></div>
      <div class="card"><div class="kpi-label">Average Score</div><div class="kpi-value" style="color:var(--primary);">${s.avg_score}%</div></div>
      <div class="card"><div class="kpi-label">High Risk Calls</div><div class="kpi-value" style="color:var(--danger);">${s.high_risk_count}</div></div>
    </div>
    ${renderCharts(analytics)}
    <div class="grid-2">
      <div>
        ${
          canUpload
            ? `<div class="card" style="margin-bottom:20px;">
                <h2 class="card-title">Upload Call Recording</h2>
                <p class="card-sub">Queued for Deepgram STT &amp; AI compliance audit</p>
                <form id="uploadForm">
                  <div class="field"><label for="audioFile">Audio File (MP3/WAV/M4A)</label><input id="audioFile" type="file" accept="audio/*" class="input" required /></div>
                  <div class="field"><label for="agentInput">Agent Name</label><input id="agentInput" class="input" placeholder="e.g. Alex Morgan" /></div>
                  <div id="uploadErr" class="error-text"></div>
                  <button id="uploadBtn" type="submit" class="btn btn-primary btn-full">Upload &amp; Queue Audit</button>
                </form>
              </div>`
            : ''
        }
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <h2 class="card-title" style="margin:0;">Real-Time Audit Feed</h2>
            <span class="badge badge-LOW">Live</span>
          </div>
          <ul class="list">${feedItems || '<li class="list-item">No events yet.</li>'}</ul>
        </div>
      </div>
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <h2 class="card-title" style="margin:0;">Recent Calls</h2>
          <a href="/workspace" data-nav style="font-size:12px;font-weight:700;color:var(--primary);">View all →</a>
        </div>
        <ul class="list">${recentHtml || '<li class="list-item">No calls found.</li>'}</ul>
      </div>
    </div>
    `,
  );

  startLiveFeed(() => {
    if (window.location.pathname === '/') renderDashboard();
  });

  document.getElementById('uploadForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const file = document.getElementById('audioFile').files[0];
    const errEl = document.getElementById('uploadErr');
    if (!file) {
      errEl.textContent = 'Please select an audio file.';
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      errEl.textContent = 'File must be under 4 MB.';
      return;
    }
    const btn = document.getElementById('uploadBtn');
    btn.disabled = true;
    btn.textContent = 'Uploading...';
    const formData = new FormData();
    formData.append('file', file);
    formData.append('agentName', document.getElementById('agentInput').value.trim() || 'Agent');
    try {
      const call = await apiFetch('/api/v1/calls/upload', { method: 'POST', body: formData });
      navigate(`/workspace/${call.id}`);
    } catch (err) {
      errEl.textContent = err.message;
      btn.disabled = false;
      btn.textContent = 'Upload & Queue Audit';
    }
  });
}

let wsFilterState = { page: 1, search: '', riskLevel: 'ALL', status: 'ALL' };

async function renderWorkspaceList() {
  const user = getUser();
  const params = new URLSearchParams({
    page: String(wsFilterState.page),
    limit: '6',
    riskLevel: wsFilterState.riskLevel,
    status: wsFilterState.status,
  });
  if (wsFilterState.search.trim()) params.set('search', wsFilterState.search.trim());

  const data = await apiFetch(`/api/v1/calls?${params.toString()}`);

  const rows = data.items
    .map(
      (c) => `<li class="list-item">
        <div>
          <div style="font-weight:700;">${esc(c.external_id)}</div>
          <div style="font-size:12px;color:var(--muted);">${esc(c.agent_name)} · ${esc(c.status)} · ${new Date(c.created_at).toLocaleString()}</div>
        </div>
        <div style="display:flex;align-items:center;gap:10px;">
          <strong>${c.score}%</strong>
          <span class="badge badge-${esc(c.risk_level)}">${esc(c.risk_level)}</span>
          ${user?.role === 'ADMIN' ? `<button class="btn btn-danger del-call" data-id="${c.id}">Delete</button>` : ''}
          <a href="/workspace/${c.id}" data-nav class="btn btn-outline">Open →</a>
        </div>
      </li>`,
    )
    .join('');

  renderShell(
    '/workspace',
    `
    <h1 class="page-title">Audit Workspace</h1>
    <p class="page-sub">Search, filter, and review call compliance audits.</p>
    <div class="card" style="margin-bottom:16px;">
      <div class="grid-3" style="margin-bottom:0;">
        <input id="fSearch" aria-label="Search calls" class="input" placeholder="Search ID or agent..." value="${esc(wsFilterState.search)}" />
        <select id="fRisk" aria-label="Filter by risk" class="select">
          ${['ALL', 'HIGH', 'MEDIUM', 'LOW'].map((r) => `<option value="${r}" ${wsFilterState.riskLevel === r ? 'selected' : ''}>${r === 'ALL' ? 'All Risk Levels' : r + ' Risk'}</option>`).join('')}
        </select>
        <select id="fStatus" aria-label="Filter by status" class="select">
          ${['ALL', 'QUEUED', 'PROCESSING', 'AUDITED', 'NEEDS_REVIEW', 'COMPLETED'].map((s) => `<option value="${s}" ${wsFilterState.status === s ? 'selected' : ''}>${s === 'ALL' ? 'All Statuses' : s}</option>`).join('')}
        </select>
      </div>
    </div>
    <div class="card">
      <ul class="list">${rows || '<li class="list-item">No matching calls found.</li>'}</ul>
      <div style="display:flex;justify-content:space-between;align-items:center;padding-top:12px;font-size:12px;color:var(--muted);">
        <span>Page ${data.page} of ${data.totalPages} (${data.total} total)</span>
        <div style="display:flex;gap:8px;">
          <button id="prevPage" class="btn btn-outline" ${data.page <= 1 ? 'disabled' : ''}>Previous</button>
          <button id="nextPage" class="btn btn-outline" ${data.page >= data.totalPages ? 'disabled' : ''}>Next</button>
        </div>
      </div>
    </div>
    `,
  );

  document.getElementById('fSearch').addEventListener('change', (e) => {
    wsFilterState = { ...wsFilterState, page: 1, search: e.target.value };
    renderWorkspaceList();
  });
  document.getElementById('fRisk').addEventListener('change', (e) => {
    wsFilterState = { ...wsFilterState, page: 1, riskLevel: e.target.value };
    renderWorkspaceList();
  });
  document.getElementById('fStatus').addEventListener('change', (e) => {
    wsFilterState = { ...wsFilterState, page: 1, status: e.target.value };
    renderWorkspaceList();
  });
  document.getElementById('prevPage').addEventListener('click', () => {
    wsFilterState.page -= 1;
    renderWorkspaceList();
  });
  document.getElementById('nextPage').addEventListener('click', () => {
    wsFilterState.page += 1;
    renderWorkspaceList();
  });
  root.querySelectorAll('.del-call').forEach((btn) =>
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this call?')) return;
      await apiFetch(`/api/v1/calls/${btn.dataset.id}`, { method: 'DELETE' });
      renderWorkspaceList();
    }),
  );
}

async function renderWorkspaceDetail(id) {
  const user = getUser();
  const canEdit = user?.role === 'ADMIN' || user?.role === 'AUDITOR';
  const data = await apiFetch(`/api/v1/calls/${id}`);
  const { call, results, notes } = data;

  const words = call.transcript?.words || [];
  const turns = [];
  for (const w of words) {
    const spk = (w.speaker ?? 0) === 0 ? 'AGENT' : 'CUSTOMER';
    const last = turns[turns.length - 1];
    if (!last || last.speaker !== spk) turns.push({ speaker: spk, text: w.word, startMs: w.startMs, endMs: w.endMs });
    else {
      last.text += ' ' + w.word;
      last.endMs = w.endMs;
    }
  }

  const turnsHtml = turns
    .map((t, idx) => {
      const turnNotes = notes
        .filter((n) => n.timestamp_ms === t.startMs)
        .map((n) => `<div class="note-box"><strong>${esc(n.author_name || 'Auditor')}:</strong> ${esc(n.text)}</div>`)
        .join('');
      return `<div class="turn" data-idx="${idx}" data-start="${t.startMs / 1000}">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div><span class="speaker-${t.speaker}">${t.speaker}</span> <span style="font-size:11px;color:var(--muted);">${formatTime(t.startMs / 1000)}</span></div>
          ${canEdit ? `<button class="btn btn-outline add-note-btn" data-ms="${t.startMs}" style="padding:2px 8px;font-size:11px;">+ Note</button>` : ''}
        </div>
        <div style="font-size:14px;margin-top:4px;">${esc(t.text)}</div>
        ${turnNotes}
      </div>`;
    })
    .join('');

  const resultsHtml = results
    .map((r) => {
      const st = r.override_status || r.ai_status;
      return `<div style="padding:12px;border:1px solid var(--border-light);border-radius:8px;margin-bottom:10px;">
        <div style="display:flex;justify-content:space-between;gap:8px;align-items:start;">
          <div>
            <div style="font-size:13px;font-weight:700;">${esc(r.name)} ${r.is_critical_fail ? '<span class="badge badge-FAILED">Critical</span>' : ''}</div>
            <div style="font-size:12px;color:var(--muted);">${esc(r.ai_reason || r.description)}</div>
            ${r.override_status ? `<div style="font-size:11px;color:var(--primary);font-weight:600;margin-top:4px;">Manual override: ${esc(r.override_status)}</div>` : ''}
          </div>
          <span class="badge badge-${esc(st)}">${esc(st)}</span>
        </div>
        ${
          canEdit
            ? `<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:8px;">
                <button class="btn btn-outline ovr-btn" data-rule="${r.rule_id}" data-status="PASSED" style="padding:4px 10px;font-size:11px;">Mark Pass</button>
                <button class="btn btn-danger ovr-btn" data-rule="${r.rule_id}" data-status="FAILED" style="padding:4px 10px;font-size:11px;">Mark Fail</button>
              </div>`
            : ''
        }
      </div>`;
    })
    .join('');

  const accessToken = localStorage.getItem(TOKEN_KEYS.access) || '';
  const audioSrc = call.audio_url?.startsWith('api/')
    ? `/${call.audio_url}?token=${encodeURIComponent(accessToken)}`
    : `/${call.audio_url}`;
  const transcriptNotice = call.transcript?.error
    ? `<div class="alert-error">${esc(call.transcript.error)}</div>`
    : '';

  renderShell(
    '/workspace',
    `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:10px;">
      <div style="display:flex;align-items:center;gap:12px;">
        <a href="/workspace" data-nav class="btn btn-outline">← Back</a>
        <div>
          <h1 class="page-title" style="font-size:20px;">${esc(call.external_id)}</h1>
          <div style="font-size:12px;color:var(--muted);">${esc(call.agent_name)} · ${esc(call.status)}</div>
        </div>
      </div>
      <button id="exportVttBtn" class="btn btn-outline">Export .vtt</button>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <audio id="audioEl" controls src="${esc(audioSrc)}" style="width:100%;"></audio>
    </div>

    <div class="grid-ws">
      <div class="card" style="max-height:540px;overflow-y:auto;">
        <h2 class="card-title">Call Transcript</h2>
        <p class="card-sub">Click any turn to jump playback to that timestamp</p>
        ${transcriptNotice}
        ${turnsHtml || (!transcriptNotice ? '<p style="color:var(--muted);font-size:13px;">Transcript processing or unavailable.</p>' : '')}
      </div>
      <div class="card">
        <h2 class="card-title">Compliance Checklist</h2>
        <div class="grid-3" style="margin:10px 0 14px;">
          <div style="padding:8px;background:#f8fafc;border-radius:8px;"><div class="kpi-label">Score</div><strong>${call.score}%</strong></div>
          <div style="padding:8px;background:#f8fafc;border-radius:8px;"><div class="kpi-label">Risk</div><span class="badge badge-${esc(call.risk_level)}">${esc(call.risk_level)}</span></div>
          <div style="padding:8px;background:#f8fafc;border-radius:8px;"><div class="kpi-label">Status</div><strong style="font-size:12px;">${esc(call.status)}</strong></div>
        </div>
        ${resultsHtml}
        ${canEdit ? `<button id="submitAuditBtn" class="btn btn-primary btn-full">${call.status === 'COMPLETED' ? 'Audit Completed' : 'Submit Final Audit'}</button>` : ''}
      </div>
    </div>
    `,
  );

  const audio = document.getElementById('audioEl');
  root.querySelectorAll('.turn').forEach((el) =>
    el.addEventListener('click', () => {
      audio.currentTime = Number(el.dataset.start);
      audio.play().catch(() => {});
    }),
  );

  root.querySelectorAll('.add-note-btn').forEach((btn) =>
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const text = prompt('Enter audit note:');
      if (!text?.trim()) return;
      await apiFetch(`/api/v1/calls/${id}/notes`, {
        method: 'POST',
        body: JSON.stringify({ timestampMs: Number(btn.dataset.ms), text: text.trim() }),
      });
      renderWorkspaceDetail(id);
    }),
  );

  root.querySelectorAll('.ovr-btn').forEach((btn) =>
    btn.addEventListener('click', async () => {
      await apiFetch(`/api/v1/calls/${id}/override`, {
        method: 'POST',
        body: JSON.stringify({ ruleId: btn.dataset.rule, status: btn.dataset.status, justification: 'Manual Override' }),
      });
      renderWorkspaceDetail(id);
    }),
  );

  document.getElementById('submitAuditBtn')?.addEventListener('click', async () => {
    await apiFetch(`/api/v1/calls/${id}/submit`, { method: 'POST' });
    renderWorkspaceDetail(id);
  });

  document.getElementById('exportVttBtn').addEventListener('click', () => {
    const lines = ['WEBVTT\n'];
    for (const t of turns) {
      const s = new Date(t.startMs).toISOString().substring(11, 23);
      const e = new Date(t.endMs).toISOString().substring(11, 23);
      lines.push(`${s} --> ${e}\n<v ${t.speaker}>${t.text}\n`);
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/vtt' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${call.external_id}.vtt`;
    a.click();
  });

  if (['QUEUED', 'PROCESSING'].includes(call.status)) {
    setTimeout(() => {
      if (window.location.pathname === `/workspace/${id}`) renderWorkspaceDetail(id);
    }, 2500);
  }
}

async function renderCompliance() {
  const user = getUser();
  const isAdmin = user?.role === 'ADMIN';
  const rules = await apiFetch('/api/v1/rules');

  const listHtml = rules
    .map(
      (r) => `<li class="list-item">
        <div>
          <div style="font-weight:700;">${esc(r.name)} <span class="badge" style="background:#f1f5f9;">${esc(r.category)}</span> ${r.is_critical_fail ? '<span class="badge badge-FAILED">Critical</span>' : ''}</div>
          <div style="font-size:12px;color:var(--muted);">${esc(r.description)}</div>
          <div style="font-size:12px;font-family:monospace;color:var(--muted);">Phrase: "${esc(r.required_phrase)}" · ${r.points} pts</div>
        </div>
        ${isAdmin ? `<button class="btn btn-danger del-rule" data-id="${r.id}">Delete</button>` : ''}
      </li>`,
    )
    .join('');

  renderShell(
    '/compliance',
    `
    <h1 class="page-title">Compliance Rules</h1>
    <p class="page-sub">${isAdmin ? 'Manage checklist criteria evaluated on uploaded calls.' : 'Active checklist criteria (Admin required to modify).'}</p>
    ${
      isAdmin
        ? `<div class="card" style="margin-bottom:20px;">
            <h2 class="card-title">Add Compliance Rule</h2>
            <form id="ruleForm">
              <div class="grid-2" style="margin-bottom:8px;">
                <div class="field"><label for="rName">Rule Name</label><input id="rName" class="input" required /></div>
                <div class="field"><label for="rCat">Category</label><input id="rCat" class="input" value="General" required /></div>
                <div class="field"><label for="rPhrase">Required Phrase</label><input id="rPhrase" class="input" required /></div>
                <div class="field"><label for="rPts">Points</label><input id="rPts" type="number" min="0" class="input" value="10" required /></div>
              </div>
              <div class="field"><label for="rDesc">Description</label><input id="rDesc" class="input" /></div>
              <label style="display:flex;align-items:center;gap:8px;font-size:13px;margin-bottom:12px;">
                <input id="rCrit" type="checkbox" /> Critical Failure (forces High Risk if failed)
              </label>
              <div id="ruleErr" class="error-text"></div>
              <button type="submit" class="btn btn-primary">Add Rule</button>
            </form>
          </div>`
        : ''
    }
    <div class="card"><ul class="list">${listHtml}</ul></div>
    `,
  );

  document.getElementById('ruleForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('rName').value.trim();
    const requiredPhrase = document.getElementById('rPhrase').value.trim();
    if (!name || !requiredPhrase) {
      document.getElementById('ruleErr').textContent = 'Name and required phrase are mandatory.';
      return;
    }
    await apiFetch('/api/v1/rules', {
      method: 'POST',
      body: JSON.stringify({
        name,
        category: document.getElementById('rCat').value.trim() || 'General',
        requiredPhrase,
        points: Number(document.getElementById('rPts').value) || 10,
        description: document.getElementById('rDesc').value.trim(),
        isCriticalFail: document.getElementById('rCrit').checked,
      }),
    });
    renderCompliance();
  });

  root.querySelectorAll('.del-rule').forEach((btn) =>
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this rule?')) return;
      await apiFetch(`/api/v1/rules/${btn.dataset.id}`, { method: 'DELETE' });
      renderCompliance();
    }),
  );
}

async function renderAdmin() {
  const user = getUser();
  if (user?.role !== 'ADMIN') {
    renderShell('/admin', `<div class="card"><h2>Access Denied</h2><p>Admin role required.</p></div>`);
    return;
  }
  const [users, logs] = await Promise.all([
    apiFetch('/api/v1/users'),
    apiFetch('/api/v1/logs?page=1&limit=15'),
  ]);

  renderShell(
    '/admin',
    `
    <h1 class="page-title">Admin Console</h1>
    <p class="page-sub">Manage user RBAC roles and inspect system activity logs.</p>
    <div class="card table-wrap" style="margin-bottom:20px;">
      <h2 class="card-title">Users (${users.length})</h2>
      <table>
        <thead><tr><th>User</th><th>Role</th><th>Action</th></tr></thead>
        <tbody>
          ${users
            .map(
              (u) => `<tr>
                <td><strong>${esc(u.name)}</strong><div style="font-size:12px;color:var(--muted);">${esc(u.email)}</div></td>
                <td>
                  <select class="select role-sel" data-id="${u.id}" style="width:auto;padding:4px 8px;font-size:12px;">
                    ${['ADMIN', 'AUDITOR', 'VIEWER'].map((r) => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${r}</option>`).join('')}
                  </select>
                </td>
                <td><button class="btn btn-danger del-user" data-id="${u.id}" ${u.id === user.id ? 'disabled' : ''}>Delete</button></td>
              </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </div>
    <div class="card">
      <h2 class="card-title">Activity Logs (${logs.total})</h2>
      <ul class="list">
        ${logs.items
          .map(
            (l) => `<li class="list-item">
              <div><strong style="color:var(--primary);font-size:12px;">${esc(l.action)}</strong> <span style="font-size:13px;">${esc(l.details)}</span></div>
              <span style="font-size:11px;color:var(--muted);">${esc(l.actor_email || 'system')} · ${new Date(l.created_at).toLocaleString()}</span>
            </li>`,
          )
          .join('')}
      </ul>
    </div>
    `,
  );

  root.querySelectorAll('.role-sel').forEach((sel) =>
    sel.addEventListener('change', async () => {
      await apiFetch(`/api/v1/users/${sel.dataset.id}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role: sel.value }),
      });
      renderAdmin();
    }),
  );

  root.querySelectorAll('.del-user').forEach((btn) =>
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this user?')) return;
      await apiFetch(`/api/v1/users/${btn.dataset.id}`, { method: 'DELETE' });
      renderAdmin();
    }),
  );
}

async function renderRoute() {
  const path = window.location.pathname;
  const user = getUser();

  if (path === '/login') return renderAuth(false);
  if (path === '/register') return renderAuth(true);
  if (!user) return navigate('/login');

  try {
    if (path === '/' || path === '') return await renderDashboard();
    if (path === '/workspace') return await renderWorkspaceList();
    if (path.startsWith('/workspace/')) return await renderWorkspaceDetail(path.split('/')[2]);
    if (path === '/compliance') return await renderCompliance();
    if (path === '/admin') return await renderAdmin();
    return await renderDashboard();
  } catch (err) {
    renderShell(path, `<div class="alert-error">${esc(err.message)}</div>`);
  }
}

renderRoute();
