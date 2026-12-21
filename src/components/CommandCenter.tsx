'use client';
import {useState} from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {usePathname, useRouter} from 'next/navigation';
import PortfolioHub from '@/components/PortfolioHub';
import BtcWorkspace from './BtcWorkspace';
import DeskCheckpoint from './DeskCheckpoint';
const HolographicScene = dynamic(() => import('./HolographicScene'), {ssr: false});
const modules=[['/','Command Deck','◈'],['/portfolio','Portfolio Research','▤'],['/agents','Agent Management','◉'],['/btc','BTC Analysis','⌁'],['/backtesting','Backtesting','↺'],['/simulated-trading','Simulated Trading','◇']];
export default function CommandCenter({children}: {children: React.ReactNode}){
 const pathname=usePathname(),router=useRouter();
 const [lowGraphics,setLowGraphics]=useState(true);
 const enter=()=>router.push('/portfolio');
 const title=modules.find(([href])=>href===pathname)?.[1] || 'Control Center';
 return <main className="command-center">
  <aside className="sidebar"><div className="brand">POLYBOT <small>AI AGENT CONTROL CENTER</small></div>
   <nav aria-label="Command modules">{modules.map(([href,name,symbol])=><Link key={href} href={href} className={pathname===href?'active':''} aria-current={pathname===href?'page':undefined}><span className="symbol">{symbol}</span>{name}</Link>)}</nav>
   <div className="side-note">Private research workspace.<br/>Portfolio records stay separate from BTC research runs. Live orders are disabled.</div>
  </aside>
  <section className="workspace"><header className="workspace-top"><div><div className="eyebrow">PERSONAL INTELLIGENCE SYSTEM</div><h1>{title}</h1></div><span className="demo-tag">PRIVATE WORKSPACE · LIVE ORDERS OFF</span></header>
   <div hidden={pathname!=='/portfolio'}><PortfolioHub onExit={()=>router.push('/')}/></div>
   <div hidden={pathname!=='/btc'}><BtcWorkspace/></div>
   {pathname==='/'&&<>
    <DeskCheckpoint/>
    <div className="module-overview">
     <Link href="/portfolio"><strong>Portfolio Research</strong><span>Manual records and cash flow scenarios</span></Link>
     <Link href="/btc"><strong>BTC Analysis</strong><span>Saved snapshots and historical replay</span></Link>
     <Link href="/agents"><strong>Agent Management</strong><span>Research team runs and history</span></Link>
    </div>
    <section className={lowGraphics?undefined:'hero'} aria-label="Portfolio room">
     {!lowGraphics&&<><div className="eyebrow">3D CITY / SELECT A BUILDING</div><HolographicScene onEnter={enter}/></>}
     <div className={lowGraphics?'workspace-actions':'hero-controls'}>
      <button className="primary" onClick={enter}>Enter portfolio room</button>
      <button className="secondary" onClick={()=>setLowGraphics(value=>!value)}>{lowGraphics?'Enable 3D city':'Low-graphics mode'}</button>
     </div>
    </section>
   </>}
   {children}
  </section>
 </main>;
}
