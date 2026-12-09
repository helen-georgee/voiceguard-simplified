import { Pool } from 'pg';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(process.cwd(), '.env') });

export function createPool() {
  const connectionString =
    process.env.DATABASE_URL ||
    'postgresql://voiceguard_user:voiceguard_password@localhost:5434/voiceguard_db';

  const useSsl =
    process.env.DATABASE_SSL === 'true' ||
    connectionString.includes('sslmode=require') ||
    (process.env.NODE_ENV === 'production' && !connectionString.includes('localhost'));

  return new Pool({
    connectionString,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
  });
}

export const pool = createPool();
