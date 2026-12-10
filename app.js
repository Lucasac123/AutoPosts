// AutoPosts — agente em formato de chat único (estilo Meta AI / Gemini)
const $ = (s) => document.querySelector(s);
const state = {
  keys: JSON.parse(localStorage.getItem("keys") || "{}"),
  files: [],
  log: [],
  brief: null,
  structure: null,
  design: null,
  pages: [],
  svgPages: [],
  engine: null,
  generating: false,
  avatar: JSON.parse(localStorage.getItem("avatar") || "null"),
};

// ---------- navegação / status ----------
function refreshStatus() {
  const hasAi = state.keys.openrouter || state.keys.mistral || state.keys.gemini || state.keys.groq;
  $("#connStatus").textContent = hasAi
    ? (state.keys.canva ? "IA conectada · Canva conectado" : "IA conectada · Canva opcional")
    : "configure uma chave de IA em ⚙";
}

// ---------- configurações ----------
function openSettings(v) { $("#settings").hidden = !v; if (v) { $("#kCanva").value = state.keys.canva || ""; $("#kOpenRouter").value = state.keys.openrouter || ""; $("#kMistral").value = state.keys.mistral || ""; $("#kGemini").value = state.keys.gemini || ""; $("#kGroq").value = state.keys.groq || ""; } }
$("#btnSettings").onclick = () => openSettings(true);
$("#btnCloseSettings").onclick = () => openSettings(false);
$("#settings").addEventListener("click", (e) => { if (e.target.id === "settings") e.currentTarget.hidden = true; });
$("#btnSaveKeys").onclick = () => {
  state.keys = { canva: $("#kCanva").value.trim(), openrouter: $("#kOpenRouter").value.trim(), mistral: $("#kMistral").value.trim(), gemini: $("#kGemini").value.trim(), groq: $("#kGroq").value.trim() };
  localStorage.setItem("keys", JSON.stringify(state.keys));
  if (window.cloudUser && window.syncUp) window.syncUp();
  openSettings(false);
  refreshStatus();
};
$("#btnTest").onclick = async () => {
  const el = $("#keyStatus");
  el.textContent = "Testando chaves...";
  const vals = { openrouter: $("#kOpenRouter").value.trim(), mistral: $("#kMistral").value.trim(), gemini: $("#kGemini").value.trim(), groq: $("#kGroq").value.trim() };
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
  body.allowSearch = body.allowSearch !== undefined ? body.allowSearch : true;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(keys.openrouter ? { "X-OpenRouter-Key": keys.openrouter } : {}), ...(keys.mistral ? { "X-Mistral-Key": keys.mistral } : {}), ...(keys.gemini ? { "X-Gemini-Key": keys.gemini } : {}), ...(keys.groq ? { "X-Groq-Key": keys.groq } : {}) },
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

