export const asOf='2026-12-21';
const cents=x=>Math.round(Number(x)*100);
const day=d=>{if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d))throw Error('Invalid ISO date');const t=Date.parse(d+'T00:00:00Z');if(!Number.isFinite(t)||new Date(t).toISOString().slice(0,10)!==d)throw Error('Invalid ISO date');return t/86400000;};
const date=d=>new Date(d*86400000).toISOString().slice(0,10);
const norm=s=>String(s??'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'');
const amount=x=>{if(typeof x!=='number'||!Number.isFinite(x)||x<=0||x>100000000)throw Error('Invalid amount');return cents(x);};
export const brands=[{id:'arden',name:'Arden & Bay',cash:97500,buffer:35000},{id:'moss',name:'Mossvale Studio',cash:62500,buffer:25000},{id:'kestrel',name:'Kestrel Pantry',cash:115000,buffer:40000}];
export function seed(brand='arden'){
 const b=brands.find(x=>x.id===brand);if(!b)throw Error('Unknown workspace');const factor=brand==='moss'?.72:brand==='kestrel'?1.23:1;
 const rows=[['AP-101','AP','Northline Packaging','NP-587','2026-12-12','2026-12-24',12500,'USD'],['AP-102','AP','Coastal Production','CP-428','2026-11-10','2026-12-18',24800,'USD'],['AP-103','AP','Warehouse Partners','WH-69','2026-11-01','2026-12-10',9350,'USD'],['AP-104','AP','Northline Packaging','NP-587','2026-12-12','2026-12-24',12500,'USD'],['AP-105','AP','Parcel Union','PU-211','2026-11-15','2026-12-22',6900,'USD'],['AP-106','AP','Coastal Production','CP-429','2026-12-15','2026-12-29',39800,'USD'],['AP-107','AP','Studio Print','SP-117','2026-12-15','2026-12-28',4850,'USD'],['AR-201','AR','Retail Collective','RC-104','2026-11-01','2026-12-03',16500,'USD'],['AR-202','AR','Market District','MD-302','2026-12-04','2027-01-02',28400,'USD'],['AR-203','AR','Wholesale North','WN-047','2026-12-02','2026-12-23',24200,'USD'],['AR-204','AR','City Market','CM-103','2026-10-09','2026-11-10',7800,'USD'],['AR-205','AR','Wholesale North','WN-048','2026-12-03','2026-12-24',24200,'USD']];
 const invoices=rows.map(([id,kind,party,ref,issued,due,amt,currency])=>({id,kind,party,ref,issued,due,amount:Math.round(amt*factor),currency}));
 const tx=[['TX-001','AP','Coastal Production','CP-428','2026-12-18',24800,'USD'],['TX-002','AP','Warehouse Partners','WH-69','2026-12-10',9350,'USD'],['TX-003','AR','Retail Collective','RC-104','2026-12-04',16500,'USD'],['TX-004','AR','Wholesale North','','2026-12-20',24200,'USD'],['TX-005','AP','Parcel Union','PU-211','2026-12-20',6500,'USD'],['TX-006','AR','Unknown','','2026-12-19',3400,'USD']];
 const transactions=tx.map(([id,kind,party,ref,posted,amt,currency])=>({id,kind,party,ref,posted,amount:Math.round(amt*factor),currency}));
 return {version:1,brand,asOf,cash:b.cash,buffer:b.buffer,invoices,transactions,events:[]};
}
export function validate(w){
 if(!w||w.version!==1||!Array.isArray(w.invoices)||!Array.isArray(w.transactions)||!Array.isArray(w.events))throw Error('Invalid workspace schema');
 day(w.asOf);for(const k of ['cash','buffer'])if(!Number.isFinite(w[k])||w[k]<0||w[k]>1e9)throw Error('Invalid '+k);
 if(w.invoices.length>5000||w.transactions.length>5000||w.events.length>10000)throw Error('Workspace too large');
 const ids=new Set();for(const r of [...w.invoices,...w.transactions]){if(typeof r.id!=='string'||!r.id||ids.has(r.id))throw Error('Duplicate record ID');ids.add(r.id);if(!['AP','AR'].includes(r.kind)||r.currency!=='USD'||typeof r.party!=='string'||!r.party.trim())throw Error('Invalid direction/currency/party');amount(r.amount);if('due'in r){if(day(r.due)<day(r.issued))throw Error('Due date before invoice date');if(day(r.issued)>day(w.asOf))throw Error('Future invoice date');if(!norm(r.ref))throw Error('Invoice reference required');}else if(day(r.posted)>day(w.asOf))throw Error('Future bank date');}
 return w;
}
function duplicates(invoices){const groups=new Map();for(const i of invoices){const k=[i.kind,norm(i.party),norm(i.ref),i.currency].join('|');if(!groups.has(k))groups.set(k,[]);groups.get(k).push(i.id);}return [...groups.values()].filter(x=>x.length>1);}
function replay(w){
 const pairs=new Map(),used=new Set(),holds=new Set(),approved=new Set(),voided=new Set(),seen=new Set();
 const inv=new Map(w.invoices.map(i=>[i.id,i])),tx=new Map(w.transactions.map(t=>[t.id,t]));
 for(let n=0;n<w.events.length;n++){const e=w.events[n];if(e.rev!==n+1||!e.id||seen.has(e.id)||!e.note?.trim())throw Error('Invalid audit sequence');seen.add(e.id);
  if(e.action==='match'){const i=inv.get(e.invoice),t=tx.get(e.tx);if(!i||!t||pairs.has(i.id)||used.has(t.id)||voided.has(i.id)||duplicates(w.invoices.filter(x=>!voided.has(x.id))).flat().includes(i.id)||i.kind!==t.kind||i.currency!==t.currency||amount(i.amount)!==amount(t.amount))throw Error('Match violates one-to-one or exact-amount constraint');pairs.set(i.id,t.id);used.add(t.id);holds.delete(i.id);approved.delete(i.id);}
  else if(e.action==='hold'){if(!inv.has(e.invoice)||pairs.has(e.invoice)||voided.has(e.invoice))throw Error('Cannot hold this invoice');holds.add(e.invoice);approved.delete(e.invoice);}
  else if(e.action==='release'){if(!holds.has(e.invoice))throw Error('Not held');holds.delete(e.invoice);}
  else if(e.action==='void'){const i=inv.get(e.invoice);if(!i||pairs.has(i.id)||voided.has(i.id)||!duplicates(w.invoices.filter(x=>!voided.has(x.id))).flat().includes(i.id))throw Error('Only an unresolved duplicate can be voided');voided.add(i.id);approved.delete(i.id);holds.delete(i.id);}
  else if(e.action==='approve'){const i=inv.get(e.invoice);if(!i||i.kind!=='AP'||pairs.has(i.id)||holds.has(i.id)||voided.has(i.id)||approved.has(i.id))throw Error('Invoice not eligible');const dup=duplicates(w.invoices.filter(i=>!voided.has(i.id))).flat();if(dup.includes(i.id))throw Error('Duplicate must be resolved first');const remaining=cents(w.cash)-cents(w.buffer)-[...approved].reduce((s,id)=>s+amount(inv.get(id).amount),0);if(amount(i.amount)>Math.max(0,remaining))throw Error('Cash-floor guard blocks approval');approved.add(i.id);}
  else if(e.action==='revoke'){if(!approved.has(e.invoice))throw Error('Not approved');approved.delete(e.invoice);}
  else throw Error('Unknown journal action');
 }return {pairs,used,holds,approved,voided};
}
export function analyze(w){
 validate(w);const state=replay(w);
 const duplicateGroups=duplicates(w.invoices.filter(i=>!state.voided.has(i.id))),dup=new Set(duplicateGroups.flat());
 const buckets={AP:{current:0,'1–30':0,'31–60':0,'61+':0},AR:{current:0,'1–30':0,'31–60':0,'61+':0}};
 const open=w.invoices.filter(i=>!state.pairs.has(i.id)&&!state.voided.has(i.id)),today=day(w.asOf);
 const eligibleTx=w.transactions.filter(t=>!state.used.has(t.id)),candidates=[];
 for(const t of eligibleTx){const exact=open.filter(i=>!dup.has(i.id)&&!state.holds.has(i.id)&&i.kind===t.kind&&i.currency===t.currency&&amount(i.amount)===amount(t.amount)&&norm(i.party)===norm(t.party)&&day(t.posted)>=day(i.issued)&&Math.abs(day(t.posted)-day(i.due))<=30);
 const ref=exact.filter(i=>norm(t.ref)&&norm(i.ref)===norm(t.ref));const list=ref.length?ref:exact;
 candidates.push({tx:t.id,ids:list.map(i=>i.id),status:list.length===1&&ref.length===1?'suggested':list.length?'review':'unmatched',reason:list.length===1&&ref.length===1?'Exact amount, payee, reference, currency and date window':list.length?'Reference absent/conflicting or multiple candidates':'No exact supported invoice; investigate partial or unrelated transfer'});
 }
 // A candidate cannot be confidently suggested for two transactions.
 const counts={};for(const c of candidates)for(const id of c.ids)counts[id]=(counts[id]||0)+1;
 for(const c of candidates)if(c.status==='suggested'&&counts[c.ids[0]]>1){c.status='review';c.reason='Competing bank transactions for one invoice';}
 for(const i of open){if(dup.has(i.id))continue;const overdue=today-day(i.due);const bucket=overdue<=0?'current':overdue<=30?'1–30':overdue<=60?'31–60':'61+';buckets[i.kind][bucket]+=amount(i.amount);}
 const status=i=>state.voided.has(i.id)?'voided':state.pairs.has(i.id)?'reconciled':dup.has(i.id)?'duplicate':state.holds.has(i.id)?'held':state.approved.has(i.id)?'approved':'open';
 const invoices=w.invoices.map(i=>({...i,status:status(i),daysOverdue:Math.max(0,today-day(i.due)),matchedTx:state.pairs.get(i.id)||null}));
 const reserved=[...state.approved].reduce((s,id)=>s+amount(w.invoices.find(i=>i.id===id).amount),0);
 // Queue is a cash-constrained simulation, not a real payment instruction.
 let spendable=Math.max(0,cents(w.cash)-cents(w.buffer)-reserved);
 const plan=invoices.filter(i=>i.kind==='AP'&&i.status==='open').sort((a,b)=>day(a.due)-day(b.due)||a.id.localeCompare(b.id)).map(i=>{const eligible=amount(i.amount)<=spendable;if(eligible)spendable-=amount(i.amount);return {id:i.id,amount:amount(i.amount),due:i.due,eligible,reason:eligible?'Fits cash floor after earlier obligations':'Insufficient capacity; review terms'};});
 return {invoices,candidates,duplicateGroups,buckets,matched:state.pairs.size,reserved,cash:cents(w.cash),buffer:cents(w.buffer),available:Math.max(0,cents(w.cash)-cents(w.buffer)-reserved),plan,rev:w.events.length,unmatched:eligibleTx.length,excludedDuplicateValue:open.filter(i=>dup.has(i.id)).reduce((s,i)=>s+amount(i.amount),0),checks:{oneToOne:state.pairs.size===state.used.size,cashFloor:cents(w.cash)-reserved>=cents(w.buffer)||reserved===0}};
}
export function append(w,cmd){
 validate(w);if(cmd.expectedRev!==w.events.length)throw Error('Stale revision; refresh and retry');
 const note=String(cmd.note??'').trim();if(!note)throw Error('A review note is required');
 const event={id:'EV-'+(w.events.length+1),rev:w.events.length+1,action:cmd.action,invoice:cmd.invoice,tx:cmd.tx??null,note,at:new Date().toISOString()};
 const next={...w,events:[...w.events,event]};analyze(next);return next;
}
export const money=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(c/100);
const safe=x=>{let s=String(x??'');if(/^[=+@-]/.test(s)&&typeof x!=='number')s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
export function auditCSV(w){return ['revision,event,action,invoice,transaction,note,time',...w.events.map(e=>[e.rev,e.id,e.action,e.invoice,e.tx,e.note,e.at].map(safe).join(','))].join('\r\n');}
export function agingCSV(w){const a=analyze(w);return ['id,direction,party,reference,due,amount,status,days_overdue',...a.invoices.map(i=>[i.id,i.kind,i.party,i.ref,i.due,i.amount,i.status,i.daysOverdue].map(safe).join(','))].join('\r\n');}
