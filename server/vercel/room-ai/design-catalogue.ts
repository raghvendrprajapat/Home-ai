/**
 * D95/D96 AI Redesign: the server's own allowlist. The app sends only these ids; the English words placed in the fixed
 * prompt come from here, never from the request (the only free text is the custom style, cleaned in design.ts). The app
 * has its own copy with English/Hindi labels (apps/web/src/redesign/catalogue.ts); design.test.ts checks that both lists
 * have exactly the same ids and palette colours.
 * D96 values follow the owner's MASTER prompt §3.3 and §4: 14 interior room types (+ pooja room and shop, kept from D95
 * with the reason in docs/decisions/ai-redesign.md), the 19 exterior building types, garden without a type but with an
 * optional sub-type, up to 6 elements and a maintenance level, 22 style presets, 10 moods and 12 palettes (5 colours
 * each, our own picks).
 */
export type DesignMode = 'interior' | 'exterior' | 'garden';
export const DESIGN_MODES: readonly DesignMode[] = ['interior', 'exterior', 'garden'];
export type Strictness = 'strict' | 'balanced' | 'creative';
export const STRICTNESS: readonly Strictness[] = ['strict', 'balanced', 'creative'];

/** What the photo shows, per mode: id → words used in the prompt. Garden "spaces" are the optional sub-types. */
export const SPACES: Readonly<Record<DesignMode, Readonly<Record<string, string>>>> = {
  interior: {
    living: 'living room', kitchen: 'kitchen', bedroom: 'bedroom', bathroom: 'bathroom', dining: 'dining room', study: 'home office',
    kids: "children's bedroom", game: 'game room', office: 'office', cafe: 'café', restaurant: 'restaurant', balcony: 'balcony or terrace',
    attic: 'attic room', other: 'room', pooja: 'small Indian prayer room (pooja room)', shop: 'retail shop interior',
  },
  exterior: {
    villa: 'villa', house: 'house', apartment: 'apartment building', townhouse: 'townhouse', cottage: 'cottage', cabin: 'cabin',
    tiny: 'tiny house', dome: 'dome house', tower: 'tower', hotel: 'hotel', resort: 'resort', office: 'office building', shop: 'shop',
    cafe: 'café', stall: 'market stall or booth', farm: 'farm', courtyard: 'courtyard', pool: 'swimming pool area', other: 'building',
  },
  garden: {
    frontyard: 'front yard', backyard: 'backyard', patio: 'patio', balcony: 'balcony garden', rooftop: 'rooftop garden', courtyard: 'courtyard garden',
  },
};

/** Garden elements (at most 6 per design) and maintenance levels. */
export const GARDEN_ELEMENTS: Readonly<Record<string, string>> = {
  lawn: 'a lawn', flowerbeds: 'flower beds', trees: 'trees', path: 'a path', deck: 'a wooden deck', pergola: 'a pergola',
  water: 'a water feature', seating: 'outdoor seating', lighting: 'garden lighting',
};
export const MAX_ELEMENTS = 6;
export const MAINTENANCE: Readonly<Record<string, string>> = {
  low: 'low-maintenance (hardy plants, little lawn, easy care)', medium: 'medium-maintenance', high: 'high-maintenance (rich planting that needs regular care)',
};

/** The 22 style presets (MASTER §4). */
export const STYLES: Readonly<Record<string, string>> = {
  modern: 'modern', contemporary: 'contemporary', minimalist: 'minimalist', scandinavian: 'Scandinavian', japandi: 'Japandi',
  industrial: 'industrial', midcentury: 'mid-century modern', bohemian: 'bohemian', farmhouse: 'modern farmhouse', rustic: 'rustic',
  traditional: 'traditional', transitional: 'transitional', eclectic: 'eclectic', coastal: 'coastal', mediterranean: 'Mediterranean',
  artdeco: 'Art Deco', luxury: 'luxury glam', tropical: 'tropical', indian: 'Indian contemporary', vintage: 'vintage',
  kids: 'playful, child-friendly', zen: 'Zen',
};
/** The style id for "my own words" (a custom description of 3–300 characters instead of a preset). */
export const CUSTOM_STYLE = 'custom';
export const MIN_CUSTOM = 3, MAX_CUSTOM = 300;

/** Free text safe inside a fixed prompt: letters, digits, spaces and a few marks; at most `max` characters. */
export function cleanText(raw: unknown, max = MAX_CUSTOM): string {
  if (typeof raw !== 'string') return '';
  return raw.normalize('NFC').replace(/[^\p{L}\p{M}\p{N} ,.()'&/-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
}

/** The 10 moods (MASTER §4). */
export const MOODS: Readonly<Record<string, string>> = {
  calm: 'calm and relaxing', airy: 'bright and airy', cozy: 'warm and cozy', elegant: 'elegant', playful: 'playful',
  natural: 'natural', zen: 'zen and minimal', vibrant: 'vibrant', romantic: 'romantic', earthy: 'earthy',
};

/** The 12 palettes (MASTER §4): id → the words and the five colours (our own picks) placed in the prompt. */
export const PALETTES: Readonly<Record<string, { readonly words: string; readonly colours: readonly string[] }>> = {
  'warm-neutrals': { words: 'warm neutrals', colours: ['#f5efe6', '#e6d8c3', '#cdb79a', '#a08566', '#5e4b3c'] },
  'cool-greys': { words: 'cool greys', colours: ['#f3f4f6', '#d5d9de', '#a9b0b8', '#6b737c', '#33383e'] },
  terracotta: { words: 'earthy terracotta', colours: ['#f3e6da', '#e2b493', '#c4704b', '#8e4a33', '#4b2c22'] },
  'sage-cream': { words: 'sage green and cream', colours: ['#f4f1e6', '#dfe3cf', '#a9b78f', '#6f805c', '#3d4a35'] },
  'navy-brass': { words: 'navy blue with brass accents', colours: ['#f5f1e8', '#c9a45c', '#9c7a35', '#23395b', '#141f33'] },
  'black-white': { words: 'black and white', colours: ['#ffffff', '#e6e6e6', '#9a9a9a', '#3d3d3d', '#111111'] },
  pastels: { words: 'soft pastels', colours: ['#fbf3f2', '#f6d6d3', '#d9e7f2', '#e3f0dc', '#efe3f4'] },
  jewel: { words: 'rich jewel tones', colours: ['#0f5257', '#1d3f8a', '#6b2d6b', '#9b1d3a', '#c08a1e'] },
  sandstone: { words: 'sandstone beige', colours: ['#f6efe3', '#e9d9bd', '#d4bb94', '#b0946a', '#7a6447'] },
  'forest-oak': { words: 'forest green with oak wood', colours: ['#f3efe6', '#c9a97c', '#9a7650', '#2f5d46', '#1d3b2c'] },
  monsoon: { words: 'monsoon blues', colours: ['#eef3f6', '#c2d4df', '#7fa3b8', '#3e6a84', '#1f3a4c'] },
  marigold: { words: 'festive marigold yellow and orange', colours: ['#fff6e0', '#ffd36b', '#f5a623', '#d9541e', '#8a1c2b'] },
};
