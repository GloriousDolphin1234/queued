import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), P = require('../assets/plan.js'), E = require('../assets/engine.js');
const index = JSON.parse(fs.readFileSync(new URL('../catalogs_index.json', import.meta.url)));
const all = new Map();
index.catalogs.forEach((c) => JSON.parse(fs.readFileSync(new URL(`../${c.path}`, import.meta.url))).metas.forEach((m) => all.has(m.id) || all.set(m.id, m)));
const pool = [...all.values()], ids = new Set(index.catalogs.map((c) => c.id));
const kind = (k) => (e) => { assert.equal(e.kind, k, e.message); return true; };
const local = (d) => { const r = P.local(d, index, pool); assert.deepEqual(r.state, E.cleanState(r.state), 'state is clean'); assert.ok(r.state.rows.length && r.state.rows.length <= 20); r.state.rows.forEach((x) => { assert.ok(x.s.length || x.m.length >= 4); x.s.forEach((s) => assert.ok(ids.has(s))); }); assert.deepEqual(r, P.local(d, index, pool)); [r.state.n, ...r.understood, ...r.notes, ...r.state.rows.map((x) => x.n)].forEach((s) => assert.doesNotMatch(s, /[·•—]|undefined/)); return r; };
const rowNames = (r) => r.state.rows.map((x) => x.n), sources = (r) => r.state.rows.flatMap((x) => x.s);

// Titles the fake Cinemeta knows.
const DB = [['tt0113277', 'movie', 'Heat', '1995'], ['tt0240772', 'movie', "Ocean's Eleven", '2001'], ['tt5753856', 'series', 'Dark', '2017-2020']];
let asked = [];
const net = (fail) => { asked = []; globalThis.fetch = async (url, { signal } = {}) => {
  asked.push(String(url)); if (signal?.aborted) throw Object.assign(new Error('x'), { name: 'AbortError' }); if (fail) throw new TypeError('offline');
  const m = /catalog\/(\w+)\/top\/search=(.+)\.json/.exec(url), d = /meta\/\w+\/(tt\d+)/.exec(url), row = ([id, type, name, releaseInfo]) => ({ id, type, name, releaseInfo });
  return { ok: true, status: 200, json: async () => (m ? { metas: DB.filter((x) => x[1] === m[1] && x[2].toLowerCase() === decodeURIComponent(m[2]).toLowerCase()).map(row) } : { meta: row(DB.find((x) => x[0] === d[1])) }) };
}; };

test('the prompt holds the wish, every library row and the rules', () => {
  const p = P.prompt('cozy """ nights\nand heists', index);
  index.catalogs.forEach((c) => assert.ok(p.includes(`${c.id} (`), c.id));
  assert.ok(p.includes('cozy " nights and heists')); assert.match(p, /JSON only/); assert.ok(p.length < 6000);
  const example = P.parse(p.slice(p.lastIndexOf('\n{"name"')), index); assert.equal(example.plan.rows.length, 2); assert.deepEqual(example.notes, []);
});

test('parse accepts chatter and checks everything', () => {
  const a = { name: '<b>Movie\u202e nights</b>', minRating: 99, years: [2020, '1990'], dedupe: true, rows: [
    { name: 'x'.repeat(300), type: 'Movies', library: ['genre-comedy', 'made-up', 'anime-series'], group: 'g'.repeat(90), shape: 'round', cover: 'neon' },
    { name: 'Big', type: 'movie', titles: Array.from({ length: 30 }, (_, i) => ({ title: `T${i}`, year: 2000, id: 'tt0000001' })) },
    { name: 'Empty', type: 'movie', library: ['nope'] }, null, 'text', { name: 'Shows', library: 'anime-series', titles: ['Dark (2017)', { title: '' }, 5, null] }] };
  const { plan, notes } = P.parse(`Sure!\n\`\`\`json\n${JSON.stringify(a)}\n\`\`\`\nEnjoy {it}!`, index);
  assert.equal(plan.name, 'b Movie nights /b'); assert.equal(plan.minRating, 9); assert.deepEqual(plan.years, [1990, 2020]); assert.equal(plan.dedupe, true);
  assert.deepEqual(plan.rows[0], { name: 'x'.repeat(60), type: 'movie', library: ['genre-comedy'], group: 'g'.repeat(40), cover: 'neon' });
  assert.equal(plan.rows[1].titles.length, 20); assert.deepEqual(plan.rows[1].titles[0], { title: 'T0', year: 2000, type: 'movie' });
  assert.equal(plan.rows[2].type, 'series'); assert.deepEqual(plan.rows[2].titles[0], { title: 'Dark', year: 2017, type: 'series' }); assert.equal(plan.rows.length, 3);
  assert.equal(notes.length, 5, notes.join(' | '));
});

