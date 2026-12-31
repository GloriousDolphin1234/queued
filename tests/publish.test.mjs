import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const P = createRequire(import.meta.url)('../assets/publish.js');
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const json = (status, body, headers) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers });
// A small stand-in for GitHub's Git Data API.
function github(opt = {}) {
  const g = { log: [], blobs: [], refs: { main: 'c0' }, commits: { c0: 't0' }, trees: 0, conflicts: 0, info: { default_branch: 'main', private: false }, ...opt };
  globalThis.fetch = async (url, init) => {
    assert.ok(url.startsWith('https://api.github.com/'), url);
    assert.equal(init.headers.Authorization, 'Bearer tok');
    const path = url.slice('https://api.github.com'.length), body = init.body ? JSON.parse(init.body) : null, m = init.method;
    g.log.push(`${m} ${path}`);
    if (g.error) return json(g.error[0], { message: g.error[1] || 'no' }, g.error[2]);
    const sub = path.replace(/^\/repos\/[^/]+\/[^/]+/, '');
    if (m === 'GET' && sub === '') return json(200, g.info);
    if (m === 'GET' && sub.startsWith('/git/ref/heads/')) { const sha = g.refs[decodeURIComponent(sub.slice(15))]; return sha ? json(200, { object: { sha } }) : json(Object.keys(g.refs).length ? 404 : 409, { message: 'Git Repository is empty.' }); }
    if (m === 'POST' && sub === '/git/refs') { g.refs[body.ref.replace('refs/heads/', '')] = body.sha; return json(201, { object: { sha: body.sha } }); }
    if (m === 'PUT' && sub === '/contents/.nojekyll') { g.refs[body.branch] = 'c0'; return json(201, { commit: { sha: 'c0' } }); }
    if (m === 'POST' && sub === '/git/blobs') { g.blobs.push(body); return json(201, { sha: `b${g.blobs.length}` }); }
    if (m === 'GET' && sub.startsWith('/git/commits/')) return json(200, { tree: { sha: g.commits[sub.slice(13)] } });
    if (m === 'POST' && sub === '/git/trees') { g.tree = body; return json(201, { sha: g.same ? body.base_tree : `t${++g.trees}` }); }
    if (m === 'POST' && sub === '/git/commits') { const sha = `c${Object.keys(g.commits).length}`; g.commits[sha] = body.tree; g.commit = body; return json(201, { sha }); }
    if (m === 'PATCH') {
      if (g.conflicts-- > 0) { g.commits.other = 'tOther'; g.refs.main = 'other'; return json(422, { message: g.reason || 'Update is not a fast forward' }); }
      assert.equal(body.force, false); g.refs[decodeURIComponent(sub.slice('/git/refs/heads/'.length))] = body.sha; return json(200, {});
    }
    return json(500, { message: `unexpected ${m} ${path}` });
  };
  return g;
}
const args = (x) => ({ token: 'tok', owner: 'sam', repo: 'queued', branch: 'main', dir: 'builds/my build', files: [{ path: 'manifest.json', content: '{"n":"é"}' }], ...x });

test('all files go into one commit on top of the branch', async () => {
  const g = github(), said = [];
  const png = new Uint8Array(70000).map((_, i) => i % 256);
  const out = await P.toRepo(args({ files: [{ path: 'manifest.json', content: '{"n":"é"}' }, { path: 'covers/a.png', content: new Blob([png]) }], onProgress: (t) => said.push(t) }));
  assert.equal(out.baseUrl, 'https://raw.githubusercontent.com/sam/queued/main/builds/my%20build');
  assert.deepEqual(g.tree, { base_tree: 't0', tree: [{ path: 'builds/my build/manifest.json', mode: '100644', type: 'blob', sha: 'b1' }, { path: 'builds/my build/covers/a.png', mode: '100644', type: 'blob', sha: 'b2' }] });
  assert.deepEqual(g.blobs[0], { content: '{"n":"é"}', encoding: 'utf-8' });
  assert.equal(g.blobs[1].encoding, 'base64');
  assert.deepEqual(new Uint8Array(Buffer.from(g.blobs[1].content, 'base64')), png);
  assert.deepEqual(g.commit.parents, ['c0']);
  assert.equal(g.refs.main, 'c1');
  assert.ok(said.length >= 3 && !said.join().includes('tok'));
});

