// <tx-chat>: khung chat dùng chung cho web, app máy tính và app điện thoại. Không phụ thuộc framework.
import { css } from './styles.js';
import { icon } from './icons.js';
import { figure } from './figures.js';
import { renderMarkdown } from './markdown.js';
import { redact, looksLikePatternData, safeContext } from './privacy.js';
import { ENTRIES, SCREENS } from './kien-thuc.js';
import { analyseDraft, looksLikeDraft } from './kiem-tra-json.js';

const LABEL = 'Trợ lý AI TesseraX — chỉ hỗ trợ hướng dẫn sử dụng & giải thích kết quả, không truy cập dữ liệu mật của tài khoản khác.';
const MAX_LEN = 500, HISTORY = 6, SHEET_BELOW = 900, GAP = 20, CLOSE_MS = 180, MAX_IMG = 15e6, MAX_JSON = 20e6, IMG_SIDE = 1600;
const IMG_ASK = 'Đề nghị kiểm tra file .json trong ảnh đính kèm';
/** Câu dự phòng khi người dùng đã hỏi hết câu gợi ý của màn hình đang mở. */
const MORE = [...new Set([...Object.values(SCREENS).flatMap(s => s.questions), ...ENTRIES.flatMap(e => e.next || [])])];

const ERRORS = {
  MISSING_PIECE: ['Sơ đồ đang thiếu chi tiết', 'Xử lý cảnh báo thiếu chi tiết'],
  OVERLAP: ['Có chi tiết đang chồng lên nhau', 'Xử lý cảnh báo chồng lấn chi tiết'],
  OUT_OF_FABRIC: ['Có chi tiết vượt mép vải', 'Xử lý cảnh báo chi tiết vượt mép vải'],
  BAD_FILE: ['File đơn hàng chưa đọc được', 'Cấu trúc file đơn hàng'],
};
const FAIL = {
  network: ['Mất kết nối mạng', 'Quý khách vui lòng kiểm tra kết nối và bấm Thử lại. Câu hỏi đã được giữ nguyên.'],
  timeout: ['Hệ thống phản hồi chậm hơn dự kiến', 'Quý khách vui lòng bấm Thử lại để gửi lại câu hỏi.'],
  interrupted: ['Câu trả lời bị gián đoạn', 'Phần đã nhận được giữ lại bên trên. Quý khách vui lòng bấm Thử lại để nhận câu trả lời đầy đủ.'],
  server: ['Dịch vụ tạm thời gián đoạn', 'Rất xin lỗi Quý khách vì sự bất tiện này. Quý khách vui lòng thử lại sau ít phút.'],
};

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
  static observedAttributes = ['screen'];
  #adapter = null; #ctx = {}; #targets = {}; #turns = []; #open = false; #abort = null; #sheet = false; #full = false;
  #els = {}; #follow = true; #undo = null; #timers = new Set(); #off = null; #watcher = null; #tour = null; #navigate = null; #closing = 0; #att = null;

  /** Tên miền được phép đặt liên kết trong câu trả lời. */
  allowedHosts = [];

  constructor() { super(); this.attachShadow({ mode: 'open' }); const s = new CSSStyleSheet(); s.replaceSync(css); this.shadowRoot.adoptedStyleSheets = [s]; this.#build(); }

  set adapter(a) { this.#adapter = a; this.#els.mock.hidden = !a?.isMock; }
  get adapter() { return this.#adapter; }
  /** { mode, errorCodes }. Trường khác bị bỏ, không gửi đi. */
  set context(c) { this.#ctx = { ...c }; this.#refreshStart(); }
  get context() { return safeContext({ ...this.#ctx, screen: this.screen }, Object.keys(SCREENS)); }
  /** { 'ten-muc': { screen, el: () => Element } } cho nút Chỉ trên màn hình. */
  set guideTargets(t) { this.#targets = t || {}; }
  /** Hàm đổi màn hình của trang chủ, dùng khi mục cần chỉ nằm ở màn hình khác. */
  set navigate(fn) { this.#navigate = fn; }
  get screen() { return SCREENS[this.getAttribute('screen')] ? this.getAttribute('screen') : 'nhap-don'; }
  set screen(v) { this.setAttribute('screen', v); }
  get isOpen() { return this.#open; }
  get turns() { return this.#turns.map(({ role, text, status }) => ({ role, text, status })); }

  attributeChangedCallback() { if (this.#els.sub) { this.#els.sub.textContent = `Màn hình ${SCREENS[this.screen].name}`; this.#refreshStart(); } }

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
    e.fab = h('button', { cls: 'fab', type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: () => this.open() }, icon('chat'), h('span', {}, 'Trợ lý hướng dẫn'));
    e.scrim = h('div', { cls: 'scrim', hidden: true, onclick: () => this.close() });
    e.sub = h('small', {}, `Màn hình ${SCREENS[this.screen].name}`);
    e.clear = h('button', { type: 'button', 'aria-label': 'Xóa lịch sử trò chuyện', title: 'Xóa lịch sử trò chuyện', disabled: true, onclick: () => this.clear() }, icon('trash'));
    e.head = h('header', { cls: 'head' }, h('span', { cls: 'grip', 'aria-hidden': 'true' }), h('h2', { id: 't' }, 'Trợ lý TesseraX', e.sub), e.clear,
      h('button', { type: 'button', 'aria-label': 'Đóng trợ lý', title: 'Đóng', onclick: () => this.close() }, icon('close')));
    e.mock = h('b', { hidden: true }, 'Bản chạy thử, nội dung trả lời được biên soạn sẵn.');
    e.log = h('div', { cls: 'log', tabindex: '0', role: 'log', 'aria-label': 'Nội dung trò chuyện', 'aria-live': 'off' });
    e.live = h('div', { cls: 'sr', role: 'status' });
    e.warn = h('p', { cls: 'warn', role: 'alert', hidden: true });
    e.input = h('textarea', { rows: '1', maxlength: String(MAX_LEN), placeholder: 'Nhập nội dung cần hỗ trợ', 'aria-label': 'Nội dung cần hỗ trợ', enterkeyhint: 'send', autocomplete: 'off' });
    e.send = h('button', { cls: 'send', type: 'submit', 'aria-label': 'Gửi câu hỏi', title: 'Gửi', disabled: true }, icon('send'));
    e.file = h('input', { type: 'file', accept: '.json,application/json,image/png,image/jpeg,image/webp', hidden: true, onchange: () => { this.attach(e.file.files[0]); e.file.value = ''; } });
    e.clip = h('button', { cls: 'clip', type: 'button', 'aria-label': 'Đính kèm file .json hoặc ảnh', title: 'Đính kèm file .json hoặc ảnh', onclick: () => e.file.click() }, icon('clip'));
    e.att = h('div', { cls: 'att', hidden: true });
    e.cnt = h('p', { cls: 'cnt', hidden: true });
    e.toDown = h('button', { cls: 'down-btn', type: 'button', hidden: true, onclick: () => { const l = this.#els.log; l.scrollTop = l.scrollHeight; e.toDown.hidden = true; } }, 'Xem phần mới nhất');
    e.toast = h('div', { cls: 'toast', hidden: true }, h('span', {}, 'Đã xóa lịch sử trò chuyện.'), h('button', { type: 'button', onclick: () => this.#restore() }, 'Hoàn tác'));
    const form = h('form', { cls: 'ask', onsubmit: ev => { ev.preventDefault(); this.#abort ? this.stop() : this.#submit(); } },
      e.toDown, e.toast, e.warn, e.att, e.file, h('div', { cls: 'box' }, e.clip, e.input, e.send), e.cnt);
    e.panel = h('section', { cls: 'panel', role: 'dialog', tabindex: '-1', 'aria-labelledby': 't' }, e.head, h('p', { cls: 'note' }, e.mock, LABEL), e.log, form, e.live);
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
      if (img) { ev.preventDefault(); this.attach(img); } else if (looksLikeDraft(t)) { ev.preventDefault(); this.#setAtt({ kind: 'json', name: 'Đoạn JSON đã dán', text: t }); }
    });
    // Chặn lan ra ngoài để trang chủ không hiểu nhầm là thả file đơn hàng.
    for (const [n, on] of [['dragover', true], ['dragleave', false], ['drop', false]]) e.panel.addEventListener(n, ev => { ev.preventDefault(); ev.stopPropagation(); e.panel.classList.toggle('drop-on', on); if (n === 'drop') this.attach(ev.dataTransfer.files[0]); });
    e.panel.addEventListener('keydown', ev => {
      if (ev.key === 'Escape' && !ev.isComposing) { ev.stopPropagation(); this.close(); }
      else if (ev.key === 'Tab' && this.#sheet) this.#trap(ev);
    });
    e.log.addEventListener('scroll', () => { const l = e.log; this.#follow = Math.abs(l.scrollTop - this.#rest()) < 48 || l.scrollHeight - l.scrollTop - l.clientHeight < 48; if (this.#follow) e.toDown.hidden = true; }, { passive: true });
    this.#dragSheet(); this.#refreshStart();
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
    const s = SCREENS[this.screen], err = ERRORS[(this.context.error_codes || []).find(c => Object.hasOwn(ERRORS, c))];
    const box = h('div', { cls: this.#turns.length ? 'next bot' : 'start bot' });
    if (!this.#turns.length) box.append(h('p', { cls: 'hello' }, 'Kính chào Quý khách', h('span', {}, 'Trợ lý TesseraX sẵn sàng hướng dẫn sử dụng màn hình ', h('b', {}, s.name), '.')));
    if (err) box.append(h('div', { cls: 'alert' }, h('strong', {}, err[0]), h('button', { cls: 'act', type: 'button', onclick: () => this.ask(err[1]) }, 'Xem cách xử lý')));
    const last = this.#turns[this.#turns.length - 1], asked = new Set(this.#turns.map(t => t.text));
    const own = last?.screen === this.screen ? last.suggestions || [] : [];
    // Câu theo mạch hướng dẫn từng bước vẫn hiện dù đã hỏi, để người dùng quay lại bước cũ được.
    const pool = [...new Set([...own, ...s.questions, ...MORE])], list = pool.filter(q => (last?.pin && own.includes(q)) || !asked.has(q));
    // Hỏi hết rồi thì mời hỏi lại, để dưới mỗi câu trả lời luôn có lối đi tiếp.
    if (list.length < 3) list.push(...pool.filter(q => !list.includes(q)));
    if (list.length) box.append(this.#suggest(this.#turns.length ? 'Nội dung liên quan' : 'Chủ đề thường được quan tâm', list));
    if (box.childNodes.length) log.append(box);
  }

  // ---------- hỏi và trả lời ----------
  #inputChanged() {
    const { input, send, cnt, warn } = this.#els;
    input.style.height = 'auto'; input.style.height = `${input.scrollHeight}px`;
    if (!this.#abort) send.disabled = !input.value.trim() && !this.#att;
    cnt.hidden = input.value.length < MAX_LEN - 100; cnt.textContent = `${input.value.length}/${MAX_LEN} ký tự`; warn.hidden = true;
  }
  #submit() {
    const { input, warn } = this.#els, raw = input.value.trim(), att = this.#att; if (!raw && !att) return;
    input.value = ''; this.#setAtt(null); warn.hidden = true;
    if (att?.kind === 'json') { this.#checkDraft(att.text, att.name); if (raw) this.ask(raw); }
    else this.ask(raw || IMG_ASK, att?.image);
  }
  /** Nhận file .json (đọc tại chỗ) hoặc ảnh (thu nhỏ rồi chờ người dùng bấm gửi). */
  async attach(file) {
    if (!file) return; const { warn } = this.#els, no = t => { warn.textContent = t; warn.hidden = false; };
    warn.hidden = true;
    if (/^image\/(png|jpeg|webp)$/.test(file.type)) {
      if (file.size > MAX_IMG) return no('Ảnh vượt quá 15 MB. Quý khách vui lòng chọn ảnh có dung lượng nhỏ hơn.');
      try {
        // Vẽ lại qua canvas để thu nhỏ và bỏ thông tin ẩn như vị trí chụp.
        const b = await createImageBitmap(file), k = Math.min(1, IMG_SIDE / Math.max(b.width, b.height)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k));
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height); b.close();
        this.#setAtt({ kind: 'image', name: file.name || 'Ảnh đã dán', image: c.toDataURL('image/jpeg', .9) });
      } catch { no('Không mở được ảnh. Quý khách vui lòng chọn ảnh PNG hoặc JPG khác.'); }
    } else if (/\.json(\.txt)?$/i.test(file.name) || file.type === 'application/json') {
      if (file.size > MAX_JSON) return no('File vượt quá 20 MB. Quý khách vui lòng chọn file có dung lượng nhỏ hơn.');
      this.#setAtt({ kind: 'json', name: file.name, text: await file.text() });
    } else no('Định dạng chưa được hỗ trợ. Quý khách vui lòng chọn file .json hoặc ảnh PNG, JPG, WebP.');
  }
  #setAtt(a) {
    const { att, input } = this.#els; this.#att = a; att.hidden = !a;
    att.replaceChildren(...(a ? [a.image ? h('img', { src: a.image, alt: '' }) : icon('file'),
      h('div', {}, h('b', {}, a.name), a.kind === 'json' ? 'Kiểm tra trên thiết bị, không gửi đi.' : this.#adapter?.isMock ? 'Bản chạy thử, ảnh không được gửi đi.' : 'Ảnh sẽ được gửi tới trợ lý AI để đọc.'),
      h('button', { type: 'button', 'aria-label': 'Bỏ đính kèm', title: 'Bỏ đính kèm', onclick: () => { this.#setAtt(null); input.focus({ preventScroll: true }); } }, icon('close'))] : []));
    this.#inputChanged(); if (a) input.focus({ preventScroll: true });
  }
  #checkDraft(text, name) {
    this.open(); if (this.#abort) return; this.#forgetUndo();
    const { log, live, clear } = this.#els, r = analyseDraft(text, name), md = h('div', { cls: 'md' }, renderMarkdown(r.text));
    log.querySelectorAll('.start,.next').forEach(x => x.remove());
    log.append(h('p', { cls: 'me' }, h('span', { cls: 'fn' }, icon('file'), name)), h('div', { cls: 'bot' }, md, h('div', { cls: 'foot' }, h('span', { cls: 'src' }, 'Đã kiểm tra trên thiết bị của Quý khách. Nội dung không được gửi đi.'))));
    this.#turns.push({ role: 'user', text: name }, { role: 'assistant', text: r.text, status: 'local', screen: this.screen, suggestions: r.suggestions, pin: true });
    clear.disabled = false; this.#follow = true; this.#refreshStart(); this.#scroll(); live.textContent = md.innerText;
  }
  /** Mở ngăn chat và hỏi luôn. Trang chủ gọi được, ví dụ từ dấu ? cạnh một ô nhập. */
  ask(question, image) {
    this.open(); if (this.#abort || !this.#adapter) return Promise.resolve();
    if (looksLikePatternData(question)) { this.#checkDraft(String(question), 'Đoạn JSON đã dán'); return Promise.resolve(); }
    const raw = String(question).trim().slice(0, MAX_LEN); if (!raw) return Promise.resolve();
    const { text, kinds } = redact(raw);
    this.#forgetUndo();
    this.#els.log.querySelectorAll('.start,.next').forEach(x => x.remove());
    this.#turns.push({ role: 'user', text, image });
    this.#els.log.append(h('p', { cls: 'me' }, image ? h('img', { src: image, alt: 'Ảnh đã đính kèm' }) : null, text));
    if (kinds.length) this.#els.log.append(h('p', { cls: 'masked' }, `Đã che ${kinds.join(', ')} trước khi gửi.`));
    return this.#run();
  }
  explainError(code) { return Object.hasOwn(ERRORS, code) ? this.ask(ERRORS[code][1]) : Promise.resolve(); }
  stop() { this.#abort?.abort(); }

  #history() {
    // Lượt lỗi và lượt bị từ chối vì an toàn không gửi lại, câu hỏi hiện tại luôn nằm cuối.
    const ok = [], t = this.#turns;
    for (let i = 0; i < t.length - 1; i++) if (t[i].role === 'user' && t[i + 1].role === 'assistant' && t[i + 1].status === 'answered') ok.push(t[i], t[i + 1]);
    return [...ok.slice(-HISTORY), t[t.length - 1]].map(m => ({ role: m.role, content: m.text }));
  }

  async #run() {
    const { log, send, clear, live } = this.#els, ctl = new AbortController(); this.#abort = ctl;
    const turn = { role: 'assistant', text: '', status: 'pending', screen: this.screen };
    const md = h('div', { cls: 'md' }), think = h('div', { cls: 'think' }, h('i'), 'Đang tra cứu tài liệu hướng dẫn'), box = h('div', { cls: 'bot busy' }, think, md);
    const messages = this.#history(), img = this.#turns[this.#turns.length - 1].image, m = img && /^data:([^;]+);base64,(.*)$/.exec(img), images = m ? [{ media_type: m[1], data: m[2] }] : undefined; log.append(box);
    send.replaceChildren(icon('stop')); send.classList.add('stop'); send.disabled = false; send.setAttribute('aria-label', 'Dừng trả lời'); send.title = 'Dừng'; clear.disabled = true;
    live.textContent = 'Trợ lý đang trả lời.'; this.#follow = true; this.#scroll();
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
    const stopped = ctl.signal.aborted && !meta.type;
    if (stopped) turn.status = 'stopped'; else if (fail) turn.status = fail.status;
    this.#abort = null; box.classList.remove('busy'); think.remove();
    if (turn.text) paint(false);
    if (!this.isConnected) return;
    this.#turns.push(turn); this.#finish(box, turn, meta, fail);
    send.replaceChildren(icon('send')); send.classList.remove('stop'); send.setAttribute('aria-label', 'Gửi câu hỏi'); send.title = 'Gửi'; clear.disabled = false;
    this.#inputChanged(); this.#refreshStart(); this.#scroll();
  }

  #finish(box, turn, meta, fail) {
    const { live } = this.#els, retry = label => h('button', { cls: 'act', type: 'button', onclick: () => this.#retry(box) }, icon('retry'), label);
    const card = (kind, ic, title, text, ...more) => { box.append(h('div', { cls: `card ${kind}` }, h('strong', {}, icon(ic), title), text ? h('p', {}, text) : null, ...more)); live.textContent = `${title}. ${text || ''}`; };
    const list = Array.isArray(meta.suggestions) ? meta.suggestions.filter(s => typeof s === 'string' && s.length <= 120).slice(0, 3) : [];
    turn.suggestions = list; turn.pin = meta.pin === true;
    for (const pre of box.querySelectorAll('pre')) { const w = h('div', { cls: 'codewrap' }), b = h('button', { type: 'button', 'aria-label': 'Sao chép đoạn mã', title: 'Sao chép đoạn mã', onclick: () => this.#copy(b, pre) }, icon('copy')); pre.replaceWith(w); w.append(pre, b); }
    if (turn.status === 'stopped') return card('', 'stop', 'Đã dừng trả lời', '', retry('Gửi lại câu hỏi'));
    if (turn.status === 'rate_limited') {
      let left = Math.min(Math.max(1, Math.ceil(fail.retryAfter || 30)), 3600); const b = retry(''), lab = b.lastChild; b.disabled = true;
      const show = () => { lab.data = left > 0 ? `Thử lại sau ${left} giây` : 'Thử lại'; b.disabled = left > 0; };
      show(); const id = setInterval(() => { left--; show(); if (left <= 0) { clearInterval(id); this.#timers.delete(id); live.textContent = 'Quý khách có thể thử lại.'; } }, 1000); this.#timers.add(id);
      return card('wait', 'clock', 'Hệ thống đang nhận nhiều yêu cầu', 'Quý khách vui lòng chờ trong giây lát trước khi gửi câu hỏi tiếp theo.', b);
    }
    if (turn.status === 'error') { const [t, d] = FAIL[fail.reason === 'network' && turn.text ? 'interrupted' : fail.reason] || FAIL.server; return card('fail', 'info', t, d, retry('Thử lại')); }
    if (turn.status === 'refused_safety') { box.replaceChildren(); return card('safety', 'shield', 'Rất tiếc, trợ lý không thể hỗ trợ yêu cầu này', 'Để bảo mật thông tin, trợ lý không cung cấp cấu hình hệ thống, mã truy cập hoặc dữ liệu của tài khoản khác. Nếu cần hỗ trợ về tài khoản, Quý khách vui lòng liên hệ quản trị viên của doanh nghiệp.'); }
    if (turn.status === 'refused_out_of_scope') { box.replaceChildren(); return card('', 'info', 'Rất tiếc, nội dung này nằm ngoài phạm vi hỗ trợ', 'Trợ lý hỗ trợ hướng dẫn sử dụng TesseraX và giải thích kết quả giác sơ đồ. Quý khách có thể tham khảo các chủ đề bên dưới.'); }

    const fig = meta.figure && figure(meta.figure); if (fig) box.append(fig);
    const steps = (Array.isArray(meta.guide) ? meta.guide : []).filter(s => s && Object.hasOwn(this.#targets, s.target) && typeof s.text === 'string').slice(0, 6);
    if (steps.length) box.append(h('button', { cls: 'act', type: 'button', onclick: () => this.#startTour(steps) }, icon('point'), 'Chỉ trên màn hình'));
    const src = (Array.isArray(meta.sources) ? meta.sources : []).map(s => s?.title).filter(s => typeof s === 'string').slice(0, 3).join(', ');
    const copy = h('button', { type: 'button', 'aria-label': 'Sao chép câu trả lời', title: 'Sao chép', onclick: () => this.#copy(copy, box) }, icon('copy'));
    const vote = (v, label) => { const b = h('button', { type: 'button', cls: v, 'aria-label': label, title: label, 'aria-pressed': 'false', onclick: () => this.#vote(b, meta.message_id, v) }, icon('up')); return b; };
    box.append(h('div', { cls: 'foot' }, h('span', { cls: 'src' }, src ? `Nguồn: Hướng dẫn, mục ${src}` : ''), copy, vote('up', 'Hữu ích'), vote('down', 'Chưa hữu ích')));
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
    const text = box.localName === 'pre' ? box.textContent : box.querySelector('.md').innerText, old = btn.getAttribute('aria-label'); let ok = true;
    try { await navigator.clipboard.writeText(text); } catch { ok = false; }
    btn.replaceChildren(icon(ok ? 'check' : 'copy')); this.#els.live.textContent = ok ? 'Đã sao chép.' : 'Chưa sao chép được. Quý khách vui lòng chọn văn bản để sao chép.';
    btn.title = ok ? 'Đã sao chép' : 'Chưa sao chép được';
    setTimeout(() => { btn.replaceChildren(icon('copy')); btn.title = old; }, 1800);
  }
  async #vote(btn, messageId, v) {
    const on = btn.getAttribute('aria-pressed') !== 'true', both = [...btn.parentElement.querySelectorAll('[aria-pressed]')], before = both.map(b => b.getAttribute('aria-pressed'));
    both.forEach(b => b.setAttribute('aria-pressed', String(b === btn && on)));
    try { await this.#adapter.feedback({ messageId, value: on ? v : null }); }
    catch { both.forEach((b, i) => b.setAttribute('aria-pressed', before[i])); this.#els.live.textContent = 'Chưa gửi được đánh giá.'; }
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
    this.#turns = []; log.replaceChildren(); toast.hidden = false; clear.disabled = true; this.#els.live.textContent = 'Đã xóa lịch sử trò chuyện.';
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
    const n = t.steps.length, last = i === n - 1;
    const next = h('button', { cls: 'go', type: 'button', onclick: () => last ? this.#endTour() : this.#showStep(i + 1) }, last ? 'Xong' : 'Tiếp');
    const ring = this.#els.tour.querySelector('.ring') || h('div', { cls: 'ring' });
    const tip = h('div', { cls: 'tip', role: 'dialog', 'aria-label': 'Chỉ trên màn hình' }, n > 1 ? h('small', {}, `Bước ${i + 1} trên ${n}`) : null,
      h('p', {}, t.el ? step.text : 'Mục này chưa hiển thị trên màn hình hiện tại.'), h('div', {}, last && n === 1 ? null : h('button', { type: 'button', onclick: () => this.#endTour() }, 'Thoát'), i > 0 ? h('button', { type: 'button', onclick: () => this.#showStep(i - 1) }, 'Quay lại') : null, next));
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
