// Attestation de marquage-piquetage : formulaire simplifié, stockage hors ligne, PDF / Word, envoi.
const $ = id => document.getElementById(id);
const URL_KEY = 'doe-endpoint';            // adresse d'envoi partagée avec le rapport photo
const DRAFT_KEY = 'ensio-mp-brouillon';
const PREF_KEY = 'ensio-mp-prefs';

const ELEMENTS = ['Zone multi-réseaux', 'Récépissé DICT', 'Plan de travaux', 'Instruction Enedis', 'DCE', "Marquage par l'exploitant"];
const TRAVAUX = ['Forage horizontal ou oblique', 'Forage vertical / Carottage', 'Pose ou réparation de réseaux souterrains', 'Remblaiement', 'Terrassement', 'Autres'];
const RESEAUX = [
  { t: 'Électricité', c: '#d62828' }, { t: 'Télécom', c: '#2a9d3f' }, { t: 'Gaz', c: '#e9b500' },
  { t: 'Éclairage public', c: '#d62828' }, { t: 'Eau potable', c: '#1f6fd1' }, { t: 'Autre réseau', c: '#7a7a7a' }
];
const NATURES = ['Flexible', 'Rigide', 'Souterrain de génie civil construit avant le 1er janvier 2011'];
const MARQUES = ["Axe théorique / présumé de l'ouvrage", 'Zone de précaution'];
const MATERIAUX = ['Peinture', 'Piquets', 'Jalons', 'Rubalise'];

let S = null;          // attestation en cours de saisie
let draft = [];        // photos en cours : { blob, w, h, legend, thumb }
let editId = null;     // attestation en cours de modification
let cache = {};        // fiches réseau retirées puis remises
let db = null;
let syncing = false;

// ---------- utilitaires ----------
function esc(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function today() { const t = new Date(); t.setMinutes(t.getMinutes() - t.getTimezoneOffset()); return t.toISOString().slice(0, 10); }
function frDate(iso) { if (!iso) return '—'; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; }
function msg(id, text, err = false) { const el = $(id); el.textContent = text; el.className = 'msg' + (err ? ' err' : ''); }
function readJSON(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* stockage plein ou bloqué */ } }
function wrap(text, width, size) {
  const max = Math.floor(width / (size * 0.5));
  const lines = [];
  String(text).split('\n').forEach(par => {
    let cur = '';
    par.split(/\s+/).forEach(w => {
      if ((cur + ' ' + w).trim().length > max) { if (cur) lines.push(cur); cur = w; }
      else cur = (cur + ' ' + w).trim();
    });
    lines.push(cur);
  });
  return lines.length ? lines : [''];
}
function fileName(I) { return `MP_${I.affaire || I.gu || 'attestation'}_${I.date || ''}`.replace(/[^a-zA-Z0-9_-]+/g, '_'); }
function colorOf(type) { return (RESEAUX.find(r => r.t === type) || RESEAUX[5]).c; }
function entrepriseDebourse() { const c = readJSON('debourse-enedis:config/main'); return (c && c.ent && c.ent.nom) || ''; }

function blank() {
  const p = readJSON(PREF_KEY) || {};
  return { gu: '', date: today(), entreprise: p.entreprise || entrepriseDebourse(), valideur: p.valideur || '', affaire: '', libelle: '',
    email: p.email || '', localisation: '', regime: '', elements: [], travaux: [], travauxAutre: '', reseaux: [],
    commentaire: '', auteur: p.auteur || p.valideur || '' };
}
function blankReseau(type) {
  return { type, exploitant: '', parExp: '', realise: '', personne: '', tel: '', cr: '', nature: '', classe: '',
    marques: [], materialise: [], materialiseAutre: '', longueur: '', profEst: '', profReg: '', singuliers: '' };
}
function saveDraft() { writeJSON(DRAFT_KEY, { S, editId }); }

