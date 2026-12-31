/* Queued publish: sends a finished build to GitHub straight from the browser.
 * The token goes only to api.github.com. It is never stored or logged here.
 * Classic script (window.QueuedPublish), also loads under require() for tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.QueuedPublish = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const API = 'https://api.github.com';
  const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');
  const fail = (text, status) => Object.assign(new Error(text), { status });

  function explain(status, body, res, what) {
    const said = body && body.message ? ` GitHub said: "${body.message}"` : '';
    if (status === 401) return 'GitHub did not accept the token. It may be mistyped, expired or deleted. Make a new one and paste it again.';
    if ((status === 403 || status === 429) && (status === 429 || (res.headers && res.headers.get('x-ratelimit-remaining') === '0') || /rate limit/i.test(said))) return 'GitHub is asking you to slow down. Wait a few minutes and try again.';
    if (status === 403) return what === 'gist' ? `This token may not create Gists. Give it the Gists permission (read and write).${said}` : `This token may not write to the repository. Give it access to this repository, with Contents set to "Read and write".${said}`;
    if (status === 404) return what === 'gist' ? 'GitHub refused to create the Gist. The token needs the Gists permission (read and write).' : 'GitHub cannot find that repository with this token. Check the owner and repository name, and that the token has access to it.';
    if (status === 409) return `The repository changed or was busy while publishing. Try again.${said}`;
    if (status === 422) return `GitHub could not accept the files. A branch rule may be blocking direct changes, or the branch name is not valid.${said}`;
    return `GitHub answered with an error (${status}). Try again in a moment.${said}`;
  }

  // One API call. `allow` lists error statuses that the caller handles itself (the result is then { status }).
  async function call(token, method, path, body, allow, what) {
    let res;
    try {
      res = await fetch(API + path, {
        method, cache: 'no-store',
        headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch (_) { throw fail('GitHub could not be reached. Check your connection, or whether a blocker is stopping api.github.com.', 0); }
    let data = null;
    try { data = await res.json(); } catch (_) { /* an empty answer is fine */ }
    if (res.ok) return data || {};
    if (allow && allow.includes(res.status)) return { status: res.status, message: (data && data.message) || '' };
    throw fail(explain(res.status, data, res, what), res.status);
  }

  async function toBase64(content) {
    const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : new Uint8Array(await content.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  const needToken = (token) => { const t = String(token || '').trim(); if (!t || /[^\x21-\x7e]/.test(t)) throw fail('Paste a GitHub token first.', 401); return t; };
  const tidy = (p) => String(p || '').split('/').map((x) => x.trim()).filter(Boolean);
  function safePath(parts) {
    if (parts.some((x) => x === '.' || x === '..' || x.toLowerCase() === '.git' || /[\\\u0000-\u001f]/.test(x))) throw fail('The folder or a file name is not usable. Use letters, numbers and dashes.', 422);
    return parts.join('/');
  }

  async function toRepo(o) {
    const token = needToken(o.token), owner = String(o.owner || '').trim(), repo = String(o.repo || '').trim().replace(/\.git$/, ''), branch = String(o.branch || 'main').trim(), say = o.onProgress || (() => {});
    if (!/^[\w-]+$/.test(owner) || !/^[\w.-]+$/.test(repo) || /^\.+$/.test(repo)) throw fail('Fill in the repository owner and name, for example "sam" and "queued".', 422);
    if (!/^[^\s~^:?*[\\]+$/.test(branch) || branch.includes('..') || /^\/|\/$/.test(branch)) throw fail('That branch name is not valid. "main" is the usual one.', 422);
    if (!o.files || !o.files.length) throw fail('There is nothing to publish yet. Add a row first.', 422);
    const dir = safePath(tidy(o.dir)), files = o.files.map((f) => ({ path: safePath([...tidy(dir), ...tidy(f.path)]), content: f.content }));
    const at = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, ref = encPath(branch);
    const api = (method, path, body, allow) => call(token, method, at + path, body, allow);

    say('Checking the repository…');
    const info = await api('GET', '');
    let head = await api('GET', `/git/ref/heads/${ref}`, null, [404, 409]);
    if (!head.object) { // no such branch, or a repository without any commit
      const base = info.default_branch && info.default_branch !== branch ? await api('GET', `/git/ref/heads/${encPath(info.default_branch)}`, null, [404, 409]) : head;
      if (base.object) head = await api('POST', '/git/refs', { ref: `refs/heads/${branch}`, sha: base.object.sha });
      else { // the Git Data API refuses empty repositories, so a first small file goes through the Contents API
        say('Setting up the empty repository…');
        const first = await api('PUT', '/contents/.nojekyll', { message: 'Set up the repository', content: '', branch });
        head = { object: { sha: first.commit.sha } };
      }
    }

    const tree = [];
    for (let i = 0; i < files.length; i++) {
      say(`Uploading ${i + 1} of ${files.length}…`);
      const text = typeof files[i].content === 'string';
      const blob = await api('POST', '/git/blobs', text ? { content: files[i].content, encoding: 'utf-8' } : { content: await toBase64(files[i].content), encoding: 'base64' });
      tree.push({ path: files[i].path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    for (let attempt = 0; ; attempt++) {
      say('Saving…');
      const parent = head.object.sha, commit = await api('GET', `/git/commits/${parent}`);
      const made = await api('POST', '/git/trees', { base_tree: commit.tree.sha, tree });
      if (made.sha === commit.tree.sha) break; // already published, nothing changed
      const next = await api('POST', '/git/commits', { message: o.message || `Publish ${dir || 'build'} from Queued`, tree: made.sha, parents: [parent] });
      const done = await api('PATCH', `/git/refs/heads/${ref}`, { sha: next.sha, force: false }, attempt ? [] : [409, 422]);
      if (!done.status) break;
      if (done.status === 422 && !/fast.?forward/i.test(done.message)) throw fail(explain(422, done, {}), 422);
      head = await api('GET', `/git/ref/heads/${ref}`); // someone else saved in between: build on top of that, once
    }
    say('Done.');
    return { baseUrl: `https://raw.githubusercontent.com/${owner}/${repo}/${ref}${dir ? '/' + encPath(dir) : ''}`, isPrivate: !!info.private };
  }

  // With gistId, updates that Gist in place, so its addresses stay the same. Files that are not named are left as they are.
  async function toGist(o) {
    const token = needToken(o.token), files = {}, id = String(o.gistId || '').trim();
    for (const [name, content] of Object.entries(o.files || {})) if (content) files[name] = { content };
    if (!Object.keys(files).length) throw fail('There is nothing to save yet.', 422);
    if (id && !/^[0-9a-f]{20,40}$/.test(id)) throw fail('That is not a valid Gist id.', 422);
    let g;
    if (id) {
      g = await call(token, 'PATCH', `/gists/${id}`, { ...(o.description ? { description: o.description } : {}), files }, [404], 'gist');
      if (g.status === 404) throw fail('That Gist cannot be updated. It was deleted, it belongs to another account, or this token may not change Gists. Check the token, or save to a new Gist (that gives a new address).', 404);
    } else g = await call(token, 'POST', '/gists', { description: o.description || 'Made with Queued', public: !!o.isPublic, files }, null, 'gist');
    const raw = {};
    // GitHub's raw_url ends in /raw/<commit>/<file>. Without the commit it always serves the newest version.
    for (const [name, f] of Object.entries(g.files || {})) raw[name] = String(f.raw_url).replace(/\/raw\/[0-9a-f]{40}\//, '/raw/');
    return { id: g.id, owner: (g.owner && g.owner.login) || '', htmlUrl: g.html_url, raw };
  }

  return { toRepo, toGist };
});
