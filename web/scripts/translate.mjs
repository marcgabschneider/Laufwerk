// Turns the German page into the English one while it is built. The German text between two tags is the key in frontend/en.json,
// inserted values are {0}, {1} …; null = stays German on purpose (text for the AI).
import ts from 'typescript';
// functions that only write for the AI, and the ones whose names must not change
const FOR_AI = new Set(['athleteSummary', 'planFacts', 'compactPlan', 'coachTools', 'intervalsTools', 'engineCtx']);
const TAG = /<style[\s\S]*?<\/style>|<!--[\s\S]*?-->|<\/?[a-zA-Z](?:"[^"]*"|'[^']*'|[^<>"'])*>/g, ATTR = /(\s(?:aria-label|title|placeholder|alt)=")([^"]*)(")/g;
const MARK = /\uE000(\d+)\uE001/g;
const GERMAN = /(^|[^\wäöüß-])(ab|am|an|auf|aus|bei|bis|das|der|die|ein|eine|entfernt|erstellt|für|gelaufen|gemessen|geplant|heute|im|in|ist|je|kein|keine|mit|nach|nicht|noch|oder|ohne|pro|seit|statt|über|um|und|vom|von|vor|wird|zu|zum)(?=[^\wäöüß-]|$)/;
/** does this look like something a person reads? Other single lower-case words are not reported, they may be names in the code; several lines are written for the AI */
const words = s => { if (/\n|\\n/.test(s)) return false; const t = s.replace(/\{\d+\}|&[a-z]+;/g, ' ').trim(); return /[A-Za-zÄÖÜäöüß]{2}/.test(t) && (/ /.test(s.trim()) && GERMAN.test(t) || /[ÄÖÜäöüß„“…]/.test(t) || /^[A-ZÄÖÜ][a-zäöüß]/.test(t) || /[A-Za-z]{2,} [A-Za-z]{2,}/.test(t)); };

export function translator(dict) {
  const missing = new Set(), used = new Set();
  /** one piece of text without tags; inserted values are marked with \uE000n\uE001 */
  function piece(raw) {
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(raw); if (!m[2]) return raw;
    const vals = [], key = m[2].replace(MARK, (all, n) => { vals.push(n); return `{${vals.length - 1}}`; });
    if (Object.hasOwn(dict, key)) { used.add(key); return dict[key] == null ? raw : m[1] + dict[key].replace(/\{(\d+)\}/g, (_, i) => `\uE000${vals[i]}\uE001`) + m[3]; }
    if (words(key)) missing.add(key);
    return raw;
  }
  function text(s) { // text with tags
    let out = '', at = 0;
    for (const t of s.matchAll(TAG)) { out += piece(s.slice(at, t.index)) + t[0].replace(ATTR, (_, a, v, z) => a + piece(v) + z); at = t.index + t[0].length; }
    return out + piece(s.slice(at));
  }
  function script(source) {
    const sf = ts.createSourceFile('x.js', source, ts.ScriptTarget.Latest, true);
    const print = n => {
      if (ts.isStringLiteral(n)) { const t = text(n.text); return t === n.text ? n.getText(sf) : JSON.stringify(t); }
      if (ts.isNoSubstitutionTemplateLiteral(n)) return '`' + text(n.getText(sf).slice(1, -1)) + '`';
      if (ts.isTemplateExpression(n)) {
        const cut = (x, a, b) => source.slice(x.getStart(sf) + a, x.getEnd() - b), vals = [];
        let s = cut(n.head, 1, 2); // `…${
        for (const p of n.templateSpans) { vals.push(print(p.expression)); s += `\uE000${vals.length - 1}\uE001` + cut(p.literal, 1, ts.isTemplateTail(p.literal) ? 1 : 2); }
        return '`' + text(s).replace(MARK, (_, i) => '${' + vals[i] + '}') + '`';
      }
      if (ts.isFunctionDeclaration(n) && FOR_AI.has(n.name?.text)) return n.getText(sf);
      let out = '', at = n.getStart(sf);
      ts.forEachChild(n, c => { out += source.slice(at, c.getStart(sf)) + print(c); at = c.getEnd(); });
      return out + source.slice(at, n.getEnd());
    };
    return source.slice(0, sf.getStart(sf)) + print(sf);
  }
  return { script, text, missing, used };
}