test('parse: other shapes, cut off answers and nonsense', () => {
  assert.equal(P.parse('[{"name":"A","library":["a24"]}]', index).plan.rows.length, 1);
  const cut = P.parse('{"name":"N","rows":[{"name":"A","type":"movie","library":["a24"]},{"name":"B","type":"movie","titles":[{"title":"He', index); assert.equal(cut.plan.rows.length, 1); assert.match(cut.notes[0], /cut off/);
  assert.equal(P.parse(JSON.stringify({ rows: Array.from({ length: 50 }, () => ({ library: ['a24'] })) }), index).plan.rows.length, 20);
  for (const bad of ['', null, 'I cannot help.', '{"rows":[]}', '{"rows":[{"name":"x","library":["nope"]}]}', '{"rows":{"a":1}}', '['.repeat(90000), '{"a":'.repeat(20000)]) assert.throws(() => P.parse(bad, index), kind('answer'));
  assert.equal({}.polluted, undefined); P.parse('{"__proto__":{"polluted":1},"rows":[{"library":["a24"],"group":"__proto__"},{"library":["pixar"],"group":"__proto__","shape":"poster"}]}', index); assert.equal({}.polluted, undefined);
});

test('toBuild looks titles up and reports what is missing', async () => {
  net();
  const plan = { name: 'Plan', dedupe: true, minRating: 7, years: [1990, 9999], rows: [
    { name: 'Comedy', type: 'movie', library: ['genre-comedy'], group: 'Genres', shape: 'poster' },
    { name: 'One last job', type: 'movie', titles: [{ title: 'Heat', year: 1995, type: 'movie', id: 'tt9999999' }, { title: "Ocean's Eleven", year: 2001, type: 'movie' }, { title: 'Invented', year: 2001, type: 'movie' }], cover: 'neon', shape: 'wide' },
    { name: 'Drama', type: 'movie', library: ['genre-drama'], group: 'Genres' },
    { name: 'Gone', type: 'movie', titles: [{ title: 'Invented', year: 2001, type: 'movie' }] },
    { name: 'Again', type: 'movie', titles: [{ title: 'Heat', year: 1995, type: 'movie' }], group: 'Alone' }] };
  const steps = [], r = await P.toBuild(plan, index, { onProgress: (x) => steps.push(x) });
  assert.deepEqual(r.state, E.cleanState(r.state)); assert.deepEqual(r.state.rows.map((x) => x.n), ['Comedy', 'Drama', 'One last job', 'Again']);
  assert.deepEqual(r.state.rows[2].m.map((x) => x[0]), ['tt0113277', 'tt0240772']); assert.equal(r.state.rows[3].g, undefined); assert.deepEqual(r.state.gs, { Genres: 'poster' });
  assert.equal(r.state.d, 1); assert.deepEqual(r.state.y, [1990, 9999]); assert.equal(r.state.r, undefined);
  assert.deepEqual(r.covers['one-last-job'], { theme: 'neon', shape: 'wide' });
  assert.deepEqual(r.missing, [{ row: 'One last job', title: 'Invented', year: 2001 }, { row: 'Gone', title: 'Invented', year: 2001 }]);
  assert.ok(r.notes.some((n) => /"Gone"/.test(n)) && r.notes.some((n) => /minimum rating/.test(n)));
  assert.equal(steps.at(-1).done, 5); assert.equal(steps.at(-1).total, 5); assert.ok(steps.every((s, i) => !i || s.done >= steps[i - 1].done));
  assert.ok(!asked.some((u) => /tt9999999/.test(u))); assert.equal(asked.filter((u) => /search=Heat/.test(u)).length, 1);
  assert.equal((await P.toBuild(plan, index, { ratings: true })).state.r, 7);
});

