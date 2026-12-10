// Endpoint de busca na web (para o agente e para testes). GET /api/search?q=consulta
module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method !== "GET") return res.status(405).json({ error: "GET apenas" });
  const q = (req.query && req.query.q) || "";
  if (!q) return res.status(400).json({ error: "Informe ?q=consulta" });
  try {
    const { searchWeb } = require("./_lib/search");
    const results = await searchWeb(q);
    res.status(200).json({ query: q, count: results.length, results });
  } catch (err) {
    res.status(502).json({ error: String(err.message || err) });
  }
};