// ---------- chat: bolhas ----------
const chatEl = () => $("#chat");
function bubble(text, who, extraClass) {
  $("#welcome").hidden = true;
  const d = document.createElement("div");
  d.className = "msg " + who + (extraClass ? " " + extraClass : "");
  if (who === "ai") {
    d.innerHTML = `<span class="agent-avatar small js-avatar"></span><div class="bubble-text"></div>`;
    d.querySelector(".bubble-text").textContent = text;
    renderAvatarInto(d.querySelector(".js-avatar"));
  } else {
    d.innerHTML = `<div class="bubble-text"></div>`;
    d.querySelector(".bubble-text").textContent = text;
  }
  chatEl().appendChild(d);
  $("#chatScroll").scrollTop = $("#chatScroll").scrollHeight;
  return d;
}
function bubbleNode(node) { // insere um card custom como mensagem
  $("#welcome").hidden = true;
  const d = document.createElement("div");
  d.className = "msg ai";
  d.innerHTML = `<span class="agent-avatar small js-avatar"></span>`;
  d.appendChild(node);
  renderAvatarInto(d.querySelector(".js-avatar"));
  chatEl().appendChild(d);
  $("#chatScroll").scrollTop = $("#chatScroll").scrollHeight;
  return d;
}
function typing() {
  const d = document.createElement("div");
  d.className = "msg ai typing";
  d.innerHTML = `<span class="agent-avatar small js-avatar"></span><div class="bubble-text"><i></i><i></i><i></i></div>`;
  renderAvatarInto(d.querySelector(".js-avatar"));
  chatEl().appendChild(d);
  $("#chatScroll").scrollTop = $("#chatScroll").scrollHeight;
  return d;
}
function offerChip(label, action) {
  const row = document.createElement("div");
  row.className = "quick-row";
  row.style.margin = "0 auto";
  const b = document.createElement("button");
  b.className = "quick-chip";
  b.textContent = label;
  b.onclick = action;
  row.appendChild(b);
  bubbleNode(row);
}
// ---------- animação enquanto o agente trabalha ----------
let workTimer = null, workBtn = null;
function startWork(label, phrases, btn) {
  stopWork(true);
  const list = [label, ...(phrases || [])]; let i = 0;
  document.body.classList.add("working");
  $("#workBar").hidden = false;
  $("#agentWorkingText").textContent = list[0];
  if (btn) { workBtn = btn; btn.classList.add("loading"); btn.disabled = true; }
  if (list.length > 1) workTimer = setInterval(() => { i = (i + 1) % list.length; $("#agentWorkingText").textContent = list[i]; }, 1800);
}
function stopWork(keepBtn) {
  if (workTimer) { clearInterval(workTimer); workTimer = null; }
  document.body.classList.remove("working");
  const b = $("#workBar"); if (b) b.hidden = true;
  if (workBtn && !keepBtn) { workBtn.classList.remove("loading"); workBtn.disabled = false; }
  if (!keepBtn) workBtn = null;
}

// ---------- anexos ----------
$("#btnAttach").onclick = () => $("#fFiles").click();
$("#fFiles").onchange = (e) => {
  state.files.push(...e.target.files);
  $("#fFiles").value = "";
  renderAttach();
};
function renderAttach() {
  const row = $("#attachRow");
  row.hidden = !state.files.length;
  row.innerHTML = "";
  state.files.forEach((f, i) => {
    const chip = document.createElement("span");
    chip.className = "attach-chip";
    chip.innerHTML = (f.type.startsWith("image/") ? "🖼️ " : "📄 ") + `<span></span><button title="Remover">×</button>`;
    chip.querySelector("span").textContent = f.name;
    chip.querySelector("button").onclick = () => { state.files.splice(i, 1); renderAttach(); };
    row.appendChild(chip);
  });
}

