// Fallback de modelos: tenta provedores em ordem e troca em silêncio se um falhar.
// Provedores gratuitos: OpenRouter (modelos :free), Mistral (tier free), Gemini (tier free).

const OPENROUTER_MODELS = [
  "meta-llama/llama-3.3-70b-instruct:free",
  "deepseek/deepseek-chat-v3-0324:free",
  "google/gemini-2.0-flash-exp:free",
  "qwen/qwen-2.5-72b-instruct:free",
  "mistralai/mistral-small-3.2-24b-instruct:free",
];
const MISTRAL_MODELS = ["mistral-small-latest", "open-mistral-nemo"];
const GEMINI_MODELS = ["gemini-2.0-flash", "gemini-2.0-flash-lite"];
const GROQ_MODELS = ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "qwen-qwq-32b", "deepseek-r1-distill-llama-70b"];

// Rede de segurança extra: a lista gratuita do OpenRouter muda sem aviso,
// então buscamos a lista atual em tempo de execução (cache em memória por 1h)
// e somamos à lista fixa. Se a busca falhar, vale a lista fixa.
let orCache = globalThis.__orFreeModels || null;
async function fetchOpenRouterFree() {
  if (orCache && Date.now() - orCache.at < 3600_000) return orCache.ids;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    const r = await fetch("https://openrouter.ai/api/v1/models", { signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) return OPENROUTER_MODELS;
    const j = await r.json();
    const ids = (j.data || [])
      .filter((m) => (m.id || "").endsWith(":free"))
      .filter((m) => !m.context_length || m.context_length >= 32000)
      .map((m) => m.id);
    if (ids.length) { orCache = { at: Date.now(), ids }; globalThis.__orFreeModels = orCache; return ids; }
  } catch (e) { /* usa a lista fixa abaixo */ }
  return OPENROUTER_MODELS;
}

// Memória do último modelo que respondeu: ele abre a fila na próxima chamada
// (as instâncias serverless são efêmeras; é um melhor-esforço, sem custo).
function preferredId() { return globalThis.__preferredModel || null; }
function rememberModel(id) { globalThis.__preferredModel = id; }

function buildCandidates(keys, reasoning) {
  // reasoning: 'rapido' | 'equilibrado' | 'profundo'
  const cand = [];
  const push = (provider, model, key) => key && cand.push({ provider, model, key });
  if (keys.openrouter) {
    const list = reasoning === "profundo"
      ? ["deepseek/deepseek-r1:free", "qwen/qwen-3-235b-a22b:free", ...OPENROUTER_MODELS]
      : OPENROUTER_MODELS;
    for (const m of list) push("openrouter", m, keys.openrouter);
  }
  if (keys.mistral) for (const m of MISTRAL_MODELS) push("mistral", m, keys.mistral);
  if (keys.gemini) for (const m of GEMINI_MODELS) push("gemini", m, keys.gemini);
  if (keys.groq) for (const m of GROQ_MODELS) push("groq", m, keys.groq);
  return cand;
}

// Candidatos com a lista gratuita atualizada do OpenRouter + preferência
// pelo último modelo que funcionou (pulado para o fim, sem duplicar).
async function buildCandidatesAsync(keys, reasoning) {
  const cand = buildCandidates(keys, reasoning);
  if (keys.openrouter) {
    const free = await fetchOpenRouterFree();
    const extras = free
      .filter((m) => !cand.some((c) => c.model === m))
      .map((m) => ({ provider: "openrouter", model: m, key: keys.openrouter }));
    const orIdx = cand.filter((c) => c.provider === "openrouter");
    const rest = cand.filter((c) => c.provider !== "openrouter");
    cand.length = 0;
    cand.push(...orIdx, ...extras, ...rest);
  }
  const pref = preferredId();
  if (pref) {
    const i = cand.findIndex((c) => `${c.provider}/${c.model}` === pref);
    if (i > 0) cand.unshift(cand.splice(i, 1)[0]);
  }
  return cand;
}

function messagesFor(provider, model, messages) {
  if (provider === "gemini") {
    const sys = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
    const contents = messages
      .filter((m) => m.role !== "system")
      .map((m) => {
        if (typeof m.content === "string") return { role: m.role, parts: [{ text: m.content }] };
        // conteúdo multimodal [{type:'text'...},{type:'image_url'...}]
        const parts = m.content.map((c) => {
          if (c.type === "text") return { text: c.text };
          const url = (c.image_url && c.image_url.url) || c.url;
          const b64 = url && url.startsWith("data:") ? url.split(",")[1] : null;
          return b64
            ? { inline_data: { mime_type: url.slice(5, url.indexOf(";")), data: b64 } }
            : { text: "[imagem]" };
        });
        return { role: m.role === "assistant" ? "model" : "user", parts };
      });
    return { contents, systemInstruction: sys ? { parts: [{ text: sys }] } : undefined };
  }
  return null; // formato OpenAI (OpenRouter e Mistral usam o mesmo)
}

