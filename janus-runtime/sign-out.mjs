// Same-origin, advisory UI notification only. Never carries session material.
export function createSignOutChannel(onSignOut, env = globalThis) {
 let channel;
 try {
  channel = new env.BroadcastChannel('perkforge.portal.sign-out');
  channel.addEventListener('message', event => { if (event.data === 'signed-out') onSignOut(); });
 } catch { /* Unsupported or blocked browser transport. */ }
 return {
  notify() { try { channel?.postMessage('signed-out'); } catch { /* Local sign-out still proceeds. */ } },
  close() { channel?.close(); channel = undefined; }
 };
}
export function clearFixturePlan() {
 try { localStorage.removeItem('perkforge.portal.janus.fixture.v1.plan'); } catch { /* Storage may be blocked. */ }
}
