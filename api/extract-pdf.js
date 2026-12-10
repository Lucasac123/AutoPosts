// Extração de texto de PDF no servidor (plano gratuito, serverless).
// POST {pdfBase64} -> {text, pages}. PDFs escaneados (sem texto) voltam com
// text vazio: aí o app renderiza as páginas como imagem e usa modelo com visão.
const MAX_CHARS = 20000;
module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "POST apenas" });
  try {
    const { pdfBase64 = "" } = req.body || {};
    const clean = String(pdfBase64).replace(/^data:application\/pdf;base64,/, "");
    if (!clean) return res.status(400).json({ error: "Falta pdfBase64" });
    const buf = Buffer.from(clean, "base64");
    if (buf.length > 12 * 1024 * 1024) return res.status(413).json({ error: "PDF maior que 12 MB" });
    let pdfParse;
    try { pdfParse = require("pdf-parse"); } catch (e) { return res.status(501).json({ error: "Extrator de PDF indisponível no servidor" }); }
    const data = await pdfParse(buf, { max: 20 });
    const text = String(data.text || "").replace(/\s+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_CHARS);
    return res.status(200).json({ text, pages: data.numpages || 0, scannedHint: text.length < 80 });
  } catch (err) {
    return res.status(502).json({ error: "Não consegui ler este PDF: " + String(err.message || err).slice(0, 200) });
  }
};
