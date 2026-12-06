import { deployedStatus } from '../../server/vercel/room-ai/status.js';

/** D94 Vercel Function GET /api/room-ai/status: which AI settings this deployment has (found / MISSING). Never a value. */
const handle = deployedStatus();
export default { fetch: (request: Request): Response => handle(request) };
