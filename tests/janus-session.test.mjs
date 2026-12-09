import test from 'node:test';
import assert from 'node:assert/strict';
import { planKey } from '../janus-runtime/fixture.mjs';

let serial=0;
async function setup(t, response = {authenticated:true,janusAllowed:true,expiresAt:Date.now()+60000,csrf:'fixture'}) {
 const main={inert:true}, button={disabled:true}, status={};
 const doc=new EventTarget(); doc.hidden=false;
 let cleared=0, replaced=0; const paths=[], removed=[], calls=[];
 doc.querySelector=selector=>({'main':main,'#sign-out':button,'#portal-session':status})[selector];
 doc.body={replaceChildren(){cleared++;}};
 const events=new EventTarget();
 const timers=new Map(); let id=0;
 const channel=new EventTarget(); const messages=[];
 channel.postMessage=value=>messages.push(value); channel.close=()=>{};
 class Channel {constructor(){return channel;}}
 let next=response;
 const globals={document:doc,location:{replace:path=>paths.push(path),reload:()=>replaced++},localStorage:{removeItem:key=>removed.push(key)},BroadcastChannel:Channel,addEventListener:events.addEventListener.bind(events),setTimeout:(fn,ms)=>{timers.set(++id,{fn,ms});return id;},clearTimeout:key=>timers.delete(key),fetch:async(path,options)=>{calls.push({path,options});return {ok:true,json:async()=>next};}};
 for(const [key,value] of Object.entries(globals)) {const descriptor=Object.getOwnPropertyDescriptor(globalThis,key);Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});t.after(()=>{if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];});}
 await import(`../janus-runtime/session.mjs?test=${++serial}`);
 await Promise.resolve();
 return {main,button,status,doc,events,timers,paths,removed,calls,messages,channel,setNext:value=>{next=value;},cleared:()=>cleared,reloaded:()=>replaced};
}

test('valid session enables workspace and schedules normal polling',async t=>{
 const s=await setup(t);
 assert.equal(s.main.inert,false); assert.equal(s.button.disabled,false);
 assert.equal(s.calls[0].path,'/auth/session'); assert.ok(s.calls[0].options.signal instanceof AbortSignal);
 assert.ok([...s.timers.values()].some(timer=>timer.ms===15000));
});
test('foreground checks resume normal session availability',async t=>{
 const s=await setup(t); s.doc.hidden=true; s.doc.dispatchEvent(new Event('visibilitychange'));
 assert.equal(s.main.inert,true); s.doc.hidden=false; s.doc.dispatchEvent(new Event('visibilitychange'));
 await Promise.resolve(); await Promise.resolve(); assert.equal(s.main.inert,false); assert.equal(s.calls.length,2);
});
test('normal expiry removes fixture plan and leaves workspace',async t=>{
 const s=await setup(t); [...s.timers.values()].find(timer=>timer.ms!==15000).fn();
 assert.equal(s.main.inert,true); assert.deepEqual(s.removed,[planKey]); assert.deepEqual(s.paths,['/']); assert.equal(s.timers.size,0);
});
test('explicit local sign-out notifies peers after successful response',async t=>{
 const s=await setup(t); await s.button.onclick();
 assert.equal(s.calls[1].path,'/auth/logout'); assert.deepEqual(s.messages,['signed-out']); assert.deepEqual(s.paths,['/']); assert.ok(s.removed.includes(planKey)); assert.equal(s.main.inert,true);
});
test('peer sign-out closes workspace and clears fixture plan',async t=>{
 const s=await setup(t); s.channel.dispatchEvent(new MessageEvent('message',{data:'signed-out'}));
 assert.equal(s.main.inert,true); assert.deepEqual(s.paths,['/']); assert.deepEqual(s.removed,[planKey]); assert.equal(s.messages.length,0);
});
test('page lifecycle clears presentation and restores via reload',async t=>{
 const s=await setup(t); s.events.dispatchEvent(new Event('pagehide')); assert.equal(s.cleared(),1); assert.equal(s.timers.size,0);
 const show=new Event('pageshow'); Object.defineProperty(show,'persisted',{value:true}); s.events.dispatchEvent(show); assert.equal(s.reloaded(),1);
});