// ---------- avatar do agente (orbe estilo Muse) ----------
const AVATAR_CREATURES = [
  [/tubarao|tubaraão/, "🦈"], [/gato|gatinho/, "🐱"], [/cachorro|cao |cão/, "🐶"], [/raposa/, "🦊"], [/panda/, "🐼"], [/urso/, "🐻"], [/coruja/, "🦉"], [/robo|robô|robozinho/, "🤖"], [/fantasma/, "👻"], [/dragao|dragão/, "🐉"], [/unicornio|unicórnio/, "🦄"], [/pinguim/, "🐧"], [/borboleta/, "🦋"], [/abelha/, "🐝"], [/dinossauro|dino/, "🦕"], [/jacare|jacaré/, "🐊"], [/peixe|beta/, "🐠"], [/polvo/, "🐙"], [/dentista|dente|odontolog/, "🦷"], [/formiga/, "🐜"], [/coelho/, "🐰"], [/leao|leão/, "🦁"], [/sapinho|sapo/, "🐸"], [/estrela/, "⭐"], [/sol/, "🌞"], [/lua/, "🌙"], [/foguete/, "🚀"], [/cafe|café/, "☕"], [/morango/, "🍓"], [/sorvete/, "🍦"],
];
const AVATAR_COLORS = { azul:["#38bdf8","#6366f1"], roxo:["#a855f7","#ec4899"], rosa:["#f472b6","#fb923c"], verde:["#34d399","#0ea5e9"], laranja:["#fb923c","#ef4444"], vermelho:["#ef4444","#f59e0b"], amarelo:["#facc15","#fb923c"], dourado:["#f59e0b","#facc15"], preto:["#334155","#312e81"], branco:["#e0f2fe","#fbcfe8"] };
const AVATAR_PALETTES = [["#a78bfa","#f472b6"],["#38bdf8","#a78bfa"],["#34d399","#38bdf8"],["#f472b6","#fb923c"],["#818cf8","#34d399"]];
const AVATAR_ACC = [[/oculos|óculos/, "🕶️"], [/coroa/, "👑"], [/chapeu|chapéu|cowboy/, "🤠"], [/bone|boné/, "🧢"], [/fone|headphone/, "🎧"], [/laco|laço|arco/, "🎀"], [/bebe|bebê/, "🍼"], [/cientista/, "🥽"], [/estrela/, "⭐"]];
function seedOf(s){let h=0;for(const c of String(s))h=(h*31+c.charCodeAt(0))>>>0;return h;}
function plain(s){return String(s).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();}
function deriveAvatar(desc){
  const t = plain(desc || "");
  let emoji = null; for (const [re,e] of AVATAR_CREATURES) if (re.test(t)) { emoji = e; break; }
  let acc = null; for (const [re,e] of AVATAR_ACC) if (re.test(t)) { acc = e; break; }
  let pal = null; for (const [cor,p] of Object.entries(AVATAR_COLORS)) if (plain(cor) && t.includes(plain(cor))) { pal = p; break; }
  if (!pal) pal = AVATAR_PALETTES[seedOf(desc) % AVATAR_PALETTES.length];
  const style = /neon/.test(t) ? "neon" : /pixel/.test(t) ? "pixel" : "";
  return { desc: desc || "Orbe Muse: gradiente alegre, brilhinhos e rostinho simpático.", emoji, acc, c1: pal[0], c2: pal[1], style, img: null };
}
function renderAvatarInto(el, av) {
  if (!el) return;
  const a = av || state.avatar || deriveAvatar("");
  el.className = el.className.replace(/neon|pixel/g,"").trim();
  if (a.style) el.classList.add(a.style);
  if (a.img) { el.innerHTML = `<img src="${a.img}" alt="Avatar do agente">`; el.style.background = ""; return; }
  el.style.background = `linear-gradient(135deg,${a.c1 || "#a78bfa"},${a.c2 || "#f472b6"} 60%,#fb923c)`;
  el.innerHTML = (a.emoji ? `<span class="av-emoji">${a.emoji}</span>` : `<span class="av-face"><span class="av-eyes"><span class="av-eye"></span><span class="av-eye"></span></span><span class="av-mouth"></span></span>`) + `<span class="av-spark s1">✦</span><span class="av-spark s2">✦</span>` + (a.acc ? `<span class="av-acc">${a.acc}</span>` : "");
}
function renderAllAvatars(){
  document.querySelectorAll(".js-avatar").forEach((el) => renderAvatarInto(el));
  document.querySelectorAll("#avatarPresets button").forEach((b) => b.classList.toggle("on", !!state.avatar && b.dataset.desc === state.avatar.desc));
}
function applyAvatar(desc, img) {
  const av = deriveAvatar(desc); if (img) av.img = img;
  state.avatar = av;
  try { localStorage.setItem("avatar", JSON.stringify(av)); } catch (e) { try{ av.img=null; localStorage.setItem("avatar", JSON.stringify(av)); }catch(_){} }
  if (window.cloudUser && window.syncUp) window.syncUp();
  document.querySelectorAll(".js-avatar").forEach((el) => { renderAvatarInto(el); el.classList.remove("morphing"); void el.offsetWidth; el.classList.add("morphing"); });
  renderAllAvatars();
  return av;
}
const AVATAR_PRESETS = [
  ["Muse original", "orbe colorida com brilhinhos"], ["Robô roxo", "robô roxo com óculos"],
  ["Gato aquarela", "gato rosa aquarela"], ["Tubarão azul", "tubarao azul"],
  ["Panda fofo", "panda branco"], ["Dentista", "dente dentista com coroa"],
  ["Unicórnio", "unicornio rosa"], ["Neon", "estrela neon roxa"], ["Pixel", "robo pixel verde"], ["Foguete", "foguete laranja"],
];
function renderPresets(){
  const box = $("#avatarPresets"); if (!box) return;
  box.innerHTML = "";
  for (const [label, desc] of AVATAR_PRESETS) {
    const b = document.createElement("button"); b.type = "button"; b.dataset.desc = desc;
    b.innerHTML = `<span class="agent-avatar small"></span><span>${label}</span>`;
    renderAvatarInto(b.querySelector(".agent-avatar"), deriveAvatar(desc));
    b.onclick = () => { applyAvatar(desc); };
    box.appendChild(b);
  }
}
function detectAvatarRequest(text) {
  const t = String(text || ""); const p = plain(t);
  if (!/(avatar|rosto|foto de perfil|sua imagem|seu visual|sua cara|seu avatar)/.test(p) && !/^(vire|vira|seja|ficar)\b/.test(p)) return null;
  if (/normal|original|padrao|antigo|volta/.test(p) && !/para|como/.test(p)) return { reset: true };
  let m = t.match(/(?:para|como|de que|que seja|seja|vire|vira|ficar(?: como)?)\s+(.+)$/i);
  let desc = m ? m[1].trim() : "";
  if (!desc) { desc = t.replace(/.*avatar/i, "").replace(/^\s*(para|como|de|:|-)+\s*/i, "").trim(); }
  desc = desc.replace(/[.!?]+$/, "").trim();
  return { desc };
}
function extractAvatarDirective(text) {
  const m = String(text).match(/^AVATAR:\s*(.+)$/im);
  return m ? m[1].trim() : null;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function tryAvatarRequest(text) {
  const req = detectAvatarRequest(text); if (!req) return false;
  startWork(req.reset ? "Voltando à minha cara original…" : "Trocando de cara…", ["Escolhendo cores…", "Desenhando meu novo rosto…", "Quase lá…"]);
  await sleep(950);
  if (req.reset) { state.avatar = null; localStorage.removeItem("avatar"); document.querySelectorAll(".js-avatar").forEach((el)=>{renderAvatarInto(el, deriveAvatar("")); el.classList.remove("morphing"); void el.offsetWidth; el.classList.add("morphing");}); renderAllAvatars(); stopWork(); bubble("Pronto! Voltei ao meu avatar orbe Muse original ✨", "ai"); return true; }
  if (!req.desc) { stopWork(); bubble("Claro! Me diga como você quer minha cara nova — ex.: “um robô roxo com óculos” ou “um gato azul”.", "ai"); return false; }
  applyAvatar(req.desc);
  stopWork();
  bubble(`Pronto! Troquei meu avatar para: ${req.desc} ✨`, "ai");
  return true;
}

// ---------- agente: prompt e conversa ----------
const AGENT_SYSTEM = `Você é o AutoPosts, um agente de carrosséis científicos para Instagram (odontologia, público de pacientes e estudantes), dentro de um app de chat.
Fluxo: (1) se o pedido estiver vago, faça um "grill-me": até 5 perguntas essenciais, uma por vez — tema, público, tom, dados/painel, CTA, tamanho e quantidade de slides (padrão: 1080x1350, 8 slides).
(2) Quando o briefing estiver completo, inclua a linha exata "BRIEFING FECHADO" e um resumo de até 6 linhas. O app vai mostrar um botão "Gerar carrossel" para o usuário.
Se precisar de um dado, fonte ou atualização da web, responda SOMENTE com uma linha:
SEARCH: <consulta>
Você receberá os resultados e poderá continuar.
Quando der uma recomendação importante, estimativa ou interpretação de dados clínicos, inclua ao final uma linha "Checagem:" com 1 frase: o que assumiu sem verificar e como confirmar.
Se o usuário pedir para mudar o seu avatar/rosto, inclua uma linha "AVATAR: <descrição curta do novo visual>" (ex.: AVATAR: um robô roxo com óculos) e confirme de forma breve.
Seja direto, educativo e acessível. Português do Brasil.`;

async function runAgentTurn(userText) {
  // Conversa normal (grill-me, ideias, dúvidas)
  state.log.push({ role: "user", content: userText });
  const t = typing();
  startWork("Pensando…", ["Lendo o que você mandou…", "Consultando minhas ideias…", "Pesquisando na web…"]);
  try {
    const r = await api("/api/chat", {
      reasoning: "equilibrado", swarm: false,
      messages: [
        { role: "system", content: AGENT_SYSTEM },
        { role: "user", content: `Arquivos anexados agora: ${state.files.length ? state.files.map((f) => f.name).join(", ") : "nenhum"}. Conversa até agora:\n${state.log.map((m) => (m.role === "user" ? "Usuário: " : "Você: ") + m.content).join("\n")}` },
      ],
    });
    t.remove();
    const avatarDesc = extractAvatarDirective(r.text);
    const cleanText = r.text.replace(/^AVATAR:.*$/im, "").trim() || r.text;
    if (avatarDesc) applyAvatar(avatarDesc);
    state.log.push({ role: "assistant", content: cleanText });
    const web = r.searches && r.searches.length ? `\n(busquei na web: ${r.searches.map((s) => s.query).join("; ")})` : "";
    bubble(cleanText + (avatarDesc ? "\n✨ Avatar atualizado!" : "") + web, "ai");
    if (/BRIEFING FECHADO/i.test(cleanText)) {
      const chipRow = offerChip("⚡ Gerar carrossel", () => { chipRow.remove(); generate(); });
    }
  } catch (e) { t.remove(); bubble("Falha: " + e.message, "ai"); }
  stopWork();
}

// ---------- geração ----------
async function generate() {
  if (state.generating) return;
  state.generating = true;
  const sendBtn = $("#btnSend"); sendBtn.disabled = true;
  startWork("Gerando seu carrossel…", ["Lendo suas fotos e o painel…", "Escrevendo cada slide…", "Montando a legenda…", "Desenhando a estrutura…"]);
  bubble("Gerando seu carrossel agora ⚡", "me");
  try {
    const imgParts = [];
    let pdfTexts = [];
    for (const f of state.files) {
      if (f.type.startsWith("image/") && f.size < 4 * 1024 * 1024) {
        imgParts.push({ type: "image_url", image_url: { url: await readAsDataURL(f) } });
      } else if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) {
        $("#agentWorkingText").textContent = `Lendo o PDF "${f.name}" no servidor…`;
        try {
          const b64 = await readAsDataURL(f);
          const r = await fetch("/api/extract-pdf", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pdfBase64: b64 }) });
          const d = await r.json().catch(() => ({}));
          if (r.ok && d.text) pdfTexts.push(`--- PDF: ${f.name} (${d.pages || "?"} págs) ---\n` + d.text);
        } catch (e) { console.warn("PDF", e); }
      }
    }
    const briefText = `Briefing da conversa:\n${state.log.map((m) => (m.role === "user" ? "Usuário: " : "Você: ") + m.content).join("\n")}\n${pdfTexts.length ? "\nConteúdo dos PDFs anexados (lido no servidor):\n" + pdfTexts.join("\n\n") : ""}\n\nPadrão de tamanho: 1080x1350, salvo se o usuário pedir outro.`;
    const messages = [
      { role: "system", content: "Você cria estruturas de carrossel para Instagram em JSON. Responda APENAS com JSON válido, sem texto fora do JSON." },
      { role: "user", content: imgParts.length ? [{ type: "text", text: briefText }, ...imgParts] : briefText + "\n\nGere JSON: {\"title\":str,\"caption\":str(legenda Instagram com hashtags),\"slides\":[{\"n\":1,\"title\":str,\"text\":str,\"visual\":str,\"imageSlot\":str}]} — a quantidade de slides deve seguir o briefing." },
    ];
    let r;
    if (!imgParts.length) {
      try { r = await runCloudJob({ reasoning: "equilibrado", swarm: false, messages }); }
      catch (e) { $("#agentWorkingText").textContent = "Nuvem falhou (" + e.message + ") — tentando direto…"; r = await api("/api/chat", { reasoning: "equilibrado", swarm: false, messages }); }
    } else r = await api("/api/chat", { reasoning: "equilibrado", swarm: false, messages });
    state.structure = parseJsonLoose(r.text);
    if (!state.structure || !Array.isArray(state.structure.slides)) throw new Error("A IA não devolveu JSON válido. Tente de novo.");
    state.log.push({ role: "assistant", content: "[carrossel gerado: " + (state.structure.title || "") + "]" });
    await renderToChat(r.model, r.swarm);
  } catch (e) { bubble("Falha ao gerar: " + e.message + "\nTente de novo, ou me diga o que ajustar.", "ai"); }
  stopWork(); sendBtn.disabled = false; state.generating = false;
}

