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
  svgPages: [],
  engine: null,
  step: 1,
  avatar: JSON.parse(localStorage.getItem("avatar") || "null"),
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
function openSettings(v) { $("#settings").hidden = !v; if (v) { $("#kCanva").value = state.keys.canva || ""; $("#kOpenRouter").value = state.keys.openrouter || ""; $("#kMistral").value = state.keys.mistral || ""; $("#kGemini").value = state.keys.gemini || ""; $("#kGroq").value = state.keys.groq || ""; } }
$("#btnSettings").onclick = () => openSettings(true);
$("#btnCloseSettings").onclick = () => openSettings(false);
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
  if (body.allowSearch === undefined && state.brief) body.allowSearch = !!state.brief.web;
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

function refreshStatus() {
  const hasAi = state.keys.openrouter || state.keys.mistral || state.keys.gemini || state.keys.groq;
  $("#connStatus").textContent = (hasAi ? "IA conectada" : "Configure uma chave de IA") + (state.keys.canva ? " · Canva conectado" : " · Canva desconectado");
}

// ---------- passo 1: briefing ----------
$("#fFiles").onchange = (e) => {
  state.files = [...e.target.files];
  $("#fileList").innerHTML = state.files.map((f, i) => `<span class="chip">${f.name} <button data-i="${i}">×</button></span>`).join("");
  $("#fileList").querySelectorAll("button").forEach((b) => (b.onclick = () => { state.files.splice(+b.dataset.i, 1); $("#fFiles").value = ""; b.parentElement.remove(); }));
};
function readBriefFromForm() {
  return {
    size: $("#fSize").value, slides: +$("#fSlides").value || 6, reasoning: $("#fReasoning").value,
    swarm: $("#fSwarm").checked, web: $("#fWeb").checked, text: $("#fBrief").value.trim(), files: state.files.map((f) => f.name),
  };
}
function ensureBrief() {
  if (!state.brief) state.brief = readBriefFromForm();
  return state.brief;
}
$("#btnToGrill").onclick = () => {
  state.brief = readBriefFromForm();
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
Se o usuário pedir para mudar o seu avatar/rosto, inclua uma linha "AVATAR: <descrição curta do novo visual em português>" (ex.: AVATAR: um robô roxo com óculos) e confirme de forma breve.
Seja direto, educativo e acessível. Português do Brasil.`;

function bubble(chatEl, text, who) {
  const d = document.createElement("div");
  d.className = "msg " + who + " pop";
  if (who === "ai") {
    d.innerHTML = `<span class="agent-avatar small js-avatar"></span><span class="bubble-text"></span>`;
    d.querySelector(".bubble-text").textContent = text;
    renderAvatarInto(d.querySelector(".js-avatar"));
  } else d.textContent = text;
  chatEl.appendChild(d);
  chatEl.scrollTop = chatEl.scrollHeight;
  return d;
}
function showTyping(chatEl) {
  const d = document.createElement("div");
  d.className = "msg ai typing";
  d.innerHTML = `<span class="agent-avatar small js-avatar"></span><span class="bubble-text"><i></i><i></i><i></i></span>`;
  renderAvatarInto(d.querySelector(".js-avatar"));
  chatEl.appendChild(d); chatEl.scrollTop = chatEl.scrollHeight;
  return d;
}
// ---------- avatar do agente (inspirado no Muse: orbe colorida com vida) ----------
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
  const d = $("#avatarDesc"); if (d) d.textContent = (state.avatar && state.avatar.desc) || deriveAvatar("").desc;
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
async function tryAvatarRequest(text, chatEl) {
  const req = detectAvatarRequest(text); if (!req) return false;
  startWork(req.reset ? "Voltando à minha cara original…" : "Trocando de cara…", ["Escolhendo cores…", "Desenhando meu novo rosto…", "Quase lá…"]);
  await sleep(950);
  if (req.reset) { state.avatar = null; localStorage.removeItem("avatar"); document.querySelectorAll(".js-avatar").forEach((el)=>{renderAvatarInto(el, deriveAvatar("")); el.classList.remove("morphing"); void el.offsetWidth; el.classList.add("morphing");}); renderAllAvatars(); stopWork(); if (chatEl) bubble(chatEl, "Pronto! Voltei ao meu avatar orbe Muse original ✨", "ai"); return true; }
  if (!req.desc) { stopWork(); if (chatEl) bubble(chatEl, "Claro! Me diga como você quer minha cara nova — ex.: “um robô roxo com óculos” ou “um gato azul”.", "ai"); return false; }
  applyAvatar(req.desc);
  stopWork();
  if (chatEl) bubble(chatEl, `Pronto! Troquei meu avatar para: ${req.desc} ✨`, "ai");
  return true;
}

// ---------- animações enquanto o agente trabalha ----------
let workTimer = null, workBtn = null;
function startWork(label, phrases, btn) {
  stopWork(true);
  const list = [label, ...(phrases || [])]; let i = 0;
  document.body.classList.add("working");
  $("#agentWorking").hidden = false; $("#workBar").hidden = false;
  $("#agentWorkingText").textContent = list[0];
  $("#agentStateDot")?.classList.replace("idle", "working");
  if (btn) { workBtn = btn; btn.classList.add("loading"); btn.disabled = true; }
  if (list.length > 1) workTimer = setInterval(() => { i = (i + 1) % list.length; $("#agentWorkingText").textContent = list[i]; }, 1800);
}
function stopWork(keepBtn) {
  if (workTimer) { clearInterval(workTimer); workTimer = null; }
  document.body.classList.remove("working");
  const w = $("#agentWorking"), b = $("#workBar"); if (w) w.hidden = true; if (b) b.hidden = true;
  $("#agentStateDot")?.classList.replace("working", "idle");
  if (workBtn && !keepBtn) { workBtn.classList.remove("loading"); workBtn.disabled = false; }
  if (!keepBtn) workBtn = null;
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
  if (await tryAvatarRequest(t, $("#grillChat"))) return;
  if (detectAvatarRequest(t)) return; // pediu troca sem descrever: já respondi pedindo a descrição
  state.grillLog.push({ role: "user", content: t });
  const btn = $("#grillSend"); btn.disabled = true;
  const typing = showTyping($("#grillChat"));
  const brief = ensureBrief();
  startWork("Pensando na sua pergunta…", ["Lendo o briefing…", "Consultando minhas ideias…", brief.web ? "Pesquisando na web…" : "Montando a próxima pergunta…"], btn);
  try {
    const r = await api("/api/chat", {
      reasoning: brief.reasoning, swarm: brief.swarm,
      messages: [{ role: "system", content: AGENT_SYSTEM },
        { role: "user", content: `Briefing: ${JSON.stringify(brief)}. Conversa até agora:\n${state.grillLog.map((m) => (m.role === "user" ? "Usuário: " : "Você: ") + (m.content)).join("\n")}` }],
    });
    const avatarDesc = extractAvatarDirective(r.text);
    const cleanText = r.text.replace(/^AVATAR:.*$/im, "").trim() || r.text;
    if (avatarDesc) applyAvatar(avatarDesc);
    state.grillLog.push({ role: "assistant", content: cleanText });
    const web = r.searches && r.searches.length ? `\n(buscou na web: ${r.searches.map((s) => s.query).join("; ")})` : "";
    typing.remove();
    bubble($("#grillChat"), cleanText + (avatarDesc ? "\n✨ Avatar atualizado!" : "") + web + `\n— ${r.model}${r.swarm ? " (swarm)" : ""}`, "ai");
    $("#modelBadge").textContent = `IA ativa: ${r.model}${r.swarm ? " · swarm" : ""}`;
  } catch (e) { typing.remove(); bubble($("#grillChat"), "Falha: " + e.message, "ai"); }
  stopWork(); btn.disabled = false;
}
$("#grillSend").onclick = grillSend;
$("#grillInput").onkeydown = (e) => e.key === "Enter" && grillSend();
$("#grillFinish").onclick = () => { goStep(3); $("#canvaRow").hidden = false; };

// ---------- passo 3: geração ----------
function genStatus(t, isErr) {
  const s = $("#genStatus");
  s.hidden = false;
  s.textContent = t;
  s.classList.toggle("err", !!isErr);
}
// Geração na nuvem: dispara o job na Vercel e acompanha sem travar a tela.
// Se fechar o app, ao reabrir ele retoma o acompanhamento pelo id salvo.
function applyGenerated(r) {
  state.structure = parseJsonLoose(r.text);
  if (!state.structure || !Array.isArray(state.structure.slides)) throw new Error("A IA não devolveu JSON válido. Tente novamente.");
  renderStructure();
  $("#modelBadge").textContent = `IA ativa: ${r.model}${r.swarm ? " · swarm" : ""}`;
  genStatus(`Estrutura criada (${state.structure.slides.length} slides) via ${r.model}${r.swarm ? " (swarm)" : ""}.`);
}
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
  localStorage.setItem("pendingJob", JSON.stringify({ id: d.jobId, brief: state.brief }));
  genStatus(`Trabalho enviado para a nuvem ☁️${d.cloud ? " (com KV: sobrevive até com o app fechado)" : ""} Pode fechar o app — ao reabrir, eu retomo daqui.`);
  const out = await pollCloudJob(d.jobId, (s) => genStatus(`Trabalhando na nuvem… ${s}s — pode fechar o app, eu continuo lá.`));
  localStorage.removeItem("pendingJob");
  return out;
}
async function resumePendingJob() {
  let p = null; try { p = JSON.parse(localStorage.getItem("pendingJob") || "null"); } catch {}
  if (!p || !p.id) return;
  if (p.brief) state.brief = p.brief;
  goStep(3);
  startWork("Retomando seu trabalho na nuvem…", ["Procurando o resultado…", "Quase lá…"]);
  genStatus("Retomando o trabalho que estava rodando na nuvem…");
  try { const r = await pollCloudJob(p.id); localStorage.removeItem("pendingJob"); applyGenerated(r); }
  catch (e) { localStorage.removeItem("pendingJob"); genStatus("Não consegui retomar: " + e.message, true); }
  stopWork();
}
$("#btnGenerate").onclick = async () => {
  const brief = ensureBrief();
  $("#btnGenerate").disabled = true;
  startWork("Gerando seu carrossel…", ["Lendo suas fotos e o painel…", "Escrevendo cada slide…", "Montando a legenda…", brief.web ? "Conferindo dados na web…" : "Desenhando a estrutura…"], $("#btnGenerate"));
  genStatus("Gerando estrutura com a IA (com troca automática de modelo se algum falhar)...");
  const imgParts = [];
  let pdfTexts = [];
  for (const f of state.files) {
    if (f.type.startsWith("image/") && f.size < 4 * 1024 * 1024) {
      imgParts.push({ type: "image_url", image_url: { url: await readAsDataURL(f) } });
    } else if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) {
      genStatus(`Lendo o PDF "${f.name}" no servidor…`);
      try {
        const b64 = await readAsDataURL(f);
        const r = await fetch("/api/extract-pdf", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pdfBase64: b64 }) });
        const d = await r.json().catch(() => ({}));
        if (r.ok && d.text) pdfTexts.push(`--- PDF: ${f.name} (${d.pages || "?"} págs) ---\n` + d.text);
      } catch (e) { genStatus(`Não consegui ler o PDF "${f.name}": ` + e.message, true); }
    }
  }
  const briefText = `Briefing: ${JSON.stringify(state.brief)}\nRespostas do grill-me:\n${state.grillLog.map((m) => m.content).join("\n")}\n${$("#fDesignPrompt").value ? "Direção visual: " + $("#fDesignPrompt").value : ""}\n${pdfTexts.length ? "\nConteúdo dos PDFs anexados (lido no servidor):\n" + pdfTexts.join("\n\n") : ""}`;
  const messages = [
    { role: "system", content: "Você cria estruturas de carrossel para Instagram em JSON. Responda APENAS com JSON válido, sem texto fora do JSON." },
    { role: "user", content: imgParts.length ? [{ type: "text", text: briefText }, ...imgParts] : briefText + "\n\nGere JSON: {\"title\":str,\"caption\":str(legenda Instagram com hashtags),\"slides\":[{\"n\":1,\"title\":str,\"text\":str,\"visual\":str,\"imageSlot\":str}]} com exatamente " + state.brief.slides + " slides." },
  ];
  try {
    let r;
    if (!imgParts.length) {
      try { r = await runCloudJob({ reasoning: state.brief.reasoning, swarm: state.brief.swarm, messages }); }
      catch (e) { localStorage.removeItem("pendingJob"); genStatus("Nuvem falhou (" + e.message + ") — tentando direto…"); r = await api("/api/chat", { reasoning: state.brief.reasoning, swarm: state.brief.swarm, messages }); }
    } else r = await api("/api/chat", { reasoning: state.brief.reasoning, swarm: state.brief.swarm, messages });
    applyGenerated(r);
  } catch (e) { genStatus("Falha: " + e.message, true); }
  stopWork(); $("#btnGenerate").disabled = false;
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
  $("#canvaRow").hidden = false;
}

// ---------- Canva: criar + renderizar dentro do app ----------
$("#btnCanva").onclick = async () => {
  if (!state.structure || !Array.isArray(state.structure.slides) || !state.structure.slides.length) {
    genStatus("Primeiro gere a estrutura do carrossel acima antes de criar o design.", true);
    return;
  }
  const brief = ensureBrief();
  const btn = $("#btnCanva");
  btn.disabled = true;
  startWork("Falando com o Canva IA…", ["Criando o design no tamanho certo…", "Montando as páginas…", "Renderizando para mostrar aqui…"], btn);
  genStatus("Criando design no Canva...");
  try {
    const [w, h] = brief.size.split("x").map(Number);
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
    state.engine = "canva";
    await renderExport();
  } catch (e) {
    genStatus("Canva falhou (" + e.message + ") — usando o motor próprio do AutoPosts…");
    try { await ownRender(); } catch (err2) { genStatus("Falha ao renderizar: " + err2.message, true); }
  }
  stopWork(); btn.disabled = false;
};

// ---------- motor próprio do AutoPosts (sem Canva): SVG -> preview + download ----------
$("#btnConnectCanva").onclick = () => openSettings(true);
$("#btnOwn").onclick = async () => {
  $("#btnOwn").disabled = true;
  try { await ownRender(); } catch (e) { genStatus("Falha ao renderizar: " + e.message, true); }
  $("#btnOwn").disabled = false;
};
async function ownRender() {
  startWork("Montando seu carrossel aqui no app…", ["Desenhando cada slide…", "Ajustando tipografia e cores…", "Quase pronto…"]);
  genStatus("Renderizando com o motor próprio do AutoPosts...");
  const [w, h] = (state.brief ? state.brief.size : "1080x1350").split("x").map(Number);
  const res = await fetch("/api/render", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ structure: state.structure, width: w, height: h }) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error || "Erro " + res.status);
  state.svgPages = d.slides || [];
  state.engine = "own";
  state.design = null;
  const pv = $("#preview");
  pv.innerHTML = "";
  state.svgPages.forEach((svg, i) => {
    const fig = document.createElement("figure");
    fig.className = "page";
    fig.innerHTML = `<img alt="Slide ${i + 1}"><figcaption>Slide ${i + 1}</figcaption>`;
    fig.querySelector("img").src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    pv.appendChild(fig);
  });
  $("#exportRow").hidden = false;
  goStep(4);
  genStatus(`Preview pronto: ${state.svgPages.length} páginas renderizadas dentro do app (motor próprio). Quer acabamento editável? Conecte o Canva nas configurações.`);
  stopWork();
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

async function renderExport() {
  if (!state.design) return;
  startWork("Renderizando as páginas…", ["Exportando em PNG…", "Trazendo as imagens para dentro do app…", "Montando o preview…"]);
  genStatus("Exportando páginas do design...");
  const pv0 = $("#preview"); pv0.innerHTML = ""; for (let i = 0; i < (state.structure?.slides.length || 3); i++) { const sk = document.createElement("div"); sk.className = "page skeleton"; pv0.appendChild(sk); } goStep(4);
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
  stopWork();
}

// ---------- exportação / download ----------
document.querySelectorAll(".export").forEach((b) => (b.onclick = async () => {
  b.disabled = true;
  const fmt = b.dataset.fmt;
  try {
    if (state.engine === "own" && state.svgPages.length) {
      startWork(`Preparando seu ${fmt.toUpperCase()}…`, ["Convertendo os slides…", "Montando o arquivo para baixar…"], b);
      if (fmt === "pdf") {
        // PDF sem dependências: abre uma folha por slide no navegador e chama a impressão (salvar como PDF).
        const win = window.open("", "_blank");
        if (!win) throw new Error("O navegador bloqueou a janela do PDF — permita pop-ups neste site.");
        const imgs = state.svgPages.map((s) => `<img src="${"data:image/svg+xml;charset=utf-8," + encodeURIComponent(s)}">`).join("");
        win.document.write(`<html><head><title>carrossel.pdf</title><style>@page{margin:0}body{margin:0}img{display:block;width:100vw;height:100vh;object-fit:contain;page-break-after:always;background:#fff}@media print{body{-webkit-print-color-adjust:exact}}</style></head><body>${imgs}<script>window.onload=()=>setTimeout(()=>window.print(),600)<\/script></body></html>`);
        win.document.close();
      } else {
        for (let i = 0; i < state.svgPages.length; i++) {
          const blob = await svgPageToBlob(state.svgPages[i], fmt === "jpg" ? "image/jpeg" : "image/png");
          downloadBlob(blob, `carrossel-slide-${i + 1}.${fmt}`);
          await new Promise((r) => setTimeout(r, 350));
        }
      }
    } else if (state.design) {
      startWork(`Preparando seu ${fmt.toUpperCase()}…`, ["Exportando do Canva…", "Montando o arquivo para baixar…"], b);
      const { urls } = await canvaApi("export", { designId: state.design.id, format: fmt });
      const link = document.createElement("a");
      if (urls.length === 1) {
        link.href = await blobFromExport(urls[0]);
        link.download = `carrossel.${fmt}`;
        link.click();
      } else {
        for (let i = 0; i < urls.length; i++) {
          link.href = await blobFromExport(urls[i]);
          link.download = `carrossel-slide-${i + 1}.${fmt}`;
          link.click();
          await new Promise((r) => setTimeout(r, 400));
        }
      }
    }
  } catch (e) { genStatus("Falha na exportação: " + e.message, true); goStep(3); }
  stopWork(); b.disabled = false;
}));

