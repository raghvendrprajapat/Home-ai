import { createContext } from 'react';
import type { MutableRefObject } from 'react';

/** D93: the three places the app can be: the start screen and its two separate sections. */
export type Section = 'home' | 'planner' | 'room';

/**
 * Given to the Home Planner while it runs under the start screen. `goHome` goes back one history step (the Android back
 * button does the same). `guard` is set by the planner shell: it saves the drawing and says whether leaving is safe, so
 * going Home never drops unsaved work.
 */
export interface HomeFlow { goHome(): void; guard: MutableRefObject<(() => Promise<boolean>) | null> }
export const HomeFlowContext = createContext<HomeFlow | null>(null);

/** The start screen is on unless a build says `VITE_START_SCREEN=off` (the older browser suites use that to open the planner directly). */
export const startScreenEnabled = (flag: string | undefined): boolean => flag !== 'off';
