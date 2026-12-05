import fs from 'fs';
import path from 'path';

export const SAMPLE_TRANSCRIPT = {
  fullText:
    'Hello, VoiceGuard support. My name is Alex. This call is recorded for quality assurance. Could I please get your email address for the account? Yes it is demo@test.com. Perfect, your booking is confirmed. Thank you for calling, have a great day!',
  words: [
    { word: 'Hello,', startMs: 500, endMs: 900, speaker: 0 },
    { word: 'VoiceGuard', startMs: 950, endMs: 1400, speaker: 0 },
    { word: 'support.', startMs: 1450, endMs: 1900, speaker: 0 },
    { word: 'My', startMs: 2000, endMs: 2200, speaker: 0 },
    { word: 'name', startMs: 2250, endMs: 2500, speaker: 0 },
    { word: 'is', startMs: 2550, endMs: 2700, speaker: 0 },
    { word: 'Alex.', startMs: 2750, endMs: 3300, speaker: 0 },
    { word: 'This', startMs: 3500, endMs: 3750, speaker: 0 },
    { word: 'call', startMs: 3800, endMs: 4050, speaker: 0 },
    { word: 'is', startMs: 4100, endMs: 4250, speaker: 0 },
    { word: 'recorded.', startMs: 4300, endMs: 4900, speaker: 0 },
    { word: 'Could', startMs: 5100, endMs: 5400, speaker: 0 },
    { word: 'I', startMs: 5450, endMs: 5550, speaker: 0 },
    { word: 'get', startMs: 5600, endMs: 5800, speaker: 0 },
    { word: 'your', startMs: 5850, endMs: 6100, speaker: 0 },
    { word: 'email?', startMs: 6150, endMs: 6800, speaker: 0 },
    { word: 'Yes', startMs: 8000, endMs: 8400, speaker: 1 },
    { word: 'it', startMs: 8450, endMs: 8650, speaker: 1 },
    { word: 'is', startMs: 8700, endMs: 8900, speaker: 1 },
    { word: 'demo@test.com.', startMs: 8950, endMs: 10800, speaker: 1 },
    { word: 'Perfect,', startMs: 11800, endMs: 12300, speaker: 0 },
    { word: 'thank', startMs: 12500, endMs: 12900, speaker: 0 },
    { word: 'you.', startMs: 12950, endMs: 13400, speaker: 0 },
  ],
  sttProvider: 'MOCK',
  language: 'en',
};

/** Transcribe a local audio file via Deepgram (falls back to sample transcript if no key). */
export async function transcribeAudio(filePath) {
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
    const data = await res.json();
    const channel = data?.results?.channels?.[0];
    const alt = channel?.alternatives?.[0];
    if (!alt) throw new Error('Invalid Deepgram response');

    const words = (alt.words || []).map((w) => ({
      word: w.punctuated_word || w.word,
      startMs: Math.round(w.start * 1000),
      endMs: Math.round(w.end * 1000),
      speaker: w.speaker ?? 0,
    }));

    return {
      fullText: words.map((w) => w.word).join(' ') || alt.transcript || '',
      words,
      sttProvider: 'DEEPGRAM',
      language: channel?.detected_language || 'en',
    };
  } catch (err) {
    console.error('[STT] Deepgram failed, using fallback:', err.message);
    return SAMPLE_TRANSCRIPT;
  }
}

/** Audit transcript with OpenRouter LLM, falling back to phrase matching. */
export async function auditTranscript(fullText, rules) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (apiKey) {
    try {
      const results = await runAiAudit(apiKey, fullText, rules);
      if (results.length > 0) return results;
    } catch (err) {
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

async function runAiAudit(apiKey, fullText, rules) {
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
      const json = await res.json();
      const content = json.choices?.[0]?.message?.content || '';
      const match = content.match(/\[[\s\S]*\]/);
      if (!match) continue;

      const parsed = JSON.parse(match[0]);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((r) => ({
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

/** Single shared scoring helper for initial audit, overrides, and final submission. */
export function calculateScore(rows) {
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
