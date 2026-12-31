import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const AI = createRequire(import.meta.url)('../assets/ai.js');
const { PROVIDERS, listModels, suggest, search, resolve, normTitle, sameTitle } = AI;

// ---- Fake network: handler(url, init) returns a body, { status, body } or an Error to throw ----
let calls = [];
function mock(handler) {
  calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init, body: init.body && JSON.parse(init.body) });
    if (init.signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    const r = await handler(String(url), init, calls.length);
    if (r instanceof Error) throw r;
    const status = r?.status || 200, body = r && 'status' in r && 'body' in r ? r.body : r;
    return { ok: status < 400, status, json: async () => (typeof body === 'string' ? JSON.parse(body) : body) };
  };
}
const row = { name: 'Clever crimes', titles: [{ title: 'Knives Out', year: 2019, type: 'movie' }, { title: 'Dark', year: 2017, type: 'series' }] };
const gem = (text) => ({ candidates: [{ content: { parts: [].concat(text).map((t) => (typeof t === 'string' ? { text: t } : t)) } }] });
const chat = (content) => ({ choices: [{ message: { content } }] });
const kind = (k) => (e) => { assert.equal(e.kind, k, `${e.kind}: ${e.message}`); assert.ok(e instanceof Error && e.message.length > 15); assert.doesNotMatch(e.message, /SECRET|undefined|·|—/); return true; };

test('providers', () => {
  assert.deepEqual(PROVIDERS.map((p) => p.id), ['gemini', 'groq', 'openrouter']);
  PROVIDERS.forEach((p) => assert.ok(p.name && /^https:/.test(p.keyUrl) && p.defaultModel && p.canListModels));
});

test('Gemini request and answer', async () => {
  mock(() => gem([{ text: 'let me think {"titles":["No"]}', thought: true }, JSON.stringify(row)]));
  assert.deepEqual(await suggest({ provider: 'gemini', key: ' SECRET ', prompt: 'clever crimes', type: 'any', count: 5 }), row);
  const c = calls[0];
  assert.equal(c.url, `https://generativelanguage.googleapis.com/v1beta/models/${PROVIDERS[0].defaultModel}:generateContent`);
  assert.equal(c.init.headers['x-goog-api-key'], 'SECRET'); assert.doesNotMatch(c.url, /SECRET/);
  assert.equal(c.body.generationConfig.responseMimeType, 'application/json');
  assert.doesNotMatch(JSON.stringify(c.body), /additionalProperties|SECRET/);
});

