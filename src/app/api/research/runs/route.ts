import {requireLocalRequest, listRuns, errorResponse} from '@/lib/research-server.mjs';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    requireLocalRequest(request);
    return Response.json({runs: await listRuns()}, {headers: {'Cache-Control': 'no-store'}});
  } catch (error) { return errorResponse(error); }
}
