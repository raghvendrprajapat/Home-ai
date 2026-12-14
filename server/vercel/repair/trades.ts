/**
 * D101 HR02 Home repair check: the server's own allowlist of trades and problem kinds. The AI answer may only use these
 * ids (the schema enums in HR04 are built from them). The app has its own copy with English and Hindi labels
 * (apps/web/src/repair/trades.ts); trades.test.ts checks that both lists have exactly the same ids and referral-only flags.
 * Values follow docs/plan/home-repair/02-requirements.md R2 and R3.
 */
export const TRADE_IDS = [
  'plumber', 'carpenter', 'painter', 'mason', 'tiles_marble', 'waterproofing', 'welder_fabricator', 'ac_technician', 'appliance_repair',
  'water_purifier', 'pest_control', 'glass_aluminium', 'pop_ceiling', 'roof_sheet', 'locksmith', 'gardener', 'deep_cleaning',
  'structural_engineer', 'handyman', 'electrician', 'lpg_emergency',
] as const;
export type TradeId = (typeof TRADE_IDS)[number];

/** D101-3: for these trades the answer is a safety referral only (no steps, materials, labour or costs). */
export const REFERRAL_ONLY_TRADES: readonly TradeId[] = ['electrician', 'lpg_emergency'];

export const PROBLEM_KINDS = [
  'leak', 'seepage_damp', 'crack', 'rot_termite', 'mould_fungus', 'pest', 'clog_drain', 'broken_damaged', 'wear_finish',
  'rust_corrosion', 'not_working', 'electrical', 'gas', 'other',
] as const;
export type ProblemKind = (typeof PROBLEM_KINDS)[number];

/** Shown when no specific trade is confident enough, and for any id outside the list. */
export const FALLBACK_TRADE: TradeId = 'handyman';

export const isTradeId = (value: unknown): value is TradeId => typeof value === 'string' && (TRADE_IDS as readonly string[]).includes(value);
export const isReferralOnlyTrade = (id: TradeId): boolean => REFERRAL_ONLY_TRADES.includes(id);
/** An id outside the list (a made-up or misspelt one from the model) becomes the fallback trade. */
export function normalizeTrade(value: unknown): TradeId { return isTradeId(value) ? value : FALLBACK_TRADE; }
