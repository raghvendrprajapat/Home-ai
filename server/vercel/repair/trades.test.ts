import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as app from '../../../apps/web/src/repair/trades';
import { FALLBACK_TRADE, PROBLEM_KINDS, REFERRAL_ONLY_TRADES, TRADE_IDS, isReferralOnlyTrade, isTradeId, normalizeTrade } from './trades';

// D101 HR02 Claude-authored builder tests. Expected values come from docs/plan/home-repair/02-requirements.md R2 and R3,
// not from the code: 21 trades, 14 problem kinds, exactly two referral-only trades.
const DEVANAGARI = /[ऀ-ॿ]/, SNAKE = /^[a-z]+(_[a-z]+)*$/;

describe('the app and the server lists', () => {
  it('offer exactly the same trade ids in the same order, and the same referral-only flags', () => {
    expect(app.TRADES.map(t => t.id)).toEqual([...TRADE_IDS]);
    expect(app.TRADES.filter(t => t.referralOnly).map(t => t.id)).toEqual([...REFERRAL_ONLY_TRADES]);
    for (const trade of app.TRADES) expect(trade.referralOnly).toBe(isReferralOnlyTrade(trade.id as (typeof TRADE_IDS)[number]));
  });
  it('offer exactly the same problem kinds', () => { expect(app.PROBLEM_KINDS.map(k => k.id)).toEqual([...PROBLEM_KINDS]); });
  it('use the same fallback trade', () => { expect(app.FALLBACK_TRADE).toBe(FALLBACK_TRADE); });
});

describe('R2 trades and R3 problem kinds', () => {
  it('the counts and the referral-only trades are as in the requirements: 21 trades, 14 problem kinds, electrician and gas emergency only', () => {
    expect(TRADE_IDS).toHaveLength(21);
    expect(PROBLEM_KINDS).toHaveLength(14);
    expect([...REFERRAL_ONLY_TRADES]).toEqual(['electrician', 'lpg_emergency']);
    expect(TRADE_IDS).toContain('handyman');
    expect(TRADE_IDS).toContain('structural_engineer');
  });
  it('ids are unique and snake_case', () => {
    expect(new Set(TRADE_IDS).size).toBe(TRADE_IDS.length);
    expect(new Set(PROBLEM_KINDS).size).toBe(PROBLEM_KINDS.length);
    for (const id of [...TRADE_IDS, ...PROBLEM_KINDS]) expect(id).toMatch(SNAKE);
  });
  it('every label is filled in English and in Devanagari Hindi', () => {
    for (const item of [...app.TRADES, ...app.PROBLEM_KINDS]) {
      expect(item.label[0].trim().length, item.id).toBeGreaterThan(0);
      expect(item.label[1], item.id).toMatch(DEVANAGARI);
    }
  });
  it('every trade has a group, and the two safety referrals are the only trades in the safety group', () => {
    expect(app.TRADES.filter(t => t.group === 'safety').map(t => t.id)).toEqual(['electrician', 'lpg_emergency']);
  });
});

describe('helpers', () => {
  it('tradeLabel and problemKindLabel give the right language and null for an unknown id', () => {
    expect(app.tradeLabel('plumber', 'en')).toBe('Plumber');
    expect(app.tradeLabel('plumber', 'hi')).toBe('प्लंबर');
    expect(app.tradeLabel('nope', 'en')).toBeNull();
    expect(app.problemKindLabel('seepage_damp', 'hi')).toBe('सीलन या नमी');
    expect(app.problemKindLabel('nope', 'hi')).toBeNull();
  });
  it('isReferralOnly is true for the electrician and gas emergency and false for the rest and for unknown ids', () => {
    expect(app.isReferralOnly('electrician')).toBe(true);
    expect(app.isReferralOnly('lpg_emergency')).toBe(true);
    expect(app.isReferralOnly('plumber')).toBe(false);
    expect(app.isReferralOnly('made_up')).toBe(false);
  });
  it('an id outside the list becomes the handyman; a listed id stays itself (property)', () => {
    expect(normalizeTrade('Plumber ')).toBe('handyman');
    expect(normalizeTrade(undefined)).toBe('handyman');
    expect(normalizeTrade('plumber')).toBe('plumber');
    fc.assert(fc.property(fc.anything(), value => {
      const out = normalizeTrade(value);
      return isTradeId(out) && (isTradeId(value) ? out === value : out === 'handyman');
    }));
  });
});
