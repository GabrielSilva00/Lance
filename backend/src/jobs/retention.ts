import type { ObjectStorage } from '../media/storage.js';
import type { Store } from '../store/types.js';
import { clipKeys } from './clipWorker.js';

/** Apaga os cortes do plano grátis que passaram dos 7 dias (arquivos e registro). */
export async function purgeExpiredClips(store: Store, storage: ObjectStorage, now = Date.now()): Promise<number> {
  let total = 0;
  for (;;) {
    const batch = await store.listExpiredClips(now, 200);
    if (batch.length === 0) return total;
    for (const clip of batch) {
      const keys = clipKeys(clip.id);
      await Promise.allSettled([storage.remove(keys.video), storage.remove(keys.thumb), storage.remove(keys.upload), storage.remove(keys.preview)]);
      await store.deleteClip(clip.id);
      total++;
    }
  }
}
