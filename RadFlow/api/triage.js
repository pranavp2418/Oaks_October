import {safePayload,verifyDraft,FAULTS} from '../engine.mjs';
export default async function handler(req,res){
 if(req.method!=='POST')return res.status(405).json({error:'POST only'});
 let code;try{const b=typeof req.body==='string'?JSON.parse(req.body):req.body;if(!b||Object.keys(b).length!==1||typeof b.code!=='string')throw Error();code=b.code;safePayload(code);}catch{return res.status(400).json({error:'Only one approved synthetic scenario code is accepted. No identifiers or free text.'});}
 const f=FAULTS[code],base={scenario:code,configuration:f.rule,team:f.team,reviewRequired:true,summary:f.evidence,action:f.fix,mode:'Deterministic runbook',warning:'Human review required. No live clinical changes.'};
 if(!process.env.OPENAI_API_KEY)return res.status(200).json({...base,warning:'No LLM key configured; using evidence-based runbook. Human review required.'});
 try{const payload=safePayload(code);const r=await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+process.env.OPENAI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({model:process.env.OPENAI_MODEL||'gpt-4o-mini',response_format:{type:'json_object'},messages:[{role:'system',content:'Classify only the supplied synthetic operational fault. Return JSON with scenario, configuration, team, reviewRequired true, summary, action. Use exact allowed codes and team. Do not introduce clinical advice, identifiers or invented evidence.'},{role:'user',content:JSON.stringify(payload)}]}),signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error(); const j=await r.json(),draft=JSON.parse(j.choices[0].message.content);if(!verifyDraft(draft,code))throw Error();
 // Never use free-form generated instructions for actions. Retain verified runbook.
 return res.status(200).json({...base,mode:'LLM-assisted classification',warning:'Model category matched the allowlisted evidence; remediation remains deterministic and requires review.'});
 }catch{return res.status(200).json({...base,warning:'Model unavailable or unverified output rejected; safe runbook fallback. Human review required.'});}
}
