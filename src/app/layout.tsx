import type { Metadata } from 'next';
import './globals.css';
import ControlCenterLayout from '@/components/ControlCenterLayout';
export const metadata: Metadata = { title: 'POLYBOT | AI Agent Control Center', description: 'Local portfolio and BTC research workspace. Historical replay, transparent evidence, no live orders.' };
export default function RootLayout({children}:{children:React.ReactNode}) {return <html lang="en"><body><ControlCenterLayout>{children}</ControlCenterLayout></body></html>}