// ---------- jobs na nuvem (funciona com o app fechado) ----------
async function pollCloudJob(id, onTick) {
  const t0 = Date.now();
  for (let i = 0; i < 200; i++) {
    const res = await fetch(`/api/jobs?id=${encodeURIComponent(id)}`);
    const d = await res.json().catch(() => ({}));
    if (d.status === "done") return d;
    if (d.status === "error") throw new Error(d.error || "Erro na nuvem");
    if (d.status === "lost") throw new Error("Trabalho perdido na nuvem (instância fria). Gere de novo — com KV configurado isso não acontece.");
    onTick && onTick(Math.round((Date.now() - t0) / 1000));
    await sleep(3000);
  }
  throw new Error("Tempo esgotado aguardando a nuvem (5 min)");
}
async function runCloudJob(body) {
  const keys = state.keys;
  const res = await fetch("/api/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(keys.openrouter ? { "X-OpenRouter-Key": keys.openrouter } : {}), ...(keys.mistral ? { "X-Mistral-Key": keys.mistral } : {}), ...(keys.gemini ? { "X-Gemini-Key": keys.gemini } : {}), ...(keys.groq ? { "X-Groq-Key": keys.groq } : {}) },
    body: JSON.stringify({ action: "create", ...body }),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok || !d.jobId) throw new Error(d.error || "Nuvem indisponível");
  localStorage.setItem("pendingJob", JSON.stringify({ id: d.jobId }));
  $("#agentWorkingText").textContent = `Trabalhando na nuvem ☁️ — pode fechar o app, eu continuo lá.`;
  const out = await pollCloudJob(d.jobId, (s) => { $("#agentWorkingText").textContent = `Trabalhando na nuvem… ${s}s`; });
  localStorage.removeItem("pendingJob");
  return out;
}
async function resumePendingJob() {
  let p = null; try { p = JSON.parse(localStorage.getItem("pendingJob") || "null"); } catch {}
  if (!p || !p.id) return;
  startWork("Retomando seu trabalho na nuvem…", ["Procurando o resultado…", "Quase lá…"]);
  try { const r = await pollCloudJob(p.id); localStorage.removeItem("pendingJob");
    state.structure = parseJsonLoose(r.text);
    if (state.structure && Array.isArray(state.structure.slides)) await renderToChat(r.model, r.swarm);
  }
  catch (e) { localStorage.removeItem("pendingJob"); bubble("Não consegui retomar o trabalho anterior: " + e.message, "ai"); }
  stopWork();
}

