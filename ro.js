// Remise d'ouvrage : une saisie → 3 PDF (attestation d'achèvement, attestation de continuité, tableau des terres).
const $ = id => document.getElementById(id);
const URL_KEY = 'doe-endpoint';
const DRAFT_KEY = 'ensio-ro-brouillon';
const PREF_KEY = 'ensio-ro-prefs';
const SIG_KEY = 'ensio-ro-signature';
const LOGO_KEY = 'ensio-logo';          // absent = logo ENSIO, 'none' = sans logo, sinon image importée

const SITUATIONS = ['Étiqueté', 'Raccordé', 'En attente', 'Épanoui', 'Capoté'];
const TYPES = ['ECP2D', 'ECP3D', 'REMBT 300', 'REMBT 450', 'REMBT 600', 'C4 TYPE 1', 'C4 TYPE 2', 'CIBE TYPE 1', 'CIBE TYPE 2', 'FC', 'BJ', 'POSTE', 'MISE EN CC', 'SUPPORT', 'BOUT PERDU'];
const isOval = p => !!p && /^(bj\b|boîte de jonction|boite de jonction)/i.test(String(p.type || '').trim());
const exWord = p => art(p.type) === 'la ' ? 'existante' : 'existant';
const isBP = p => !!p && /bout\s*perdu/i.test(p.type || '');
const isSupport = t => /^(support|poteau)/i.test(String(t || '').trim());
const typeShown = p => (p.type || '') + (p.exist ? ' ' + exWord(p) : '') + (p.ejas && isSupport(p.type) ? ' + EJAS' : '');   // l'EJAS est toujours un travail neuf
const CABLES = ['BT 3*95 AL', 'BT 3*150 AL', 'BT 3*240 AL', 'HTA 3*240 AL', 'Brt 2*35 AL', 'Brt 2*35 Cu', 'Brt 4*35 AL', 'Brt 4*35 Cu', 'T70', 'T150'];

let S = null, editId = null, db = null, syncing = false;