// ---------- formulaire ----------
function chipsHtml(list, chosen) {
  return list.map(v => `<button type="button" class="chip" data-v="${esc(v)}" aria-pressed="${chosen.includes(v)}">${esc(v)}</button>`).join('');
}
function segHtml(i, field, options, value) {
  return `<div class="seg">${options.map(o => `<button type="button" data-ri="${i}" data-rv="${field}" data-v="${esc(o)}" aria-pressed="${value === o}">${esc(o)}</button>`).join('')}</div>`;
}
function rInput(i, field, label, value, type = 'text', mode = '') {
  return `<label for="r${i}_${field}">${esc(label)}</label><input id="r${i}_${field}" type="${type}" ${mode ? `inputmode="${mode}"` : ''} data-ri="${i}" data-rf="${field}" value="${esc(value)}">`;
}
function multiHtml(i, field, list, chosen) {
  return `<div class="chips">${list.map(v => `<button type="button" class="chip" data-ri="${i}" data-rm="${field}" data-v="${esc(v)}" aria-pressed="${chosen.includes(v)}">${esc(v)}</button>`).join('')}</div>`;
}

function renderStatic() {
  document.querySelectorAll('[data-f]').forEach(el => { el.value = S[el.dataset.f] ?? ''; });
  document.querySelector('[data-multi="elements"]').innerHTML = chipsHtml(ELEMENTS, S.elements);
  document.querySelector('[data-multi="travaux"]').innerHTML = chipsHtml(TRAVAUX, S.travaux);
  document.querySelectorAll('[data-single="regime"] button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === S.regime));
  $('wAutre').hidden = !S.travaux.includes('Autres');
  $('resChips').innerHTML = RESEAUX.map(r => `<button type="button" class="chip" data-res="${esc(r.t)}" aria-pressed="${S.reseaux.some(x => x.type === r.t)}"><span class="dot" style="--c:${r.c};display:inline-block;width:10px;height:10px;margin-right:6px;vertical-align:0"></span>${esc(r.t)}</button>`).join('');
  $('editBanner').hidden = !editId;
  $('editBanner').textContent = editId ? 'Tu modifies une attestation déjà enregistrée. « Enregistrer » la mettra à jour.' : '';
  renderCards();
}

function renderCards() {
  // ordre fixe des réseaux, quel que soit l'ordre de sélection
  S.reseaux.sort((a, b) => RESEAUX.findIndex(r => r.t === a.type) - RESEAUX.findIndex(r => r.t === b.type));
  $('resCards').innerHTML = S.reseaux.map((r, i) => {
    let h = `<div class="res" style="--c:${colorOf(r.type)}"><div class="head"><span class="dot"></span><h3>${esc(r.type)}</h3></div>`;
    h += rInput(i, 'exploitant', 'Exploitant', r.exploitant);
    h += `<span class="lab">Le marquage doit-il être fait par l'exploitant ?</span>${segHtml(i, 'parExp', ['Oui', 'Non'], r.parExp)}`;
    if (r.parExp === 'Oui') {
      h += `<div class="sub"><span class="lab">Le marquage a-t-il été réalisé ?</span>${segHtml(i, 'realise', ['Oui', 'Non'], r.realise)}`;
      if (r.realise === 'Oui') {
        h += `<div class="two"><div>${rInput(i, 'personne', 'Nom et prénom de la personne présente', r.personne)}</div><div>${rInput(i, 'tel', 'Téléphone', r.tel, 'tel')}</div></div>`;
        h += `<span class="lab">Un compte rendu a-t-il été remis ?</span>${segHtml(i, 'cr', ['Oui', 'Non'], r.cr)}`;
      } else if (r.realise === 'Non') {
        h += `<div class="hint">Marquage attendu de l'exploitant mais non réalisé : précise-le dans les commentaires.</div>`;
      }
      h += `</div>`;
    } else if (r.parExp === 'Non') {
      h += `<div class="sub"><span class="lab">Nature de l'ouvrage</span>${segHtml(i, 'nature', NATURES, r.nature)}`;
      h += `<span class="lab">Classe de précision</span>${segHtml(i, 'classe', ['A', 'B', 'C'], r.classe)}`;
      h += `<span class="lab">Éléments marqués</span>${multiHtml(i, 'marques', MARQUES, r.marques)}`;
      h += `<span class="lab">Matérialisé avec</span>${multiHtml(i, 'materialise', MATERIAUX, r.materialise)}`;
      h += rInput(i, 'materialiseAutre', 'Autre matériel (facultatif)', r.materialiseAutre);
      h += `<div class="two"><div>${rInput(i, 'longueur', 'Longueur marquée (m)', r.longueur, 'text', 'decimal')}</div><div>${rInput(i, 'profEst', "Profondeur estimée de l'ouvrage (cm)", r.profEst, 'text', 'decimal')}</div>`;
      h += `<div>${rInput(i, 'profReg', "Profondeur réglementaire de l'ouvrage (cm)", r.profReg, 'text', 'decimal')}</div><div>${rInput(i, 'singuliers', 'Points singuliers éventuels', r.singuliers)}</div></div></div>`;
    }
    return h + '</div>';
  }).join('');
}

function bindForm() {
  document.querySelectorAll('[data-f]').forEach(el => el.addEventListener('input', () => { S[el.dataset.f] = el.value; saveDraft(); }));
  document.querySelectorAll('[data-multi]').forEach(box => box.addEventListener('click', e => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    const arr = S[box.dataset.multi], v = b.dataset.v, k = arr.indexOf(v);
    if (k >= 0) arr.splice(k, 1); else arr.push(v);
    b.setAttribute('aria-pressed', k < 0);
    if (box.dataset.multi === 'travaux') $('wAutre').hidden = !S.travaux.includes('Autres');
    saveDraft();
  }));
  document.querySelector('[data-single="regime"]').addEventListener('click', e => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    S.regime = S.regime === b.dataset.v ? '' : b.dataset.v; renderStatic(); saveDraft();
  });
  $('resChips').addEventListener('click', e => {
    const b = e.target.closest('[data-res]'); if (!b) return;
    const t = b.dataset.res, k = S.reseaux.findIndex(r => r.type === t);
    if (k >= 0) { cache[t] = S.reseaux[k]; S.reseaux.splice(k, 1); }
    else S.reseaux.push(cache[t] || blankReseau(t));
    renderStatic(); saveDraft();
  });
  $('resCards').addEventListener('input', e => {
    const el = e.target; if (el.dataset.rf == null) return;
    S.reseaux[Number(el.dataset.ri)][el.dataset.rf] = el.value; saveDraft();
  });
  $('resCards').addEventListener('click', e => {
    const b = e.target.closest('[data-ri]'); if (!b || b.tagName !== 'BUTTON') return;
    const r = S.reseaux[Number(b.dataset.ri)], v = b.dataset.v;
    if (b.dataset.rv) { const f = b.dataset.rv; r[f] = r[f] === v ? '' : v; }
    else if (b.dataset.rm) { const arr = r[b.dataset.rm], k = arr.indexOf(v); if (k >= 0) arr.splice(k, 1); else arr.push(v); }
    renderCards(); saveDraft();
  });
}

