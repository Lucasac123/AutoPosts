// Trabalho na nuvem: a geração roda na Vercel, não neste computador.
// POST {action:"create", messages, reasoning, swarm} -> {jobId} (202, imediato)
// GET  ?id=... -> {status:"running"|"done"|"error", text, model, swarm, error}
// O resultado fica num KV na nuvem quando KV_REST_API_URL/TOKEN existem
// (Upstash/Vercel KV, plano gratuito); sem KV, fica na memória da instância
// (melhor esforço: vale enquanto a instância estiver quente).
const crypto = require("crypto");

const mem = (globalThis.__cloudJobs = globalThis.__cloudJobs || new Map());
const KV_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

async function kvSet(key, val) {
  if (!KV_URL || !KV_TOKEN) return false;
  try {
    const r = await fetch(`${KV_URL.replace(/\/$/, "")}/set/${encodeURIComponent(key)}/${encodeURIComponent(JSON.stringify(val))}/EX/3600`, { headers: { Authorization: `Bearer ${KV_TOKEN}` } });
    return r.ok;
  } catch { return false; }
}
async function kvGet(key) {
  if (!KV_URL || !KV_TOKEN) return null;
  try {
    const r = await fetch(`${KV_URL.replace(/\/$/, "")}/get/${encodeURIComponent(key)}`, { headers: { Authorization: `Bearer ${KV_TOKEN}` } });
    if (!r.ok) return null;
    const d = await r.json();
    return d.result ? JSON.parse(d.result) : null;
  } catch { return null; }
}
async function save(id, rec) { mem.set(id, rec); await kvSet("job:" + id, rec); }
async function load(id) { return mem.get(id) || (await kvGet("job:" + id)); }

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-OpenRouter-Key, X-Mistral-Key, X-Gemini-Key, X-Groq-Key");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();

  if (req.method === "GET") {
    const id = (req.query && req.query.id) || "";
    if (!id) return res.status(400).json({ error: "Falta ?id=" });
    const rec = await load(id);
    if (!rec) return res.status(404).json({ status: "lost" });
    return res.status(200).json({ jobId: id, ...rec });
  }
  if (req.method !== "POST") return res.status(405).json({ error: "GET ou POST apenas" });

  const { action = "create", messages = [], reasoning = "equilibrado", swarm = false } = req.body || {};
  if (action !== "create") return res.status(400).json({ error: "Ação desconhecida" });
  const keys = {
    openrouter: req.headers["x-openrouter-key"] || process.env.OPENROUTER_API_KEY,
    mistral: req.headers["x-mistral-key"] || process.env.MISTRAL_API_KEY,
    gemini: req.headers["x-gemini-key"] || process.env.GEMINI_API_KEY,
    groq: req.headers["x-groq-key"] || process.env.GROQ_API_KEY,
  };
  const id = crypto.randomUUID();
  await save(id, { status: "running", createdAt: Date.now() });
  res.status(202).json({ jobId: id, status: "running", cloud: !!(KV_URL && KV_TOKEN) });

  // Não aguarda: o pedido já respondeu. A geração continua na nuvem.
  (async () => {
    try {
      const run = swarm ? require("./_lib/models").runSwarm : require("./_lib/models").runWithFallback;
      const maxTokens = reasoning === "profundo" ? 6000 : reasoning === "rapido" ? 2000 : 3500;
      const out = await run(keys, messages, { reasoning, maxTokens });
      await save(id, { status: "done", text: out.text, model: out.model, swarm: !!out.swarm, attempts: out.attempts || [], doneAt: Date.now() });
    } catch (err) {
      await save(id, { status: "error", error: String(err.message || err) });
    }
  })();
};
