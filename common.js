// Socle commun des formulaires ENSIO (processus opératoire, OTST) : utilitaires, pages PDF, aperçu,
// stockage hors ligne, envoi, formulaire. Nécessite pdf.js.
const $ = id => document.getElementById(id);
const URL_KEY = 'doe-endpoint';
const LOGO_KEY = 'ensio-logo';

function esc(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function today() { const t = new Date(); t.setMinutes(t.getMinutes() - t.getTimezoneOffset()); return t.toISOString().slice(0, 10); }
function frDate(iso) { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; }
function readJSON(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
function uid() { return Math.random().toString(36).slice(2, 9); }
function msg(id, text, err = false) { const el = $(id); if (!el) return; el.textContent = text; el.className = 'msg' + (err ? ' err' : ''); }
function wrapT(text, width, size, bold) {
  const lines = [];
  String(text ?? '').split('\n').forEach(par => {
    let cur = '';
    par.split(/\s+/).filter(Boolean).forEach(w => {
      const t = cur ? cur + ' ' + w : w;
      if (pdfTextWidth(t, size, bold) > width && cur) { lines.push(cur); cur = w; } else cur = t;
    });
    lines.push(cur);
  });
  return lines.length ? lines : [''];
}

// ---------- page PDF dans un repère « y vers le bas » ----------
function Page(w, h) {
  const pg = { size: [w, h], texts: [], rects: [], strokes: [], lines: [], imgs: [] };
  const Y = y => h - y;
  return {
    pg, w, h,
    text(x, y, size, text, o = {}) {
      let xx = x; const tw = pdfTextWidth(text, size, o.bold);
      if (o.anchor === 'middle') xx = x - tw / 2; else if (o.anchor === 'end') xx = x - tw;
      pg.texts.push({ x: xx, y: Y(y), size, bold: !!o.bold, text: String(text), color: o.color });
      if (o.underline) pg.lines.push({ x1: xx, y1: Y(y) - 2, x2: xx + tw, y2: Y(y) - 2, width: 0.7, color: o.color });
      return tw;
    },
    para(x, y, width, size, text, o = {}) {
      const ls = wrapT(text, width, size, o.bold), lh = o.lh || size + 3;
      ls.forEach((ln, i) => this.text(o.anchor === 'middle' ? x + width / 2 : x, y + i * lh, size, ln, o));
      return ls.length * lh;
    },
    box(x, y, w2, h2, o = {}) {
      if (o.fill) pg.rects.push({ x, y: Y(y + h2), w: w2, h: h2, color: o.fill });
      if (o.width !== 0) pg.strokes.push({ x, y: Y(y + h2), w: w2, h: h2, width: o.width || 0.7, color: o.color });
    },
    line(x1, y1, x2, y2, o = {}) { pg.lines.push({ x1, y1: Y(y1), x2, y2: Y(y2), width: o.width || 0.7, color: o.color }); },
    check(x, y, on, s = 8) {   // case à cocher (y = haut de la case)
      this.box(x, y, s, s, { width: 0.7 });
      if (on) { this.line(x + 1.5, y + 1.5, x + s - 1.5, y + s - 1.5, { width: 1 }); this.line(x + s - 1.5, y + 1.5, x + 1.5, y + s - 1.5, { width: 1 }); }
    },
    img(im, x, y, maxW, maxH, anchor) {
      const r = Math.min(maxW / im.w, maxH / im.h), dw = im.w * r, dh = im.h * r, xx = anchor === 'middle' ? x - dw / 2 : x;
      pg.imgs.push({ ...im, x: xx, y: Y(y + dh), dw, dh }); return [dw, dh];
    }
  };
}

// ---------- logo (réglage commun à toute l'appli) ----------
async function jpegInfo(src) {
  const bytes = new Uint8Array(await (await fetch(src)).arrayBuffer());
  const dims = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res([i.naturalWidth, i.naturalHeight]); i.onerror = rej; i.src = src; });
  return { bytes, w: dims[0], h: dims[1], src };
}
function logoSrc() { const v = localStorage.getItem(LOGO_KEY); return v === 'none' ? null : (v || 'logo-ensio.jpg'); }
async function logoInfo() { const l = logoSrc(); if (!l) return null; try { return await jpegInfo(l); } catch (e) { return null; } }

