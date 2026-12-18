// OTST – ENSIO SUD : formulaire + PDF reprenant la mise en page du modèle Excel.
const TYPES_T = ['BP', 'MODP', 'RACS', 'RACI', 'MODT', 'MODS', 'RACC'];
const IPS = ['2,1 : aérien', '4,0 : sout', '2,0 : réseau nu'];
const TERRASSEMENT = ['Pas de terrassement', 'VST', 'ENSIO SUD', 'MBT'];
const PREVOIR = ['Nacelle', 'Autre'];
const DESCRIPTIONS = ['Raccordement REMBT', 'Raccordement GFC', 'Raccordement Torsadé', 'Boîte Sout'];
const TOP = "TOP à réaliser pour analyser l'environnement, risques routiers et électriques";
const RISQUES = [
  ['Général', TOP], ['BP', 'BP : ' + TOP], ['RACS Liaison privative', 'RACS Liaison privative : Voir commande travaux + ' + TOP],
  ['RACS', 'RACS : Voir étude + ' + TOP], ['MODT', 'MODT : Voir étude + ' + TOP], ['MODS', 'MODS : Voir étude ' + TOP],
  ['RACC', 'RACC : Voir étude ' + TOP], ['MODP', 'MODP : Voir étude ' + TOP], ['RACI', 'RACI : Voir étude + ' + TOP]
];
const PREF = 'ensio-otst-prefs';
const prefs = () => readJSON(PREF) || {};

function blankOTST() {
  const p = prefs();
  return { date: today(), dlr: '', service: p.service || 'SERVICE GC - RESEAU', dossier: '', nom: '', adresse: '', commune: '', precisions: '',
    types: [], ips: '', atst: '', terrassement: '', infos: '', prevoir: [], prevoirAutre: '', suivi: '',
    risques: TOP, risquesManual: false, posteOn: false, poste: '', departOn: false, depart: '',
    donneur: p.donneur || '', conducteur: p.conducteur || '', charges: [], monteurs: [],
    description: [], descAutre: '', dispoOn: false, dispo: '', modifSchema: 'NON', email: p.email || '' };
}
function riskFor(types) {
  const t = TYPES_T.find(x => types.includes(x));
  return t ? RISQUES.find(r => r[0] === t)[1] : TOP;
}

// ---------- noms mémorisés (chargés de travaux / monteurs) ----------
function knownNames(kind, s) {
  const base = prefs()[kind] || [];
  return [...new Set([...base, ...(s[kind] || [])])];
}
function rememberName(kind, name) { const p = prefs(); p[kind] = [...new Set([...(p[kind] || []), name])]; writeJSON(PREF, p); }
function forgetName(kind, name) { const p = prefs(); p[kind] = (p[kind] || []).filter(n => n !== name); writeJSON(PREF, p); }
function renderNames(s) {
  [['charges', 'chargesBox'], ['monteurs', 'monteursBox']].forEach(([kind, box]) => {
    const names = knownNames(kind, s);
    $(box).innerHTML = names.map(n => `<span class="name${s[kind].includes(n) ? '' : ' off'}"><button type="button" class="tg" data-kind="${kind}" data-n="${esc(n)}" aria-pressed="${s[kind].includes(n)}">${s[kind].includes(n) ? '☑' : '☐'} ${esc(n)}</button><button type="button" data-forget="${kind}" data-n="${esc(n)}" aria-label="Retirer ${esc(n)} de la liste">×</button></span>`).join('')
      || '<span class="hint" style="margin:0">Aucun nom pour l’instant.</span>';
  });
}
function renderOTST(s) { renderNames(s); $('risques').value = s.risques; }

