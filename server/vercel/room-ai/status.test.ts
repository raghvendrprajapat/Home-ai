import { describe, expect, it } from 'vitest';
import { statusHandler, statusReport } from './status.js';
import { CODE, KEYS } from './fixtures.js';

// D94 status page, builder-authored tests. The expected words are fixed text, not computed by the code.
const all = { OPENAI_API_KEY: KEYS.openai, FAL_KEY: KEYS.fal, AI_ACCESS_CODE: CODE, VERCEL_ENV: 'production' };
const get = (env: Parameters<typeof statusHandler>[0], method = 'GET') => statusHandler(env)(new Request('https://x.example/api/room-ai/status', { method }));

describe('status page', () => {
  it('everything set on production: both features usable, nothing left to do', () => {
    expect(statusReport(all)).toEqual({ ok: true, deployment: 'production', openaiKey: 'found', falKey: 'found', accessCode: 'found', canMakeAiPreview: true, canRedesign: true, canPlanReality: true, canTapToSelect: true, todo: [] });
  });
  it('nothing set: every setting MISSING and a to-do for each, then the redeploy hint', () => {
    const report = statusReport({});
    expect(report).toMatchObject({ deployment: 'unknown', openaiKey: 'MISSING', falKey: 'MISSING', accessCode: 'MISSING', canMakeAiPreview: false, canRedesign: false, canPlanReality: false, canTapToSelect: false });
    expect(report.todo).toHaveLength(4);
    expect(report.todo[3]).toContain('Redeploy');
  });
  it('only the fal key missing: AI preview works, tap to select does not (the screenshot case)', () => {
    expect(statusReport({ ...all, FAL_KEY: undefined })).toMatchObject({ falKey: 'MISSING', openaiKey: 'found', canMakeAiPreview: true, canRedesign: true, canPlanReality: true, canTapToSelect: false });
  });
  it('a blank value counts as missing, like the real check (it trims)', () => {
    expect(statusReport({ ...all, FAL_KEY: '   ' }).falKey).toBe('MISSING');
  });
  it('a code of 7 characters is too short and 8 is enough (same limit as the real check)', () => {
    expect(statusReport({ ...all, AI_ACCESS_CODE: '1234567' }).accessCode).toBe('TOO SHORT (use at least 8 characters)');
    expect(statusReport({ ...all, AI_ACCESS_CODE: '12345678' }).accessCode).toBe('found');
  });
  it('on a preview deployment the to-do says to tick Preview', () => {
    const report = statusReport({ ...all, FAL_KEY: undefined, VERCEL_ENV: 'preview' });
    expect(report.deployment).toBe('preview');
    expect(report.todo.at(-1)).toContain('tick Preview');
  });
  it('an unknown environment name is reported as unknown', () => {
    expect(statusReport({ ...all, VERCEL_ENV: 'whatever' }).deployment).toBe('unknown');
  });
  it('the answer never contains a key, the code or any part of them', async () => {
    const text = await get(() => all).text();
    for (const secret of [KEYS.openai, KEYS.fal, CODE, 'test-openai', 'test-fal', 'owner-code']) expect(text).not.toContain(secret);
  });
  it('GET answers 200 JSON that is never cached; any other method is refused and discloses nothing', async () => {
    const ok = get(() => all);
    expect(ok.status).toBe(200); expect(ok.headers.get('Cache-Control')).toBe('no-store'); expect(ok.headers.get('Content-Type')).toBe('application/json');
    for (const method of ['POST', 'PUT', 'DELETE']) {
      const refused = get(() => all, method);
      expect(refused.status).toBe(405);
      expect(await refused.json()).toEqual({ ok: false, code: 'INVALID_REQUEST' });
    }
  });
});
