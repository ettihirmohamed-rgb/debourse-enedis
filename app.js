const $ = id => document.getElementById(id);
const URL_KEY = 'doe-endpoint';
let draft = [];       // photos en cours : { blob, w, h, legend, thumb }
let db = null;
let syncing = false;

// ---------- utilitaires ----------
function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function frDate(iso) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
function fileName(I) {
  return `DOE_${I.ref || 'dossier'}_${I.date || ''}`.replace(/[^a-zA-Z0-9_-]+/g, '_');
}
function msg(id, text, err = false) {
  const el = $(id);
  el.textContent = text;
  el.className = 'msg' + (err ? ' err' : '');
}
function btn(label, fn, cls = 'small') {
  const b = document.createElement('button');
  b.className = 'btn ' + cls;
  b.textContent = label;
  b.onclick = fn;
  return b;
}
function wrap(text, width, size) {
  const max = Math.floor(width / (size * 0.5));
  const words = String(text).split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > max) { if (cur) lines.push(cur); cur = w; }
    else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}
function readInfo() {
  return {
    client: $('client').value,
    email: $('email').value.trim(),
    chantier: $('chantier').value.trim(),
    ref: $('ref').value.trim(),
    adresse: $('adresse').value.trim(),
    date: $('date').value,
    obs: $('obs').value.trim()
  };
}

// ---------- IndexedDB (photos stockées hors ligne) ----------
function openDb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('doe-app', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('dossiers', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
function store(mode) { return db.transaction('dossiers', mode).objectStore('dossiers'); }
function reqP(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
const dbPut = rec => reqP(store('readwrite').put(rec));
const dbAll = () => reqP(store('readonly').getAll());
const dbDel = id => reqP(store('readwrite').delete(id));

// ---------- photos ----------
function compress(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const max = 1600;
      const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      c.toBlob(b => b ? resolve({ blob: b, w, h }) : reject(new Error('compression')), 'image/jpeg', 0.82);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('illisible')); };
    img.src = url;
  });
}

$('files').addEventListener('change', async e => {
  const list = [...e.target.files];
  if (!list.length) return;
  let ok = 0;
  for (const f of list) {
    msg('msg1', `Traitement des photos… (${ok + 1}/${list.length})`);
    try {
      const p = await compress(f);
      draft.push({ ...p, legend: '', thumb: URL.createObjectURL(p.blob) });
      ok++;
    } catch (err) { /* photo ignorée */ }
  }
  e.target.value = '';
  msg('msg1', ok < list.length ? `${ok} ajoutée(s), ${list.length - ok} ignorée(s).` : `${ok} photo(s) ajoutée(s).`);
  renderDraft();
});

function renderDraft() {
  const g = $('grid');
  g.innerHTML = '';
  draft.forEach((p, i) => {
    const d = document.createElement('div');
    d.className = 'card';
    const img = document.createElement('img');
    img.src = p.thumb;
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.placeholder = 'Légende';
    inp.value = p.legend;
    inp.oninput = () => { p.legend = inp.value; };
    const row = document.createElement('div');
    row.className = 'row';
    const up = document.createElement('button'); up.textContent = '◀';
    up.onclick = () => { if (i > 0) { [draft[i - 1], draft[i]] = [draft[i], draft[i - 1]]; renderDraft(); } };
    const down = document.createElement('button'); down.textContent = '▶';
    down.onclick = () => { if (i < draft.length - 1) { [draft[i + 1], draft[i]] = [draft[i], draft[i + 1]]; renderDraft(); } };
    const del = document.createElement('button'); del.textContent = '✕'; del.className = 'del';
    del.onclick = () => { draft.splice(i, 1); renderDraft(); };
    row.append(up, down, del);
    d.append(img, inp, row);
    g.appendChild(d);
  });
  $('count').textContent = draft.length ? `${draft.length} photo(s) dans ce dossier` : 'Aucune photo';
}

