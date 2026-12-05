import React, { useState } from 'react';
import { ShieldCheck, CheckCircle2, AlertCircle, Settings2 } from 'lucide-react';
import { CallRecord, CallRuleResult } from '@/lib/api';

interface ChecklistViewProps {
  call: CallRecord;
  results: CallRuleResult[];
  canEdit: boolean;
  onOverride: (ruleId: string, status: 'PASSED' | 'FAILED') => Promise<void>;
  onSubmit: () => Promise<void>;
}

export function ChecklistView({ call, results, canEdit, onOverride, onSubmit }: ChecklistViewProps) {
  const [editing, setEditing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const passedCount = results.filter((r) => (r.override_status || r.ai_status) === 'PASSED').length;

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      await onSubmit();
    } finally {
      setSubmitting(false);
    }
  };

  const riskColor =
    call.risk_level === 'HIGH'
      ? 'text-red-700'
      : call.risk_level === 'MEDIUM'
      ? 'text-amber-700'
      : 'text-emerald-700';

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm flex flex-col h-full overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldCheck size={16} className="text-blue-700" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">Compliance Checklist</h3>
            <p className="text-[11px] text-slate-500">
              {passedCount}/{results.length} passed
            </p>
          </div>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => setEditing((e) => !e)}
            className={`p-1.5 rounded-lg border text-xs flex items-center gap-1 ${
              editing ? 'bg-blue-50 border-blue-300 text-blue-700' : 'border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Settings2 size={14} />
            Override
          </button>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 p-3 border-b border-slate-100 bg-slate-50">
        <div className="bg-white p-2.5 rounded-lg border border-slate-200">
          <p className="text-[10px] font-bold text-slate-500 uppercase">Score</p>
          <p className="text-lg font-black text-slate-900">{call.score ?? 0}%</p>
        </div>
        <div className="bg-white p-2.5 rounded-lg border border-slate-200">
          <p className="text-[10px] font-bold text-slate-500 uppercase">Risk</p>
          <p className={`text-lg font-black ${riskColor}`}>{call.risk_level || 'LOW'}</p>
        </div>
        <div className="bg-white p-2.5 rounded-lg border border-slate-200">
          <p className="text-[10px] font-bold text-slate-500 uppercase">Status</p>
          <p className="text-xs font-bold text-slate-800 mt-1">{call.status}</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {results.map((item) => {
          const finalStatus = item.override_status || item.ai_status;
          const passed = finalStatus === 'PASSED';

          return (
            <div
              key={item.rule_id}
              className={`p-3 rounded-lg border ${
                passed ? 'bg-emerald-50/40 border-emerald-200' : 'bg-red-50/40 border-red-200'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  {passed ? (
                    <CheckCircle2 size={16} className="text-emerald-700 mt-0.5 shrink-0" />
                  ) : (
                    <AlertCircle size={16} className="text-red-700 mt-0.5 shrink-0" />
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-bold text-slate-900">{item.name}</p>
                      {item.is_critical_fail && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-800">
                          Critical
                        </span>
                      )}
                    </div>
                    {item.description && (
                      <p className="text-[11px] text-slate-600 mt-0.5">{item.description}</p>
                    )}
                    {item.ai_reason && (
                      <p className="text-[11px] text-slate-700 italic mt-1">{item.ai_reason}</p>
                    )}
                    {item.override_status && (
                      <p className="text-[10px] font-semibold text-blue-700 mt-1">
                        Manual override: {item.override_status}
                      </p>
                    )}
                  </div>
                </div>

                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                    passed ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                  }`}
                >
                  {passed ? 'PASS' : 'FAIL'}
                </span>
              </div>

              {canEdit && editing && (
                <div className="mt-2.5 pt-2 border-t border-slate-200/70 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => onOverride(item.rule_id, 'PASSED')}
                    className="px-2.5 py-1 text-xs font-medium rounded border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-800"
                  >
                    Mark Pass
                  </button>
                  <button
                    type="button"
                    onClick={() => onOverride(item.rule_id, 'FAILED')}
                    className="px-2.5 py-1 text-xs font-medium rounded border border-red-300 bg-white hover:bg-red-50 text-red-800"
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
        <span className="text-[11px] font-mono text-slate-500">{call.external_id}</span>
        {canEdit && (
          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitting}
            className="px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold rounded-lg"
          >
            {submitting ? 'Saving...' : call.status === 'COMPLETED' ? 'Audit Completed' : 'Submit Final Audit'}
          </button>
        )}
      </div>
    </div>
  );
}
