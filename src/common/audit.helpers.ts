import fs from 'fs';
import path from 'path';
import { SAMPLE_TRANSCRIPT } from '../db/seed';

export { SAMPLE_TRANSCRIPT };

export async function transcribeAudio(filePath: string) {
  const apiKey = process.env.DEEPGRAM_API_KEY;
  if (!apiKey) {
    return SAMPLE_TRANSCRIPT;
  }

  try {
    const audioBuffer = fs.readFileSync(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const contentType = ext === '.wav' ? 'audio/wav' : ext === '.m4a' ? 'audio/mp4' : 'audio/mpeg';

    const res = await fetch(
      'https://api.deepgram.com/v1/listen?model=nova-2&smart_format=true&words=true&diarize=true',
      {
        method: 'POST',
        headers: {
          Authorization: `Token ${apiKey}`,
          'Content-Type': contentType,
        },
        body: audioBuffer,
      },
    );

    if (!res.ok) throw new Error(`Deepgram HTTP ${res.status}`);
    const data: any = await res.json();
    const channel = data?.results?.channels?.[0];
    const alt = channel?.alternatives?.[0];
    if (!alt) throw new Error('Invalid Deepgram response');

    const words = (alt.words || []).map((w: any) => ({
      word: w.punctuated_word || w.word,
      startMs: Math.round(w.start * 1000),
      endMs: Math.round(w.end * 1000),
      speaker: w.speaker ?? 0,
    }));

    return {
      fullText: words.map((w: any) => w.word).join(' ') || alt.transcript || '',
      words,
      sttProvider: 'DEEPGRAM',
      language: channel?.detected_language || 'en',
    };
  } catch (err: any) {
    console.error('[STT] Deepgram failed, using fallback:', err.message);
    return SAMPLE_TRANSCRIPT;
  }
}

export async function auditTranscript(fullText: string, rules: any[]) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (apiKey) {
    try {
      const results = await runAiAudit(apiKey, fullText, rules);
      if (results.length > 0) return results;
    } catch (err: any) {
      console.warn('[AI] OpenRouter failed, falling back to phrase matching:', err.message);
    }
  }

  const lower = (fullText || '').toLowerCase();
  return rules.map((rule) => {
    const required = rule.required_phrase ?? rule.requiredPhrase ?? '';
    const phrase = required.toLowerCase().trim();
    const passed = phrase ? lower.includes(phrase) : false;
    return {
      ruleId: rule.id,
      status: passed ? 'PASSED' : 'FAILED',
      reason: passed
        ? `Matched required phrase "${required}"`
        : `Missing required phrase "${required}"`,
    };
  });
}

async function runAiAudit(apiKey: string, fullText: string, rules: any[]) {
  const rulesText = rules
    .map((r) => `- ruleId: "${r.id}", name: "${r.name}", requirement: "${r.description || r.required_phrase}"`)
    .join('\n');

  const models = [
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    'qwen/qwen3-next-80b-a3b-instruct:free',
    'google/gemma-4-31b-it:free',
  ];

  for (const model of models) {
    try {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'system',
              content:
                'You are a call-center compliance auditor. Evaluate each rule semantically. Respond with ONLY a JSON array: [{"ruleId":"...","status":"PASSED"|"FAILED","reason":"..."}].',
            },
            { role: 'user', content: `TRANSCRIPT:\n"${fullText}"\n\nRULES:\n${rulesText}` },
          ],
        }),
      });

      if (!res.ok) continue;
      const json: any = await res.json();
      const content = json.choices?.[0]?.message?.content || '';
      const match = content.match(/\[[\s\S]*\]/);
      if (!match) continue;

      const parsed = JSON.parse(match[0]);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((r: any) => ({
          ruleId: r.ruleId,
          status: r.status === 'PASSED' ? 'PASSED' : 'FAILED',
          reason: r.reason || '',
        }));
      }
    } catch {
      continue;
    }
  }
  throw new Error('All AI models failed');
}

export function calculateScore(rows: any[]) {
  let earned = 0;
  let total = 0;
  let isAutomaticFail = false;

  for (const row of rows) {
    const pts = Number(row.points) || 0;
    total += pts;
    const finalStatus = row.override_status || row.ai_status || row.status || 'FAILED';
    const isCritical = Boolean(row.is_critical_fail ?? row.isCriticalFail);

    if (finalStatus === 'PASSED') {
      earned += pts;
    } else if (finalStatus === 'FAILED' && isCritical) {
      isAutomaticFail = true;
    }
  }

  const score = total > 0 ? Math.round((earned / total) * 1000) / 10 : 100;
  const riskLevel = score < 60 || isAutomaticFail ? 'HIGH' : score < 85 ? 'MEDIUM' : 'LOW';
  return { score, riskLevel, isAutomaticFail };
}
