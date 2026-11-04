import type { Channel, Clip, Game, OtpRecord, Payment, Store, User, ClipSale } from './types.js';

const alive = (c: Clip, now = Date.now()) => c.expiresAt == null || c.expiresAt > now;

/** Store em memória para desenvolvimento rápido e testes. */
export class MemoryStore implements Store {
  private users = new Map<string, User>();
  private otps = new Map<string, OtpRecord>();
  private channels = new Map<string, Channel>();
  private games = new Map<string, Game>();
  private clips = new Map<string, Clip>();
  private payments = new Map<string, Payment>();
  private sales = new Map<string, ClipSale>();

  async getUser(id: string) {
    return this.users.get(id) ?? null;
  }
  async getUserByDestination(destination: string) {
    return [...this.users.values()].find((u) => u.destination === destination) ?? null;
  }
  async createUser(u: User) {
    this.users.set(u.id, { ...u });
  }

  async putOtp(o: OtpRecord) {
    this.otps.set(o.destination, { ...o });
  }
  async getOtp(destination: string) {
    return this.otps.get(destination) ?? null;
  }
  async bumpOtpAttempts(destination: string) {
    const o = this.otps.get(destination);
    if (o) o.attempts++;
  }
  async deleteOtp(destination: string) {
    this.otps.delete(destination);
  }

  async createChannel(c: Channel) {
    if ([...this.channels.values()].some((x) => x.handle === c.handle)) throw new Error('handle duplicado');
    this.channels.set(c.id, { ...c });
  }
  async getChannel(id: string) {
    return this.channels.get(id) ?? null;
  }
  async getChannelByOwner(ownerId: string) {
    return [...this.channels.values()].find((c) => c.ownerId === ownerId) ?? null;
  }
  async getChannelByHandle(handle: string) {
    return [...this.channels.values()].find((c) => c.handle === handle) ?? null;
  }
  async updateChannel(id: string, patch: Partial<Channel>) {
    const c = this.channels.get(id);
    if (!c) return null;
    Object.assign(c, patch);
    return { ...c };
  }

  async createGame(g: Game) {
    this.games.set(g.id, structuredClone(g));
  }
  async getGame(id: string) {
    const g = this.games.get(id);
    return g ? structuredClone(g) : null;
  }
  async updateGame(id: string, patch: Partial<Game>) {
    const g = this.games.get(id);
    if (!g) return null;
    Object.assign(g, structuredClone(patch));
    return structuredClone(g);
  }
  async listGamesByChannel(channelId: string, opts: { publicOnly?: boolean; limit?: number } = {}) {
    return [...this.games.values()]
      .filter((g) => g.channelId === channelId && (!opts.publicOnly || g.visibility === 'public'))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, opts.limit ?? 50)
      .map((g) => structuredClone(g));
  }

  async createClip(c: Clip) {
    this.clips.set(c.id, structuredClone(c));
  }
  async getClip(id: string) {
    const c = this.clips.get(id);
    return c ? structuredClone(c) : null;
  }
  async findClipByClientTapId(gameId: string, clientTapId: string) {
    const c = [...this.clips.values()].find((x) => x.gameId === gameId && x.clientTapId === clientTapId);
    return c ? structuredClone(c) : null;
  }
  async updateClip(id: string, patch: Partial<Clip>) {
    const c = this.clips.get(id);
    if (!c) return null;
    Object.assign(c, structuredClone(patch));
    return structuredClone(c);
  }
  async deleteClip(id: string) {
    this.clips.delete(id);
  }
  async incrementDownloads(id: string) {
    const c = this.clips.get(id);
    if (c) c.downloads++;
  }
  async listClipsByGame(gameId: string, opts: { readyOnly?: boolean; limit?: number } = {}) {
    return [...this.clips.values()]
      .filter((c) => c.gameId === gameId && alive(c) && (!opts.readyOnly || c.status === 'ready'))
      .sort((a, b) => b.tappedAtMs - a.tappedAtMs)
      .slice(0, opts.limit ?? 100)
      .map((c) => structuredClone(c));
  }
  async listClipsByChannel(channelId: string, opts: { publicOnly?: boolean; limit?: number } = {}) {
    return [...this.clips.values()]
      .filter((c) => {
        if (c.channelId !== channelId || c.status !== 'ready' || !alive(c)) return false;
        return !opts.publicOnly || this.games.get(c.gameId)?.visibility === 'public';
      })
      .sort((a, b) => b.tappedAtMs - a.tappedAtMs)
      .slice(0, opts.limit ?? 50)
      .map((c) => structuredClone(c));
  }

  async countGamesByChannelSince(channelId: string, sinceMs: number) {
    return [...this.games.values()].filter((g) => g.channelId === channelId && g.createdAt >= sinceMs).length;
  }
  async countClipsByGame(gameId: string) {
    return [...this.clips.values()].filter((c) => c.gameId === gameId && c.status !== 'failed').length;
  }
  async clearClipExpiry(filter: { channelId: string } | { gameId: string }) {
    for (const c of this.clips.values()) {
      if ('channelId' in filter ? c.channelId === filter.channelId : c.gameId === filter.gameId) c.expiresAt = null;
    }
  }
  async listExpiredClips(now: number, limit: number) {
    return [...this.clips.values()]
      .filter((c) => c.expiresAt != null && c.expiresAt <= now)
      .slice(0, limit)
      .map((c) => structuredClone(c));
  }

  async createPayment(p: Payment) {
    this.payments.set(p.id, { ...p });
  }
  async getPayment(id: string) {
    const p = this.payments.get(id);
    return p ? { ...p } : null;
  }
  async updatePayment(id: string, patch: Partial<Payment>) {
    const p = this.payments.get(id);
    if (!p) return null;
    Object.assign(p, patch);
    return { ...p };
  }
  async markPaymentFulfilled(id: string) {
    const p = this.payments.get(id);
    if (!p || p.fulfilled) return false;
    p.fulfilled = true;
    return true;
  }
  async hasApprovedPayment(channelId: string, products: string[]) {
    return [...this.payments.values()].some((p) => p.channelId === channelId && p.status === 'approved' && products.includes(p.product));
  }

  async createClipSale(x: ClipSale) {
    this.sales.set(x.id, { ...x });
  }
  async getClipSale(id: string) {
    const x = this.sales.get(id);
    return x ? { ...x } : null;
  }
  async updateClipSale(id: string, patch: Partial<Pick<ClipSale, 'status' | 'approvedAt'>>) {
    const x = this.sales.get(id);
    if (!x) return null;
    Object.assign(x, patch);
    return { ...x };
  }
  async listClipSalesByChannel(channelId: string, limit: number) {
    return [...this.sales.values()].filter((x) => x.channelId === channelId).sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
  }

  async close() {}
}
