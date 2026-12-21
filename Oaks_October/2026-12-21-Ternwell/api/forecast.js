import {forecast,diagnostic,scenarios} from '../core.mjs';
export default function handler(req,res){
 if(req.method!=='POST')return res.status(405).json({error:'Use POST'});
 try{const {input,scenario}=typeof req.body==='string'?JSON.parse(req.body):req.body;const base=forecast(input,scenarios.base);const active=forecast(input,scenario);return res.status(200).json({base,active,alerts:diagnostic(base,active)});}
 catch(e){return res.status(400).json({error:e.message});}
}
