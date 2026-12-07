import { deployedDesign } from '../../server/vercel/room-ai/design.js';

/** D95 Vercel Function POST /api/room-ai/design (AI Redesign, AI test mode). All logic and checks: server/vercel/room-ai/design.ts. */
const handle = deployedDesign();
export default { fetch: (request: Request): Promise<Response> => handle(request) };