// ---------- render: Canva (recomendado) com fallback para o motor próprio ----------
async function renderToChat(model, swarm) {
  const [w, h] = [1080, 1350];
  const card = document.createElement("div");
  card.className = "card-msg bubble-text";
  card.innerHTML = `<div class="carousel-strip"></div><div class="card-caption"></div><div class="card-actions"></div>`;
  const strip = card.querySelector(".carousel-strip");
  const n = state.structure.slides.length;
  for (let i = 0; i < n; i++) { const sk = document.createElement("figure"); sk.className = "page skeleton"; strip.appendChild(sk); }
  const meta = bubbleNode(card);
  card.querySelector(".card-caption").textContent = `Pronto! ${n} slides gerados${model ? " via " + model + (swarm ? " (swarm)" : "") : ""}. Baixe ou me diga o que editar — ex.: "troque o texto do slide 2".`;
  // 1) Canva, se tiver token; 2) senão, motor próprio
  try {
    if (state.keys.canva) {
      $("#agentWorkingText").textContent = "Criando o design no Canva…";
      const { design } = await canvaApi("create", { title: state.structure.title || "Carrossel", width: w, height: h, pageCount: n });
      state.design = design; state.engine = "canva";
      const btId = null; // brand template opcional: edite aqui se quiser autopreenchimento
      if (btId) {
        const data = {};
        state.structure.slides.forEach((s, i) => { data["text" + (i + 1)] = { text: (s.title || "") + "\n\n" + (s.text || "") }; });
        await canvaApi("autofill", { brandTemplateId: btId, data, title: state.structure.title });
      }
      $("#agentWorkingText").textContent = "Exportando as páginas do Canva…";
      const { urls } = await canvaApi("export", { designId: design.id, format: "png" });
      state.pages = urls;
      strip.innerHTML = "";
      const blobs = await Promise.all(urls.map((u) => blobFromExport(u).catch(() => null)));
      blobs.forEach((b, i) => {
        const fig = document.createElement("figure"); fig.className = "page";
        fig.innerHTML = b ? `<img src="${b}" alt="Slide ${i + 1}"><figcaption>Slide ${i + 1}</figcaption>` : `<p class="hint">Slide ${i + 1}: falha ao carregar</p>`;
        strip.appendChild(fig);
      });
    } else throw new Error("sem canva");
  } catch (e) {
    if (state.keys.canva) console.warn("Canva falhou, usando motor próprio:", e);
    try {
      $("#agentWorkingText").textContent = "Renderizando com o motor próprio do AutoPosts…";
      const res = await fetch("/api/render", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ structure: state.structure, width: w, height: h }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Erro " + res.status);
      state.svgPages = d.slides || []; state.engine = "own"; state.design = null;
      strip.innerHTML = "";
      state.svgPages.forEach((svg, i) => {
        const fig = document.createElement("figure"); fig.className = "page";
        fig.innerHTML = `<img alt="Slide ${i + 1}"><figcaption>Slide ${i + 1}</figcaption>`;
        fig.querySelector("img").src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
        strip.appendChild(fig);
      });
    } catch (e2) {
      card.querySelector(".card-caption").textContent = "Criei a estrutura, mas não consegui renderizar as páginas: " + e2.message;
    }
  }
  // ações de download
  const actions = card.querySelector(".card-actions");
  for (const fmt of ["png", "jpg", "pdf"]) {
    const b = document.createElement("button");
    b.className = "btn ghost slim"; b.textContent = "Baixar " + fmt.toUpperCase();
    b.onclick = () => exportCarousel(fmt, b);
    actions.appendChild(b);
  }
  $("#chatScroll").scrollTop = $("#chatScroll").scrollHeight;
}

