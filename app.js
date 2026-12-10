// Agente de Carrosséis — lógica do app
const $ = (s) => document.querySelector(s);
const state = {
  keys: JSON.parse(localStorage.getItem("keys") || "{}"),
  files: [],
  grillLog: [],
  brief: null,
  structure: null,
  design: null,
  pages: [],
  step: 1,
};

// ---------- navegação ----------
function goStep(n) {
  state.step = n;
  document.querySelectorAll("main > section").forEach((s) => (s.hidden = true));
  $("#step-" + n).hidden = false;
  document.querySelectorAll("#steps button").forEach((b) => b.classList.toggle("on", +b.dataset.step === n));
  window.scrollTo({ top: 0, behavior: "smooth" });
}
document.querySelectorAll("#steps button").forEach((b) => (b.onclick = () => goStep(+b.dataset.step)));

// ---------- configurações ----------
function openSettings(v) { $("#settings").hidden = !v; if (v) { $("#kCanva").value = state.keys.canva || ""; $("#kOpenRouter").value = state.keys.openrouter || ""; $("#kMistral").value = state.keys.mistral || ""; $("#kGemini").value = state.keys.gemini || ""; } }
$("#btnSettings").onclick = () => openSettings(true);
$("#btnCloseSettings").onclick = () => openSettings(false);
$("#btnSaveKeys").onclick = () => {
  state.keys = { canva: $("#kCanva").value.trim(), openrouter: $("#kOpenRouter").value.trim(), mistral: $("#kMistral").value.trim(), gemini: $("#kGemini").value.trim() };
  localStorage.setItem("keys", JSON.stringify(state.keys));
  openSettings(false);
  refreshStatus();
};
$("#btnTest").onclick = async () => {
  const el = $("#keyStatus");
  el.textContent = "Testando chaves...";
  const vals = { openrouter: $("#kOpenRouter").value.trim(), mistral: $("#kMistral").value.trim(), gemini: $("#kGemini").value.trim() };
  const results = [];
  for (const [p, k] of Object.entries(vals)) {
    if (!k) { results.push(`${p}: não configurada`); continue; }
    try {
      const r = await api("/api/chat", { messages: [{ role: "user", content: "Responda apenas: ok" }], reasoning: "rapido" }, { [p]: k });
      results.push(`${p}: OK via ${r.model}`);
    } catch (e) { results.push(`${p}: FALHOU — ${e.message.slice(0, 120)}`); }
  }
  let canvaMsg = "canva: não configurado";
  if ($("#kCanva").value.trim()) {
    try { await canvaApi("me"); canvaMsg = "canva: OK"; } catch (e) { canvaMsg = "canva: FALHOU — " + e.message.slice(0, 120); }
  }
  el.textContent = results.join("\n") + "\n" + canvaMsg;
};

// ---------- chamadas de API ----------
async function api(url, body, keysOverride) {
  const keys = keysOverride || state.keys;
  if (body.allowSearch === undefined && state.brief) body.allowSearch = !!state.brief.web;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(keys.openrouter ? { "X-OpenRouter-Key": keys.openrouter } : {}), ...(keys.mistral ? { "X-Mistral-Key": keys.mistral } : {}), ...(keys.gemini ? { "X-Gemini-Key": keys.gemini } : {}) },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erro ${res.status}`);
  if (data.attempts && data.attempts.length) console.info("Fallback usado:", data.attempts);
  return data;
}
async function canvaApi(action, extra = {}) {
  const res = await fetch("/api/canva", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Canva-Token": state.keys.canva || "" },
    body: JSON.stringify({ action, ...extra }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erro Canva ${res.status}`);
  return data;
}
async function blobFromExport(url) {
  const res = await fetch("/api/canva", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "download", url }) });
  if (!res.ok) throw new Error("Falha ao carregar imagem exportada");
  return URL.createObjectURL(await res.blob());
}

function refreshStatus() {
  const hasAi = state.keys.openrouter || state.keys.mistral || state.keys.gemini;
  $("#connStatus").textContent = (hasAi ? "IA conectada" : "Configure uma chave de IA") + (state.keys.canva ? " · Canva conectado" : " · Canva desconectado");
}