// ---------- utilitaires ----------
function esc(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function today() { const t = new Date(); t.setMinutes(t.getMinutes() - t.getTimezoneOffset()); return t.toISOString().slice(0, 10); }
function frDate(iso) { if (!iso) return '—'; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; }
function frShort(iso) { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y.slice(2)}`; }
function frLong(iso) { if (!iso) return ''; const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); }
function msg(id, text, err = false) { const el = $(id); el.textContent = text; el.className = 'msg' + (err ? ' err' : ''); }
function readJSON(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
function uid() { return Math.random().toString(36).slice(2, 9); }
function wrap(text, width, size) {
  const lines = [];
  String(text ?? '').split('\n').forEach(par => {
    let cur = '';
    par.split(/\s+/).filter(Boolean).forEach(w => {
      const t = cur ? cur + ' ' + w : w;
      if (pdfTextWidth(t, size) > width && cur) { lines.push(cur); cur = w; } else cur = t;
    });
    lines.push(cur);
  });
  return lines.length ? lines : [''];
}
function fileBase(I) { return String(I.affaire || 'remise').replace(/[^a-zA-Z0-9_-]+/g, '_'); }
function prefs() { return readJSON(PREF_KEY) || {}; }

function blank() {
  const p = prefs();
  return { affaire: '', libelle: '', adresse: '', date: today(), heure: '', ville: p.ville || '', prestataire: p.prestataire || 'ENSIO',
    representant: p.representant || '', intervenant: p.intervenant || '', email: p.email || '',
    points: [], troncons: [], terres: [{ rep: '', dec: '', con: '' }], continuite: 'OK', achevement: 'acheve', restants: '',
    consistance: '', consManual: false };
}
function blankPoint(rep) { return { id: uid(), rep: rep || '', type: '', pose: false, terre: false, sit: ['Étiqueté', 'Raccordé'], label: '', labelManual: false }; }
function saveDraft() { writeJSON(DRAFT_KEY, { S, editId }); }

// ---------- texte des situations et de la consistance ----------
function sitText(p) {
  if (p.labelManual) return p.label;
  const s = SITUATIONS.filter(x => p.sit.includes(x)).map((x, i) => i ? x.toLowerCase() : x);
  return s.length > 1 ? s.slice(0, -1).join(', ') + ' et ' + s[s.length - 1] : (s[0] || '');
}
function art(type) {
  if (!type) return '';
  if (/^(rembt|mise|bj\b|fc\b|fausse|boîte|boite|remontée|jonction|niche|borne|grille|armoire)/i.test(type)) return 'la ';
  if (/^(bout|ecp|c4\b|cibe|coffret|poste|support|pied|câble|cable)/i.test(type)) return 'le ';
  return '';
}
function pointName(p) { if (isBP(p)) return `un bout perdu « ${p.rep || '?'} »`; return p ? `${p.type ? art(p.type) + p.type + ' ' : (p.exist ? 'l’ouvrage ' : '')}${p.exist ? exWord(p) + ' ' : ''}« ${p.rep || '?'} »` : '« ? »'; }
function pt(id, D = S) { return D.points.find(p => p.id === id); }
function consistanceAuto(D = S) {
  const lines = [];
  D.troncons.forEach(t => {
    const a = pt(t.de, D), b = pt(t.vers, D); if (!a || !b || t.exist) return;
    let s = (t.mode === 'Déroulage' ? 'Déroulage entre ' : "Réalisation d'une tranchée entre ") + pointName(a) + ' et ' + pointName(b);
    if (t.cable) s += ' + pose d’un câble ' + t.cable;
    const r = [];
    [a, b].forEach(p => {
      if (isBP(p)) { const o = ['Étiqueté', 'Épanoui', 'Capoté'].filter(x => p.sit.includes(x)).map(x => x.toLowerCase()); r.push(`laissé en bout perdu en « ${p.rep || '?'} »` + (o.length ? ', ' + (o.length > 1 ? o.slice(0, -1).join(', ') + ' et ' + o[o.length - 1] : o[0]) : '')); }
      else if (p.sit.includes('Raccordé')) r.push(`raccordé en « ${p.rep} »`);
      else if (p.sit.includes('En attente')) r.push(`en attente en « ${p.rep} »`);
    });
    if (r.length) s += ' (' + r.join(' et ') + ')';
    lines.push('- ' + s);
  });
  D.points.filter(p => p.ejas && isSupport(p.type)).forEach(p => lines.push(`- Pose d’une remontée aéro-souterraine (EJAS) sur ${pointName(p)}`));
  D.points.filter(p => p.pose).forEach(p => lines.push(`- Pose d’${art(p.type) === 'la ' ? 'une' : 'un'} ${p.type || 'ouvrage'} « ${p.rep || '?'} »`));
  return lines.join('\n');
}
function refreshConsistance() {
  if (!S.consManual) { S.consistance = consistanceAuto(); $('consistance').value = S.consistance; }
  $('consHint').textContent = S.consManual ? 'Texte modifié à la main : il ne suit plus le schéma tant que tu ne cliques pas sur « Rédiger de nouveau ».' : 'Rédigé automatiquement d’après le schéma.';
}

// ---------- disposition du schéma (arbre avec dérivations) ----------
function layout(D = S) {
  const kids = {}, inc = {};
  D.points.forEach(p => { kids[p.id] = []; inc[p.id] = 0; });
  D.troncons.forEach(t => { if (kids[t.de] && inc[t.vers] != null && t.de !== t.vers) { kids[t.de].push(t.vers); inc[t.vers]++; } });
  const pos = {}; let maxRow = -1;
  function place(id, col, row) {
    pos[id] = { col, row }; maxRow = Math.max(maxRow, row);
    let first = true;
    kids[id].forEach(k => { if (pos[k]) return; if (first) { first = false; place(k, col + 1, row); } else place(k, col + 1, maxRow + 1); });
  }
  D.points.filter(p => !inc[p.id]).forEach(p => { if (!pos[p.id]) place(p.id, 0, maxRow + 1); });
  D.points.forEach(p => { if (!pos[p.id]) place(p.id, 0, maxRow + 1); });
  const cols = Math.max(1, ...Object.values(pos).map(v => v.col + 1)), rows = maxRow + 1;
  return { pos, cols, rows };
}

// Câbles HTA en rouge, BT (et branchements) en bleu
const cableColor = c => /^\s*hta/i.test(c || '') ? [0.85, 0.1, 0.1] : [0.18, 0.46, 0.71];

// Primitives dans un repère « y vers le bas » : {boxes, lines, texts}, largeur W.
function schemaPrims(W, D = S, rowH0 = 80) {
  const L = layout(D), P = { boxes: [], lines: [], texts: [] };
  if (!D.points.length) return { ...P, h: 0 };
  const colW = W / L.cols, bw = Math.min(96, colW * 0.7), bh = 32, rowH = rowH0, top = 30;
  const cx = c => colW * c + colW / 2, cy = r => top + r * rowH + bh / 2;
  const fs = colW < 90 ? 6.5 : 8;
  // chaque dérivation a sa propre ligne verticale : la plus basse part le plus à gauche, sans se croiser
  // dès qu'il y a du réseau existant : existant en trait continu, ce qui est construit en pointillés
  const mixte = D.points.some(p => p.exist) || D.troncons.some(t => t.exist);
  const trunkX = {}, vert = {};
  D.troncons.forEach(t => {
    const a = L.pos[t.de], b = L.pos[t.vers]; if (!a || !b || t.de === t.vers) return;
    if (!(a.row === b.row || b.col <= a.col)) (vert[t.de] = vert[t.de] || []).push({ t, row: b.row });
  });
  Object.values(vert).forEach(list => {
    list.sort((p, q) => p.row - q.row);
    const n = list.length, gap = n > 1 ? Math.min(14, (bw - 12) / (n - 1)) : 0;
    list.forEach((v, i) => { trunkX[v.t.id] = ((n - 1) / 2 - i) * gap; });
  });
  D.troncons.forEach(t => {
    const a = L.pos[t.de], b = L.pos[t.vers]; if (!a || !b || t.de === t.vers) return;
    let segX1, segX2, segY;
    const n0 = P.lines.length, col = cableColor(t.cable);
    const pb = D.points.find(p => p.id === t.vers), bp = isBP(pb) && b.col > a.col, attente = !bp && !!(pb && pb.sit.includes('En attente')) && b.col > a.col;
    const pa = D.points.find(p => p.id === t.de), attenteA = !!(pa && pa.sit.includes('En attente')) && b.col > a.col;
    // départ d'un point en attente : le câble s'arrête avant la boîte de départ et s'ouvre en 3 branches vers elle
    const forkH = (x1, y1) => { const xs = x1 + 16; [-7, 0, 7].forEach(d => P.lines.push({ x1: xs, y1, x2: x1 + 3, y2: y1 + d })); return xs; };
    const forkV = (x0, y1) => { const ys = y1 + 16; [-7, 0, 7].forEach(d => P.lines.push({ x1: x0, y1: ys, x2: x0 + d, y2: y1 + 3 })); return ys; };
    const fork = (x2, y2) => {   // câble en attente : il s'arrête avant la boîte et s'ouvre en 3 branches
      const xe = x2 - 16;
      [-7, 0, 7].forEach(d => P.lines.push({ x1: xe, y1: y2, x2: x2 - 3, y2: y2 + d }));
      return xe;
    };
    if (a.row === b.row || b.col <= a.col) {
      const x1 = cx(a.col) + (b.col > a.col ? bw / 2 : 0), y1 = cy(a.row), x2 = cx(b.col) - (b.col > a.col ? bw / 2 : 0) + (bp ? 14 : 0), y2 = cy(b.row);
      const xe = attente ? fork(x2, y2) : x2, xs = attenteA ? forkH(x1, y1) : x1;
      P.lines.push({ x1: xs, y1, x2: xe, y2 }); segX1 = x1; segX2 = x2; segY = Math.max(y1, y2);
    } else {
      const dxT = trunkX[t.id] || 0, x0 = cx(a.col) + dxT, y1 = cy(a.row) + (isOval(pa) ? bh / 2 * Math.sqrt(Math.max(0, 1 - Math.pow(dxT / (bw / 2), 2))) : bh / 2), y2 = cy(b.row), x2 = cx(b.col) - bw / 2 + (bp ? 14 : 0);
      const xe = attente ? fork(x2, y2) : x2, ys = attenteA ? forkV(x0, y1) : y1;
      P.lines.push({ x1: x0, y1: ys, x2: x0, y2 }); P.lines.push({ x1: x0, y1: y2, x2: xe, y2 });
      segX1 = x0; segX2 = x2; segY = y2;
    }
    if (bp) { const ex = cx(b.col) - bw / 2 + 14, ey = cy(b.row); P.lines.push({ x1: ex, y1: ey - 7, x2: ex, y2: ey + 7, w: 3 }); }   // bout perdu : câble coupé, extrémité barrée
    for (let i = n0; i < P.lines.length; i++) { const l = P.lines[i]; l.color = col; if (mixte && !t.exist && Math.hypot(l.x2 - l.x1, l.y2 - l.y1) > 20) l.dash = [5, 3]; }
    if (t.cable) {
      const w = Math.max(40, Math.abs(segX2 - segX1) - 6), lines = wrap((t.exist ? 'Existant ' : 'Câble ') + t.cable, w, fs).slice(0, 2);
      const above = !!(pa && pa.terre) && a.row === b.row, ly0 = above ? segY - 5 - (lines.length - 1) * (fs + 2) : segY + 12;
      lines.forEach((ln, i) => P.texts.push({ x: (segX1 + segX2) / 2, y: ly0 + i * (fs + 2), size: fs, text: ln, anchor: 'middle', color: col }));
    }
  });
  D.points.forEach(p => {
    const q = L.pos[p.id], x = cx(q.col), y = cy(q.row);
    if (isBP(p)) {   // pas de coffret : repère et mention à côté de l'extrémité du câble
      const ex = x - bw / 2 + 14;
      P.texts.push({ x: ex + 7, y: y + 3.5, size: Math.min(10, fs + 2), text: p.rep || '?', anchor: 'start', bold: true });
      P.texts.push({ x: ex + 7, y: y + 13, size: fs - 1, text: 'Bout perdu', anchor: 'start', color: [0.35, 0.35, 0.35] });
      const labB = wrap(sitText(p), colW - 6, fs).slice(0, 2);
      labB.forEach((ln, i) => P.texts.push({ x: ex + 20, y: y - 11 - (labB.length - 1 - i) * (fs + 1.5), size: fs, text: ln, anchor: 'middle' }));
      return;
    }
    P.boxes.push({ x: x - bw / 2, y: y - bh / 2, w: bw, h: bh, oval: isOval(p), dash: mixte && !p.exist });
    P.texts.push({ x, y: y + (p.type ? -1 : 3.5), size: Math.min(10, fs + 2), text: p.rep || '?', anchor: 'middle', bold: true });
    if (!p.type && p.exist) P.texts.push({ x, y: y + 10, size: fs - 1.5, text: 'existant', anchor: 'middle', color: [0.35, 0.35, 0.35] });
    if (p.type) {   // type écrit dans la boîte, réduit si besoin pour tenir
      const tt = typeShown(p);
      let ts = fs - 1.5; while (ts > 4.5 && pdfTextWidth(tt, ts) > bw - 6) ts -= 0.5;
      P.texts.push({ x, y: y + 10, size: ts, text: tt, anchor: 'middle', color: [0.35, 0.35, 0.35] });
    }
    if (p.terre) {   // symbole de mise à la terre accroché au coin bas droit : pied en diagonale, 4 traits de longueur décroissante
      const G = [0, 0, 0], k = 0.068, ov = isOval(p) ? Math.SQRT1_2 : 1, ox = x + bw / 2 * ov, oy = y + bh / 2 * ov;
      const seg = (a, b, c, d) => P.lines.push({ x1: ox + a * k, y1: oy + b * k, x2: ox + c * k, y2: oy + d * k, color: G, w: 1.5 });
      seg(0, 0, 70, 100);                                      // pied, depuis le coin
      seg(-50, 200, 205, 15); seg(5, 230, 215, 70);            // traits longs
      seg(75, 245, 210, 145); seg(150, 255, 195, 215);         // traits courts
    }
    const lab = wrap(sitText(p), colW - 6, fs).slice(0, 2);
    lab.forEach((ln, i) => P.texts.push({ x, y: y - bh / 2 - 5 - (lab.length - 1 - i) * (fs + 1.5), size: fs, text: ln, anchor: 'middle' }));
  });
  return { ...P, h: top + L.rows * rowH - 10 };
}

function renderSchema() {
  const W = 520, P = schemaPrims(W);
  if (!P.h) { $('schema').innerHTML = '<div class="hint" style="padding:10px">Ajoute au moins un point pour voir le schéma.</div>'; return; }
  const rgb = c => c ? `rgb(${c.map(v => Math.round(v * 255)).join(',')})` : '#000';
  $('schema').innerHTML = `<svg viewBox="0 0 ${W} ${P.h}" role="img" aria-label="Schéma du réseau">` +
    P.lines.map(l => `<line x1="${l.x1}" y1="${l.y1}" x2="${l.x2}" y2="${l.y2}" stroke="${l.color ? rgb(l.color) : '#2e75b6'}" stroke-width="${l.w || 1.6}"${l.dash ? ` stroke-dasharray="${l.dash.join(' ')}"` : ' stroke-linecap="round"'}/>`).join('') +
    P.boxes.map(b => { const d = b.dash ? ' stroke-dasharray="4 3"' : ''; return b.oval ? `<ellipse cx="${b.x + b.w / 2}" cy="${b.y + b.h / 2}" rx="${b.w / 2}" ry="${b.h / 2}" fill="#fff" stroke="#000" stroke-width="1"${d}/>` : `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="#fff" stroke="#000" stroke-width="1"${d}/>`; }).join('') +
    P.texts.map(t => `<text x="${t.x}" y="${t.y}" font-size="${t.size}" text-anchor="${t.anchor || 'start'}" fill="${rgb(t.color)}"${t.bold ? ' font-weight="bold"' : ''}>${esc(t.text)}</text>`).join('') + '</svg>';
}

// ---------- formulaire ----------
function optPoints(sel) { return '<option value="">— choisir —</option>' + S.points.map(p => `<option value="${p.id}"${p.id === sel ? ' selected' : ''}>${esc(p.rep || '(sans repère)')}${p.type ? ' – ' + esc(p.type) : ''}</option>`).join(''); }

function renderPoints() {
  $('points').innerHTML = S.points.map((p, i) => `
    <div class="box" data-pi="${i}">
      <div class="head"><h3>Point ${esc(p.rep || (i + 1))}</h3><button type="button" class="btn small danger" data-act="delPoint">Supprimer</button></div>
      <div class="two"><div><label>Repère<input data-pf="rep" value="${esc(p.rep)}" placeholder="Ex : A3"></label></div>
      <div><label>Type d'ouvrage<input data-pf="type" value="${esc(p.type)}" placeholder="Ex : REMBT 300 (modifiable)"></label></div></div>
      <div class="chips" style="margin-top:6px">${TYPES.map(t => `<button type="button" class="chip mini" data-act="type" data-v="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      <label style="display:flex;align-items:center;margin-top:10px"><input type="checkbox" data-pf="pose"${p.pose ? ' checked' : ''}>Ouvrage posé dans ce chantier (ajoute « Pose d’un … » à la consistance)</label>
      <label class="ejas" style="display:flex;align-items:center;margin-top:8px"${isSupport(p.type) ? '' : ' hidden'}><input type="checkbox" data-pf="ejas"${p.ejas ? ' checked' : ''}>EJAS – remontée aéro-souterraine sur ce support</label>
      <label style="display:flex;align-items:center;margin-top:8px"><input type="checkbox" data-pf="exist"${p.exist ? ' checked' : ''}>Ouvrage existant (déjà en place : trait continu, ce qui est construit passe en pointillés)</label>
      <label style="display:flex;align-items:center;margin-top:8px"><input type="checkbox" data-pf="terre"${p.terre ? ' checked' : ''}>Mise à la terre (symbole sur le schéma, repère ajouté au tableau des terres)</label>
      <span class="lab">Situation du câble à ce point</span>
      <div class="chips">${SITUATIONS.map(s => `<button type="button" class="chip" data-act="sit" data-v="${esc(s)}" aria-pressed="${p.sit.includes(s)}">${esc(s)}</button>`).join('')}</div>
      <label>Texte affiché sur le schéma (modifiable)<input data-pf="label" value="${esc(sitText(p))}"></label>
      <button type="button" class="btn small" data-act="branch">+ Câble depuis ${esc(p.rep || 'ce point')} vers un nouveau point</button>
      <button type="button" class="btn small" data-act="bp">+ Bout perdu depuis ${esc(p.rep || 'ce point')}</button>
    </div>`).join('');
}

function renderTroncons() {
  $('troncons').innerHTML = S.troncons.map((t, i) => `
    <div class="box tr" data-ti="${i}">
      <div class="head"><h3>Câble ${esc((pt(t.de) || {}).rep || '?')} → ${esc((pt(t.vers) || {}).rep || '?')}</h3><button type="button" class="btn small danger" data-act="delTr">Supprimer</button></div>
      <div class="two"><div><label>Depuis<select data-tf="de">${optPoints(t.de)}</select></label></div>
      <div><label>Vers<select data-tf="vers">${optPoints(t.vers)}</select></label></div></div>
      <label style="display:flex;align-items:center;margin-top:8px"><input type="checkbox" data-tf="exist"${t.exist ? ' checked' : ''}>Câble existant (déjà en place : trait continu, pas compté dans les travaux ni la continuité)</label>
      <label>Câble<input data-tf="cable" value="${esc(t.cable)}" placeholder="Ex : BT 3*95 AL (modifiable)"></label>
      <div class="chips" style="margin-top:6px">${CABLES.map(c => `<button type="button" class="chip mini" data-act="cable" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      <span class="lab">Réalisation</span>
      <div class="seg">${['Tranchée', 'Déroulage'].map(m => `<button type="button" data-act="mode" data-v="${m}" aria-pressed="${t.mode === m}">${m}</button>`).join('')}</div>
      <label>Observation (tableau de continuité, facultatif)<input data-tf="obs" value="${esc(t.obs)}"></label>
    </div>`).join('');
}

function renderTerres() {
  $('terres').innerHTML = S.terres.map((t, i) => `
    <div class="terre" data-ri="${i}">
      <div class="rep"><label>Repère<input data-rf="rep" value="${esc(t.rep)}" placeholder="Ex : C2.1"></label></div>
      <div><label>Déconnectée (Ω)<input data-rf="dec" inputmode="decimal" value="${esc(t.dec)}"></label></div>
      <div><label>Connectée (Ω)<input data-rf="con" inputmode="decimal" value="${esc(t.con)}"></label></div>
      <button type="button" class="x" data-act="delTerre" aria-label="Supprimer la mesure">×</button>
    </div>`).join('');
}

function renderAll() {
  document.querySelectorAll('[data-f]').forEach(el => { el.value = S[el.dataset.f] ?? ''; });
  [['achev', S.achevement], ['contin', S.continuite]].forEach(([id, v]) => document.querySelectorAll(`#${id} button`).forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)));
  $('wRestants').hidden = S.achevement !== 'reste';
  $('editBanner').hidden = !editId;
  $('editBanner').textContent = editId ? 'Tu modifies une remise d’ouvrage déjà enregistrée. « Enregistrer » la mettra à jour.' : '';
  $('consistance').value = S.consistance;
  renderPoints(); renderTroncons(); renderTerres(); renderSchema(); refreshConsistance();
}
function changed(full) {
  if (full) { renderPoints(); renderTroncons(); }
  renderSchema(); refreshConsistance(); saveDraft();
}

const RESTANTS = ['BJ à raccorder', 'Raccordement au poste', 'C4 à raccorder'];
function bind() {
  $('restChips').innerHTML = RESTANTS.map(t => `<button type="button" class="chip mini" data-v="${esc(t)}">+ ${esc(t)}</button>`).join('');
  $('restChips').addEventListener('click', e => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    const cur = (S.restants || '').replace(/\s+$/, '');
    S.restants = cur ? cur + '\n' + b.dataset.v : b.dataset.v;
    $('restants').value = S.restants; saveDraft(); $('restants').focus();
  });
  document.querySelectorAll('[data-f]').forEach(el => el.addEventListener('input', () => { S[el.dataset.f] = el.value; saveDraft(); }));
  $('addPoint').onclick = () => { S.points.push(blankPoint()); changed(true); const b = $('points').lastElementChild; if (b) b.querySelector('[data-pf="rep"]').focus(); };
  $('addTr').onclick = () => {
    if (S.points.length < 2) { msg('msg1', 'Ajoute d’abord au moins deux points.', true); return; }
    const last = S.troncons[S.troncons.length - 1];
    S.troncons.push({ id: uid(), de: last ? last.vers : S.points[0].id, vers: '', cable: last ? last.cable : '', mode: 'Tranchée', obs: '' });
    changed(true);
  };
  $('points').addEventListener('input', e => {
    const box = e.target.closest('[data-pi]'); if (!box) return;
    const p = S.points[Number(box.dataset.pi)], f = e.target.dataset.pf; if (!f || f === 'pose' || f === 'terre' || f === 'ejas' || f === 'exist') return;
    if (f === 'label') { p.label = e.target.value; p.labelManual = true; }
    else p[f] = e.target.value;
    if (f === 'type') box.querySelector('.ejas').hidden = !isSupport(p.type);
    if (f === 'rep') { box.querySelector('h3').textContent = 'Point ' + (p.rep || ''); renderTroncons(); }
    changed(false);
  });
  $('points').addEventListener('change', e => {
    const f = e.target.dataset.pf; if (f !== 'pose' && f !== 'terre' && f !== 'ejas' && f !== 'exist') return;
    const p = S.points[Number(e.target.closest('[data-pi]').dataset.pi)]; p[f] = e.target.checked;
    if (f === 'terre' && p.terre && p.rep && !S.terres.some(t => t.rep === p.rep)) {   // repère ajouté au tableau des terres
      const vide = S.terres.find(t => !t.rep && !t.dec && !t.con);
      if (vide) vide.rep = p.rep; else S.terres.push({ rep: p.rep, dec: '', con: '' });
      renderTerres();
    }
    changed(false);
  });
  $('points').addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const i = Number(b.closest('[data-pi]').dataset.pi), p = S.points[i];
    if (b.dataset.act === 'type') { p.type = b.dataset.v; changed(true); }
    else if (b.dataset.act === 'sit') {
      const k = p.sit.indexOf(b.dataset.v); if (k >= 0) p.sit.splice(k, 1); else p.sit.push(b.dataset.v);
      p.labelManual = false; changed(true);
    } else if (b.dataset.act === 'branch') {
      const np = blankPoint(); S.points.push(np);
      const prev = S.troncons.filter(t => t.de === p.id || t.vers === p.id).pop();
      S.troncons.push({ id: uid(), de: p.id, vers: np.id, cable: prev ? prev.cable : '', mode: 'Tranchée', obs: '' });
      changed(true); $('points').lastElementChild.querySelector('[data-pf="rep"]').focus();
    } else if (b.dataset.act === 'bp') {   // câble tiré depuis ce point et laissé sans raccordement
      const np = blankPoint(); np.type = 'BOUT PERDU'; np.sit = ['Étiqueté', 'Capoté']; S.points.push(np);
      const prev = S.troncons.filter(t => t.de === p.id || t.vers === p.id).pop();
      S.troncons.push({ id: uid(), de: p.id, vers: np.id, cable: prev ? prev.cable : '', mode: 'Tranchée', obs: '' });
      changed(true); $('points').lastElementChild.querySelector('[data-pf="rep"]').focus();
    } else if (b.dataset.act === 'delPoint') {
      const n = S.troncons.filter(t => t.de === p.id || t.vers === p.id).length;
      if (n && !confirm(`Supprimer le point ${p.rep || ''} et ${n} câble(s) qui y sont reliés ?`)) return;
      S.troncons = S.troncons.filter(t => t.de !== p.id && t.vers !== p.id); S.points.splice(i, 1); changed(true);
    }
  });
  $('troncons').addEventListener('input', e => {
    const box = e.target.closest('[data-ti]'); if (!box) return;
    const f = e.target.dataset.tf; if (!f || f === 'de' || f === 'vers' || f === 'exist') return;
    S.troncons[Number(box.dataset.ti)][f] = e.target.value; changed(false);
  });
  $('troncons').addEventListener('change', e => {
    const f = e.target.dataset.tf;
    if (f === 'exist') { S.troncons[Number(e.target.closest('[data-ti]').dataset.ti)].exist = e.target.checked; changed(false); return; }
    if (f !== 'de' && f !== 'vers') return;
    S.troncons[Number(e.target.closest('[data-ti]').dataset.ti)][f] = e.target.value; changed(true);
  });
  $('troncons').addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const i = Number(b.closest('[data-ti]').dataset.ti), t = S.troncons[i];
    if (b.dataset.act === 'cable') t.cable = b.dataset.v;
    else if (b.dataset.act === 'mode') t.mode = b.dataset.v;
    else if (b.dataset.act === 'delTr') S.troncons.splice(i, 1);
    changed(true);
  });
  $('terres').addEventListener('input', e => {
    const r = e.target.closest('[data-ri]'); if (!r || !e.target.dataset.rf) return;
    S.terres[Number(r.dataset.ri)][e.target.dataset.rf] = e.target.value; saveDraft();
  });
  $('terres').addEventListener('click', e => {
    const b = e.target.closest('[data-act="delTerre"]'); if (!b) return;
    S.terres.splice(Number(b.closest('[data-ri]').dataset.ri), 1); renderTerres(); saveDraft();
  });
  $('addTerre').onclick = () => { S.terres.push({ rep: '', dec: '', con: '' }); renderTerres(); saveDraft(); $('terres').lastElementChild.querySelector('input').focus(); };
  $('consistance').addEventListener('input', () => { S.consistance = $('consistance').value; S.consManual = true; refreshConsistance(); saveDraft(); });
  $('regen').onclick = () => { S.consManual = false; refreshConsistance(); saveDraft(); };
  [['achev', 'achevement'], ['contin', 'continuite']].forEach(([id, f]) => $(id).addEventListener('click', e => {
    const b = e.target.closest('[data-v]'); if (!b) return; S[f] = b.dataset.v; renderAll(); saveDraft();
  }));
}

