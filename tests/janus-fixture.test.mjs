import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import {fixturePlan,storedPlan,readPreference,decisionCard} from '../janus-runtime/fixture.mjs';
import {emptyPlan} from '../janus-runtime/workspace-model.mjs';
import {initial,actions,transition,workflowStages} from '../janus-runtime/model.mjs';
test('fixture storage excludes text, tasks, counters and extra authority',()=>{
 const p={...emptyPlan(),title:'secret',tasks:[{title:'secret'}],approval:true,revision:999};
 const stored=storedPlan(p);assert.deepEqual(Object.keys(stored).sort(),['order','schema','workflow']);assert.ok(!JSON.stringify(stored).includes('secret'));
 assert.equal(fixturePlan(stored).revision,1);
 for(const value of [null,{}, {...stored,schema:2},{...stored,order:['plan']},{...stored,workflow:'execute'}])assert.throws(()=>fixturePlan(value));
 for(const raw of ['bad','{}','x'.repeat(4097)])assert.ok(readPreference({getItem:()=>raw},'key').notice);
 assert.ok(readPreference({getItem(){throw Error();}},'key').notice);
 assert.ok(readPreference({getItem:()=>'{"canvas":"bad","pane":1}'},'key',true).notice);
});
test('card holds after complete simulation and binds selected context',()=>{
 for(const mode of ['install','upgrade']) {let s=initial(mode);for(let index=0;index<workflowStages(mode).length;index++)for(const [a] of actions)s=transition(s,a);const c=decisionCard(mode,s.stage);assert.match(c.disposition,/HOLD/);assert.equal(c.risks.length,4);assert.ok(c.criteria.every(v=>v.includes('UNKNOWN')));assert.match(c.roles,/Producer cannot attest/);assert.notEqual(c.context,decisionCard(mode,0).context);}
});
test('runtime manifest is separately packaged and has no external active links',async()=>{
 const names=['app.mjs','fixture.mjs','index.html','model.mjs','session.mjs','sign-out.mjs','style.css','workspace-model.mjs','workspace.mjs'];assert.deepEqual((await readdir(new URL('../janus-runtime/',import.meta.url))).sort(),[...names,'sign-out.d.mts'].sort());
 const docker=await readFile(new URL('../Dockerfile',import.meta.url),'utf8');for(const n of names)assert.ok(docker.includes('janus-runtime/'+n));assert.match(docker,/USER 1000:1000/);
 for(const n of names){const s=await readFile(new URL('../janus-runtime/'+n,import.meta.url),'utf8');assert.doesNotMatch(s,/href="https:|src="https:|localStorage\.clear|janus-demo-(plan|layout)-v1/);}
});

test('large transient fixture still projects to bounded preferences',()=>{
 const p={...emptyPlan(),tasks:Array.from({length:100},()=>({title:'Synthetic task '.repeat(8)}))};
 assert.deepEqual(storedPlan(p),storedPlan(emptyPlan()));
});
test('invalid preferences are removed without touching other keys',()=>{
 const values=new Map([['plan','bad'],['layout','bad'],['other','keep']]);
 const storage={getItem:k=>values.get(k)??null,removeItem:k=>values.delete(k)};
 assert.ok(readPreference(storage,'plan').notice);
 assert.ok(readPreference(storage,'layout',true).notice);
 assert.deepEqual([...values],[['other','keep']]);
});