// ---------- photos ----------
function compress(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      c.toBlob(b => b ? resolve({ blob: b, w, h }) : reject(new Error('compression')), 'image/jpeg', 0.82);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('illisible')); };
    img.src = url;
  });
}
$('files').addEventListener('change', async e => {
  const list = [...e.target.files]; if (!list.length) return;
  let ok = 0;
  for (const f of list) {
    msg('msg1', `Traitement des photos… (${ok + 1}/${list.length})`);
    try { const p = await compress(f); draft.push({ ...p, legend: '', thumb: URL.createObjectURL(p.blob) }); ok++; } catch (err) { /* ignorée */ }
  }
  e.target.value = '';
  msg('msg1', ok < list.length ? `${ok} ajoutée(s), ${list.length - ok} ignorée(s).` : `${ok} photo(s) ajoutée(s).`);
  renderDraft();
});
function renderDraft() {
  const g = $('grid'); g.innerHTML = '';
  draft.forEach((p, i) => {
    const d = document.createElement('div'); d.className = 'card';
    const img = document.createElement('img'); img.src = p.thumb; img.alt = 'Photo ' + (i + 1);
    const inp = document.createElement('input'); inp.type = 'text'; inp.placeholder = 'Légende'; inp.value = p.legend;
    inp.oninput = () => { p.legend = inp.value; };
    const row = document.createElement('div'); row.className = 'row';
    const up = document.createElement('button'); up.type = 'button'; up.textContent = '◀'; up.setAttribute('aria-label', 'Avancer la photo');
    up.onclick = () => { if (i > 0) { [draft[i - 1], draft[i]] = [draft[i], draft[i - 1]]; renderDraft(); } };
    const down = document.createElement('button'); down.type = 'button'; down.textContent = '▶'; down.setAttribute('aria-label', 'Reculer la photo');
    down.onclick = () => { if (i < draft.length - 1) { [draft[i + 1], draft[i]] = [draft[i], draft[i + 1]]; renderDraft(); } };
    const del = document.createElement('button'); del.type = 'button'; del.textContent = '✕'; del.className = 'del'; del.setAttribute('aria-label', 'Retirer la photo');
    del.onclick = () => { URL.revokeObjectURL(p.thumb); draft.splice(i, 1); renderDraft(); };
    row.append(up, down, del); d.append(img, inp, row); g.appendChild(d);
  });
  $('count').textContent = draft.length ? `${draft.length} photo(s)` : 'Aucune photo';
}

