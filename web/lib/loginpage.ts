// Minimal login / invitation page (served by app/route.ts and app/einladung/route.ts)
export const loginPage = (invite = '') => `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Laufwerk</title>
<style>body{font:16px system-ui;background:#111;color:#eee;display:grid;place-items:center;min-height:100vh;margin:0}form{display:grid;gap:12px;width:min(320px,90vw)}input,button{font:inherit;padding:10px;border-radius:8px;border:1px solid #444;background:#1c1c1c;color:inherit}button{background:#e8590c;border:0;cursor:pointer}button.alt{background:none;border:1px solid #666}p{color:#f66;min-height:1.2em;margin:0}</style>
<form id="f"><h2>Laufwerk</h2>${invite ? '' : '<input name="email" type="email" placeholder="E-Mail" autocomplete="username" required>'}
<input name="password" type="password" placeholder="${invite ? 'Passwort wählen (mind. 10 Zeichen)' : 'Passwort (zum Registrieren mind. 10 Zeichen)'}" autocomplete="${invite ? 'new-password' : 'current-password'}" required>
<button value="${invite ? 'einladung' : 'login'}">${invite ? 'Konto anlegen' : 'Anmelden'}</button>${invite ? '' : '<button value="register" class="alt">Neu registrieren</button>'}<p id="e"></p></form>
<script>f.onsubmit=async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(f));${invite ? `d.token=${JSON.stringify(invite)};` : ''}
const r=await fetch('/api/auth/'+e.submitter.value,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(d)});
if(r.ok)location.href='/';else document.getElementById('e').textContent=(await r.json()).error||'Fehler'}</script></html>`;