// ---------- passo 1: briefing ----------
$("#fFiles").onchange = (e) => {
  state.files = [...e.target.files];
  $("#fileList").innerHTML = state.files.map((f, i) => `<span class="chip">${f.name} <button data-i="${i}">×</button></span>`).join("");
  $("#fileList").querySelectorAll("button").forEach((b) => (b.onclick = () => { state.files.splice(+b.dataset.i, 1); $("#fFiles").value = ""; b.parentElement.remove(); }));
};
$("#btnToGrill").onclick = () => {
  state.brief = {
    size: $("#fSize").value, slides: +$("#fSlides").value, reasoning: $("#fReasoning").value,
    swarm: $("#fSwarm").checked, web: $("#fWeb").checked, text: $("#fBrief").value.trim(), files: state.files.map((f) => f.name),
  };
  grillIntro();
  goStep(2);
};

// ---------- passo 2: grill-me ----------
const AGENT_SYSTEM = `Você é um agente coordenador de carrosséis científicos para Instagram (odontologia, público de pacientes e estudantes).
Fluxo: (1) faça um "grill-me": faça até 5 perguntas essenciais, uma por vez, para fechar o briefing — público, tom, dados do painel, CTA, estilo visual.
(2) Quando o briefing estiver completo, diga "BRIEFING FECHADO" e resuma em até 6 linhas.
Se puder pesquisar na web, e precisar de um dado, fonte ou atualização, responda SOMENTE com uma linha no formato:
SEARCH: <consulta>
Você receberá os resultados e poderá continuar.
Quando der uma recomendação importante, estimativa ou interpretação de dados clínicos, inclua ao final uma linha "Checagem:" com 1 frase: o que você assumiu sem verificar e como confirmar (ex.: conferir o painel, verificar fonte).
Seja direto, educativo e acessível. Português do Brasil.`;

function bubble(chatEl, text, who) {
  const d = document.createElement("div");
  d.className = "msg " + who;
  d.textContent = text;
  chatEl.appendChild(d);
  chatEl.scrollTop = chatEl.scrollHeight;
  return d;
}
function grillIntro() {
  const c = $("#grillChat");
  c.innerHTML = "";
  bubble(c, `Vamos fechar o briefing: ${state.brief.slides} slides, formato ${state.brief.size}${state.brief.files.length ? ", arquivos: " + state.brief.files.join(", ") : ""}. Me conte o tema e o público — depois eu faço as perguntas que faltarem.`, "ai");
  $("#grillInput").focus();
}
async function grillSend() {
  const t = $("#grillInput").value.trim();
  if (!t) return;
  $("#grillInput").value = "";
  bubble($("#grillChat"), t, "me");
  state.grillLog.push({ role: "user", content: t });
  const btn = $("#grillSend"); btn.disabled = true;
  try {
    const r = await api("/api/chat", {
      reasoning: state.brief.reasoning, swarm: state.brief.swarm,
      messages: [{ role: "system", content: AGENT_SYSTEM },
        { role: "user", content: `Briefing: ${JSON.stringify(state.brief)}. Conversa até agora:\n${state.grillLog.map((m) => (m.role === "user" ? "Usuário: " : "Você: ") + (m.content)).join("\n")}` }],
    });
    state.grillLog.push({ role: "assistant", content: r.text });
    const web = r.searches && r.searches.length ? `\n(buscou na web: ${r.searches.map((s) => s.query).join("; ")})` : "";
    bubble($("#grillChat"), r.text + web + `\n— ${r.model}${r.swarm ? " (swarm)" : ""}`, "ai");
    $("#modelBadge").textContent = `IA ativa: ${r.model}${r.swarm ? " · swarm" : ""}`;
  } catch (e) { bubble($("#grillChat"), "Falha: " + e.message, "ai"); }
  btn.disabled = false;
}
$("#grillSend").onclick = grillSend;
$("#grillInput").onkeydown = (e) => e.key === "Enter" && grillSend();
$("#grillFinish").onclick = () => { goStep(3); $("#canvaRow").hidden = !state.keys.canva; };

