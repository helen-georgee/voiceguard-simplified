import fs from 'fs';
import path from 'path';

const FALLBACK_TRANSCRIPT = {
  fullText:
    'Hello, VoiceGuard support. My name is Alex. Could I please get your email address for the account? Yes it is demo@test.com. Perfect, your booking is confirmed. Thank you for calling, have a great day!',
  words: [
    { word: 'Hello,', startMs: 500, endMs: 1000, speaker: 0 },
    { word: 'VoiceGuard', startMs: 1100, endMs: 1500, speaker: 0 },
    { word: 'support.', startMs: 1600, endMs: 2000, speaker: 0 },
    { word: 'My', startMs: 2100, endMs: 2300, speaker: 0 },
    { word: 'name', startMs: 2400, endMs: 2600, speaker: 0 },
    { word: 'is', startMs: 2700, endMs: 2800, speaker: 0 },
    { word: 'Alex.', startMs: 2900, endMs: 3500, speaker: 0 },
    { word: 'Could', startMs: 4000, endMs: 4300, speaker: 0 },
    { word: 'I', startMs: 4400, endMs: 4500, speaker: 0 },
    { word: 'get', startMs: 4600, endMs: 4800, speaker: 0 },
    { word: 'your', startMs: 4900, endMs: 5100, speaker: 0 },
    { word: 'email?', startMs: 5200, endMs: 6500, speaker: 0 },
    { word: 'Yes', startMs: 8000, endMs: 8500, speaker: 1 },
    { word: 'it', startMs: 8600, endMs: 8800, speaker: 1 },
    { word: 'is', startMs: 8900, endMs: 9000, speaker: 1 },
    { word: 'demo@test.com.', startMs: 9100, endMs: 11000, speaker: 1 },
    { word: 'Perfect,', startMs: 12000, endMs: 12500, speaker: 0 },
    { word: 'thank', startMs: 13000, endMs: 13500, speaker: 0 },
    { word: 'you.', startMs: 13600, endMs: 14000, speaker: 0 },
  ],
  sttProvider: 'MOCK',
  language: 'en',
};

/** Transcribe a local audio file via Deepgram (falls back to sample transcript if no key). */
export async function transcribeAudio(filePath) {
  const apiKey = process.env.DEEPGRAM_API_KEY;
  if (!apiKey) {
    console.warn('[STT] DEEPGRAM_API_KEY missing — using sample transcript');
    return FALLBACK_TRANSCRIPT;
  }

  try {
    const audioBuffer = fs.readFileSync(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const contentType = ext === '.wav' ? 'audio/wav' : ext === '.m4a' ? 'audio/mp4' : 'audio/mpeg';

    const url =
      'https://api.deepgram.com/v1/listen?model=nova-2&smart_format=true&words=true&diarize=true';

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Token ${apiKey}`,
        'Content-Type': contentType,
      },
      body: audioBuffer,
    });

    if (!res.ok) {
      throw new Error(`Deepgram HTTP ${res.status}: ${await res.text()}`);
    }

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
    return FALLBACK_TRANSCRIPT;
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
    const phrase = (rule.requiredPhrase || '').toLowerCase().trim();
    const passed = phrase ? lower.includes(phrase) : false;
    return {
      ruleId: rule.id,
      status: passed ? 'PASSED' : 'FAILED',
      reason: passed
        ? `Matched required phrase "${rule.requiredPhrase}"`
        : `Missing required phrase "${rule.requiredPhrase}"`,
    };
  });
}

async function runAiAudit(apiKey, fullText, rules) {
  const rulesText = rules
    .map((r) => `- ruleId: "${r.id}", name: "${r.name}", requirement: "${r.description || r.requiredPhrase}"`)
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
                'You are a call-center compliance auditor. Evaluate each rule semantically (e.g. phone or email satisfies contact verification). Respond with ONLY a JSON array: [{"ruleId":"...","status":"PASSED"|"FAILED","reason":"..."}].',
            },
            {
              role: 'user',
              content: `TRANSCRIPT:\n"${fullText}"\n\nRULES:\n${rulesText}`,
            },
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
export function calculateScore(rules, aiResults = [], overrides = {}) {
  let earned = 0;
  let total = 0;
  let isAutomaticFail = false;

  for (const rule of rules) {
    const pts = Number(rule.points) || 0;
    total += pts;

    const override = overrides[rule.id];
    const auto = aiResults.find((r) => r.ruleId === rule.id);
    const status = override?.status || auto?.status || 'FAILED';

    if (status === 'PASSED') {
      earned += pts;
    } else if (status === 'FAILED' && rule.isCriticalFail) {
      isAutomaticFail = true;
    }
  }

  const score = total > 0 ? Math.round((earned / total) * 1000) / 10 : 100;
  const riskLevel = score < 60 || isAutomaticFail ? 'HIGH' : score < 85 ? 'MEDIUM' : 'LOW';
  return { score, riskLevel, isAutomaticFail };
}
