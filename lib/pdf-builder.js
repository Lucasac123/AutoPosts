(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.AutoPostsPdf = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function encodeAscii(str) {
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
    return out;
  }

  function concatUint8(chunks) {
    let total = 0;
    for (const c of chunks) total += c.length;
    const out = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) {
      out.set(c, off);
      off += c.length;
    }
    return out;
  }

  /**
   * Builds a multi-page PDF 1.4 binary directly from JPEG byte arrays.
   * Each entry: { width: number, height: number, jpegBytes: Uint8Array }
   */
  function buildPdfFromJpegs(pages) {
    if (!Array.isArray(pages) || !pages.length) {
      throw new Error("Nenhuma página JPEG para gerar o PDF.");
    }

    // Object numbering:
    // 1: Catalog
    // 2: Pages
    // For each page i (0..n-1):
    //   pageObj = 3 + i * 3
    //   imgObj  = 4 + i * 3
    //   contObj = 5 + i * 3
    const n = pages.length;
    const objects = new Map();
    const pageIds = [];

    for (let i = 0; i < n; i++) {
      const p = pages[i];
      const wPx = Math.max(100, Math.round(p.width || 1080));
      const hPx = Math.max(100, Math.round(p.height || 1350));
      // Scale to comfortable PDF point coordinates (max dimension ~ 792pt)
      const scale = 72 / 96;
      const wPt = +(wPx * scale).toFixed(2);
      const hPt = +(hPx * scale).toFixed(2);

      const pageId = 3 + i * 3;
      const imgId = 4 + i * 3;
      const contId = 5 + i * 3;
      pageIds.push(`${pageId} 0 R`);

      const imgName = `Im${i + 1}`;
      const contentStream = `q\n${wPt} 0 0 ${hPt} 0 0 cm\n/${imgName} Do\nQ\n`;
      const contentBytes = encodeAscii(contentStream);

      objects.set(
        pageId,
        [
          encodeAscii(
            `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] /Resources << /XObject << /${imgName} ${imgId} 0 R >> >> /Contents ${contId} 0 R >>\nendobj\n`
          ),
        ]
      );

      objects.set(imgId, [
        encodeAscii(
          `${imgId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${wPx} /Height ${hPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`
        ),
        p.jpegBytes,
        encodeAscii("\nendstream\nendobj\n"),
      ]);

      objects.set(contId, [
        encodeAscii(`${contId} 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`),
        contentBytes,
        encodeAscii("endstream\nendobj\n"),
      ]);
    }

    objects.set(1, [encodeAscii("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")]);
    objects.set(2, [encodeAscii(`2 0 obj\n<< /Type /Pages /Kids [${pageIds.join(" ")}] /Count ${n} >>\nendobj\n`)]);

    const maxId = 2 + n * 3;
    const chunks = [encodeAscii("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n")];
    let offset = chunks[0].length;
    const offsets = new Array(maxId + 1).fill(0);

    for (let id = 1; id <= maxId; id++) {
      offsets[id] = offset;
      const parts = objects.get(id);
      for (const part of parts) {
        chunks.push(part);
        offset += part.length;
      }
    }

    const xrefStart = offset;
    let xref = `xref\n0 ${maxId + 1}\n0000000000 65535 f \n`;
    for (let id = 1; id <= maxId; id++) {
      xref += String(offsets[id]).padStart(10, "0") + " 00000 n \n";
    }
    xref += `trailer\n<< /Size ${maxId + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
    chunks.push(encodeAscii(xref));

    return concatUint8(chunks);
  }

  return { buildPdfFromJpegs };
});
