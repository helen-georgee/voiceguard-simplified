import React, { useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { Trash2 } from 'lucide-react';
import { Layout } from '@/components/Layout';
import { apiFetch, CallRecord } from '@/lib/api';

export default function WorkspaceIndexPage() {
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<CallRecord[]>('/api/calls')
      .then(setCalls)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this call recording?')) return;
    await apiFetch(`/api/calls/${id}`, { method: 'DELETE' });
    setCalls((prev) => prev.filter((c) => c.id !== id));
  };

  return (
    <Layout>
      <Head>
        <title>Audit Workspace — VoiceGuard</title>
      </Head>

      <div className="max-w-5xl mx-auto p-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Audit Workspace</h1>
          <p className="text-sm text-slate-500">Select a call to play audio, review transcript, and verify compliance.</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-400">Loading calls...</div>
          ) : calls.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No calls found. <Link href="/" className="text-blue-600 hover:underline">Upload one</Link>.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {calls.map((call) => (
                <li key={call.id} className="px-5 py-4 flex items-center justify-between hover:bg-slate-50">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{call.externalId}</p>
                    <p className="text-xs text-slate-400">
                      {call.agentId} · {call.status} · {new Date(call.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="text-sm font-bold text-slate-700">{call.score}%</span>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                        call.riskLevel === 'HIGH'
                          ? 'bg-red-100 text-red-700'
                          : call.riskLevel === 'MEDIUM'
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {call.riskLevel}
                    </span>
                    <button
                      onClick={() => handleDelete(call.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50"
                      title="Delete call"
                    >
                      <Trash2 size={16} />
                    </button>
                    <Link
                      href={`/workspace/${call.id}`}
                      className="text-xs font-semibold text-blue-600 hover:underline"
                    >
                      Open →
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Layout>
  );
}
