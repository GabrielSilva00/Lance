import { describe, expect, it } from 'vitest';
import { LIVE_GUIDES } from '../src/state/liveGuides';

describe('passo a passo da live', () => {
  it('toda plataforma tem passos e só links https', () => {
    for (const g of Object.values(LIVE_GUIDES)) {
      expect(g.steps.length).toBeGreaterThan(0);
      for (const s of g.steps) if (s.link) expect(s.link.url).toMatch(/^https:\/\//);
    }
  });
});