// ---------- passo 4: edição via IA + Canva ----------
async function editSend() {
  const t = $("#editInput").value.trim();
  if (!t) return;
  $("#editInput").value = "";
  bubble($("#editChat"), t, "me");
  if (await tryAvatarRequest(t, $("#editChat"))) return;
  if (detectAvatarRequest(t)) return;
  if (!state.structure) { bubble($("#editChat"), "Primeiro gere a estrutura do carrossel no passo 3 — aí eu edito mostro o novo preview aqui.", "ai"); return; }
  const btn = $("#editSend"); btn.disabled = true;
  const typing = showTyping($("#editChat"));
  startWork("Aplicando sua edição…", ["Entendendo o ajuste…", "Atualizando os slides…", "Reaplicando no Canva…"], btn);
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
    state.structure = novo; typing.remove();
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
    } else if (state.engine === "own" && state.svgPages.length) {
      await ownRender();
    } else goStep(3);
  } catch (e) { typing.remove(); bubble($("#editChat"), "Falha na edição: " + e.message, "ai"); }
  stopWork(); btn.disabled = false;
}
$("#editSend").onclick = editSend;
$("#editInput").onkeydown = (e) => e.key === "Enter" && editSend();

// ---------- painel do avatar ----------
$("#agentAvatarBtn").onclick = () => { $("#avatarPanel").hidden = false; renderPresets(); renderAllAvatars(); };
$("#btnCloseAvatar").onclick = () => { $("#avatarPanel").hidden = true; };
$("#avatarPanel").addEventListener("click", (e) => { if (e.target.id === "avatarPanel") e.currentTarget.hidden = true; });
$("#btnAvatarAsk").onclick = async () => {
  const v = $("#avatarPrompt").value.trim(); if (!v) return;
  const done = await tryAvatarRequest(/avatar|rosto|cara/i.test(v) ? v : "troque seu avatar para " + v, null);
  $("#avatarPrompt").value = "";
  if (done) setTimeout(() => { $("#avatarPanel").hidden = true; }, 650);
};
$("#avatarPrompt").onkeydown = (e) => e.key === "Enter" && $("#btnAvatarAsk").click();
$("#avatarUpload").onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  const url = await readAsDataURL(f);
  const img = new Image(); img.onload = () => { const c = document.createElement("canvas"); const s = Math.min(1, 256 / Math.max(img.width, img.height)); c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s)); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); applyAvatar("Foto enviada por você", c.toDataURL("image/jpeg", 0.85)); }; img.src = url;
};

// ---------- PWA ----------
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
renderPresets(); renderAllAvatars();
refreshStatus();
resumePendingJob();
