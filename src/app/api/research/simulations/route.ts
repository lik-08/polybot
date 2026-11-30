import exampleSnapshot from '@/lib/btc-demo.json';
import { errorResponse, handleResearch, requireLocalRequest } from '@/lib/research-server.mjs';
import { createSimulation, listSimulations } from '@/lib/simulated-trading-server.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    requireLocalRequest(request);
    return Response.json({ runs: await listSimulations() }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return errorResponse(error);
  }
}

export const POST = (request: Request) => handleResearch(
  request,
  async (input: unknown) => ({ simulation: await createSimulation(input, { exampleSnapshot }) }),
);
