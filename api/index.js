import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { readDb, writeDb, newId } from './db.js';
import { transcribeAudio, auditTranscript, calculateScore } from './services.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const UPLOADS_DIR = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const app = express();
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(UPLOADS_DIR));

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOADS_DIR,
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname) || '.mp3';
      cb(null, `call-${Date.now()}${ext}`);
    },
  }),
});

// --- Calls & Audit Workspace ---

app.get('/api/calls', (_req, res) => {
  const { calls } = readDb();
  const sorted = [...calls].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json(sorted);
});

app.post('/api/calls/upload', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Audio file is required' });
  }

  const db = readDb();
  const transcript = await transcribeAudio(req.file.path);
  const aiResults = await auditTranscript(transcript.fullText, db.rules);
  const { score, riskLevel, isAutomaticFail } = calculateScore(db.rules, aiResults);

  const call = {
    id: newId(),
    externalId: `CALL-${db.calls.length + 1}`,
    agentId: (req.body?.agentId || '').trim() || 'Agent',
    audioUrl: `uploads/${req.file.filename}`,
    status: riskLevel === 'HIGH' ? 'NEEDS_REVIEW' : 'AUDITED',
    score,
    riskLevel,
    isAutomaticFail,
    transcript,
    aiResults,
    overrides: {},
    notes: [],
    createdAt: new Date().toISOString(),
  };

  db.calls.push(call);
  writeDb(db);
  res.status(201).json(call);
});

app.get('/api/calls/:id', async (req, res) => {
  const db = readDb();
  const call = db.calls.find((c) => c.id === req.params.id);
  if (!call) return res.status(404).json({ error: 'Call not found' });

  // Return rules that existed at audit time, or all rules if not audited yet
  let rules = db.rules;
  if (call.aiResults?.length) {
    const ids = new Set(call.aiResults.map((r) => r.ruleId));
    const matched = db.rules.filter((r) => ids.has(r.id));
    if (matched.length > 0) rules = matched;
  }

  res.json({ call, rules });
});

app.post('/api/calls/:id/override', (req, res) => {
  const db = readDb();
  const call = db.calls.find((c) => c.id === req.params.id);
  if (!call) return res.status(404).json({ error: 'Call not found' });

  const { ruleId, status, justification = 'Manual Override' } = req.body;
  call.overrides = call.overrides || {};
  call.overrides[ruleId] = { status, justification };

  const auditedIds = new Set((call.aiResults || []).map((r) => r.ruleId));
  const rules = auditedIds.size ? db.rules.filter((r) => auditedIds.has(r.id)) : db.rules;
  Object.assign(call, calculateScore(rules, call.aiResults, call.overrides));

  writeDb(db);
  res.json(call);
});

app.post('/api/calls/:id/notes', (req, res) => {
  const db = readDb();
  const call = db.calls.find((c) => c.id === req.params.id);
  if (!call) return res.status(404).json({ error: 'Call not found' });

  const { timestamp, text } = req.body;
  call.notes = call.notes || [];
  call.notes.push({ timestamp: Number(timestamp) || 0, text: String(text || '').trim() });

  writeDb(db);
  res.json(call);
});

app.post('/api/calls/:id/submit', (req, res) => {
  const db = readDb();
  const call = db.calls.find((c) => c.id === req.params.id);
  if (!call) return res.status(404).json({ error: 'Call not found' });

  const auditedIds = new Set((call.aiResults || []).map((r) => r.ruleId));
  const rules = auditedIds.size ? db.rules.filter((r) => auditedIds.has(r.id)) : db.rules;
  Object.assign(call, calculateScore(rules, call.aiResults, call.overrides));
  call.status = 'COMPLETED';
  call.submittedAt = new Date().toISOString();

  writeDb(db);
  res.json(call);
});

app.delete('/api/calls/:id', (req, res) => {
  const db = readDb();
  const index = db.calls.findIndex((c) => c.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: 'Call not found' });

  const [removed] = db.calls.splice(index, 1);
  writeDb(db);

  if (removed?.audioUrl?.startsWith('uploads/')) {
    const filePath = path.join(__dirname, removed.audioUrl);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  }

  res.json({ success: true });
});

// --- Compliance Rules CRUD ---

app.get('/api/rules', (_req, res) => {
  const { rules } = readDb();
  res.json(rules);
});

app.post('/api/rules', (req, res) => {
  const db = readDb();
  const rule = {
    id: newId(),
    name: req.body.name || 'Unnamed Rule',
    description: req.body.description || '',
    requiredPhrase: req.body.requiredPhrase || '',
    category: req.body.category || 'General',
    points: Number(req.body.points) || 10,
    isCriticalFail: Boolean(req.body.isCriticalFail),
  };
  db.rules.push(rule);
  writeDb(db);
  res.status(201).json(rule);
});

app.put('/api/rules/:id', (req, res) => {
  const db = readDb();
  const rule = db.rules.find((r) => r.id === req.params.id);
  if (!rule) return res.status(404).json({ error: 'Rule not found' });

  Object.assign(rule, {
    name: req.body.name ?? rule.name,
    description: req.body.description ?? rule.description,
    requiredPhrase: req.body.requiredPhrase ?? rule.requiredPhrase,
    category: req.body.category ?? rule.category,
    points: req.body.points !== undefined ? Number(req.body.points) : rule.points,
    isCriticalFail: req.body.isCriticalFail ?? rule.isCriticalFail,
  });

  writeDb(db);
  res.json(rule);
});

app.delete('/api/rules/:id', (req, res) => {
  const db = readDb();
  db.rules = db.rules.filter((r) => r.id !== req.params.id);
  writeDb(db);
  res.json({ success: true });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`VoiceGuard API running on http://localhost:${PORT}`);
});