// ---------- aperçu fidèle (mêmes pages que le PDF, en SVG) ----------
function pageToSvg(pg) {
  const [w, h] = pg.size || [595, 842], c = v => v ? `rgb(${v.map(x => Math.round(x * 255)).join(',')})` : '#000';
  let o = `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" style="background:#fff" font-family="Helvetica, Arial, sans-serif">`;
  (pg.rects || []).forEach(r => { o += `<rect x="${r.x}" y="${h - r.y - r.h}" width="${r.w}" height="${r.h}" fill="${c(r.color || [0.9, 0.9, 0.9])}"/>`; });
  (pg.imgs || []).forEach(im => { if (im.src) o += `<image href="${esc(im.src)}" x="${im.x}" y="${h - im.y - im.dh}" width="${im.dw}" height="${im.dh}" preserveAspectRatio="none"/>`; });
  (pg.strokes || []).forEach(r => { o += `<rect x="${r.x}" y="${h - r.y - r.h}" width="${r.w}" height="${r.h}" fill="none" stroke="${c(r.color)}" stroke-width="${r.width || 0.8}"/>`; });
  (pg.lines || []).forEach(l => { o += `<line x1="${l.x1}" y1="${h - l.y1}" x2="${l.x2}" y2="${h - l.y2}" stroke="${c(l.color)}" stroke-width="${l.width || 0.8}"/>`; });
  pg.texts.forEach(t => { o += `<text x="${t.x}" y="${h - t.y}" font-size="${t.size}" fill="${c(t.color)}"${t.bold ? ' font-weight="bold"' : ''} xml:space="preserve">${esc(t.font === 'sym' ? String(t.text).replace(/W/g, 'Ω') : t.text)}</text>`; });
  return o + '</svg>';
}
function openPreview(title, pages) {
  let pv = $('preview');
  if (!pv) {
    document.head.insertAdjacentHTML('beforeend', `<style>
      .pv{position:fixed;inset:0;z-index:20;background:#5b6470;display:flex;flex-direction:column}
      .pv[hidden]{display:none}
      .pv-bar{display:flex;justify-content:space-between;align-items:center;gap:10px;background:#0b5cad;color:#fff;padding:10px 14px;padding-top:calc(10px + env(safe-area-inset-top))}
      .pv-bar button{background:#fff;color:#0b5cad;border:0;border-radius:8px;padding:8px 14px;font:inherit;cursor:pointer}
      .pv-pages{flex:1;overflow:auto;padding:12px 10px 30px;display:flex;flex-direction:column;align-items:center;gap:8px}
      .pv-page{width:100%;max-width:760px;box-shadow:0 2px 10px rgba(0,0,0,.35);background:#fff}
      .pv-page svg{display:block;width:100%;height:auto}
      .pv-num{color:#fff;font-size:13px}</style>`);
    document.body.insertAdjacentHTML('beforeend', `<div id="preview" class="pv" hidden role="dialog" aria-modal="true" aria-labelledby="pvTitle">
      <div class="pv-bar"><strong id="pvTitle"></strong><button type="button" id="pvClose">Fermer</button></div>
      <div class="pv-pages" id="pvPages"></div></div>`);
    pv = $('preview');
    const close = () => { pv.hidden = true; document.body.style.overflow = ''; };
    $('pvClose').onclick = close;
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !pv.hidden) close(); });
  }
  $('pvTitle').textContent = title;
  $('pvPages').innerHTML = pages.map((pg, i) => `<div class="pv-page">${pageToSvg(pg)}</div>` + (pages.length > 1 ? `<div class="pv-num">page ${i + 1} / ${pages.length}</div>` : '')).join('');
  pv.hidden = false; document.body.style.overflow = 'hidden'; $('pvClose').focus();
}

// ---------- fichiers ----------
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
function blobToDataUrl(b) { return new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); }); }
function safeName(s) { return String(s || 'document').replace(/[^a-zA-Z0-9_-]+/g, '_'); }

