import React, { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { ArrowLeft } from 'lucide-react';
import { Layout } from '@/components/Layout';
import { AudioPlayer } from '@/components/AudioPlayer';
import { TranscriptView } from '@/components/TranscriptView';
import { ChecklistView } from '@/components/ChecklistView';
import { apiFetch, CallRecord, ChecklistRule } from '@/lib/api';

export default function WorkspaceDetailPage() {
  const router = useRouter();
  const { id } = router.query;

  const [call, setCall] = useState<CallRecord | null>(null);
  const [rules, setRules] = useState<ChecklistRule[]>([]);
  const [error, setError] = useState('');
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const loadWorkspace = useCallback(() => {
    if (!id || typeof id !== 'string') return;
    apiFetch<{ call: CallRecord; rules: ChecklistRule[] }>(`/api/calls/${id}`)
      .then((data) => {
        setCall(data.call);
        setRules(data.rules);
      })
      .catch((err) => setError(err.message));
  }, [id]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const handleOverride = async (ruleId: string, status: 'PASSED' | 'FAILED') => {
    if (!call) return;
    const updated = await apiFetch<CallRecord>(`/api/calls/${call.id}/override`, {
      method: 'POST',
      body: JSON.stringify({ ruleId, status, justification: 'Manual Override' }),
    });
    setCall(updated);
  };

  const handleAddNote = async (timestamp: number, text: string) => {
    if (!call) return;
    const updated = await apiFetch<CallRecord>(`/api/calls/${call.id}/notes`, {
      method: 'POST',
      body: JSON.stringify({ timestamp, text }),
    });
    setCall(updated);
  };

  const handleSubmit = async () => {
    if (!call) return;
    const updated = await apiFetch<CallRecord>(`/api/calls/${call.id}/submit`, {
      method: 'POST',
    });
    setCall(updated);
  };

  if (error) {
    return (
      <Layout>
        <div className="p-8 text-red-600 text-sm">Failed to load call: {error}</div>
      </Layout>
    );
  }

  if (!call) {
    return (
      <Layout>
        <div className="p-8 text-slate-400 text-sm">Loading workspace...</div>
      </Layout>
    );
  }

  return (
    <Layout>
      <Head>
        <title>{call.externalId} — Audit Workspace</title>
      </Head>

      <div className="h-full flex flex-col p-6 gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href="/workspace"
              className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600"
            >
              <ArrowLeft size={16} />
            </Link>
            <div>
              <h1 className="text-lg font-bold text-slate-900">{call.externalId}</h1>
              <p className="text-xs text-slate-500">
                {call.agentId} · {new Date(call.createdAt).toLocaleString()}
              </p>
            </div>
          </div>
          <Link
            href="/compliance"
            className="px-3 py-1.5 text-xs font-semibold border border-slate-200 bg-white rounded-lg hover:bg-slate-50"
          >
            Manage Rules
          </Link>
        </div>

        <AudioPlayer
          audioUrl={call.audioUrl}
          currentTime={currentTime}
          onTimeChange={setCurrentTime}
          isPlaying={isPlaying}
          onPlayToggle={setIsPlaying}
        />

        <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 gap-4 min-h-0">
          <div className="lg:col-span-2 min-h-0">
            <TranscriptView
              transcript={call.transcript}
              notes={call.notes || []}
              currentTime={currentTime}
              onSeek={(t) => {
                setCurrentTime(t);
                setIsPlaying(true);
              }}
              onAddNote={handleAddNote}
            />
          </div>
          <div className="min-h-0">
            <ChecklistView
              call={call}
              rules={rules}
              onOverride={handleOverride}
              onSubmit={handleSubmit}
            />
          </div>
        </div>
      </div>
    </Layout>
  );
}
