import { deployedPlan } from '../../server/vercel/room-ai/plan.js';

/** D109 Vercel Function POST /api/room-ai/plan ("Make this design a reality", AI test mode). All logic and checks: server/vercel/room-ai/plan.ts. */
const handle = deployedPlan();
export default { fetch: (request: Request): Promise<Response> => handle(request) };