// ---------- PDF ----------
async function pagesOTST(s) {
  const logo = await logoInfo(), P = Page(595, 842), L = 32, R = 563, C1 = 157, C2 = 290, C3 = 415;
  const red = [0.85, 0.1, 0.1], blue = [0.3, 0.55, 0.85], gray = [0.85, 0.85, 0.85], lblue = [0.73, 0.8, 0.9], yellow = [1, 1, 0], dark = [0.45, 0.45, 0.45];
  const fit = (t, w, size, bold) => { let z = size; while (z > 5.5 && pdfTextWidth(t, z, bold) > w) z -= 0.5; return z; };
  const ctext = (x1, x2, y, size, t, o = {}) => P.text((x1 + x2) / 2, y, fit(String(t || ''), x2 - x1 - 6, size, o.bold), String(t || ''), { ...o, anchor: 'middle' });
  let y = 40;
  // en-tête
  P.box(L, y, C1 - L, 21); P.box(L, y + 21, C1 - L, 21); ctext(L, C1, y + 14, 9, 'Date intervention', { color: red, underline: true }); ctext(L, C1, y + 35, 9, frDate(s.date));
  P.box(C1, y, C3 - C1, 42, { fill: gray }); ctext(C1, C3, y + 20, 15, 'OTST - ENSIO SUD', { bold: true, color: dark }); ctext(C1, C3, y + 36, 9, s.service, { bold: true, color: blue });
  P.box(C3, y, R - C3, 21); P.box(C3, y + 21, R - C3, 21); ctext(C3, R, y + 14, 9, 'D.L.R.', { color: red, underline: true }); ctext(C3, R, y + 35, 9, s.dlr);
  y += 56;
  [['N° DOSSIER', s.dossier], ['NOM DOSSIER', s.nom], ['ADRESSE', s.adresse], ['COMMUNE', s.commune]].forEach(([l, v]) => {
    P.box(L, y, C1 - L, 15); P.box(C1, y, R - C1, 15); ctext(L, C1, y + 11, 8.5, l, { underline: true }); ctext(C1, R, y + 11, 8.5, v); y += 15;
  });
  P.box(L, y, R - L, 29); P.para(L + 6, y + 12, R - L - 12, 8.5, s.precisions, { lh: 10 }); y += 35;
  // types / IPS / ATST
  const h3 = 84; P.box(L, y, C1 - L, h3); P.box(C1, y, C2 - C1, h3); P.box(C2, y, R - C2, h3);
  P.text(L + 22, y + 10, 8.5, 'Types travaux :', { bold: true, underline: true });
  const pos = { BP: [0, 0], MODP: [1, 0], RACS: [0, 1], RACI: [1, 1], MODT: [0, 2], MODS: [0, 3], RACC: [0, 4] };
  TYPES_T.forEach(t => { const [c, r] = pos[t], x = L + 3 + c * 62, yy = y + 16 + r * 14; P.check(x, yy, s.types.includes(t), 7); P.text(x + 14, yy + 7, 8.5, t); });
  P.box(C1, y, C2 - C1, 12); ctext(C1, C2, y + 9, 8.5, 'IPS/ITST', { bold: true });
  IPS.forEach((t, i) => { const yy = y + 12 + i * 14; if (s.ips === t) P.box(C1, yy, 71, 14, { fill: yellow, width: 0 }); P.box(C1, yy, 71, 14); P.text(C1 + 2, yy + 10, 7, t); });
  P.box(C1 + 71, y + 12, C2 - C1 - 71, 56);
  if (s.terrassement) { const ls = wrapT(s.terrassement, C2 - C1 - 76, 7); ls.slice(0, 4).forEach((ln, k) => P.text(C1 + 74, y + 22 + k * 9, 7, ln)); }
  P.box(C2, y, R - C2, 12); ctext(C2, R, y + 9, 8.5, 'ATST n° : ' + (s.atst || ''), { bold: true });
  y += h3 + 12;
  // informations importantes
  const infoL = wrapT(s.infos, R - L - 12, 8.5), hi = Math.max(76, 34 + infoL.length * 11);
  P.box(L, y, R - L, hi, { fill: lblue }); P.box(L, y, R - L, 16); P.text(L + 2, y + 12, 9, 'Informations importantes :', { bold: true, underline: true });
  infoL.forEach((ln, k) => P.text(L + 6, y + 28 + k * 11, 8.5, ln));
  const py = y + hi - 7; P.text(L + 2, py, 8, 'Prévoir :');
  P.check(L + 75, py - 7, s.prevoir.includes('Nacelle'), 7); P.text(L + 90, py, 8, 'Nacelle');
  P.check(L + 175, py - 7, s.prevoir.includes('Autre'), 7); P.text(L + 190, py, 8, 'Autre' + (s.prevoirAutre ? ' : ' + s.prevoirAutre : ''));
  y += hi + 4;
  // suivi
  const suiL = wrapT(s.suivi, R - L - 12, 8.5), hs = Math.max(52, 22 + suiL.length * 11);
  P.box(L, y, R - L, hs); P.text(L + 2, y + 12, 9, 'Suivi du dossier :', { bold: true, underline: true }); suiL.forEach((ln, k) => P.text(L + 6, y + 26 + k * 11, 8.5, ln));
  y += hs + 16;
  // analyse des risques
  const riL = wrapT(s.risques, R - L - 24, 8.5), hr = Math.max(43, 22 + riL.length * 11);
  P.box(L, y, R - L, hr); P.text(L + 2, y + 11, 9, 'Analyse des risques :', { bold: true, underline: true }); riL.forEach((ln, k) => P.text(L + 12, y + 29 + k * 11, 8.5, ln));
  y += hr + 5;
  // installations
  P.box(L, y, R - L, 33); P.text(L + 2, y + 11, 9, 'Installations concernées par les travaux :', { bold: true, underline: true });
  P.check(L + 2, y + 18, s.posteOn, 7); P.text(L + 16, y + 25, 8.5, 'Poste HTA/BT : ' + (s.poste || ''));
  P.check(C2 + 4, y + 18, s.departOn, 7); P.text(C2 + 18, y + 25, 8.5, 'Départ BT n° : ' + (s.depart || ''));
  y += 37;
  // bloc bas : donneur d'ordre / description / conséquences | conducteur + chargés | monteurs
  const desc = [...DESCRIPTIONS.map(d => [d, s.description.includes(d)]), ...(s.descAutre ? [[s.descAutre, true]] : [])];
  const nRows = Math.max(8, s.charges.length + 2, s.monteurs.length + 2);
  const hb = Math.max(166, 52 + nRows * 13 + 4, 50 + desc.length * 13 + 66);
  P.box(L, y, R - L, hb, { fill: gray, width: 0 });
  P.box(L, y, C2 - L, hb); P.box(C2, y, C3 - C2, hb); P.box(C3, y, R - C3, hb);
  ctext(L, C2, y + 11, 8.5, "Donneur d'ordre et émetteur du document :", { bold: true, underline: true }); ctext(L, C2, y + 29, 8.5, s.donneur);
  P.line(L, y + 34, C2, y + 34);
  P.text(L + 2, y + 44, 8.5, 'Description des travaux à réaliser :', { bold: true, underline: true });
  let dy = y + 50; desc.forEach(([d, on]) => { P.check(L + 2, dy, on, 7); ctext(L + 12, C2, dy + 7, 8, d); dy += 13; });
  dy += 4; P.line(L + 50, dy, C2 - 2, dy); ctext(L, C2, dy + 13, 8.5, 'Conséquence des travaux :', { bold: true, underline: true });
  dy += 20; P.check(L + 2, dy, s.dispoOn, 7); P.text(L + 16, dy + 7, 8, 'Dispositions particulières :' + (s.dispo ? ' ' + s.dispo : ''));
  dy += 24; P.check(L + 2, dy, s.modifSchema === 'OUI', 7); P.text(L + 16, dy + 7, 8, "Modification du schéma d'exploitation : " + (s.modifSchema || 'OUI/NON'));
  ctext(C2, C3, y + 11, 8.5, 'Conducteur de travaux :', { bold: true, underline: true }); P.box(C2, y, C3 - C2, 34, { width: 0.7 });
  ctext(C2, C3, y + 29, 8.5, s.conducteur);
  ctext(C2, C3, y + 46, 8.5, 'Chargé de travaux :', { bold: true, underline: true });
  ctext(C3, R, y + 46, 8.5, 'Monteur :', { bold: true, underline: true });
  const names = (x1, x2, list) => { for (let i = 0; i < nRows; i++) { const yy = y + 52 + i * 13, n = list[i]; P.check(x1 + 2, yy, !!n, 7); if (n) P.text(x1 + 14, yy + 7, fit(n, x2 - x1 - 16, 8), n, { color: [0.05, 0.25, 0.8], underline: true }); } };
  names(C2, C3, s.charges); names(C3, R, s.monteurs);
  y += hb + 2;
  // logo
  const hl = Math.min(54, 830 - y);
  if (hl > 20) { P.box(L, y, R - L, hl); if (logo) P.img(logo, (L + R) / 2, y + 6, 110, hl - 12, 'middle'); }
  return [P.pg];
}