// ---------- passo 3: geração ----------
function genStatus(t, isErr) {
  const s = $("#genStatus");
  s.hidden = false;
  s.textContent = t;
  s.classList.toggle("err", !!isErr);
}
$("#btnGenerate").onclick = async () => {
  $("#btnGenerate").disabled = true;
  genStatus("Gerando estrutura com a IA (com troca automática de modelo se algum falhar)...");
  const imgParts = [];
  for (const f of state.files) {
    if (f.type.startsWith("image/") && f.size < 4 * 1024 * 1024) {
      imgParts.push({ type: "image_url", image_url: { url: await readAsDataURL(f) } });
    }
  }
  const briefText = `Briefing: ${JSON.stringify(state.brief)}\nRespostas do grill-me:\n${state.grillLog.map((m) => m.content).join("\n")}\n${$("#fDesignPrompt").value ? "Direção visual: " + $("#fDesignPrompt").value : ""}`;
  try {
    const r = await api("/api/chat", {
      reasoning: state.brief.reasoning, swarm: state.brief.swarm,
      messages: [
        { role: "system", content: "Você cria estruturas de carrossel para Instagram em JSON. Responda APENAS com JSON válido, sem texto fora do JSON." },
        { role: "user", content: imgParts.length ? [{ type: "text", text: briefText }, ...imgParts] : briefText + "\n\nGere JSON: {\"title\":str,\"caption\":str(legenda Instagram com hashtags),\"slides\":[{\"n\":1,\"title\":str,\"text\":str,\"visual\":str,\"imageSlot\":str}]} com exatamente " + state.brief.slides + " slides." },
      ],
    });
    state.structure = parseJsonLoose(r.text);
    if (!state.structure || !Array.isArray(state.structure.slides)) throw new Error("A IA não devolveu JSON válido. Tente novamente.");
    renderStructure();
    $("#modelBadge").textContent = `IA ativa: ${r.model}${r.swarm ? " · swarm" : ""}`;
    genStatus(`Estrutura criada (${state.structure.slides.length} slides) via ${r.model}${r.swarm ? " (swarm)" : ""}.`);
  } catch (e) { genStatus("Falha: " + e.message, true); }
  $("#btnGenerate").disabled = false;
};
function readAsDataURL(f) { return new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(f); }); }
function parseJsonLoose(t) {
  try { return JSON.parse(t); } catch {}
  const m = t.match(/\{[\s\S]*\}/);
  try { return m ? JSON.parse(m[0]) : null; } catch { return null; }
}
function renderStructure() {
  $("#structure").innerHTML = state.structure.slides.map((s) =>
    `<div class="slide"><h4>Slide ${s.n}</h4><p><b>${s.title || ""}</b></p><p>${s.text || ""}</p><p class="hint">Visual: ${s.visual || "—"} · Foto: ${s.imageSlot || "—"}</p></div>`).join("");
  $("#canvaRow").hidden = !state.keys.canva;
}

// ---------- Canva: criar + renderizar dentro do app ----------
$("#btnCanva").onclick = async () => {
  const btn = $("#btnCanva");
  btn.disabled = true;
  genStatus("Criando design no Canva...");
  try {
    const [w, h] = state.brief.size.split("x").map(Number);
    const { design } = await canvaApi("create", { title: state.structure.title || "Carrossel", width: w, height: h, pageCount: state.structure.slides.length });
    state.design = design;
    genStatus(`Design criado (${design.id}). Preparando template para autopreenchimento...`);
    const btId = $("#fBrandTemplate").value.trim();
    if (btId) {
      const data = {};
      state.structure.slides.forEach((s, i) => { data["text" + (i + 1)] = { text: (s.title || "") + "\n\n" + (s.text || "") }; });
      await canvaApi("autofill", { brandTemplateId: btId, data, title: state.structure.title });
    } else {
      genStatus(`Design criado (${design.id}). Autopreenchimento precisa de um brand template — colando estrutura na descrição do projeto e exportando o design em branco. Cole o ID do brand template para preencher automaticamente.`);
    }
    await renderExport();
  } catch (e) { genStatus("Falha no Canva: " + e.message, true); }
  btn.disabled = false;
};

