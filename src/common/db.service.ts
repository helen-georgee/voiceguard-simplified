import { Injectable } from '@nestjs/common';
import { pool as defaultPool } from '../db/pool';
import { runSeed } from '../db/seed';

@Injectable()
export class DbService {
  private pool: any = defaultPool;
  private seedPromise: Promise<void> | null = null;
  public broadcastFn: (event: any) => void = () => {};

  setPool(customPool: any) {
    this.pool = customPool;
  }

  setBroadcaster(fn: (event: any) => void) {
    this.broadcastFn = fn;
  }

  broadcast(event: any) {
    this.broadcastFn(event);
  }

  async query(sql: string, params: any[] = []) {
    return this.pool.query(sql, params);
  }

  async ensureSeeded() {
    if (process.env.AUTO_MIGRATE === 'false') return;
    if (!this.seedPromise) {
      this.seedPromise = runSeed(this.pool).catch((err: any) => {
        this.seedPromise = null;
        throw err;
      });
    }
    return this.seedPromise;
  }
}
