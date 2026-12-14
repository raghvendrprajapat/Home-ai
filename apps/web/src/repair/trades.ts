/**
 * D101 HR02 Home repair check: who fixes it (trades) and what the problem is (problem kinds), shown in the app with English
 * and Hindi labels. The server keeps its own id list (server/vercel/repair/trades.ts); a server test checks that both have
 * exactly the same ids and referral-only flags. Plain data only (no imports), so that test can read it.
 * Values follow docs/plan/home-repair/02-requirements.md R2 and R3. The Hindi labels are first drafts (owner check O-R8).
 */
export type Label = readonly [en: string, hi: string];
export type TradeGroup = 'water' | 'wood' | 'finish' | 'structure' | 'metal' | 'appliance' | 'pests' | 'outdoor' | 'cleaning' | 'general' | 'safety';
export interface Trade {
  readonly id: string;
  readonly label: Label;
  readonly group: TradeGroup;
  /** D101-3: for these the check only refers the person on (no repair steps, materials or costs). */
  readonly referralOnly: boolean;
}

export const TRADES: readonly Trade[] = [
  { id: 'plumber', label: ['Plumber', 'प्लंबर'], group: 'water', referralOnly: false },
  { id: 'carpenter', label: ['Carpenter', 'बढ़ई'], group: 'wood', referralOnly: false },
  { id: 'painter', label: ['Painter', 'पेंटर'], group: 'finish', referralOnly: false },
  { id: 'mason', label: ['Mason (civil work)', 'राजमिस्त्री'], group: 'structure', referralOnly: false },
  { id: 'tiles_marble', label: ['Tile and marble fitter', 'टाइल और मार्बल मिस्त्री'], group: 'finish', referralOnly: false },
  { id: 'waterproofing', label: ['Waterproofing specialist', 'वॉटरप्रूफ़िंग विशेषज्ञ'], group: 'water', referralOnly: false },
  { id: 'welder_fabricator', label: ['Welder / fabricator', 'वेल्डर / फ़ैब्रिकेटर'], group: 'metal', referralOnly: false },
  { id: 'ac_technician', label: ['AC technician', 'एसी मैकेनिक'], group: 'appliance', referralOnly: false },
  { id: 'appliance_repair', label: ['Appliance repair', 'उपकरण मरम्मत'], group: 'appliance', referralOnly: false },
  { id: 'water_purifier', label: ['Water purifier (RO) technician', 'आरओ / वॉटर प्यूरीफ़ायर मैकेनिक'], group: 'appliance', referralOnly: false },
  { id: 'pest_control', label: ['Pest control', 'पेस्ट कंट्रोल'], group: 'pests', referralOnly: false },
  { id: 'glass_aluminium', label: ['Glass and aluminium fitter', 'काँच और एल्युमिनियम मिस्त्री'], group: 'finish', referralOnly: false },
  { id: 'pop_ceiling', label: ['POP / false-ceiling worker', 'पीओपी / फ़ॉल्स सीलिंग मिस्त्री'], group: 'finish', referralOnly: false },
  { id: 'roof_sheet', label: ['Roof sheet worker', 'छत की शीट मिस्त्री'], group: 'structure', referralOnly: false },
  { id: 'locksmith', label: ['Locksmith', 'ताला-चाबी मिस्त्री'], group: 'metal', referralOnly: false },
  { id: 'gardener', label: ['Gardener', 'माली'], group: 'outdoor', referralOnly: false },
  { id: 'deep_cleaning', label: ['Deep cleaning', 'गहरी सफ़ाई'], group: 'cleaning', referralOnly: false },
  { id: 'structural_engineer', label: ['Structural engineer', 'स्ट्रक्चरल इंजीनियर'], group: 'structure', referralOnly: false },
  { id: 'handyman', label: ['Multi-skill handyman', 'हर काम का मिस्त्री'], group: 'general', referralOnly: false },
  { id: 'electrician', label: ['Licensed electrician', 'लाइसेंसधारी इलेक्ट्रीशियन'], group: 'safety', referralOnly: true },
  { id: 'lpg_emergency', label: ['Gas agency emergency service', 'गैस एजेंसी आपातकालीन सेवा'], group: 'safety', referralOnly: true },
];

export const PROBLEM_KINDS: readonly { readonly id: string; readonly label: Label }[] = [
  { id: 'leak', label: ['Leak', 'रिसाव'] },
  { id: 'seepage_damp', label: ['Seepage or dampness', 'सीलन या नमी'] },
  { id: 'crack', label: ['Crack', 'दरार'] },
  { id: 'rot_termite', label: ['Rot or termites', 'सड़न या दीमक'] },
  { id: 'mould_fungus', label: ['Mould or fungus', 'फफूँद'] },
  { id: 'pest', label: ['Pests', 'कीड़े-मकोड़े'] },
  { id: 'clog_drain', label: ['Blocked drain or pipe', 'नाली या पाइप जाम'] },
  { id: 'broken_damaged', label: ['Broken or damaged', 'टूटा या क्षतिग्रस्त'] },
  { id: 'wear_finish', label: ['Worn or peeling finish', 'घिसा या उखड़ा हुआ फ़िनिश'] },
  { id: 'rust_corrosion', label: ['Rust or corrosion', 'जंग'] },
  { id: 'not_working', label: ['Not working', 'काम नहीं कर रहा'] },
  { id: 'electrical', label: ['Electrical problem', 'बिजली की समस्या'] },
  { id: 'gas', label: ['Gas problem', 'गैस की समस्या'] },
  { id: 'other', label: ['Other', 'अन्य'] },
];

/** The trade shown when no specific trade is confident enough (R2 fallback). */
export const FALLBACK_TRADE = 'handyman';

export function tradeLabel(id: string, locale: 'en' | 'hi'): string | null {
  const trade = TRADES.find(t => t.id === id);
  return trade ? trade.label[locale === 'hi' ? 1 : 0] : null;
}
export function problemKindLabel(id: string, locale: 'en' | 'hi'): string | null {
  const kind = PROBLEM_KINDS.find(k => k.id === id);
  return kind ? kind.label[locale === 'hi' ? 1 : 0] : null;
}
/** Unknown ids are not referral-only here; callers normalise to a known trade first. */
export function isReferralOnly(id: string): boolean {
  return TRADES.find(t => t.id === id)?.referralOnly === true;
}
