import { MIN_CODE_LENGTH } from './guard.js';

/**
 * D94: a read-only check page for the owner, GET /api/room-ai/status. It says only whether each Vercel setting is
 * present on THIS deployment (found / MISSING), never a value, a length or any part of a key or the access code, and which
 * Vercel environment the deployment runs in. It cannot spend money and calls no provider. It cannot tell whether
 * OpenAI or fal would accept a key (wrong key, no credit): only a real AI preview shows that.
 * D95: `canRedesign` (AI Redesign) needs the same two settings as an AI preview (OpenAI key + access code).
 * D109: so does `canPlanReality` (the AI parts of "Make this design a reality").
 */
export interface StatusEnv {
  readonly OPENAI_API_KEY?: string | undefined;
  readonly FAL_KEY?: string | undefined;
  readonly AI_ACCESS_CODE?: string | undefined;
  readonly VERCEL_ENV?: string | undefined;
}
type Seen = 'found' | 'MISSING';
const seen = (value: string | undefined): Seen => value?.trim() ? 'found' : 'MISSING';

export function statusReport(env: StatusEnv) {
  const openaiKey = seen(env.OPENAI_API_KEY), falKey = seen(env.FAL_KEY), code = env.AI_ACCESS_CODE?.trim() ?? '';
  const accessCode = !code ? 'MISSING' : code.length < MIN_CODE_LENGTH ? `TOO SHORT (use at least ${MIN_CODE_LENGTH} characters)` : 'found';
  const where = env.VERCEL_ENV === 'production' || env.VERCEL_ENV === 'preview' || env.VERCEL_ENV === 'development' ? env.VERCEL_ENV : 'unknown';
  const todo: string[] = [];
  if (openaiKey === 'MISSING') todo.push('Add OPENAI_API_KEY in Vercel Settings > Environment Variables.');
  if (falKey === 'MISSING') todo.push('Add FAL_KEY in Vercel Settings > Environment Variables.');
  if (accessCode !== 'found') todo.push(`Set AI_ACCESS_CODE (at least ${MIN_CODE_LENGTH} characters) in Vercel Settings > Environment Variables.`);
  if (todo.length) todo.push(where === 'preview' ? 'This is a Preview deployment: tick Preview (not only Production) for each variable, or open the Production address.' : 'After saving, open Deployments and Redeploy: a deployment only sees the settings that existed when it was built.');
  const codeOk = accessCode === 'found';
  return { ok: true, deployment: where, openaiKey, falKey, accessCode, canMakeAiPreview: openaiKey === 'found' && codeOk, canRedesign: openaiKey === 'found' && codeOk, canPlanReality: openaiKey === 'found' && codeOk, canTapToSelect: falKey === 'found' && codeOk, todo };
}

export function statusHandler(env: () => StatusEnv): (request: Request) => Response {
  return request => request.method === 'GET'
    ? new Response(JSON.stringify(statusReport(env()), null, 2), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
    : new Response(JSON.stringify({ ok: false, code: 'INVALID_REQUEST' }), { status: 405, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Allow: 'GET' } });
}

const processStatusEnv = (): StatusEnv => {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
  return { OPENAI_API_KEY: env.OPENAI_API_KEY, FAL_KEY: env.FAL_KEY, AI_ACCESS_CODE: env.AI_ACCESS_CODE, VERCEL_ENV: env.VERCEL_ENV };
};
export const deployedStatus = (): ((request: Request) => Response) => statusHandler(processStatusEnv);
