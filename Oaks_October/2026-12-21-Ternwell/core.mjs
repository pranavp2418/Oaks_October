export const WEEKS=13;
export const brands=[
 {id:'arden',name:'Arden & Bay',type:'Home essentials',opening:97500,weeklySales:64500,wholesale:18000,cogs:0.41,ads:10300,payroll:13500,overhead:7500,buffer:35000,payoutLag:1},
 {id:'moss',name:'Mossvale Studio',type:'Personal care',opening:62500,weeklySales:48500,wholesale:13000,cogs:0.32,ads:11000,payroll:9500,overhead:5500,buffer:25000,payoutLag:1},
 {id:'kestrel',name:'Kestrel Pantry',type:'Specialty food',opening:115000,weeklySales:81900,wholesale:32000,cogs:0.52,ads:7500,payroll:18000,overhead:8500,buffer:40000,payoutLag:1}
];
export const scenarios={base:{sales:0,ads:0,lag:0,inventory:0},downside:{sales:-20,ads:15,lag:1,inventory:10},growth:{sales:18,ads:30,lag:0,inventory:20}};
const cents=x=>Math.round(Number(x)*100);
const dollar=x=>x/100;
const int=(x,min,max,name)=>{if(typeof x!=='number'||!Number.isFinite(x)||x<min||x>max)throw Error('Invalid '+name);return x;};
export function seed(brand){
 const b=brands.find(x=>x.id===brand);if(!b)throw Error('Unknown brand');
 const invoices=[{id:'AR-001',week:1,kind:'AR',counterparty:'Wholesale North',amount:b.wholesale},{id:'AR-002',week:4,kind:'AR',counterparty:'Retail Collective',amount:Math.round(b.wholesale*1.7)},{id:'AR-003',week:8,kind:'AR',counterparty:'Market District',amount:Math.round(b.wholesale*2.2)},{id:'AP-001',week:2,kind:'AP',counterparty:'Northline packaging',amount:Math.round(b.weeklySales*.7)},{id:'AP-002',week:4,kind:'AP',counterparty:'Coastal production',amount:Math.round(b.weeklySales*1.75)},{id:'AP-003',week:7,kind:'AP',counterparty:'Warehouse partner',amount:Math.round(b.weeklySales*.7)},{id:'AP-004',week:11,kind:'AP',counterparty:'Coastal production',amount:Math.round(b.weeklySales*1.4)}];
 return {brand:b.id,opening:b.opening,buffer:b.buffer,weeklySales:b.weeklySales,cogs:b.cogs,ads:b.ads,payroll:b.payroll,overhead:b.overhead,payoutLag:b.payoutLag,invoices};
}
export function validate(input,s){
 const d={...input};
 for(const key of ['opening','buffer','weeklySales','ads','payroll','overhead'])int(d[key],0,100000000,key);
 int(d.cogs,0,1,'COGS rate');int(d.payoutLag,0,4,'payout lag');if(!Number.isInteger(d.payoutLag))throw Error('Payout lag must be whole weeks');
 for(const key of ['sales','ads','inventory'])int(s[key],-90,200,key+' scenario');
 int(s.lag,0,4,'additional lag');if(!Number.isInteger(s.lag))throw Error('Lag must be whole weeks');
 if(!Array.isArray(d.invoices)||d.invoices.length>10000)throw Error('Invalid invoice list');
 const ids=new Set();
 for(const i of d.invoices){if(typeof i.id!=='string'||!i.id.trim()||/^[=+@-]|[,\r\n]/.test(i.id)||ids.has(i.id))throw Error('Duplicate or missing invoice ID');ids.add(i.id);if(!['AP','AR'].includes(i.kind))throw Error('Invalid invoice type');if(!Number.isInteger(i.week)||i.week<1||i.week>52)throw Error('Invalid invoice week');int(i.amount,0.01,100000000,'invoice amount');if(typeof i.counterparty!=='string'||!i.counterparty.trim()||/^[=+@-]|[,\r\n]/.test(i.counterparty))throw Error('Counterparty required');}
 return d;
}
export function forecast(input,s=scenarios.base){
 const d=validate(input,s), lag=d.payoutLag+s.lag;
 let cash=cents(d.opening), prePeriod=cents(d.weeklySales)*d.payoutLag, pending=prePeriod, recognized=0, totalReceipts=0, rows=[];
 for(let week=1;week<=WEEKS;week++){
  const sales=cents(d.weeklySales*(1+s.sales/100)*(1+(week>=10?.12:0)));
  const payoutWeek=week-lag;
  // Historical receipts already committed; incremental delay applies only to forecast sales.
  const historical=week<=d.payoutLag?cents(d.weeklySales):0;
  const ecommerce=historical+(payoutWeek>=1?(rows[payoutWeek-1]?.salesCents??sales):0);
  const ar=d.invoices.filter(i=>i.kind==='AR'&&i.week===week).reduce((a,i)=>a+cents(i.amount),0);
  const ap=d.invoices.filter(i=>i.kind==='AP'&&i.week===week).reduce((a,i)=>a+cents(i.amount*(1+s.inventory/100)),0);
  const ads=cents(d.ads*(1+s.ads/100)), payroll=cents(d.payroll), overhead=cents(d.overhead);
  const receipts=ecommerce+ar, outflows=ap+ads+payroll+overhead, net=receipts-outflows, opening=cash;cash+=net;
  pending+=sales-ecommerce;recognized+=sales;totalReceipts+=ecommerce;
  const cogs=Math.round(sales*d.cogs),gross=sales-cogs,profit=gross-ads-payroll-overhead;
  rows.push({week,opening, salesCents:sales,ecommerce,ar,receipts,ap,ads,payroll,overhead,outflows,net,closing:cash,pending,cogs,gross,profit,gap:Math.max(0,cents(d.buffer)-cash)});
 }
 if(pending!==prePeriod+recognized-totalReceipts||pending<0)throw Error('Payout roll-forward failure');
 const min=rows.reduce((a,b)=>a.closing<=b.closing?a:b);
 return {rows,opening:cents(d.opening),buffer:cents(d.buffer),minWeek:min.week,minCash:min.closing,gap:min.gap,closing:cash,pending,receipts:rows.reduce((a,r)=>a+r.receipts,0),outflows:rows.reduce((a,r)=>a+r.outflows,0),sales:recognized,profit:rows.reduce((a,r)=>a+r.profit,0),gross:rows.reduce((a,r)=>a+r.gross,0),checks:{cashRollforward:cash===cents(d.opening)+rows.reduce((a,r)=>a+r.net,0),payoutRollforward:pending===prePeriod+recognized-totalReceipts}, futureInvoices:d.invoices.filter(i=>i.week>13).length};
}
export function diagnostic(base,active){
 const worst=active.rows[active.minWeek-1],same=base.rows[active.minWeek-1];const diffs=[['E-commerce collections',worst.ecommerce-same.ecommerce],['Wholesale collections',worst.ar-same.ar],['Supplier bills',same.ap-worst.ap],['Advertising',same.ads-worst.ads]].sort((a,b)=>a[1]-b[1]);
 const alerts=[];
 if(active.gap>0)alerts.push({severity:'review',title:'Liquidity buffer breach',detail:'Week '+active.minWeek+' ends '+money(active.gap)+' below the configured cash floor.',evidence:'W'+active.minWeek+' closing balance vs cash floor',action:'Review invoice timing and supplier terms before changing payment dates.'});
 if(active.pending>base.pending)alerts.push({severity:'review',title:'Receipts pushed beyond horizon',detail:money(active.pending-base.pending)+' more e-commerce cash remains in transit than baseline.',evidence:'Payout roll-forward, week 13',action:'Verify merchant settlement timing and expected collections.'});
 if(diffs[0][1]<0)alerts.push({severity:'info',title:diffs[0][0]+' is a key headwind',detail:money(-diffs[0][1])+' adverse effect in week '+active.minWeek+'.',evidence:'Baseline versus active week '+active.minWeek,action:'Investigate the relevant assumption and source invoices.'});
 if(!alerts.length)alerts.push({severity:'ok',title:'No cash-floor breach',detail:'All closing balances stay at or above the configured floor.',evidence:'13 weekly closing balances',action:'Keep assumptions and receipts current.'});
 return alerts;
}
export const money=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(dollar(c));
export function forecastCSV(model){
 const header=['Week','Opening cash','Ecommerce cash','AR receipts','AP payments','Advertising','Payroll','Overhead','Total receipts','Total outflows','Net cash','Closing cash','Buffer','Shortfall','Recognized sales','COGS','Gross profit','Operating profit'];
 const rows=model.rows.map((r,i)=>{const n=i+2;return [r.week,i?'=L'+(n-1):dollar(r.opening),dollar(r.ecommerce),dollar(r.ar),dollar(r.ap),dollar(r.ads),dollar(r.payroll),dollar(r.overhead),'=SUM(C'+n+':D'+n+')','=SUM(E'+n+':H'+n+')','=I'+n+'-J'+n,'=B'+n+'+K'+n,dollar(model.buffer),'=MAX(0,M'+n+'-L'+n+')',dollar(r.salesCents),dollar(r.cogs),'=O'+n+'-P'+n,'=Q'+n+'-SUM(F'+n+':H'+n+')'].map(x=>typeof x==='string'&&x.includes(',')?'"'+x+'"':x).join(',');});
 return [header.join(','),...rows].join('\r\n');
}
export function parseInvoices(text){
 const lines=text.trim().split(/\r?\n/);if(lines.shift()?.trim().toLowerCase()!=='id,kind,week,amount,counterparty')throw Error('Expected id,kind,week,amount,counterparty header');
 return lines.filter(Boolean).map(line=>{const p=line.split(',');if(p.length!==5)throw Error('Use five simple comma-separated fields; no embedded commas');return {id:p[0].trim(),kind:p[1].trim().toUpperCase(),week:Number(p[2]),amount:Number(p[3]),counterparty:p[4].trim()};});
}
