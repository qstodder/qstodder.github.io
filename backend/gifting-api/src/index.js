const COOKIE = 'gifting_session';
const SESSION_SECONDS = 60 * 60 * 24 * 14;
export const defaultQuestions = [
  { id: 'interests', label: 'What are you into lately?', type: 'short', options: [] },
  { id: 'wishlist', label: 'Anything on your wish list? Links welcome!', type: 'short', options: [] },
  { id: 'sizes', label: 'Clothing, shoe, or accessory sizes', type: 'short', options: [] },
  { id: 'favorites', label: 'Favorite snacks, drinks, and little treats', type: 'short', options: [] },
  { id: 'categories', label: 'What kinds of gifts make your day?', type: 'multiple', options: ['Books', 'Food & drink', 'Experiences', 'Home & kitchen', 'Clothing & accessories', 'Hobbies & games'] },
  { id: 'sweet-salty', label: 'A little treat: sweet or salty?', type: 'either', options: ['Sweet', 'Salty'] },
  { id: 'in-out', label: 'Your ideal evening?', type: 'either', options: ['Cozy night in', 'A night out'] },
  { id: 'practical-surprise', label: 'Your gifting style?', type: 'either', options: ['Something practical', 'Surprise me'] },
  { id: 'avoid', label: 'Anything to avoid? Allergies, dislikes, or things you have enough of', type: 'short', options: [] }
];
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (status, message) => { throw new HttpError(status, message); };
const json = (data, status = 200, headers = {}) => Response.json(data, { status, headers });
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const validString = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
async function hash(text) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(n => n.toString(16).padStart(2, '0')).join(''); }
function cookie(request, value, maxAge) { return `${COOKIE}=${value}; Path=/gifting; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`; }
async function authorized(request, env) {
  const token = request.headers.get('Cookie')?.split(';').map(s => s.trim()).find(s => s.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return false;
  return Boolean(await env.DB.prepare('SELECT token_hash FROM sessions WHERE token_hash = ? AND expires_at > ?').bind(await hash(token), Date.now()).first());
}
async function readState(env) {
  await env.DB.prepare('INSERT OR IGNORE INTO app_state (id, data, version) VALUES (1, ?, 0)').bind(JSON.stringify({ questions: defaultQuestions, people: [] })).run();
  const row = await env.DB.prepare('SELECT data, version FROM app_state WHERE id = 1').first();
  return { ...JSON.parse(row.data), version: row.version };
}
async function saveState(env, state, version) {
  const { version: ignored, ...data } = state;
  const result = await env.DB.prepare('UPDATE app_state SET data = ?, version = version + 1 WHERE id = 1 AND version = ?').bind(JSON.stringify(data), version).run();
  if (!result.meta.changes) fail(409, 'Someone else just made a change. Close this form, refresh the page, and try again.');
}
export function validateQuestions(questions) {
  if (!Array.isArray(questions) || questions.length > 40) fail(400, 'Use no more than 40 questions.');
  const ids = new Set();
  return questions.map(q => {
    if (!object(q) || !validString(q.id, 80) || !/^[a-zA-Z0-9-]+$/.test(q.id) || ids.has(q.id) || !validString(q.label, 160) || !['short', 'multiple', 'either'].includes(q.type)) fail(400, 'Each question needs a unique ID, a label, and a valid answer type.');
    ids.add(q.id);
    if (!Array.isArray(q.options) || q.options.some(o => !validString(o, 120)) || new Set(q.options.map(o => o.trim())).size !== q.options.length) fail(400, 'Choices must be non-empty, unique, and no longer than 120 characters.');
    if (q.type === 'either' && q.options.length !== 2) fail(400, 'Either / or questions need exactly two choices.');
    if (q.type === 'multiple' && (q.options.length < 2 || q.options.length > 20)) fail(400, 'Multiple choice questions need between 2 and 20 choices.');
    return { id: q.id, label: q.label.trim(), type: q.type, options: q.type === 'short' ? [] : q.options.map(o => o.trim()) };
  });
}
export function validatePerson(body, questions) {
  if (!object(body) || !validString(body.name, 120) || !object(body.answers)) fail(400, 'Please enter a full name (up to 120 characters).');
  const answers = {};
  const otherAnswers = {};
  if (body.otherAnswers !== undefined && !object(body.otherAnswers)) fail(400, 'Invalid Other answers.');
  for (const q of questions) {
    if (q.type === 'multiple' && body.otherAnswers?.[q.id] !== undefined) { const other = body.otherAnswers[q.id]; if (typeof other !== 'string' || other.length > 300) fail(400, 'Other answers must be under 300 characters.'); if (other.trim()) otherAnswers[q.id] = other.trim(); }
    const answer = body.answers[q.id];
    if (answer === undefined || answer === '') continue;
    if (q.type === 'short') { if (typeof answer !== 'string' || answer.length > 2000) fail(400, 'Short answers must be under 2,000 characters.'); answers[q.id] = answer.trim(); }
    else if (q.type === 'multiple') { if (!Array.isArray(answer) || answer.length > q.options.length || answer.some(a => !q.options.includes(a))) fail(400, 'Please choose from the available options.'); answers[q.id] = [...new Set(answer)]; }
    else { if (!q.options.includes(answer)) fail(400, 'Please choose from the available options.'); answers[q.id] = answer; }
  }
  return { name: body.name.trim(), answers, ...(body.otherAnswers !== undefined ? { otherAnswers } : {}) };
}
async function bodyJSON(request) {
  if (Number(request.headers.get('Content-Length')) > 100000) fail(413, 'This entry is too large.');
  const text = await request.text(); if (text.length > 100000) fail(413, 'This entry is too large.');
  try { const body = JSON.parse(text); if (!object(body)) fail(400, 'Invalid request.'); return body; } catch { fail(400, 'Invalid request.'); }
}
async function handle(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/gifting(?=\/|$)/, '') || '/';
  if (!['GET', 'HEAD', 'POST', 'PUT'].includes(request.method)) fail(405, 'Method not allowed.');
  if (!path.startsWith('/api/')) {
    if (!['GET', 'HEAD'].includes(request.method)) fail(405, 'Method not allowed.');
    if (!['/', '/index.html', '/app.js', '/styles.css'].includes(path)) fail(404, 'Page not found.');
    // Keep canonical asset redirects inside the mounted /gifting app.
    if (path === '/index.html') return Response.redirect(new URL('/gifting/', url), 302);
    url.pathname = path;
    return env.ASSETS.fetch(new Request(url, request));
  }
  if (request.method !== 'GET') {
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) fail(403, 'Please use the gifting page to make changes.');
    if (!request.headers.get('Content-Type')?.startsWith('application/json')) fail(415, 'JSON required.');
  }
  if (path === '/api/login' && request.method === 'POST') {
    if (!env.GIFTING_PASSWORD) fail(503, 'The family password has not been configured yet.');
    const body = await bodyJSON(request);
    const now = Date.now(); const key = await hash(request.headers.get('CF-Connecting-IP') || 'local');
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
      env.DB.prepare('DELETE FROM login_attempts WHERE reset_at <= ?').bind(now),
      env.DB.prepare('INSERT INTO login_attempts (key, count, reset_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = count + 1').bind(key, now + 15 * 60 * 1000)
    ]);
    const attempt = await env.DB.prepare('SELECT count FROM login_attempts WHERE key = ?').bind(key).first();
    if (attempt.count > 10) fail(429, 'Too many tries. Please wait 15 minutes and try again.');
    const given = await hash(typeof body.password === 'string' ? body.password : ''); const expected = await hash(env.GIFTING_PASSWORD);
    let mismatch = 0; for (let i = 0; i < expected.length; i++) mismatch |= given.charCodeAt(i) ^ expected.charCodeAt(i);
    if (mismatch) fail(401, 'That password isn’t quite right. Try again.');
    const token = [...crypto.getRandomValues(new Uint8Array(32))].map(n => n.toString(16).padStart(2, '0')).join('');
    await env.DB.batch([env.DB.prepare('INSERT INTO sessions (token_hash, expires_at) VALUES (?, ?)').bind(await hash(token), now + SESSION_SECONDS * 1000), env.DB.prepare('DELETE FROM login_attempts WHERE key = ?').bind(key)]);
    return json({ ok: true }, 200, { 'Set-Cookie': cookie(request, token, SESSION_SECONDS) });
  }
  if (path === '/api/session' && request.method === 'GET') return json({ authenticated: await authorized(request, env) });
  if (!await authorized(request, env)) fail(401, 'Please enter the family password to continue.');
  if (path === '/api/logout' && request.method === 'POST') {
    const token = request.headers.get('Cookie').split(';').map(s => s.trim()).find(s => s.startsWith(`${COOKIE}=`)).slice(COOKIE.length + 1);
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await hash(token)).run();
    return json({ ok: true }, 200, { 'Set-Cookie': cookie(request, '', 0) });
  }
  if (path === '/api/state' && request.method === 'GET') return json(await readState(env));
  if ((path === '/api/questions' && request.method === 'PUT') || (path === '/api/people' && request.method === 'POST') || (/^\/api\/people\/[a-f0-9-]{36}$/.test(path) && request.method === 'PUT')) {
    const body = await bodyJSON(request); const state = await readState(env);
    if (!Number.isInteger(body.version) || body.version !== state.version) fail(409, 'Someone else just made a change. Close this form, refresh the page, and try again.');
    if (path === '/api/questions') state.questions = validateQuestions(body.questions);
    else {
      const person = validatePerson(body, state.questions);
      if (request.method === 'POST') { if (state.people.length >= 200) fail(400, 'The family list is full (200 people).'); state.people.push({ ...person, id: crypto.randomUUID(), updatedAt: new Date().toISOString() }); }
      else { const existing = state.people.find(p => p.id === path.split('/').pop()); if (!existing) fail(404, 'Person not found.'); const otherAnswers = { ...existing.otherAnswers, ...person.otherAnswers }; Object.assign(existing, person, { answers: { ...existing.answers, ...person.answers }, otherAnswers, updatedAt: new Date().toISOString() }); for (const q of state.questions) { if (!(q.id in person.answers)) delete existing.answers[q.id]; if (person.otherAnswers !== undefined && !(q.id in person.otherAnswers)) delete existing.otherAnswers[q.id]; } }
    }
    await saveState(env, state, body.version); return json({ ok: true });
  }
  fail(404, 'Not found.');
}
export default {
  async fetch(request, env) {
    let response;
    try { response = await handle(request, env); }
    catch (error) { response = json({ error: error.status ? error.message : 'The family notebook is unavailable. Please try again shortly.' }, error.status || 500); }
    const secured = new Response(response.body, response);
    secured.headers.set('Cache-Control', 'no-store');
    secured.headers.set('X-Content-Type-Options', 'nosniff');
    secured.headers.set('Referrer-Policy', 'same-origin');
    secured.headers.set('X-Frame-Options', 'DENY');
    secured.headers.set('Content-Security-Policy', "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
    return secured;
  }
};