async function callModel(c, messages, opts) {
  const maxTokens = opts.maxTokens || 3000;
  let res, body;
  if (c.provider === "gemini") {
    body = { ...messagesFor("gemini", c.model, messages), generationConfig: { temperature: opts.temperature ?? 0.7, maxOutputTokens: maxTokens } };
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${c.model}:generateContent?key=${c.key}`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    );
  } else if (c.provider === "groq") {
    res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${c.key}` },
      body: JSON.stringify({ model: c.model, messages, temperature: opts.temperature ?? 0.7, max_tokens: maxTokens }),
    });
  } else if (c.provider === "mistral") {
    res = await fetch("https://api.mistral.ai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${c.key}` },
      body: JSON.stringify({ model: c.model, messages, temperature: opts.temperature ?? 0.7, max_tokens: maxTokens }),
    });
  } else {
    res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${c.key}`,
        "HTTP-Referer": opts.referer || "https://carrossel-agente.vercel.app",
        "X-Title": "Coordenador de Carrosséis",
      },
      body: JSON.stringify({ model: c.model, messages, temperature: opts.temperature ?? 0.7, max_tokens: maxTokens }),
    });
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    const e = new Error(`${c.provider}/${c.model}: HTTP ${res.status} ${errText.slice(0, 200)}`);
    e.status = res.status;
    throw e;
  }
  const data = await res.json();
  let text;
  if (c.provider === "gemini") {
    text = data.candidates && data.candidates[0] && data.candidates[0].content
      ? data.candidates[0].content.parts.map((p) => p.text || "").join("")
      : "";
  } else {
    text = data.choices && data.choices[0] ? data.choices[0].message.content : "";
  }
  if (!text || !text.trim()) throw new Error(`${c.provider}/${c.model}: resposta vazia`);
  return { text: text.trim(), model: `${c.provider}/${c.model}` };
}

// Executa com fallback silencioso. Retorna { text, model, attempts } ou lança erro final.
async function runWithFallback(keys, messages, opts = {}) {
  const candidates = await buildCandidatesAsync(keys, opts.reasoning || "equilibrado");
  if (!candidates.length) {
    const e = new Error("Nenhuma chave de API configurada (OpenRouter, Groq, Mistral ou Gemini).");
    e.code = "NO_KEYS";
    throw e;
  }
  const attempts = [];
  for (const c of candidates) {
    try {
      const out = await callModel(c, messages, opts);
      rememberModel(`${c.provider}/${c.model}`);
      out.attempts = attempts;
      return out;
    } catch (err) {
      attempts.push({ model: `${c.provider}/${c.model}`, error: String(err.message || err).slice(0, 200) });
    }
  }
  const e = new Error("Todos os modelos falharam. " + attempts.map((a) => a.model).join(", "));
  e.code = "ALL_FAILED";
  e.attempts = attempts;
  throw e;
}

// Swarm: roda N modelos em paralelo e um juiz escolhe a melhor resposta.
async function runSwarm(keys, messages, opts = {}) {
  const candidates = await buildCandidatesAsync(keys, opts.reasoning || "equilibrado");
  const usable = candidates.filter((c, i, arr) => arr.findIndex((x) => x.provider === c.provider) === i).slice(0, 3);
  if (usable.length < 2) return runWithFallback(keys, messages, opts); // swarm precisa de 2+
  const results = await Promise.allSettled(usable.map((c) => callModel(c, messages, { ...opts, maxTokens: opts.maxTokens || 3000 })));
  const ok = results.filter((r) => r.status === "fulfilled").map((r) => r.value);
  if (!ok.length) {
    const e = new Error("Todos os modelos do swarm falharam.");
    e.code = "ALL_FAILED";
    throw e;
  }
  if (ok.length === 1) return { ...ok[0], swarm: false };
  const judgeModel = candidates.find((c) => !ok.some((o) => o.model === `${c.provider}/${c.model}`)) || candidates[0];
  const listado = ok.map((r, i) => `### Resposta ${i + 1}\n${r.text}`).join("\n\n");
  let escolha = 0;
  try {
    const judge = await callModel(judgeModel, [
      { role: "system", content: "Você é um juiz objetivo. Responda APENAS com o número da melhor resposta." },
      { role: "user", content: `Escolha a melhor resposta (mais precisa, fiel aos dados e pronta para uso) para a tarefa original.\n\nTAREFA:\n${JSON.stringify(messages[messages.length - 1]).slice(0, 4000)}\n\nCANDIDATAS:\n${listado.slice(0, 12000)}` },
    ], { maxTokens: 20, temperature: 0 });
    const m = judge.text.match(/\d/);
    if (m) escolha = Math.min(ok.length - 1, parseInt(m[0], 10) - 1);
  } catch (err) { escolha = 0; }
  return { ...ok[escolha], swarm: true, swarmModels: ok.map((o) => o.model) };
}

module.exports = { runWithFallback, runSwarm, buildCandidates, buildCandidatesAsync, callModel, fetchOpenRouterFree };
