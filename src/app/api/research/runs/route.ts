import { errorResponse, findRun, listRuns, requireLocalRequest, ResearchError } from '@/lib/research-server.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const headers = { 'Cache-Control': 'no-store' };

export async function GET(request: Request) {
  try {
    requireLocalRequest(request);
    const ids = new URL(request.url).searchParams.getAll('run');
    if (!ids.length) return Response.json({ runs: await listRuns() }, { headers });
    if (ids.length !== 1 || !uuid.test(ids[0])) throw new ResearchError('Use one valid research run ID.', 400);
    const run = await findRun(ids[0].toLowerCase());
    if (!run) throw new ResearchError('The linked BTC assessment is unavailable.', 404);
    return Response.json({ run }, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