// ---------- création PDF / Word à partir d'un dossier ----------
async function photoPage(p, i, n) {
  const bytes = new Uint8Array(await p.blob.arrayBuffer());
  const maxW = 510, maxH = 560;
  const r = Math.min(maxW / p.w, maxH / p.h);
  const dw = p.w * r, dh = p.h * r;
  const x = (595 - dw) / 2;
  const y = 842 - 80 - dh;
  const texts = [{ x: 42, y: 812, size: 11, bold: true, text: `Photo ${i + 1} / ${n}` }];
  if (p.legend) wrap(p.legend, 510, 11).forEach((ln, k) => texts.push({ x: 42, y: y - 18 - k * 14, size: 11, bold: false, text: ln }));
  return { texts, img: { bytes, w: p.w, h: p.h, x, y, dw, dh } };
}

function coverPage(I, n) {
  const t = [];
  let y = 790;
  t.push({ x: 42, y, size: 18, bold: true, text: 'Dossier de photos' }); y -= 26;
  t.push({ x: 42, y, size: 12, bold: false, text: I.client || '' }); y -= 30;
  const rows = [['Chantier', I.chantier], ['Référence', I.ref], ['Adresse', I.adresse],
                ['Date', frDate(I.date)], ['Nombre de photos', String(n)], ['Observations', I.obs]];
  rows.forEach(([k, v]) => {
    const lines = wrap(v || '—', 383, 11);
    t.push({ x: 42, y, size: 11, bold: true, text: k + ' :' });
    lines.forEach((ln, i) => t.push({ x: 170, y: y - i * 14, size: 11, bold: false, text: ln }));
    y -= Math.max(22, lines.length * 14 + 8);
  });
  return { texts: t, img: null };
}

async function recordToPdf(rec) {
  const pages = [coverPage(rec.info, rec.photos.length)];
  for (let i = 0; i < rec.photos.length; i++) pages.push(await photoPage(rec.photos[i], i, rec.photos.length));
  return buildPdf(pages);
}

function blobToDataUrl(b) {
  return new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); });
}

async function recordToDoc(rec) {
  const I = rec.info;
  let body = `<h1>Dossier de photos – ${esc(I.client)}</h1><table border="1" cellpadding="6" style="border-collapse:collapse;width:100%">`;
  [['Chantier', I.chantier], ['Référence', I.ref], ['Adresse', I.adresse], ['Date', frDate(I.date)],
   ['Nombre de photos', rec.photos.length], ['Observations', I.obs]]
    .forEach(([k, v]) => { body += `<tr><td style="width:30%"><b>${esc(k)}</b></td><td>${esc(v || '—')}</td></tr>`; });
  body += '</table>';
  for (let i = 0; i < rec.photos.length; i++) {
    const p = rec.photos[i];
    const src = await blobToDataUrl(p.blob);
    const w = Math.min(p.w, 600), h = Math.round(p.h * w / p.w);
    body += `<p style="page-break-before:always"><b>Photo ${i + 1} / ${rec.photos.length}</b></p>`;
    body += `<p><img src="${src}" width="${w}" height="${h}"></p>`;
    if (p.legend) body += `<p>${esc(p.legend)}</p>`;
  }
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"></head><body style="font-family:Calibri,Arial,sans-serif">${body}</body></html>`;
  return new Blob(['﻿', html], { type: 'application/msword' });
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// ---------- enregistrement et envoi ----------
function clearForm() {
  ['chantier', 'ref', 'adresse', 'obs'].forEach(id => $(id).value = '');
  draft.forEach(p => URL.revokeObjectURL(p.thumb));
  draft = [];
  $('files').value = '';
  renderDraft();
}

$('save').addEventListener('click', async () => {
  const I = readInfo();
  if (!draft.length) return msg('msg1', 'Ajoutez au moins une photo.', true);
  if (!I.chantier) return msg('msg1', 'Indiquez le nom du chantier.', true);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(I.email)) return msg('msg1', 'Indiquez une adresse e-mail valide du destinataire.', true);
  const rec = {
    id: 'd' + Date.now() + Math.random().toString(36).slice(2, 6),
    info: I,
    photos: draft.map(p => ({ blob: p.blob, w: p.w, h: p.h, legend: p.legend })),
    status: 'pending',
    createdAt: new Date().toISOString(),
    sentAt: '',
    error: ''
  };
  await dbPut(rec);
  clearForm();
  msg('msg1', 'Dossier enregistré sur le téléphone.');
  await renderList();
  syncAll();
});

