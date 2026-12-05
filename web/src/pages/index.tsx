import React, { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { Layout } from '@/components/Layout';
import { UploadCard } from '@/components/UploadCard';
import { DashboardCharts } from '@/components/DashboardCharts';
import { LiveFeed } from '@/components/LiveFeed';
import { ProtectedRoute, useAuth } from '@/lib/auth';
import { AnalyticsData, apiFetch, CallRecord, PaginatedResult } from '@/lib/api';

export default function HomePage() {
  const { user } = useAuth();
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [recentCalls, setRecentCalls] = useState<CallRecord[]>([]);

  const loadDashboard = useCallback(() => {
    apiFetch<AnalyticsData>('/api/v1/calls/analytics').then(setAnalytics).catch(console.error);
    apiFetch<PaginatedResult<CallRecord>>('/api/v1/calls?page=1&limit=5')
      .then((res) => setRecentCalls(res.items))
      .catch(console.error);
  }, []);

  useEffect(() => {
    if (user) loadDashboard();
  }, [user, loadDashboard]);

  const canUpload = user?.role === 'ADMIN' || user?.role === 'AUDITOR';
  const summary = analytics?.summary;

  return (
    <ProtectedRoute>
      <Layout>
        <Head>
          <title>VoiceGuard — Overview</title>
        </Head>

        <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Compliance Dashboard</h1>
            <p className="text-sm text-slate-600">
              Real-time overview of audited calls, compliance scores, and risk alerts.
            </p>
          </div>

          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <p className="text-xs font-semibold text-slate-500 uppercase">Total Calls</p>
              <p className="text-2xl font-black text-slate-900 mt-1">{summary?.total_calls ?? 0}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <p className="text-xs font-semibold text-slate-500 uppercase">Average Score</p>
              <p className="text-2xl font-black text-blue-700 mt-1">{summary?.avg_score ?? 0}%</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <p className="text-xs font-semibold text-slate-500 uppercase">High Risk Calls</p>
              <p className="text-2xl font-black text-red-700 mt-1">{summary?.high_risk_count ?? 0}</p>
            </div>
          </div>

          {/* Interactive Charts */}
          <DashboardCharts data={analytics} />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <div className="space-y-6">
              {canUpload && <UploadCard onUploaded={loadDashboard} />}
              <LiveFeed onEvent={loadDashboard} />
            </div>

            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">Recent Calls</h2>
                <Link href="/workspace" className="text-xs font-semibold text-blue-700 hover:underline">
                  View all →
                </Link>
              </div>

              {recentCalls.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">No calls found.</div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {recentCalls.map((call) => (
                    <li key={call.id}>
                      <Link
                        href={`/workspace/${call.id}`}
                        className="px-5 py-3.5 flex items-center justify-between hover:bg-slate-50 transition-colors"
                      >
                        <div>
                          <p className="text-sm font-semibold text-slate-900">{call.external_id}</p>
                          <p className="text-xs text-slate-500">
                            {call.agent_name} · {call.status}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-sm font-bold text-slate-800">{call.score}%</span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              call.risk_level === 'HIGH'
                                ? 'bg-red-100 text-red-800'
                                : call.risk_level === 'MEDIUM'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {call.risk_level}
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
    </ProtectedRoute>
  );
}
