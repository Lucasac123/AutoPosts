// Endpoint principal de IA: recebe mensagens, chaves (ou usa env) e modo swarm.
module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "POST apenas" });
  try {
    const { messages = [], reasoning = "equilibrado", swarm = false } = req.body || {};
    const keys = {
      openrouter: req.headers["x-openrouter-key"] || process.env.OPENROUTER_API_KEY,
      mistral: req.headers["x-mistral-key"] || process.env.MISTRAL_API_KEY,
      gemini: req.headers["x-gemini-key"] || process.env.GEMINI_API_KEY,
    };
    const run = swarm ? require("./_lib/models").runSwarm : require("./_lib/models").runWithFallback;
    const maxTokens = reasoning === "profundo" ? 6000 : reasoning === "rapido" ? 2000 : 3500;
    const out = await run(keys, messages, { reasoning, maxTokens });
    res.status(200).json({ text: out.text, model: out.model, swarm: !!out.swarm, attempts: out.attempts || [] });
  } catch (err) {
    const code = err.code === "NO_KEYS" ? 400 : 502;
    res.status(code).json({ error: String(err.message || err), attempts: err.attempts || [] });
  }
};