// ---------- stockage hors ligne ----------
function makeStore(dbName, storeName) {
  let db = null;
  const reqP = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const st = mode => db.transaction(storeName, mode).objectStore(storeName);
  return {
    open: () => new Promise((res, rej) => {
      const r = indexedDB.open(dbName, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(storeName, { keyPath: 'id' });
      r.onsuccess = () => { db = r.result; res(); }; r.onerror = () => rej(r.error);
    }),
    ready: () => !!db,
    put: rec => reqP(st('readwrite').put(rec)),
    get: id => reqP(st('readonly').get(id)),
    all: () => reqP(st('readonly').getAll()),
    del: id => reqP(st('readwrite').delete(id))
  };
}

// ---------- formulaire générique : champs data-f, cases data-chk, puces data-multi, choix data-single ----------
function bindSimple(S, onChange) {
  document.querySelectorAll('[data-f]').forEach(el => el.addEventListener('input', () => { S()[el.dataset.f] = el.value; onChange(el.dataset.f); }));
  document.querySelectorAll('[data-chk]').forEach(el => el.addEventListener('change', () => { S()[el.dataset.chk] = el.checked; onChange(el.dataset.chk); }));
  document.querySelectorAll('[data-multi]').forEach(box => box.addEventListener('click', e => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    const arr = S()[box.dataset.multi], k = arr.indexOf(b.dataset.v);
    if (k >= 0) arr.splice(k, 1); else arr.push(b.dataset.v);
    b.setAttribute('aria-pressed', k < 0); onChange(box.dataset.multi);
  }));
  document.querySelectorAll('[data-single]').forEach(box => box.addEventListener('click', e => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    const f = box.dataset.single; S()[f] = S()[f] === b.dataset.v ? '' : b.dataset.v;
    box.querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === S()[f])); onChange(f);
  }));
}
function fillSimple(s) {
  document.querySelectorAll('[data-f]').forEach(el => { el.value = s[el.dataset.f] ?? ''; });
  document.querySelectorAll('[data-chk]').forEach(el => { el.checked = !!s[el.dataset.chk]; });
  document.querySelectorAll('[data-multi]').forEach(box => box.querySelectorAll('[data-v]').forEach(b => b.setAttribute('aria-pressed', (s[box.dataset.multi] || []).includes(b.dataset.v))));
  document.querySelectorAll('[data-single]').forEach(box => box.querySelectorAll('[data-v]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === s[box.dataset.single])));
}

// ---------- module complet : brouillon, enregistrement, liste, envoi ----------
// cfg : { db, store, draftKey, blank(), validate(s) -> texte d'erreur ou '', title(s), sub(s), fileName(s),
//         pages(s) -> Promise<pages>, render(s), emailMeta(s), label }
function setupModule(cfg) {
  const store = makeStore(cfg.db, cfg.store);
  const M = { S: null, editId: null, store, syncing: false };
  const saveDraft = () => writeJSON(cfg.draftKey, { S: M.S, editId: M.editId });
  M.saveDraft = saveDraft;
  M.load = (s, id) => { M.S = s; M.editId = id || null; saveDraft(); fillSimple(M.S); cfg.render(M.S); banner(); };
  const banner = () => { const b = $('editBanner'); if (!b) return; b.hidden = !M.editId; b.textContent = M.editId ? `Tu modifies ${cfg.label.un} déjà enregistré(e). « Enregistrer » le/la mettra à jour.` : ''; };
  const pdfOf = async s => buildPdf(await cfg.pages(s));
  M.pdfOf = pdfOf;

  async function renderList() {
    if (!store.ready()) return;
    const list = $('list'); list.innerHTML = '';
    const all = (await store.all()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const pend = all.filter(r => r.status === 'pending').length;
    $('pending').textContent = pend ? `${pend} en attente d'envoi` : (all.length ? `${all.length} enregistré(s)` : 'Rien d’enregistré pour l’instant');
    const mk = (label, fn, cls = 'small') => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ' + cls; b.textContent = label; b.onclick = fn; return b; };
    all.forEach(rec => {
      const d = document.createElement('div'); d.className = 'item';
      const h = document.createElement('strong'); h.textContent = cfg.title(rec.info);
      const s = document.createElement('div'); s.className = 'small-txt';
      const st = rec.status === 'sent' ? `envoyé le ${new Date(rec.sentAt).toLocaleString('fr-FR')}` : rec.status === 'pending' ? 'en attente d’envoi' : 'non envoyé (pas de destinataire)';
      s.textContent = cfg.sub(rec.info) + ' · ' + st + (rec.error ? ' · ' + rec.error : '');
      const row = document.createElement('div');
      row.append(
        mk('Aperçu', async () => openPreview(cfg.title(rec.info), await cfg.pages(rec.info)), 'small fill'),
        mk('PDF', async () => download(await pdfOf(rec.info), cfg.fileName(rec.info) + '.pdf')),
        mk('Modifier', () => { M.load(Object.assign(cfg.blank(), JSON.parse(JSON.stringify(rec.info))), rec.id); msg('msg1', ''); window.scrollTo(0, 0); }),
        mk('Dupliquer', () => { const c = Object.assign(cfg.blank(), JSON.parse(JSON.stringify(rec.info))); if (cfg.onDuplicate) cfg.onDuplicate(c); M.load(c, null); msg('msg1', 'Copie prête : modifie ce qui change puis enregistre.'); window.scrollTo(0, 0); }));
      if (rec.status === 'pending') row.append(mk('Envoyer', syncAll));
      row.append(mk('Supprimer', async () => {
        if (!confirm('Supprimer définitivement ce document ?')) return;
        await store.del(rec.id); if (M.editId === rec.id) { M.load(cfg.blank(), null); } renderList();
      }, 'small danger'));
      d.append(h, s, row); list.appendChild(d);
    });
  }
  M.renderList = renderList;

  async function syncAll() {
    if (M.syncing || !store.ready()) return;
    const pend = (await store.all()).filter(r => r.status === 'pending');
    if (!pend.length) return renderList();
    if (!navigator.onLine) { setNet(); return renderList(); }
    const url = (localStorage.getItem(URL_KEY) || '').trim();
    if (!url) { msg('msg2', 'Adresse d’envoi non configurée : ouvre « Réglages d’envoi ».', true); return renderList(); }
    M.syncing = true; msg('msg2', 'Envoi en cours…');
    for (const rec of pend) {
      try {
        const name = cfg.fileName(rec.info) + '.pdf', b64 = (await blobToDataUrl(await pdfOf(rec.info))).split(',')[1];
        await fetch(url, { method: 'POST', mode: 'no-cors', body: JSON.stringify({ id: rec.id, fileName: name, pdfBase64: b64, meta: { ...cfg.emailMeta(rec.info), email: rec.info.email, nbPhotos: 0, createdAt: rec.createdAt } }) });
        rec.status = 'sent'; rec.sentAt = new Date().toISOString(); rec.error = '';
      } catch (e) { rec.error = 'Échec, nouvel essai automatique : ' + e.message; }
      await store.put(rec);
    }
    M.syncing = false; msg('msg2', ''); renderList();
  }
  M.syncAll = syncAll;

  function setNet() { const el = $('net'); if (!el) return; el.className = navigator.onLine ? '' : 'off'; el.textContent = navigator.onLine ? 'En ligne' : 'Hors ligne : les documents partiront au retour du réseau'; }

  $('save').addEventListener('click', async () => {
    const err = cfg.validate(M.S); if (err) return msg('msg1', err, true);
    const email = (M.S.email || '').trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return msg('msg1', 'L’adresse e-mail du destinataire n’est pas valide.', true);
    const old = M.editId ? await store.get(M.editId) : null;
    const rec = { id: M.editId || 'x' + Date.now() + uid(), info: JSON.parse(JSON.stringify(M.S)), status: email ? 'pending' : 'local',
      createdAt: old ? old.createdAt : new Date().toISOString(), sentAt: '', error: '' };
    await store.put(rec);
    if (cfg.onSaved) cfg.onSaved(M.S);
    const was = !!M.editId; M.load(cfg.blank(), null); try { localStorage.removeItem(cfg.draftKey); } catch (e) { /* rien */ }
    msg('msg1', (was ? 'Mis à jour.' : 'Enregistré.') + (email ? ' Le PDF part dès que le réseau le permet.' : ' Télécharge le PDF dans la liste ci-dessous.'));
    await renderList(); syncAll(); $('list').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('reset').addEventListener('click', () => { if (!confirm('Vider le formulaire ? Ce qui n’a pas été enregistré sera perdu.')) return; M.load(cfg.blank(), null); try { localStorage.removeItem(cfg.draftKey); } catch (e) { /* rien */ } msg('msg1', 'Formulaire vidé.'); window.scrollTo(0, 0); });
  $('btnPreview').addEventListener('click', async () => openPreview('Aperçu avant enregistrement', await cfg.pages(M.S)));
  $('syncNow').addEventListener('click', syncAll);
  $('endpoint').value = localStorage.getItem(URL_KEY) || '';
  $('saveUrl').addEventListener('click', () => { try { localStorage.setItem(URL_KEY, $('endpoint').value.trim()); msg('msg2', 'Adresse enregistrée.'); } catch (e) { msg('msg2', 'Impossible d’enregistrer l’adresse.', true); } syncAll(); });
  window.addEventListener('online', () => { setNet(); syncAll(); });
  window.addEventListener('offline', setNet);
  setInterval(() => { if (navigator.onLine) syncAll(); }, 60000);

  M.start = async () => {
    if (typeof pdfTextWidth !== 'function' || typeof buildPdf !== 'function') {
      document.querySelector('main').insertAdjacentHTML('afterbegin', '<div class="edit-banner" style="background:#fde2e1;border-color:#e08b85;color:#8a1c14">Le fichier <b>pdf.js</b> du site n’est pas à jour : l’aperçu et les PDF ne peuvent pas fonctionner. Redépose pdf.js sur GitHub.</div>');
      return;
    }
    const d = readJSON(cfg.draftKey);
    M.S = d && d.S ? Object.assign(cfg.blank(), d.S) : cfg.blank(); M.editId = d && d.editId || null;
    bindSimple(() => M.S, f => { cfg.onField && cfg.onField(M.S, f); saveDraft(); });
    fillSimple(M.S); cfg.render(M.S); banner(); setNet();
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    try {
      await store.open();
      if (M.editId && !(await store.get(M.editId))) { M.editId = null; banner(); }
      if (d && d.S) msg('msg1', 'Saisie en cours reprise là où tu l’avais laissée.');
      await renderList(); syncAll();
    } catch (e) { msg('msg1', 'Stockage indisponible : rien ne pourra être enregistré.', true); }
  };
  return M;
}
