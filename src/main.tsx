import { useEffect, useRef, useState } from 'react';
import { clearFixturePlan, createSignOutChannel } from '../janus-runtime/sign-out.mjs';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import './style.css';
import Enrollment from './Enrollment';
import TenantRequestPreview from './TenantRequestPreview';
import Explorer from './architecture/Explorer';
type Session = { authenticated: boolean; janusAllowed?: boolean; loginConfigured?: boolean; csrf: string; user?: { name: string }; expiresAt?: number };
type Tenants = { source: { mode: 'mock' | 'disabled'; path: string }; tenants: { id: string; name: string; path: string }[] };
async function request<T>(path: string, init?: RequestInit): Promise<T> { const r = await fetch(path, { ...init, credentials: 'same-origin' }); if (!r.ok) throw new Error(r.status === 401 ? 'Your session has ended. Sign in again.' : 'The request could not be completed. Please try again.'); return r.json(); }
function App() {
  const [exploring, setExploring] = useState(location.hash.startsWith('#/explore'));
  useEffect(() => { const update = () => setExploring(location.hash.startsWith('#/explore')); window.addEventListener('hashchange', update); return () => window.removeEventListener('hashchange', update); }, []);
  const [session, setSession] = useState<Session>(); const [data, setData] = useState<Tenants>(); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [ending, setEnding] = useState('');
  const notifications = useRef<ReturnType<typeof createSignOutChannel> | null>(null);
  async function load() { setError(''); setBusy(true); try { const s = await request<Session>('/auth/session'); if (!s.authenticated) { window.location.reload(); return; } setSession(s); setData(s.authenticated ? await request<Tenants>('/bff/tenants') : undefined); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    const hide = () => { notifications.current?.close(); document.getElementById('root')?.replaceChildren(); };
    const channel = createSignOutChannel(() => { clearFixturePlan(); flushSync(() => setEnding('Portal session ended')); notifications.current?.close(); window.location.replace('/'); });
    notifications.current = channel;
    const show = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload(); };
    window.addEventListener('pagehide', hide); window.addEventListener('pageshow', show);
    return () => { channel.close(); notifications.current = null; window.removeEventListener('pagehide', hide); window.removeEventListener('pageshow', show); };
  }, []);
  useEffect(() => { if (!session?.expiresAt) return; const timeout = window.setTimeout(() => { clearFixturePlan(); flushSync(() => setEnding('Portal session ended')); window.location.reload(); }, Math.max(0, session.expiresAt - Date.now())); return () => window.clearTimeout(timeout); }, [session?.expiresAt]);
  async function action(kind: 'login' | 'logout') {
    if (!session) return;
    if (kind === 'logout') { clearFixturePlan(); setEnding('Signing out…'); }
    setBusy(true); setError('');
    try {
      const result = await request<{ authorizationUrl?: string }>(`/auth/${kind}`, { method: 'POST', headers: { 'x-csrf-token': session.csrf, 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(5000) });
      if (kind === 'logout') { notifications.current?.notify(); window.location.replace('/'); }
      else if (result.authorizationUrl) window.location.assign(result.authorizationUrl); else window.location.replace('/');
    } catch (e) { if (kind === 'logout') setEnding('Sign-out failed; return home to retry.'); else setError((e as Error).message); } finally { setBusy(false); }
  }
  if (ending) return <main><p role="status">{ending}</p>{!busy && <a href="/">Return home</a>}</main>;
  return <div className="shell"><header><a className="brand" href="/">p<span>PerkForge</span></a><nav aria-label="Portal navigation"><a href="#/explore/identityLifecycle" aria-current={exploring ? "page" : undefined}>Architecture documents</a><a href="#/workspace" aria-current={!exploring ? "page" : undefined}>My workspace</a>{session?.janusAllowed && <a href="/janus/">Janus · simulation</a>}</nav><span className="badge">HOUSEHOLD · INTERNAL</span></header><main className={exploring ? "explorer-main" : ""}>{exploring ? <Explorer authenticated={Boolean(session?.authenticated)} /> : <><div className="eyebrow">YOUR HOUSEHOLD WORKSPACE</div><h1>A small window into<br /><em>your tenants.</em></h1><p className="intro">One place to sign in and find the tenant groups available to your household.</p><section className="panel"><div className="panelhead"><div><h2>{session?.authenticated ? 'Tenant directory' : 'Welcome home'}</h2><p>{session?.authenticated ? `Signed in as ${session.user?.name}` : 'Use your household identity to continue.'}</p></div><span className="status">{session?.authenticated ? 'Signed in' : 'Signed out'}</span></div>{error && <div role="alert" className="notice">{error} <button onClick={() => void load()} disabled={busy}>Retry</button></div>}{!session && !error && <p role="status">Loading session…</p>}{session?.authenticated ? <><div className="notice"><strong>{data?.source.mode === 'mock' ? 'Example data only' : 'GitLab is not connected'}</strong><p>{data?.source.mode === 'mock' ? 'These fixtures are not real tenants. GitLab access is disabled.' : 'No live tenant groups are being requested. The directory will be available when its integration is approved.'}</p></div>{data?.tenants.map(t => <article className="tenant" key={t.id}><span className="icon">T</span><div><h3>{t.name}</h3><code>{t.path}</code></div><span className="badge">FIXTURE</span></article>)}<div className="actions"><button disabled={busy} onClick={() => void load()}>Refresh directory</button><button className="secondary" disabled={busy} onClick={() => void action('logout')}>Sign out</button></div><p className="fine">Local session ends {session.expiresAt ? new Date(session.expiresAt).toLocaleTimeString() : 'soon'}. Sign out ends this portal session.</p></> : session && <><button disabled={busy || !session.loginConfigured} onClick={() => void action('login')}>{busy ? 'Please wait…' : 'Sign in with Keycloak →'}</button>{!session.loginConfigured && <p className="notice">Identity is not configured. Sign-in is currently unavailable.</p>}</>}</section>{session?.authenticated && <><Enrollment /><TenantRequestPreview csrf={session.csrf} /></>}<p className="fine">Tenant source · <code>/PerkForge/platform/tenants</code><br />Direct subgroups · integration disabled</p></>}</main><footer>PerkForge Portal <span>Private by design. Built for home.</span></footer></div>;
}
createRoot(document.getElementById('root')!).render(<App />);
