// Fails the build when the user could see text in the wrong language. Run: npm run check:i18n
//
// Write text in one of these ways, always with both languages:
//   L('Tiếng Việt', 'English')            next to the markup, after `const L = pick(lang)`
//   { vi: 'Tiếng Việt', en: 'English' }   outside React (engine, errors), shown with say(lang, text)
//   lang === 'vi' ? 'Tiếng Việt' : 'English'
//   a key in src/i18n/translations.ts, shown with t.key
// Numbers shown to the user go through num(lang, value, digits).
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const SRC = join(ROOT, 'src');
const VIET = /[ăâđêôơưáàảãạắằẳẵặấầẩẫậéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/i;
// Names, units and codes that read the same in every language
const SAME = /\b(TesseraX|Tessy|GitHub|Facebook|JSON|SVG|CAD|API|Rust|Tauri|React|Vite|PPJ|Group|Boundless|solutions|vertices|marker_id|markers|placements|Web|ESG|XL|[SMLWXYnxm]|mm|KB|kg|https?)\b/g;
const SHOWN_ATTRS = new Set(['title', 'alt', 'placeholder', 'aria-label', 'label']);
// Vietnamese-only by design: the prepared answers have a parallel English file, compared below
const VI_FILES = new Set(['chatbot/kien-thuc.js', 'chatbot/huong-dan-json.js']);
const EN_FILES = new Set(['chatbot/kien-thuc.en.js']);
const SKIP = new Set(['chatbot/styles.js']); // CSS, only its comments are Vietnamese

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : /\.(tsx?|js)$/.test(e.name) && !e.name.endsWith('.d.ts') ? [join(dir, e.name)] : []
  );
const problems = [];
const clean = (s) => s.replace(/\s+/g, ' ').trim().slice(0, 70);

/** 'vi' | 'en' ('draft' for the languages not offered yet) when the node sits in the slot for that language, otherwise null. */
function slot(node) {
  for (let n = node, p = n.parent; p; n = p, p = p.parent) {
    if (ts.isCallExpression(p) && ts.isIdentifier(p.expression) && p.expression.text === 'L' && p.arguments.length === 2) return p.arguments[0] === n ? 'vi' : 'en';
    if (ts.isCallExpression(p) && ts.isCallExpression(p.expression) && p.expression.expression.getText() === 'pick') return p.arguments[0] === n ? 'vi' : 'en';
    if (ts.isPropertyAssignment(p) && p.initializer === n) {
      const key = p.name.getText();
      const other = { vi: 'en', en: 'vi' }[key];
      if (other && p.parent.properties.some((q) => q.name?.getText() === other)) return key;
    }
    if (ts.isConditionalExpression(p) && p.condition !== n) {
      const m = /^lang\s*===\s*'(vi|en)'$/.exec(p.condition.getText());
      if (m) return p.whenTrue === n ? m[1] : m[1] === 'vi' ? 'en' : 'vi';
    }
    if (ts.isVariableDeclaration(p) && /^(VI|EN|JA|KO|ZH|FR)$/.test(p.name.getText())) return { VI: 'vi', EN: 'en' }[p.name.getText()] ?? 'draft';
  }
  return null;
}

