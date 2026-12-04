import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, 'data', 'db.json');

const DEFAULT_RULES = [
  {
    id: 'rule-greeting',
    name: 'Greeting Check',
    description: 'Did the agent introduce themselves?',
    requiredPhrase: 'name is',
    category: 'Greeting',
    points: 10,
    isCriticalFail: false,
  },
  {
    id: 'rule-contact',
    name: 'Contact Verification',
    description: 'Did the agent obtain a valid way to reach the customer (email, phone, etc)?',
    requiredPhrase: 'email',
    category: 'Process',
    points: 15,
    isCriticalFail: true,
  },
  {
    id: 'rule-closing',
    name: 'Closing Check',
    description: 'Did the agent thank the customer?',
    requiredPhrase: 'thank',
    category: 'Closing',
    points: 5,
    isCriticalFail: false,
  },
];

function ensureDb() {
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  if (!fs.existsSync(DB_PATH)) {
    const initial = { rules: DEFAULT_RULES, calls: [] };
    fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2));
  }
}

export function readDb() {
  ensureDb();
  const data = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
  if (!data.rules || data.rules.length === 0) {
    data.rules = DEFAULT_RULES;
    writeDb(data);
  }
  data.calls = data.calls || [];
  return data;
}

export function writeDb(data) {
  ensureDb();
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

export function newId() {
  return crypto.randomUUID();
}
