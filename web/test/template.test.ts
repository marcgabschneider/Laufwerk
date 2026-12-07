import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

test('catalog page: reduced to text, only catalog URLs, cached per URL', async () => {
  process.env.LAUFWERK_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-'));
  const { loadTemplatePage, saveTemplate, htmlToText } = await import('../lib/template');
  const E = (await import('../lib/engine')).default;
  const page = '<html><nav>Menü</nav><div class="entry-content"><p>Voraussetzung:<br>10 km in 38:00 min</p><table><tr><td>Woche 1 und 2</td><td>Wochentag</td></tr>'
    + '<tr><td>Dienstag</td><td>18 km</td><td>4:35 min/km</td></tr></table><p>Woche 3</p><script>x()</script></div><div id="comments">Kommentar</div></html>';
  assert.equal(htmlToText(page), 'Voraussetzung:\n10 km in 38:00 min\nWoche 1 und 2 | Wochentag\nDienstag | 18 km | 4:35 min/km\nWoche 3');

  let calls = 0;
  const real = globalThis.fetch;
  globalThis.fetch = (async () => { calls++; return new Response(page); }) as any;
  try {
    const url = E.TEMPLATE_CATALOG[0].url;
    assert.match((await loadTemplatePage(url)).text!, /Voraussetzung/);
    saveTemplate(url, { title: 'x' });
    const again = await loadTemplatePage(url);
    assert.equal(calls, 1, 'second call served from the cache');
    assert.deepEqual(again.template, { title: 'x' });
    await assert.rejects(loadTemplatePage('https://example.com/plan'), /Katalog/);
  } finally { globalThis.fetch = real; }
});