// ---------- stockage (IndexedDB) ----------
function openDb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('ensio-mp', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('attestations', { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
function store(mode) { return db.transaction('attestations', mode).objectStore('attestations'); }
function reqP(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
const dbPut = rec => reqP(store('readwrite').put(rec));
const dbGet = id => reqP(store('readonly').get(id));
const dbAll = () => reqP(store('readonly').getAll());
const dbDel = id => reqP(store('readwrite').delete(id));

// ---------- contenu de l'attestation (PDF et Word) ----------
function sections(I) {
  const out = [];
  out.push({ t: 'Informations générales', rows: [
    ['Entreprise', I.entreprise], ['Date', frDate(I.date)], ['Nom du valideur', I.valideur],
    ['N° affaire Enedis', I.affaire], ["Libellé de l'affaire", I.libelle]] });
  out.push({ t: 'Qualification', rows: [
    ['Référence Guichet Unique', I.gu], ['Localisation du chantier', I.localisation], ['Régime DT/DICT', I.regime],
    ['Éléments utilisés pour le marquage', I.elements.join(', ')],
    ['Nature des travaux', I.travaux.map(t => t === 'Autres' && I.travauxAutre ? 'Autres : ' + I.travauxAutre : t).join(', ')]] });
  const res = I.reseaux.map(r => {
    const rows = [['Exploitant', r.exploitant], ["Marquage à faire par l'exploitant", r.parExp]];
    if (r.parExp === 'Oui') {
      rows.push(['Marquage réalisé', r.realise]);
      if (r.realise === 'Oui') rows.push(['Personne présente', r.personne], ['Téléphone', r.tel], ['Compte rendu remis', r.cr]);
    } else if (r.parExp === 'Non') {
      const mat = r.materialise.concat(r.materialiseAutre ? [r.materialiseAutre] : []).join(', ');
      rows.push(["Nature de l'ouvrage", r.nature], ['Classe de précision', r.classe], ['Éléments marqués', r.marques.join(', ')],
        ['Matérialisé avec', mat], ['Longueur marquée', r.longueur ? r.longueur + ' m' : ''],
        ['Profondeur estimée', r.profEst ? r.profEst + ' cm' : ''], ['Profondeur réglementaire', r.profReg ? r.profReg + ' cm' : ''],
        ['Points singuliers', r.singuliers]);
    }
    return { t: r.type + (r.exploitant ? ' – ' + r.exploitant : ''), c: colorOf(r.type), rows };
  });
  out.push({ t: 'Inventaire des réseaux et attestation', sub: res, empty: 'Aucun réseau renseigné' });
  out.push({ t: 'Commentaires', rows: [['Commentaire', I.commentaire], ['Auteur', I.auteur]] });
  return out;
}

function hexRgb(h) { return [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16) / 255); }
const BLUE = [0.043, 0.361, 0.678], LIGHT = [0.886, 0.925, 0.961];

function textPages(I, nPhotos) {
  const pages = []; let pg, y;
  const start = () => { pg = { texts: [], rects: [], img: null }; pages.push(pg); y = 800; };
  const need = h => { if (y - h < 60) start(); };
  const tx = (x, yy, size, bold, text, color) => pg.texts.push({ x, y: yy, size, bold, text: String(text), color });
  const row = (k, v) => {
    const lines = wrap(v || '—', 320, 10), kl = wrap(k, 150, 10), h = Math.max(kl.length, lines.length) * 13 + 4;
    need(h);
    kl.forEach((ln, i) => tx(50, y - i * 13, 10, true, ln, [0.25, 0.25, 0.25]));
    lines.forEach((ln, i) => tx(215, y - i * 13, 10, false, ln));
    y -= h;
  };
  start();
  if (I.entreprise) { tx(42, y, 15, true, I.entreprise); y -= 24; }
  tx(42, y, 15, true, 'ATTESTATION DE MARQUAGE-PIQUETAGE', BLUE); y -= 18;
  tx(42, y, 10, false, 'Référence Guichet Unique : ' + (I.gu || '—') + (I.affaire ? '   ·   N° affaire Enedis : ' + I.affaire : '')); y -= 26;
  sections(I).forEach(s => {
    need(60); pg.rects.push({ x: 42, y: y - 7, w: 511, h: 22, color: BLUE }); tx(50, y, 12, true, s.t, [1, 1, 1]); y -= 30;
    (s.rows || []).forEach(([k, v]) => row(k, v));
    if (s.sub) {
      if (!s.sub.length) row('Réseaux', s.empty);
      s.sub.forEach(r => {
        need(56); pg.rects.push({ x: 42, y: y - 6, w: 511, h: 19, color: LIGHT }); pg.rects.push({ x: 42, y: y - 6, w: 6, h: 19, color: hexRgb(r.c) });
        tx(56, y, 11, true, r.t); y -= 26;
        r.rows.forEach(([k, v]) => row(k, v)); y -= 6;
      });
    }
    y -= 6;
  });
  if (nPhotos) row('Photos', `${nPhotos} photo(s) en pages suivantes`);
  return pages;
}

async function photoPage(p, i, n) {
  const bytes = new Uint8Array(await p.blob.arrayBuffer());
  const r = Math.min(510 / p.w, 560 / p.h), dw = p.w * r, dh = p.h * r, x = (595 - dw) / 2, y = 842 - 80 - dh;
  const texts = [{ x: 42, y: 800, size: 11, bold: true, text: `Photo ${i + 1} / ${n}` }];
  if (p.legend) wrap(p.legend, 510, 11).forEach((ln, k) => texts.push({ x: 42, y: y - 18 - k * 14, size: 11, bold: false, text: ln }));
  return { texts, rects: [], img: { bytes, w: p.w, h: p.h, x, y, dw, dh } };
}

async function recordToPdf(rec) {
  const pages = textPages(rec.info, rec.photos.length);
  for (let i = 0; i < rec.photos.length; i++) pages.push(await photoPage(rec.photos[i], i, rec.photos.length));
  const foot = 'Marquage-piquetage' + (rec.info.affaire ? ' – ' + rec.info.affaire : '') + (rec.info.libelle ? ' – ' + rec.info.libelle : '');
  pages.forEach((pg, k) => {
    pg.texts.push({ x: 42, y: 26, size: 8, bold: false, text: foot.slice(0, 95), color: [0.4, 0.4, 0.4] });
    pg.texts.push({ x: 510, y: 26, size: 8, bold: false, text: `page ${k + 1} / ${pages.length}`, color: [0.4, 0.4, 0.4] });
  });
  return buildPdf(pages);
}

function blobToDataUrl(b) { return new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); }); }