test('Groq and OpenRouter requests', async () => {
  mock(() => chat(JSON.stringify(row)));
  await suggest({ provider: 'groq', key: 'SECRET', prompt: 'x' });
  assert.equal(calls[0].url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer SECRET');
  assert.equal(calls[0].body.response_format.json_schema.strict, true);
  await suggest({ provider: 'openrouter', key: 'SECRET', prompt: 'x', model: 'a/b:free' });
  assert.equal(calls[1].url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(calls[1].body.model, 'a/b:free'); assert.deepEqual(calls[1].body.response_format, { type: 'json_object' });
});

test('messy answers still parse', async () => {
  const j = JSON.stringify(row), ask = async (text, o) => { mock(() => chat(text)); return suggest({ provider: 'groq', key: 'k', prompt: 'x', ...o }); };
  for (const t of ['```json\n' + j + '\n```', `Sure! Here you go: ${j} Enjoy {all} of them.`, `<think>maybe {"titles":[{"title":"Wrong","year":1}]}</think>${j}`, j.replace(']}', ',]}'), [{ type: 'thinking', text: 'hm' }, { type: 'text', text: j }]]) assert.deepEqual((await ask(t)).titles, row.titles);
  assert.deepEqual((await ask('["Heat (1995)", "Up"]')).titles, [{ title: 'Heat', year: 1995, type: 'movie' }, { title: 'Up', year: 0, type: 'movie' }]);
  assert.deepEqual((await ask('{"titles":[{"title":"Lost","year":"2004-2010","type":"TV Show"},{"title":42},null,{"nope":1},{"title":"Lost","year":2004,"type":"series"}]}')).titles, [{ title: 'Lost', year: 2004, type: 'series' }, { title: '42', year: 0, type: 'movie' }]);
  assert.deepEqual((await ask('{"name":"Cut off","titles":[{"title":"Heat","year":1995,"type":"movie"},{"title":"Ro')).titles.map((t) => t.title), ['Heat']);
  assert.deepEqual((await ask(j, { type: 'series' })).titles.map((t) => t.title), ['Dark']);
  assert.equal((await ask(j, { count: 1 })).titles.length, 1);
});

test('one retry without strict options, then a plain error', async () => {
  mock((u, i, n) => (n === 1 ? { status: 400, body: { error: { message: 'json_validate_failed' } } } : chat(JSON.stringify(row))));
  assert.equal((await suggest({ provider: 'groq', key: 'k', prompt: 'x' })).titles.length, 2);
  assert.equal(calls[1].body.response_format, undefined);
  mock(() => chat('I cannot help with that.'));
  await assert.rejects(suggest({ provider: 'openrouter', key: 'k', prompt: 'x' }), kind('answer')); assert.equal(calls.length, 2);
  mock(() => ({ promptFeedback: { blockReason: 'SAFETY' } }));
  await assert.rejects(suggest({ provider: 'gemini', key: 'k', prompt: 'x' }), kind('answer'));
});

test('error kinds', async () => {
  const go = (r, provider = 'groq') => { mock(() => r); return suggest({ provider, key: 'SECRET', prompt: 'x' }); };
  await assert.rejects(suggest({ provider: 'groq', key: '', prompt: 'x' }), kind('key'));
  await assert.rejects(go({ status: 401, body: { error: { message: 'Invalid API Key SECRET' } } }), kind('key'));
  await assert.rejects(go({ status: 400, body: { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', details: [{ reason: 'API_KEY_INVALID' }] } } }, 'gemini'), kind('key'));
  await assert.rejects(go({ status: 400, body: { error: { code: 400, message: 'User location is not supported for the API use.' } } }, 'gemini'), kind('answer'));
  await assert.rejects(go({ status: 429, body: { error: { message: 'slow down' } } }), kind('quota')); assert.equal(calls.length, 1);
  await assert.rejects(go({ status: 402, body: { error: { message: 'credits' } } }, 'openrouter'), kind('quota'));
  await assert.rejects(go({ error: { code: 429, message: 'upstream' } }, 'openrouter'), kind('quota'));
  await assert.rejects(go({ status: 503, body: {} }), kind('network'));
  await assert.rejects(go(new TypeError('Failed to fetch')), kind('network'));
  await assert.rejects(go({ status: 404, body: { error: { message: 'no model' } } }), kind('answer'));
});

test('complete returns the raw text', async () => {
  mock(() => gem([{ text: 'thought', thought: true }, 'plain ', 'text']));
  assert.equal(await AI.complete({ provider: 'gemini', key: 'k', prompt: 'hello' }), 'plain text');
  assert.equal(calls[0].body.systemInstruction, undefined); assert.equal(calls[0].body.generationConfig, undefined);
  mock(() => chat('hi')); assert.equal(await AI.complete({ provider: 'groq', key: 'k', prompt: 'hello' }), 'hi'); assert.equal(calls[0].body.messages.length, 1);
  mock(() => chat('')); await assert.rejects(AI.complete({ provider: 'openrouter', key: 'k', prompt: 'hello' }), kind('answer'));
});

test('abort', async () => {
  const c = new AbortController();
  mock((u, i) => new Promise((_, no) => i.signal.addEventListener('abort', () => no(Object.assign(new Error('x'), { name: 'AbortError' })))));
  const jobs = [suggest({ provider: 'gemini', key: 'k', prompt: 'x', signal: c.signal }), search('heat', { signal: c.signal }), resolve([{ title: 'Heat', year: 1995, type: 'movie' }], { signal: c.signal })];
  setTimeout(() => c.abort(), 5);
  for (const j of await Promise.allSettled(jobs)) assert.equal(j.reason?.name, 'AbortError');
});

test('model lists', async () => {
  mock((u) => (/pageToken/.test(u) ? { models: [{ name: 'models/gemini-3.8-flash', displayName: 'Gemini 3.8 Flash', supportedGenerationMethods: ['generateContent'] }] }
    : { nextPageToken: 'p2', models: [{ name: 'models/gemini-embedding-2', supportedGenerationMethods: ['embedContent'] }, { name: 'models/gemini-3.8-flash-tts', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-3.5-flash-lite', displayName: 'Gemini 3.5 Flash-Lite', supportedGenerationMethods: ['generateContent'] }] }));
  assert.deepEqual((await listModels({ provider: 'gemini', key: 'k' })).map((m) => m.id), ['gemini-3.5-flash-lite', 'gemini-3.8-flash']);
  mock(() => ({ data: [{ id: 'whisper-large-v3' }, { id: 'openai/gpt-oss-safeguard-20b' }, { id: 'openai/gpt-oss-20b' }, { id: 'old', active: false }, { id: 'openai/gpt-oss-120b' }] }));
  assert.deepEqual((await listModels({ provider: 'groq', key: 'k' })).map((m) => m.id), ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']);
  const m = (id, name, price, out = ['text']) => ({ id, name, pricing: { prompt: price, completion: price }, architecture: { output_modalities: out } });
  mock(() => ({ data: [m('a/paid', 'A paid', '0.01'), m('z/z:free', 'Z (free)', '0'), m('p/pic', 'Pic', '0', ['image', 'text']), m('openrouter/auto', 'Auto', '-1')] }));
  assert.deepEqual((await listModels({ provider: 'openrouter', key: 'k' })).map((x) => x.id), ['openrouter/free', 'z/z:free', 'a/paid', 'openrouter/auto']);
});

test('title comparison', () => {
  for (const [a, b] of [['Amélie', 'Amelie'], ['Pride & Prejudice', 'Pride and Prejudice'], ['The Matrix', 'Matrix'], ['Rocky II', 'Rocky 2'], ['The Godfather Part II', 'The Godfather: Part 2'], ['Dune: Part Two', 'Dune Part 2'], ['Spider-Man', 'Spider Man'], ["Ocean's Eleven", 'Oceans Eleven'], ['WALL·E', 'Wall-E'], ['千と千尋', '千と千尋']]) assert.equal(sameTitle(a, b), 2, `${a} / ${b}`);
  assert.equal(sameTitle('Star Wars', 'Star Wars: Episode IV - A New Hope'), 1);
  for (const [a, b] of [['Alien', 'Aliens'], ['Rocky', 'Rocky II'], ['Heat', 'The Heat 2'], ['', ''], ['X', '10']]) assert.equal(sameTitle(a, b), 0, `${a} / ${b}`);
  assert.equal(normTitle('Malcolm X'), 'malcolm 10');
});

// ---- A small Cinemeta ----
const DB = [
  ['tt0113277', 'movie', 'Heat', '1995', '8.3'], ['tt2404463', 'movie', 'The Heat', '2013', '6.6'], ['tt1160419', 'movie', 'Dune: Part One', '2021', '8.0'], ['tt0087182', 'movie', 'Dune', '1984', '6.3'],
  ['tt15239678', 'movie', 'Dune: Part Two', '2024', '8.5'], ['tt2802850', 'series', 'Fargo', '2014–2024', '8.8'], ['tt0116282', 'movie', 'Fargo', '1996', '8.1'], ['tt0211915', 'movie', 'Amélie', '2001', '8.3'], ['tt7366338', 'series', 'Chernobyl', '2019', '9.3'],
];
const full = ([id, type, name, y, r]) => ({ id, imdb_id: id, type, name, releaseInfo: y, imdbRating: r, genres: ['Drama'], cast: ['A B'], director: ['C D'], description: 'd', poster: 'http://insecure/x.jpg', trailers: [{ source: 'abcdefghijk', type: 'Trailer' }] });
const thin = ([id, type, name, y]) => ({ id, type, name, releaseInfo: y });
const cinemeta = (u) => {
  let m = /^https:\/\/v3-cinemeta\.strem\.io\/catalog\/(movie|series)\/top\/search=(.+)\.json$/.exec(u);
  if (m) { const q = normTitle(decodeURIComponent(m[2])).split(' ')[0]; return { metas: [...DB.filter((r) => r[1] === m[1] && normTitle(r[2]).includes(q)).map(thin), { id: 'kitsu:1', type: m[1], name: 'Not IMDb' }] }; }
  m = /^https:\/\/v3-cinemeta\.strem\.io\/meta\/(movie|series)\/(tt\d+)\.json$/.exec(u);
  if (m) return { meta: full(DB.find((r) => r[0] === m[2])) };
  throw new Error(`unexpected ${u}`);
};

test('search without a key', async () => {
  mock(cinemeta);
  const r = await search('fargo');
  assert.deepEqual(r.map((m) => m.id).sort(), ['tt0116282', 'tt2802850']); assert.equal(calls.length, 2);
  assert.ok(r.every((m) => /^https:/.test(m.poster) && m.background));
  assert.deepEqual((await search('fargo', { type: 'series' })).map((m) => m.type), ['series']);
  assert.deepEqual(await search('  '), []);
  mock((u) => (/series/.test(u) ? new TypeError('x') : cinemeta(u))); assert.equal((await search('heat'))[0].id, 'tt0113277');
  mock(() => new TypeError('x')); await assert.rejects(search('heat'), kind('network'));
});

test('search with a TMDB key', async () => {
  const tm = (u) => { if (/cinemeta/.test(u)) return cinemeta(u); if (/search\/movie/.test(u)) return { results: [{ id: 1, title: 'Heat', release_date: '1995-12-15', poster_path: '/p.jpg', overview: 'o' }, { id: 2, title: 'Heat Wave', release_date: '2022-01-01' }, { id: 3, title: 'Heat none' }] }; if (/search\/tv/.test(u)) return { results: [] }; return { imdb_id: { 1: 'tt0113277', 2: 'tt9999999' }[/movie\/(\d)/.exec(u)[1]] || null }; };
  mock(tm);
  const r = await search('heat', { type: 'movie', tmdbKey: 'abc' });
  assert.deepEqual(r.map((m) => m.id).sort(), ['tt0113277', 'tt2404463', 'tt9999999']); assert.equal(r.find((m) => m.id === 'tt0113277').description, 'o');
  mock((u) => (/cinemeta/.test(u) ? cinemeta(u) : { status: 401, body: { status_message: 'Invalid API key' } }));
  await assert.rejects(search('heat', { tmdbKey: 'bad' }), kind('key'));
});

test('resolve finds the right titles', async () => {
  mock(cinemeta);
  const asked = [{ title: 'Heat', year: 1995, type: 'movie', id: 'tt0000001' }, { title: 'Dune', year: 2021, type: 'movie' }, { title: 'Dune Part 2', year: 2023, type: 'movie' }, { title: 'Amelie', year: 2001, type: 'movie' }, { title: 'Chernobyl', year: 2019, type: 'movie' }, { title: 'Fargo', year: 2014, type: 'series' }, { title: 'Fargo', year: 1980, type: 'movie' }, { title: 'Totally Made Up', year: 2020, type: 'movie' }, { title: 'The Heat', year: 2013, type: 'movie' }, { title: 'Heat', year: 1995, type: 'movie' }];
  const seen = [], out = await resolve(asked, { onItem: (i, r) => seen.push([i, r]) });
  assert.deepEqual(out.map((r) => r.meta?.id || null).slice(0, 9), ['tt0113277', 'tt1160419', 'tt15239678', 'tt0211915', 'tt7366338', 'tt2802850', null, null, 'tt2404463']);
  assert.equal(out[9].meta, null); assert.equal(out[9].reason, 'Already in this row');
  assert.equal(out[6].reason, 'Only found with a different year'); assert.equal(out[7].reason, 'No match on IMDb'); assert.equal(out[4].reason, 'Found as a series');
  assert.equal(seen.length, 10); seen.forEach(([i, r]) => assert.equal(out[i], r));
  const h = out[0].meta; assert.equal(h.imdbRating, '8.3'); assert.equal(h.releaseInfo, '1995'); assert.match(h.poster, /^https:/); assert.deepEqual(h.trailers, [{ source: 'abcdefghijk', type: 'Trailer' }]);
});

test('resolve: at most four at a time, offline is an error, one miss is not', async () => {
  let now = 0, most = 0;
  mock(async (u) => { now++; most = Math.max(most, now); await new Promise((r) => setTimeout(r, 2)); now--; return cinemeta(u); });
  await resolve(Array.from({ length: 12 }, () => ({ title: 'Heat', year: 1995, type: 'movie' }))); assert.ok(most <= 4, String(most));
  mock(() => new TypeError('x')); await assert.rejects(resolve([{ title: 'Heat', year: 1995, type: 'movie' }]), kind('network'));
  mock((u) => (/Amelie/.test(u) ? new TypeError('x') : cinemeta(u)));
  const r = await resolve([{ title: 'Amelie', year: 2001, type: 'movie' }, { title: 'Heat', year: 1995, type: 'movie' }]);
  assert.equal(r[0].meta, null); assert.match(r[0].reason, /could not be reached/); assert.ok(r[1].meta);
  assert.deepEqual(await resolve([]), []);
});
