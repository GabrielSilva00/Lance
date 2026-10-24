import type pg from 'pg';

export interface Job {
  name: string;
  payload: Record<string, unknown>;
}

export type JobHandler = (job: Job) => Promise<void>;

export interface JobQueue {
  enqueue(job: Job): Promise<void>;
  start(handler: JobHandler): void;
  stop(): Promise<void>;
  /** Espera a fila esvaziar (testes). */
  drain(): Promise<void>;
}

/** Fila em processo: suficiente para dev e para um único servidor. */
export class MemoryQueue implements JobQueue {
  private pending: Job[] = [];
  private running = 0;
  private handler: JobHandler | null = null;
  private idle: Array<() => void> = [];

  constructor(
    private concurrency = 2,
    private onError: (job: Job, err: unknown) => void = () => {},
  ) {}

  async enqueue(job: Job) {
    this.pending.push(job);
    this.pump();
  }

  start(handler: JobHandler) {
    this.handler = handler;
    this.pump();
  }

  async stop() {
    this.handler = null;
  }

  drain(): Promise<void> {
    if (this.running === 0 && this.pending.length === 0) return Promise.resolve();
    return new Promise((r) => this.idle.push(r));
  }

  private pump() {
    while (this.handler && this.running < this.concurrency && this.pending.length > 0) {
      const job = this.pending.shift()!;
      const handler = this.handler;
      this.running++;
      handler(job)
        .catch((e) => this.onError(job, e))
        .finally(() => {
          this.running--;
          this.pump();
          if (this.running === 0 && this.pending.length === 0) this.idle.splice(0).forEach((r) => r());
        });
    }
  }
}

/**
 * Fila durável no Postgres com SKIP LOCKED: vários workers podem rodar em
 * paralelo sem Redis. Trocar por SQS/BullMQ quando o volume pedir.
 */
export class PostgresQueue implements JobQueue {
  private timer: NodeJS.Timeout | null = null;
  private active = 0;
  private handler: JobHandler | null = null;

  constructor(
    private pool: pg.Pool,
    private opts: { concurrency?: number; pollMs?: number; maxAttempts?: number } = {},
  ) {}

  async enqueue(job: Job) {
    const now = Date.now();
    await this.pool.query('INSERT INTO jobs (name, payload, run_after, created_at) VALUES ($1, $2, $3, $3)', [
      job.name,
      JSON.stringify(job.payload),
      now,
    ]);
    if (this.handler) setImmediate(() => void this.tick());
  }

  start(handler: JobHandler) {
    this.handler = handler;
    this.timer = setInterval(() => void this.tick(), this.opts.pollMs ?? 250);
  }

  async stop() {
    this.handler = null;
    if (this.timer) clearInterval(this.timer);
  }

  async drain() {
    for (;;) {
      const r = await this.pool.query("SELECT count(*)::int AS n FROM jobs WHERE status IN ('queued','running')");
      if (r.rows[0].n === 0 && this.active === 0) return;
      await new Promise((res) => setTimeout(res, 100));
    }
  }

  private async tick() {
    const concurrency = this.opts.concurrency ?? 2;
    while (this.handler && this.active < concurrency) {
      const r = await this.pool.query(
        `UPDATE jobs SET status = 'running', attempts = attempts + 1
         WHERE id = (SELECT id FROM jobs WHERE status = 'queued' AND run_after <= $1
                     ORDER BY run_after FOR UPDATE SKIP LOCKED LIMIT 1)
         RETURNING id, name, payload, attempts`,
        [Date.now()],
      );
      const row = r.rows[0];
      if (!row) return;
      this.active++;
      const handler = this.handler;
      void handler({ name: row.name, payload: row.payload })
        .then(() => this.pool.query("UPDATE jobs SET status = 'done' WHERE id = $1", [row.id]))
        .catch((e: unknown) => {
          const retry = row.attempts < (this.opts.maxAttempts ?? 3);
          return this.pool.query('UPDATE jobs SET status = $2, last_error = $3, run_after = $4 WHERE id = $1', [
            row.id,
            retry ? 'queued' : 'failed',
            String(e),
            Date.now() + 1000 * row.attempts,
          ]);
        })
        .finally(() => this.active--);
    }
  }
}