async function recordToDoc(rec) {
  const I = rec.info;
  const tr = (k, v) => `<tr><td style="width:35%;background:#f2f5f8"><b>${esc(k)}</b></td><td>${esc(v || '—')}</td></tr>`;
  let body = (I.entreprise ? `<p style="font-size:16pt"><b>${esc(I.entreprise)}</b></p>` : '') +
    `<h1 style="color:#0b5cad;font-size:16pt">Attestation de marquage-piquetage</h1><p>Référence Guichet Unique : ${esc(I.gu || '—')}</p>`;
  sections(I).forEach(s => {
    body += `<h2 style="background:#0b5cad;color:#fff;padding:4px 8px;font-size:12pt">${esc(s.t)}</h2>`;
    if (s.rows) body += `<table border="1" cellpadding="5" style="border-collapse:collapse;width:100%">${s.rows.map(([k, v]) => tr(k, v)).join('')}</table>`;
    if (s.sub) {
      if (!s.sub.length) body += `<p>${esc(s.empty)}</p>`;
      s.sub.forEach(r => { body += `<h3 style="border-left:6px solid ${r.c};padding-left:6px;font-size:11pt">${esc(r.t)}</h3><table border="1" cellpadding="5" style="border-collapse:collapse;width:100%">${r.rows.map(([k, v]) => tr(k, v)).join('')}</table>`; });
    }
  });
  for (let i = 0; i < rec.photos.length; i++) {
    const p = rec.photos[i], src = await blobToDataUrl(p.blob), w = Math.min(p.w, 600), h = Math.round(p.h * w / p.w);
    body += `<p style="page-break-before:always"><b>Photo ${i + 1} / ${rec.photos.length}</b></p><p><img src="${src}" width="${w}" height="${h}"></p>`;
    if (p.legend) body += `<p>${esc(p.legend)}</p>`;
  }
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"></head><body style="font-family:Calibri,Arial,sans-serif">${body}</body></html>`;
  return new Blob(['\ufeff', html], { type: 'application/msword' });
}

