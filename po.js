// Processus opératoire TST : formulaire + PDF reprenant la mise en page du modèle Excel.
const PHASES_REMBT = [
  ['Aménagement du chantier. Point zéro', 'HT'], ["Mise en vigueur de l'ATST.", 'HT'], ['Identification du câble', 'HT'],
  ['Vérification de la continuité', 'HT'], ["Mise en place de l'équipement TST", 'HT'], ['Pose des modules', 'TST'],
  ['Raccordement du câble BT dans la REMBT', 'TST'], ['Contrôle des tensions', 'TST'], ["Restitution de l'ATST.", 'HT'], ['Repli du chantier', 'HT']
];
const TYPES_TST = ['Raccordement dans une REMBT', 'Raccordement GFC', 'Raccordement torsadé', 'Raccordement boîte souterraine'];
const PREF = 'ensio-po-prefs';

function blankPO() {
  return { dossier: '', date: today(), nom: '', adresse: '', commune: '', tel: (readJSON(PREF) || {}).tel || '', gps: '', libelle: '',
    typeTst: 'Raccordement dans une REMBT', phases: PHASES_REMBT.map(([label, mode]) => ({ label, mode })), commentaires: '', email: (readJSON(PREF) || {}).email || '' };
}

function renderPhases(s) {
  $('phases').innerHTML = s.phases.map((p, i) => `
    <div class="phase" data-i="${i}">
      <input data-pl value="${esc(p.label)}" aria-label="Phase ${i + 1}">
      <div class="seg"><button type="button" data-mode="TST" aria-pressed="${p.mode === 'TST'}">Phase TST</button><button type="button" data-mode="HT" aria-pressed="${p.mode === 'HT'}">Hors tension</button></div>
      <div class="tools"><button type="button" data-mv="-1" aria-label="Monter">▲</button><button type="button" data-mv="1" aria-label="Descendre">▼</button><button type="button" class="del" data-del aria-label="Supprimer la phase">×</button></div>
    </div>`).join('') || '<div class="hint">Aucune phase.</div>';
}
function gpsLink(v) {
  const t = String(v || '').trim(); if (!t) return '';
  if (/^https?:\/\//i.test(t)) return t;
  const m = t.match(/(-?\d+(?:[.,]\d+)?)\s*[,; ]\s*(-?\d+(?:[.,]\d+)?)/);
  return m ? `https://maps.google.com/?q=${m[1].replace(',', '.')},${m[2].replace(',', '.')}` : '';
}
function renderGps(s) { const l = gpsLink(s.gps); $('openGps').hidden = !l; if (l) $('openGps').href = l; }

// ---------- PDF ----------
async function pagesPO(s) {
  const logo = await logoInfo(), L = 50, R = 545, gray = [0.85, 0.85, 0.85], blue = [0.05, 0.42, 0.78];
  const pages = []; let P, y;
  const newPage = () => { P = Page(595, 842); pages.push(P); y = 45; };
  newPage();
  // en-tête : logo | titre | date
  P.box(L, y, 120, 62); P.box(L + 120, y, 245, 62, { fill: gray }); P.box(L + 365, y, R - L - 365, 62);
  if (logo) P.img(logo, L + 60, y + 9, 100, 44, 'middle');
  P.text(L + 242, y + 35, 10, 'PROCESSUS OPERATOIRE', { bold: true, anchor: 'middle' });
  if (s.date) P.text(L + 430, y + 35, 9, 'Le ' + frDate(s.date), { anchor: 'middle' });
  y += 76;
  const row = (label, value, h = 14, o = {}) => {
    P.box(L, y, 180, h, { fill: gray }); P.box(L + 180, y, R - L - 180, h);
    P.text(L + 90, y + h / 2 + 3, 8, label, { bold: true, anchor: 'middle' });
    let size = o.size || 8; const v = String(value || '');
    while (size > 5.5 && pdfTextWidth(v, size, o.bold) > R - L - 188) size -= 0.5;
    P.text(L + 180 + (R - L - 180) / 2, y + h / 2 + 3, size, v, { anchor: 'middle', bold: o.bold, color: o.color, underline: o.underline });
    y += h;
  };
  row('Dossier N°', s.dossier); row('Nom Dossier', s.nom); row('Adresse', s.adresse); row('Commune', s.commune);
  row('Téléphone', s.tel); row('Point GPS', gpsLink(s.gps) || s.gps, 14, { color: blue, underline: !!gpsLink(s.gps) });
  y += 14;
  row('LIBELLE DU CHANTIER', s.libelle || s.nom, 26); row('TYPE DE CHANTIER TST', s.typeTst, 26, { bold: true, color: blue });
  y += 14;
  P.box(L, y, 180, 40, { fill: gray }); P.box(L + 180, y, R - L - 180, 40);
  P.text(L + 90, y + 23, 8, 'PROCESSUS OPERATOIRE TST', { bold: true, anchor: 'middle' }); y += 54;
  const cx = [L, L + 62, L + 124, R];
  const head = () => {
    [0, 1, 2].forEach(i => P.box(cx[i], y, cx[i + 1] - cx[i], 40, { fill: gray }));
    P.text((cx[0] + cx[1]) / 2, y + 23, 7.5, 'Phase TST', { bold: true, anchor: 'middle' });
    P.text((cx[1] + cx[2]) / 2, y + 19, 7.5, 'Phase Hors', { bold: true, anchor: 'middle' }); P.text((cx[1] + cx[2]) / 2, y + 28, 7.5, 'Tension', { bold: true, anchor: 'middle' });
    P.text((cx[2] + cx[3]) / 2, y + 23, 7.5, 'PHASE DE TRAVAIL', { bold: true, anchor: 'middle' });
    y += 40;
  };
  head();
  s.phases.forEach(p => {
    const lines = wrapT(p.label, cx[3] - cx[2] - 8, 8).slice(0, 3), h = Math.max(28, lines.length * 10 + 10);
    if (y + h > 800) { newPage(); head(); }
    [0, 1, 2].forEach(i => P.box(cx[i], y, cx[i + 1] - cx[i], h));
    const col = p.mode === 'TST' ? 0 : 1;
    P.text((cx[col] + cx[col + 1]) / 2, y + h / 2 + 3.5, 9, 'X', { bold: true, anchor: 'middle' });
    lines.forEach((ln, k) => P.text(cx[2] + 4, y + h / 2 + 3 - (lines.length - 1) * 5 + k * 10, 8, ln));
    y += h;
  });
  y += 18;
  const com = wrapT(s.commentaires || '', R - L - 12, 8.5), ch = Math.max(26, com.length * 11.5 + 10);
  if (y + 30 + ch > 810) { newPage(); }
  P.box(L, y, R - L, 30, { fill: gray }); P.text((L + R) / 2, y + 18, 8, 'COMMENTAIRES', { bold: true, anchor: 'middle' }); y += 30;
  P.box(L, y, R - L, ch); com.forEach((ln, k) => P.text(L + 6, y + 15 + k * 11.5, 8.5, ln));
  if (pages.length > 1) pages.forEach((p, k) => p.text(R, 828, 7.5, `page ${k + 1} / ${pages.length}`, { anchor: 'end', color: [0.4, 0.4, 0.4] }));
  return pages.map(p => p.pg);
}

// ---------- module ----------
const M = setupModule({
  db: 'ensio-po', store: 'processus', draftKey: 'ensio-po-brouillon', label: { un: 'un processus opératoire' },
  blank: blankPO,
  validate: s => (!s.dossier.trim() && !s.nom.trim()) ? 'Indique au moins le N° ou le nom du dossier.' : (!s.phases.length ? 'Ajoute au moins une phase de travail.' : ''),
  title: s => `${s.dossier || 'Sans N°'} — ${s.libelle || s.nom || s.typeTst}`,
  sub: s => `${frDate(s.date)} · ${s.typeTst} · ${s.phases.length} phase(s)`,
  fileName: s => 'PO_' + safeName(s.dossier || s.nom),
  pages: pagesPO,
  render: s => { renderPhases(s); renderGps(s); },
  onField: (s, f) => { if (f === 'gps') renderGps(s); },
  onSaved: s => writeJSON(PREF, { tel: s.tel, email: s.email }),
  emailMeta: s => ({ titre: 'Processus opératoire TST', client: 'Enedis', chantier: s.libelle || s.nom, ref: s.dossier, adresse: [s.adresse, s.commune].filter(Boolean).join(' '), date: frDate(s.date), obs: s.typeTst })
});

$('typeChips').innerHTML = TYPES_TST.map(t => `<button type="button" class="chip mini" data-v="${esc(t)}">${esc(t)}</button>`).join('');
$('typeChips').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; M.S.typeTst = b.dataset.v; $('typeTst').value = b.dataset.v; M.saveDraft(); });
$('phases').addEventListener('input', e => { if (!e.target.hasAttribute('data-pl')) return; M.S.phases[Number(e.target.closest('[data-i]').dataset.i)].label = e.target.value; M.saveDraft(); });
$('phases').addEventListener('click', e => {
  const row = e.target.closest('[data-i]'); if (!row) return; const i = Number(row.dataset.i), ph = M.S.phases;
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.mode) ph[i].mode = b.dataset.mode;
  else if (b.dataset.mv) { const j = i + Number(b.dataset.mv); if (j < 0 || j >= ph.length) return; [ph[i], ph[j]] = [ph[j], ph[i]]; }
  else if (b.hasAttribute('data-del')) ph.splice(i, 1);
  renderPhases(M.S); M.saveDraft();
});
$('addPhase').addEventListener('click', () => { M.S.phases.push({ label: '', mode: 'HT' }); renderPhases(M.S); M.saveDraft(); $('phases').lastElementChild.querySelector('input').focus(); });
$('resetPhases').addEventListener('click', () => { if (!confirm('Remplacer les phases actuelles par les phases types du raccordement REMBT ?')) return; M.S.phases = PHASES_REMBT.map(([label, mode]) => ({ label, mode })); renderPhases(M.S); M.saveDraft(); });
$('btnGps').addEventListener('click', () => {
  if (!navigator.geolocation) { $('gpsHint').textContent = 'Ce navigateur ne donne pas la position.'; return; }
  $('gpsHint').textContent = 'Recherche de la position…';
  navigator.geolocation.getCurrentPosition(p => {
    M.S.gps = `https://maps.google.com/?q=${p.coords.latitude.toFixed(6)},${p.coords.longitude.toFixed(6)}`;
    $('gps').value = M.S.gps; renderGps(M.S); M.saveDraft(); $('gpsHint').textContent = `Position prise (précision environ ${Math.round(p.coords.accuracy)} m).`;
  }, err => { $('gpsHint').textContent = 'Position indisponible : autorise la localisation pour ce site, ou colle le lien à la main.'; }, { enableHighAccuracy: true, timeout: 15000 });
});
M.start();
