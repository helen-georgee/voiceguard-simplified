import React, { useState } from 'react';
import { AnalyticsData } from '@/lib/api';

export function DashboardCharts({ data }: { data: AnalyticsData | null }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!data) return null;

  const { summary, trend, ruleStats } = data;
  const maxRisk = Math.max(
    1,
    summary.low_risk_count,
    summary.medium_risk_count,
    summary.high_risk_count,
  );

  const chartPoints = trend.length ? trend : [{ external_id: 'N/A', agent_name: '', score: 0, risk_level: 'LOW' }];
  const polyline = chartPoints
    .map((p, i) => {
      const x = chartPoints.length === 1 ? 50 : (i / (chartPoints.length - 1)) * 100;
      const y = 100 - Math.max(0, Math.min(100, Number(p.score) || 0));
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Compliance Score Trend Line Chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Compliance Score Trend</h2>
            <p className="text-xs text-slate-500">Latest {trend.length} audited calls</p>
          </div>
          {hoveredIdx !== null && chartPoints[hoveredIdx] && (
            <span className="text-xs font-semibold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-md">
              {chartPoints[hoveredIdx].external_id}: {chartPoints[hoveredIdx].score}%
            </span>
          )}
        </div>

        <div className="h-44 w-full bg-slate-50 rounded-lg border border-slate-100 p-3">
          <svg
            role="img"
            aria-label="Compliance Score Trend Chart"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="w-full h-full overflow-visible"
          >
            {[25, 50, 75].map((y) => (
              <line key={y} x1="0" y1={y} x2="100" y2={y} stroke="#e2e8f0" strokeWidth="0.6" />
            ))}
            <polyline
              fill="none"
              stroke="#1d4ed8"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polyline}
            />
            {chartPoints.map((p, i) => {
              const cx = chartPoints.length === 1 ? 50 : (i / (chartPoints.length - 1)) * 100;
              const cy = 100 - Math.max(0, Math.min(100, Number(p.score) || 0));
              return (
                <circle
                  key={p.external_id + i}
                  cx={cx}
                  cy={cy}
                  r={hoveredIdx === i ? 2.6 : 1.8}
                  fill="#ffffff"
                  stroke="#1d4ed8"
                  strokeWidth="1"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(i)}
                  onMouseLeave={() => setHoveredIdx(null)}
                />
              );
            })}
          </svg>
        </div>
      </div>

      {/* Risk Distribution & Rule Pass Rate */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Risk & Rule Breakdown</h2>
          <p className="text-xs text-slate-500">Aggregated across all calls</p>
        </div>

        <div className="space-y-2.5">
          {[
            { label: 'Low Risk', count: summary.low_risk_count, bar: 'bg-emerald-600' },
            { label: 'Medium Risk', count: summary.medium_risk_count, bar: 'bg-amber-500' },
            { label: 'High Risk', count: summary.high_risk_count, bar: 'bg-red-600' },
          ].map((item) => (
            <div key={item.label} className="space-y-1">
              <div className="flex justify-between text-xs font-medium text-slate-700">
                <span>{item.label}</span>
                <span>{item.count}</span>
              </div>
              <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full ${item.bar} rounded-full transition-all`}
                  style={{ width: `${(item.count / maxRisk) * 100}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        {ruleStats.length > 0 && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-2">
            {ruleStats.slice(0, 4).map((r) => {
              const total = r.passed + r.failed;
              const pct = total > 0 ? Math.round((r.passed / total) * 100) : 0;
              return (
                <div key={r.name} className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                  <p className="text-[11px] font-semibold text-slate-700 truncate">{r.name}</p>
                  <p className="text-xs font-bold text-blue-700">{pct}% pass rate</p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
