import React, { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { Trash2, Search } from 'lucide-react';
import { Layout } from '@/components/Layout';
import { ProtectedRoute, useAuth } from '@/lib/auth';
import { apiFetch, CallRecord, PaginatedResult } from '@/lib/api';

export default function WorkspaceIndexPage() {
  const { user } = useAuth();
  const [data, setData] = useState<PaginatedResult<CallRecord>>({
    items: [],
    total: 0,
    page: 1,
    limit: 6,
    totalPages: 1,
  });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [riskLevel, setRiskLevel] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [loading, setLoading] = useState(true);

  const loadCalls = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({
      page: String(page),
      limit: '6',
      riskLevel,
      status,
    });
    if (search.trim()) params.set('search', search.trim());

    apiFetch<PaginatedResult<CallRecord>>(`/api/v1/calls?${params.toString()}`)
      .then(setData)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [page, search, riskLevel, status]);

  useEffect(() => {
    if (user) loadCalls();
  }, [user, loadCalls]);

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this call recording?')) return;
    await apiFetch(`/api/v1/calls/${id}`, { method: 'DELETE' });
    loadCalls();
  };

  return (
    <ProtectedRoute>
      <Layout>
        <Head>
          <title>Audit Workspace — VoiceGuard</title>
        </Head>

        <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Audit Workspace</h1>
            <p className="text-sm text-slate-600">
              Filter calls by agent, risk level, or status, and open any recording for review.
            </p>
          </div>

          {/* Multi-criteria Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                aria-label="Search calls or agents"
                value={search}
                onChange={(e) => {
                  setPage(1);
                  setSearch(e.target.value);
                }}
                placeholder="Search ID or agent..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <select
              aria-label="Filter by risk level"
              value={riskLevel}
              onChange={(e) => {
                setPage(1);
                setRiskLevel(e.target.value);
              }}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="ALL">All Risk Levels</option>
              <option value="HIGH">High Risk</option>
              <option value="MEDIUM">Medium Risk</option>
              <option value="LOW">Low Risk</option>
            </select>

            <select
              aria-label="Filter by status"
              value={status}
              onChange={(e) => {
                setPage(1);
                setStatus(e.target.value);
              }}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="ALL">All Statuses</option>
              <option value="QUEUED">Queued</option>
              <option value="PROCESSING">Processing</option>
              <option value="AUDITED">Audited</option>
              <option value="NEEDS_REVIEW">Needs Review</option>
              <option value="COMPLETED">Completed</option>
            </select>
          </div>

          {/* Calls List */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-sm text-slate-500">Loading calls...</div>
            ) : data.items.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No matching calls found.</div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.items.map((call) => (
                  <li key={call.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50">
                    <div>
                      <p className="text-sm font-bold text-slate-900">{call.external_id}</p>
                      <p className="text-xs text-slate-500">
                        {call.agent_name} · {call.status} · {new Date(call.created_at).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-bold text-slate-800">{call.score}%</span>
                      <span
                        className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                          call.risk_level === 'HIGH'
                            ? 'bg-red-100 text-red-800'
                            : call.risk_level === 'MEDIUM'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {call.risk_level}
                      </span>
                      {user?.role === 'ADMIN' && (
                        <button
                          type="button"
                          onClick={() => handleDelete(call.id)}
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded-lg hover:bg-red-50"
                          aria-label={`Delete ${call.external_id}`}
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                      <Link
                        href={`/workspace/${call.id}`}
                        className="text-xs font-semibold text-blue-700 hover:underline"
                      >
                        Open →
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {/* Server-side Pagination Controls */}
            <div className="px-5 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
              <span>
                Page {data.page} of {data.totalPages} ({data.total} total)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="px-3 py-1 border border-slate-300 rounded bg-white disabled:opacity-40 hover:bg-slate-100"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= data.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1 border border-slate-300 rounded bg-white disabled:opacity-40 hover:bg-slate-100"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </div>
      </Layout>
    </ProtectedRoute>
  );
}
