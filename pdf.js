// Générateur PDF minimal, sans bibliothèque externe (fonctionne hors ligne).
// Pages A4 (595 x 842 pt), texte en Helvetica, photos JPEG (DCTDecode).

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

// pages : [{ rects?: [{x, y, w, h, color:[r,g,b]}], texts: [{x, y, size, bold, text, color?}], img: {bytes, w, h, x, y, dw, dh} | null }]
function buildPdf(pages) {
  const objs = [];
  let next = 5;
  const layout = pages.map(pg => {
    const pid = next++;
    const cid = next++;
    const iid = pg.img ? next++ : 0;
    return { pid, cid, iid };
  });
  const N = next;

  objs[1] = [pdfEnc('<< /Type /Catalog /Pages 2 0 R >>')];
  objs[2] = [pdfEnc(`<< /Type /Pages /Kids [${layout.map(l => l.pid + ' 0 R').join(' ')}] /Count ${layout.length} >>`)];
  objs[3] = [pdfEnc('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')];
  objs[4] = [pdfEnc('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')];

  pages.forEach((pg, k) => {
    const L = layout[k];
    let ops = '';
    const col = c => c.map(v => v.toFixed(3)).join(' ');
    (pg.rects || []).forEach(r => {
      ops += `q ${col(r.color || [0.9, 0.9, 0.9])} rg ${r.x.toFixed(1)} ${r.y.toFixed(1)} ${r.w.toFixed(1)} ${r.h.toFixed(1)} re f Q\n`;
    });
    pg.texts.forEach(t => {
      ops += `BT ${col(t.color || [0, 0, 0])} rg /${t.bold ? 'F2' : 'F1'} ${t.size} Tf ${t.x.toFixed(1)} ${t.y.toFixed(1)} Td (${pdfEsc(t.text)}) Tj ET\n`;
    });
    let xobj = '';
    if (pg.img) {
      const im = pg.img;
      ops += `q ${im.dw.toFixed(1)} 0 0 ${im.dh.toFixed(1)} ${im.x.toFixed(1)} ${im.y.toFixed(1)} cm /Im1 Do Q\n`;
      xobj = ` /XObject << /Im1 ${L.iid} 0 R >>`;
    }
    const content = pdfEnc(ops);
    objs[L.pid] = [pdfEnc(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xobj} >> /Contents ${L.cid} 0 R >>`)];
    objs[L.cid] = [pdfEnc(`<< /Length ${content.length} >>\nstream\n`), content, pdfEnc('\nendstream')];
    if (pg.img) {
      const im = pg.img;
      objs[L.iid] = [
        pdfEnc(`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>\nstream\n`),
        im.bytes,
        pdfEnc('\nendstream')
      ];
    }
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
