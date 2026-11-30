'use client';
import dynamic from 'next/dynamic';
import {usePathname} from 'next/navigation';
const CommandCenter = dynamic(() => import('./CommandCenter'), {ssr: false, loading: () => <main className="loading">Opening Control Center…</main>});
export default function ControlCenterLayout({children}: {children: React.ReactNode}) {
  const pathname = usePathname();
  if (pathname === '/manual-ledger-format') return children;
  return <CommandCenter>{children}</CommandCenter>;
}
