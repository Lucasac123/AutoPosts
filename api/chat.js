// Endpoint principal de IA: recebe mensagens, chaves (ou usa env) e modo swarm.
module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "POST apenas" });
  try {
    const { messages = [], reasoning = "equilibrado", swarm = false, allowSearch = false } = req.body || {};
    const keys = {
      openrouter: req.headers["x-openrouter-key"] || process.env.OPENROUTER_API_KEY,
      mistral: req.headers["x-mistral-key"] || process.env.MISTRAL_API_KEY,
      gemini: req.headers["x-gemini-key"] || process.env.GEMINI_API_KEY,
      groq: req.headers["x-groq-key"] || process.env.GROQ_API_KEY,
    };
    const run = swarm ? require("./_lib/models").runSwarm : require("./_lib/models").runWithFallback;
    const maxTokens = reasoning === "profundo" ? 6000 : reasoning === "rapido" ? 2000 : 3500;
    let out = await run(keys, messages, { reasoning, maxTokens });

    // Loop de busca na web: se o modelo pedir "SEARCH: consulta", busca e continua (até 2 rodadas).
    const searches = [];
    if (allowSearch) {
      const { searchWeb } = require("./_lib/search");
      let convo = messages.slice();
      for (let round = 0; round < 2; round++) {
        const m = out.text.match(/^SEARCH:\s*(.+)$/im);
        if (!m) break;
        const query = m[1].trim();
        let found = [];
        try { found = await searchWeb(query); } catch (e) { found = []; }
        // Último recurso: busca nativa do OpenRouter (sufixo :online em modelo gratuito).
        if (!found.length && keys.openrouter) {
          try {
            const { callModel } = require("./_lib/models");
            const on = await callModel({ provider: "openrouter", model: "meta-llama/llama-3.3-70b-instruct:online", key: keys.openrouter },
              [{ role: "user", content: `Pesquise na web e responda de forma objetiva, com fontes (URLs): ${query}` }], { maxTokens: 1200 });
            found = [{ title: "Resposta com busca da web (OpenRouter :online)", url: "(via OpenRouter)", snippet: on.text.slice(0, 1500) }];
          } catch (e) { /* segue sem resultados */ }
        }
        searches.push({ query, count: found.length });
        convo = convo.concat([
          { role: "assistant", content: out.text },
          { role: "user", content: `Resultados da busca por "${query}":\n` + (found.length ? found.map((r, i) => `[${i + 1}] ${r.title} — ${r.url}\n${r.snippet}`).join("\n\n") : "Nenhum resultado. Responda com o que sabe e diga o que não pôde verificar.") },
        ]);
        out = await run(keys, convo, { reasoning, maxTokens });
      }
    }
    res.status(200).json({ text: out.text, model: out.model, swarm: !!out.swarm, attempts: out.attempts || [], searches });
  } catch (err) {
    const code = err.code === "NO_KEYS" ? 400 : 502;
    res.status(code).json({ error: String(err.message || err), attempts: err.attempts || [] });
  }
};
