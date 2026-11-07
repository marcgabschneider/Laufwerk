/*
 * Connects the UI to the local server: storage, AI calls and downloads
 * are provided through window.claude.use(...) and mapped to /api routes.
 */
(function () {
  'use strict';
  var mePromise = fetch('/api/me', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (me) {
    window.LAUFWERK_SERVER = { connections: me.connections || {}, available: me.available || {}, ai: me.ai || {}, dataDir: me.dataDir || '' };
    return me;
  });

  function docRef(path) {
    var url = '/api/doc?path=' + encodeURIComponent(path);
    return {
      path: path,
      get: function () {
        return fetch(url).then(function (r) { if (!r.ok) throw { code: 'unavailable', message: 'HTTP ' + r.status }; return r.json(); })
          .then(function (j) { return { id: path.split('/').pop(), exists: !!j.exists, data: function () { return j.data; }, metadata: { fromCache: false, hasPendingWrites: false } }; });
      },
      set: function (data) { return send('PUT', url, data); },
      update: function (data) { return send('PATCH', url, data); },
      delete: function () { return send('DELETE', url); }
    };
  }
  function send(method, url, body) {
    return fetch(url, { method: method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { if (!r.ok) throw { code: r.status === 400 ? 'invalid_argument' : 'unavailable', message: 'HTTP ' + r.status }; });
  }

  function mergeTurns(msgs) {
    var out = [];
    msgs.forEach(function (m) {
      var last = out[out.length - 1];
      if (last && last.role === m.role && typeof last.content === 'string' && typeof m.content === 'string') last.content += '\n\n' + m.content;
      else out.push({ role: m.role, content: m.content });
    });
    return out;
  }

  function parseJsonTolerant(text) {
    try { return JSON.parse(text); } catch (e) { /* continue */ }
    var fence = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
    if (fence) { try { return JSON.parse(fence[1]); } catch (e) { /* continue */ } }
    var a = text.search(/[\[{]/), b = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
    if (a >= 0 && b > a) { try { return JSON.parse(text.slice(a, b + 1)); } catch (e) { /* continue */ } }
    throw { code: 'invalid_json', message: 'no JSON in reply', text: text };
  }

  /** sample(): tool loop runs in the page, each round is one /api/ai call */
  function sample(input, opts) {
    opts = opts || {};
    var messages = typeof input === 'string' ? [{ role: 'user', content: input }] : input.map(function (m) { return { role: m.role, content: m.content }; });
    messages = mergeTurns(messages);
    var tools = (opts.tools || []).map(function (t) { return { name: t.name, description: t.description, input_schema: t.inputSchema || { type: 'object', properties: {} } }; });
    var byName = {}; (opts.tools || []).forEach(function (t) { byName[t.name] = t; });
    var all = '', sources = [];
    function round(n) {
      if (opts.signal && opts.signal.aborted) return Promise.reject({ code: 'cancelled', message: 'aborted', text: all || undefined });
      return fetch('/api/ai', {
        method: 'POST', signal: opts.signal, headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: opts.mode || 'general', messages: messages, tools: tools, tier: opts.modelTier || 'default', json: !!opts._json, lastRound: n >= 5 })
      }).then(function (r) {
        return r.json().then(function (j) {
          if (!r.ok) throw { code: r.status === 429 ? 'rate_limited' : 'upstream_error', message: j.error || ('HTTP ' + r.status), text: all || undefined };
          return j;
        });
      }).then(function (j) {
        (j.sources || []).forEach(function (x) { if (sources.indexOf(x) < 0) sources.push(x); });
        var text = j.content.filter(function (c) { return c.type === 'text'; }).map(function (c) { return c.text; }).join('');
        if (text) { var delta = (all ? '\n\n' : '') + text; all += delta; if (opts.onText) opts.onText({ text: all, delta: delta }); }
        if (j.stop_reason !== 'tool_use') return { text: all, truncated: j.stop_reason === 'max_tokens', modelTierApplied: opts.modelTier || 'default', sources: sources };
        messages.push({ role: 'assistant', content: j.content });
        var uses = j.content.filter(function (c) { return c.type === 'tool_use'; });
        return Promise.all(uses.map(function (u) {
          var t = byName[u.name];
          return Promise.resolve().then(function () { if (!t) throw new Error('unknown tool'); return t.execute(u.input || {}, { signal: opts.signal }); })
            .then(function (res) { return { type: 'tool_result', tool_use_id: u.id, content: typeof res === 'string' ? res : JSON.stringify(res == null ? null : res) }; })
            .catch(function (e) { return { type: 'tool_result', tool_use_id: u.id, is_error: true, content: 'Error: ' + (e && e.message || e) }; });
        })).then(function (results) { messages.push({ role: 'user', content: results }); return round(n + 1); });
      }).catch(function (e) {
        if (e && e.name === 'AbortError') throw { code: 'cancelled', message: 'aborted', text: all || undefined };
        if (e && e.code) throw e;
        throw { code: 'upstream_error', message: String(e && e.message || e), text: all || undefined };
      });
    }
    return round(0).then(function (res) { if (!res.text.trim()) throw { code: 'empty_completion', message: 'empty' }; return res; });
  }
  sample.json = function (input, opts) {
    return sample(input, Object.assign({}, opts || {}, { _json: true })).then(function (r) {
      if (r.truncated) throw { code: 'invalid_json', message: 'truncated', text: r.text };
      return parseJsonTolerant(r.text);
    });
  };
  sample.limits = function () { return Promise.resolve({ maxPromptBytes: 65536, tools: { maxCount: 16 } }); };

  var downloads = {
    save: function (req) {
      var blob = req.data instanceof Blob ? req.data : new Blob([req.data]);
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = req.filename;
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      return Promise.resolve({ status: 'saved' });
    }
  };

  var user = {
    id: function () { return mePromise.then(function (m) { return m.uid; }); },
    isOwner: function () { return Promise.resolve(true); },
    canEdit: function () { return Promise.resolve(true); },
    can: function () { return Promise.resolve(true); },
    me: function () { return mePromise.then(function (m) { return { id: m.uid, name: '', avatarUrl: '', color: '#2a78d6', email: null, isOwner: true, canEdit: true }; }); }
  };

  var db = { doc: docRef, collection: function () { throw new Error('collection() not supported by the Laufwerk shim'); } };
  var caps = { db: db, user: user, sample: sample, downloads: downloads };
  window.claude = {
    use: function (name) { return mePromise.then(function (me) { if (name === 'sample' && !(me.ai && me.ai.active)) return null; return caps[name] || null; }, function () { return name === 'downloads' ? downloads : null; }); }
  };
})();
