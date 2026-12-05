import React, { useMemo, useState } from 'react';
import { Download, MessageSquare, Plus } from 'lucide-react';
import { CallNote, TranscriptPayload, formatTime } from '@/lib/api';

interface Turn {
  speaker: 'AGENT' | 'CUSTOMER';
  text: string;
  startMs: number;
  endMs: number;
}

interface TranscriptViewProps {
  transcript?: TranscriptPayload;
  notes: CallNote[];
  currentTime: number;
  canEdit: boolean;
  onSeek: (seconds: number) => void;
  onAddNote: (timestampMs: number, text: string) => Promise<void>;
}

export function TranscriptView({
  transcript,
  notes,
  currentTime,
  canEdit,
  onSeek,
  onAddNote,
}: TranscriptViewProps) {
  const [noteInput, setNoteInput] = useState('');
  const [addingAtMs, setAddingAtMs] = useState<number | null>(null);

  const turns = useMemo<Turn[]>(() => {
    if (!transcript?.words?.length) return [];
    const grouped: Turn[] = [];

    for (const w of transcript.words) {
      const speaker = (w.speaker ?? 0) === 0 ? 'AGENT' : 'CUSTOMER';
      const last = grouped[grouped.length - 1];
      if (!last || last.speaker !== speaker) {
        grouped.push({ speaker, text: w.word, startMs: w.startMs, endMs: w.endMs });
      } else {
        last.text += ` ${w.word}`;
        last.endMs = w.endMs;
      }
    }
    return grouped;
  }, [transcript]);

  const exportVtt = () => {
    if (!turns.length) return;
    const lines = ['WEBVTT\n'];
    for (const t of turns) {
      const start = new Date(t.startMs).toISOString().substring(11, 23);
      const end = new Date(t.endMs).toISOString().substring(11, 23);
      lines.push(`${start} --> ${end}\n<v ${t.speaker}>${t.text}\n`);
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/vtt' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'transcript.vtt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const submitNote = async () => {
    if (addingAtMs === null || !noteInput.trim()) return;
    await onAddNote(addingAtMs, noteInput.trim());
    setNoteInput('');
    setAddingAtMs(null);
  };

  if (!transcript) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-500">
        Transcript is processing or unavailable.
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm flex flex-col h-full overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MessageSquare size={16} className="text-blue-700" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">Call Transcript</h3>
            <p className="text-[11px] text-slate-500">
              {turns.length} turns · {transcript.sttProvider}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={exportVtt}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50"
        >
          <Download size={13} />
          Export .vtt
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {turns.map((turn, i) => {
          const active = currentTime * 1000 >= turn.startMs && currentTime * 1000 <= turn.endMs;
          const turnNotes = notes.filter((n) => n.timestamp_ms === turn.startMs);

          return (
            <div
              key={i}
              role="button"
              tabIndex={0}
              onClick={() => onSeek(turn.startMs / 1000)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSeek(turn.startMs / 1000);
                }
              }}
              className={`p-3 rounded-lg cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                active ? 'bg-blue-50 border border-blue-200' : 'hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`text-[10px] font-bold tracking-wider ${
                      turn.speaker === 'AGENT' ? 'text-blue-700' : 'text-orange-700'
                    }`}
                  >
                    {turn.speaker}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">
                    {formatTime(turn.startMs / 1000)}
                  </span>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setAddingAtMs(turn.startMs);
                    }}
                    className="text-[11px] text-slate-600 hover:text-blue-700 flex items-center gap-1"
                  >
                    <Plus size={12} /> Note
                  </button>
                )}
              </div>

              <p className="text-sm text-slate-800 leading-relaxed">{turn.text}</p>

              {turnNotes.map((note) => (
                <div
                  key={note.id}
                  className="mt-2 px-3 py-1.5 bg-amber-50 border border-amber-200 rounded text-xs text-amber-950"
                >
                  <span className="font-semibold">{note.author_name || 'Auditor'}:</span> {note.text}
                </div>
              ))}

              {addingAtMs === turn.startMs && (
                <div className="mt-2 flex gap-2" onClick={(e) => e.stopPropagation()}>
                  <input
                    autoFocus
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && submitNote()}
                    placeholder="Add audit note..."
                    className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                  />
                  <button
                    type="button"
                    onClick={submitNote}
                    className="px-3 py-1.5 text-xs font-medium bg-blue-700 text-white rounded-md"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddingAtMs(null)}
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
