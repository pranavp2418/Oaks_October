import {analyze,append} from '../core.mjs';
export default function handler(req,res){
 if(req.method!=='POST')return res.status(405).json({error:'Use POST'});
 try{const {workspace,command}=typeof req.body==='string'?JSON.parse(req.body):req.body;const next=command?append(workspace,command):workspace;return res.status(200).json({workspace:next,analysis:analyze(next)});}
 catch(e){return res.status(400).json({error:e.message});}
}
