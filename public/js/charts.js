import { esc } from './api.js';

export function renderCharts(analytics) {
  if (!analytics) return '';
  const { summary, trend = [], ruleStats = [] } = analytics;
  const maxRisk = Math.max(1, summary.low_risk_count, summary.medium_risk_count, summary.high_risk_count);

  const pts = trend.length ? trend : [{ external_id: 'N/A', score: 0 }];
  const polyline = pts
    .map((p, i) => {
      const x = pts.length === 1 ? 50 : (i / (pts.length - 1)) * 100;
      const y = 100 - Math.max(0, Math.min(100, Number(p.score) || 0));
      return `${x},${y}`;
    })
    .join(' ');

  const circles = pts
    .map((p, i) => {
      const cx = pts.length === 1 ? 50 : (i / (pts.length - 1)) * 100;
      const cy = 100 - Math.max(0, Math.min(100, Number(p.score) || 0));
      return `<circle cx="${cx}" cy="${cy}" r="2.2" fill="#fff" stroke="#1d4ed8" stroke-width="1"><title>${esc(p.external_id)}: ${p.score}%</title></circle>`;
    })
    .join('');

  const bars = [
    { label: 'Low Risk', count: summary.low_risk_count, color: '#047857' },
    { label: 'Medium Risk', count: summary.medium_risk_count, color: '#b45309' },
    { label: 'High Risk', count: summary.high_risk_count, color: '#b91c1c' },
  ]
    .map(
      (b) => `
      <div style="margin-bottom:10px;">
        <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:600;margin-bottom:4px;">
          <span>${b.label}</span><span>${b.count}</span>
        </div>
        <div style="height:10px;background:#f1f5f9;border-radius:999px;overflow:hidden;">
          <div style="height:100%;width:${(b.count / maxRisk) * 100}%;background:${b.color};border-radius:999px;"></div>
        </div>
      </div>`,
    )
    .join('');

  const rulesHtml = ruleStats
    .slice(0, 4)
    .map((r) => {
      const total = r.passed + r.failed;
      const pct = total > 0 ? Math.round((r.passed / total) * 100) : 0;
      return `<div style="padding:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
        <div style="font-size:11px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(r.name)}</div>
        <div style="font-size:13px;font-weight:800;color:#1d4ed8;">${pct}% pass</div>
      </div>`;
    })
    .join('');

  return `
    <div class="grid-2">
      <div class="card">
        <h2 class="card-title">Compliance Score Trend</h2>
        <p class="card-sub">Latest ${trend.length} audited calls (hover points for score)</p>
        <div style="height:170px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px;">
          <svg role="img" aria-label="Compliance Score Trend Chart" viewBox="0 0 100 100" preserveAspectRatio="none" style="width:100%;height:100%;overflow:visible;">
            <line x1="0" y1="25" x2="100" y2="25" stroke="#e2e8f0" stroke-width="0.6"/>
            <line x1="0" y1="50" x2="100" y2="50" stroke="#e2e8f0" stroke-width="0.6"/>
            <line x1="0" y1="75" x2="100" y2="75" stroke="#e2e8f0" stroke-width="0.6"/>
            <polyline fill="none" stroke="#1d4ed8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${polyline}"/>
            ${circles}
          </svg>
        </div>
      </div>
      <div class="card">
        <h2 class="card-title">Risk &amp; Rule Breakdown</h2>
        <p class="card-sub">Aggregated across all calls</p>
        ${bars}
        ${rulesHtml ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px;">${rulesHtml}</div>` : ''}
      </div>
    </div>
  `;
}