for (const file of files(SRC)) {
  const name = relative(SRC, file).replaceAll('\\', '/');
  if (SKIP.has(name)) continue;
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : undefined);
  const report = (node, why) => problems.push(`src/${name}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}  ${why}: "${clean(node.getText())}"`);
  const visit = (node) => {
    const isText = ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node) || ts.isJsxText(node);
    if (isText && !ts.isImportDeclaration(node.parent)) {
      const viet = VIET.test(node.text);
      const where = VI_FILES.has(name) ? 'vi' : EN_FILES.has(name) ? 'en' : slot(node);
      const native = name === 'i18n/translations.ts' && node.parent.name?.getText() === 'native';
      if (viet && where === 'en') report(node, 'Vietnamese in the English text');
      else if (viet && where === null && !native) report(node, 'Vietnamese without English');
      else if (!viet && where === null) {
        const attr = node.parent;
        const shown = ts.isJsxText(node) || (ts.isJsxAttribute(attr) && SHOWN_ATTRS.has(attr.name.getText()));
        const inCode = ts.isJsxElement(attr) && attr.openingElement.tagName.getText() === 'code';
        if (shown && !inCode && /\p{L}{2}/u.test(node.text.replace(SAME, ''))) report(node, 'Text without a translation');
      }
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const fn = node.expression.name.text;
      let p = node.parent;
      while (p && !ts.isStatement(p) && !ts.isJsxExpression(p)) p = p.parent;
      if (file.endsWith('x') && fn === 'toFixed' && p && ts.isJsxExpression(p) && !ts.isJsxAttribute(p.parent)) report(node, 'Number not formatted with num()');
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}

// The chat: every interface text and every prepared answer exists in both languages
const { CHU, KB } = await import(pathToFileURL(join(SRC, 'chatbot/chu.js')).href);
const { classify } = await import(pathToFileURL(join(SRC, 'chatbot/mock-adapter.js')).href);
const chat = (why) => problems.push(`src/chatbot  ${why}`);
const shape = (v) =>
  typeof v === 'function' ? 'fn' : Array.isArray(v) ? v.map(shape) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, shape(v[k])])) : typeof v;
const same = (a, b, why) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) chat(why);
};
for (const key of new Set([...Object.keys(CHU.vi), ...Object.keys(CHU.en)])) same(shape(CHU.vi[key]), shape(CHU.en[key]), `chu.js: "${key}" differs between vi and en`);
for (const key of Object.keys(KB.vi.SCREENS)) same(KB.vi.SCREENS[key].questions.length, KB.en.SCREENS[key]?.questions.length, `kien-thuc: screen "${key}" has a different number of questions`);
same(KB.vi.ENTRIES.map((e) => e.id), KB.en.ENTRIES.map((e) => e.id), 'kien-thuc: the answers are not the same list in vi and en');
for (const vi of [...KB.vi.ENTRIES, KB.vi.UNSURE, KB.vi.IMAGE_MOCK]) {
  const en = [...KB.en.ENTRIES, KB.en.UNSURE, KB.en.IMAGE_MOCK].find((e) => e.id === vi.id);
  if (!en) continue;
  const facts = (e) => [e.figure, e.pin, (e.guide ?? []).map((g) => g.target)];
  same(facts(vi), facts(en), `kien-thuc: answer "${vi.id}" has a different figure or guide`);
}
// Clicking a suggestion leads to the same answer in both languages
const suggestions = (kb) => [...Object.values(kb.SCREENS).flatMap((s) => s.questions), ...[...kb.ENTRIES, kb.UNSURE, kb.IMAGE_MOCK].flatMap((e) => e.next)];
const answer = (q, lang) => classify(q, lang).entry?.id ?? classify(q, lang).status;
const [viQ, enQ] = [suggestions(KB.vi), suggestions(KB.en)];
if (viQ.length !== enQ.length) chat('kien-thuc: different number of suggested questions');
else viQ.forEach((q, i) => same(answer(q, 'vi'), answer(enQ[i], 'en'), `suggestion "${enQ[i]}" answers "${answer(enQ[i], 'en')}", but "${q}" answers "${answer(q, 'vi')}"`));
for (const code of Object.keys(CHU.vi.errors)) same(answer(CHU.vi.errors[code][1], 'vi'), answer(CHU.en.errors[code][1], 'en'), `error ${code} leads to different answers`);

if (problems.length) {
  console.error(`Translation check: ${problems.length} problem(s). See the top of scripts/check-i18n.mjs for how to write text.\n\n${[...new Set(problems)].join('\n')}`);
  process.exit(1);
}
console.log('Translation check: every text has Vietnamese and English.');