// ---------- signature et logo ----------
function fileToJpeg(file, maxW) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const s = Math.min(1, maxW / img.naturalWidth), w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.88));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image illisible')); };
    img.src = url;
  });
}
async function jpegInfo(src) {
  const bytes = new Uint8Array(await (await fetch(src)).arrayBuffer());
  const dims = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res([i.naturalWidth, i.naturalHeight]); i.onerror = rej; i.src = src; });
  return { bytes, w: dims[0], h: dims[1], src };
}
function logoSrc() { const v = localStorage.getItem(LOGO_KEY); return v === 'none' ? null : (v || 'logo-ensio.jpg'); }
function renderSettings() {
  const p = prefs(), mode = p.sigMode || 'nom';
  document.querySelectorAll('#sigMode button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === mode));
  $('wSigNom').hidden = mode !== 'nom'; $('wSigImg').hidden = mode !== 'image';
  $('sigName').value = p.sigName || '';
  const sig = localStorage.getItem(SIG_KEY);
  $('sigPrev').innerHTML = sig ? `<img src="${sig}" alt="Ma signature"><button type="button" class="btn small danger" id="sigDel">Retirer l'image</button>` : '<span class="hint">Aucune image importée.</span>';
  if (sig) $('sigDel').onclick = () => { localStorage.removeItem(SIG_KEY); renderSettings(); };
  const l = logoSrc();
  $('logoPrev').innerHTML = l ? `<img src="${esc(l)}" alt="Logo">` : '<span class="hint">Sans logo.</span>';
}
function bindSettings() {
  $('sigMode').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; writeJSON(PREF_KEY, { ...prefs(), sigMode: b.dataset.v }); renderSettings(); });
  $('sigName').addEventListener('input', () => writeJSON(PREF_KEY, { ...prefs(), sigName: $('sigName').value }));
  $('sigFile').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { localStorage.setItem(SIG_KEY, await fileToJpeg(f, 700)); writeJSON(PREF_KEY, { ...prefs(), sigMode: 'image' }); msg('msg3', 'Signature enregistrée sur cet appareil.'); }
    catch (err) { msg('msg3', 'Impossible d’enregistrer cette image. Essaie une image plus petite.', true); }
    renderSettings();
  });
  $('logoDefault').onclick = () => { localStorage.removeItem(LOGO_KEY); renderSettings(); };
  $('logoNone').onclick = () => { localStorage.setItem(LOGO_KEY, 'none'); renderSettings(); };
  $('logoFile').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { localStorage.setItem(LOGO_KEY, await fileToJpeg(f, 600)); msg('msg3', 'Logo enregistré.'); }
    catch (err) { msg('msg3', 'Impossible d’enregistrer ce logo. Essaie une image plus petite.', true); }
    renderSettings();
  });
  $('endpoint').value = localStorage.getItem(URL_KEY) || '';
  $('saveUrl').onclick = () => { try { localStorage.setItem(URL_KEY, $('endpoint').value.trim()); msg('msg3', 'Adresse enregistrée.'); } catch (e) { msg('msg3', 'Impossible d’enregistrer l’adresse.', true); } syncAll(); };
}
async function assets() {
  const p = prefs(), out = { logo: null, sig: null, sigName: p.sigName || '' , sigMode: p.sigMode || 'nom' };
  const l = logoSrc(); if (l) { try { out.logo = await jpegInfo(l); } catch (e) { /* logo indisponible */ } }
  const s = localStorage.getItem(SIG_KEY); if (out.sigMode === 'image' && s) { try { out.sig = await jpegInfo(s); } catch (e) { /* rien */ } }
  return out;
}

