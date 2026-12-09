import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import staticFiles from '@fastify/static';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as oidc from 'openid-client';
import { createRemoteJWKSet } from 'jose';
import { Sessions, random, equal, safeReturn, validateAccess } from './security.mjs';
import { listTenants } from './tenants.mjs';
import { enrollmentStatus } from './enrollment.mjs';
import { loginHtml, loginScript } from './login-shell.mjs';
import { previewTenantRequest, authorizeTenantRequest, loadTenantRequestSnapshot } from './tenant-request-preview.mjs';
const cookieName = '__Host-portal';
const cookieOptions = { path: '/', secure: true, httpOnly: true, sameSite: 'lax' };
export async function buildApp(config, options = {}) {
  // No request logging: callback URLs contain authorization codes.
  const app = Fastify({ logger: false, bodyLimit: 8192, trustProxy: false });
  const sessions = options.sessions || new Sessions();
  let discovery;
  let keys;
  async function provider() {
    if (options.provider) return options.provider;
    if (!config.issuer) throw new Error('Identity unavailable');
    if (!discovery) {
      discovery = await oidc.discovery(new URL(config.issuer), config.clientId, config.clientSecret, undefined, { timeout: 5 });
      const uri = new URL(discovery.serverMetadata().jwks_uri);
      if (uri.protocol !== 'https:') throw new Error('Insecure JWKS');
      keys = createRemoteJWKSet(uri, { timeoutDuration: 5000 });
    }
    return discovery;
  }
  const verify = options.verify || (async token => { await provider(); return validateAccess(token, keys, config); });
  await app.register(cookie);
  await app.register(helmet, { contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], connectSrc: ["'self'"], frameAncestors: ["'none'"], formAction: ["'self'"] } } });
  await app.register(rateLimit, { max: 120, timeWindow: '1 minute' });
  app.addHook('onRequest', async (_req, reply) => { reply.header('Cache-Control', 'no-store'); });
  app.setErrorHandler((_error, _req, reply) => reply.code(503).send({ error: 'Service unavailable. Please try again.' }));
  function session(req) { return sessions.get(req.cookies[cookieName]); }
  function setCookie(reply, id, ttl) { reply.setCookie(cookieName, id, { ...cookieOptions, maxAge: Math.floor(ttl / 1000) }); }
  function csrf(req, reply) {
    const s = session(req);
    if (req.headers.origin !== config.origin || !s || !equal(req.headers['x-csrf-token'], s.csrf)) { reply.code(403).send({ error: 'Request rejected' }); return false; }
    return true;
  }
  const janusAllowed = p => config.accessPolicy === 'platform-admins' && Array.isArray(p?.groups) && p.groups.includes('/platform/admins');
  const janusManifest = { '': 'text/html', 'index.html': 'text/html', 'style.css': 'text/css', 'app.mjs': 'application/javascript', 'model.mjs': 'application/javascript', 'workspace.mjs': 'application/javascript', 'workspace-model.mjs': 'application/javascript', 'fixture.mjs': 'application/javascript', 'session.mjs': 'application/javascript', 'sign-out.mjs': 'application/javascript' };
  async function admitJanus(req, reply) {
    const s = session(req);
    if (!s?.token) return reply.code(401).send({ error: 'Sign in at /' });
    try { if (janusAllowed(await verify(s.token))) return; }
    catch { sessions.delete(req.cookies[cookieName]); reply.clearCookie(cookieName, cookieOptions); }
    return reply.code(403).send({ error: 'Access denied' });
  }
  for (const [name, mime] of Object.entries(janusManifest)) app.get('/janus/' + name, { onRequest: admitJanus }, async (_req, reply) => reply.type(mime).send(await readFile(new URL('../janus-runtime/' + (name || 'index.html'), import.meta.url))));
  app.get('/janus', { onRequest: admitJanus }, async (_req, reply) => reply.redirect('/janus/'));
  app.get('/janus/*', { onRequest: admitJanus }, async (_req, reply) => reply.code(404).send({ error: 'Not found' }));
  app.get('/healthz', async () => ({ status: 'ok' }));
  app.get('/auth/session', async (req, reply) => {
    let s = session(req);
    if (s?.token) {
      try { const p = await verify(s.token); return { authenticated: true, janusAllowed: janusAllowed(p), user: { name: String(p.preferred_username || p.sub).slice(0, 100) }, expiresAt: s.expires, csrf: s.csrf }; }
      catch { sessions.delete(req.cookies[cookieName]); s = undefined; }
    }
    if (!s) { const id = sessions.create({ csrf: random() }, 600_000); setCookie(reply, id, 600_000); s = sessions.get(id); }
    return { authenticated: false, janusAllowed: false, loginConfigured: Boolean(config.issuer), csrf: s.csrf };
  });
  app.post('/auth/login', async (req, reply) => {
    if (!csrf(req, reply)) return;
    const client = await provider();
    const verifier = oidc.randomPKCECodeVerifier();
    const state = oidc.randomState(); const nonce = oidc.randomNonce();
    const id = sessions.create({ csrf: random(), verifier, state, nonce, returnTo: safeReturn(req.body?.returnTo) }, 300_000);
    sessions.delete(req.cookies[cookieName]); setCookie(reply, id, 300_000);
    const url = oidc.buildAuthorizationUrl(client, { redirect_uri: `${config.origin}/auth/callback`, scope: 'openid profile', code_challenge: await oidc.calculatePKCECodeChallenge(verifier), code_challenge_method: 'S256', state, nonce });
    return { authorizationUrl: url.href };
  });
  app.get('/auth/callback', async (req, reply) => {
    const s = session(req); sessions.delete(req.cookies[cookieName]); reply.clearCookie(cookieName, cookieOptions);
    if (!s?.state) return reply.code(400).send({ error: 'Login expired. Start again.' });
    try {
      const client = await provider();
      const tokens = await oidc.authorizationCodeGrant(client, new URL(req.url, config.origin), { pkceCodeVerifier: s.verifier, expectedState: s.state, expectedNonce: s.nonce, idTokenExpected: true });
      const p = await verify(tokens.access_token);
      if (tokens.claims()?.sub !== p.sub) throw new Error('Subject mismatch');
      const ttl = Math.min(1_800_000, p.exp * 1000 - Date.now());
      if (ttl <= 0) throw new Error('Expired token');
      const id = sessions.create({ token: tokens.access_token, csrf: random() }, ttl);
      setCookie(reply, id, ttl); return reply.redirect(s.returnTo);
    } catch { return reply.code(401).send({ error: 'Sign-in could not be completed. Return home and try again.' }); }
  });
  app.post('/auth/logout', async (req, reply) => {
    if (!csrf(req, reply)) return;
    sessions.delete(req.cookies[cookieName]); reply.clearCookie(cookieName, cookieOptions); return { signedOut: true };
  });
  // Bearer-only API boundary. Cookies never authorize this route.
  app.get('/api/tenants', async (req, reply) => {
    const match = /^Bearer ([^\s]+)$/.exec(req.headers.authorization || '');
    if (!match) return reply.code(401).header('WWW-Authenticate', 'Bearer').send({ error: 'Bearer token required' });
    try { await verify(match[1]); } catch { return reply.code(403).send({ error: 'Access denied' }); }
    return listTenants(config.mode);
  });
  app.get('/bff/tenants', async (req, reply) => {
    const s = session(req);
    if (!s?.token) return reply.code(401).send({ error: 'Sign in to view tenants' });
    // Same-process HTTP injection preserves the real bearer middleware without a network hop.
    const result = await app.inject({ method: 'GET', url: '/api/tenants', headers: { authorization: `Bearer ${s.token}` } });
    return reply.code(result.statusCode).type('application/json').send(result.body);
  });
  // Platform enrollment metadata is not exposed to tenant-only identities.
  app.get('/api/enrollment', async (req, reply) => {
    const match = /^Bearer ([^\s]+)$/.exec(req.headers.authorization || '');
    if (!match) return reply.code(401).send({ error: 'Bearer token required' });
    let principal;
    try { principal = await verify(match[1]); } catch { return reply.code(403).send({ error: 'Access denied' }); }
    if (!Array.isArray(principal.groups) || !principal.groups.includes('/platform/admins')) return reply.code(403).send({ error: 'Platform administrator required' });
    return enrollmentStatus({ enabled: config.enrollmentSource === 'github-public', fetcher: options.enrollmentFetch, inventoryCommit: config.inventoryCommit, inventorySelector: config.inventorySelector, mounted: config.enrollmentSource === 'gitops-configmap', inventoryDigest: config.inventoryDigest });
  });
  app.get('/bff/enrollment', async (req, reply) => {
    const s = session(req);
    if (!s?.token) return reply.code(401).send({ error: 'Sign in to view enrollment' });
    const result = await app.inject({ method: 'GET', url: '/api/enrollment', headers: { authorization: `Bearer ${s.token}` } });
    return reply.code(result.statusCode).type('application/json').send(result.body);
  });
  app.get('/bff/tenant-requests/capability', async (req, reply) => {
    const s = session(req);
    if (!s?.token) return reply.code(401).send({ error: 'Sign in required' });
    let principal;
    try { principal = await verify(s.token); } catch { return reply.code(403).send({ error: 'Access denied' }); }
    const groups = Array.isArray(principal.groups) ? principal.groups : [];
    const authorized = groups.includes('/platform/admins') || groups.some(group => {
      const match = typeof group === 'string' && /^\/tenants\/([^/]+)\/admins$/.exec(group);
      return match && !authorizeTenantRequest(principal, { tenant: match[1], operation: 'add-membership' });
    });
    // Configuration/admission only, not snapshot availability or native identity inventory.
    return { configured: Boolean(config.tenantRequestDigest), authorized, mode: 'preview-only' };
  });
  // No-write preview only. No artifact is mounted by this source change; default off.
  app.post('/api/tenant-requests/preview', async (req, reply) => {
    const match = /^Bearer ([^\s]+)$/.exec(req.headers.authorization || '');
    if (!match) return reply.code(401).send({ error: 'Bearer token required' });
    let principal;
    try { principal = await verify(match[1]); } catch { return reply.code(403).send({ error: 'Access denied' }); }
    const denied = authorizeTenantRequest(principal, req.body);
    if (denied) return reply.code(denied.status === 'denied' ? 403 : 400).send(denied);
    if (!config.tenantRequestDigest) return reply.code(503).send({ error: 'Tenant request preview unavailable' });
    const snapshot = await loadTenantRequestSnapshot(config, options.tenantRequestRead);
    const preview = previewTenantRequest(principal, req.body, snapshot);
    const code = { denied: 403, invalid: 400, blocked: 409, proposal: 200, 'no-change': 200 }[preview.status];
    return reply.code(code).send(preview);
  });
  app.post('/bff/tenant-requests/preview', async (req, reply) => {
    if (!csrf(req, reply)) return;
    const s = session(req);
    if (!s?.token) return reply.code(401).send({ error: 'Sign in to preview a request' });
    const response = await app.inject({ method: 'POST', url: '/api/tenant-requests/preview',
      headers: { authorization: `Bearer ${s.token}` }, payload: req.body });
    return reply.code(response.statusCode).type('application/json').send(response.body);
  });
  // Audience-specific guidance is authorized server-side on every request. The
  // client bundle contains only the separate, explicitly sanitized public model.
  app.get('/bff/architecture-context', async (req, reply) => {
    const s = session(req);
    if (!s?.token) return reply.code(401).send({ error: 'Sign in to view workspace context' });
    try { await verify(s.token); } catch { return reply.code(403).send({ error: 'Access denied' }); }
    return config.accessPolicy === 'platform-admins'
      ? { audience: 'Platform engineering workspace', views: ['platformBoundary', 'foundation', 'identity'], notice: 'Review platform scope, shared-service responsibilities and proposed authorization boundaries. This is sanitized documentation; no administrative controls or restricted inventory are provided.' }
      : { audience: 'Tenant workspace', views: ['tenantBoundary', 'identity'], notice: 'Review the generic tenant boundary and shared responsibilities. No other tenant inventory or administrative operational detail is available. Your resource access is decided by application policy and Kubernetes RBAC.' };
  });
  // The only public script is the standalone sign-in bootstrap. Protect the
  // entire compiled artifact, not a fragile list of lazy chunk/model filenames.
  app.get('/auth/bootstrap.js', async (_req, reply) => reply.type('application/javascript').send(loginScript));
  if (options.static !== false) await app.register(async protectedAssets => {
    protectedAssets.addHook('onRequest', async (req, reply) => {
      const s = session(req);
      if (s?.token) {
        try { await verify(s.token); return; }
        catch { sessions.delete(req.cookies[cookieName]); reply.clearCookie(cookieName, cookieOptions); }
      }
      // Only the canonical document entry returns a public login shell. Encoded
      // aliases and all assets fail closed, regardless of content negotiation.
      const pathname = req.raw.url.split('?')[0];
      if (pathname === '/' || pathname === '/index.html') return reply.type('text/html').send(loginHtml);
      return reply.code(401).send({ error: 'Sign in to view this resource' });
    });
    await protectedAssets.register(staticFiles, { root: fileURLToPath(new URL('../dist', import.meta.url)), index: 'index.html', cacheControl: false });
  });
  return app;
}
