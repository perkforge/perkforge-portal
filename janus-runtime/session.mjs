import {clearFixturePlan as clearPlan, createSignOutChannel} from './sign-out.mjs';
const main=document.querySelector('main'), signOut=document.querySelector('#sign-out'), status=document.querySelector('#portal-session');
const interval=15000, timeout=5000;
let session, timer, expiry, pending=false, stopped=false;
const notifications=createSignOutChannel(()=>leave());
function gate(message){main.inert=true;signOut.disabled=true;status.textContent=message;}
function stop(){stopped=true;clearTimeout(timer);clearTimeout(expiry);gate('Portal session ended');}
function leave(){stop();notifications.close();clearPlan();document.body.replaceChildren();location.replace('/');}
async function check(){
 if(stopped||pending)return;
 pending=true;clearTimeout(timer);gate('Checking portal session');
 try{
  const r=await fetch('/auth/session',{cache:'no-store',signal:AbortSignal.timeout(timeout)});
  const next=await r.json();
  if(stopped)return;
  if(!r.ok||next.authenticated!==true||next.janusAllowed!==true||!Number.isFinite(next.expiresAt)||next.expiresAt<=Date.now())return leave();
  session=next;clearTimeout(expiry);expiry=setTimeout(leave,Math.min(2147483647,session.expiresAt-Date.now()));
  main.inert=document.hidden;signOut.disabled=document.hidden;status.textContent='Portal signed in · operational identity and target unverified';
  timer=setTimeout(check,interval);
 }catch{if(!stopped)leave();}finally{pending=false;}
}
signOut.onclick=async()=>{
 if(stopped||pending)return;
 stop();clearPlan();
 try{if(!session)return leave();const r=await fetch('/auth/logout',{method:'POST',headers:{'x-csrf-token':session.csrf},signal:AbortSignal.timeout(timeout)});if(r.ok){notifications.notify();return leave();}}catch{ /* Remain gated on failure. */ }
 status.textContent='Sign-out failed; return home to retry.';
};
addEventListener('pagehide',()=>{stop();notifications.close();document.body.replaceChildren();});
addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
addEventListener('focus',()=>void check());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void check();else gate('Checking portal session');});
void check();