// ---------- pages PDF (repère « y vers le bas ») ----------
function Page(w, h) {
  const pg = { size: [w, h], texts: [], rects: [], strokes: [], lines: [], imgs: [] };
  const Y = y => h - y;
  return {
    pg, w, h,
    text(x, y, size, text, o = {}) {
      let xx = x; const tw = pdfTextWidth(text, size, o.bold);
      if (o.anchor === 'middle') xx = x - tw / 2; else if (o.anchor === 'end') xx = x - tw;
      pg.texts.push({ x: xx, y: Y(y), size, bold: !!o.bold, text: String(text), color: o.color, font: o.font });
      if (o.underline) pg.lines.push({ x1: xx, y1: Y(y) - 2, x2: xx + tw, y2: Y(y) - 2, width: 0.7 });
      if (o.strike) pg.lines.push({ x1: xx, y1: Y(y) + size * 0.3, x2: xx + tw, y2: Y(y) + size * 0.3, width: 0.8 });
      return tw;
    },
    para(x, y, width, size, text, o = {}) { const ls = wrap(text, width, size); ls.forEach((ln, i) => this.text(x, y + i * (size + 3), size, ln, o)); return ls.length * (size + 3); },
    box(x, y, w2, h2, o = {}) { if (o.fill) pg.rects.push({ x, y: Y(y + h2), w: w2, h: h2, color: o.fill }); pg.strokes.push({ x, y: Y(y + h2), w: w2, h: h2, width: o.width || 0.8, color: o.color }); },
    line(x1, y1, x2, y2, o = {}) { pg.lines.push({ x1, y1: Y(y1), x2, y2: Y(y2), width: o.width || 0.8, color: o.color, dash: o.dash }); },
    img(im, x, y, maxW, maxH) { const r = Math.min(maxW / im.w, maxH / im.h), dw = im.w * r, dh = im.h * r; pg.imgs.push({ ...im, x, y: Y(y + dh), dw, dh }); return [dw, dh]; },
    ohm(x, y, size, value, o = {}) {      // valeur suivie de Ω (police Symbol), centrée sur x
      const v = String(value || '').replace(/\s*(Ω|ohms?)\s*$/i, '').trim();
      const tw = pdfTextWidth(v, size) + (v ? 2 : 0) + size * 0.77, x0 = o.anchor === 'middle' ? x - tw / 2 : x;
      if (v) this.text(x0, y, size, v);
      pg.texts.push({ x: x0 + (v ? pdfTextWidth(v, size) + 2 : 0), y: Y(y), size, text: 'W', font: 'sym' });
    }
  };
}
function signatureAt(P, x, base, A, I, maxW = 150, maxH = 55) {   // base = ligne du mot « Signature »
  if (A.sig) { P.img(A.sig, x, base - maxH + 8, maxW, maxH); return; }
  const name = A.sigName || I.intervenant || '';
  if (name) P.text(x, base, 13, name, { bold: true, color: [0.05, 0.2, 0.5] });
}

