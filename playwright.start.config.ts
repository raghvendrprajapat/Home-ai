import { defineConfig } from '@playwright/test';
import process from 'node:process';
import base from './playwright.config';
// D93: the start screen (Room Visualizer or Home Planner) is the default build. The older browser suites run with
// VITE_START_SCREEN=off so they open the planner directly; this config builds with the default and tests the start
// screen, the separate sections and the way back. Own folder, output directory and port, like the AI test mode.
// D95: built with AI test mode on (VITE_ROOM_AI_TEST_MODE=1) so AI Redesign can be tested; every /api/room-ai/* call is
// answered by page.route in the tests, so no OpenAI request is made.
const PORT = 4187;
export default defineConfig({
  ...base, testDir: './tests/e2e-start',
  use: { ...base.use, baseURL: `http://127.0.0.1:${PORT}` },
  reporter: [['list'], ...(process.env.CI ? [['github'] as ['github']] : []), ['html', { open: 'never', outputFolder: 'start-report' }]],
  webServer: { command: `pnpm --filter @gharplan/web exec vite build --mode e2e --outDir dist-e2e-start && pnpm --filter @gharplan/web exec vite preview --mode e2e --outDir dist-e2e-start --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}`, reuseExistingServer: false, timeout: 60000,
    env: { VITE_SENTRY_DSN: '', VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '', VITE_ROOM_AI_TEST_MODE: '1', VITE_API_BASE_URL: '' } },
});