// ---------- module ----------
const M = setupModule({
  db: 'ensio-otst', store: 'otst', draftKey: 'ensio-otst-brouillon', label: { un: 'un OTST' },
  blank: blankOTST,
  validate: s => (!s.dossier.trim() && !s.nom.trim()) ? 'Indique au moins le N° ou le nom du dossier.' : '',
  title: s => `OTST ${s.dossier || 'sans N°'} — ${s.nom || s.adresse || ''}`,
  sub: s => `${frDate(s.date)} · ${s.types.join(', ') || 'type non coché'}${s.atst ? ' · ATST ' + s.atst : ''}`,
  fileName: s => 'OTST_' + safeName(s.dossier || s.nom),
  pages: pagesOTST,
  render: renderOTST,
  onField: (s, f) => { if (f === 'types' && !s.risquesManual) { s.risques = riskFor(s.types); $('risques').value = s.risques; } },
  onSaved: s => { const p = prefs(); Object.assign(p, { service: s.service, donneur: s.donneur, conducteur: s.conducteur, email: s.email }); writeJSON(PREF, p); },
  emailMeta: s => ({ titre: 'OTST', client: 'Enedis', chantier: s.nom, ref: s.dossier, adresse: [s.adresse, s.commune].filter(Boolean).join(' '), date: frDate(s.date), obs: s.types.join(', ') })
});