function pageAAT(I, A) {
  const P = Page(595, 842), L = 50, R = 545, W = R - L; let y = 40;
  if (A.logo) { y = 30; const [, dh] = P.img(A.logo, L, y, 120, 55); y += dh + 18; } else y = 60;
  P.text(L, y, 15, 'ATTESTATION D’ACHÈVEMENT DE TRAVAUX'); y += 26;
  let x = L; x += P.text(x, y, 10, 'Le prestataire travaux : '); x += P.text(x, y, 10, (I.prestataire || '') + ' représenté', { bold: true }); P.text(x + 3, y, 10, 'par ' + (I.representant || '…')); y += 14;
  P.text(L, y, 10, 'Dès la signature de la présente attestation, pour les travaux ci-après définis :'); y += 22;
  x = L + P.text(L, y, 10, 'N° d’affaire : '); P.text(x, y, 10, I.affaire || '', { bold: true, underline: true }); y += 20;
  y += P.para(L, y, W, 10, 'Adresse du chantier : ' + (I.adresse || '')) + 10;
  P.text(L, y, 10, 'Consistance des travaux :', { bold: true }); y += 16;
  y += P.para(L, y, W, 9.5, I.consistance || '—') + 8;
  const bullet = (t, by) => { P.pg.rects.push({ x: L + 2, y: 842 - by - 1, w: 3.5, h: 3.5, color: [0, 0, 0] }); P.text(L + 14, by, 10, t); };
  bullet('Certifie :', y); y += 13;
  ['que les travaux lui incombant sont réalisés conformément à la commande passée.',
    'que les travaux lui incombant sont réalisés conformément aux règles de l’art.',
    'que les mises en court-circuit et (ou) à la terre qu’elle aurait été amenée à mettre en place sur l’ouvrage électrique, sont déposées, excepté pour les câbles en attente et non raccordés cf PRDE H.4.1-08 .',
    'que le contrôle de continuité électrique entre l’origine et l’extrémité de l’ouvrage a été réalisé avec un matériel approprié.',
    'que les émergences des ouvrages souterrains et aéro-souterrains ont été repérées par étiquetage et marquage dès le déroulage.',
    'que les câbles non-raccordés sont épanouis, capotés et étiquetés.'].forEach(t => { P.text(L + 28, y, 7.5, '-'); y += P.para(L + 44, y, W - 44, 7.5, t); });
  y += 6; bullet('Précise :', y); y += 13;
  const reste = I.achevement === 'reste';
  P.text(L + 28, y, 7.5, '-'); P.text(L + 44, y, 7.5, 'que les travaux ci-après restent à exécuter', { bold: true, strike: !reste }); y += 10.5;
  if (reste && I.restants) { y += P.para(L + 56, y, W - 56, 7.5, I.restants); }
  P.text(L + 28, y, 7.5, '-'); P.text(L + 44, y, 7.5, 'que les travaux sont complètement achevé', { bold: true, strike: reste }); y += 18;
  P.pg.rects.push({ x: L + 2, y: 842 - y - 1, w: 3.5, h: 3.5, color: [0, 0, 0] });
  y += P.para(L + 14, y, W - 14, 7.5, 'S’interdit de faire intervenir le personnel placé sous son autorité sur ou à proximité de cet ouvrage sans autorisation du chargé d’affaires ou du chargé d’exploitation si l’ouvrage est mis en exploitation.') + 14;
  return { P, y };
}

