export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export function getWsUrl(): string {
  if (process.env.NEXT_PUBLIC_WS_URL) return process.env.NEXT_PUBLIC_WS_URL;
  return API_URL.replace(/^http/, 'ws') + '/ws';
}

export type Role = 'ADMIN' | 'AUDITOR' | 'VIEWER';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  created_at?: string;
}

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
  required_phrase: string;
  category: string;
  points: number;
  is_critical_fail: boolean;
}

export interface CallRuleResult {
  rule_id: string;
  name: string;
  description?: string;
  required_phrase: string;
  category: string;
  points: number;
  is_critical_fail: boolean;
  ai_status: 'PASSED' | 'FAILED';
  ai_reason?: string;
  override_status?: 'PASSED' | 'FAILED' | null;
  override_justification?: string | null;
}

export interface CallNote {
  id: string;
  timestamp_ms: number;
  text: string;
  author_name?: string;
  created_at?: string;
}

export interface CallRecord {
  id: string;
  external_id: string;
  agent_name: string;
  audio_url: string;
  status: string;
  score: number;
  risk_level: 'LOW' | 'MEDIUM' | 'HIGH';
  is_automatic_fail: boolean;
  transcript?: TranscriptPayload;
  created_at: string;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AnalyticsData {
  summary: {
    total_calls: number;
    avg_score: number;
    high_risk_count: number;
    medium_risk_count: number;
    low_risk_count: number;
    completed_count: number;
  };
  trend: Array<{ external_id: string; agent_name: string; score: number; risk_level: string }>;
  ruleStats: Array<{ name: string; category: string; passed: number; failed: number }>;
}

export interface WsEvent {
  type: 'CALL_AUDITED' | 'HIGH_RISK_ALERT' | 'CALL_UPDATED';
  callId: string;
  externalId: string;
  agentName: string;
  score: number;
  riskLevel: string;
  status: string;
  timestamp: string;
}

export const TOKEN_KEYS = {
  access: 'vg_access_token',
  refresh: 'vg_refresh_token',
  user: 'vg_user',
};

let refreshingPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  if (refreshingPromise) return refreshingPromise;

  const refreshToken = localStorage.getItem(TOKEN_KEYS.refresh);
  if (!refreshToken) return null;

  refreshingPromise = fetch(`${API_URL}/api/v1/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  })
    .then(async (res) => {
      if (!res.ok) return null;
      const data = await res.json();
      localStorage.setItem(TOKEN_KEYS.access, data.accessToken);
      localStorage.setItem(TOKEN_KEYS.refresh, data.refreshToken);
      localStorage.setItem(TOKEN_KEYS.user, JSON.stringify(data.user));
      return data.accessToken as string;
    })
    .catch(() => null)
    .finally(() => {
      refreshingPromise = null;
    });

  return refreshingPromise;
}

export async function apiFetch<T>(path: string, options: RequestInit = {}, retry = true): Promise<T> {
  const token = typeof window !== 'undefined' ? localStorage.getItem(TOKEN_KEYS.access) : null;
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch(`${API_URL}${path}`, { ...options, headers });

  if (res.status === 401 && retry && !path.includes('/auth/')) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      return apiFetch<T>(path, options, false);
    }
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error?.message || `Request failed (${res.status})`);
  }

  return res.json();
}

export function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function validateEmail(email: string): string | null {
  if (!email.trim()) return 'Email is required';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Enter a valid email address';
  return null;
}

export function validatePassword(password: string): string | null {
  if (!password) return 'Password is required';
  if (password.length < 6) return 'Password must be at least 6 characters';
  return null;
}
