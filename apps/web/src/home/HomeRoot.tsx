import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorBoundary } from '../recovery/ErrorBoundary';
import { WorkspaceRoot } from '../storage/WorkspaceRoot';
import { inspectWorkspace } from '../storage/workspace';
import type { StartupInspection } from '../storage/workspace';
import { useUi } from '../ui/state';
import { HomeFlowContext } from './flow';
import type { HomeFlow, Section } from './flow';
import { RedesignPage } from '../redesign/RedesignPage';
import { RepairPage } from '../repair/RepairPage';
import { RoomVisualizerPage } from './RoomVisualizerPage';
import { StartScreen } from './StartScreen';

/**
 * D93: start screen plus the sections (D95: a third one, AI Redesign). Each section is mounted only while it is open, so the Room Visualizer and the
 * planner never run together (no shared keys, no extra memory). A section is opened with one history step; Back (or the
 * Home button) goes to the start screen, and from the planner only after its drawing has been saved (`guard`).
 */
export function HomeRoot() {
  const ui = useUi(), [section, setSection] = useState<Section>('home'), [startup, setStartup] = useState<Promise<StartupInspection> | null>(null);
  const current = useRef<Section>('home'), guard = useRef<(() => Promise<boolean>) | null>(null);
  const show = useCallback((next: Section) => { current.current = next; setSection(next); }, []);
  const open = useCallback((next: Exclude<Section, 'home'>) => {
    // A fresh inspection each time the planner opens, so it always reads what was last saved.
    if (next === 'planner') setStartup(inspectWorkspace());
    window.history.pushState({ gharplanSection: next }, '');
    show(next);
  }, [show]);
  useEffect(() => {
    const popped = () => {
      if (current.current === 'home') return;
      const leave = current.current === 'planner' ? guard.current : null;
      if (!leave) { show('home'); return; }
      void leave().then(safe => { if (safe) show('home'); else window.history.pushState({ gharplanSection: 'planner' }, ''); });
    };
    window.addEventListener('popstate', popped); return () => window.removeEventListener('popstate', popped);
  }, [show]);
  useEffect(() => { document.documentElement.lang = ui.locale; document.documentElement.dir = 'ltr'; }, [ui.locale]);
  const flow = useMemo<HomeFlow>(() => ({ goHome: () => window.history.back(), guard }), []);
  return <HomeFlowContext.Provider value={flow}>
    {section === 'home' && <StartScreen onOpen={open} />}
    {section === 'room' && <RoomVisualizerPage onHome={flow.goHome} />}
    {section === 'redesign' && <RedesignPage onHome={flow.goHome} />}
    {section === 'repair' && <RepairPage onHome={flow.goHome} />}
    {section === 'planner' && startup && <ErrorBoundary session={null}><WorkspaceRoot startup={startup} /></ErrorBoundary>}
  </HomeFlowContext.Provider>;
}
