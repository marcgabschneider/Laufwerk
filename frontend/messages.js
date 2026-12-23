// Only in the English page: messages that arrive in German, by the patterns of en-messages.json ({0} = any text)
(function () {
  var T = /*MESSAGES*/, P = Object.keys(T).map(function (k) { return [new RegExp('^' + k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\d\}/g, '([\\s\\S]*)') + '$'), T[k]]; });
  function say(s) {
    for (var i = 0; i < P.length; i++) { var m = P[i][0].exec(s); if (m) return P[i][1].replace(/\{(\d)\}/g, function (_, n) { return say(m[+n + 1]); }); }
    return s;
  }
  function walk(o) { for (var k in o) if (typeof o[k] === 'string') { if (/^(error|syncError|metricsError|lapsLabel)$/.test(k)) o[k] = say(o[k]); } else if (o[k] && typeof o[k] === 'object') walk(o[k]); return o; }
  var real = window.fetch;
  window.fetch = function (url) {
    return real.apply(this, arguments).then(function (r) {
      if (!/^\/api\/(?!doc)/.test(url)) return r; // documents hold the athlete's own texts
      var json = r.json.bind(r); r.json = function () { return json().then(walk); }; return r;
    });
  };
  window.LW_SAY = say;
})();