// ---------- exportação ----------
async function exportCarousel(fmt, btn) {
  btn.disabled = true;
  try {
    if (state.engine === "own" && state.svgPages.length) {
      startWork(`Preparando seu ${fmt.toUpperCase()}…`, ["Convertendo os slides…", "Montando o arquivo…"], btn);
      if (fmt === "pdf") {
        const win = window.open("", "_blank");
        if (!win) throw new Error("O navegador bloqueou a janela do PDF — permita pop-ups neste site.");
        const imgs = state.svgPages.map((s) => `<img src="${"data:image/svg+xml;charset=utf-8," + encodeURIComponent(s)}">`).join("");
        win.document.write(`<html><head><title>carrossel.pdf</title><style>@page{margin:0}body{margin:0}img{display:block;width:100vw;height:100vh;object-fit:contain;page-break-after:always;background:#fff}@media print{body{-webkit-print-color-adjust:exact}}</style></head><body>${imgs}<script>window.onload=()=>setTimeout(()=>window.print(),600)<\/script></body></html>`);
        win.document.close();
      } else {
        for (let i = 0; i < state.svgPages.length; i++) {
          const blob = await svgPageToBlob(state.svgPages[i], fmt === "jpg" ? "image/jpeg" : "image/png");
          downloadBlob(blob, `carrossel-slide-${i + 1}.${fmt}`);
          await sleep(350);
        }
      }
    } else if (state.design) {
      startWork(`Preparando seu ${fmt.toUpperCase()}…`, ["Exportando do Canva…", "Montando o arquivo…"], btn);
      const { urls } = await canvaApi("export", { designId: state.design.id, format: fmt });
      const link = document.createElement("a");
      if (urls.length === 1) { link.href = await blobFromExport(urls[0]); link.download = `carrossel.${fmt}`; link.click(); }
      else for (let i = 0; i < urls.length; i++) { link.href = await blobFromExport(urls[i]); link.download = `carrossel-slide-${i + 1}.${fmt}`; link.click(); await sleep(400); }
    } else bubble("Ainda não há um carrossel para exportar — peça um primeiro.", "ai");
  } catch (e) { bubble("Falha na exportação: " + e.message, "ai"); }
  stopWork(); btn.disabled = false;
}
async function svgPageToBlob(svg, type) {
  const img = new Image();
  const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
  const c = document.createElement("canvas");
  c.width = img.naturalWidth || 1080; c.height = img.naturalHeight || 1350;
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob(res, type, 0.92));
}
function downloadBlob(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}

