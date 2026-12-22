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
