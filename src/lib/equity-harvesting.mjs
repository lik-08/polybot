// Offline, paper-only equity research. Input observations must be chronological within each session.
export function compareEquityStrategies(sessions, options = {}) {
  const { initialCash = 1000, costBps = 10, rally = 0.03, pullback = 0.01, maxWait = 3, trim = 0.25 } = options;
  if (!Array.isArray(sessions) || sessions.length < 2 || !Number.isFinite(initialCash) || initialCash <= 0 ||
      !Number.isFinite(costBps) || costBps < 0 || costBps >= 10000 ||
      ![rally,pullback,trim].every(x => Number.isFinite(x) && x > 0 && x < 1) ||
      !Number.isInteger(maxWait) || maxWait < 1) throw new Error('Invalid research inputs');
  const fields = ['openSignal','morningFill','lateSignal','lateFill','close'];
  for (let i=0;i<sessions.length;i++) {
    const s=sessions[i];
    if (!s || typeof s.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s.date) ||
      (i && s.date <= sessions[i-1].date) || !fields.every(k=>Number.isFinite(s[k]) && s[k]>0))
      throw new Error('Require ordered, complete, positive session observations');
  }
  const rate=costBps/10000;
  const run=(strategy)=>{
    let cash=initialCash, shares=0, peak=initialCash, maxDrawdown=0, fees=0, sale=null;
    const fills=[], equity=[];
    const buy=(s,price)=>{
      if(cash<=1e-9)return;
      const quantity=cash/(price*(1+rate)), fee=quantity*price*rate;
      shares+=quantity; cash=0; fees+=fee;
      fills.push({date:s.date,side:'BUY',quantity,price,fee});
    };
    const sell=(s,price,fraction)=>{
      const quantity=shares*fraction;
      if(quantity<=1e-9)return;
      const fee=quantity*price*rate;
      cash+=quantity*price-fee;shares-=quantity;fees+=fee;
      fills.push({date:s.date,side:'SELL',quantity,price,fee});
    };
    for(let i=0;i<sessions.length;i++){
      const s=sessions[i];
      if(i===0) buy(s,s.morningFill);
      else if(strategy==='overnight') buy(s,s.morningFill);
      else if(strategy==='harvest' && sale &&
        (s.openSignal<=sale.price*(1-pullback) || i-sale.index>=maxWait)){
        buy(s,s.morningFill);sale=null;
      }
      if(strategy==='overnight' && i<sessions.length-1) sell(s,s.lateFill,1);
      if(strategy==='harvest' && !sale && i<sessions.length-1 &&
        s.lateSignal/s.openSignal-1>=rally){
        sell(s,s.lateFill,trim);sale={price:s.lateFill,index:i};
      }
      const value=cash+shares*s.close;
      peak=Math.max(peak,value);maxDrawdown=Math.max(maxDrawdown,1-value/peak);
      equity.push({date:s.date,value,cash,shares});
    }
    return {strategy,finalValue:equity.at(-1).value,returnPct:(equity.at(-1).value/initialCash-1)*100,
      maxDrawdownPct:maxDrawdown*100,fees,tradeCount:fills.length,fills,equity};
  };
  return {mode:'PAPER_ONLY',realOrdersEnabled:false, assumptions:{initialCash,costBps,rally,pullback,maxWait,trim},
    results:['hold','harvest','overnight'].map(run)};
}
