import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, SkipBack, SkipForward, Volume2 } from 'lucide-react';
import { API_URL, formatTime } from '@/lib/api';

interface AudioPlayerProps {
  audioUrl?: string;
  currentTime: number;
  onTimeChange: (t: number) => void;
  isPlaying: boolean;
  onPlayToggle: (playing: boolean) => void;
}

export function AudioPlayer({
  audioUrl,
  currentTime,
  onTimeChange,
  isPlaying,
  onPlayToggle,
}: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.8);

  const src = audioUrl
    ? audioUrl.startsWith('http')
      ? audioUrl
      : `${API_URL}/${audioUrl}`
    : '';

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) el.play().catch(() => onPlayToggle(false));
    else el.pause();
  }, [isPlaying, onPlayToggle]);

  useEffect(() => {
    const el = audioRef.current;
    if (el && Math.abs(el.currentTime - currentTime) > 0.5) {
      el.currentTime = currentTime;
    }
  }, [currentTime]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);

  const seekTo = (t: number) => {
    const clamped = Math.max(0, Math.min(duration || 0, t));
    onTimeChange(clamped);
    if (audioRef.current) audioRef.current.currentTime = clamped;
  };

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex items-center gap-4">
      {src && (
        <audio
          ref={audioRef}
          src={src}
          onTimeUpdate={() => audioRef.current && onTimeChange(audioRef.current.currentTime)}
          onLoadedMetadata={() => audioRef.current && setDuration(audioRef.current.duration || 0)}
          onEnded={() => onPlayToggle(false)}
        />
      )}

      <div className="flex items-center gap-1">
        <button
          onClick={() => seekTo(currentTime - 5)}
          className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          title="Back 5s"
        >
          <SkipBack size={18} />
        </button>
        <button
          onClick={() => onPlayToggle(!isPlaying)}
          className="w-10 h-10 rounded-full bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center"
        >
          {isPlaying ? <Pause size={18} /> : <Play size={18} className="ml-0.5" />}
        </button>
        <button
          onClick={() => seekTo(currentTime + 5)}
          className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          title="Forward 5s"
        >
          <SkipForward size={18} />
        </button>
      </div>

      <div className="text-xs font-mono text-slate-500 min-w-[80px]">
        <span className="font-bold text-slate-900">{formatTime(currentTime)}</span> / {formatTime(duration)}
      </div>

      <div
        className="flex-1 h-2 bg-slate-200 rounded-full cursor-pointer relative overflow-hidden"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = (e.clientX - rect.left) / rect.width;
          seekTo(ratio * duration);
        }}
      >
        <div className="h-full bg-blue-600 rounded-full" style={{ width: `${progress}%` }} />
      </div>

      <div className="flex items-center gap-2 text-slate-500">
        <Volume2 size={16} />
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          onChange={(e) => setVolume(Number(e.target.value))}
          className="w-20 accent-blue-600"
        />
      </div>
    </div>
  );
}
