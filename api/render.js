// Motor próprio (plano B, sem Canva): POST {structure,width,height}
// -> {slides:[svg,...], width, height}. O app mostra o preview e converte
// para PNG/JPG/PDF no navegador. O Canva continua sendo o caminho recomendado.
module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "POST apenas" });
  try {
    const { structure, width = 1080, height = 1350 } = req.body || {};
    if (!structure || !Array.isArray(structure.slides) || !structure.slides.length) {
      return res.status(400).json({ error: "Falta a estrutura com slides" });
    }
    const { renderSlides } = require("./_lib/slidesvg");
    const slides = renderSlides(structure, width, height);
    return res.status(200).json({ engine: "autoposts", slides, width: slides[0] ? Number((slides[0].match(/width="(\d+)"/) || [])[1]) || width : width, height });
  } catch (err) {
    return res.status(502).json({ error: String(err.message || err) });
  }
};