function drawSchema(P, y0, W, L, I, rowH) {
  const pr = schemaPrims(W, I, rowH);
  P.text(L + W / 2, y0, 9, 'SCHEMA OBLIGATOIRE', { bold: true, anchor: 'middle' });
  P.text(L + W / 2, y0 + 18, 7, '(spécifiant notamment la situation des câbles au regard des différentes possibilités listées dans le document joint)', { bold: true, anchor: 'middle' });
  const top = y0 + 28;
  if (!pr.h) { P.text(L + W / 2, top + 20, 9, 'Aucun schéma saisi', { anchor: 'middle', color: [0.7, 0, 0] }); return top + 40; }
  pr.lines.forEach(l => P.line(L + l.x1, top + l.y1, L + l.x2, top + l.y2, { width: l.w ? l.w * 0.8 : 1.3, color: l.color || [0.18, 0.46, 0.71], dash: l.dash }));
  pr.boxes.forEach(b => {
    if (b.oval) {   // boîte de jonction : ovale tracé en petits segments
      const cx0 = L + b.x + b.w / 2, cy0 = top + b.y + b.h / 2, n = 48;
      for (let i = 0; i < n; i++) { if (b.dash && i % 2) continue; const a1 = 2 * Math.PI * i / n, a2 = 2 * Math.PI * (i + 1) / n; P.line(cx0 + b.w / 2 * Math.cos(a1), cy0 + b.h / 2 * Math.sin(a1), cx0 + b.w / 2 * Math.cos(a2), cy0 + b.h / 2 * Math.sin(a2), { width: 0.8, color: [0, 0, 0] }); }
      return;
    }
    P.pg.rects.push({ x: L + b.x, y: P.h - (top + b.y + b.h), w: b.w, h: b.h, color: [1, 1, 1] });
    if (b.dash) { const x1 = L + b.x, y1 = top + b.y, x2 = x1 + b.w, y2 = y1 + b.h, o = { width: 0.8, color: [0, 0, 0], dash: [4, 3] }; P.line(x1, y1, x2, y1, o); P.line(x2, y1, x2, y2, o); P.line(x2, y2, x1, y2, o); P.line(x1, y2, x1, y1, o); }
    else P.box(L + b.x, top + b.y, b.w, b.h); });
  pr.texts.forEach(t => P.text(L + t.x, top + t.y, t.size, t.text, { anchor: t.anchor, bold: t.bold, color: t.color }));
  return top + pr.h + 10;
}

function sigBlock(P, I, A, x, y) {
  const w = 545 - x, h = 110; P.box(x, y, w, h, { width: 0.8 });
  let yy = y + 16; P.text(x + 6, yy, 9.5, 'Le représentant du prestataire intervenant:'); yy += 20;
  P.text(x + 6, yy, 9.5, I.intervenant || '', { bold: true }); yy += 13;
  P.text(x + 6, yy, 9.5, 'Le: ' + frShort(I.date)); yy += 13;
  P.text(x + 6, yy, 9.5, 'Heure: ' + (I.heure ? I.heure.replace(':', 'h') : 'h')); yy += 13;
  P.text(x + 6, yy, 9.5, 'Signature');
  signatureAt(P, x + 62, yy, A, I, w - 72, 42);
}

async function pdfAAT(I, A) {
  const first = pageAAT(I, A); const pages = [first.P];
  let P = first.P, y = first.y;
  // Tout sur une page si possible : on resserre les lignes du schéma (jusqu'à 58 pt), sinon page suivante.
  const rows = Math.max(1, layout(I).rows), room = 815 - 112 - y - 48 - 20;   // hauteur disponible pour les lignes du schéma
  let rowH = Math.max(50, Math.min(80, room / rows));
  // Si le schéma et la signature ne tiennent pas ensemble en page 1, ils passent ensemble en page 2.
  if (room / rows < 50) { P = Page(595, 842); pages.push(P); y = 50; rowH = Math.max(50, Math.min(80, (815 - 112 - 50 - 48 - 20) / rows)); }
  y = drawSchema(P, y, 495, 50, I, rowH) + 10;
  if (y + 112 > 815) { P = Page(595, 842); pages.push(P); y = 50; }                          // sinon signature en page suivante
  sigBlock(P, I, A, 300, Math.max(y, 842 - 45 - 110));
  if (pages.length > 1) pages.forEach((p, k) => p.text(545, 825, 8, `page ${k + 1} / ${pages.length}`, { anchor: 'end', color: [0.4, 0.4, 0.4] }));
  return pages.map(p => p.pg);
}

async function pdfAC(I, A) {
  const P = Page(595, 842), L = 60, R = 540;
  if (A.logo) P.img(A.logo, L, 45, 150, 75);
  let y = 210;
  P.text(297, y, 21, 'ATTESTATION DE CONTINUITE', { anchor: 'middle', underline: true }); y += 60;
  P.text(L + 10, y, 10, (I.ville || '…') + ' : ' + frLong(I.date)); y += 34;
  P.text(310, y, 10, 'Transmis par    : ' + String(I.intervenant || '').toUpperCase()); y += 58;
  P.text(297, y, 13, 'Chantier ' + (I.affaire || ''), { anchor: 'middle', bold: true, underline: true }); y += 22;
  P.text(L + 10, y, 9.5, 'Tableau de suivi :', { underline: true }); y += 28;
  const cx = [L + 15, L + 90, L + 330, R + 5], pink = [0.85, 0.35, 0.85], rh = 26;
  P.box(cx[0], y, cx[3] - cx[0], 16, { fill: [0.93, 0.93, 0.93], color: pink });
  [['Tronçon', 0], ['Type de cable', 1], ['Observations', 2]].forEach(([t, i]) => P.text((cx[i] + cx[i + 1]) / 2, y + 11.5, 8, t, { bold: true, anchor: 'middle', underline: true }));
  y += 16;
  const rows = I.troncons.filter(t => !t.exist).map(t => [`${(pt(t.de, I) || {}).rep || '?'} - ${(pt(t.vers, I) || {}).rep || '?'}`, t.cable, t.obs]);
  while (rows.length < 10) rows.push(['', '', '']);
  rows.forEach(r => {
    [0, 1, 2].forEach(i => P.box(cx[i], y, cx[i + 1] - cx[i], rh, { color: pink }));
    P.text((cx[0] + cx[1]) / 2, y + 16, 8.5, r[0], { anchor: 'middle' });
    P.text(cx[1] + 6, y + 16, 8.5, wrap(r[1] || '', cx[2] - cx[1] - 10, 8.5)[0]);
    const ob = wrap(r[2] || '', cx[3] - cx[2] - 8, 7.5).slice(0, 2); ob.forEach((ln, k) => P.text(cx[2] + 4, y + (ob.length > 1 ? 11 : 16) + k * 9, 7.5, ln));
    y += rh;
  });
  y += 14;
  P.box(cx[0] - 2, y, cx[2] - cx[0] + 2, 20, { fill: [0.82, 0.82, 0.82] }); P.box(cx[2], y, cx[3] - cx[2], 20);
  P.text((cx[0] + cx[2]) / 2, y + 14, 11, 'Résultat Continuité', { bold: true, anchor: 'middle' });
  P.text((cx[2] + cx[3]) / 2, y + 14, 11, I.continuite || 'OK', { bold: true, anchor: 'middle' });
  y += 70;
  P.text(L + 10, y + 20, 10, 'Signature :'); signatureAt(P, L + 80, y + 20, A, I, 160, 60);
  return [P.pg];
}

