'use client';
import {useState} from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {usePathname, useRouter} from 'next/navigation';
import PortfolioHub from '@/components/PortfolioHub';
import BtcWorkspace from './BtcWorkspace';
const HolographicScene = dynamic(() => import('./HolographicScene'), {ssr: false});
const modules=[['/','Command Deck','◈'],['/portfolio','Portfolio Research','▤'],['/agents','Agent Management','◉'],['/btc','BTC Analysis','⌁'],['/backtesting','Backtesting','↺'],['/simulated-trading','Simulated Trading','◇']];
export default function CommandCenter({children}: {children: React.ReactNode}){
 const pathname=usePathname(),router=useRouter();
 const [lowGraphics,setLowGraphics]=useState(false);
 const enter=()=>router.push('/portfolio');
 const title=modules.find(([href])=>href===pathname)?.[1] || 'Control Center';
 return <main className="command-center">
  <aside className="sidebar"><div className="brand">POLYBOT <small>AI AGENT CONTROL CENTER</small></div>
   <nav aria-label="Command modules">{modules.map(([href,name,symbol])=><Link key={href} href={href} className={pathname===href?'active':''} aria-current={pathname===href?'page':undefined}><span className="symbol">{symbol}</span>{name}</Link>)}</nav>
   <div className="side-note">Local research workspace.<br/>Portfolio records stay separate from BTC research runs. Live orders are disabled.</div>
  </aside>
  <section className="workspace"><header className="workspace-top"><div><div className="eyebrow">PERSONAL INTELLIGENCE SYSTEM / LOCAL WORKSPACE</div><h1>{title}</h1></div><span className="demo-tag">LOCAL ONLY · LIVE ORDERS OFF</span></header>
   <div hidden={pathname!=='/portfolio'}><PortfolioHub onExit={()=>router.push('/')}/></div>
   <div hidden={pathname!=='/btc'}><BtcWorkspace/></div>
   {pathname==='/'&&<><div className="module-overview"><Link href="/portfolio"><strong>Portfolio Research</strong><span>Manual records + reconciliation</span></Link><Link href="/btc"><strong>BTC Analysis</strong><span>Saved snapshots + historical replay</span></Link><Link href="/agents"><strong>Agent Management</strong><span>Research history · orchestration planned</span></Link></div><section className="hero"><div className="eyebrow">3D CITY / SELECT A BUILDING</div>
    {!lowGraphics?<HolographicScene onEnter={enter}/>:<div className="low-detail">Low-graphics mode enabled. Open the portfolio room from the button below.</div>}
    <div className="hero-controls"><button className="primary" onClick={enter}>Enter portfolio room</button><button className="secondary" onClick={()=>setLowGraphics(value=>!value)}>{lowGraphics?'Enable 3D city':'Low-graphics mode'}</button></div>
   </section><div className="tiles"><div><span>01</span><strong>Existing work, connected</strong><p>Original portfolio modes and BTC research engine preserved.</p></div><div><span>02</span><strong>Evidence before action</strong><p>Every saved assessment records its input, clock and strategy version.</p></div><div><span>03</span><strong>One workspace, five modules</strong><p>Backtesting and simulated execution have dedicated, clearly scoped workspaces.</p></div></div></>}
   {children}
  </section>
 </main>;
}
