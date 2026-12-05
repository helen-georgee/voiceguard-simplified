import React, { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { Layout } from '@/components/Layout';
import { AudioPlayer } from '@/components/AudioPlayer';
import { TranscriptView } from '@/components/TranscriptView';
import { ChecklistView } from '@/components/ChecklistView';
import { ProtectedRoute, useAuth } from '@/lib/auth';
import { apiFetch, CallNote, CallRecord, CallRuleResult } from '@/lib/api';

interface WorkspacePayload {
  call: CallRecord;
  results: CallRuleResult[];
  notes: CallNote[];
  job: { status: string; error_message?: string } | null;
}

export default function WorkspaceDetailPage() {
  const router = useRouter();
  const { id } = router.query;
  const { user } = useAuth();

  const [data, setData] = useState<WorkspacePayload | null>(null);
  const [error, setError] = useState('');
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const loadWorkspace = useCallback(() => {
    if (!id || typeof id !== 'string') return;
    apiFetch<WorkspacePayload>(`/api/v1/calls/${id}`)
      .then(setData)
      .catch((err) => setError(err.message));
  }, [id]);

  useEffect(() => {
    if (user) loadWorkspace();
  }, [user, loadWorkspace]);

  // Poll briefly while background job is still queued or processing
  useEffect(() => {
    if (!data?.call) return;
    if (!['QUEUED', 'PROCESSING'].includes(data.call.status)) return;
    const timer = setInterval(loadWorkspace, 2000);
    return () => clearInterval(timer);
  }, [data?.call, loadWorkspace]);

  const canEdit = user?.role === 'ADMIN' || user?.role === 'AUDITOR';

  const handleOverride = async (ruleId: string, status: 'PASSED' | 'FAILED') => {
    if (!data) return;
    await apiFetch(`/api/v1/calls/${data.call.id}/override`, {
      method: 'POST',
      body: JSON.stringify({ ruleId, status, justification: 'Manual Override' }),
    });
    loadWorkspace();
  };

  const handleAddNote = async (timestampMs: number, text: string) => {
    if (!data) return;
    await apiFetch(`/api/v1/calls/${data.call.id}/notes`, {
      method: 'POST',
      body: JSON.stringify({ timestampMs, text }),
    });
    loadWorkspace();
  };

  const handleSubmit = async () => {
    if (!data) return;
    await apiFetch(`/api/v1/calls/${data.call.id}/submit`, { method: 'POST' });
    loadWorkspace();
  };

  return (
    <ProtectedRoute>
      <Layout>
        <Head>
          <title>{data?.call.external_id || 'Workspace'} — VoiceGuard</title>
        </Head>

        {error ? (
          <div className="p-8 text-red-700 text-sm">Failed to load call: {error}</div>
        ) : !data ? (
          <div className="p-8 text-slate-500 text-sm">Loading workspace...</div>
        ) : (
          <div className="h-full flex flex-col p-4 sm:p-6 gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Link
                  href="/workspace"
                  aria-label="Back to calls list"
                  className="p-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700"
                >
                  <ArrowLeft size={16} />
                </Link>
                <div>
                  <h1 className="text-lg font-bold text-slate-900">{data.call.external_id}</h1>
                  <p className="text-xs text-slate-500">
                    {data.call.agent_name} · {new Date(data.call.created_at).toLocaleString()}
                  </p>
                </div>
              </div>

              {['QUEUED', 'PROCESSING'].includes(data.call.status) && (
                <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 bg-blue-50 px-3 py-1.5 rounded-full">
                  <Loader2 size={14} className="animate-spin" />
                  Background Job: {data.call.status}
                </div>
              )}
            </div>

            <AudioPlayer
              audioUrl={data.call.audio_url}
              currentTime={currentTime}
              onTimeChange={setCurrentTime}
              isPlaying={isPlaying}
              onPlayToggle={setIsPlaying}
            />

            <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 gap-4 min-h-0">
              <div className="lg:col-span-2 min-h-[320px]">
                <TranscriptView
                  transcript={data.call.transcript}
                  notes={data.notes}
                  currentTime={currentTime}
                  canEdit={canEdit}
                  onSeek={(t) => {
                    setCurrentTime(t);
                    setIsPlaying(true);
                  }}
                  onAddNote={handleAddNote}
                />
              </div>
              <div className="min-h-[320px]">
                <ChecklistView
                  call={data.call}
                  results={data.results}
                  canEdit={canEdit}
                  onOverride={handleOverride}
                  onSubmit={handleSubmit}
                />
              </div>
            </div>
          </div>
        )}
      </Layout>
    </ProtectedRoute>
  );
}