test('a missing branch is created from the default branch', async () => {
  const g = github(), out = await P.toRepo(args({ branch: 'feat/x y'.replace(' ', '-'), dir: '' }));
  assert.ok(g.log.includes('POST /repos/sam/queued/git/refs'));
  assert.equal(g.refs['feat/x-y'], 'c1'); assert.equal(g.refs.main, 'c0');
  assert.equal(out.baseUrl, 'https://raw.githubusercontent.com/sam/queued/feat/x-y');
});

test('an empty repository is set up first', async () => {
  const g = github({ refs: {} });
  await P.toRepo(args());
  assert.ok(g.log.includes('PUT /repos/sam/queued/contents/.nojekyll'));
  assert.equal(g.refs.main, 'c1');
});

test('one clash is retried on top of the newer commit, a second one is reported', async () => {
  let g = github({ conflicts: 1 });
  await P.toRepo(args());
  assert.deepEqual(g.commit.parents, ['other']); assert.equal(g.tree.base_tree, 'tOther');
  assert.equal(g.blobs.length, 1, 'files are uploaded once');
  github({ conflicts: 2 });
  await assert.rejects(P.toRepo(args()), { status: 422 });
});

test('a branch rule is not retried', async () => {
  const g = github({ conflicts: 1, reason: 'Repository rule violations found' });
  await assert.rejects(P.toRepo(args()), /branch rule/);
  assert.equal(g.log.filter((x) => x.startsWith('PATCH')).length, 1);
});

test('publishing the same build twice makes no empty commit', async () => {
  const g = github({ same: true }); await P.toRepo(args());
  assert.equal(g.commit, undefined);
});

test('errors are plain sentences and never contain the token', async () => {
  for (const [error, want] of [[[401], /did not accept the token/], [[403], /Contents set to "Read and write"/], [[403, 'API rate limit exceeded', { 'x-ratelimit-remaining': '0' }], /slow down/], [[404], /cannot find that repository/], [[409], /Try again/], [[422], /could not accept/], [[503], /503/]]) {
    github({ error });
    await assert.rejects(P.toRepo(args()), (e) => { assert.match(e.message, want); assert.equal(e.status, error[0]); assert.doesNotMatch(e.message, /tok\b/); return true; });
  }
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(P.toRepo(args()), /could not be reached/);
});

test('bad input stops before any request', async () => {
  globalThis.fetch = async () => assert.fail('no request expected');
  for (const x of [{ token: ' ' }, { owner: '../x' }, { repo: '..' }, { branch: 'a b' }, { files: [] }, { dir: '../up' }, { files: [{ path: 'a/../../b', content: '' }] }]) await assert.rejects(P.toRepo(args(x)), (e) => e.message !== 'no request expected');
});

test('a Gist returns raw addresses without the commit', async () => {
  let sent; const sha = 'a'.repeat(40);
  globalThis.fetch = async (url, init) => { assert.equal(url, 'https://api.github.com/gists'); sent = JSON.parse(init.body); return json(201, { id: '1', owner: { login: 'sam' }, html_url: 'https://gist.github.com/sam/1', files: { 'w.json': { raw_url: `https://gist.githubusercontent.com/sam/1/raw/${sha}/w.json` } } }); };
  const out = await P.toGist({ token: 'tok', files: { 'w.json': '{}' } });
  assert.deepEqual(sent, { description: 'Made with Queued', public: false, files: { 'w.json': { content: '{}' } } });
  assert.deepEqual(out, { id: '1', owner: 'sam', htmlUrl: 'https://gist.github.com/sam/1', raw: { 'w.json': 'https://gist.githubusercontent.com/sam/1/raw/w.json' } });
});

test('an existing Gist is updated in place, with a clear answer when that is not possible', async () => {
  const id = 'ab'.repeat(16), args = { token: 'tok', gistId: id, files: { 'queued-build.json': '{"v":1}' } }; let seen;
  globalThis.fetch = async (url, init) => { seen = [init.method, url, JSON.parse(init.body)]; return json(200, { id, owner: { login: 'sam' }, html_url: `https://gist.github.com/sam/${id}`, files: {} }); };
  const out = await P.toGist(args);
  assert.deepEqual(seen, ['PATCH', `https://api.github.com/gists/${id}`, { files: { 'queued-build.json': { content: '{"v":1}' } } }]);
  assert.equal(out.id, id); assert.equal(out.owner, 'sam');
  globalThis.fetch = async () => json(404, { message: 'Not Found' });
  await assert.rejects(P.toGist(args), (e) => e.status === 404 && /deleted, it belongs to another account/.test(e.message));
  globalThis.fetch = async () => assert.fail('no request expected');
  await assert.rejects(P.toGist({ ...args, gistId: '../user' }), /valid Gist id/);
});
