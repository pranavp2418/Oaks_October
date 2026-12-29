import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createCatalog,assignBuildings,findProjects} from '../src/city-model.js';
import {archiveCard,archiveDetails} from '../src/archive-view.js';
const read=name=>JSON.parse(fs.readFileSync(new URL('../public/'+name,import.meta.url)));
const daily=read('projects.json'),featured=read('featured-projects.json');
const all=assignBuildings(createCatalog(daily,featured)),prior=assignBuildings(createCatalog(daily.filter(p=>p.slug!=='ironweave'),featured));
test('IRONWEAVE is listed once, with actual cover, demo and source links',()=>{
 const matches=daily.filter(p=>p.slug==='ironweave');assert.equal(matches.length,1);
 const p=matches[0];assert.equal(p.live,'https://ironweave-robotics-twin.vercel.app/');
 assert.equal(p.source,'https://github.com/pranavp2418/ironweave-robotics-twin');
 assert.equal(p.city.district,'industry');assert.ok(fs.existsSync(new URL('../public'+p.cover,import.meta.url)));
 assert.match(p.details,/58 orders versus 35/);assert.match(p.details,/simulation/);
 for(const html of [archiveCard(p),archiveDetails(p)]){assert.ok(html.includes(p.live));assert.ok(html.includes(p.source));assert.ok(html.includes(p.cover));}
 assert.equal(findProjects('IRONWEAVE',all)[0].slug,'ironweave');
 const studio=fs.readFileSync(new URL('../src/studio.js',import.meta.url),'utf8');assert.match(studio,/const projectRank=\['craftsmanai','ironweave'/);
});
test('Existing map lots and project entries are preserved',()=>{
 assert.equal(all.length,prior.length+1);
 for(const p of prior){const next=all.find(q=>q.slug===p.slug);assert.ok(next);assert.deepEqual([next.x,next.z,next.archetype],[p.x,p.z,p.archetype]);}
});
