import React, { useState } from 'react';
import { ShieldCheck, CheckCircle2, AlertCircle, Settings2 } from 'lucide-react';
import { CallRecord, ChecklistRule } from '@/lib/api';

interface ChecklistViewProps {
  call: CallRecord;
  rules: ChecklistRule[];
  onOverride: (ruleId: string, status: 'PASSED' | 'FAILED') => Promise<void>;
  onSubmit: () => Promise<void>;
}

export function ChecklistView({ call, rules, onOverride, onSubmit }: ChecklistViewProps) {
  const [editing, setEditing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const items = rules.map((rule) => {
    const auto = call.aiResults?.find((r) => r.ruleId === rule.id);
    const manual = call.overrides?.[rule.id];
    const status = manual?.status || auto?.status || 'FAILED';
    return { rule, status, reason: auto?.reason, isOverridden: Boolean(manual) };
  });

  const passedCount = items.filter((i) => i.status === 'PASSED').length;

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      await onSubmit();
    } finally {
      setSubmitting(false);
    }
  };

  const riskColor =
    call.riskLevel === 'HIGH'
      ? 'text-red-600'
      : call.riskLevel === 'MEDIUM'
      ? 'text-amber-600'
      : 'text-emerald-600';

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm flex flex-col h-full overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldCheck size={16} className="text-blue-600" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">Compliance Checklist</h3>
            <p className="text-[11px] text-slate-400">
              {passedCount}/{items.length} passed
            </p>
          </div>
        </div>
        <button
          onClick={() => setEditing((e) => !e)}
          className={`p-1.5 rounded-lg border text-xs flex items-center gap-1 ${
            editing ? 'bg-blue-50 border-blue-200 text-blue-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
          title="Toggle manual overrides"
        >
          <Settings2 size={14} />
          Override
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2 p-3 border-b border-slate-100 bg-slate-50">
        <div className="bg-white p-2.5 rounded-lg border border-slate-200">
          <p className="text-[10px] font-bold text-slate-400 uppercase">Score</p>
          <p className="text-lg font-black text-slate-900">{call.score ?? 0}%</p>
        </div>
        <div className="bg-white p-2.5 rounded-lg border border-slate-200">
          <p className="text-[10px] font-bold text-slate-400 uppercase">Risk</p>
          <p className={`text-lg font-black ${riskColor}`}>{call.riskLevel || 'LOW'}</p>
        </div>
        <div className="bg-white p-2.5 rounded-lg border border-slate-200">
          <p className="text-[10px] font-bold text-slate-400 uppercase">Status</p>
          <p className="text-xs font-bold text-slate-700 mt-1">{call.status}</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {items.map(({ rule, status, reason, isOverridden }) => {
          const passed = status === 'PASSED';
          return (
            <div
              key={rule.id}
              className={`p-3 rounded-lg border ${
                passed ? 'bg-emerald-50/40 border-emerald-200' : 'bg-red-50/40 border-red-200'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  {passed ? (
                    <CheckCircle2 size={16} className="text-emerald-600 mt-0.5 shrink-0" />
                  ) : (
                    <AlertCircle size={16} className="text-red-600 mt-0.5 shrink-0" />
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-bold text-slate-900">{rule.name}</p>
                      {rule.isCriticalFail && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-700">
                          Critical
                        </span>
                      )}
                    </div>
                    {rule.description && (
                      <p className="text-[11px] text-slate-500 mt-0.5">{rule.description}</p>
                    )}
                    {reason && (
                      <p className="text-[11px] text-slate-600 italic mt-1">{reason}</p>
                    )}
                    {isOverridden && (
                      <p className="text-[10px] font-semibold text-blue-600 mt-1">Manual override applied</p>
                    )}
                  </div>
                </div>

                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                    passed ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'
                  }`}
                >
                  {passed ? 'PASS' : 'FAIL'}
                </span>
              </div>

              {editing && (
                <div className="mt-2.5 pt-2 border-t border-slate-200/70 flex justify-end gap-2">
                  <button
                    onClick={() => onOverride(rule.id, 'PASSED')}
                    className="px-2.5 py-1 text-xs font-medium rounded border border-emerald-200 bg-white hover:bg-emerald-50 text-emerald-700"
                  >
                    Mark Pass
                  </button>
                  <button
                    onClick={() => onOverride(rule.id, 'FAILED')}
                    className="px-2.5 py-1 text-xs font-medium rounded border border-red-200 bg-white hover:bg-red-50 text-red-700"
                  >
                    Mark Fail
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="p-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
        <span className="text-[11px] font-mono text-slate-400">{call.externalId}</span>
        <button
          onClick={handleSubmit}
          disabled={submitting}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold rounded-lg"
        >
          {submitting ? 'Saving...' : call.status === 'COMPLETED' ? 'Audit Completed' : 'Submit Final Audit'}
        </button>
      </div>
    </div>
  );
}
