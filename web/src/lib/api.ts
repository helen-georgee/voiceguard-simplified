export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export interface TranscriptWord {
  word: string;
  startMs: number;
  endMs: number;
  speaker?: number;
}

export interface TranscriptPayload {
  fullText: string;
  words: TranscriptWord[];
  sttProvider: string;
  language?: string;
}

export interface ChecklistRule {
  id: string;
  name: string;
  description?: string;
  requiredPhrase: string;
  category: string;
  points: number;
  isCriticalFail: boolean;
}

export interface AiResult {
  ruleId: string;
  status: 'PASSED' | 'FAILED';
  reason?: string;
}

export interface CallNote {
  timestamp: number;
  text: string;
}

export interface CallRecord {
  id: string;
  externalId: string;
  agentId: string;
  audioUrl: string;
  status: string;
  score: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  isAutomaticFail: boolean;
  transcript?: TranscriptPayload;
  aiResults: AiResult[];
  overrides: Record<string, { status: 'PASSED' | 'FAILED'; justification: string }>;
  notes: CallNote[];
  createdAt: string;
}

export async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    headers: options?.body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    throw new Error(`Request failed (${res.status})`);
  }
  return res.json();
}

export function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