async function syncAll() {
  if (syncing) return;
  const pend = (await dbAll()).filter(r => r.status !== 'sent');
  if (!pend.length) { msg('msg2', 'Aucun dossier en attente d’envoi. Créez un nouveau dossier pour tester.'); return renderList(); }
  if (!navigator.onLine) { setNet(); return; }
  const url = localStorage.getItem(URL_KEY) || '';
  if (!url) { msg('msg2', 'Adresse d’envoi non configurée : ouvrez « Réglages d’envoi ».', true); return; }
  syncing = true;
  msg('msg2', 'Envoi en cours…');
  for (const rec of pend) {
    try {
      const pdf = await recordToPdf(rec);
      const pdfBase64 = (await blobToDataUrl(pdf)).split(',')[1];
      // Requête « text/plain » sans lecture de la réponse : pas de blocage CORS avec Apps Script.
      // Seule une erreur réseau est détectée ici.
      await fetch(url, {
        method: 'POST',
        mode: 'no-cors',
        body: JSON.stringify({
          id: rec.id,
          fileName: fileName(rec.info) + '.pdf',
          pdfBase64,
          meta: { ...rec.info, nbPhotos: rec.photos.length, createdAt: rec.createdAt }
        })
      });
      rec.status = 'sent';
      rec.sentAt = new Date().toISOString();
      rec.error = '';
    } catch (e) {
      rec.error = 'Échec, nouvel essai automatique : ' + e.message;
    }
    await dbPut(rec);
  }
  syncing = false;
  msg('msg2', '');
  renderList();
}

async function renderList() {
  const list = $('list');
  list.innerHTML = '';
  const all = (await dbAll()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const pend = all.filter(r => r.status !== 'sent').length;
  $('pending').textContent = pend ? `${pend} dossier(s) en attente d'envoi` : (all.length ? 'Tous les dossiers sont envoyés' : 'Aucun dossier');
  all.forEach(rec => {
    const d = document.createElement('div');
    d.className = 'item';
    const h = document.createElement('strong');
    h.textContent = `${rec.info.chantier} — ${rec.info.ref || 'sans référence'}`;
    const s = document.createElement('div');
    s.className = 'small-txt';
    s.textContent = `${frDate(rec.info.date)} · ${rec.photos.length} photo(s) · ` +
      (rec.status === 'sent' ? `envoyé le ${new Date(rec.sentAt).toLocaleString('fr-FR')}` : 'en attente') +
      (rec.error ? ` · ${rec.error}` : '');
    const row = document.createElement('div');
    row.append(
      btn('PDF', async () => download(await recordToPdf(rec), fileName(rec.info) + '.pdf')),
      btn('Word', async () => download(await recordToDoc(rec), fileName(rec.info) + '.doc'))
    );
    if (rec.status !== 'sent') row.append(btn('Envoyer', syncAll));
    row.append(btn('Supprimer', async () => {
      if (rec.status !== 'sent' && !confirm('Ce dossier n’est pas encore envoyé. Le supprimer définitivement ?')) return;
      await dbDel(rec.id);
      renderList();
    }, 'small danger'));
    d.append(h, s, row);
    list.appendChild(d);
  });
}

$('syncNow').addEventListener('click', syncAll);

// ---------- réglages ----------
$('endpoint').value = localStorage.getItem(URL_KEY) || '';
$('saveUrl').addEventListener('click', () => {
  try { localStorage.setItem(URL_KEY, $('endpoint').value.trim()); msg('msg2', 'Adresse enregistrée.'); }
  catch (e) { msg('msg2', 'Impossible d’enregistrer l’adresse.', true); }
  syncAll();
});

// ---------- réseau ----------
function setNet() {
  const el = $('net');
  el.className = navigator.onLine ? '' : 'off';
  el.textContent = navigator.onLine ? 'En ligne' : 'Hors ligne : les dossiers partiront au retour du réseau';
}
window.addEventListener('online', () => { setNet(); syncAll(); });
window.addEventListener('offline', setNet);
setInterval(() => { if (navigator.onLine) syncAll(); }, 60000);

// ---------- démarrage ----------
(function () {
  const t = new Date();
  t.setMinutes(t.getMinutes() - t.getTimezoneOffset());
  $('date').value = t.toISOString().slice(0, 10);
})();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

openDb().then(d => {
  db = d;
  setNet();
  renderDraft();
  renderList();
  syncAll();
}).catch(() => msg('msg1', 'Stockage du téléphone indisponible.', true));