async function pdfFT(I, A) {
  const P = Page(842, 595), L = 50;
  if (A.logo) P.img(A.logo, 640, 30, 120, 55);
  P.box(190, 70, 200, 16); P.text(290, 81.5, 8.5, 'TABLEAU DES TERRES', { anchor: 'middle' });
  P.box(L, 160, 300, 15); P.text(L + 3, 171, 8.5, "Numéro d'affaires :  " + (I.affaire || ''));
  P.box(L + 300, 160, 365, 15); P.text(L + 303, 171, 8.5, ('Libellé du chantier : ' + (I.libelle || '')).slice(0, 95));
  P.box(L, 190, 300, 15); P.text(L + 3, 201, 8.5, 'Nom : ' + (I.representant || I.intervenant || '').replace(/^M\.\s*/, ''));
  P.box(L, 220, 300, 15); P.text(L + 3, 231, 8.5, frDate(I.date));
  const cx = [L, L + 150, L + 370, L + 740]; let y = 268;
  P.box(cx[0], y, cx[3] - cx[0], 15, { width: 1.2 });
  ['Repére', 'Mesures  Deconnectées', 'Mesures  connectées'].forEach((t, i) => { if (i) P.line(cx[i], y, cx[i], y + 15); P.text((cx[i] + cx[i + 1]) / 2, y + 11, 8.5, t, { anchor: 'middle' }); });
  y += 15;
  const rows = I.terres.filter(t => t.rep || t.dec || t.con).slice();
  while (rows.length < 5) rows.push({ rep: '', dec: '', con: '' });
  rows.forEach(r => {
    P.box(cx[0], y, cx[3] - cx[0], 15); [1, 2].forEach(i => P.line(cx[i], y, cx[i], y + 15));
    P.text((cx[0] + cx[1]) / 2, y + 11, 8.5, r.rep, { anchor: 'middle' });
    P.ohm((cx[1] + cx[2]) / 2, y + 11, 8.5, r.dec, { anchor: 'middle' });
    P.ohm((cx[2] + cx[3]) / 2, y + 11, 8.5, r.con, { anchor: 'middle' });
    y += 15;
  });
  P.text(L + 5, 455, 8.5, 'Signature :'); signatureAt(P, L + 70, 455, A, I, 140, 55);
  return [P.pg];
}

async function makePages(I) {
  const A = await assets();
  return [
    { key: 'AAT', label: 'Attestation d’achèvement', pages: await pdfAAT(I, A) },
    { key: 'AC', label: 'Attestation de continuité', pages: await pdfAC(I, A) },
    { key: 'FT', label: 'Tableau des terres', pages: await pdfFT(I, A) }
  ];
}
async function makeFiles(rec) {
  const b = fileBase(rec.info);
  return (await makePages(rec.info)).map(d => ({ name: `${d.key}_${b}.pdf`, label: d.label, blob: buildPdf(d.pages) }));
}

// ---------- aperçu fidèle des documents (mêmes pages que le PDF, dessinées en SVG) ----------
function pageToSvg(pg) {
  const [w, h] = pg.size || [595, 842], c = v => v ? `rgb(${v.map(x => Math.round(x * 255)).join(',')})` : '#000';
  let o = `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" style="background:#fff" font-family="Helvetica, Arial, sans-serif">`;
  (pg.rects || []).forEach(r => { o += `<rect x="${r.x}" y="${h - r.y - r.h}" width="${r.w}" height="${r.h}" fill="${c(r.color || [0.9, 0.9, 0.9])}"/>`; });
  (pg.imgs || []).forEach(im => { if (im.src) o += `<image href="${esc(im.src)}" x="${im.x}" y="${h - im.y - im.dh}" width="${im.dw}" height="${im.dh}" preserveAspectRatio="none"/>`; });
  (pg.strokes || []).forEach(r => { o += `<rect x="${r.x}" y="${h - r.y - r.h}" width="${r.w}" height="${r.h}" fill="none" stroke="${c(r.color)}" stroke-width="${r.width || 0.8}"/>`; });
  (pg.lines || []).forEach(l => { o += `<line x1="${l.x1}" y1="${h - l.y1}" x2="${l.x2}" y2="${h - l.y2}" stroke="${c(l.color)}" stroke-width="${l.width || 0.8}"${l.dash ? ` stroke-dasharray="${l.dash.join(' ')}"` : ''}/>`; });
  pg.texts.forEach(t => {
    const txt = t.font === 'sym' ? String(t.text).replace(/W/g, 'Ω') : t.text;
    o += `<text x="${t.x}" y="${h - t.y}" font-size="${t.size}" fill="${c(t.color)}"${t.bold ? ' font-weight="bold"' : ''} xml:space="preserve">${esc(txt)}</text>`;
  });
  return o + '</svg>';
}
let previewDocs = null;
async function openPreview(info, title) {
  const I = JSON.parse(JSON.stringify(info));
  if (!I.consManual) I.consistance = consistanceAuto(I);
  previewDocs = await makePages(I);
  $('pvTitle').textContent = title;
  $('pvTabs').innerHTML = previewDocs.map((d, k) => `<button type="button" data-k="${k}" aria-pressed="${k === 0}">${esc(d.label)}</button>`).join('');
  showDoc(0);
  $('preview').hidden = false; document.body.style.overflow = 'hidden'; $('pvClose').focus();
}
function showDoc(k) {
  document.querySelectorAll('#pvTabs button').forEach(b => b.setAttribute('aria-pressed', Number(b.dataset.k) === k));
  const d = previewDocs[k];
  $('pvPages').innerHTML = d.pages.map((pg, i) => `<div class="pv-page${(pg.size || [595])[0] > 600 ? ' land' : ''}">${pageToSvg(pg)}</div>` + (d.pages.length > 1 ? `<div class="pv-num">page ${i + 1} / ${d.pages.length}</div>` : '')).join('');
}
function closePreview() { $('preview').hidden = true; document.body.style.overflow = ''; }

function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
function blobToDataUrl(b) { return new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); }); }