async function renderExport() {
  if (!state.design) return;
  genStatus("Exportando páginas do design...");
  const { urls } = await canvaApi("export", { designId: state.design.id, format: "png" });
  state.pages = urls;
  const pv = $("#preview");
  pv.innerHTML = "";
  const blobs = await Promise.all(urls.map((u) => blobFromExport(u).catch(() => null)));
  blobs.forEach((b, i) => {
    const fig = document.createElement("figure");
    fig.className = "page";
    if (b) { fig.innerHTML = `<img src="${b}" alt="Slide ${i + 1}"><figcaption>Slide ${i + 1}</figcaption>`; }
    else fig.innerHTML = `<p class="hint">Slide ${i + 1}: falha ao carregar</p>`;
    pv.appendChild(fig);
  });
  $("#exportRow").hidden = false;
  goStep(4);
  genStatus(`Preview pronto: ${blobs.filter(Boolean).length}/${urls.length} páginas renderizadas dentro do app.`);
}

// ---------- exportação / download ----------
document.querySelectorAll(".export").forEach((b) => (b.onclick = async () => {
  if (!state.design) return;
  b.disabled = true;
  try {
    const { urls } = await canvaApi("export", { designId: state.design.id, format: b.dataset.fmt });
    const link = document.createElement("a");
    if (urls.length === 1) {
      link.href = await blobFromExport(urls[0]);
      link.download = `carrossel.${b.dataset.fmt}`;
      link.click();
    } else {
      for (let i = 0; i < urls.length; i++) {
        link.href = await blobFromExport(urls[i]);
        link.download = `carrossel-slide-${i + 1}.${b.dataset.fmt}`;
        link.click();
        await new Promise((r) => setTimeout(r, 400));
      }
    }
  } catch (e) { genStatus("Falha na exportação: " + e.message, true); goStep(3); }
  b.disabled = false;
}));

// ---------- passo 4: edição via IA + Canva ----------
async function editSend() {
  const t = $("#editInput").value.trim();
  if (!t || !state.structure) return;
  $("#editInput").value = "";
  bubble($("#editChat"), t, "me");
  const btn = $("#editSend"); btn.disabled = true;
  try {
    const r = await api("/api/chat", {
      reasoning: state.brief ? state.brief.reasoning : "equilibrado", swarm: false,
      messages: [
        { role: "system", content: "Você edita estruturas de carrossel. Recebe o JSON atual e um pedido de edição; responde APENAS com o JSON atualizado no mesmo formato." },
        { role: "user", content: `JSON atual:\n${JSON.stringify(state.structure)}\n\nPedido: ${t}` },
      ],
    });
    const novo = parseJsonLoose(r.text);
    if (!novo || !Array.isArray(novo.slides)) throw new Error("Edição não retornou JSON válido.");
    state.structure = novo;
    bubble($("#editChat"), `Estrutura atualizada via ${r.model}. Aplicando no Canva...`, "ai");
    renderStructure();
    if (state.design) {
      const btId = $("#fBrandTemplate").value.trim();
      if (btId) {
        const data = {};
        state.structure.slides.forEach((s, i) => { data["text" + (i + 1)] = { text: (s.title || "") + "\n\n" + (s.text || "") }; });
        await canvaApi("autofill", { brandTemplateId: btId, data, title: state.structure.title });
      } else {
        const [w, h] = state.brief.size.split("x").map(Number);
        const { design } = await canvaApi("create", { title: (state.structure.title || "Carrossel") + " (edição)", width: w, height: h, pageCount: state.structure.slides.length });
        state.design = design;
      }
      await renderExport();
    } else goStep(3);
  } catch (e) { bubble($("#editChat"), "Falha na edição: " + e.message, "ai"); }
  btn.disabled = false;
}
$("#editSend").onclick = editSend;
$("#editInput").onkeydown = (e) => e.key === "Enter" && editSend();

// ---------- PWA ----------
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
refreshStatus();
