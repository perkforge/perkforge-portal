import {planKey} from './fixture.mjs';
let session, timer;
function clearPlan(){try{localStorage.removeItem(planKey);}catch { /* Storage may be blocked. */ }}
function leave(){clearTimeout(timer);clearPlan();document.body.replaceChildren();location.replace('/');}
async function check(){try{const r=await fetch('/auth/session',{cache:'no-store'});session=await r.json();if(!r.ok||!session.authenticated||!session.janusAllowed||session.expiresAt<=Date.now())return leave();clearTimeout(timer);timer=setTimeout(leave,Math.min(2147483647,session.expiresAt-Date.now()));document.querySelector('#portal-session').textContent='Portal signed in · operational identity and target unverified';}catch{leave();}}
document.querySelector('#sign-out').onclick=async()=>{clearPlan();try{if(!session)return leave();const r=await fetch('/auth/logout',{method:'POST',headers:{'x-csrf-token':session.csrf}});if(r.ok)leave();else document.querySelector('#portal-session').textContent='Sign-out failed; return home to retry.';}catch{document.querySelector('#portal-session').textContent='Sign-out failed; return home to retry.';}};
addEventListener('pagehide',()=>{clearTimeout(timer);document.body.replaceChildren();});
addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void check();});
void check();
