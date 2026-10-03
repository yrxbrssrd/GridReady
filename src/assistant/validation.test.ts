import { describe, expect, it } from 'vitest';
import { advise } from './advise';
import { example } from './fixtures';
import { isAssistRequest, validateRewrite } from './validation.mjs';

const bullets = advise(example());
const context = { dcName: 'Campus', capacityMw: 300, verdict: 'infeasible' as const };

describe('rewrite validation', () => {
  it('accepts a wording-only rewrite and retains original highlight ids', () => {
    const candidate = structuredClone(bullets);
    candidate[0].text = candidate[0].text.replace('MW available.', 'MW is available.');
    candidate[0].refIds = ['invented'];
    const accepted = validateRewrite(bullets, candidate, context);
    expect(accepted?.[0].text).toContain('MW is available');
    expect(accepted?.[0].refIds).toEqual(['sandy']);
  });

  it.each([
    ['changed number', (s: string) => s.replace('300', '301')],
    ['added number', (s: string) => s.replace('available.', 'available in 2 years.')],
    ['changed name', (s: string) => s.replace('Sandy Ridge', 'San Tin')],
    ['swapped name order', (s: string) => s.replace('Sandy Ridge', 'Ridge Sandy')],
    ['changed unit', (s: string) => s.replace('300 MW', '300 MWh')],
    ['reversed verdict', (s: string) => s.replace('does not fit', 'does fit')],
    ['em dash', (s: string) => s.replace(':', '—')],
    ['too long', (s: string) => s + ' Extra wording.'.repeat(20)],
  ])('rejects %s', (_, change) => {
    const candidate = structuredClone(bullets);
    candidate[0].text = change(candidate[0].text);
    expect(validateRewrite(bullets, candidate, context)).toBeNull();
  });

  it('rejects duplicate quantities, missing bullets and changed kinds', () => {
    const candidate = structuredClone(bullets);
    candidate[0].text = candidate[0].text.replace('108', '300');
    expect(validateRewrite(bullets, candidate, context)).toBeNull();
    expect(validateRewrite(bullets, bullets.slice(1), context)).toBeNull();
    candidate[0] = { ...bullets[0], kind: 'action' };
    expect(validateRewrite(bullets, candidate, context)).toBeNull();
  });

  it('preserves Chinese place names and rejects additional ones', () => {
    const original = structuredClone(bullets);
    original[0].text = original[0].text.replace('Sandy Ridge', '落馬洲');
    const candidate = structuredClone(original);
    candidate[0].text = candidate[0].text.replace('落馬洲', '落馬洲 or 沙田');
    expect(validateRewrite(original, candidate, context)).toBeNull();
    candidate[0].text = original[0].text.replace('MW available.', 'MW is available.');
    expect(validateRewrite(original, candidate, context)).not.toBeNull();
  });

  it('checks the request schema before any provider request', () => {
    expect(isAssistRequest({ bullets, context })).toBe(true);
    for (const value of [null, {}, { bullets, context: {} }, { bullets, context: { ...context, capacityMw: -1 } },
      { bullets, context: { ...context, verdict: 'approved' } }, { bullets: [{ kind: 'action', text: 'hi' }], context }]) {
      expect(isAssistRequest(value)).toBe(false);
    }
  });
});
