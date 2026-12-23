/**
 * Answer while it is being written: one JSON value per line, { d } = more text, { t } = the text starts anew,
 * at the end { res } or { error, status }. Empty lines keep a quiet connection open.
 */
export function liveAnswer(work: (onText: (soFar: string) => void) => Promise<Response>, everyMs = 20_000): Response {
  const enc = new TextEncoder();
  let beat: ReturnType<typeof setInterval>;
  return new Response(new ReadableStream({
    async start(c) {
      const send = (s: string) => { try { c.enqueue(enc.encode(s + '\n')); } catch { clearInterval(beat); } }; // the reader is gone
      beat = setInterval(() => send(''), everyMs);
      let sent = '', last: unknown;
      try {
        const r = await work(t => { send(JSON.stringify(t.startsWith(sent) ? { d: t.slice(sent.length) } : { t })); sent = t; });
        last = r.ok ? { res: await r.json() } : { ...await r.json(), status: r.status };
      } catch { last = { error: 'KI-Fehler', status: 502 }; }
      clearInterval(beat);
      send(JSON.stringify(last));
      try { c.close(); } catch { /* reader gone */ }
    },
    cancel() { clearInterval(beat); }
  }), { headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store, no-transform' } });
}

/**
 * Writing a plan takes minutes; browsers give up on a request that stays silent for about 5 minutes.
 * Quick answers pass through unchanged. A slow one becomes a stream: spaces first (allowed before JSON), then the
 * JSON. The status is 200 by then, so an error is only visible in the body as { error, status }.
 */
export async function keepAlive(work: Promise<Response>, everyMs = 20_000): Promise<Response> {
  let timer: ReturnType<typeof setTimeout>;
  const quick = await Promise.race([work, new Promise<null>(r => { timer = setTimeout(() => r(null), everyMs); })]);
  clearTimeout(timer!);
  if (quick) return quick;
  const enc = new TextEncoder();
  let beat: ReturnType<typeof setInterval>;
  return new Response(new ReadableStream({
    async start(c) {
      const send = (s: string) => { try { c.enqueue(enc.encode(s)); } catch { clearInterval(beat); } }; // the reader is gone
      send(' ');
      beat = setInterval(() => send(' '), everyMs);
      let out: string;
      try { const r = await work; out = r.ok ? await r.text() : JSON.stringify({ ...await r.json(), status: r.status }); }
      catch { out = JSON.stringify({ error: 'KI-Fehler', status: 502 }); }
      clearInterval(beat);
      send(out);
      try { c.close(); } catch { /* reader gone */ }
    },
    cancel() { clearInterval(beat); }
  }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store, no-transform' } }); // no-transform: compression would hold the spaces back
}
