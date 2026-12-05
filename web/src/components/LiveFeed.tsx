import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Radio } from 'lucide-react';
import { getWsUrl, WsEvent } from '@/lib/api';

export function LiveFeed({ onEvent }: { onEvent?: (event: WsEvent) => void }) {
  const [events, setEvents] = useState<WsEvent[]>([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const ws = new WebSocket(getWsUrl());

    ws.onopen = () => setConnected(true);
    ws.onclose = () => setConnected(false);
    ws.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(msg.data) as WsEvent;
        setEvents((prev) => [parsed, ...prev].slice(0, 8));
        onEvent?.(parsed);
      } catch {
        // ignore invalid frames
      }
    };

    return () => ws.close();
  }, [onEvent]);

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Radio size={16} className={connected ? 'text-emerald-600' : 'text-slate-400'} />
          <h2 className="text-sm font-bold text-slate-900">Real-Time Audit Feed</h2>
        </div>
        <span
          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
            connected ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
          }`}
        >
          {connected ? 'Live' : 'Offline'}
        </span>
      </div>

      {events.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-500">
          Listening for background call audits and high-risk alerts...
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {events.map((ev, i) => (
            <li key={`${ev.callId}-${i}`}>
              <Link
                href={`/workspace/${ev.callId}`}
                className="px-5 py-3 flex items-center justify-between hover:bg-slate-50 transition-colors"
              >
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    {ev.externalId} · {ev.agentName}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {ev.type === 'HIGH_RISK_ALERT' ? 'High-risk violation detected' : 'Audit completed'}
                  </p>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    ev.riskLevel === 'HIGH'
                      ? 'bg-red-100 text-red-700'
                      : ev.riskLevel === 'MEDIUM'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {ev.score}% · {ev.riskLevel}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
