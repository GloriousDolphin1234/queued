/* Queued import: turn a list from somewhere else into titles for a row. No server, and no key except for pmdb.
 * parse() reads pasted text or a dropped file, fromUrl() tries an address, toMetas() looks the titles up,
 * pmdb reads the visitor's own PublicMetaDB lists. Classic script (window.QueuedImport) and Node (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(() => require('./engine.js'), () => root.QueuedAI || require('./ai.js'));
  else root.QueuedImport = factory(() => root.QueuedEngine, () => root.QueuedAI);
})(typeof self !== 'undefined' ? self : globalThis, function (engine, ai) {
  'use strict';

  const CINEMETA = 'https://v3-cinemeta.strem.io', PMDB = 'https://publicmetadb.com';
  const MAX = 250, MAX_CHARS = 10e6;
  const TT = /^tt\d{7,10}$/;
  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const str = (x) => (typeof x === 'string' || typeof x === 'number' ? String(x).trim() : '');

  function fail(kind, message, help) { const e = new Error(message); e.kind = kind; if (help) e.help = help; return e; }
  const isAbort = (e) => !!e && e.name === 'AbortError';
  const stopIfAborted = (signal) => { if (signal && signal.aborted) { const e = new Error('Stopped.'); e.name = 'AbortError'; throw e; } };
  // Four at a time.
  const pool = (list, fn) => { let next = 0; return Promise.all(Array.from({ length: Math.min(4, list.length) }, async () => { while (next < list.length) { const n = next++; await fn(list[n], n); } })); };

  // ---- One item ----
  const allIds = (text) => [...new Set([...text.matchAll(/(?:^|[^A-Za-z0-9])(tt\d{7,10})(?!\d)/g)].map((m) => m[1]))];
  const ttOf = (x) => (/(?:^|[^A-Za-z0-9])(tt\d{7,10})(?!\d)/.exec(str(x)) || [])[1] || '';
  function yearIn(x) { const y = +(/(?:^|\D)((?:18|19|20)\d\d)(?!\d)/.exec(str(x)) || [])[1]; return y >= 1870 && y <= new Date().getFullYear() + 6 ? y : 0; }
  // 'movie', 'series', '' when unknown, 'skip' for things a row cannot hold.
  function typeOf(x) {
    const t = str(x).toLowerCase().replace(/[^a-z]/g, '');
    if (/episode|game|podcast|musicvideo|person|people/.test(t)) return 'skip';
    if (/series|show|season|^tv$/.test(t)) return 'series';
    return /movie|film|short|video|special/.test(t) ? 'movie' : '';
  }
  function item(tt, title, year, type) {
    const o = {}, name = str(title).replace(/\s+/g, ' ').slice(0, 200), y = yearIn(year);
    if (TT.test(tt)) o.tt = tt;
    if (name) o.title = name;
    if (y) o.year = y;
    if (type === 'movie' || type === 'series') o.type = type;
    return o.tt || o.title ? o : null;
  }

  // ---- CSV ----
  // Quotes count only at the start of a field; one that never closes is an ordinary character.
  function parseCsv(text, delim) {
    const d = delim || ',', rows = [], n = text.length; let row = [], i = 0, noClose = false;
    for (;;) {
      let cell = '', quoted = false;
      if (text[i] === '"' && !noClose) {
        let j = i + 1, out = '';
        for (;;) {
          const q = text.indexOf('"', j);
          if (q < 0) { noClose = true; break; }
          out += text.slice(j, q);
          if (text[q + 1] === '"') { out += '"'; j = q + 2; continue; }
          quoted = true; cell = out; i = q + 1; break;
        }
      }
      const from = i;
      while (i < n && text[i] !== d && text[i] !== '\n' && text[i] !== '\r') i++;
      cell += quoted ? text.slice(from, i).trim() : text.slice(from, i);
      row.push(cell);
      if (i < n && text[i] === d) { i++; continue; }
      if (row.length > 1 || row[0].trim()) rows.push(row);
      row = [];
      if (text[i] === '\r' && text[i + 1] === '\n') i++;
      if (++i >= n) return rows;
    }
  }

  const COLS = {
    tt: ['const', 'tconst', 'imdbid', 'imdb', 'imdburl', 'imdblink', 'imdbtt'],
    title: ['name', 'title', 'primarytitle', 'movietitle', 'filmtitle', 'movie', 'film', 'show', 'originaltitle'],
    year: ['year', 'releaseyear', 'startyear', 'released', 'releasedate'],
    type: ['titletype', 'mediatype', 'type', 'kind'],
    url: ['url', 'link', 'letterboxduri'],
  };
  const headerKey = (s) => s.toLowerCase().replace(/[^a-z]/g, '');
  function columns(row) {
    const keys = row.map(headerKey), at = {};
    for (const k in COLS) { const i = COLS[k].map((c) => keys.indexOf(c)).find((x) => x >= 0); if (i !== undefined) at[k] = i; }
    at.letterboxd = keys.includes('letterboxduri'); at.imdb = keys.includes('const');
    return at;
  }

  function fromCsv(text) {
    let best = null; const head = text.slice(0, 20000);
    for (const d of [',', '\t', ';']) {
      if (!head.includes(d)) continue;
      // The preamble of a Letterboxd list has its own header (Date, Name, Tags...), so a name alone is not enough.
      // Rows after the first id are data, whatever their words.
      const top = parseCsv(head, d).slice(0, 15), data = top.findIndex((r) => r.some(ttOf));
      const i = (data < 0 ? top : top.slice(0, data)).findIndex((r) => { const c = columns(r); return (c.tt !== undefined || (c.title !== undefined && (c.year !== undefined || c.type !== undefined || c.letterboxd))); });
      if (i >= 0) { best = { d, i }; break; }
    }
    if (!best) return null;
    const rows = parseCsv(text, best.d), at = columns(rows[best.i]), items = []; let skipped = 0, name = '';
    const letterboxd = at.letterboxd || /^\W*letterboxd/i.test(text);
    for (const r of rows.slice(best.i + 1)) {
      const get = (k) => (at[k] === undefined ? '' : r[at[k]] || ''), type = typeOf(get('type')), id = str(get('tt'));
      if (type === 'skip' || /^nm\d+$/.test(id)) { skipped++; continue; }
      items.push(item(ttOf(id) || ttOf(get('url')) || (/^\d{5,10}$/.test(id) ? `tt${id.padStart(7, '0')}` : ''), get('title'), get('year'), type));
    }
    if (letterboxd) { const p = rows.slice(0, best.i).findIndex((r) => headerKey(r[0]) === 'date' && r.length > 1); if (p >= 0 && p + 1 < best.i) name = str(rows[p + 1][1]); }
    return { format: letterboxd ? 'letterboxd' : at.imdb ? 'imdb' : 'csv', name, items, skipped };
  }

  // ---- JSON ----
  function fromJson(data) {
    const items = []; let format = 'json', skipped = 0, name = '';
    const mark = (f) => { if (format === 'json') format = f; };
    function one(o, hint) {
      if (typeof o === 'string') { items.push(...(fromLine(o) || [])); return; }
      if (!isObj(o)) return;
      if (isObj(o.show) || isObj(o.movie)) { // Trakt wraps the title; an episode or season counts as its show.
        mark('trakt'); const s = isObj(o.show), x = s ? o.show : o.movie;
        items.push(item(ttOf(x.ids && x.ids.imdb), x.title, x.year, s ? 'series' : 'movie')); return;
      }
      const type = typeOf(o.mediatype || o.media_type || o.titleType || o.type || o['@type']) || hint || '';
      if (type === 'skip') { skipped++; return; }
      const ids = isObj(o.ids) ? o.ids : {};
      if (isObj(o.ids)) mark('trakt'); else if ('mediatype' in o) mark('mdblist');
      const tt = [o.imdb_id, o.imdbId, o.imdbID, o.imdb, ids.imdb, o.tt, o.const, o.id, o.url].map(ttOf).find(Boolean) || '';
      const year = [o.release_year, o.year, o.releaseInfo, o.release_date, o.first_air_date, o.released, o.datePublished].map(yearIn).find(Boolean);
      items.push(item(tt, str(o.title) || str(o.name), year, type));
    }
    if (Array.isArray(data)) data.forEach((o) => one(o));
    else if (isObj(data)) {
      const lists = [['movies', 'movie'], ['shows', 'series'], ['series', 'series']].filter(([k]) => Array.isArray(data[k]));
      if (Array.isArray(data.catalogs) && !Array.isArray(data.metas)) throw fail('answer', 'That is an addon manifest, not a list of titles. Paste its address as a link instead.');
      if (Array.isArray(data.metas)) { mark('stremio'); data.metas.forEach((o) => one(o)); }
      else if (Array.isArray(data.itemListElement)) { name = str(data.name); data.itemListElement.forEach((x) => one(isObj(x) && isObj(x.item) ? x.item : x)); }
      else if (lists.length) {
        name = str(data.name);
        let all = lists.flatMap(([k, t]) => data[k].map((o) => [o, t]));
        // One ranking split in two: the ranks put it back in order.
        if (all.length && all.every(([o]) => isObj(o) && +o.rank > 0)) all = all.sort((a, b) => a[0].rank - b[0].rank);
        if (all.some(([o]) => isObj(o) && 'imdb_id' in o)) mark('mdblist');
        all.forEach(([o, t]) => one(o, t));
      } else { const k = ['items', 'results', 'titles', 'data', 'list'].find((x) => Array.isArray(data[x])); if (k) { name = str(data.name || data.title); data[k].forEach((o) => one(o)); } else one(data); }
    }
    return { format, name, items, skipped };
  }

  // ---- HTML ----
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', eacute: 'é' };
  const decode = (s) => String(s).replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi, (all, d, x, n) => {
    if (n) return Object.hasOwn(ENT, n.toLowerCase()) ? ENT[n.toLowerCase()] : all;
    const c = d ? +d : parseInt(x, 16); return c && c <= 0x10ffff ? String.fromCodePoint(c) : all;
  });
  const textOf = (html) => decode(html.replace(/<[^<>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
  const attr = (tag, name) => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag); return m ? decode(m[1] !== undefined ? m[1] : m[2]) : ''; };

  // Bounded matches, so that a broken page cannot freeze the tab.
  function fromHtml(text) {
    const name = textOf((/<h1\b[^<>]*>([\s\S]{0,2000}?)<\/h1>/i.exec(text) || [])[1] || '').slice(0, 80);
    // IMDb describes a list in a JSON-LD block, without the page's "more like this" links.
    for (const m of text.matchAll(/<script\b[^<>]*application\/ld\+json[^<>]*>([\s\S]*?)<\/script>/gi)) {
      let d; try { d = JSON.parse(m[1]); } catch (e) { continue; }
      if (!isObj(d) || !Array.isArray(d.itemListElement)) continue;
      const items = fromJson(d).items.filter((x) => x && x.tt).map((x) => (x.title ? { ...x, title: decode(x.title) } : x));
      if (items.length) return { format: 'imdb', name: decode(str(d.name)) || name, items };
    }
    // Letterboxd posters carry the film in data attributes.
    const films = [...text.matchAll(/<[a-z][^<>]*\sdata-(?:item|film)-(?:full-display-)?name\s*=[^<>]*>/gi)].flatMap(([tag]) => {
      const [x] = fromLine(attr(tag, 'data-item-full-display-name') || attr(tag, 'data-item-name') || attr(tag, 'data-film-name')) || [], y = yearIn(attr(tag, 'data-film-release-year'));
      return x ? [y && !x.year ? { ...x, year: y } : x] : [];
    });
    if (films.length) return { format: 'letterboxd', name, items: films };
    const titles = new Map();
    for (const m of text.matchAll(/<a\b([^<>]*)>([\s\S]{0,3000}?)<\/a>/gi)) {
      const tt = ttOf(attr(` ${m[1]}`, 'href')); if (!tt || titles.has(tt)) continue;
      const [x] = fromLine(textOf(m[2])) || []; if (x && /\p{L}/u.test(x.title || '')) titles.set(tt, x);
    }
    const ids = allIds(text);
    if (ids.length) return { format: 'html', name, items: ids.map((tt) => ({ ...(titles.get(tt) || {}), tt })) };
    // Any other page: only lines that carry a year are safe to call titles.
    const plain = decode(text.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<\/?(?:p|li|tr|div|h\d|br|ul|ol|table)\b[^<>]*>/gi, '\n').replace(/<[^<>]*>/g, ' '));
    return { format: 'html', name, items: plain.split('\n').flatMap((l) => (l.trim() && fromLine(l)) || []).filter((x) => x && x.year) };
  }

  // ---- Plain lines ----
  const Y = '(?:18|19|20)\\d\\d';
  const IN_BRACKETS = new RegExp(`^(.+?)\\s*[([]\\s*((?:TV|Mini|Series|Movie|Film|Video|Show|Short|Special)[^()\\[\\]\\d]*)?(${Y})(\\s*[-–—]\\s*(?:${Y})?)?[^()\\[\\]]*[)\\]]`, 'i');
  const AT_END = new RegExp(`^(.+?)(?:\\s*,\\s*|\\s+[-–—|]\\s*|\\s*\\t\\s*)"?(${Y})"?(\\s*[-–—]\\s*(?:${Y})?)?\\s*$`);
  const SEVERAL = new RegExp(`(\\(${Y}\\))\\s*[,;/]\\s*(?=\\S)`, 'g'); // no lookbehind: older Safari cannot load it
  const BULLET = /^\s*(?:[-*•·–—+]\s+|\[[ xX]?\]\s*|#\d{1,4}[.):]?\s+|\d{1,4}[.)]\s+|\d{1,3}\s*[-–—\t]\s*(?=\s))/;
  const tidy = (s) => {
    const t = s.trim().replace(/^(\*\*|__|\*|_|`)(.+)\1$/, '$2').trim(), q = /^["“'‘](.+)["”'’],?$/.exec(t);
    return (q ? q[1].replace(/""/g, '"') : t).replace(/\s*[,;|]+$/, '').trim();
  };

  // A line to its items, or null when it holds none.
  function fromLine(raw) {
    let line = String(raw).slice(0, 20000).replace(/ {2,}/g, ' ').replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '$1 $2');
    const ids = allIds(line);
    if (ids.length > 1) return ids.map((tt) => ({ tt }));
    const startsWithId = ids.length && /^\W*(?:https?:\S*\/)?tt\d/.test(line);
    line = line.replace(/\b(?:https?:\/\/|www\.)\S+/g, ' '); if (ids.length) line = line.replace(ids[0], ' ');
    line = line.replace(/^[\s,;|:]+|[\s,;|:]+$/g, '');
    for (let i = 0; i < 2; i++) { const rest = line.replace(BULLET, ''); if (!rest.trim() || new RegExp(`^\\s*${Y}\\s*$`).test(rest)) break; line = rest; } // "300 - 2006" keeps its name
    // Several films on one line: "Heat (1995), Ronin (1998)".
    const many = ids.length ? [] : line.replace(SEVERAL, '$1\n').split('\n'); if (many.length > 1 && many.every((p) => IN_BRACKETS.test(p))) return many.flatMap((p) => fromLine(p) || []);
    const b = IN_BRACKETS.exec(line); let e = b ? null : AT_END.exec(line); if (e && !yearIn(e[2])) e = null;
    const title = tidy(b ? b[1] : e ? e[1] : line), year = b ? b[3] : e ? e[2] : 0;
    const type = b ? typeOf(b[2]) || (b[4] ? 'series' : '') : e && e[3] ? 'series' : '';
    const named = /[\p{L}\p{N}]/u.test(title) && title.length <= 150;
    if (ids.length) return [item(ids[0], named && (year || startsWithId) ? title : '', year, type)];
    return named && type !== 'skip' ? [item('', title, year, type)] : null;
  }

  function fromText(text) {
    const lines = text.split(/\r\n|\r|\n/).filter((l) => l.trim()), hasIds = allIds(text).length > 0, items = []; let name = '';
    if (lines.length > 1 && /^\W*(?:titles?|names?|movies?|films?|shows?)\W*$/i.test(lines[0])) lines.shift();
    for (const l of lines) {
      if (!ttOf(l) && (/^\s*#{1,6}\s+\D/.test(l) || (/:\s*$/.test(l) && l.length < 100))) { if (!items.length && !name) name = l.replace(/^\s*#+\s*|\s*:\s*$/g, '').trim(); continue; }
      for (const x of fromLine(l) || []) {
        if (!x) continue;
        // Next to ids, a line without a year is talk, and "release_year 1995" is a copied JSON view. Without ids, only long sentences are.
        if (x.tt || (hasIds ? x.year && !/^"?[a-z_]+"?:?$/.test(x.title) : x.year || !(x.title.split(' ').length > 9 && /[.!?]$/.test(x.title)))) items.push(x);
      }
    }
    return { format: hasIds ? 'ids' : 'text', name, items };
  }

  // ---- parse ----
  const NOTHING = 'No titles found in that. Paste one title per line, such as “Heat (1995)”, IMDb links, or drop a CSV or JSON export from MDBList, Letterboxd, IMDb or Trakt.';
  const fileName = (f) => { const s = String(f || '').split(/[\\/]/).pop().replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim(); return s ? s[0].toUpperCase() + s.slice(1) : ''; };
  const sameKey = (x) => `${x.title.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '')}|${x.year || 0}|${x.type || ''}`;

  function parse(input, filename) {
    const text = String(input == null ? '' : input).replace(/^\uFEFF/, '').trim(); let got = null;
    if (!text) throw fail('answer', 'There is nothing to read yet. Paste a list or drop a file.');
    if (text.length > MAX_CHARS) throw fail('answer', 'That file is too big to read here. Export a shorter list.');
    if (/^PK\x03\x04/.test(text)) throw fail('answer', 'That is a zip file. Open it first, then drop one of the CSV files inside it.');
    if (/^(?:https?|stremio):\/\/\S+$/i.test(text) && !ttOf(text)) throw fail('answer', 'That is a link, not a list. Open it with the link box instead.');
    if (/^(?:\{\s*["}]|\[\s*["{\]])/.test(text)) {
      let data; try { data = JSON.parse(text); } catch (e) {
        got = { format: 'ids', name: '', items: allIds(text).map((tt) => ({ tt })) };
        if (!got.items.length) throw fail('answer', 'That JSON is cut off or damaged. Copy the whole page again, from the first bracket to the last.');
      }
      if (!got) got = fromJson(data);
    }
    if (!got && /^\s*<(?:!|\?|[a-z])|<(?:html|body|a|li|div|script)\b/i.test(text)) got = fromHtml(text);
    if (!got) got = fromCsv(text) || fromText(text);
    const found = got.items.filter(Boolean), items = [], seen = new Set();
    // Known first, so that a bare repeat of a title with an id is dropped wherever it stands.
    const named = new Set(found.filter((x) => x.tt && x.title).map(sameKey));
    for (const x of found) {
      const k = x.tt || sameKey(x);
      if (seen.has(k) || (!x.tt && named.has(k))) continue;
      seen.add(k); items.push(x);
    }
    if (!items.length) throw fail('answer', got.skipped ? 'That list only has episodes, games or people. A row needs movies or series.' : NOTHING);
    const notes = [];
    if (items.length > MAX) notes.push(`Kept the first ${MAX} of ${items.length} titles.`);
    if (got.skipped) notes.push(`Left out ${got.skipped} ${got.skipped === 1 ? 'entry that is' : 'entries that are'} not a movie or series.`);
    const out = { name: (got.name || fileName(filename) || 'Imported list').slice(0, 80), format: got.format, items: items.slice(0, MAX) };
    if (notes.length) out.note = notes.join(' ');
    return out;
  }

  // ---- fromUrl ----
  // Whether a page may read another site is that site's choice (CORS). Checked December 2026: Letterboxd is reported to refuse;
  // for mdblist.com list pages nothing was found either way. So every failure carries steps that need no permission.
  function helpFor(u) {
    const host = u.hostname.replace(/^www\./, '');
    if (host === 'mdblist.com') { const j = mdblistJson(u); return [j ? `Open ${j} in a new tab.` : 'Open the list in a new tab and add /json to the end of its address.', 'Select everything on that page and copy it.', 'Paste it here.']; }
    if (host === 'letterboxd.com' || host === 'boxd.it') return ['Sign in to Letterboxd.', 'For your own list, open it and choose Export. For your watchlist and diary, go to Settings, Data, Export your data, and unzip the download.', 'Drop the CSV file here.', 'For someone else’s list, copy the film names and paste them here, one per line.'];
    if (/(?:^|\.)imdb\.com$/.test(host)) return ['Sign in to IMDb and open the list.', 'Choose Export, then download the CSV file when it is ready.', 'Drop the CSV file here.'];
    return ['Open the address in a new tab.', 'Select everything on that page and copy it, or save the file.', 'Paste it here, or drop the file here.'];
  }
  function mdblistJson(u) {
    const p = u.pathname.split('/').filter(Boolean); if (p[0] !== 'lists') return '';
    const rest = p.slice(1).filter((x) => x !== 'json').slice(0, p[1] === 'official' ? 3 : 2); // official lists may have /movies/ or /shows/ in the middle
    return rest.length < 2 ? '' : `https://mdblist.com/lists/${rest.join('/')}/json`;
  }
  function pathName(u) { const s = u.pathname.split('/').filter(Boolean).pop() || u.hostname; try { return decodeURIComponent(s); } catch (e) { return s; } }

  async function fromUrl(input, { signal } = {}) {
    let text = String(input || '').trim().replace(/^stremio:\/\//i, 'https://'), u;
    if (!text) throw fail('answer', 'Paste the address of a list first.');
    if (/^http:\/\//i.test(text)) throw fail('answer', 'Only https addresses work here. Try the same address with https at the start.');
    if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = `https://${text}`;
    try { u = new URL(text); } catch (e) { throw fail('answer', 'That does not look like a web address.'); }
    if (u.protocol !== 'https:') throw fail('answer', 'Only https addresses work here.');
    if (!u.hostname.includes('.')) throw fail('answer', 'That does not look like a web address.');
    const host = u.hostname.replace(/^www\./, ''), help = helpFor(u); let url = u.href, name = '';
    if (host === 'mdblist.com') {
      url = mdblistJson(u); if (!url) throw fail('answer', 'Use the address of one public list, such as https://mdblist.com/lists/name/list.', help);
      name = fileName(url.split('/').slice(-2)[0]);
    } else if (host === 'github.com') { const g = /^\/([^/]+\/[^/]+)\/(?:blob|raw)\/(.+)$/.exec(u.pathname); if (g) url = `https://raw.githubusercontent.com/${g[1]}/${g[2]}`; }
    else if (/\/configure\/?$/.test(u.pathname)) throw fail('answer', 'That is an addon’s settings page. Use its address that ends in /manifest.json.');

    async function read(address) {
      stopIfAborted(signal);
      try {
        const res = await fetch(address, { signal, credentials: 'omit' }); // no extra headers: they would trigger a CORS preflight
        if (res.status === 404 || res.status === 410) throw fail('answer', 'There is nothing at that address. Check the link, and that the list is public.', help);
        if (!res.ok) throw fail('blocked', `${host} would not hand over the list (error ${res.status}). You can still bring it in by hand.`, help);
        return await res.text();
      } catch (e) {
        stopIfAborted(signal); if (e.kind || isAbort(e)) throw e;
        throw fail('blocked', `${host} could not be read from this page. Many sites do not allow it, or you may be offline. You can still bring the list in by hand.`, help);
      }
    }

    let body = await read(url), out;
    if (/\/manifest\.json$/.test(u.pathname)) {
      let m; try { m = JSON.parse(body); } catch (e) { throw fail('answer', 'That addon manifest could not be read.', help); }
      const needs = (c) => (Array.isArray(c.extra) && c.extra.some((x) => x && x.isRequired)) || (Array.isArray(c.extraRequired) && c.extraRequired.length > 0);
      const c = (isObj(m) && Array.isArray(m.catalogs) ? m.catalogs : []).find((x) => isObj(x) && str(x.id) && ['movie', 'series'].includes(x.type) && !needs(x));
      if (!c) throw fail('answer', 'That addon has no movie or series row that can be read on its own.');
      name = str(c.name) || str(m.name);
      body = await read(`${url.split(/[?#]/)[0].replace(/\/manifest\.json$/, '')}/catalog/${c.type}/${encodeURIComponent(c.id)}.json${u.search}`);
    }
    try { out = parse(body, pathName(u)); } catch (e) {
      if (e.kind) { e.help = help; if (e.message === NOTHING) e.message = 'No titles found at that address. You can still bring the list in by hand.'; }
      throw e;
    }
    if (name) out.name = name.slice(0, 80);
    if (host === 'letterboxd.com') out.note = [out.note, 'Only the first page of the list was read. Export it as CSV to get all of it.'].filter(Boolean).join(' ');
    return out;
  }

  // ---- toMetas ----
  const strings = (x) => (Array.isArray(x) ? x : x ? String(x).split(/,\s*/) : []).filter((s) => typeof s === 'string' && s.trim());
  const secure = (x) => (/^https:\/\//.test(x || '') ? x : '');
  function toMeta(r, tt, type) {
    if (!isObj(r) || !str(r.name) || (r.id !== tt && r.imdb_id !== tt)) return null;
    const Q = engine(), m = { id: tt, type, name: str(r.name), poster: secure(r.poster) || Q.posterFor(tt), background: secure(r.background) || Q.backgroundFor(tt) };
    const y = [r.releaseInfo, r.year, r.released].map(str).find((x) => /\d{4}/.test(x)); if (y) m.releaseInfo = y.length > 10 ? y.slice(0, 4) : y;
    if (+r.imdbRating > 0) m.imdbRating = String(r.imdbRating);
    for (const [k, v] of [['genres', r.genres || r.genre], ['cast', r.cast], ['director', r.director]]) { const l = strings(v); if (l.length) m[k] = l; }
    if (str(r.description)) m.description = str(r.description);
    const t = (Array.isArray(r.trailers) ? r.trailers : []).find((x) => x && /^[\w-]{6,20}$/.test(x.source || '')); if (t) m.trailers = [{ source: t.source, type: 'Trailer' }];
    return m;
  }

  const UNREACHABLE = 'The title search could not be reached';
  async function byId(x, signal) {
    const first = x.type === 'series' ? 'series' : 'movie'; let down = false;
    for (const type of [first, first === 'movie' ? 'series' : 'movie']) {
      stopIfAborted(signal);
      try {
        const res = await fetch(`${CINEMETA}/meta/${type}/${x.tt}.json`, { signal });
        if (!res.ok) { if (res.status !== 404) down = true; continue; }
        const d = await res.json(), meta = toMeta(d && d.meta, x.tt, type);
        if (meta) return { meta, reason: x.type && type !== x.type ? `Found as a ${type}` : 'Found' };
      } catch (e) { stopIfAborted(signal); if (isAbort(e)) throw e; down = true; }
    }
    if (x.title) return { meta: engine().inlineMeta([x.tt, x.title, x.year || 0, x.type === 'series' ? 's' : 'm', 0]), reason: 'Added without details' };
    return { meta: null, reason: down ? UNREACHABLE : 'No details found for this id' };
  }

  // Results land in their own place whatever order they finish in, and a title is kept once.
  function collector(list, onItem) {
    const out = new Array(list.length), taken = new Set();
    return { out, put(i, meta, reason) {
      if (out[i]) return;
      if (meta && taken.has(meta.id)) { meta = null; reason = 'Already in this row'; } else if (meta) taken.add(meta.id);
      out[i] = { asked: list[i], meta: meta || null, reason };
      if (onItem) onItem(i, out[i]);
    } };
  }

  async function toMetas(items, { tmdbKey, onItem, signal } = {}) {
    stopIfAborted(signal);
    const list = items || [], { out, put } = collector(list, onItem), ids = [], names = [];
    list.forEach((x, i) => (TT.test(x.tt || '') ? ids : names).push(i));
    await pool(ids, async (i) => { const r = await byId(list[i], signal); stopIfAborted(signal); put(i, r.meta, r.reason); });
    if (names.length) {
      try {
        const AI = ai(); if (!AI) throw fail('network', UNREACHABLE);
        const res = await AI.resolve(names.map((i) => list[i]), { tmdbKey, signal, onItem: (n, r) => put(names[n], r.meta, r.reason) });
        res.forEach((r, n) => put(names[n], r.meta, r.reason));
      } catch (e) {
        stopIfAborted(signal); if (isAbort(e) || e.kind === 'key') throw e; // a refused TMDB key is for the visitor to fix
        names.forEach((i) => put(i, null, UNREACHABLE));
      }
    }
    return out;
  }

  // ---- PublicMetaDB, with the visitor's own key ----
  // UNVERIFIED against the live service: written from its documented shapes and tested with mocks only. Whether it accepts calls from a
  // browser is not documented either. The Authorization header always causes a CORS preflight, so a refusal shows up as a failed fetch.
  const PMDB_HELP = ['PublicMetaDB refused the request from this browser, or could not be reached. Your key may still be fine.', 'Export or copy the list as IMDb ids (they start with tt) or as titles with years.', 'Paste them here, or drop the file here.'];
  const GAP = 35, TRIES = 4; let slot = 0, pause = 0; // 300 requests per 10 seconds, shared by every call
  const sleep = (ms, signal) => new Promise((ok, no) => {
    const stop = () => { clearTimeout(t); try { stopIfAborted(signal); } catch (e) { no(e); } };
    const t = setTimeout(() => { if (signal) signal.removeEventListener('abort', stop); ok(); }, ms);
    if (signal) signal.addEventListener('abort', stop, { once: true });
  });
  function retryAfter(res) {
    const h = res.headers && res.headers.get('Retry-After'); if (!h) return 5000; // also when the browser hides the header
    const ms = /^\s*\d+\s*$/.test(h) ? +h * 1000 : Date.parse(h) - Date.now();
    return Number.isFinite(ms) ? Math.max(0, ms) : 5000;
  }
  function pmdbKey(key) {
    const k = String(key || '').trim();
    if (!k) throw fail('key', 'Paste your PublicMetaDB key first.');
    if (!/^pm-[\w-]{6,200}$/.test(k)) throw fail('key', 'That does not look like a PublicMetaDB key. It starts with pm- and has no spaces.');
    return k;
  }
  async function pmdbGet(path, key, signal) {
    for (let n = 1; ; n++) {
      stopIfAborted(signal);
      const now = Date.now(), at = Math.max(now, slot, pause); slot = at + GAP;
      if (at > now) await sleep(at - now, signal);
      let res; try { res = await fetch(PMDB + path, { headers: { Authorization: `Bearer ${key}` }, credentials: 'omit', signal }); } catch (e) {
        stopIfAborted(signal); if (isAbort(e)) throw e;
        throw fail('blocked', 'PublicMetaDB did not let this page read your list. You can paste it in instead.', PMDB_HELP);
      }
      if (res.status === 429) {
        const wait = retryAfter(res);
        if (n >= TRIES || wait > 60000) throw fail('quota', 'PublicMetaDB is limiting requests for now. Wait a minute and try again.');
        pause = Math.max(pause, Date.now() + wait); continue;
      }
      if (res.status === 401 || res.status === 403) throw fail('key', 'PublicMetaDB did not accept your key. Copy it again from their site and paste it here.');
      if (res.status === 404) throw fail('answer', 'PublicMetaDB could not find that.');
      if (!res.ok) throw fail('network', 'PublicMetaDB is having trouble right now. Try again in a minute.');
      try { return await res.json(); } catch (e) { stopIfAborted(signal); if (isAbort(e)) throw e; throw fail('answer', 'PublicMetaDB sent an answer that could not be read. Try again.'); }
    }
  }
  // Envelopes differ between endpoints ({lists}, {items}, {mappings} or a bare list), so any of them will do.
  const rowsOf = (d, ...keys) => (Array.isArray(d) ? d : keys.map((k) => d && d[k]).find(Array.isArray) || []).filter(isObj);
  async function pmdbPages(path, keys, key, signal, enough) {
    const out = [];
    for (let page = 1; page <= 20; page++) {
      const d = await pmdbGet(`${path}?page=${page}&perPage=500`, key, signal), rows = rowsOf(d, ...keys); out.push(...rows);
      const pages = isObj(d) ? +d.totalPages || +d.total_pages : 0;
      if (!rows.length || (enough && enough(out)) || (pages ? page >= pages : rows.length < 500)) break;
    }
    return out;
  }

  const pmdb = {
    async lists({ key, signal } = {}) {
      const k = pmdbKey(key), seen = new Set();
      return (await pmdbPages('/api/external/lists', ['lists', 'items'], k, signal)).map((l) => ({ id: str(l.id), name: str(l.name) || (l.type === 'watchlist' ? 'Watchlist' : 'Untitled list'), type: l.type === 'watchlist' ? 'watchlist' : 'custom', count: +l.item_count || 0 }))
        .filter((l) => l.id && !seen.has(l.id) && seen.add(l.id));
    },
    // asked is { tmdb, type, tt? }: PublicMetaDB lists hold no names. The result carries .note when the list was cut.
    async items({ key, listId, signal, onItem } = {}) {
      const k = pmdbKey(key), id = str(listId); if (!id || /^\.+$/.test(id)) throw fail('answer', 'Pick a list first.');
      const uniq = (rows) => { const m = new Map(); rows.forEach((r) => { const n = +r.tmdb_id, t = r.media_type === 'tv' ? 'series' : r.media_type === 'movie' ? 'movie' : ''; if (t && Number.isInteger(n) && n > 0) m.set(`${t}${n}`, { tmdb: n, type: t }); }); return [...m.values()]; };
      const all = uniq(await pmdbPages(`/api/external/lists/${encodeURIComponent(id)}/items`, ['items'], k, signal, (rows) => uniq(rows).length > MAX));
      const list = all.slice(0, MAX), { out, put } = collector(list, onItem); let answered = 0, down = null;
      await pool(list, async (x, i) => {
        let tt = '';
        try {
          const rows = rowsOf(await pmdbGet(`/api/external/mappings?tmdb_id=${x.tmdb}&media_type=${x.type === 'series' ? 'tv' : 'movie'}&id_type=imdb`, k, signal), 'mappings', 'items');
          tt = rows.filter((r) => !r.id_type || r.id_type === 'imdb').map((r) => str(r.id_value)).find((v) => TT.test(v)) || ''; answered++;
        } catch (e) {
          if (isAbort(e) || e.kind === 'key' || e.kind === 'quota') throw e;
          if (e.kind === 'answer') { answered++; return put(i, null, 'No IMDb id known for this title'); }
          down = e; return put(i, null, 'PublicMetaDB could not be reached');
        }
        if (!tt) return put(i, null, 'No IMDb id known for this title');
        x.tt = tt; const r = await byId(x, signal); stopIfAborted(signal); put(i, r.meta, r.reason);
      });
      if (down && !answered) throw down;
      if (all.length > MAX) out.note = `Kept the first ${MAX} titles.`;
      return out;
    },
  };

  return { MAX, parse, parseCsv, fromUrl, toMetas, pmdb };
});
