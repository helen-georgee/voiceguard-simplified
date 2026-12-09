import fs from 'fs';
import path from 'path';
import { pool } from './pool';

export async function runMigrations(dbPool: any = pool) {
  const sqlPath = path.join(process.cwd(), 'db', 'migrations', '001_init.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  await dbPool.query(sql);
}

if (require.main === module) {
  runMigrations()
    .then(() => {
      console.log('Migrations completed successfully.');
      return pool.end();
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
