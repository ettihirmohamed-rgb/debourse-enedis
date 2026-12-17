// Générateur PDF minimal, sans bibliothèque externe (fonctionne hors ligne).
// Texte en Helvetica (WinAnsi) ou Symbol, images JPEG (DCTDecode), traits et cadres.

// Caractères courants hors Latin-1, codés selon WinAnsiEncoding.
const PDF_WIN = { 0x20AC: 0x80, 0x201A: 0x82, 0x2026: 0x85, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94,
  0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x0152: 0x8C, 0x0153: 0x9C, 0x2212: 0x2D, 0x00A0: 0x20, 0x202F: 0x20 };
function pdfEnc(s) {
  const a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a[i] = c < 256 ? c : (PDF_WIN[c] || 63); // '?' pour les autres caractères
  }
  return a;
}

function pdfEsc(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

// Largeur approximative d'un texte Helvetica (en points).
const PDF_W = { ' ': .278, '.': .278, ',': .278, ':': .278, ';': .278, 'i': .222, 'l': .222, 'j': .222, 'I': .278, 'f': .278, 't': .278,
  'r': .333, '(': .333, ')': .333, '-': .333, '«': .556, '»': .556, 'm': .833, 'w': .722, 'M': .833, 'W': .944 };
function pdfTextWidth(s, size, bold) {
  let w = 0;
  for (const ch of String(s)) {
    if (/[0-9]/.test(ch)) w += .556;
    else if (PDF_W[ch] != null) w += PDF_W[ch];
    else if (/[A-ZÀ-Ý]/.test(ch)) w += .667;
    else w += .53;
  }
  return w * size * (bold ? 1.08 : 1);
}

// pages : [{
//   size?: [w, h] (A4 portrait par défaut),
//   rects?: [{x, y, w, h, color:[r,g,b]}]                  rectangles pleins
//   strokes?: [{x, y, w, h, width?, color?}]                 cadres
//   lines?: [{x1, y1, x2, y2, width?, color?, dash?}]        traits
//   texts: [{x, y, size, bold, text, color?, font?:'sym'}]
//   img?: {bytes, w, h, x, y, dw, dh},  imgs?: [ même forme ]  images JPEG
// }]
function buildPdf(pages) {
  const objs = [];
  let next = 6;
  const layout = pages.map(pg => {
    const list = (pg.imgs || []).concat(pg.img ? [pg.img] : []);
    const pid = next++, cid = next++;
    const iids = list.map(() => next++);
    return { pid, cid, iids, list };
  });
  const N = next;

  objs[1] = [pdfEnc('<< /Type /Catalog /Pages 2 0 R >>')];
  objs[2] = [pdfEnc(`<< /Type /Pages /Kids [${layout.map(l => l.pid + ' 0 R').join(' ')}] /Count ${layout.length} >>`)];
  objs[3] = [pdfEnc('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')];
  objs[4] = [pdfEnc('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')];
  objs[5] = [pdfEnc('<< /Type /Font /Subtype /Type1 /BaseFont /Symbol >>')];

  const col = c => c.map(v => v.toFixed(3)).join(' ');
  pages.forEach((pg, k) => {
    const L = layout[k];
    const size = pg.size || [595, 842];
    let ops = '';
    (pg.rects || []).forEach(r => {
      ops += `q ${col(r.color || [0.9, 0.9, 0.9])} rg ${r.x.toFixed(1)} ${r.y.toFixed(1)} ${r.w.toFixed(1)} ${r.h.toFixed(1)} re f Q\n`;
    });
    L.list.forEach((im, n) => {
      ops += `q ${im.dw.toFixed(1)} 0 0 ${im.dh.toFixed(1)} ${im.x.toFixed(1)} ${im.y.toFixed(1)} cm /Im${n + 1} Do Q\n`;
    });
    (pg.strokes || []).forEach(r => {
      ops += `q ${col(r.color || [0, 0, 0])} RG ${(r.width || 0.8).toFixed(2)} w ${r.x.toFixed(1)} ${r.y.toFixed(1)} ${r.w.toFixed(1)} ${r.h.toFixed(1)} re S Q\n`;
    });
    (pg.lines || []).forEach(l => {
      ops += `q ${col(l.color || [0, 0, 0])} RG ${(l.width || 0.8).toFixed(2)} w ${l.dash ? `[${l.dash.join(' ')}] 0 d ` : ''}${l.x1.toFixed(1)} ${l.y1.toFixed(1)} m ${l.x2.toFixed(1)} ${l.y2.toFixed(1)} l S Q\n`;
    });
    pg.texts.forEach(t => {
      const f = t.font === 'sym' ? 'F3' : (t.bold ? 'F2' : 'F1');
      ops += `BT ${col(t.color || [0, 0, 0])} rg /${f} ${t.size} Tf ${t.x.toFixed(1)} ${t.y.toFixed(1)} Td (${pdfEsc(t.text)}) Tj ET\n`;
    });
    const xobj = L.list.length ? ` /XObject << ${L.list.map((im, n) => `/Im${n + 1} ${L.iids[n]} 0 R`).join(' ')} >>` : '';
    const content = pdfEnc(ops);
    objs[L.pid] = [pdfEnc(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${size[0]} ${size[1]}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >>${xobj} >> /Contents ${L.cid} 0 R >>`)];
    objs[L.cid] = [pdfEnc(`<< /Length ${content.length} >>\nstream\n`), content, pdfEnc('\nendstream')];
    L.list.forEach((im, n) => {
      objs[L.iids[n]] = [
        pdfEnc(`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>\nstream\n`),
        im.bytes,
        pdfEnc('\nendstream')
      ];
    });
  });

  const parts = [];
  const header = pdfEnc('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  parts.push(header);
  let offset = header.length;
  const offs = [];
  for (let id = 1; id < N; id++) {
    offs[id] = offset;
    const chunks = [pdfEnc(`${id} 0 obj\n`), ...objs[id], pdfEnc('\nendobj\n')];
    chunks.forEach(c => { parts.push(c); offset += c.length; });
  }
  const xrefOff = offset;
  let x = `xref\n0 ${N}\n0000000000 65535 f \n`;
  for (let id = 1; id < N; id++) x += String(offs[id]).padStart(10, '0') + ' 00000 n \n';
  x += `trailer\n<< /Size ${N} /Root 1 0 R >>\nstartxref\n${xrefOff}\n%%EOF\n`;
  parts.push(pdfEnc(x));
  return new Blob(parts, { type: 'application/pdf' });
}
