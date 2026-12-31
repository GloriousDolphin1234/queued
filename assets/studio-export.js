/* Export: an address for the build, steps for each app, opening an existing setup, share links and backups. */
(() => {
  'use strict';
  const S = window.Studio, Q = window.QueuedEngine, Pub = window.QueuedPublish, { $, h, link } = S;
  const token = { get: (k) => { try { return sessionStorage.getItem('queued.' + k) || ''; } catch { return ''; } }, set: (k, v) => { try { if (v) sessionStorage.setItem('queued.' + k, v); else sessionStorage.removeItem('queued.' + k); } catch { /* typed again next time */ } } };
  const base = () => location.href.split(/[?#]/)[0], siteUrl = () => new URL('manifest.json', base()).href;
  const cleanUrl = (u) => { u = String(u || '').trim(); if (!u) return ''; if (!/^https?:\/\//i.test(u)) u = 'https://' + u; try { const x = new URL(u); return (x.origin + x.pathname.replace(/\/(c|g)\/.*$/, '').replace(/(\/tiles)?\/manifest\.json$/, '')).replace(/\/+$/, ''); } catch { return ''; } };
  const worker = () => cleanUrl(S.prefs.worker || S.index.addon.worker);
  // Where this build lives. The visitor's own choice first, then a place it already has, then whatever needs no set-up.
  const ready = (p) => { const b = siteBuild(p); return b.same || b.sameTiles; };
  const host = (p = S.profile()) => p.host || (p.published ? 'github' : p.gist && worker() ? 'gist' : ready(p) ? 'site' : worker() ? 'worker' : 'none');
  const setHost = (v) => { const p = S.profile(); if (v) p.host = v; else delete p.host; status = null; S.changed(); };
  // `at` worker: the ordinary link, which has no headings in it. Everything else depends on the headings too.
  const mark = (p, at) => Q.hash(JSON.stringify([at === 'worker' ? Q.withoutLayout(S.state(p)) : S.state(p), at === 'github' && p.covers]));
  const keep = (id, fn) => { const p = S.store.profiles.find((x) => x.id === id); if (p) { fn(p); S.changed(); } }; // undo may have swapped the object while we waited

  // url: one catalog per row. tiles: the same build with its headings as collections, for AIOStreams' own app and Jellyfin apps.
  // Stremio and Nuvio must never get the tiles address: they would show each tile as a broken movie.
  const pair = (at, base) => ({ host: at, url: base && `${base}/manifest.json`, tiles: base && `${base}/tiles/manifest.json` });
  S.address = (p = S.profile()) => {
    const at = host(p), w = worker();
    if (at === 'none') return { host: at, url: '', tiles: '' };
    if (at === 'worker') return { host: at, url: w && `${w}/c/${Q.encodeState(Q.withoutLayout(S.state(p)))}/manifest.json`, tiles: w && `${w}/c/${Q.encodeState(S.state(p))}/tiles/manifest.json` };
    if (at === 'gist') return pair(at, w && p.gist ? `${w}/g/${p.gist.owner}/${p.gist.id}` : '');
    if (at === 'github') { const a = pair(at, p.published ? p.published.baseUrl : ''); return a.url && !p.published.tiles ? { ...a, tiles: '' } : a; }
    const a = pair(at, siteUrl().replace('/manifest.json', '')); return S.index.tiles ? a : { ...a, tiles: '' };
  };
  const changedSince = (p, at) => { const x = p.exported || {}; if (at === 'worker') return (!!x.worker && x.worker !== mark(p, 'worker')) || (!!x.tiles && x.tiles !== mark(p, 'tiles')); const e = at === 'gist' ? p.gist && p.gist.mark : at === 'github' ? p.published && p.published.mark : null; return !!e && e !== mark(p, at); };
  const exported = (kind = 'worker') => { if (host() === 'worker') { const p = S.profile(); const now = { worker: mark(p, 'worker'), tiles: mark(p, 'tiles') }, had = p.exported || {}; p.exported = Object.fromEntries(Object.entries(now).filter(([k, v]) => k === kind || had[k] === v)); S.save(); render(); } };

  // What this site's own address can carry: untouched library rows that are in its manifest.
  function siteBuild(p = S.profile()) {
    const st = S.state(p), ids = new Set(S.siteRows().map((r) => r.i)), rows = Q.active(st).rows, ok = rows.filter((r) => r.s.length === 1 && !r.m && ids.has(r.s[0]) && S.cat(r.s[0]).type === r.t);
    const state = Q.cleanState({ ...st, d: 0, r: 0, y: null, rows: ok.map((r) => ({ ...r, i: r.s[0] })) });
    const same = !st.d && !st.r && !st.y && !st.k && JSON.stringify(rows.map((r) => [r.a ? '' : r.i, r.n])) === JSON.stringify(S.siteRows().map((r) => [r.i, r.n]));
    const look = (l) => JSON.stringify(l.map((r) => [r.s, r.n, r.t, r.g || '', !!r.m, r.a || ''])), own = S.siteLayout(), plain = !st.d && !st.r && !st.y && !st.k;
    const sameTiles = !!own && plain && !rows.some((r) => r.c) && look(rows) === look(own.rows) && JSON.stringify(st.gs || {}) === JSON.stringify(Q.cleanState(own).gs || {});
    return { state, left: rows.length - ok.length, same, sameTiles, src: new Map(state.rows.map((r) => [r.i, r.s[0]])) };
  }

  const btn = (text, fn, cls, more) => h('button', { type: 'button', class: `btn ${cls || ''}`, data: { k: 'b' + text }, onclick: fn, ...more }, text);
  const field = (id, label, value, on, more) => h('div', null, h('label', { class: 'label', for: id }, label), h('input', { id, class: 'field', value, autocomplete: 'off', spellcheck: 'false', data: { k: id }, onchange: (e) => on(e.target.value.trim()), ...more }));
  const note = (level, ...x) => h('p', { class: `note ${level}` }, x);

  // ---- Step 3: one question, then the steps for that app ----
  const APPS = [['stremio', 'Stremio'], ['nuvio', 'Nuvio'], ['aiostreams', 'AIOStreams'], ['odin', 'Odin'], ['more', 'Another app']];
  let hosting = false;
  const HOSTS = [['site', 'This site', 'The ready-made rows as they are. Nothing to set up.'], ['github', 'Your GitHub', 'Free. The address never changes, and your own covers come along.'], ['worker', 'A link', 'Free with a Cloudflare Worker. The build sits inside the address, so an edit makes a new one.'], ['gist', 'A fixed link', 'Free with a Cloudflare Worker and a GitHub Gist. The address never changes.']];
  const formFor = (at, p) => (at === 'worker' ? workerForm() : at === 'gist' ? gistForm(p) : at === 'github' ? githubForm(p) : at === 'site' && !ready(p) ? note('warn', 'This address carries the ready-made rows of this site, not your changes.') : null);
  function render() {
    if (S.step !== 'install') return;
    const p = S.profile(), at = host(p), a = S.address(p), app = APPS.some(([v]) => v === S.prefs.app) ? S.prefs.app : '';
    S.fill($('apps'), APPS.map(([v, t]) => h('button', { type: 'button', class: 'app', 'aria-pressed': String(v === app), data: { k: v }, onclick: () => { S.prefs.app = v; S.savePrefs(); render(); if (innerWidth < 900) $('installBody').scrollIntoView({ block: 'start', behavior: 'smooth' }); } }, t)));
    $('apps').classList.toggle('chosen', !!app); if (!app) return S.fill($('installBody'));
    if (!Q.active(p.state).rows.length) return S.fill($('installBody'), h('p', null, 'Your home screen has no rows yet.'), btn('Add a row', () => { S.go('edit'); S.openAdd({}); }, 'btn-primary'));
    const fresh = a.url && !changedSince(p, at);
    const place = at === 'none' ? needsPlace() : !a.url || at === 'gist' || at === 'github' ? h('section', { class: 'stack' }, h('h2', null, { github: 'Save it on GitHub', worker: 'Connect your Worker', gist: 'Save a fixed link' }[at]), formFor(at, p)) : null;
    S.fill($('installBody'), changedSince(p, at) && note('warn', h('strong', null, 'You changed this build since you installed it. '), at === 'worker' ? 'Its address is new too. Copy it again and replace the old one in your app.' : at === 'gist' ? 'Press Update. Your address stays the same.' : 'Press Publish to GitHub. Your address stays the same.'),
      place && !fresh && place, a.url && h('section', { class: 'stack', id: 'appSteps' }, steps(app, a)),
      at !== 'none' && h('div', { class: 'hosted' }, h('button', { type: 'button', class: 'linky', 'aria-expanded': String(hosting), data: { k: 'hosting' }, onclick: () => { hosting = !hosting; render(); } }, 'Change how it is hosted'), hosting && h('div', { class: 'stack' }, h('div', { class: 'choices', role: 'radiogroup', 'aria-label': 'Where the build lives' }, HOSTS.map(([v, t, d]) => h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'host', value: v, checked: at === v, data: { k: 'h' + v }, onchange: () => setHost(v) }), h('span', null, h('strong', null, t), h('span', { class: 'hint' }, d))))), place && fresh ? place : !place ? formFor(at, p) : null)));
  }
  const needsPlace = () => h('section', { class: 'stack' }, h('h2', null, 'Your build needs a home'), h('p', null, 'You made this one yourself, so apps need an address where it lives. Both ways are free, and you do this once.'),
    h('div', { class: 'ways' }, h('button', { type: 'button', class: 'way', data: { k: 'wg' }, onclick: () => setHost('github') }, h('strong', null, 'Save it on GitHub'), h('span', { class: 'hint' }, 'Needs a free GitHub account.')), h('button', { type: 'button', class: 'way', data: { k: 'ww' }, onclick: () => setHost('worker') }, h('strong', null, 'Use a Cloudflare Worker'), h('span', { class: 'hint' }, 'Needs a free Cloudflare account. After that every build gets a link at once.'))),
    h('p', { class: 'hint' }, 'In a hurry? ', h('button', { type: 'button', class: 'linky', onclick: () => setHost('site') }, 'Install the ready-made rows'), ' without your changes.'));
  const repoGuess = () => { const m = /^([^.]+)\.github\.io$/.exec(location.hostname); return m ? { owner: m[1], repo: location.pathname.split('/')[1] || `${m[1]}.github.io` } : {}; };
  const guide = () => { const g = repoGuess(); return g.owner ? link(`https://github.com/${g.owner}/${g.repo}#readme`, 'the project README') : 'the project README'; };
  function workerField() {
    const own = S.index.addon.worker;
    return [field('workerUrl', 'Worker address', S.prefs.worker || own || '', (v) => { S.prefs.worker = cleanUrl(v) === cleanUrl(own) ? '' : cleanUrl(v); S.savePrefs(); S.refresh(); }, { placeholder: 'https://queued.your-name.workers.dev', inputmode: 'url' }),
      own && !S.prefs.worker ? h('p', { class: 'hint' }, 'This site already runs a Worker, so there is nothing to set up.') : !worker() && h('p', { class: 'hint' }, 'The one extra step: put this project’s Worker on a free Cloudflare account and paste its address here. The steps are in ', guide(), '.')];
  }
  const workerForm = () => h('div', { class: 'stack' }, workerField());
  const tokenField = (id, name) => h('div', null, h('label', { class: 'label', for: id }, 'GitHub token'), h('input', { id, class: 'field', type: 'password', autocomplete: 'off', spellcheck: 'false', value: token.get(name), data: { k: id }, oninput: (e) => token.set(name, e.target.value.trim()) }));
  const keyWarning = (p) => p.rpdb && S.keys.rpdb && note('bad', 'Your RPDB key will be readable in the saved files. Turn RPDB off under Filters to leave it out.');

  // Status of the running save. Updated in place: a full redraw on every step would interrupt typing.
  let status = null, busy = false;
  const statusLine = () => h('p', { class: `note ${status ? status.level : ''}`, role: 'status', id: 'saveStatus', hidden: !status }, status ? status.text : '');
  const say = (level, text) => { status = { level, text }; const e = $('saveStatus'); if (e) { e.hidden = false; e.className = `note ${level}`; e.textContent = text; } };
  const need = (id, text) => { say('bad', text); $(id).focus(); };

  function gistForm(p) {
    return h('div', { class: 'stack' }, workerField(), p.gist && h('p', { class: 'hint' }, 'This build is saved in ', link(`https://gist.github.com/${p.gist.owner}/${p.gist.id}`, 'your Gist'), '.'), tokenField('gistToken', 'gist'),
      h('p', { class: 'hint' }, 'Forgotten when you close this tab. ', link('https://github.com/settings/tokens/new?scopes=gist&description=Queued', 'Make a classic token'), ' with only the gist scope. The Gist holds the build and the Worker turns it into an addon. A Gist alone cannot be one.'),
      keyWarning(p), btn(busy ? 'Saving' : p.gist ? 'Update' : 'Save to a Gist', saveGist, 'btn-primary', { disabled: busy, id: 'gistBtn' }), statusLine());
  }
  const studioFile = (p) => JSON.stringify(S.state(p, false), null, 1); // with headings, without the key: this is what the studio opens again
  async function saveGist() {
    const p = S.profile(), t = token.get('gist'), sign = mark(p, 'gist'); if (!worker()) return need('workerUrl', 'Enter your Worker address first.'); if (!t) return need('gistToken', 'Enter a GitHub token first.');
    if (!p.state.rows.length) return say('bad', 'Add a row before you save.');
    const files = { 'queued-build.json': JSON.stringify(S.state(p), null, 1), 'queued-studio.json': studioFile(p) }, first = !p.gist;
    if (p.gist) files['fusion-widgets.json'] = JSON.stringify(layoutFiles(p).fusion, null, 2);
    busy = true; status = null; render();
    try {
      const g = await Pub.toGist({ token: t, description: `${S.index.addon.name}: ${p.name}`, files, isPublic: false, gistId: p.gist && p.gist.id });
      busy = false; status = { level: 'ok', text: first ? 'Saved. Your address is ready below.' : 'Updated. Changes can take up to 15 minutes to reach your app.' };
      keep(p.id, (q) => { q.gist = { id: g.id, owner: g.owner, mark: sign }; }); S.toast(first ? 'Saved to a Gist' : 'Updated');
    } catch (e) { busy = false; status = { level: 'bad', text: e.message }; render(); }
  }

  function githubForm(p) {
    const g = { ...repoGuess(), branch: 'main', ...S.prefs.gh }, set = (k) => (v) => { S.prefs.gh = { ...S.prefs.gh, [k]: v }; S.savePrefs(); };
    return h('div', { class: 'stack' }, h('p', { class: 'hint' }, 'Saves the finished files and your covers in a public repository of yours.'),
      h('div', { class: 'cols' }, field('ghOwner', 'Owner', g.owner || '', set('owner')), field('ghRepo', 'Repository', g.repo || '', set('repo'))),
      h('div', { class: 'cols' }, field('ghBranch', 'Branch', g.branch, set('branch')), field('ghDir', 'Folder', p.dir || `builds/${Q.slug(p.name)}`, (v) => { p.dir = v.replace(/^\/+|\/+$/g, ''); S.save(); })),
      tokenField('ghToken', 'repo'),
      h('p', { class: 'hint' }, 'Forgotten when you close this tab. ', link('https://github.com/settings/personal-access-tokens/new', 'Make a fine-grained token'), ' for this one repository, with Contents set to read and write.'),
      keyWarning(p), btn(busy ? 'Publishing' : 'Publish to GitHub', publish, 'btn-primary', { disabled: busy, id: 'publishBtn' }), statusLine());
  }
  async function publish() {
    const p = S.profile(), v = (id) => $(id).value.trim(), owner = v('ghOwner'), repo = v('ghRepo'), branch = v('ghBranch') || 'main', dir = v('ghDir').replace(/^\/+|\/+$/g, ''), t = token.get('repo');
    if (!owner) return need('ghOwner', 'Enter the owner of the repository.'); if (!repo) return need('ghRepo', 'Enter the name of the repository.'); if (!t) return need('ghToken', 'Enter a GitHub token first.');
    if (!Q.active(p.state).rows.length) return say('bad', 'Add a row before you publish.');
    S.prefs.gh = { owner, repo, branch }; p.dir = dir; S.savePrefs(); busy = true; status = { level: '', text: 'Preparing the files' }; render();
    try {
      await S.load(S.neededIds(p)); if (S.neededIds(p).some((id) => S.failed.has(id))) throw new Error('Some rows could not be loaded, so nothing was published. Reload the page and try again.');
      const state = S.state(p), sign = mark(p, 'github'), comp = Q.compile(state, S.sources), on = Q.active(state).rows, addonId = Q.fixedId(S.index.addon, `p${owner}/${repo}/${dir}`);
      const files = [{ path: 'manifest.json', content: JSON.stringify(Q.manifest(state, S.index.addon, { id: addonId, behaviorHints: { configurable: false } }), null, 1) }, { path: 'queued-studio.json', content: studioFile(p) },
        ...comp.map((r) => ({ path: `catalog/${r.type}/${r.id}.json`, content: JSON.stringify({ metas: r.metas }) }))];
      for (const [i, r] of on.entries()) { say('', `Drawing cover ${i + 1} of ${on.length}`); files.push({ path: `covers/${r.i}.png`, content: await S.coverPng(S.coverOf(p.state.rows.find((x) => x.i === r.i), p)) }); }
      const at = `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(branch).replace(/%2F/g, '/')}${dir ? '/' + dir.split('/').map(encodeURIComponent).join('/') : ''}`, tiles = typeof Q.tilesFiles === 'function';
      if (tiles) Q.tilesFiles(state, S.sources, S.index.addon, { covers: Object.fromEntries(on.map((x) => [x.i, `${at}/covers/${encodeURIComponent(x.i)}.png`])), manifest: { id: addonId + '.tiles', behaviorHints: { configurable: false } } }).forEach((f) => files.push({ path: f.path, content: JSON.stringify(f.body) }));
      const r = await Pub.toRepo({ token: t, owner, repo, branch, dir, files, onProgress: (x) => say('', x) });
      busy = false; status = r.isPrivate ? { level: 'bad', text: 'Published, but this repository is private, so apps cannot read it. Make it public in its GitHub settings.' } : { level: 'ok', text: `Published ${S.plural(comp.length, 'row')}. Later changes can take five minutes to show.` };
      keep(p.id, (q) => { q.published = { baseUrl: r.baseUrl.replace(/\/$/, ''), mark: sign, addonId, tiles, covers: on.map((x) => x.i) }; }); S.toast('Published to GitHub');
    } catch (e) { busy = false; status = { level: 'bad', text: e.message || 'Publishing failed. Try again.' }; render(); }
  }

  const long = (u) => u.length > 8000 && note('warn', `This address is ${u.length} characters long and some apps cut long ones. Your GitHub or a fixed link gives a short one.`);
  const copyBox = (id, label, url, kind, name) => h('div', null, h('label', { class: 'label', for: id }, label), h('div', { class: 'copy' }, h('input', { id, class: 'field', readonly: true, value: url, data: { k: id }, onfocus: (e) => e.target.select() }), btn(name, async () => { if (await S.copy(url, name.replace('Copy', 'Copied'))) exported(kind); }, 'btn-primary')), long(url));
  const address = (a) => copyBox('address', 'Address', a.url, 'worker', 'Copy address');
  const live = () => { const out = h('div', { role: 'status' }); return h('details', { class: 'more' }, h('summary', null, 'Not working?'), h('div', { class: 'stack' }, h('p', { class: 'hint' }, 'This asks the address for its rows, the way an app does.'), h('div', { class: 'btns' }, btn('Check the live address', (e) => S.checkLive(out, e.currentTarget))), out)); };

  // ---- Apps ----
  function qr(text) {
    let q; try { q = window.qrcode(0, 'L'); q.addData(text, 'Byte'); q.make(); } catch { return note('warn', 'This address is too long for a QR code. Fixed link and GitHub give a short address.'); }
    const n = q.getModuleCount(), ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path'); let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    for (const [k, v] of Object.entries({ viewBox: `-4 -4 ${n + 8} ${n + 8}`, role: 'img', 'aria-label': 'QR code for this address', 'shape-rendering': 'crispEdges' })) s.setAttribute(k, v);
    path.setAttribute('d', d); s.append(path);
    return h('figure', { class: 'qr' }, s, h('figcaption', { class: 'hint' }, n > 100 ? 'Scan with your phone. This code is dense, so hold the phone close.' : 'Scan with your phone.'));
  }
  const list = (...x) => h('ol', { class: 'steps' }, x.map((y) => h('li', null, y)));
  const groups = () => Q.layout(S.state()).filter((b) => b.kind === 'tiles');
  function steps(app, a) {
    const http = !/^https:/.test(a.url) && note('warn', 'This page runs on a local address. Other apps need the https address of your published site.'), flat = groups().length > 0 && h('p', { class: 'hint' }, 'Stremio has no tiles. Each tile becomes an ordinary row there.');
    const body = app === 'stremio' ? [h('a', { class: 'btn btn-primary huge', href: Q.installUrl(a.url), id: 'stremioBtn', onclick: () => exported() }, 'Install in Stremio'), flat, qr(Q.installUrl(a.url)), h('details', { class: 'more' }, h('summary', null, 'Stremio did not open?'), h('div', { class: 'stack' }, h('p', { class: 'hint' }, 'Copy the address and paste it in the search field of the Addons page in Stremio.'), address(a), h('p', { class: 'hint' }, 'Changed your rows later? Remove the addon in Stremio and install it again.')))]
      : app === 'aiostreams' ? aiostreams(a, flat) : app === 'odin' ? odin(a) : app === 'nuvio' ? nuvio(a) : more(a);
    return [h('h2', null, { stremio: 'Stremio', nuvio: 'Nuvio', aiostreams: 'AIOStreams', odin: 'Odin', more: 'Another app' }[app]), http, body, live()].flat(2).filter(Boolean);
  }

  // ---- AIOStreams, and the Jellyfin apps that sign in to it ----
  const ADD = 'In AIOStreams, open the configure page and go to Addons. Choose Add by URL and paste the address in Manifest URL. On older versions, install Custom from the Marketplace and paste it there.';
  const META = 'Keep AIOMetadata installed there. It opens titles with their seasons and episodes. In its settings, turn off its own catalogs you do not want, so rows are not doubled. If you do not have it, Cinemeta works too.';
  const CONNECT = 'In AIOStreams, open AIOStreams app, then Setup. Under Connect, copy the Address with a sign-in picker.';
  const SECRET = 'Treat that sign-in address like a password and use it only on your own devices.';
  function tilesAddress(a) {
    if (!a.tiles) return [note('warn', a.host === 'github' ? 'This build was saved before tiles were possible. Open Change how it is hosted and publish once more.' : 'This site has no address with tiles yet.')];
    return [copyBox('tilesUrl', 'Address with tiles', a.tiles, 'tiles', 'Copy tiles address'), h('p', { class: 'hint' }, 'Only for AIOStreams. In Stremio or Nuvio its tiles would show up as broken movies.'), gapNote()];
  }
  // Covers only this page can draw. Said plainly, with the names, so nobody wonders why an app shows another picture.
  function gapNote() {
    const p = S.profile(), l = host(p) === 'github' ? [] : S.coverGaps(p), n = l.map((r) => r.n); if (!l.length) return null;
    return note('warn', `${n.slice(0, 3).join(', ')}${n.length > 3 ? ` and ${n.length - 3} more` : ''} ${n.length === 1 ? 'has a cover' : 'have covers'} that only this page can show. Your apps show a ready-made picture there. Save your build to GitHub to take yours along.`);
  }
  function aiostreams(a, flat) {
    const app = S.prefs.watch === 'jellyfin', seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Which app do you open?' });
    S.seg(seg, [['stremio', 'Stremio'], ['jellyfin', 'AIOStreams or a Jellyfin app']], app ? 'jellyfin' : 'stremio', (v) => { S.prefs.watch = v; S.savePrefs(); render(); });
    return [h('div', null, h('p', { class: 'label' }, 'Which app do you open to watch?'), seg), ...(app ? [...tilesAddress(a), list('Copy the tiles address.', ADD, META, 'Save, then reload your app.')] : [address(a), list('Copy the address.', ADD, 'Save. If your app does not show the rows, reinstall AIOStreams in it.'), flat])];
  }
  const odin = (a) => [h('p', null, 'Odin gets its rows through AIOStreams, so you need an AIOStreams configuration.'), ...tilesAddress(a),
    list('Copy the tiles address.', ADD, META + ' Then press Save.', CONNECT, 'In Odin, add a Jellyfin server with that address. Pick your profile and enter your AIOStreams password.'), h('p', { class: 'hint' }, SECRET), note('', 'Not tried in Odin itself yet.')];
  const more = (a) => [h('h3', null, 'Apps that take Stremio addons'), address(a), h('h3', null, 'Infuse, Swiftfin, Findroid, Streamyfin and Kodi'), h('p', null, 'These sign in through AIOStreams.'), ...tilesAddress(a),
    list('Copy the tiles address.', ADD, META + ' Then press Save.', CONNECT, 'In your app, add a Jellyfin server with that address. Pick your profile and enter your AIOStreams password.'), h('p', { class: 'hint' }, SECRET),
    h('details', { class: 'more', id: 'fusionBox', open: moreOpen, ontoggle: (e) => { moreOpen = e.currentTarget.open; } }, h('summary', null, 'Fusion file (older app)'), h('div', { class: 'stack', id: 'fusionPart' }, fusion()))];

  let moreOpen = false, siteMan = null; // the id apps know this site's addon by
  function layoutFiles(p = S.profile()) {
    const a = S.address(p); if (!a.url) return {};
    const f = { layout: 'rows', aspect: 'poster', ...p.fusion }, site = a.host === 'site' ? siteBuild(p) : null, state = site ? site.state : S.state(p), covers = {};
    // Library rows have ready pictures on this site. Pictures the visitor published go first.
    for (const r of state.rows) { const c = r.s.length === 1 && !r.m && S.cat(r.s[0]); if (c && c.cover) covers[r.i] = new URL(`covers/${r.g ? (state.gs || {})[r.g] || 'wide' : f.aspect}/${encodeURIComponent(c.id)}.jpg`, base()).href; }
    for (const r of state.rows) if (r.c) covers[r.i] = r.c[0] === '/' ? new URL(r.c.slice(1), base()).href : r.c;
    if (p.published) p.published.covers.forEach((id) => { covers[id] = `${p.published.baseUrl}/covers/${encodeURIComponent(id)}.png`; });
    const addonId = site ? (siteMan && siteMan.id) || S.index.addon.id : a.host === 'gist' ? Q.fixedId(S.index.addon, 'g' + p.gist.id) : a.host === 'github' ? p.published.addonId : undefined;
    // On the site's address a catalog is known by its library id, also when a row is both loose and a tile.
    const real = (x) => (site ? JSON.parse(JSON.stringify(x), (k, v) => { if (k !== 'catalogId') return v; const m = /^(.*::)?(.*)$/.exec(v); return (m[1] || '') + (site.src.get(m[2]) || m[2]); }) : x);
    const drawn = Q.layout(state).filter((b) => b.kind === 'tiles').flatMap((b) => b.rows).some((r) => { const c = p.covers[site ? (S.state(p).rows.find((x) => x.g === r.g && x.s[0] === r.s[0]) || {}).i : r.i]; return c && c.theme && !r.c; }) && !p.published;
    return { f, drawn, bareLoose: state.rows.some((r) => !r.g && !r.o && !covers[r.i]), left: site ? site.left : 0, bare: Q.layout(state).filter((b) => b.kind === 'tiles').flatMap((b) => b.rows).some((r) => !covers[r.i]),
      fusion: real(Q.fusionExport(state, { manifestUrl: a.url, layout: f.layout, aspect: f.aspect, covers, title: p.name })), nuvio: real(Q.nuvioExport(state, S.index.addon, { manifestUrl: a.url, covers, addonId })) };
  }
  const jsonBox = (text, name) => [h('div', { class: 'btns' }, btn('Copy JSON', async () => { if (await S.copy(text, 'Copied the JSON')) exported(); }), btn('Download JSON', () => { S.download(name, text, 'application/json'); exported(); S.toast('Downloaded the JSON'); })), h('details', { class: 'more' }, h('summary', null, 'See the JSON'), h('pre', { tabindex: '0' }, text))];
  const leftOut = (n) => n > 0 && note('warn', `${S.plural(n, 'row')} of your build ${n === 1 ? 'is' : 'are'} not in this site’s address and ${n === 1 ? 'was' : 'were'} left out. Change how it is hosted to include everything.`);
  const noPictures = (app) => note('warn', `Some tiles have no picture on a public address yet. Save your build on GitHub to include them. Until then ${app} shows those with only their name.`);
  const readyMade = () => h('p', { class: 'hint' }, 'This file uses the ready-made pictures. To use the covers you styled yourself, save your build on GitHub.');
  function nuvio(a) {
    const j = layoutFiles();
    return [address(a), list('Copy the address.', 'In Nuvio, open Settings and then Addons.', 'Paste it in Addon URL and choose Install Addon.'),
      j.nuvio.length > 0 && h('div', { class: 'stack' }, h('h3', null, 'Then add your tiles'), h('p', null, 'Save this file and import it under Collections in Nuvio.'), leftOut(j.left), j.bare && noPictures('Nuvio'), j.drawn && readyMade(), h('div', { class: 'btns' }, btn('Download tiles file', () => { S.download('nuvio-collections.json', JSON.stringify(j.nuvio, null, 2), 'application/json'); exported(); S.toast('Downloaded the tiles file'); }), btn('Copy it instead', async () => { if (await S.copy(JSON.stringify(j.nuvio, null, 2), 'Copied the tiles')) exported(); })))];
  }
  function fusion() {
    const j = layoutFiles(), set = (k) => (v) => S.edit((q) => { q.fusion = { ...j.f, [k]: v }; }), mixed = S.compiled().filter((r) => r.metas.some((m) => m.type !== r.type));
    const lay = h('div', { class: 'seg', role: 'group', 'aria-label': 'Layout for loose rows' }), asp = h('div', { class: 'seg', role: 'group', 'aria-label': 'Card shape' });
    S.seg(lay, [['rows', 'A widget for each row'], ['collection', 'One collection']], j.f.layout, set('layout')); S.seg(asp, [['poster', 'Poster'], ['wide', 'Wide'], ['square', 'Square']], j.f.aspect, set('aspect'));
    return [h('p', { class: 'hint' }, 'Fusion is no longer developed. If you still have it, install the address above and import this file in its widget settings. The collection builder in AIOMetadata can import it too.'), h('div', null, h('p', { class: 'label' }, 'Rows without a heading'), lay), asp,
      leftOut(j.left), (j.bare || (j.f.layout === 'collection' && j.bareLoose)) && noPictures('Fusion'), j.drawn && readyMade(),
      mixed.length > 0 && note('warn', `${mixed.map((r) => r.name).join(', ')}: ${mixed.length === 1 ? 'this row mixes' : 'these rows mix'} movies and series, and Fusion may hide some of them.`), ...jsonBox(JSON.stringify(j.fusion, null, 2), 'fusion-widgets.json')];
  }

  // ---- Open an existing setup ----
  const BAD = 'This link is damaged or cut off, so the build inside it cannot be read. Copy the whole link and try again.';
  const getJson = async (u) => { const r = await fetch(u, { cache: 'no-store', credentials: 'omit' }); if (!r.ok) throw new Error(r.status); return r.json(); };
  const usable = (s) => { if (!s || typeof s !== 'object' || s.v !== 1 || !Array.isArray(s.rows)) throw new Error(BAD); return Q.cleanState(s); };
  async function readSetup(text) {
    text = String(text || '').trim().replace(/^stremio:\/\//i, 'https://'); if (!text) throw new Error('Paste an address first.');
    let m = /(?:#b=|\/c\/)([^/?#\s]+)/.exec(text);
    if (m) { let s = m[1]; try { s = decodeURIComponent(s); } catch { /* already plain */ } try { return { state: usable(Q.decodeState(s)) }; } catch { throw new Error(BAD); } }
    m = /(?:#g=|\/g\/|gist\.github(?:usercontent)?\.com\/)([A-Za-z0-9-]{1,39})\/([0-9a-f]{20,40})/.exec(text);
    if (m) {
      const at = `https://gist.githubusercontent.com/${m[1]}/${m[2]}/raw/`; let j;
      try { j = await getJson(at + 'queued-studio.json').catch(() => getJson(at + 'queued-build.json')); } catch { throw new Error('That Gist could not be read. It may be deleted, or you may be offline.'); }
      return { state: usable(j), gist: { owner: m[1], id: m[2] } };
    }
    let u; try { u = new URL(text); } catch { throw new Error('This is not a link made here. Paste the whole address, starting with https.'); }
    u = new URL(u.href.split(/[?#]/)[0].replace(/\/tiles\/manifest\.json$/, '/manifest.json'));
    if (u.href === siteUrl()) return { state: Q.cleanState({ n: S.index.addon.name, ...(/\/tiles\/manifest\.json/.test(text) && S.siteLayout() || { rows: S.siteRows() }) }) };
    if (/\/manifest\.json$/.test(u.pathname) && u.protocol === 'https:') { let j; try { j = await getJson(new URL('queued-studio.json', u.href.split(/[?#]/)[0]).href); } catch { throw new Error('This address was not made here, or it is too old to open. Only builds made in this studio can be edited.'); } return { state: usable(j) }; }
    throw new Error('There is no build in this link. Paste an address that ends in /manifest.json, or a studio link.');
  }
  S.openLink = async (text) => {
    const { state: s, gist } = await readSetup(text), all = S.store.profiles, match = (gist && all.find((p) => p.gist && p.gist.id === gist.id)) || all.find((p) => p.name === s.n), hadKey = !!s.k, covers = await S.coversFrom(s); delete s.k; s.rows.forEach((r) => { delete r.c; });
    const names = s.rows.slice(0, 5).map((r) => r.n).join(', '), what = await S.ask(`Open “${s.n}”?`, s.rows.length ? `It has ${S.plural(s.rows.length, 'row')}: ${names}${s.rows.length > 5 ? ' and more' : ''}.${hadKey ? ' It also holds an RPDB key, which is left out.' : ''}` : 'It has no rows in it.',
      [...(match ? [['replace', `Replace ${match.name}`]] : []), ['add', 'Add as a new profile', 'btn-primary']]);
    if (!what) return false;
    const link2 = gist && { ...gist };
    if (what === 'add') { const p = S.makeProfile(S.uniqueName(s.n), s, covers); await S.addProfile(p); if (link2) keep(p.id, (q) => { q.gist = { ...link2, mark: mark(q, 'gist') }; }); S.toast(`Added ${p.name}`); }
    else { S.edit(() => { const p = S.store.profiles.find((x) => x.id === match.id); p.name = s.n; p.state = s; p.covers = covers; delete p.look; delete p.mine; delete p.like; delete p.from; delete p.origins; delete p.auto; S.store.active = p.id; S.sel = null; }, `Replaced ${match.name}`); if (link2) keep(match.id, (q) => { q.gist = { ...link2, mark: mark(q, 'gist') }; }); await S.load(S.neededIds()); S.refresh(); }
    document.querySelectorAll('dialog[open]').forEach((d) => d.close()); S.go('edit'); return true;
  };
  $('linkForm').addEventListener('submit', async (e) => { e.preventDefault(); const er = $('linkError'); er.hidden = true; try { if (await S.openLink($('linkInput').value)) $('linkInput').value = ''; } catch (err) { er.textContent = err.message; er.hidden = false; } });

  // ---- Share and backup ----
  const shareUrl = () => `${base()}#b=${Q.encodeState(S.state(S.profile(), false))}`;
  S.renderShare = () => { const p = S.profile(); $('shareText').textContent = `Anyone with this link can open a copy of ${p.name}. Your own build does not change.`; $('shareLink').value = shareUrl(); $('shareNative').hidden = !navigator.share; $('restoreError').hidden = true; };
  $('shareCopy').addEventListener('click', () => S.copy(shareUrl(), 'Copied the link'));
  $('shareNative').addEventListener('click', async () => { try { await navigator.share({ title: `${S.index.addon.name}: ${S.profile().name}`, url: shareUrl() }); } catch (e) { if (e.name !== 'AbortError') S.toast('Sending did not work here. Copy the link instead.'); } });
  const KEYS = ['gemini', 'groq', 'openrouter', 'tmdb', 'rpdb']; // the PublicMetaDB key and GitHub tokens are never written to a file
  $('backupBtn').addEventListener('click', () => {
    const data = { queuedBackup: 1, profiles: S.store.profiles, ...($('backupKeys').checked ? { keys: Object.fromEntries(KEYS.filter((k) => S.keys[k]).map((k) => [k, S.keys[k]])) } : {}) };
    S.download('queued-backup.json', JSON.stringify(data, null, 1), 'application/json'); S.toast('Backed up all profiles');
  });
  $('restoreBtn').addEventListener('click', () => $('restoreFile').click());
  $('restoreFile').addEventListener('change', async (e) => { const f = e.target.files[0], er = $('restoreError'); e.target.value = ''; er.hidden = true; if (!f) return; try { const n = await S.restore(await f.text()); S.toast(`Restored ${S.plural(n, 'profile')}`); $('shareDlg').close(); S.go('edit'); } catch (err) { er.textContent = err.message; er.hidden = false; } });
  S.restore = async (text) => {
    let j; try { j = JSON.parse(text); } catch { throw new Error('This file is not a backup from this studio.'); }
    if (!j || !Array.isArray(j.profiles) || !j.profiles.length) throw new Error('This file is not a backup from this studio.');
    const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : undefined), hex = (v) => (/^#[0-9a-f]{3,6}$/i.test(v) ? v : undefined);
    const cover = (c) => { const more = Object.fromEntries((window.QueuedTiles.FIELDS || []).filter(([k, ok]) => c[k] !== undefined && ok(c[k])).map(([k]) => [k, c[k]])), o = { ...(typeof c.look === 'string' && window.QueuedThemes.unpack(c.look) ? { look: c.look } : {}), theme: str(c.theme, 40), title: str(c.title, 60), label: str(c.label, 24), service: str(c.service, 40), scene: str(c.scene, 40), accent: hex(c.accent), shape: ['poster', 'wide', 'square'].includes(c.shape) ? c.shape : undefined, photo: /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(c.photo) ? c.photo : undefined, tint: Array.isArray(c.tint) && c.tint.length === 2 && c.tint.every(hex) ? c.tint : undefined, showTitle: typeof c.showTitle === 'boolean' ? c.showTitle : undefined, ...more }; return JSON.parse(JSON.stringify(o)); };
    const made = [];
    S.edit(() => {
      for (const p of j.profiles) {
        if (!p || typeof p !== 'object') continue;
        const clean = (l) => { const covers = {}; for (const [k, c] of Object.entries(l || {})) if (c && typeof c === 'object' && /^[a-z0-9-]+$/.test(k)) covers[k] = cover(c); return covers; }, look = (v) => (typeof v === 'string' && window.QueuedThemes.unpack(v) ? v : ''), covers = clean(p.covers);
        const q = S.makeProfile(S.uniqueName(String(p.name || (p.state && p.state.n) || 'My build').slice(0, 56)), p.state || {}, covers);
        if (p.rpdb) q.rpdb = true;
        if (p.aio && /^\w{4,20}$/.test(p.aio.mark)) q.aio = { mark: p.aio.mark };
        if (look(p.look)) q.look = p.look;
        if (p.mine && Array.isArray(p.mine.rows)) { const c = Q.cleanState({ v: 1, rows: p.mine.rows, gs: p.mine.gs }); if (c.rows.length) q.mine = { rows: c.rows, gs: c.gs || {}, covers: clean(p.mine.covers), look: look(p.mine.look) }; }
        if (p.last && Array.isArray(p.last.rows)) { const c = Q.cleanState({ v: 1, rows: p.last.rows, gs: p.last.gs }); if (c.rows.length) q.last = { rows: c.rows, gs: c.gs || {}, covers: clean(p.last.covers), look: look(p.last.look) }; }
        if (q.mine && p.like && window.QueuedLooks.byId(p.like.id) && Array.isArray(p.like.made)) q.like = { id: p.like.id, made: p.like.made.filter((x) => typeof x === 'string').slice(0, 200) };
        if (p.gist && /^[0-9a-f]{20,40}$/.test(p.gist.id) && /^[A-Za-z0-9-]{1,39}$/.test(p.gist.owner)) q.gist = { id: p.gist.id, owner: p.gist.owner, mark: str(p.gist.mark, 20) };
        S.store.profiles.push(q); made.push(q);
      }
      if (!made.length) throw new Error('This file has no profiles in it.');
      S.store.active = made[0].id; S.sel = null;
    });
    if (j.keys && typeof j.keys === 'object') KEYS.forEach((k) => { if (typeof j.keys[k] === 'string') S.setKey(k, j.keys[k]); });
    S.initMake(); await S.load(S.neededIds()); S.refresh(); return made.length;
  };
  fetch('manifest.json').then((r) => r.json()).then((m) => { siteMan = m; }).catch(() => {});
  S.onChange(render); S.renderExport = render;
})();
