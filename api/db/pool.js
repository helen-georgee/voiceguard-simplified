import pg from 'pg';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '..', '.env') });

const { Pool } = pg;

export function createPool() {
  const connectionString =
    process.env.DATABASE_URL ||
    'postgresql://voiceguard_user:voiceguard_password@localhost:5434/voiceguard_db';

  const useSsl =
    process.env.DATABASE_SSL === 'true' ||
    (process.env.NODE_ENV === 'production' && !connectionString.includes('localhost'));

  return new Pool({
    connectionString,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
  });
}

export const pool = createPool();
