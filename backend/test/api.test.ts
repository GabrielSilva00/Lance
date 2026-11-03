import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig, type Config } from '../src/config.js';
import { parseMediaPlaylist } from '../src/domain/hls.js';
import { clipJobHandler, streamPath } from '../src/jobs/clipWorker.js';
import { MemoryQueue, PostgresQueue, type JobQueue } from '../src/jobs/queue.js';
import { LocalStorage } from '../src/media/storage.js';
import { buildApp } from '../src/server.js';
import { MemoryStore } from '../src/store/memory.js';
import { PostgresStore } from '../src/store/postgres.js';
import type { Store } from '../src/store/types.js';
import { makeHlsFixture, makeMp4 } from './helpers.js';

const pgUrl = process.env.TEST_DATABASE_URL;
const variants: Array<[string, boolean]> = [
  ['memória', true],
  ['postgres', Boolean(pgUrl)],
];

for (const [name, enabled] of variants) {
  describe.skipIf(!enabled)(`fluxo do MVP (${name})`, () => {
    let tmp: string;
    let cfg: Config;
    let store: Store;
    let queue: JobQueue;
    let app: FastifyInstance;

    beforeAll(async () => {
      tmp = await mkdtemp(path.join(os.tmpdir(), 'lance-test-'));
      cfg = loadConfig({
        PUBLIC_BASE_URL: 'http://lance.test',
        LOCAL_STORAGE_DIR: path.join(tmp, 'storage'),
        HLS_INTERNAL_BASE_URL: path.join(tmp, 'hls'),
        HLS_PUBLIC_BASE_URL: 'https://cdn.lance.test',
        INGEST_DELAY_MS: '0',
        POST_ROLL_MS: '1000',
        WAIT_FOR_SEGMENTS_MS: '2000',
        DEV_OTP: 'true',
        AUTH_SECRET: 'test',
        MEDIA_HOOK_SECRET: 'hook',
      });
      if (name === 'postgres') {
        const pg = PostgresStore.connect(pgUrl!);
        await pg.db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
        await pg.migrate();
        store = pg;
        queue = new PostgresQueue(pg.db, { pollMs: 50 });
      } else {
        store = new MemoryStore();
        queue = new MemoryQueue(2, (_j, e) => console.error(e));
      }
      const storage = new LocalStorage(path.join(tmp, 'storage'), cfg.publicBaseUrl, cfg.authSecret);
      app = buildApp({ cfg, store, storage, queue });
      queue.start(clipJobHandler({ store, storage, cfg, log: { info: () => {}, error: () => {} } }));
    });

    afterAll(async () => {
      await queue?.stop();
      await app?.close();
      await store?.close();
      await rm(tmp, { recursive: true, force: true });
    });

    async function login(destination: string, displayName: string) {
      const r1 = await app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: { destination } });
      expect(r1.statusCode).toBe(202);
      const wrong = await app.inject({ method: 'POST', url: '/v1/auth/otp/verify', payload: { destination, code: '000000' === r1.json().devCode ? '111111' : '000000' } });
      expect(wrong.statusCode).toBe(401);
      const r2 = await app.inject({ method: 'POST', url: '/v1/auth/otp/verify', payload: { destination, code: r1.json().devCode, displayName } });
      expect(r2.statusCode).toBe(200);
      const body = r2.json();
      return { token: body.token as string, handle: body.channel.handle as string, auth: { authorization: `Bearer ${body.token}` } };
    }

    let rec: Awaited<ReturnType<typeof login>>;
    let gameId: string;
    let firstPdt: number;

    it('cadastro por código cria usuário e canal', async () => {
      rec = await login('(11) 98765-4321', 'Pai do João');
      expect(rec.handle).toBe('paidojoao');
      const me = await app.inject({ method: 'GET', url: '/v1/me', headers: rec.auth });
      expect(me.json().user.destination).toBe('+5511987654321');
      // Este fluxo testa os recursos sem limites; os limites do grátis estão em plans.test.ts.
      await store.updateChannel(me.json().channel.id, { plan: 'pro', planExpiresAt: Date.now() + 365 * 24 * 3600_000 });
      expect((await app.inject({ method: 'GET', url: '/v1/me' })).statusCode).toBe(401);
    });

    it('cria jogo com dados de ingestão só para o dono', async () => {
      const r = await app.inject({
        method: 'POST',
        url: '/v1/games',
        headers: rec.auth,
        payload: { sport: 'futsal', homeTeam: { name: 'Tigres' }, awayTeam: { name: 'Leões' } },
      });
      expect(r.statusCode).toBe(201);
      const g = r.json();
      gameId = g.id;
      expect(g.title).toBe('Tigres x Leões');
      expect(g.ingest.rtmpUrl).toContain(`/g/${g.id}?user=lance&pass=`);
      expect(g.playbackUrl).toBe(`https://cdn.lance.test/g/${g.id}/index.m3u8`);
      const pub = (await app.inject({ method: 'GET', url: `/v1/games/${g.id}` })).json();
      expect(pub.ingest).toBeUndefined();
      expect(pub.streamKey).toBeUndefined();
    });

    it('servidor de mídia: publicar exige a chave; ficar pronto marca a live', async () => {
      const own = (await app.inject({ method: 'GET', url: '/v1/me/games', headers: rec.auth })).json().games[0];
      const hook = (password: string) =>
        app.inject({
          method: 'POST',
          url: '/internal/media/auth?secret=hook',
          payload: { user: 'lance', password, action: 'publish', path: `g/${gameId}`, protocol: 'rtmp' },
        });
      expect((await hook('errada')).statusCode).toBe(401);
      expect((await hook(own.ingest.streamKey)).statusCode).toBe(200);
      expect((await app.inject({ method: 'POST', url: '/internal/media/auth?secret=x', payload: { action: 'read' } })).statusCode).toBe(401);

      const ready = await app.inject({ method: 'POST', url: `/internal/media/ready?secret=hook&path=g/${gameId}` });
      expect(ready.statusCode).toBe(200);
      expect((await app.inject({ method: 'GET', url: `/v1/games/${gameId}` })).json().status).toBe('live');

      // O "servidor de mídia" publica 40 s de HLS para este jogo.
      const pl = await makeHlsFixture(cfg.media.hlsInternalBaseUrl, streamPath({ id: gameId }));
      firstPdt = parseMediaPlaylist(await readFile(pl, 'utf8'), pl).segments[0]!.startMs!;
      // A live "começou" um pouco antes do primeiro segmento.
      await store.updateGame(gameId, { liveStartedAt: firstPdt - 500 });
    });

    let clipId: string;

    it('o toque salva os últimos 30 s com título automático e é idempotente', async () => {
      const sb = await app.inject({
        method: 'PUT',
        url: `/v1/games/${gameId}/scoreboard`,
        headers: rec.auth,
        payload: { home: 2, away: 1, period: 2, clockRunning: false, clockElapsedMs: 22 * 60_000 + 5000 },
      });
      expect(sb.statusCode).toBe(200);

      const tap = { clientTapId: 'tap-0001-abc', tapAtDeviceMs: firstPdt + 34_000, clockOffsetMs: 0, tag: 'gol' };
      const r = await app.inject({ method: 'POST', url: `/v1/games/${gameId}/clips`, headers: rec.auth, payload: tap });
      expect(r.statusCode).toBe(202);
      const clip = r.json().clip;
      clipId = clip.id;
      expect(clip.status).toBe('pending');
      expect(clip.seconds).toBe(30);
      expect(clip.title).toBe("Gol • Tigres 2 x 1 Leões • 2ºT 23'");

      const again = await app.inject({ method: 'POST', url: `/v1/games/${gameId}/clips`, headers: rec.auth, payload: tap });
      expect(again.statusCode).toBe(200);
      expect(again.json().clip.id).toBe(clipId);
    });

    it('o worker corta do HLS e o corte fica pronto com ~30 s', async () => {
      await queue.drain();
      const c = (await app.inject({ method: 'GET', url: `/v1/clips/${clipId}` })).json();
      expect(c.status).toBe('ready');
      expect(c.durationSec).toBeGreaterThanOrEqual(29.5);
      expect(c.durationSec).toBeLessThanOrEqual(30.5);
      expect(c.thumbUrl).toMatch(/thumb\.jpg$/);
    });

    it('espectador sem login abre a página e baixa o MP4', async () => {
      const page = await app.inject({ method: 'GET', url: `/k/${clipId}` });
      expect(page.statusCode).toBe(200);
      expect(page.body).toContain('Baixar vídeo (MP4)');
      expect(page.body).toContain('og:video');

      const dl = await app.inject({ method: 'GET', url: `/v1/clips/${clipId}/download` });
      expect(dl.statusCode).toBe(302);
      const file = await app.inject({ method: 'GET', url: dl.headers.location!.replace('http://lance.test', '') });
      expect(file.statusCode).toBe(200);
      expect(file.headers['content-type']).toBe('video/mp4');
      expect(file.headers['content-disposition']).toContain('lance-gol-tigres-2-x-1-leoes');
      expect(file.rawPayload.subarray(4, 8).toString()).toBe('ftyp');

      const range = await app.inject({ method: 'GET', url: dl.headers.location!.replace('http://lance.test', ''), headers: { range: 'bytes=0-99' } });
      expect(range.statusCode).toBe(206);
      expect(range.rawPayload.length).toBe(100);

      const ch = (await app.inject({ method: 'GET', url: `/v1/channels/${rec.handle}` })).json();
      expect(ch.clips.map((x: { id: string }) => x.id)).toContain(clipId);
      expect(ch.clips[0].downloads).toBe(1);
      expect(ch.channel.ownerId).toBeUndefined();
      expect((await app.inject({ method: 'GET', url: `/j/${gameId}` })).body).toContain(`/k/${clipId}`);
      expect((await app.inject({ method: 'GET', url: `/c/${rec.handle}` })).statusCode).toBe(200);
    });

    it('editar título e tags; outro usuário não mexe', async () => {
      const r = await app.inject({ method: 'PATCH', url: `/v1/clips/${clipId}`, headers: rec.auth, payload: { title: 'Golaço do João', tags: ['gol', 'jogada'] } });
      expect(r.json()).toMatchObject({ title: 'Golaço do João', tags: ['gol', 'jogada'] });
      const other = await login('mae@exemplo.com', 'Mãe');
      expect((await app.inject({ method: 'PATCH', url: `/v1/clips/${clipId}`, headers: other.auth, payload: { title: 'x' } })).statusCode).toBe(404);
      expect((await app.inject({ method: 'POST', url: `/v1/games/${gameId}/clips`, headers: other.auth, payload: { clientTapId: 'tap-other-1', tapAtDeviceMs: 1 } })).statusCode).toBe(404);
    });

    it('jogo privado exige PIN e não aparece no canal', async () => {
      const r = await app.inject({
        method: 'POST',
        url: '/v1/games',
        headers: rec.auth,
        payload: { homeTeam: { name: 'Sub-11 A' }, awayTeam: { name: 'Sub-11 B' }, visibility: 'private', pin: '4321' },
      });
      const g = r.json();
      expect((await app.inject({ method: 'GET', url: `/v1/games/${g.id}` })).statusCode).toBe(403);
      expect((await app.inject({ method: 'GET', url: `/v1/games/${g.id}?pin=0000` })).statusCode).toBe(403);
      expect((await app.inject({ method: 'GET', url: `/v1/games/${g.id}?pin=4321` })).statusCode).toBe(200);
      expect((await app.inject({ method: 'GET', url: `/v1/games/${g.id}`, headers: rec.auth })).statusCode).toBe(200);
      expect((await app.inject({ method: 'GET', url: `/j/${g.id}` })).body).toContain('Jogo privado');

      const read = (pin: string) =>
        app.inject({ method: 'POST', url: '/internal/media/auth?secret=hook', payload: { action: 'read', path: `g/${g.id}`, query: pin ? `pin=${pin}` : '' } });
      expect((await read('')).statusCode).toBe(401);
      expect((await read('4321')).statusCode).toBe(200);

      // Corte de jogo privado pelo aparelho (sem live) também fica fora do canal público.
      const tap = await app.inject({
        method: 'POST',
        url: `/v1/games/${g.id}/clips`,
        headers: rec.auth,
        payload: { clientTapId: 'tap-device-0001', tapAtDeviceMs: Date.now(), source: 'device', seconds: 15 },
      });
      expect(tap.statusCode).toBe(202);
      const { clip, upload } = tap.json();
      expect(upload.method).toBe('PUT');

      const file = path.join(tmp, 'buffer.mp4');
      await makeMp4(file, 20);
      const put = await app.inject({
        method: 'PUT',
        url: upload.url.replace('http://lance.test', ''),
        headers: { 'content-type': 'video/mp4' },
        payload: await readFile(file),
      });
      expect(put.statusCode).toBe(200);
      expect((await app.inject({ method: 'POST', url: `/v1/clips/${clip.id}/uploaded`, headers: rec.auth })).statusCode).toBe(202);
      await queue.drain();

      const ready = (await app.inject({ method: 'GET', url: `/v1/clips/${clip.id}?pin=4321` })).json();
      expect(ready.status).toBe('ready');
      expect(ready.durationSec).toBeGreaterThanOrEqual(14.5);
      expect(ready.durationSec).toBeLessThanOrEqual(15.5);
      expect((await app.inject({ method: 'GET', url: `/v1/clips/${clip.id}/download` })).statusCode).toBe(403);

      const ch = (await app.inject({ method: 'GET', url: `/v1/channels/${rec.handle}` })).json();
      expect(ch.clips.map((x: { id: string }) => x.id)).not.toContain(clip.id);
      expect(ch.games.map((x: { id: string }) => x.id)).not.toContain(g.id);
    });

    it('quem grava escolhe formato e o que aparece; título e página seguem a escolha', async () => {
      const g = (
        await app.inject({
          method: 'POST',
          url: '/v1/games',
          headers: rec.auth,
          payload: { homeTeam: { name: 'Azul', color: '#2563eb' }, awayTeam: { name: 'Branco' }, orientation: 'portrait', display: { scoreboard: false, clock: false } },
        })
      ).json();
      expect(g.orientation).toBe('portrait');
      expect(g.display).toEqual({ scoreboard: false, clock: false });

      // sem placar nem tempo: nada de placar na página de quem assiste
      await store.updateGame(g.id, { status: 'live', liveStartedAt: Date.now() });
      const page1 = (await app.inject({ method: 'GET', url: `/j/${g.id}` })).body;
      expect(page1).not.toContain('class="card score');

      // corte com placar escondido: título sem placar e sem minuto
      await app.inject({ method: 'PUT', url: `/v1/games/${g.id}/scoreboard`, headers: rec.auth, payload: { home: 3, away: 1, period: 1, clockRunning: true, clockElapsedMs: 600_000 } });
      const c1 = (await app.inject({ method: 'POST', url: `/v1/games/${g.id}/clips`, headers: rec.auth, payload: { clientTapId: 'tap-display-01', tapAtDeviceMs: Date.now(), source: 'device', tag: 'gol' } })).json();
      expect(c1.clip.title).toBe('Gol • Azul x Branco');

      // liga só o placar durante a gravação
      const p = await app.inject({ method: 'PATCH', url: `/v1/games/${g.id}`, headers: rec.auth, payload: { display: { scoreboard: true, clock: false } } });
      expect(p.json().display).toEqual({ scoreboard: true, clock: false });
      const page2 = (await app.inject({ method: 'GET', url: `/j/${g.id}` })).body;
      expect(page2).toContain('class="card score');
      expect(page2).not.toContain('class="clock"');
      const c2 = (await app.inject({ method: 'POST', url: `/v1/games/${g.id}/clips`, headers: rec.auth, payload: { clientTapId: 'tap-display-02', tapAtDeviceMs: Date.now(), source: 'device', tag: 'gol' } })).json();
      expect(c2.clip.title).toBe('Gol • Azul 3 x 1 Branco');

      // "Só gravar" (padrão): página sem player de live
      expect(g.mode).toBe('record');
      expect(page2).toContain('GRAVANDO AGORA');
      expect(page2).not.toContain('id="player"');
      await app.inject({ method: 'PATCH', url: `/v1/games/${g.id}`, headers: rec.auth, payload: { mode: 'live' } });
      const page3 = (await app.inject({ method: 'GET', url: `/j/${g.id}` })).body;
      expect(page3).toContain('id="player"');
      expect(page3).toContain('class="portrait"');

      // só o dono muda
      const other = await login('outro@exemplo.com', 'Outro');
      expect((await app.inject({ method: 'PATCH', url: `/v1/games/${g.id}`, headers: other.auth, payload: { orientation: 'landscape' } })).statusCode).toBe(404);
    });

    it('validação: duração inválida e live não iniciada', async () => {
      const g = (
        await app.inject({ method: 'POST', url: '/v1/games', headers: rec.auth, payload: { homeTeam: { name: 'A' }, awayTeam: { name: 'B' } } })
      ).json();
      const bad = await app.inject({ method: 'POST', url: `/v1/games/${g.id}/clips`, headers: rec.auth, payload: { clientTapId: 'tap-bad-0001', tapAtDeviceMs: 1, seconds: 20 } });
      expect(bad.statusCode).toBe(400);
      const notLive = await app.inject({ method: 'POST', url: `/v1/games/${g.id}/clips`, headers: rec.auth, payload: { clientTapId: 'tap-bad-0002', tapAtDeviceMs: 1 } });
      expect(notLive.statusCode).toBe(409);
    });

    it('apagar corte', async () => {
      expect((await app.inject({ method: 'DELETE', url: `/v1/clips/${clipId}`, headers: rec.auth })).statusCode).toBe(204);
      expect((await app.inject({ method: 'GET', url: `/v1/clips/${clipId}` })).statusCode).toBe(404);
    });
  });
}
