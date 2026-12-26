// <tx-chat>: khung chat dùng chung cho web, app máy tính và app điện thoại. Không phụ thuộc framework.
import { css } from './styles.js';
import { icon } from './icons.js';
import { figure } from './figures.js';
import { renderMarkdown } from './markdown.js';
import { redact, looksLikePatternData, safeContext } from './privacy.js';
import { CHU, KB, langOf } from './chu.js';
import { analyseDraft, looksLikeDraft } from './kiem-tra-json.js';

const SCREENS = KB.vi.SCREENS, ERROR_CODES = CHU.vi.errors;
const MAX_LEN = 500, HISTORY = 6, SHEET_BELOW = 900, GAP = 20, CLOSE_MS = 180, MAX_IMG = 15e6, MAX_JSON = 20e6, IMG_SIDE = 1600;
/** Câu dự phòng khi người dùng đã hỏi hết câu gợi ý của màn hình đang mở. */
const more = ({ SCREENS: sc, ENTRIES }) => [...new Set([...Object.values(sc).flatMap(s => s.questions), ...ENTRIES.flatMap(e => e.next || [])])];
const MORE = { vi: more(KB.vi), en: more(KB.en) };

/** Tạo phần tử. Chuỗi con luôn thành text node. */
function h(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k === 'cls' ? 'class' : k, v === true ? '' : v);
  }
  n.append(...kids.filter(x => x != null)); return n;
}

export class TxChat extends HTMLElement {
  static observedAttributes = ['screen', 'lang'];
  #adapter = null; #ctx = {}; #targets = {}; #turns = []; #open = false; #abort = null; #sheet = false; #full = false;
  #els = {}; #follow = true; #undo = null; #timers = new Set(); #off = null; #watcher = null; #tour = null; #navigate = null; #closing = 0; #att = null; #saved = {};

  /** Tên miền được phép đặt liên kết trong câu trả lời. */
  allowedHosts = [];