function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}

// ---------- enregistrement ----------
function clearForm() {
  S = blank(); editId = null; cache = {};
  draft.forEach(p => URL.revokeObjectURL(p.thumb)); draft = [];
  try { localStorage.removeItem(DRAFT_KEY); } catch (e) { /* rien */ }
  renderStatic(); renderDraft();
}

$('save').addEventListener('click', async () => {
  if (!S.affaire.trim() && !S.libelle.trim() && !S.gu.trim()) return msg('msg1', "Indique au moins le N° d'affaire, le libellé de l'affaire ou la référence Guichet Unique.", true);
  const email = S.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return msg('msg1', "L'adresse e-mail du destinataire n'est pas valide.", true);
  const old = editId ? await dbGet(editId) : null;
  const rec = {
    id: editId || 'm' + Date.now() + Math.random().toString(36).slice(2, 6),
    info: JSON.parse(JSON.stringify(S)),
    photos: draft.map(p => ({ blob: p.blob, w: p.w, h: p.h, legend: p.legend })),
    status: email ? 'pending' : 'local',
    createdAt: old ? old.createdAt : new Date().toISOString(),
    sentAt: '', error: ''
  };
  await dbPut(rec);
  writeJSON(PREF_KEY, { entreprise: S.entreprise, valideur: S.valideur, email: S.email, auteur: S.auteur });
  const wasEdit = !!editId;
  clearForm();
  msg('msg1', (wasEdit ? 'Attestation mise à jour' : 'Attestation enregistrée') + (email ? ' : elle part dès que le réseau le permet.' : ' sur ce téléphone (pas de destinataire, donc pas d’envoi).'));
  await renderList();
  syncAll();
  $('list').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

$('reset').addEventListener('click', () => {
  if ((S.affaire || S.libelle || S.reseaux.length || draft.length) && !confirm('Vider le formulaire ? Ce qui n’a pas été enregistré sera perdu.')) return;
  clearForm(); msg('msg1', 'Formulaire vidé.'); window.scrollTo(0, 0);
});

async function editRecord(rec) {
  S = JSON.parse(JSON.stringify(rec.info)); editId = rec.id; cache = {};
  draft.forEach(p => URL.revokeObjectURL(p.thumb));
  draft = rec.photos.map(p => ({ ...p, thumb: URL.createObjectURL(p.blob) }));
  saveDraft(); renderStatic(); renderDraft(); msg('msg1', ''); window.scrollTo(0, 0);
}

// ---------- envoi ----------
async function syncAll() {
  if (syncing) return;
  const pend = (await dbAll()).filter(r => r.status === 'pending');
  if (!pend.length) return renderList();
  if (!navigator.onLine) { setNet(); return renderList(); }
  const url = (localStorage.getItem(URL_KEY) || '').trim();
  if (!url) { msg('msg2', 'Adresse d’envoi non configurée : ouvre « Réglages d’envoi ».', true); return renderList(); }
  syncing = true; msg('msg2', 'Envoi en cours…');
  for (const rec of pend) {
    try {
      const pdfBase64 = (await blobToDataUrl(await recordToPdf(rec))).split(',')[1];
      const I = rec.info;
      // Même mode d'envoi que le rapport photo (Apps Script, sans lecture de la réponse).
      await fetch(url, { method: 'POST', mode: 'no-cors', body: JSON.stringify({
        id: rec.id, fileName: fileName(I) + '.pdf', pdfBase64,
        meta: { titre: 'Attestation de marquage-piquetage', client: 'Enedis', email: I.email, chantier: I.libelle || I.localisation,
          ref: I.affaire || I.gu, adresse: I.localisation, date: frDate(I.date), obs: I.commentaire, nbPhotos: rec.photos.length, createdAt: rec.createdAt }
      }) });
      rec.status = 'sent'; rec.sentAt = new Date().toISOString(); rec.error = '';
    } catch (e) { rec.error = 'Échec, nouvel essai automatique : ' + e.message; }
    await dbPut(rec);
  }
  syncing = false; msg('msg2', ''); renderList();
}

async function renderList() {
  const list = $('list'); list.innerHTML = '';
  const all = (await dbAll()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const pend = all.filter(r => r.status === 'pending').length;
  $('pending').textContent = pend ? `${pend} attestation(s) en attente d'envoi` : (all.length ? `${all.length} attestation(s) enregistrée(s)` : 'Aucune attestation pour l’instant');
  const mk = (label, fn, cls = 'small') => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ' + cls; b.textContent = label; b.onclick = fn; return b; };
  all.forEach(rec => {
    const I = rec.info, d = document.createElement('div'); d.className = 'item';
    const h = document.createElement('strong'); h.textContent = `${I.libelle || I.localisation || 'Sans libellé'} — ${I.affaire || I.gu || 'sans référence'}`;
    const s = document.createElement('div'); s.className = 'small-txt';
    const st = rec.status === 'sent' ? `envoyée le ${new Date(rec.sentAt).toLocaleString('fr-FR')}` : rec.status === 'pending' ? 'en attente d’envoi' : 'non envoyée (pas de destinataire)';
    s.textContent = `${frDate(I.date)} · ${I.reseaux.map(r => r.type).join(', ') || 'aucun réseau'} · ${rec.photos.length} photo(s) · ${st}` + (rec.error ? ` · ${rec.error}` : '');
    const row = document.createElement('div');
    row.append(
      mk('PDF', async () => download(await recordToPdf(rec), fileName(I) + '.pdf')),
      mk('Word', async () => download(await recordToDoc(rec), fileName(I) + '.doc')),
      mk('Modifier', () => editRecord(rec)));
    if (rec.status === 'pending') row.append(mk('Envoyer', syncAll));
    row.append(mk('Supprimer', async () => {
      if (!confirm(rec.status === 'pending' ? 'Cette attestation n’est pas encore envoyée. La supprimer définitivement ?' : 'Supprimer définitivement cette attestation ?')) return;
      await dbDel(rec.id); if (editId === rec.id) clearForm(); renderList();
    }, 'small danger'));
    d.append(h, s, row); list.appendChild(d);
  });
}
$('syncNow').addEventListener('click', syncAll);

// ---------- réglages et réseau ----------
$('endpoint').value = localStorage.getItem(URL_KEY) || '';
$('saveUrl').addEventListener('click', () => {
  try { localStorage.setItem(URL_KEY, $('endpoint').value.trim()); msg('msg2', 'Adresse enregistrée.'); }
  catch (e) { msg('msg2', 'Impossible d’enregistrer l’adresse.', true); }
  syncAll();
});
function setNet() {
  const el = $('net'); el.className = navigator.onLine ? '' : 'off';
  el.textContent = navigator.onLine ? 'En ligne' : 'Hors ligne : les attestations partiront au retour du réseau';
}
window.addEventListener('online', () => { setNet(); syncAll(); });
window.addEventListener('offline', setNet);
setInterval(() => { if (navigator.onLine) syncAll(); }, 60000);

// ---------- démarrage ----------
(async function () {
  const d = readJSON(DRAFT_KEY);
  S = d && d.S ? Object.assign(blank(), d.S) : blank();
  editId = d && d.editId || null;
  bindForm(); setNet(); renderStatic(); renderDraft();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  try {
    db = await openDb();
    if (editId) {
      const rec = await dbGet(editId);
      if (rec) { draft = rec.photos.map(p => ({ ...p, thumb: URL.createObjectURL(p.blob) })); renderDraft(); }
      else { editId = null; renderStatic(); }
    }
    if (d && d.S && (d.S.affaire || d.S.libelle || (d.S.reseaux || []).length)) msg('msg1', 'Saisie en cours reprise là où tu l’avais laissée.');
    await renderList(); syncAll();
  } catch (e) { msg('msg1', 'Stockage du téléphone indisponible : les attestations ne pourront pas être enregistrées.', true); }
})();
