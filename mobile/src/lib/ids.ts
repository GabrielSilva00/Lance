/** Id do toque: único por aparelho, gerado offline. */
export function newTapId(random: () => number = Math.random, now: () => number = Date.now): string {
  const r = Array.from({ length: 10 }, () => Math.floor(random() * 36).toString(36)).join('');
  return `tap-${now().toString(36)}-${r}`;
}
