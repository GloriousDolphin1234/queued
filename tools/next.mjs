// Writes next.html, the try-out page for new editor controls: index.html plus assets/desk.*, with its own saved copy so nothing
// on the real page changes. Run after tools/stamp.mjs: node tools/next.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root = new URL('../', import.meta.url), read = (f) => readFileSync(new URL(f, root)), v = (f) => `${f}?v=${createHash('sha256').update(read(f)).digest('hex').slice(0, 8)}`;
let s = read('index.html').toString(); const put = (a, b) => { if (s.split(a).length !== 2) throw new Error(`Not found once: ${a}`); s = s.replace(a, () => b); };
const ic = (n) => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
put('</title>', ' (try-out)</title>\n<meta name="robots" content="noindex">');
s = s.replace('<html ', '<html data-store="try." '); if (!s.includes('data-store')) throw new Error('html');
s = s.replace(/<meta name="build" content="\w*">/, '');
put('</head>', `<link rel="stylesheet" href="${v('assets/desk.css')}">\n</head>`);
put('</svg>\n<header', `  <symbol id="i-rows" viewBox="0 0 20 20"><path d="M3 5h14M3 10h14M3 15h14"/></symbol>\n  <symbol id="i-tv" viewBox="0 0 20 20"><rect x="2.500" y="4" width="15" height="10.500" rx="2"/><path d="M7 17.500h6"/></symbol>\n  <symbol id="i-chat" viewBox="0 0 20 20"><path d="M3 4.500h14v9.500H9.500L6 17v-3H3z"/></symbol>\n  <symbol id="i-star" viewBox="0 0 20 20"><path d="M10 3v14M3 10h14M5.500 5.500l9 9M14.500 5.500l-9 9"/></symbol>\n</svg>\n<header`);
put('  <div class="tools">\n', `  <div id="viewSeg" class="seg" role="group" aria-label="View" hidden></div>\n  <div class="tools">\n    <button type="button" class="btn btn-quiet" id="tplBtn">Templates</button><button type="button" class="btn btn-quiet" id="helpBtn" aria-expanded="false" aria-controls="helper">Help</button>\n`);
put('<button type="button" data-dlg="aboutDlg">', '<button type="button" id="helpMenu">Help and tour</button>\n      <button type="button" data-dlg="aboutDlg">');
put('<div id="tools"', `<aside id="layers" aria-label="Your screen" hidden>
  <div class="d-top"><h2>Your screen</h2><button type="button" class="btn" id="rowsDone">Done</button></div>
  <button type="button" class="btn btn-primary" id="layerAdd">${ic('plus')}Add a row</button>
  <ul id="layerList" class="scrolls"></ul>
  <div id="layerFoot"></div>
</aside>
<aside id="design" aria-label="Design" hidden>
  <div id="designHead" class="d-top"></div>
  <div class="seg" id="designScope" role="group" aria-label="What to change"></div>
  <div id="designBody" class="scrolls"></div>
</aside>
<div id="hello" role="region" aria-labelledby="helloH" hidden><p><strong id="helloH">Design your TV home screen</strong> New here? Take five small steps and try each one for real.</p><div class="btns"><button type="button" class="btn btn-quiet" id="helloBtn">Skip</button><button type="button" class="btn" id="helloTpl">Templates</button><button type="button" class="btn btn-primary" id="helloTour">Show me how</button></div></div>
<div id="tourRing" aria-hidden="true" hidden></div>
<div id="tour" role="dialog" aria-labelledby="tourH" aria-describedby="tourText" hidden></div>
<aside id="helper" role="dialog" aria-labelledby="helpH" hidden>
  <div class="d-top"><h2 id="helpH" tabindex="-1">Help</h2><button type="button" class="icon-btn" id="helpX" aria-label="Close help">${ic('x')}</button></div>
  <div id="helpLog" class="scrolls" role="log" aria-live="polite" tabindex="0" aria-label="Conversation"></div>
  <form id="helpForm" autocomplete="off"><label class="sr-only" for="helpAsk">What do you want to change?</label><input id="helpAsk" class="field" type="text" maxlength="600" placeholder="Make it cozy for a rainy night" enterkeyhint="send"><button class="btn btn-primary">Send</button></form>
  <p id="helpFoot" class="hint"></p>
</aside>
<nav id="dock" aria-label="Tools" hidden></nav>
<dialog id="addWin" class="wide-dlg" aria-labelledby="addWinH">
  <div class="dlg-head"><h2 id="addWinH" tabindex="-1">Add a row</h2><button type="button" class="icon-btn" data-close aria-label="Close">${ic('x')}</button></div>
  <form id="winForm" autocomplete="off"><label class="sr-only" for="winAsk">Search</label><input id="winAsk" class="field big" type="text" placeholder="Search, like 90s horror or Netflix" autocapitalize="off" spellcheck="false" enterkeyhint="done"></form>
  <div class="seg" id="winTabs" role="group" aria-label="Kind of row"></div>
  <div id="winBody" class="stack"></div>
</dialog>
<dialog id="tplWin" class="wide-dlg" aria-labelledby="tplH">
  <div class="dlg-head"><h2 id="tplH">Templates</h2><button type="button" class="icon-btn" data-close aria-label="Close">${ic('x')}</button></div>
  <div id="tplBody" class="stack"></div>
</dialog>
<div id="tools"`);
s = s.replace(/(<script src="assets\/studio-export\.js[^\n]*\n)/, (m) => `<script src="${v('assets/desk.js')}"></script>\n<script src="${v('assets/helper.js')}"></script>\n<script src="${v('assets/studio-helper.js')}"></script>\n${m}`);
writeFileSync(new URL('next.html', root), s);
