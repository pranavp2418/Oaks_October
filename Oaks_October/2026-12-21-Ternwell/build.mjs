import {mkdir,copyFile} from 'node:fs/promises';
await mkdir('public',{recursive:true});
for(const f of ['index.html','style.css','app.js','core.mjs']) await copyFile(f,'public/'+f);