const chips = (id, list) => { $(id).innerHTML = list.map(t => `<button type="button" class="chip" data-v="${esc(t)}">${esc(t)}</button>`).join(''); };
chips('typesBox', TYPES_T); chips('ipsBox', IPS); chips('terBox', TERRASSEMENT); chips('prevBox', PREVOIR); chips('descBox', DESCRIPTIONS); chips('modBox', ['OUI', 'NON']);
$('riskPick').innerHTML = '<option value="">— choisir un texte type —</option>' + RISQUES.map((r, i) => `<option value="${i}">${esc(r[0])}</option>`).join('');
$('riskPick').addEventListener('change', () => { const r = RISQUES[$('riskPick').value]; if (!r) return; M.S.risques = r[1]; M.S.risquesManual = true; $('risques').value = r[1]; $('riskPick').value = ''; M.saveDraft(); });
$('risques').addEventListener('input', () => { M.S.risques = $('risques').value; M.S.risquesManual = true; M.saveDraft(); });
document.querySelector('main').addEventListener('click', e => {
  const t = e.target.closest('.tg');
  if (t) { const k = t.dataset.kind, n = t.dataset.n, a = M.S[k], i = a.indexOf(n); if (i >= 0) a.splice(i, 1); else a.push(n); renderNames(M.S); M.saveDraft(); return; }
  const f = e.target.closest('[data-forget]');
  if (f) { const k = f.dataset.forget, n = f.dataset.n; forgetName(k, n); M.S[k] = M.S[k].filter(x => x !== n); renderNames(M.S); M.saveDraft(); }
});
const addName = (kind, input) => { const n = $(input).value.trim().replace(/\s+/g, ' '); if (!n) return; rememberName(kind, n); if (!M.S[kind].includes(n)) M.S[kind].push(n); $(input).value = ''; renderNames(M.S); M.saveDraft(); };
$('addCharge').addEventListener('click', () => addName('charges', 'newCharge'));
$('addMonteur').addEventListener('click', () => addName('monteurs', 'newMonteur'));
$('newCharge').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addName('charges', 'newCharge'); } });
$('newMonteur').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addName('monteurs', 'newMonteur'); } });
M.start();
