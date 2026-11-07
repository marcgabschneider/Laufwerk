// OpenAI-compatible + Claude Messages mock for local tests: node test/mock-llm.mjs <port>
import http from 'http';
const port = Number(process.argv[2] || 4020);
const log = [];
const vec = s => { const v = new Array(16).fill(0); for (const w of s.toLowerCase().split(/\W+/)) if (w) v[[...w].reduce((a, c) => a + c.charCodeAt(0), 0) % 16] += 1; return v; };
const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
http.createServer((req, res) => {
  let body = ''; req.on('data', c => body += c); req.on('end', () => {
    const j = body ? JSON.parse(body) : {};
    const send = o => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url === '/__log') return send(log);
    log.push({ url: req.url, auth: req.headers.authorization || req.headers['x-api-key'], body: j });
    if (req.url.endsWith('/embeddings')) return send({ data: (Array.isArray(j.input) ? j.input : [j.input]).map((t, i) => ({ index: i, embedding: vec(t) })) });
    if (req.url.endsWith('/chat/completions')) {
      const last = j.messages[j.messages.length - 1];
      if (j.tools && last.role === 'user' && /müde/i.test(last.content)) return send({ choices: [{ finish_reason: 'tool_calls', message: { content: 'Ich stelle heute um.', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'set_workout', arguments: JSON.stringify({ date: today, title: 'Locker (angepasst)', dsl: 'RUN 35min Z1', type: 'recovery' }) } }] } }] });
      if (/JSON/.test(j.messages[0].content) && !j.tools) return send({ choices: [{ finish_reason: 'stop', message: { content: '{"summary":"ok","weeks":[]}' } }] });
      return send({ choices: [{ finish_reason: 'stop', message: { content: 'Heute locker 35 Minuten.' } }] });
    }
    if (req.url.endsWith('/messages')) return send({ content: [{ type: 'text', text: 'Claude-Stil ok' }], stop_reason: 'end_turn' });
    res.writeHead(404); res.end('{}');
  });
}).listen(port, () => console.log('mock llm on', port));
