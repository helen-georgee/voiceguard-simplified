import React, { useState } from 'react';
import { useRouter } from 'next/router';
import { Upload, FileAudio, Loader2 } from 'lucide-react';
import { apiFetch, CallRecord } from '@/lib/api';

export function UploadCard({ onUploaded }: { onUploaded?: (call: CallRecord) => void }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [agentId, setAgentId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleUpload = async () => {
    if (!file) return;
    setLoading(true);
    setError('');

    const formData = new FormData();
    formData.append('file', file);
    if (agentId.trim()) formData.append('agentId', agentId.trim());

    try {
      const call = await apiFetch<CallRecord>('/api/calls/upload', {
        method: 'POST',
        body: formData,
      });
      setFile(null);
      setAgentId('');
      onUploaded?.(call);
      router.push(`/workspace/${call.id}`);
    } catch (err: any) {
      setError(err.message || 'Upload failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
      <div className="flex items-center gap-3">
        <div className="p-2 bg-blue-50 text-blue-600 rounded-lg">
          <Upload size={18} />
        </div>
        <div>
          <h2 className="text-sm font-bold text-slate-900">Upload Call Recording</h2>
          <p className="text-xs text-slate-500">Transcribe and audit MP3, WAV, or M4A audio files</p>
        </div>
      </div>

      <label className="border-2 border-dashed border-slate-200 rounded-xl p-6 flex flex-col items-center justify-center bg-slate-50 hover:bg-slate-100/70 transition-colors cursor-pointer">
        <input
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => setFile(e.target.files?.[0] || null)}
        />
        {file ? (
          <div className="flex items-center gap-3 bg-white px-4 py-2.5 rounded-lg border border-slate-200">
            <FileAudio className="text-blue-600" size={20} />
            <div>
              <p className="text-xs font-semibold text-slate-800">{file.name}</p>
              <p className="text-[11px] text-slate-400">{(file.size / (1024 * 1024)).toFixed(2)} MB</p>
            </div>
          </div>
        ) : (
          <>
            <Upload size={22} className="text-slate-400 mb-2" />
            <p className="text-xs font-semibold text-slate-600">Click to select an audio recording</p>
            <p className="text-[11px] text-slate-400 mt-0.5">MP3, WAV, M4A</p>
          </>
        )}
      </label>

      <input
        type="text"
        value={agentId}
        onChange={(e) => setAgentId(e.target.value)}
        placeholder="Agent name (optional, e.g. Alex)"
        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100"
      />

      {error && <p className="text-xs font-medium text-red-600">{error}</p>}

      <button
        onClick={handleUpload}
        disabled={!file || loading}
        className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors"
      >
        {loading ? (
          <>
            <Loader2 size={16} className="animate-spin" />
            Transcribing & Auditing...
          </>
        ) : (
          'Upload & Audit Call'
        )}
      </button>
    </div>
  );
}