  constructor() { super(); this.attachShadow({ mode: 'open' }); const s = new CSSStyleSheet(); s.replaceSync(css); this.shadowRoot.adoptedStyleSheets = [s]; this.#build(); }

  set adapter(a) { this.#adapter = a; this.#els.mock.hidden = !a?.isMock; }
  get adapter() { return this.#adapter; }
  /** { mode, errorCodes }. Trường khác bị bỏ, không gửi đi. */
  set context(c) { this.#ctx = { ...c }; this.#refreshStart(); }
  get context() { return safeContext({ ...this.#ctx, screen: this.screen, lang: this.#lang }, Object.keys(SCREENS)); }
  /** { 'ten-muc': { screen, el: () => Element } } cho nút Chỉ trên màn hình. */
  set guideTargets(t) { this.#targets = t || {}; }
  /** Hàm đổi màn hình của trang chủ, dùng khi mục cần chỉ nằm ở màn hình khác. */
  set navigate(fn) { this.#navigate = fn; }
  get screen() { return SCREENS[this.getAttribute('screen')] ? this.getAttribute('screen') : 'nhap-don'; }
  set screen(v) { this.setAttribute('screen', v); }
  get isOpen() { return this.#open; }
  get turns() { return this.#turns.map(({ role, text, status }) => ({ role, text, status })); }

  /** Ngôn ngữ đọc từ thuộc tính lang: 'en' là tiếng Anh, còn lại là tiếng Việt. */
  get #lang() { return langOf(this.getAttribute('lang')); }
  get #t() { return CHU[this.#lang]; }
  get #kb() { return KB[this.#lang]; }

  attributeChangedCallback(name, old, val) {
    if (!this.#els.sub) return;
    if (name === 'lang') { if (langOf(old) !== langOf(val)) this.#switchLang(langOf(old)); return; }
    this.#els.sub.textContent = this.#t.screen(this.#kb.SCREENS[this.screen].name); this.#refreshStart();
  }
  /** Mỗi ngôn ngữ giữ một cuộc trò chuyện riêng, nên khung chat không bao giờ lẫn hai thứ tiếng. Đổi lại thì cuộc cũ hiện lại. */
  #switchLang(prev) {
    const { log, send, clear, warn, live } = this.#els;
    this.#endTour(false); this.#forgetUndo();
    if (this.#abort) { // câu đang trả lời dở: bỏ cả lượt
      this.#abort.abort(); this.#abort = null; this.#turns.pop();
      let n = log.lastElementChild; while (n && !n.classList.contains('me')) { const p = n.previousElementSibling; n.remove(); n = p; } n?.remove();
      send.replaceChildren(icon('send')); send.classList.remove('stop');
    }
    this.#saved[prev] = { turns: this.#turns, nodes: [...log.children].filter(n => !n.matches('.start,.next')) };
    const now = this.#saved[this.#lang] || { turns: [], nodes: [] };
    this.#turns = now.turns; log.replaceChildren(...now.nodes); clear.disabled = !now.turns.length;
    warn.hidden = true; live.textContent = ''; this.#label();
    if (this.#att) this.#setAtt(this.#att, false); else this.#inputChanged();
    this.#follow = true; this.#refreshStart(); this.#scroll();
  }
  #label() {
    const e = this.#els, t = this.#t, tip = (n, label, title = label) => { n.setAttribute('aria-label', label); n.title = title; };
    e.fab.lastChild.textContent = t.fab; e.title.data = t.title; e.aiBadge.textContent = t.aiBadge; e.sub.textContent = t.screen(this.#kb.SCREENS[this.screen].name);
    tip(e.clear, t.clear); tip(e.x, t.closeChat, t.close); tip(e.send, t.sendQ, t.send); tip(e.clip, t.clip);
    e.mock.textContent = t.mock; e.note.data = t.label; e.disclaimer.textContent = t.disclaimer; e.log.setAttribute('aria-label', t.log);
    e.input.placeholder = t.placeholder; e.input.setAttribute('aria-label', t.input);
    e.toDown.textContent = t.toDown; e.toast.firstChild.textContent = t.cleared; e.toast.lastChild.textContent = t.undo;
    e.root.lang = this.#lang;
  }

  connectedCallback() {
    const c = new AbortController(); this.#off = c; const o = { signal: c.signal };
    window.addEventListener('resize', () => this.#layout(), o);
    window.visualViewport?.addEventListener('resize', () => this.#viewport(), o);
    window.visualViewport?.addEventListener('scroll', () => this.#viewport(), o);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && this.#tour) { e.preventDefault(); this.#endTour(); } }, o);
    this.#layout();
  }
  disconnectedCallback() { this.stop(); this.#endTour(false); this.close(false); this.#off?.abort(); this.#timers.forEach(clearInterval); this.#timers.clear(); }

  // ---------- khung ----------
  #build() {
    const e = this.#els;
    e.fab = h('button', { cls: 'fab', type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: () => this.open() }, icon('chat'), h('span'));
    e.scrim = h('div', { cls: 'scrim', hidden: true, onclick: () => this.close() });
    e.sub = h('small'); e.title = document.createTextNode(''); e.aiBadge = h('span', { cls: 'ai-badge', 'aria-label': 'AI' }); e.note = document.createTextNode(''); e.disclaimer = h('p', { cls: 'ai-disclaimer' });
    e.clear = h('button', { type: 'button', disabled: true, onclick: () => this.clear() }, icon('trash'));
    e.head = h('header', { cls: 'head' }, h('span', { cls: 'grip', 'aria-hidden': 'true' }), h('h2', { id: 't' }, h('span', { cls: 'title-row' }, e.title, e.aiBadge), e.sub), e.clear,
      e.x = h('button', { type: 'button', onclick: () => this.close() }, icon('close')));
    e.mock = h('b', { hidden: true });
    e.log = h('div', { cls: 'log', tabindex: '0', role: 'log', 'aria-live': 'off' });
    e.live = h('div', { cls: 'sr', role: 'status' });
    e.warn = h('p', { cls: 'warn', role: 'alert', hidden: true });
    e.input = h('textarea', { rows: '1', maxlength: String(MAX_LEN), enterkeyhint: 'send', autocomplete: 'off' });
    e.send = h('button', { cls: 'send', type: 'submit', disabled: true }, icon('send'));
    e.file = h('input', { type: 'file', accept: '.json,application/json,image/png,image/jpeg,image/webp', hidden: true, onchange: () => { this.attach(e.file.files[0]); e.file.value = ''; } });
    e.clip = h('button', { cls: 'clip', type: 'button', onclick: () => e.file.click() }, icon('clip'));
    e.att = h('div', { cls: 'att', hidden: true });
    e.cnt = h('p', { cls: 'cnt', hidden: true });
    e.toDown = h('button', { cls: 'down-btn', type: 'button', hidden: true, onclick: () => { const l = this.#els.log; l.scrollTop = l.scrollHeight; e.toDown.hidden = true; } });
    e.toast = h('div', { cls: 'toast', hidden: true }, h('span'), h('button', { type: 'button', onclick: () => this.#restore() }));
    const form = h('form', { cls: 'ask', onsubmit: ev => { ev.preventDefault(); this.#abort ? this.stop() : this.#submit(); } },
      e.toDown, e.toast, e.warn, e.att, e.file, h('div', { cls: 'box' }, e.clip, e.input, e.send), e.cnt, e.disclaimer);
    e.panel = h('section', { cls: 'panel', role: 'dialog', tabindex: '-1', 'aria-labelledby': 't' }, e.head, h('p', { cls: 'note' }, e.mock, e.note), e.log, form, e.live);
    e.root = h('div', { hidden: true }, e.scrim, e.panel);
    e.tour = h('div', { hidden: true });
    this.shadowRoot.append(e.fab, e.root, e.tour);

    e.input.addEventListener('input', () => this.#inputChanged());
    e.input.addEventListener('keydown', ev => {
      // Bộ gõ tiếng Việt đang ghép chữ thì Enter chỉ để chốt chữ, chưa gửi.
      if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && ev.keyCode !== 229) { ev.preventDefault(); if (!this.#abort) this.#submit(); }
    });
    e.input.addEventListener('paste', ev => {
      const img = [...ev.clipboardData.files].find(f => f.type.startsWith('image/')), t = ev.clipboardData.getData('text');
      if (img) { ev.preventDefault(); this.attach(img); } else if (looksLikeDraft(t)) { ev.preventDefault(); this.#setAtt({ kind: 'json', name: this.#t.pasted, text: t }); }
    });
    // Chặn lan ra ngoài để trang chủ không hiểu nhầm là thả file đơn hàng.
    for (const [n, on] of [['dragover', true], ['dragleave', false], ['drop', false]]) e.panel.addEventListener(n, ev => { ev.preventDefault(); ev.stopPropagation(); e.panel.classList.toggle('drop-on', on); if (n === 'drop') this.attach(ev.dataTransfer.files[0]); });
    e.panel.addEventListener('keydown', ev => {
      if (ev.key === 'Escape' && !ev.isComposing) { ev.stopPropagation(); this.close(); }
      else if (ev.key === 'Tab' && this.#sheet) this.#trap(ev);
    });
    e.log.addEventListener('scroll', () => { const l = e.log; this.#follow = Math.abs(l.scrollTop - this.#rest()) < 48 || l.scrollHeight - l.scrollTop - l.clientHeight < 48; if (this.#follow) e.toDown.hidden = true; }, { passive: true });
    this.#label(); this.#dragSheet(); this.#refreshStart();
  }

  open() {
    if (this.#open) return;
    clearTimeout(this.#closing); this.#closed();
    this.#open = true; const e = this.#els;
    e.root.hidden = false; e.fab.hidden = true; e.fab.setAttribute('aria-expanded', 'true');
    this.#layout(); this.#scroll();
    // Trên điện thoại không gọi bàn phím ngay, để người dùng thấy các câu gợi ý.
    (this.#sheet ? e.panel : e.input).focus({ preventScroll: true });
    this.dispatchEvent(new CustomEvent('tx-chat-open', { bubbles: true, composed: true }));
  }
  close(refocus = true) {
    if (!this.#open) return;
    this.#open = false; const e = this.#els;
    e.fab.hidden = false; e.fab.setAttribute('aria-expanded', 'false');
    e.root.setAttribute('closing', ''); e.root.inert = true; this.#layout();
    // Trạng thái đổi ngay, chỉ phần hình còn chạy nốt hiệu ứng đóng.
    if (this.isConnected && !matchMedia('(prefers-reduced-motion:reduce)').matches) this.#closing = setTimeout(() => this.#closed(), CLOSE_MS);
    else this.#closed();
    if (refocus) e.fab.focus({ preventScroll: true });
    this.dispatchEvent(new CustomEvent('tx-chat-close', { bubbles: true, composed: true }));
  }

  #closed() {
    const { root, panel } = this.#els; if (!root.hasAttribute('closing')) return;
    root.hidden = true; root.removeAttribute('closing'); root.inert = false; panel.style.height = ''; this.#full = false; this.#layout();
  }

  #inset() { return this.#open && !this.#sheet ? this.#els.panel.offsetWidth + 2 * GAP : 0; }
  #layout() {
    const e = this.#els; this.#sheet = window.innerWidth < SHEET_BELOW;
    e.root.className = this.#sheet ? `sheet${this.#full ? ' full' : ''}` : 'drawer';
    e.scrim.hidden = !this.#sheet;
    e.panel.setAttribute('aria-modal', String(this.#sheet));
    // Trang chủ dùng biến này để chừa chỗ, nên ngăn chat không đè lên khung vẽ.
    document.documentElement.style.setProperty('--tx-chat-inset', `${this.#inset()}px`);
    document.documentElement.style.overflow = this.#open && this.#sheet ? 'hidden' : '';
    this.#watch(); this.#viewport();
    if (this.#tour) this.#placeTour();
  }
  /** Nút Back của Android đóng ngăn chat thay vì rời trang. */
  #watch() {
    const need = this.#open && this.#sheet;
    if (need && !this.#watcher && 'CloseWatcher' in window) { try { this.#watcher = new CloseWatcher(); this.#watcher.onclose = () => { this.#watcher = null; this.close(); }; } catch { this.#watcher = null; } }
    else if (!need && this.#watcher) { const w = this.#watcher; this.#watcher = null; w.onclose = null; w.destroy(); }
  }
  #viewport() {
    const v = window.visualViewport, r = this.#els.root; if (!v) return;
    const kb = Math.max(0, window.innerHeight - v.height - v.offsetTop), up = kb > 80;
    r.style.setProperty('--kb', up ? `${kb}px` : '0px'); r.style.setProperty('--vh', `${v.height}px`);
    r.classList.toggle('kbd', up);
    if (up && this.#follow) this.#scroll();
  }
  #trap(ev) {
    const f = [...this.#els.panel.querySelectorAll('button,textarea,a[href],[tabindex="0"]')].filter(x => !x.disabled && x.offsetParent !== null);
    const a = this.shadowRoot.activeElement, first = f[0], last = f[f.length - 1];
    if (ev.shiftKey && (a === first || a === this.#els.panel)) { ev.preventDefault(); last.focus(); } else if (!ev.shiftKey && a === last) { ev.preventDefault(); first.focus(); }
  }
  #dragSheet() {
    const { head, panel } = this.#els; let y0 = null, h0 = 0, dy = 0;
    head.addEventListener('pointerdown', ev => { if (!this.#sheet || ev.target.closest('button')) return; y0 = ev.clientY; dy = 0; h0 = panel.offsetHeight; head.setPointerCapture(ev.pointerId); panel.classList.add('dragging'); });
    head.addEventListener('pointermove', ev => { if (y0 === null) return; dy = ev.clientY - y0; panel.style.height = `${Math.max(120, h0 - dy)}px`; });
    const end = () => { if (y0 === null) return; y0 = null; panel.classList.remove('dragging');
      if (dy > 90 && !this.#full) return this.close();
      panel.style.height = ''; if (Math.abs(dy) > 50) { this.#full = dy < 0; this.#layout(); } };
    head.addEventListener('pointerup', end); head.addEventListener('pointercancel', end);
  }

  // ---------- màn hình đầu ----------
  #suggest(title, items) {
    return h('div', { cls: 'sug' }, h('p', {}, title), ...items.slice(0, 3).map(q => h('button', { type: 'button', onclick: () => this.ask(q) }, q, icon('arrow'))));
  }
  #refreshStart() {
    const { log } = this.#els; if (!log) return;
    log.querySelectorAll('.start,.next').forEach(x => x.remove());
    if (this.#abort) return;
    const t = this.#t, s = this.#kb.SCREENS[this.screen], err = t.errors[(this.context.error_codes || []).find(c => Object.hasOwn(ERROR_CODES, c))];
    const box = h('div', { cls: this.#turns.length ? 'next bot' : 'start bot' });
    if (!this.#turns.length) box.append(h('p', { cls: 'hello' }, t.hello, h('span', {}, t.helloText, h('b', {}, s.name), '.')));
    if (err) box.append(h('div', { cls: 'alert' }, h('strong', {}, err[0]), h('button', { cls: 'act', type: 'button', onclick: () => this.ask(err[1]) }, t.howFix)));
    const last = this.#turns[this.#turns.length - 1], asked = new Set(this.#turns.map(x => x.text));
    const own = last?.screen === this.screen ? last.suggestions || [] : [];
    // Câu theo mạch hướng dẫn từng bước vẫn hiện dù đã hỏi, để người dùng quay lại bước cũ được.
    const pool = [...new Set([...own, ...s.questions, ...MORE[this.#lang]])], list = pool.filter(q => (last?.pin && own.includes(q)) || !asked.has(q));
    // Hỏi hết rồi thì mời hỏi lại, để dưới mỗi câu trả lời luôn có lối đi tiếp.
    if (list.length < 3) list.push(...pool.filter(q => !list.includes(q)));
    if (list.length) box.append(this.#suggest(this.#turns.length ? t.related : t.topics, list));
    if (box.childNodes.length) log.append(box);
  }

  // ---------- hỏi và trả lời ----------
  #inputChanged() {
    const { input, send, cnt, warn } = this.#els;
    input.style.height = 'auto'; input.style.height = `${input.scrollHeight}px`;
    if (!this.#abort) send.disabled = !input.value.trim() && !this.#att;
    cnt.hidden = input.value.length < MAX_LEN - 100; cnt.textContent = this.#t.count(input.value.length, MAX_LEN); warn.hidden = true;
  }
  #submit() {
    const { input, warn } = this.#els, raw = input.value.trim(), att = this.#att; if (!raw && !att) return;
    input.value = ''; this.#setAtt(null); warn.hidden = true;
    if (att?.kind === 'json') { this.#checkDraft(att.text, att.name); if (raw) this.ask(raw); }
    else this.ask(raw || this.#t.imgAsk, att?.image);
  }
  /** Nhận file .json (đọc tại chỗ) hoặc ảnh (thu nhỏ rồi chờ người dùng bấm gửi). */
  async attach(file) {
    if (!file) return; const { warn } = this.#els, no = t => { warn.textContent = t; warn.hidden = false; };
    warn.hidden = true;
    if (/^image\/(png|jpeg|webp)$/.test(file.type)) {
      if (file.size > MAX_IMG) return no(this.#t.imgBig);
      try {
        // Vẽ lại qua canvas để thu nhỏ và bỏ thông tin ẩn như vị trí chụp.
        const b = await createImageBitmap(file), k = Math.min(1, IMG_SIDE / Math.max(b.width, b.height)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k));
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height); b.close();
        this.#setAtt({ kind: 'image', name: file.name || this.#t.pastedImg, image: c.toDataURL('image/jpeg', .9) });
      } catch { no(this.#t.imgBad); }
    } else if (/\.json(\.txt)?$/i.test(file.name) || file.type === 'application/json') {
      if (file.size > MAX_JSON) return no(this.#t.fileBig);
      this.#setAtt({ kind: 'json', name: file.name, text: await file.text() });
    } else no(this.#t.fileType);
  }
  #setAtt(a, focus = true) {
    const { att, input } = this.#els, t = this.#t; this.#att = a; att.hidden = !a;
    att.replaceChildren(...(a ? [a.image ? h('img', { src: a.image, alt: '' }) : icon('file'),
      h('div', {}, h('b', {}, a.name), a.kind === 'json' ? t.attJson : this.#adapter?.isMock ? t.attMock : t.attImg),
      h('button', { type: 'button', 'aria-label': t.attDrop, title: t.attDrop, onclick: () => { this.#setAtt(null); input.focus({ preventScroll: true }); } }, icon('close'))] : []));
    this.#inputChanged(); if (a && focus) input.focus({ preventScroll: true });
  }
  #checkDraft(text, name) {
    this.open(); if (this.#abort) return; this.#forgetUndo();
    const { log, live, clear } = this.#els, r = analyseDraft(text, name, this.#lang), md = h('div', { cls: 'md' }, renderMarkdown(r.text));
    log.querySelectorAll('.start,.next').forEach(x => x.remove());
    log.append(h('p', { cls: 'me' }, h('span', { cls: 'fn' }, icon('file'), name)), h('div', { cls: 'bot' }, md, h('div', { cls: 'foot' }, h('span', { cls: 'src' }, this.#t.local))));
    this.#turns.push({ role: 'user', text: name }, { role: 'assistant', text: r.text, status: 'local', screen: this.screen, suggestions: r.suggestions, pin: true });
    clear.disabled = false; this.#follow = true; this.#refreshStart(); this.#scroll(); live.textContent = md.innerText;
  }
  /** Mở ngăn chat và hỏi luôn. Trang chủ gọi được, ví dụ từ dấu ? cạnh một ô nhập. */
  ask(question, image) {
    this.open(); if (this.#abort || !this.#adapter) return Promise.resolve();
    if (looksLikePatternData(question)) { this.#checkDraft(String(question), this.#t.pasted); return Promise.resolve(); }
    const raw = String(question).trim().slice(0, MAX_LEN); if (!raw) return Promise.resolve();
    const { text, kinds } = redact(raw, this.#lang);
    this.#forgetUndo();
    this.#els.log.querySelectorAll('.start,.next').forEach(x => x.remove());
    this.#turns.push({ role: 'user', text, image });
    this.#els.log.append(h('p', { cls: 'me' }, image ? h('img', { src: image, alt: this.#t.sentImg }) : null, text));
    if (kinds.length) this.#els.log.append(h('p', { cls: 'masked' }, this.#t.masked(kinds.join(', '))));
    return this.#run();
  }
  explainError(code) { return Object.hasOwn(ERROR_CODES, code) ? this.ask(this.#t.errors[code][1]) : Promise.resolve(); }
  stop() { this.#abort?.abort(); }

  #history() {
    // Lượt lỗi và lượt bị từ chối vì an toàn không gửi lại, câu hỏi hiện tại luôn nằm cuối.
    const ok = [], t = this.#turns;
    for (let i = 0; i < t.length - 1; i++) if (t[i].role === 'user' && t[i + 1].role === 'assistant' && t[i + 1].status === 'answered') ok.push(t[i], t[i + 1]);
    return [...ok.slice(-HISTORY), t[t.length - 1]].map(m => ({ role: m.role, content: m.text }));
  }

  async #run() {
    const t = this.#t, { log, send, clear, live } = this.#els, ctl = new AbortController(); this.#abort = ctl;
    const turn = { role: 'assistant', text: '', status: 'pending', screen: this.screen };
    const md = h('div', { cls: 'md' }), think = h('div', { cls: 'think' }, h('i'), t.thinking), box = h('div', { cls: 'bot busy' }, think, md);
    const messages = this.#history(), img = this.#turns[this.#turns.length - 1].image, m = img && /^data:([^;]+);base64,(.*)$/.exec(img), images = m ? [{ media_type: m[1], data: m[2] }] : undefined; log.append(box);
    send.replaceChildren(icon('stop')); send.classList.add('stop'); send.disabled = false; send.setAttribute('aria-label', t.stopReply); send.title = t.stop; clear.disabled = true;
    live.textContent = t.replying; this.#follow = true; this.#scroll();
    let raf = 0, meta = {}, fail = null;
    const paint = streaming => { raf = 0; think.remove(); md.replaceChildren(renderMarkdown(turn.text, { allowedHosts: this.allowedHosts, streaming })); this.#scroll(); };
    try {
      for await (const ev of this.#adapter.send({ messages, context: this.context, images, signal: ctl.signal })) {
        if (ctl.signal.aborted) break;
        if (ev.type === 'status') { turn.status = ev.status; if (ev.status === 'rate_limited' || ev.status === 'error') { fail = ev; break; } }
        else if (ev.type === 'token') { turn.text += ev.text; if (!raf) raf = setTimeout(() => paint(true), 40); }
        else if (ev.type === 'done') { meta = ev; break; }
      }
      if (turn.status === 'pending' && !ctl.signal.aborted) { if (turn.text) turn.status = 'answered'; else fail = { status: 'error', reason: 'server' }; }
    } catch { if (!ctl.signal.aborted) fail = { status: 'error', reason: 'server' }; }
    clearTimeout(raf);
    if (this.#abort !== ctl) return; // đã đổi ngôn ngữ, lượt này bị bỏ
    const stopped = ctl.signal.aborted && !meta.type;
    if (stopped) turn.status = 'stopped'; else if (fail) turn.status = fail.status;
    this.#abort = null; box.classList.remove('busy'); think.remove();
    if (turn.text) paint(false);
    if (!this.isConnected) return;
    this.#turns.push(turn); this.#finish(box, turn, meta, fail);
    send.replaceChildren(icon('send')); send.classList.remove('stop'); send.setAttribute('aria-label', t.sendQ); send.title = t.send; clear.disabled = false;
    this.#inputChanged(); this.#refreshStart(); this.#scroll();
  }

  #finish(box, turn, meta, fail) {
    const T = this.#t, { live } = this.#els, retry = label => h('button', { cls: 'act', type: 'button', onclick: () => this.#retry(box) }, icon('retry'), label);
    const card = (kind, ic, title, text, ...more) => { box.append(h('div', { cls: `card ${kind}` }, h('strong', {}, icon(ic), title), text ? h('p', {}, text) : null, ...more)); live.textContent = `${title}. ${text || ''}`; };
    const list = Array.isArray(meta.suggestions) ? meta.suggestions.filter(s => typeof s === 'string' && s.length <= 120).slice(0, 3) : [];
    turn.suggestions = list; turn.pin = meta.pin === true;
    for (const pre of box.querySelectorAll('pre')) { const w = h('div', { cls: 'codewrap' }), b = h('button', { type: 'button', 'aria-label': T.copyCode, title: T.copyCode, onclick: () => this.#copy(b, pre) }, icon('copy')); pre.replaceWith(w); w.append(pre, b); }
    if (turn.status === 'stopped') return card('', 'stop', T.stopped, '', retry(T.resend));
    if (turn.status === 'rate_limited') {
      let left = Math.min(Math.max(1, Math.ceil(fail.retryAfter || 30)), 3600); const b = retry(''), lab = b.lastChild; b.disabled = true;
      const show = () => { lab.data = left > 0 ? T.retryIn(left) : T.retry; b.disabled = left > 0; };
      show(); const id = setInterval(() => { left--; show(); if (left <= 0) { clearInterval(id); this.#timers.delete(id); live.textContent = T.canRetry; } }, 1000); this.#timers.add(id);
      return card('wait', 'clock', ...T.busy, b);
    }
    if (turn.status === 'error') { const [t, d] = T.fail[fail.reason === 'network' && turn.text ? 'interrupted' : fail.reason] || T.fail.server; return card('fail', 'info', t, d, retry(T.retry)); }
    if (turn.status === 'refused_safety') { box.replaceChildren(); return card('safety', 'shield', ...T.unsafe); }
    if (turn.status === 'refused_out_of_scope') { box.replaceChildren(); return card('', 'info', ...T.outOfScope); }

    const fig = meta.figure && figure(meta.figure, this.#lang); if (fig) box.append(fig);
    const steps = (Array.isArray(meta.guide) ? meta.guide : []).filter(s => s && Object.hasOwn(this.#targets, s.target) && typeof s.text === 'string').slice(0, 6);
    if (steps.length) box.append(h('button', { cls: 'act', type: 'button', onclick: () => this.#startTour(steps) }, icon('point'), T.point));
    const src = (Array.isArray(meta.sources) ? meta.sources : []).map(s => s?.title).filter(s => typeof s === 'string').slice(0, 3).join(', ');
    const copy = h('button', { type: 'button', 'aria-label': T.copyReply, title: T.copy, onclick: () => this.#copy(copy, box) }, icon('copy'));
    const vote = (v, label) => { const b = h('button', { type: 'button', cls: v, 'aria-label': label, title: label, 'aria-pressed': 'false', onclick: () => this.#vote(b, meta.message_id, v) }, icon('up')); return b; };
    box.append(h('div', { cls: 'foot' }, h('span', { cls: 'src' }, src ? T.source(src) : ''), copy, vote('up', T.up), vote('down', T.down)));
    live.textContent = box.querySelector('.md').innerText;
  }
  #retry(box) {
    if (this.#abort) return;
    const last = this.#turns[this.#turns.length - 1];
    // Thẻ lỗi cũ ở giữa cuộc trò chuyện: hỏi lại thành lượt mới. Thẻ cuối: thay tại chỗ.
    if (last.role !== 'assistant' || last.status === 'answered' || last.status === 'local' || box !== [...this.#els.log.querySelectorAll('.bot:not(.start,.next)')].pop()) {
      const mine = box.previousElementSibling?.classList.contains('masked') ? box.previousElementSibling.previousElementSibling : box.previousElementSibling;
      return this.ask(mine.textContent);
    }
    this.#turns.pop(); box.remove(); this.#els.log.querySelectorAll('.next').forEach(x => x.remove()); this.#els.input.focus({ preventScroll: true }); return this.#run();
  }
  async #copy(btn, box) {
    const t = this.#t, text = box.localName === 'pre' ? box.textContent : box.querySelector('.md').innerText, old = btn.getAttribute('aria-label'); let ok = true;
    try { await navigator.clipboard.writeText(text); } catch { ok = false; }
    btn.replaceChildren(icon(ok ? 'check' : 'copy')); this.#els.live.textContent = ok ? t.copied : t.copyFail;
    btn.title = ok ? t.copiedTip : t.copyFailTip;
    setTimeout(() => { btn.replaceChildren(icon('copy')); btn.title = old; }, 1800);
  }
  async #vote(btn, messageId, v) {
    const on = btn.getAttribute('aria-pressed') !== 'true', both = [...btn.parentElement.querySelectorAll('[aria-pressed]')], before = both.map(b => b.getAttribute('aria-pressed'));
    both.forEach(b => b.setAttribute('aria-pressed', String(b === btn && on)));
    try { await this.#adapter.feedback({ messageId, value: on ? v : null }); }
    catch { both.forEach((b, i) => b.setAttribute('aria-pressed', before[i])); this.#els.live.textContent = this.#t.voteFail; }
  }
  /** Chỗ dừng khi chữ đang chạy: câu hỏi mới nhất nằm sát mép trên, để người dùng đọc câu trả lời từ đầu. */
  #rest() {
    const l = this.#els.log, me = l.querySelectorAll('.me'), q = me[me.length - 1], end = l.scrollHeight - l.clientHeight;
    return q ? Math.min(end, q.offsetTop - l.offsetTop - 14) : 0;
  }
  #scroll() { const l = this.#els.log; if (this.#follow) l.scrollTop = this.#rest(); else this.#els.toDown.hidden = l.scrollHeight - l.scrollTop - l.clientHeight < 48; }

  // ---------- xóa ----------
  clear() {
    if (this.#abort || !this.#turns.length) return;
    const { log, toast, clear, input } = this.#els;
    this.#forgetUndo(); this.#undo = { turns: this.#turns, nodes: [...log.childNodes].filter(n => !n.classList.contains('next')), id: setTimeout(() => this.#forgetUndo(), 6000) };
    this.#turns = []; log.replaceChildren(); toast.hidden = false; clear.disabled = true; this.#els.live.textContent = this.#t.cleared;
    this.#refreshStart(); input.focus({ preventScroll: true });
  }
  #restore() { const u = this.#undo; if (!u) return; this.#turns = u.turns; this.#els.log.replaceChildren(...u.nodes); this.#els.clear.disabled = false; this.#forgetUndo(); this.#refreshStart(); this.#els.input.focus({ preventScroll: true }); }
  #forgetUndo() { if (this.#undo) clearTimeout(this.#undo.id); this.#undo = null; this.#els.toast.hidden = true; }

  // ---------- chỉ trên màn hình ----------
  async #startTour(steps) {
    const reopen = this.#sheet; if (this.#sheet) this.close(false);
    this.#tour = { steps, i: 0, reopen }; await this.#showStep(0);
  }
  async #showStep(i) {
    const t = this.#tour; if (!t) return; t.i = i; const step = t.steps[i], target = this.#targets[step.target];
    if (target.screen && target.screen !== this.screen && this.#navigate) { this.#navigate(target.screen); await new Promise(r => setTimeout(r, 50)); }
    if (this.#tour !== t) return;
    t.el = target.el?.() || null;
    const T = this.#t, n = t.steps.length, last = i === n - 1;
    const next = h('button', { cls: 'go', type: 'button', onclick: () => last ? this.#endTour() : this.#showStep(i + 1) }, last ? T.done : T.next);
    const ring = this.#els.tour.querySelector('.ring') || h('div', { cls: 'ring' });
    const tip = h('div', { cls: 'tip', role: 'dialog', 'aria-label': T.point }, n > 1 ? h('small', {}, T.stepOf(i + 1, n)) : null,
      h('p', {}, t.el ? step.text : T.notShown), h('div', {}, last && n === 1 ? null : h('button', { type: 'button', onclick: () => this.#endTour() }, T.exit), i > 0 ? h('button', { type: 'button', onclick: () => this.#showStep(i - 1) }, T.back) : null, next));
    this.#els.tour.replaceChildren(ring, tip); this.#els.tour.hidden = false; this.#els.fab.hidden = true;
    t.el?.scrollIntoView({ block: 'center', inline: 'nearest' }); this.#placeTour(); next.focus({ preventScroll: true });
    t.onScroll ||= () => this.#placeTour(); window.addEventListener('scroll', t.onScroll, { capture: true, passive: true });
  }
  #placeTour() {
    const { tour } = this.#els, [ring, tip] = tour.children; if (!tip) return;
    const W = window.innerWidth - this.#inset(), H = window.innerHeight, tw = tip.offsetWidth, th = tip.offsetHeight, el = this.#tour.el;
    ring.hidden = !el; if (!el) { tip.style.left = `${(W - tw) / 2}px`; tip.style.top = `${(H - th) / 2}px`; return; }
    const r = el.getBoundingClientRect(), p = 6, L = Math.max(6, r.left - p), T = Math.max(6, r.top - p), R = Math.min(W - 6, r.right + p), B = Math.min(H - 6, r.bottom + p);
    Object.assign(ring.style, { left: `${L}px`, top: `${T}px`, width: `${Math.max(0, R - L)}px`, height: `${Math.max(0, B - T)}px` });
    const top = B + 14 + th < H ? B + 14 : T - 14 - th > 0 ? T - 14 - th : Math.max(12, H - th - 24);
    tip.style.top = `${top}px`; tip.style.left = `${Math.min(Math.max(12, L), Math.max(12, W - tw - 12))}px`;
  }
  #endTour(back = true) {
    const t = this.#tour; if (!t) return; this.#tour = null; window.removeEventListener('scroll', t.onScroll, { capture: true });
    this.#els.tour.hidden = true; this.#els.tour.replaceChildren(); this.#els.fab.hidden = this.#open;
    if (back && t.reopen) this.#els.fab.focus({ preventScroll: true }); else if (back && this.#open) this.#els.input.focus({ preventScroll: true });
  }
}
if (!customElements.get('tx-chat')) customElements.define('tx-chat', TxChat);