test('toBuild offline, aborted and hopeless', async () => {
  const custom = { name: 'P', rows: [{ name: 'A', type: 'movie', titles: [{ title: 'Heat', year: 1995, type: 'movie' }] }] };
  net(true); await assert.rejects(P.toBuild(custom, index), kind('network'));
  const r = await P.toBuild({ ...custom, rows: [...custom.rows, { name: 'L', type: 'movie', library: ['a24'] }] }, index); assert.equal(r.state.rows.length, 1); assert.ok(r.notes.some((n) => /could not be reached/.test(n)));
  net(); await assert.rejects(P.toBuild({ name: 'P', rows: [{ name: 'A', type: 'movie', titles: [{ title: 'No', year: 1, type: 'movie' }] }] }, index), kind('answer'));
  const c = new AbortController(); c.abort(); await assert.rejects(P.toBuild(custom, index, { signal: c.signal }), (e) => e.name === 'AbortError');
});

test('local: library rows, own rows, groups and limits', () => {
  let r = local('I love 90s action, korean movies and cozy shows. Netflix and HBO. No horror please');
  assert.ok(sources(r).includes('streaming-netflix') && sources(r).includes('streaming-hbo-max') && !sources(r).includes('genre-horror'));
  assert.ok(rowNames(r).includes('90s action movies') && rowNames(r).includes('Korean movies') && rowNames(r).includes('Cozy series')); assert.equal(r.state.rows.filter((x) => x.g === 'Streaming services').length, 2);
  r = local('heist movies, tom hanks, nothing before 1990, no duplicates'); assert.deepEqual(r.state.y, [1990, 9999]); assert.equal(r.state.d, 1);
  r.state.rows.filter((x) => x.m).forEach((x) => x.m.forEach((m) => assert.ok(m[2] >= 1990)));
  r = local('only movies: comedies, thrillers, sci-fi, best of the 80s, oscar winners'); assert.ok(r.state.rows.every((x) => x.t === 'movie')); assert.ok(sources(r).includes('best-picture-winners') && sources(r).includes('best-of-the-80s')); assert.equal(r.state.r, undefined);
  r = local('all streaming services'); assert.equal(r.state.rows.filter((x) => x.g === 'Streaming services').length, index.catalogs.filter((c) => c.category === 'streaming').length);
});

test('local: children only see children things', () => {
  for (const d of ['kids setup for my 5 year old, disney and pixar, nothing scary', 'cartoons for toddlers', 'something for kids']) {
    const r = local(d); assert.ok(r.state.rows.length >= 4, d); assert.ok(!sources(r).some((s) => /trending|horror|thriller|netflix|crime/.test(s)));
    const grown = pool.filter((m) => m.genres.some((g) => /Horror|Crime|War|Thriller/.test(g)) || /^(Fullmetal|Attack on|South Park|Arcane)/.test(m.name)).map((m) => m.id);
    r.state.rows.forEach((x) => (x.m || []).forEach((m) => assert.ok(!grown.includes(m[0]), `${d}: ${m[1]}`)));
  }
});

test('local: names what the library is too small for', () => {
  const small = pool.filter((m) => !/zombie|undead|dead|28 |last of us|kingdom|busan|infect|outbreak|legend/i.test(`${m.name} ${m.description}`)), r = P.local('horror and zombies and westerns', index, small);
  assert.match(r.notes.join(' '), /too few titles for a row of: zombies/); assert.ok(!r.understood.includes('Zombies'));
});

test('the scripts load as plain browser scripts', async () => {
  const vm = await import('node:vm'), w = {}; w.self = w; w.window = w; const ctx = vm.createContext(w);
  for (const f of ['vendor/lz-string.min', 'engine', 'covers', 'mood', 'ai', 'plan']) vm.runInContext(fs.readFileSync(new URL(`../assets/${f}.js`, import.meta.url), 'utf8'), ctx);
  assert.ok(w.QueuedMood.match && w.QueuedAI.complete); assert.ok(w.QueuedPlan.local('comedy', index, pool).state.rows.length); assert.match(w.QueuedPlan.prompt('x', index), /neon/);
});

test('local: says so when little is understood', () => {
  for (const d of ['', 'asdf qwer', null]) { const r = local(d); assert.deepEqual(r.understood, []); assert.match(r.notes[0], /balanced starter/); assert.ok(r.state.rows.length >= 8); }
  assert.match(local('anime fan').notes[0], /popular rows/);
});
