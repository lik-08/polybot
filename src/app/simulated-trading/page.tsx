import SimulatedTradingWorkspace from '@/components/SimulatedTradingWorkspace';

export default async function Page({ searchParams }: {
  searchParams: Promise<{ run?: string | string[] }>;
}) {
  const { run } = await searchParams;
  const runId = typeof run === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(run)
    ? run.toLowerCase() : '';

  return <SimulatedTradingWorkspace key={runId} initialRunId={runId}/>;
}