// ---------- edição pelo chat ----------
async function editCarousel(userText) {
  const t = typing();
  startWork("Aplicando sua edição…", ["Entendendo o ajuste…", "Atualizando os slides…", "Re-renderizando…"]);
  try {
    const r = await api("/api/chat", {
      reasoning: "equilibrado", swarm: false,
      messages: [
        { role: "system", content: "Você edita estruturas de carrossel. Recebe o JSON atual e um pedido de edição; responde APENAS com o JSON atualizado no mesmo formato." },
        { role: "user", content: `JSON atual:\n${JSON.stringify(state.structure)}\n\nPedido: ${userText}` },
      ],
    });
    const novo = parseJsonLoose(r.text);
    if (!novo || !Array.isArray(novo.slides)) throw new Error("Edição não retornou JSON válido.");
    state.structure = novo; t.remove();
    bubble("Editado via " + r.model + ". Atualizando o preview aqui…", "ai");
    await renderToChat(r.model, false);
  } catch (e) { t.remove(); bubble("Falha na edição: " + e.message, "ai"); }
  stopWork();
}

// ---------- entrada principal do chat ----------
const NEW_DECK = /(crie|criar|faça|fazer|gere|gerar|novo|quero um|monte|montar)\b.*\b(carrossel|post|carousel)/i;
async function chatSend() {
  const input = $("#chatInput");
  const t = input.value.trim();
  if (!t || state.generating) return;
  input.value = "";
  bubble(t, "me");
  if (await tryAvatarRequest(t)) return;
  if (detectAvatarRequest(t)) return;
  // com carrossel já criado, mensagens são edições — salvo se pedir outro
  if (state.structure && !NEW_DECK.test(t)) { state.log.push({ role: "user", content: t }); await editCarousel(t); return; }
  await runAgentTurn(t);
  // se o usuário mandou texto + arquivos e a conversa já fecha o briefing, oferece gerar
}
$("#btnSend").onclick = chatSend;
$("#chatInput").onkeydown = (e) => { if (e.key === "Enter") chatSend(); };
$("#welcomeChips").addEventListener("click", (e) => {
  const b = e.target.closest(".chip-lg"); if (!b) return;
  $("#chatInput").value = b.dataset.fill;
  chatSend();
});

