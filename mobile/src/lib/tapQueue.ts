/**
 * Fila durável de toques. O toque nunca se perde: é salvo antes de qualquer
 * rede e reenviado com o mesmo clientTapId (o servidor é idempotente).
 */

export interface PendingTap {
  clientTapId: string;
  gameId: string;
  tapAtDeviceMs: number;
  clockOffsetMs: number;
  seconds: number;
  source: 'live' | 'device';
  tag?: string;
  /** Arquivo do corte exportado do buffer local (source = device). */
  localUri?: string;
  attempts: number;
  nextAttemptAt: number;
}

export interface TapPersistence {
  load(): Promise<PendingTap[]>;
  save(taps: PendingTap[]): Promise<void>;
}

/** Resultado do envio: 'done' remove; 'retry' tenta de novo; 'drop' desiste (erro 4xx). */
export type SendResult = 'done' | 'retry' | 'drop';

export function backoffMs(attempts: number): number {
  return Math.min(30_000, 1000 * 2 ** Math.max(0, attempts - 1));
}

export class TapQueue {
  private taps: PendingTap[] = [];
  private loaded = false;
  private flushing: Promise<void> | null = null;

  constructor(
    private persistence: TapPersistence,
    private now: () => number = Date.now,
  ) {}

  async pending(): Promise<PendingTap[]> {
    await this.ensureLoaded();
    return [...this.taps];
  }

  async enqueue(tap: Omit<PendingTap, 'attempts' | 'nextAttemptAt'>): Promise<void> {
    await this.ensureLoaded();
    if (this.taps.some((t) => t.clientTapId === tap.clientTapId)) return;
    this.taps.push({ ...tap, attempts: 0, nextAttemptAt: this.now() });
    await this.persistence.save(this.taps);
  }

  /** Envia o que estiver vencido. Chamadas simultâneas compartilham a mesma execução. */
  flush(send: (tap: PendingTap) => Promise<SendResult>): Promise<void> {
    this.flushing ??= this.doFlush(send).finally(() => (this.flushing = null));
    return this.flushing;
  }

  private async doFlush(send: (tap: PendingTap) => Promise<SendResult>) {
    await this.ensureLoaded();
    for (const tap of [...this.taps]) {
      if (tap.nextAttemptAt > this.now()) continue;
      let result: SendResult;
      try {
        result = await send(tap);
      } catch {
        result = 'retry';
      }
      if (result === 'retry') {
        tap.attempts++;
        tap.nextAttemptAt = this.now() + backoffMs(tap.attempts);
      } else {
        this.taps = this.taps.filter((t) => t.clientTapId !== tap.clientTapId);
      }
      await this.persistence.save(this.taps);
    }
  }

  private async ensureLoaded() {
    if (this.loaded) return;
    this.taps = await this.persistence.load();
    this.loaded = true;
  }
}
