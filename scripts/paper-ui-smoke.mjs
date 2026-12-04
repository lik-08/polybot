import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { access, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
if (process.argv[2] !== '--disposable' || !process.env.POLYBOT_BROWSER_QA_DEPS) {
  throw Error('Use --disposable in a test-only checkout and set POLYBOT_BROWSER_QA_DEPS to the browser tools directory.');
}
try {
  await access('.local');
  throw Error('This checkout already has .local data. Use a fresh test-only checkout.');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
await access('.next/BUILD_ID');
const deps = createRequire(resolve(process.env.POLYBOT_BROWSER_QA_DEPS,'package.json'));
const { chromium } = deps('playwright-core');
const localChromium = (await import(pathToFileURL(deps.resolve('@sparticuz/chromium')).href)).default;

const port = 3188;
const base = 'http://127.0.0.1:' + port;
const cwd = pathToFileURL(process.cwd()+'/');
const exec = await localChromium.executablePath();
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
  cwd, stdio: ['ignore','inherit','inherit'],
  env: {...process.env, NEXT_TELEMETRY_DISABLED:'1', POLYBOT_ACCESS_MODE:'local'}
});
const demo = JSON.parse(await readFile(new URL('src/lib/btc-demo.json', cwd), 'utf8'));
demo.recentCandles = demo.recentCandles.map(bar => ({
  ...bar, open: bar.close + (bar.time % 120 === 0 ? -1 : 1), high:bar.close+2, low:bar.close-2,
}));
const heading = (p, name) => p.getByRole('heading',{name,exact:true});
const button = (p, name) => p.getByRole('button',{name,exact:true});
const wait = l => l.waitFor({state:'visible',timeout:7000});
const assertFits = async p => {
  const {viewport, actual} = await p.evaluate(() => ({viewport:document.documentElement.clientWidth,actual:document.documentElement.scrollWidth}));
  assert(actual <= viewport + 1, 'Page overflows viewport: ' + actual + ' > ' + viewport);
};
try {
  for(let i=0;i<100;i++){
    try { if((await fetch(base+'/api/research/runs')).ok)break; } catch {}
    if(i===99)throw Error('App startup timed out');
    await delay(100);
  }
  for (const [label, width, height, hasTouch] of [['desktop',1366,850,false],['phone',390,844,true]]) {
    const browser = await chromium.launch({executablePath:exec,args:localChromium.args.filter(arg => !/web-security|IsolateOrigins|insecure-content|SharedArrayBuffer/.test(arg)),headless:true});
    try {
      const context = await browser.newContext({viewport:{width,height},hasTouch,acceptDownloads:true});
      const p=await context.newPage();
      p.setDefaultTimeout(7000);
      console.log('Checking '+label);
      const errors=[],writes=[];
      p.on('pageerror', e => errors.push(e.message));
      p.on('request',r=>{if(r.method()==='POST')writes.push(new URL(r.url()).pathname);});
      await p.route('**/*',route=> {
        const url=new URL(route.request().url());
        return url.origin===base ? route.continue():route.abort();
      });
      await p.goto(base+'/btc');
      await wait(heading(p,'Saved snapshot'));
      await assertFits(p);
      const field=p.getByRole('textbox',{name:'Snapshot JSON',exact:true});
      await field.fill('{invalid');
      await button(p,'Assess snapshot').click();
      await wait(p.getByText(/Invalid JSON/));
      if(hasTouch){
        await p.getByLabel('Open snapshot JSON',{exact:true}).setInputFiles({
          name:'synthetic-btc.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(demo)),
        });
        await wait(p.getByRole('region',{name:'BTC snapshot chart'}));
        await p.getByLabel('Evaluation clock').selectOption('replay');
      } else {
        await button(p,'Load synthetic example').click();
        await field.fill(JSON.stringify(demo));
      }
      await p.getByLabel('Source label',{exact:true}).fill('Synthetic UI '+label);
      const chart=p.getByRole('region',{name:'BTC snapshot chart'});
      await wait(chart.getByRole('img',{name:/BTC candlesticks/}));
      const slider=chart.getByRole('slider',{name:'Inspect candle'});
      const last=await slider.getAttribute('aria-valuetext');
      await slider.press('ArrowLeft');
      assert.notEqual(await slider.getAttribute('aria-valuetext'),last);
      const image=chart.getByRole('img',{name:/BTC candlesticks/});
      if(hasTouch) await image.tap({position:{x:3,y:29}}); else await image.hover({position:{x:3,y:29}});
      assert.equal(await slider.inputValue(),'0');
      for(const tf of ['5m','15m','1m']){
        const toggle=button(chart,tf);
        await toggle.click();
        assert.equal(await toggle.getAttribute('aria-pressed'),'true');
      }
      await button(p,'Assess snapshot').click();
      await wait(heading(p,'Paper candidate'));
      let result=p.getByRole('region',{name:'Assessment result'});
      await wait(result.getByText('Break-even win rate after modeled costs',{exact:true}));
      await wait(result.getByText('Modeled cost for 1 paper contract',{exact:true}));
      await wait(result.getByText('Time left at evaluation',{exact:true}));
      await wait(result.getByText(/Conservative model estimate:/).first());
      await assertFits(p);
      await button(result,'Pass').click();
      await wait(result.getByText('Passed on this paper candidate. Nothing submitted.'));
      assert.equal(await result.getByRole('link',{name:'Accept for paper simulation'}).count(),0);
      await button(result,'Review again').click();
      const link=result.getByRole('link',{name:'Accept for paper simulation'});
      const runId=new URL(await link.getAttribute('href'),base).searchParams.get('run');
      assert(runId);
      await p.getByLabel('Evaluation clock').selectOption('current');
      await button(p,'Assess snapshot').click();
      await wait(heading(p,'Data check failed'));
      assert.equal(await p.getByRole('link',{name:'Accept for paper simulation'}).count(),0);
      await button(p,'Refresh history').click();
      let row=p.getByRole('row').filter({hasText:'Synthetic UI '+label}).filter({hasText:'PAPER_CANDIDATE'});
      await wait(row);
      await row.getByRole('button',{name:/Inspect run/}).click();
      await p.getByRole('link',{name:'Accept for paper simulation'}).click();
      await wait(heading(p,'Settlement scenario'));
      await p.waitForFunction(id=>Array.from(document.querySelectorAll('select')).some(x=>x.value===id),runId);
      await p.getByLabel('Opening BRTI average (USD)',{exact:true}).fill('75000');
      await p.getByLabel('Closing BRTI average (USD)',{exact:true}).fill('75100');
      await button(p,'Calculate paper settlement').click();
      await wait(heading(p,'Paper settlement result'));
      await wait(p.getByText('UP settled.',{exact:true}));
      assert.equal(await button(p,'Calculate paper settlement').isEnabled(),false);
      const [dl]=await Promise.all([p.waitForEvent('download'),button(p,'Export settlement report').click()]);
      const report=JSON.parse(await readFile(await dl.path(),'utf8'));
      assert.equal(report.runId,runId);
      assert.equal(report.ordersEnabled,false);
      assert.equal(report.verifiedOutcome,false);
      await p.reload();
      await button(p,'Refresh settlement history').click();
      await wait(p.getByRole('row').filter({hasText:'Synthetic UI '+label}));
      await assertFits(p);
      assert.deepEqual(errors,[]);
      assert.deepEqual(writes,['/api/research/btc','/api/research/btc','/api/research/simulations']);
      console.log('PASS '+label+' '+width+'px: open, chart/keyboard/pointer, candidate/pass, stale skip, history, simulation, export, reload, no order requests or browser errors');
    } finally { await browser.close(); }
  }
} finally {
  server.kill();
}