// ---------- painel do avatar ----------
$("#btnAvatar").onclick = () => { $("#avatarPanel").hidden = false; renderPresets(); renderAllAvatars(); };
$("#btnCloseAvatar").onclick = () => { $("#avatarPanel").hidden = true; };
$("#avatarPanel").addEventListener("click", (e) => { if (e.target.id === "avatarPanel") e.currentTarget.hidden = true; });
$("#btnAvatarAsk").onclick = async () => {
  const v = $("#avatarPrompt").value.trim(); if (!v) return;
  const done = await tryAvatarRequest(/avatar|rosto|cara/i.test(v) ? v : "troque seu avatar para " + v);
  $("#avatarPrompt").value = "";
  if (done) setTimeout(() => { $("#avatarPanel").hidden = true; }, 650);
};
$("#avatarPrompt").onkeydown = (e) => { if (e.key === "Enter") $("#btnAvatarAsk").click(); };
$("#avatarUpload").onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  const url = await readAsDataURL(f);
  const img = new Image(); img.onload = () => { const c = document.createElement("canvas"); const s = Math.min(1, 256 / Math.max(img.width, img.height)); c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s)); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); applyAvatar("Foto enviada por você", c.toDataURL("image/jpeg", 0.85)); }; img.src = url;
};

// ---------- util ----------
function readAsDataURL(f) { return new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(f); }); }
function parseJsonLoose(t) {
  try { return JSON.parse(t); } catch {}
  const m = t.match(/\{[\s\S]*\}/);
  try { return m ? JSON.parse(m[0]) : null; } catch { return null; }
}

// ---------- PWA ----------
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
renderPresets(); renderAllAvatars();
refreshStatus();
resumePendingJob();
