/**
 * D95 AI Redesign: the server's own allowlist. The app sends only these ids; the English words placed in the fixed prompt
 * come from here, never from the request. The app has its own copy with English/Hindi labels
 * (apps/web/src/redesign/catalogue.ts); design.test.ts checks that both lists have exactly the same ids.
 */
export type DesignMode = 'interior' | 'exterior' | 'garden';
export const DESIGN_MODES: readonly DesignMode[] = ['interior', 'exterior', 'garden'];
export type Strictness = 'strict' | 'balanced' | 'creative';
export const STRICTNESS: readonly Strictness[] = ['strict', 'balanced', 'creative'];

/** What the photo shows, per mode: id → words used in the prompt. */
export const SPACES: Readonly<Record<DesignMode, Readonly<Record<string, string>>>> = {
  interior: {
    living: 'living room', bedroom: 'bedroom', kitchen: 'kitchen', bathroom: 'bathroom', dining: 'dining room',
    kids: "children's bedroom", study: 'home office', pooja: 'small Indian prayer room (pooja room)', office: 'office',
    shop: 'retail shop interior', cafe: 'café', restaurant: 'restaurant',
  },
  exterior: {
    house: 'independent house', villa: 'villa', apartment: 'apartment building', rowhouse: 'row house',
    farmhouse: 'farmhouse', shopfront: 'shop front', office: 'office building', cafe: 'café or restaurant front',
  },
  garden: {
    lawn: 'garden with a lawn', terrace: 'rooftop terrace', balcony: 'balcony', courtyard: 'courtyard', frontyard: 'front yard',
  },
};

export const STYLES: Readonly<Record<string, string>> = {
  modern: 'modern', minimal: 'minimalist', 'indian-modern': 'contemporary Indian', 'indian-classic': 'traditional Indian',
  scandinavian: 'Scandinavian', industrial: 'industrial', boho: 'bohemian', japandi: 'Japandi', midcentury: 'mid-century modern',
  luxury: 'luxury', rustic: 'rustic farmhouse', coastal: 'coastal', artdeco: 'art deco', tropical: 'tropical', classic: 'classic European',
  eclectic: 'eclectic',
};

export const MOODS: Readonly<Record<string, string>> = {
  calm: 'calm and relaxing', cosy: 'warm and cosy', airy: 'bright and airy', bold: 'bold and lively', elegant: 'elegant', natural: 'natural and earthy',
};

/** Palette id → the words and the five colours (our own picks) placed in the prompt. */
export const PALETTES: Readonly<Record<string, { readonly words: string; readonly colours: readonly string[] }>> = {
  sand: { words: 'soft neutral sand tones', colours: ['#f4efe6', '#e3d5c0', '#c8b293', '#8f7a5f', '#4a4036'] },
  terracotta: { words: 'earthy terracotta tones', colours: ['#f3e6da', '#e2b493', '#c4704b', '#8e4a33', '#4b2c22'] },
  sage: { words: 'sage green and cream', colours: ['#f2f1e8', '#d6dcc6', '#a9b78f', '#6f805c', '#3d4a35'] },
  ocean: { words: 'ocean blues and white', colours: ['#f4f7f9', '#cfe0ea', '#8fb4cb', '#3f7193', '#1f3a52'] },
  mono: { words: 'black, white and grey', colours: ['#ffffff', '#d9d9d9', '#9a9a9a', '#4d4d4d', '#141414'] },
  pastel: { words: 'soft pastels', colours: ['#fbf3f2', '#f6d6d3', '#d9e7f2', '#e3f0dc', '#efe3f4'] },
  royal: { words: 'deep blue with gold accents', colours: ['#f6f1e4', '#d8b75e', '#a8832f', '#1f3c6e', '#122444'] },
  wood: { words: 'warm wood and white', colours: ['#fbf8f3', '#e8d4b8', '#c39a6b', '#8a5f3c', '#4f3522'] },
};

export const MAX_NOTE = 120;
