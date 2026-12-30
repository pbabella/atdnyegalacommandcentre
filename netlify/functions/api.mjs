// Shared storage and password check for the ATD NYE Content Command Centre.
// The plan is kept in Netlify Blobs, so deploying again never touches it.
import { getStore } from '@netlify/blobs';
import { createHmac, createHash, timingSafeEqual } from 'node:crypto';
import start from '../../data/start.mjs';

const KEY = 'plan';
const DAYS = 30;
const COLLECTIONS = Object.keys(start);

const reply = (status, body, headers = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  });
const same = (a, b) => {
  const h = (x) => createHash('sha256').update(String(x)).digest();
  return timingSafeEqual(h(a), h(b));
};
const sign = (exp, password) => createHmac('sha256', 'nye-v1:' + password).update(String(exp)).digest('hex');
const signedIn = (req, password) => {
  const m = /(?:^|;\s*)nye=(\d+)\.([0-9a-f]{64})/.exec(req.headers.get('cookie') || '');
  return !!m && +m[1] > Date.now() && same(m[2], sign(m[1], password));
};

const plans = () => getStore({ name: 'nye-plan', consistency: 'strong' });
async function load(store) {
  let hit = await store.getWithMetadata(KEY, { type: 'json' });
  if (!hit) {
    // First visit ever: load the starting content. onlyIfNew means it can never overwrite saved work.
    await store.setJSON(KEY, start, { onlyIfNew: true });
    hit = await store.getWithMetadata(KEY, { type: 'json' });
  }
  return hit;
}

function check(ops) {
  if (!Array.isArray(ops) || !ops.length || ops.length > 500) return false;
  return ops.every((o) => {
    const [c, id, more] = String(o?.path).split('/');
    if (more !== undefined || !COLLECTIONS.includes(c)) return false;
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,199}$/.test(id || '')) return false;
    if (o.op === 'delete') return true;
    return (o.op === 'set' || o.op === 'update') && !!o.data && typeof o.data === 'object' && !Array.isArray(o.data);
  });
}
function apply(plan, ops) {
  for (const o of ops) {
    const [c, id] = o.path.split('/');
    plan[c] ??= {};
    const there = Object.hasOwn(plan[c], id);
    if (o.op === 'delete') delete plan[c][id];
    else if (o.op === 'set') plan[c][id] = o.data;
    else if (there) plan[c][id] = { ...plan[c][id], ...o.data };
    else return false; // someone deleted it meanwhile
  }
  return true;
}

export default async (req) => {
  const password = process.env.SITE_PASSWORD || '';
  if (password.length < 8)
    return reply(503, { error: 'Set SITE_PASSWORD in Netlify (8 characters or more), then deploy again.' });

  const url = new URL(req.url);
  if (req.method === 'POST' && !/^application\/json/.test(req.headers.get('content-type') || ''))
    return reply(415, { error: 'Send JSON.' });
  const body = req.method === 'POST' ? await req.json().catch(() => null) : null;

  if (url.pathname === '/api/login' && req.method === 'POST') {
    if (!same(body?.password ?? '', password)) {
      await new Promise((ok) => setTimeout(ok, 1000)); // slows down guessing
      return reply(401, { error: 'That password is not right.' });
    }
    const exp = Date.now() + DAYS * 864e5;
    return reply(200, { ok: true }, {
      'set-cookie': `nye=${exp}.${sign(exp, password)}; Path=/; Max-Age=${DAYS * 86400}; HttpOnly; Secure; SameSite=Strict`,
    });
  }

  if (url.pathname !== '/api/data') return reply(404, { error: 'Not found.' });
  if (!signedIn(req, password)) return reply(401, { error: 'Enter the password.' });
  const store = plans();

  if (req.method === 'GET') {
    const seen = url.searchParams.get('rev');
    if (seen && (await store.getMetadata(KEY))?.etag === seen) return reply(204);
    const { data, etag } = await load(store);
    return reply(200, { rev: etag, plan: data });
  }

  if (req.method === 'POST') {
    if (!check(body?.ops)) return reply(400, { error: 'That change could not be read.' });
    // Two people saving at once: the second save is redone on top of the first, so neither is lost.
    for (let i = 0; i < 10; i++) {
      const { data, etag } = await load(store);
      const before = structuredClone(data);
      if (!apply(data, body.ops)) return reply(404, { error: 'That item has been deleted.' });
      const { modified, etag: rev } = await store.setJSON(KEY, data, { onlyIfMatch: etag });
      if (modified) {
        // One safety copy an hour, taken before the first change in that hour.
        const hour = new Date().toISOString().slice(0, 13);
        await getStore('nye-backups').setJSON(hour, before, { onlyIfNew: true }).catch(() => {});
        return reply(200, { rev, plan: data });
      }
      await new Promise((ok) => setTimeout(ok, 40 + Math.random() * 120 * (i + 1)));
    }
    return reply(409, { error: 'Busy. Please try again.' });
  }
  return reply(405, { error: 'Not allowed.' });
};

export const config = { path: ['/api/login', '/api/data'] };
