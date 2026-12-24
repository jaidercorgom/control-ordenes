/* Motor de la app: guarda todo en este equipo y lo sincroniza con el Google Drive del usuario. */
(() => {
  'use strict';
  const M = {}, subs = [], cp = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x)), ig = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  let meta = {}, bd = null, falla = '', ocupado = null, otra = false, tm = 0, instalar = null;
  const canal = 'BroadcastChannel' in window ? new BroadcastChannel('ordenes-arl') : null;

  /* ---------- guardado en el equipo ---------- */
  const abre = () => new Promise((ok, no) => {
    const r = indexedDB.open('ordenes-arl', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('docs'); r.result.createObjectStore('meta'); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  const tx = (al, modo, fn) => new Promise((ok, no) => { const t = bd.transaction(al, modo), r = fn(t.objectStore(al)); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error || Error('No se pudo guardar')); });
  const escribe = ks => tx('docs', 'readwrite', s => { for (const k of ks) s.put(M[k], k); });
  const guardaMeta = () => tx('meta', 'readwrite', s => s.put(meta, 'meta'));
  const lee = async ks => {
    const [K, V] = await Promise.all([tx('docs', 'readonly', s => s.getAllKeys()), tx('docs', 'readonly', s => s.getAll())]);
    K.forEach((k, i) => { if (!ks || ks.includes(k)) M[k] = V[i]; });
    meta = await tx('meta', 'readonly', s => s.get('meta')) || {};
  };
  const listo = (async () => { bd = await abre(); await lee(); navigator.storage?.persist?.().catch(() => {}); return true; })().catch(e => { console.error(e); return false; });

  /* ---------- avisos a la pantalla ---------- */
  const col = k => k.slice(0, k.indexOf('/')), idDe = k => k.slice(k.indexOf('/') + 1), hay = k => M[k] && M[k].v != null;
  const foto = s => s.doc ? { exists: !!hay(s.p), data: () => cp(M[s.p].v), metadata: { fromCache: false } }
    : { docs: Object.keys(M).filter(k => col(k) === s.p && hay(k)).map(k => ({ id: idDe(k), data: () => cp(M[k].v) })), metadata: { fromCache: false } };
  const emite = ks => { for (const s of subs) if (ks.some(k => s.doc ? k === s.p : col(k) === s.p)) s.cb(foto(s)); };
  let pe = null; const emiteLuego = k => { if (!pe) { pe = new Set(); setTimeout(() => { const x = [...pe]; pe = null; emite(x); }, 30); } pe.add(k); };
  const cambio = () => window.dispatchEvent(new Event('motor'));
  if (canal) canal.onmessage = async e => { await listo; await lee(e.data); emite(e.data); cambio(); };

  function pon(k, v) {
    const x = M[k] || (M[k] = { v: null, r: 0 });
    if (ig(x.v, v)) return Promise.resolve();
    if (!x.d) { x.b = x.v; x.d = 1; }
    x.v = v; emiteLuego(k); cambio(); clearTimeout(tm); tm = setTimeout(sinc, 1500);
    return escribe([k]).then(() => canal?.postMessage([k]));
  }
  const db = {
    collection: p => ({ onSnapshot: cb => { const s = { p, cb }; subs.push(s); setTimeout(() => cb(foto(s))); } }),
    doc: p => ({ onSnapshot: cb => { const s = { p, cb, doc: 1 }; subs.push(s); setTimeout(() => cb(foto(s))); }, set: v => pon(p, cp(v)), delete: () => pon(p, null) })
  };

  /* ---------- unir cambios hechos en dos equipos ---------- */
  const plano = x => x && typeof x === 'object' && !Array.isArray(x);
  function une(b, m, t, mio, k) {
    if (ig(m, t) || ig(m, b)) return t;
    if (ig(t, b)) return m;
    if (plano(m) && plano(t)) { const o = {}; for (const c of new Set([...Object.keys(t), ...Object.keys(m)])) { const v = une(plano(b) ? b[c] : undefined, m[c], t[c], mio, c); if (v !== undefined) o[c] = v; } return o; }
    if (Array.isArray(m) && Array.isArray(t)) {
      const id = k === 'hist' ? x => x.t + '|' + x.txt : k === 'sedes' ? x => x.n : [...m, ...t].every(x => x && x.id) ? x => x.id : null;
      if (id) {
        const mp = L => new Map((Array.isArray(L) ? L : []).map(x => [id(x), x])), B = mp(b), A = mp(m), T = mp(t), R = [];
        for (const i of new Set([...T.keys(), ...A.keys()])) {
          if (A.has(i) && T.has(i)) R.push(une(B.get(i), A.get(i), T.get(i), mio));
          else { const x = A.has(i) ? A.get(i) : T.get(i); if (!B.has(i) || !ig(B.get(i), x)) R.push(x); }
        }
        return k === 'hist' ? R.sort((x, y) => x.t - y.t) : R;
      }
    }
    return mio ? m : t;
  }
  const uneDoc = (k, b, m, t) => {
    if (m == null || t == null) return m ?? t;
    const mio = (m.mod || m.creado || 0) >= (t.mod || t.creado || 0);
    return col(k) === 'cuentas' && b == null ? (mio ? m : t) : une(b, m, t, mio);
  };

  /* ---------- conversación con Google ---------- */
  const error = (code, message) => Object.assign(Error(message || code), { code });
  async function llama(p, c = meta) {
    if (!c.url) throw error('server_not_connected');
    const a = new AbortController(), t = setTimeout(() => a.abort(), 60000); let r;
    try { r = await (await fetch(c.url, { method: 'POST', body: JSON.stringify({ ...p, clave: c.clave }), signal: a.signal })).json(); }
    catch { throw error('server_unavailable'); } finally { clearTimeout(t); }
    if (r.error) throw error({ clave: 'needs_reauth', servicio: 'sin_servicio' }[r.error] || r.error, r.detalle);
    return r;
  }
  const porSubir = () => Object.keys(M).filter(k => M[k].d);
  async function ronda() {
    await lee();
    for (let i = 0; i < 12; i++) {
      const L = porSubir().slice(0, 300), env = {}, cambios = L.map(k => { env[k] = JSON.stringify(M[k].v ?? null); return { k, v: M[k].v ?? null, b: M[k].r || 0 }; });
      const r = await llama({ op: 'sinc', id: meta.id || '', desde: meta.rev || 0, cambios }), toc = new Set(), ver = new Set();
      if (r.otra) { for (const k in M) { M[k] = { v: M[k].v, r: 0, d: 1 }; toc.add(k); } meta = { ...meta, id: r.id, rev: 0 }; await escribe([...toc]); await guardaMeta(); continue; }
      for (const k in r.ok) { const x = M[k]; x.r = r.ok[k]; if (JSON.stringify(x.v ?? null) === env[k]) { delete x.d; delete x.b; } else x.b = JSON.parse(env[k]); toc.add(k); }
      for (const k in r.d) {
        const { v, r: n } = r.d[k], x = M[k]; toc.add(k);
        if (!x || !x.d) { if (!x || !ig(x.v, v)) ver.add(k); M[k] = { v, r: n }; continue; }
        const u = uneDoc(k, x.b, x.v, v); if (!ig(u, x.v)) ver.add(k);
        M[k] = ig(u, v) ? { v, r: n } : { v: u, r: n, d: 1, b: v };
      }
      meta = { ...meta, id: r.id, rev: r.rev, ok: Date.now() };
      if (toc.size) await escribe([...toc]); await guardaMeta();
      if (ver.size) emite([...ver]); if (toc.size) canal?.postMessage([...toc]);
      if (!porSubir().length) return;
    }
  }
  function sinc() {
    if (!meta.url || !bd) return Promise.resolve(false);
    if (ocupado) { otra = true; return ocupado; }
    ocupado = (async () => {
      let bien = false;
      try { do { otra = false; await (navigator.locks ? navigator.locks.request('ordenes-sinc', ronda) : ronda()); } while (otra); falla = ''; bien = true; }
      catch (e) { console.warn(e); falla = e.code || 'google'; meta.det = e.message; }
      ocupado = null; cambio(); if (bien) window.dispatchEvent(new Event('motor-ok')); return bien;
    })();
    cambio(); return ocupado;
  }
  setInterval(() => { if (!document.hidden) sinc(); }, 60000);
  document.addEventListener('visibilitychange', () => { sinc(); });
  window.addEventListener('online', () => sinc());

  /* ---------- calendario ---------- */
  const T = { type: 'string' }, F = { type: 'array', items: T }, B = { type: 'boolean' }, ev = { summary: T, startTime: T, endTime: T, timeZone: T, description: T, location: T, addGoogleMeetUrl: B };
  const ESQ = {
    list_events: { properties: { startTime: T, endTime: T, timeZone: T, pageSize: { type: 'number', maximum: 250 }, pageToken: T } },
    create_event: { properties: { ...ev, attendees: F } },
    update_event: { properties: { eventId: T, ...ev, addedAttendees: F, removedAttendeeEmails: F } },
    delete_event: { properties: { eventId: T } }, respond_to_event: { properties: { eventId: T, responseStatus: T } }
  };
  const mcp = {
    describeTool: async (_, t) => ({ inputSchema: ESQ[t] }),
    callTool: async (_, que, v) => {
      if (que === 'list_events') v = { ...v, startTime: new Date(v.startTime).toISOString(), endTime: new Date(v.endTime).toISOString() };
      return { structuredContent: await llama({ op: 'cal', que, v }) };
    }
  };

  /* ---------- descargas, instalación y notificaciones ---------- */
  const downloads = { save: async ({ filename, data }) => { const a = document.createElement('a'), u = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])); a.href = u; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); return { status: 'saved' }; } };
  const N = window.Notification, desktop = {
    install: { state: async () => null, request: async () => { if (!instalar) return ''; const e = instalar; instalar = null; $('bIns').hidden = true; e.prompt(); return (await e.userChoice).outcome === 'accepted' ? 'installed' : ''; } },
    permissions: { state: async () => N?.permission || 'unavailable', request: async () => ({ notifications: N ? await N.requestPermission() : 'unavailable' }) },
    notification: { show: async ({ body }) => (await navigator.serviceWorker.ready).showNotification('Control de órdenes de servicio', { body, icon: 'icono-192.png' }) }
  };
  const $ = i => document.getElementById(i);
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); instalar = e; $('bIns').hidden = false; });
  window.addEventListener('appinstalled', () => { instalar = null; $('bIns').hidden = true; });
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(console.error);

  /* ---------- pantalla para conectar ---------- */
  const MSG = { needs_reauth: 'La clave no coincide con la de tu puente de Google. Vuelve a copiar el código completo.', server_unavailable: 'No hubo respuesta. Revisa el internet, que la dirección termine en /exec y que en "Quién tiene acceso" diga "Cualquier usuario".', sin_servicio: 'Falta agregar el servicio de Google Calendar en el puente (paso 3).' };
  const hora = t => new Date(t).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });
  const texto = () => {
    const n = porSubir().length, c = n === 1 ? '1 cambio por subir' : n + ' cambios por subir';
    if (!meta.url) return 'Guardado en este equipo. Falta conectar Google Drive';
    if (falla === 'server_unavailable') return n ? `Sin conexión. ${c}` : 'Sin conexión. Todo está guardado en este equipo';
    if (falla) return 'No se pudo sincronizar. Toca aquí';
    if (n) return ocupado ? 'Sincronizando…' : c;
    return meta.ok ? `Sincronizado con Google Drive, ${hora(meta.ok)}` : 'Sincronizando…';
  };
  const azar = () => [...crypto.getRandomValues(new Uint8Array(24))].map(x => x.toString(16).padStart(2, '0')).join('');
  const enlace = () => location.origin + location.pathname + '#unir=' + btoa(JSON.stringify([meta.url, meta.clave])).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const abreEnlace = s => { const m = String(s).match(/#unir=([\w-]+)/); if (!m) return null; try { const [url, clave] = JSON.parse(atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))); return { url, clave }; } catch { return null; } };
  const buena = u => /^https:\/\/script\.google\.com\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec$/.test(u) || /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && u.startsWith(location.origin + '/');
  async function une1({ url, clave }) {
    if (!buena(url)) throw Error('Esa dirección no es la del puente. Debe empezar por https://script.google.com y terminar en /exec.');
    const r = await llama({ op: 'hola' }, { url, clave }); if (!r.calendario) throw error('sin_servicio');
    meta = { ...meta, url, clave, id: '', rev: 0 }; await guardaMeta();
    if (!await sinc()) throw error(falla, meta.det);
    if (!hay('config/google') || !M['config/google'].v.on) await pon('config/google', { on: true });
  }
  async function conecta(ver) {
    await listo; if (!meta.clave) { meta.clave = azar(); await guardaMeta(); }
    let d = $('con'); if (!d) { d = document.createElement('dialog'); d.id = 'con'; d.setAttribute('aria-labelledby', 'cT'); document.body.append(d); }
    const u = !!meta.url;
    d.innerHTML = `<div class="dh"><h2 id="cT">Google Drive y otros equipos</h2><button type="button" data-x>Cerrar</button></div><div class="db">` + (u ? `
      <div class="lock" id="cE"></div>
      <section><h3>Unir otro equipo</h3><p>En la tablet o el celular, abre la cámara y apunta a este cuadro.</p><div id="cQ" style="background:#fff;padding:14px;width:max-content;margin:12px 0"></div><p class="sm mut">Este cuadro y el enlace dan acceso a tus datos y a tu calendario. No los compartas con nadie.</p><button type="button" id="cL" style="margin-top:8px">Copiar enlace</button></section>
      <section class="acts"><button type="button" class="pri" id="cS">Sincronizar ahora</button><button type="button" id="cD">Desconectar este equipo</button></section>` : `
      <section><h3>Ya la uso en otro equipo</h3><p class="sm">En ese equipo entra a <b>Más > Google Drive y otros equipos</b> y pulsa <b>Copiar enlace</b>. Pégalo aquí.</p><label style="margin-top:8px">Enlace<input id="cU" type="text" autocomplete="off"></label><button type="button" id="cB" style="margin-top:8px">Unir este equipo</button></section>
      <section><h3>Es la primera vez</h3><p class="sm">Se hace una sola vez y mejor desde el PC. La guía detallada está en el Manual.</p><ol style="padding-left:22px;margin:10px 0;display:grid;gap:10px">
      <li>Copia el código de tu puente.<br><button type="button" class="pri" id="cC" style="margin-top:6px">Copiar código</button></li>
      <li>Abre <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener" style="color:inherit;font-weight:600">un proyecto nuevo de Google Apps Script</a> con tu correo. Borra lo que aparece, pega el código y guarda.</li>
      <li>En <b>Servicios</b>, pulsa <b>+</b>, elige <b>Google Calendar API</b> y pulsa <b>Agregar</b>.</li>
      <li>Pulsa <b>Implementar > Nueva implementación</b>. En el engranaje elige <b>Aplicación web</b>. En <b>Ejecutar como</b> deja <b>Yo</b> y en <b>Quién tiene acceso</b> elige <b>Cualquier usuario</b>.</li>
      <li>Pulsa <b>Implementar</b>, autoriza con tu correo y copia la <b>URL de la aplicación web</b>.</li></ol>
      <label>Pega aquí esa dirección<input id="cW" type="url" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec"></label><button type="button" class="pri" id="cK" style="margin-top:8px">Conectar</button></section>`) + `<div class="warn" id="cM" role="alert" hidden></div></div>`;
    const dice = t => { $('cM').hidden = !t; $('cM').textContent = t || ''; };
    const copia = async (b, t) => { const n = b.textContent; try { await navigator.clipboard.writeText(t); b.textContent = 'Copiado'; setTimeout(() => b.textContent = n, 2500); } catch { dice('No se pudo copiar. Inténtalo otra vez.'); } };
    const intenta = async (b, c) => { dice(''); const n = b.textContent; b.disabled = true; b.textContent = 'Conectando…'; try { await une1(c); d.close(); conecta(); } catch (e) { b.disabled = false; b.textContent = n; dice(MSG[e.code] || e.message); } };
    if (u) {
      const pinta = () => { const e = $('cE'); if (!e) return; e.textContent = texto() + (falla && falla !== 'server_unavailable' ? '. ' + (MSG[falla] || meta.det || '') : ''); e.className = falla ? 'warn' : 'lock'; }; pinta();
      if (!d.oye) { d.oye = 1; window.addEventListener('motor', () => { if (d.open && $('cE')) pinta(); }); }
      d.pinta = pinta;
      $('cL').onclick = e => copia(e.target, enlace()); $('cS').onclick = () => sinc();
      $('cD').onclick = async e => { if (!e.target.dataset.ok) { e.target.dataset.ok = 1; e.target.textContent = porSubir().length ? 'Hay cambios sin subir. ¿Desconectar igual?' : '¿Seguro? Pulsa otra vez'; return; } meta = { ...meta, url: '', id: '', rev: 0 }; falla = ''; await guardaMeta(); d.close(); cambio(); };
      const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js'; s.onload = () => { const q = $('cQ'); if (q) { q.textContent = ''; new window.QRCode(q, { text: enlace(), width: 240, height: 240, correctLevel: window.QRCode.CorrectLevel.L }); } }; s.onerror = () => { const q = $('cQ'); if (q) q.textContent = 'Sin internet no se puede mostrar el cuadro. Usa el enlace.'; }; document.head.append(s);
    } else {
      $('cC').onclick = async e => { try { copia(e.target, (await (await fetch('google-codigo.txt')).text()).replace('__CLAVE__', meta.clave)); } catch { dice('No se pudo leer el código. Revisa el internet.'); } };
      $('cK').onclick = e => intenta(e.target, { url: $('cW').value.trim(), clave: meta.clave });
      $('cB').onclick = e => { const c = abreEnlace($('cU').value); c ? intenta(e.target, c) : dice('Ese enlace no está completo. Cópialo otra vez.'); };
    }
    if (ver) { $('cU').value = ver; dice('Pulsa "Unir este equipo" para traer tus datos.'); }
    if (!d.open) d.showModal();
  }
  addEventListener('DOMContentLoaded', () => {
    if (location.hash.startsWith('#unir=')) { const h = location.href; history.replaceState(null, '', location.pathname); listo.then(() => meta.url ? conecta() : conecta(h)); }
    $('sync').style.cursor = 'pointer'; $('sync').onclick = () => conecta();
    if (N?.permission === 'default') $('bNot').hidden = false;
    listo.then(() => sinc());
  });

  window.MOTOR = {
    use: async n => n === 'db' ? (await listo ? db : null) : { mcp, downloads, desktop }[n] || null,
    texto, conecta: () => conecta(), unido: () => !!meta.url, alDia: async () => !meta.url || (await sinc() && !porSubir().length), sinc, _une: uneDoc
  };
})();