// ---------- stockage ----------
function openDb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('ensio-ro', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('remises', { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
function store(mode) { return db.transaction('remises', mode).objectStore('remises'); }
function reqP(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
const dbPut = rec => reqP(store('readwrite').put(rec));
const dbGet = id => reqP(store('readonly').get(id));
const dbAll = () => reqP(store('readonly').getAll());
const dbDel = id => reqP(store('readwrite').delete(id));

function clearForm() { S = blank(); editId = null; try { localStorage.removeItem(DRAFT_KEY); } catch (e) { /* rien */ } renderAll(); }

$('save').addEventListener('click', async () => {
  if (!S.affaire.trim()) return msg('msg1', 'Indique le N° d’affaire.', true);
  const email = (S.email || '').trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return msg('msg1', 'L’adresse e-mail du destinataire n’est pas valide.', true);
  const bad = S.troncons.filter(t => !pt(t.de) || !pt(t.vers)).length;
  if (bad) return msg('msg1', `${bad} câble(s) n’ont pas leurs deux points choisis (section 2).`, true);
  if (!S.consManual) S.consistance = consistanceAuto();
  const old = editId ? await dbGet(editId) : null;
  const rec = { id: editId || 'r' + Date.now() + uid(), info: JSON.parse(JSON.stringify(S)), status: email ? 'pending' : 'local',
    createdAt: old ? old.createdAt : new Date().toISOString(), sentAt: '', error: '' };
  await dbPut(rec);
  writeJSON(PREF_KEY, { ...prefs(), prestataire: S.prestataire, representant: S.representant, intervenant: S.intervenant, ville: S.ville, email: S.email });
  const warn = S.troncons.length ? '' : ' Attention : aucun câble au schéma, alors qu’il est obligatoire.';
  const was = !!editId; clearForm();
  msg('msg1', (was ? 'Remise d’ouvrage mise à jour.' : 'Remise d’ouvrage enregistrée.') + (email ? ' Les 3 fichiers partent dès que le réseau le permet.' : ' Télécharge les fichiers dans la liste ci-dessous.') + warn, !!warn);
  await renderList(); syncAll(); $('list').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('reset').addEventListener('click', () => {
  if ((S.affaire || S.points.length) && !confirm('Vider le formulaire ? Ce qui n’a pas été enregistré sera perdu.')) return;
  clearForm(); msg('msg1', 'Formulaire vidé.'); window.scrollTo(0, 0);
});

async function syncAll() {
  if (syncing || !db) return;
  const pend = (await dbAll()).filter(r => r.status === 'pending');
  if (!pend.length) return renderList();
  if (!navigator.onLine) { setNet(); return renderList(); }
  const url = (localStorage.getItem(URL_KEY) || '').trim();
  if (!url) { msg('msg2', 'Adresse d’envoi non configurée : ouvre « Réglages ».', true); return renderList(); }
  syncing = true; msg('msg2', 'Envoi en cours…');
  for (const rec of pend) {
    try {
      const files = await makeFiles(rec), att = [];
      for (const f of files) att.push({ fileName: f.name, pdfBase64: (await blobToDataUrl(f.blob)).split(',')[1] });
      const I = rec.info;
      await fetch(url, { method: 'POST', mode: 'no-cors', body: JSON.stringify({
        id: rec.id, fileName: att[0].fileName, pdfBase64: att[0].pdfBase64, attachments: att,
        meta: { titre: 'Remise d’ouvrage', client: 'Enedis', email: I.email, chantier: I.libelle, ref: I.affaire, adresse: I.adresse,
          date: frDate(I.date), obs: 'Attestation d’achèvement, attestation de continuité et tableau des terres.', nbPhotos: 0, createdAt: rec.createdAt }
      }) });
      rec.status = 'sent'; rec.sentAt = new Date().toISOString(); rec.error = '';
    } catch (e) { rec.error = 'Échec, nouvel essai automatique : ' + e.message; }
    await dbPut(rec);
  }
  syncing = false; msg('msg2', ''); renderList();
}

async function renderList() {
  if (!db) return;
  const list = $('list'); list.innerHTML = '';
  const all = (await dbAll()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const pend = all.filter(r => r.status === 'pending').length;
  $('pending').textContent = pend ? `${pend} remise(s) d’ouvrage en attente d'envoi` : (all.length ? `${all.length} remise(s) d’ouvrage enregistrée(s)` : 'Aucune remise d’ouvrage pour l’instant');
  const mk = (label, fn, cls = 'small') => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ' + cls; b.textContent = label; b.onclick = fn; return b; };
  all.forEach(rec => {
    const I = rec.info, d = document.createElement('div'); d.className = 'item';
    const h = document.createElement('strong'); h.textContent = `${I.affaire} — ${I.libelle || I.adresse || 'sans libellé'}`;
    const s = document.createElement('div'); s.className = 'small-txt';
    const st = rec.status === 'sent' ? `envoyée le ${new Date(rec.sentAt).toLocaleString('fr-FR')}` : rec.status === 'pending' ? 'en attente d’envoi' : 'non envoyée (pas de destinataire)';
    s.textContent = `${frDate(I.date)} · ${I.points.length} point(s), ${I.troncons.length} câble(s) · ${st}` + (rec.error ? ` · ${rec.error}` : '');
    const row = document.createElement('div');
    const one = k => async () => { const f = (await makeFiles(rec))[k]; download(f.blob, f.name); };
    row.append(mk('Aperçu', () => openPreview(I, `Aperçu – ${I.affaire}`), 'small fill'), mk('Achèvement', one(0)), mk('Continuité', one(1)), mk('Terres', one(2)),
      mk('Les 3', async () => { const fs = await makeFiles(rec); for (const f of fs) { download(f.blob, f.name); await new Promise(r => setTimeout(r, 700)); } }),
      mk('Modifier', () => { S = Object.assign(blank(), JSON.parse(JSON.stringify(I))); editId = rec.id; saveDraft(); renderAll(); msg('msg1', ''); window.scrollTo(0, 0); }));
    if (rec.status === 'pending') row.append(mk('Envoyer', syncAll));
    row.append(mk('Supprimer', async () => {
      if (!confirm('Supprimer définitivement cette remise d’ouvrage ?')) return;
      await dbDel(rec.id); if (editId === rec.id) clearForm(); renderList();
    }, 'small danger'));
    d.append(h, s, row); list.appendChild(d);
  });
}
$('syncNow').addEventListener('click', syncAll);
$('btnPreview').addEventListener('click', () => {
  if (!S.affaire.trim() && !S.points.length) return msg('msg1', 'Remplis au moins le N° d’affaire ou le schéma pour voir l’aperçu.', true);
  openPreview(S, 'Aperçu avant enregistrement');
});
$('pvClose').addEventListener('click', closePreview);
$('pvTabs').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) showDoc(Number(b.dataset.k)); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('preview').hidden) closePreview(); });
$('goSchema').addEventListener('click', () => $('schema').scrollIntoView({ behavior: 'smooth', block: 'center' }));

function setNet() { const el = $('net'); el.className = navigator.onLine ? '' : 'off'; el.textContent = navigator.onLine ? 'En ligne' : 'Hors ligne : les fichiers partiront au retour du réseau'; }
window.addEventListener('online', () => { setNet(); syncAll(); });
window.addEventListener('offline', setNet);
setInterval(() => { if (navigator.onLine) syncAll(); }, 60000);

// ---------- démarrage ----------
(async function () {
  if (typeof pdfTextWidth !== 'function' || typeof buildPdf !== 'function') {   // pdf.js ancien ou absent sur le serveur
    document.querySelector('main').insertAdjacentHTML('afterbegin', '<div class="edit-banner" style="background:#fde2e1;border-color:#e08b85;color:#8a1c14">Le fichier <b>pdf.js</b> du site n’est pas à jour : le schéma, l’aperçu et les PDF ne peuvent pas fonctionner. Redépose le fichier pdf.js du dossier site-ensio sur GitHub.</div>');
    return;
  }
  const d = readJSON(DRAFT_KEY);
  S = d && d.S ? Object.assign(blank(), d.S) : blank();
  editId = d && d.editId || null;
  bind(); bindSettings(); renderSettings(); setNet(); renderAll();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  try {
    db = await openDb();
    if (editId && !(await dbGet(editId))) { editId = null; renderAll(); }
    if (d && d.S && (d.S.affaire || (d.S.points || []).length)) msg('msg1', 'Saisie en cours reprise là où tu l’avais laissée.');
    await renderList(); syncAll();
  } catch (e) { msg('msg1', 'Stockage indisponible : les remises d’ouvrage ne pourront pas être enregistrées.', true); }
})();
