// Máy chủ của TVH planner: kiểm tra mật khẩu và giữ dữ liệu trong Netlify Blobs.
import { getStore } from '@netlify/blobs';
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const USERNAME = 'tvh.admin';
// Mật khẩu ban đầu chỉ dùng được MỘT lần, để đặt mật khẩu mới.
const FIRST_HASH = 'a9ee2ed3044e586119bae3e89d841019b1ade476cd05db4dfd747c739d3b5284';
const SESSION_DAYS = 90;
const MAX_BYTES = 5_000_000;
const MAX_FAILS = 8;
const FAIL_WINDOW = 15 * 60 * 1000;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});
const sha = s => createHash('sha256').update(s).digest('hex');
const same = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};
const scrypt = (pass, salt) => scryptSync(pass, salt, 32).toString('hex');

function makeToken(acc) {
  const body = `${Date.now() + SESSION_DAYS * 86400000}.${acc.ver}`;
  return `${body}.${createHmac('sha256', acc.secret).update(body).digest('hex')}`;
}
function validToken(acc, token) {
  const p = String(token || '').split('.');
  if (p.length !== 3) return false;
  const sig = createHmac('sha256', acc.secret).update(`${p[0]}.${p[1]}`).digest('hex');
  return same(sig, p[2]) && Number(p[0]) > Date.now() && p[1] === acc.ver;
}
function newAccount(pass) {
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: scrypt(pass, salt), secret: randomBytes(32).toString('hex'), ver: randomBytes(6).toString('hex') };
}

export default async (req, context) => {
  const store = getStore({ name: 'tvh-planner', consistency: 'strong' });
  const action = new URL(req.url).searchParams.get('a');
  if (action === 'ping') return json({ ok: true });

  const acc = await store.get('account', { type: 'json' });
  const token = (req.headers.get('authorization') || '').replace(/^Bearer /, '');

  if (action === 'data') {
    if (!acc || !validToken(acc, token)) return json({ error: 'auth' }, 401);
    if (req.method === 'GET') {
      const cur = await store.get('data', { type: 'json' });
      return json({ data: cur ? cur.data : null, etag: cur ? cur.rev : null });
    }
    if (req.method !== 'PUT') return json({ error: 'method' }, 405);
    const raw = await req.text();
    if (Buffer.byteLength(raw) > MAX_BYTES) return json({ error: 'too_big' }, 413);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: 'bad_json' }, 400); }
    if (!body.data || !Array.isArray(body.data.tasks)) return json({ error: 'bad_data' }, 400);
    // Chỉ ghi khi chưa máy nào ghi chen vào từ lúc máy này đọc
    const cur = await store.getWithMetadata('data', { type: 'json' });
    if ((cur ? cur.data.rev : null) !== (body.etag || null)) return json({ error: 'conflict' }, 409);
    const cond = !cur ? { onlyIfNew: true } : cur.etag ? { onlyIfMatch: cur.etag } : {};
    const r = await store.setJSON('data', { rev: randomBytes(8).toString('hex'), data: body.data }, cond);
    return r.modified ? json({ ok: true }) : json({ error: 'conflict' }, 409);
  }

  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  let b;
  try { b = await req.json(); } catch { return json({ error: 'bad_json' }, 400); }

  const failKey = 'fail/' + sha(String(context?.ip || 'x')).slice(0, 24);
  const f = (await store.get(failKey, { type: 'json' })) || { n: 0, t: 0 };
  const fails = Date.now() - f.t > FAIL_WINDOW ? 0 : f.n;
  if (fails >= MAX_FAILS) return json({ error: 'locked' }, 429);
  const pass = String(b.password || '').slice(0, 200);
  const next = String(b.newPassword || '').slice(0, 200);
  const right = String(b.username || '').trim().toLowerCase() === USERNAME &&
    (acc ? same(scrypt(pass, acc.salt), acc.hash) : same(sha(pass), FIRST_HASH));
  if (!right) {
    await store.setJSON(failKey, { n: fails + 1, t: Date.now() });
    return json({ error: 'wrong' }, 401);
  }
  if (fails) await store.delete(failKey);

  if (action === 'login') return acc ? json({ token: makeToken(acc) }) : json({ setup: true });
  if (action === 'password') {
    if (next.length < 8) return json({ error: 'short' }, 400);
    if (next === pass) return json({ error: 'same' }, 400);
    const fresh = newAccount(next);
    if (acc) await store.setJSON('account', fresh);
    else if (!(await store.setJSON('account', fresh, { onlyIfNew: true })).modified) return json({ error: 'wrong' }, 401);
    return json({ token: makeToken(fresh) });
  }
  return json({ error: 'unknown' }, 404);
};

export const config = {
  path: '/api/planner',
  rateLimit: { windowLimit: 120, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
