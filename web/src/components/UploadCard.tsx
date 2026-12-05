import React, { useState } from 'react';
import { useRouter } from 'next/router';
import { Upload, FileAudio, Loader2 } from 'lucide-react';
import { apiFetch, CallRecord } from '@/lib/api';

export function UploadCard({ onUploaded }: { onUploaded?: (call: CallRecord) => void }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [agentName, setAgentName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleUpload = async () => {
    if (!file) {
      setError('Please choose an MP3, WAV, or M4A file first.');
      return;
    }
    setLoading(true);
    setError('');

    const formData = new FormData();
    formData.append('file', file);
    formData.append('agentName', agentName.trim() || 'Agent');

    try {
      const call = await apiFetch<CallRecord>('/api/v1/calls/upload', {
        method: 'POST',
        body: formData,
      });
      setFile(null);
      setAgentName('');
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
        <div className="p-2 bg-blue-50 text-blue-700 rounded-lg">
          <Upload size={18} aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-sm font-bold text-slate-900">Upload Call Recording</h2>
          <p className="text-xs text-slate-600">Queued for background Deepgram STT & AI compliance audit</p>
        </div>
      </div>

      <label className="border-2 border-dashed border-slate-300 rounded-xl p-6 flex flex-col items-center justify-center bg-slate-50 hover:bg-slate-100/70 transition-colors cursor-pointer">
        <input
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => {
            setFile(e.target.files?.[0] || null);
            setError('');
          }}
        />
        {file ? (
          <div className="flex items-center gap-3 bg-white px-4 py-2.5 rounded-lg border border-slate-200">
            <FileAudio className="text-blue-700" size={20} />
            <div>
              <p className="text-xs font-semibold text-slate-800">{file.name}</p>
              <p className="text-[11px] text-slate-500">{(file.size / (1024 * 1024)).toFixed(2)} MB</p>
            </div>
          </div>
        ) : (
          <>
            <Upload size={22} className="text-slate-500 mb-2" />
            <p className="text-xs font-semibold text-slate-700">Click to select an audio recording</p>
            <p className="text-[11px] text-slate-500 mt-0.5">MP3, WAV, M4A (max 25 MB)</p>
          </>
        )}
      </label>

      <div>
        <label htmlFor="agent-name" className="block text-xs font-semibold text-slate-700 mb-1">
          Agent Name
        </label>
        <input
          id="agent-name"
          type="text"
          value={agentName}
          onChange={(e) => setAgentName(e.target.value)}
          placeholder="e.g. Alex Morgan"
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
        />
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-red-700">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={handleUpload}
        disabled={!file || loading}
        className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-2 focus:outline-none focus:ring-2 focus:ring-blue-600"
      >
        {loading ? (
          <>
            <Loader2 size={16} className="animate-spin" />
            Queuing Audit Job...
          </>
        ) : (
          'Upload & Queue Audit'
        )}
      </button>
    </div>
  );
}
