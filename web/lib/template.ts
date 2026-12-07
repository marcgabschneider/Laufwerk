/*
 * Trainingsplan-Vorlagen: Katalogseiten laden (nur Adressen aus E.TEMPLATE_CATALOG),
 * auf Text reduzieren und pro URL für alle Nutzer zwischenspeichern (shared/vorlagen-cache/).
 * Fremde Inhalte liegen nur lokal, nie im Repo.
 */
import crypto from 'crypto';
import E from './engine';
import { readJson, writeJson, sharedPath } from './store';

const cacheFile = (url: string) => sharedPath('vorlagen-cache', crypto.createHash('sha1').update(url).digest('hex').slice(0, 16) + '.json');
type Cached = { url: string; text?: string; template?: any };

/** HTML -> plain text: table rows as "a | b | c" lines, paragraphs and headings as lines */
export function htmlToText(html: string) {
  // main content only (WordPress: entry-content up to the comments); otherwise the whole page
  const a = html.search(/class="[^"]*entry-content/), b = html.search(/id="comments"|<footer/i);
  const body = html.slice(a >= 0 ? html.lastIndexOf('<', a) : 0, b > a ? html.lastIndexOf('<', b) : undefined);
  return body
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/<\/t[dh]>/gi, ' | ')
    .replace(/<\/(tr|p|h\d|li|table)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#8211;|&ndash;/g, '–').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .split('\n').map(l => l.replace(/\s+/g, ' ').replace(/^[\s|]+|[\s|]+$/g, '')).filter(Boolean).join('\n');
}

export function isCatalogUrl(url: string) { return E.TEMPLATE_CATALOG.some((t: any) => t.url === url); }

/** Page text of a catalog plan plus a previously read template, from the cache when possible */
export async function loadTemplatePage(url: string): Promise<Cached> {
  if (!isCatalogUrl(url)) throw new Error('Keine Katalog-Vorlage');
  const hit = readJson<Cached>(cacheFile(url));
  if (hit?.text) return hit;
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (Laufwerk)' } });
  if (!r.ok) throw new Error(`Vorlage nicht erreichbar (HTTP ${r.status})`);
  const entry = { url, text: htmlToText(await r.text()).slice(0, 60000) };
  writeJson(cacheFile(url), entry);
  return entry;
}

/** Remember the AI-read template for this URL, so the next plan needs neither fetch nor reading */
export function saveTemplate(url: string, template: unknown) {
  if (!isCatalogUrl(url)) throw new Error('Keine Katalog-Vorlage');
  writeJson(cacheFile(url), { ...(readJson<Cached>(cacheFile(url)) || { url }), template });
}
