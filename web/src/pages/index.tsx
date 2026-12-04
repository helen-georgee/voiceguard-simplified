import React, { useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { Layout } from '@/components/Layout';
import { UploadCard } from '@/components/UploadCard';
import { apiFetch, CallRecord } from '@/lib/api';

export default function HomePage() {
  const [calls, setCalls] = useState<CallRecord[]>([]);

  const loadCalls = () => {
    apiFetch<CallRecord[]>('/api/calls').then(setCalls).catch(console.error);
  };

  useEffect(() => {
    loadCalls();
  }, []);

  const avgScore = calls.length
    ? Math.round(calls.reduce((sum, c) => sum + (c.score || 0), 0) / calls.length)
    : 0;
  const highRiskCount = calls.filter((c) => c.riskLevel === 'HIGH').length;

  return (
    <Layout>
      <Head>
        <title>VoiceGuard — Overview</title>
      </Head>

      <div className="max-w-5xl mx-auto p-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">VoiceGuard Overview</h1>
          <p className="text-sm text-slate-500">Upload call recordings, transcribe speech, and audit compliance rules.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <p className="text-xs font-semibold text-slate-400 uppercase">Total Calls</p>
            <p className="text-2xl font-black text-slate-900 mt-1">{calls.length}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <p className="text-xs font-semibold text-slate-400 uppercase">Average Score</p>
            <p className="text-2xl font-black text-blue-600 mt-1">{avgScore}%</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <p className="text-xs font-semibold text-slate-400 uppercase">High Risk Calls</p>
            <p className="text-2xl font-black text-red-600 mt-1">{highRiskCount}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <UploadCard onUploaded={loadCalls} />

          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Recent Calls</h2>
              <Link href="/workspace" className="text-xs font-semibold text-blue-600 hover:underline">
                View all →
              </Link>
            </div>

            {calls.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">
                No calls yet. Upload an audio file to run your first audit.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {calls.slice(0, 6).map((call) => (
                  <li key={call.id}>
                    <Link
                      href={`/workspace/${call.id}`}
                      className="px-5 py-3.5 flex items-center justify-between hover:bg-slate-50 transition-colors"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{call.externalId}</p>
                        <p className="text-xs text-slate-400">
                          {call.agentId} · {new Date(call.createdAt).toLocaleString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-bold text-slate-800">{call.score}%</span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            call.riskLevel === 'HIGH'
                              ? 'bg-red-100 text-red-700'
                              : call.riskLevel === 'MEDIUM'
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {call.riskLevel}
                        </span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}
