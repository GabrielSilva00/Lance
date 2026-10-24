/**
 * Agrupa cortes com janelas sobrepostas (fase 2: vários espectadores
 * cortando o mesmo lance viram um "lance popular").
 */

export interface WindowedClip {
  id: string;
  userId: string | null;
  startMs: number;
  endMs: number;
}

export interface ClipGroup<T extends WindowedClip> {
  clips: T[];
  startMs: number;
  endMs: number;
  distinctUsers: number;
  popular: boolean;
}

function overlapRatio(a: { startMs: number; endMs: number }, b: { startMs: number; endMs: number }): number {
  const inter = Math.min(a.endMs, b.endMs) - Math.max(a.startMs, b.startMs);
  if (inter <= 0) return 0;
  const shorter = Math.min(a.endMs - a.startMs, b.endMs - b.startMs);
  return shorter > 0 ? inter / shorter : 0;
}

export function groupOverlappingClips<T extends WindowedClip>(
  clips: T[],
  opts: { minOverlap?: number; popularUsers?: number } = {},
): ClipGroup<T>[] {
  const minOverlap = opts.minOverlap ?? 0.6;
  const popularUsers = opts.popularUsers ?? 3;
  const sorted = [...clips].sort((a, b) => a.endMs - b.endMs);
  const groups: ClipGroup<T>[] = [];

  for (const clip of sorted) {
    // Compara com o "centro" do grupo (último corte), não com a união,
    // para que uma cadeia de cortes não vire um grupo de 5 minutos.
    const g = groups[groups.length - 1];
    const ref = g?.clips[g.clips.length - 1];
    if (g && ref && overlapRatio(ref, clip) >= minOverlap) {
      g.clips.push(clip);
      g.startMs = Math.min(g.startMs, clip.startMs);
      g.endMs = Math.max(g.endMs, clip.endMs);
    } else {
      groups.push({ clips: [clip], startMs: clip.startMs, endMs: clip.endMs, distinctUsers: 0, popular: false });
    }
  }
  for (const g of groups) {
    g.distinctUsers = new Set(g.clips.map((c) => c.userId ?? `anon:${c.id}`)).size;
    g.popular = g.distinctUsers >= popularUsers;
  }
  return groups;
}
