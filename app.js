// AutoPosts — Orquestrador conversacional único (Muse & Gemini)
(function () {
  const Logic = window.AutoPostsLogic;
  const PdfBuilder = window.AutoPostsPdf;
  const $ = (s) => document.querySelector(s);

  const AGENT_SYSTEM = `Você é o AutoPosts, um assistente conversacional especializado em transformar painéis científicos, PDFs e temas de odontologia em carrosséis prontos para o Instagram.
Como trabalhar nesta conversa única:
1. Seja conversacional, claro e direto em português do Brasil, com tom educativo e acessível para pacientes e estudantes.
2. Quando o usuário mandar uma ideia, imagem ou PDF pela primeira vez e ainda faltarem detalhes importantes (público, tom, foco clínico ou CTA), faça um "grill-me": faça 1 ou 2 perguntas objetivas por vez (nunca um interrogatório longo).
3. Se o usuário já deu informação suficiente ou disser para gerar, ou quando fechar o briefing, responda resumindo em até 4 linhas e adicione em uma linha separada exatamente:
ACTION: GENERATE
4. Se o usuário tiver busca na web ativa e você precisar confirmar dados ou fontes atuais, responda SOMENTE com:
SEARCH: <consulta objetiva>
5. Quando der recomendações clínicas ou interpretar dados, termine com uma linha:
Checagem: <o que você assumiu sem verificar e como confirmar>
6. Se o usuário pedir para mudar sua aparência/avatar, inclua:
AVATAR: <descrição curta do novo visual em português>
Nunca invente links nem finja que já gerou os slides sem emitir ACTION: GENERATE.`;

  function uid() {
    return "c_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
  }

  function loadJson(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
  }

  const state = {
    theme: localStorage.getItem("theme") === "dark" ? "dark" : "light",
    brandTemplate: localStorage.getItem("autoposts_brand_template") || "",
    envProviders: {},
    avatar: loadJson("avatar", null),
    conversations: loadJson("autoposts_conversations_v2", []),
    activeId: localStorage.getItem("autoposts_active_conv") || null,
    attachments: [],
    working: false,
    lightbox: { images: [], index: 0 },
  };

  function createConversation() {
    const conv = {
      id: uid(),
      title: "Nova conversa",
      settings: Logic.createDefaultSettings(),
      messages: [],
      structure: null,
      pendingJobId: null,
      updatedAtMs: Date.now(),
    };
    if (state.brandTemplate) conv.settings.brandTemplate = state.brandTemplate;
    return conv;
  }

  function ensureActiveConversation() {
    if (!Array.isArray(state.conversations) || !state.conversations.length) {
      const fresh = createConversation();
      state.conversations = [fresh];
      state.activeId = fresh.id;
    }
    let active = state.conversations.find((c) => c.id === state.activeId);
    if (!active) {
      active = state.conversations[0];
      state.activeId = active.id;
    }
    return active;
  }

  function persistLocal(conv) {
    if (conv) conv.updatedAtMs = Date.now();
    // Strip heavy temporary SVG/blob arrays before saving to localStorage
    const lean = state.conversations.slice(0, 30).map((c) => ({
      ...c,
      messages: (c.messages || []).slice(-60).map((m) => ({
        ...m,
        attachments: (m.attachments || []).map((a) => ({ name: a.name, kind: a.kind })),
      })),
    }));
    saveJson("autoposts_conversations_v2", lean);
    if (state.activeId) localStorage.setItem("autoposts_active_conv", state.activeId);
  }

  async function syncConversationCloud(conv) {
    if (!conv || !window.AutoPostsCloud || !window.AutoPostsCloud.getUser()) return;
    try {
      await window.AutoPostsCloud.saveConversation(conv);
    } catch (e) {
      console.warn("Cloud conversation sync failed:", e);
    }
  }

  async function syncProfileCloud() {
    if (!window.AutoPostsCloud || !window.AutoPostsCloud.getUser()) return;
    try {
      await window.AutoPostsCloud.saveUserProfile({
        theme: state.theme,
        avatar: state.avatar,
      });
    } catch (e) {
      console.warn("Cloud profile sync failed:", e);
    }
  }

  function showToast(msg) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      el.hidden = true;
    }, 2800);
  }

  // ---------- Tema Claro / Escuro ----------
  function applyTheme(next) {
    state.theme = next === "dark" ? "dark" : "light";
    document.documentElement.classList.toggle("dark", state.theme === "dark");
    localStorage.setItem("theme", state.theme);
  }

  $("#btnTheme").onclick = () => {
    applyTheme(state.theme === "dark" ? "light" : "dark");
    syncProfileCloud();
  };

  // ---------- Sidebar recolhivel ----------
  function isMobile() {
    return window.matchMedia("(max-width: 899px)").matches;
  }

  function setSidebarOpenMobile(open) {
    document.body.classList.toggle("sidebar-open-mobile", open);
    $("#sidebarBackdrop").hidden = !open;
    $("#btnToggleSidebar").setAttribute("aria-expanded", String(open));
  }

  $("#btnToggleSidebar").onclick = () => {
    if (isMobile()) {
      const open = !document.body.classList.contains("sidebar-open-mobile");
      setSidebarOpenMobile(open);
    } else {
      const collapsed = document.body.classList.toggle("sidebar-collapsed");
      $("#btnToggleSidebar").setAttribute("aria-expanded", String(!collapsed));
    }
  };
  $("#btnCloseSidebarMobile").onclick = () => setSidebarOpenMobile(false);
  $("#sidebarBackdrop").onclick = () => setSidebarOpenMobile(false);

  // ---------- Avatar Muse ----------
  function renderAvatarInto(el, av) {
    if (!el) return;
    const a = av || state.avatar || Logic.deriveAvatar("");
    el.className = el.className.replace(/\b(neon|pixel)\b/g, "").trim();
    if (a.style) el.classList.add(a.style);
    if (a.img) {
      el.style.background = "";
      el.innerHTML = `<img src="${Logic.escapeHtml(a.img)}" alt="Avatar do agente">`;
      return;
    }
    el.style.background = `linear-gradient(135deg, ${a.c1 || "#0f766e"}, ${a.c2 || "#14b8a6"} 60%, #38bdf8)`;
    el.innerHTML =
      (a.emoji
        ? `<span class="av-emoji">${Logic.escapeHtml(a.emoji)}</span>`
        : `<span class="av-face"><span class="av-eyes"><span class="av-eye"></span><span class="av-eye"></span></span><span class="av-mouth"></span></span>`) +
      (a.acc ? `<span class="av-acc">${Logic.escapeHtml(a.acc)}</span>` : "");
  }

  function renderAllAvatars() {
    document.querySelectorAll(".js-avatar").forEach((el) => renderAvatarInto(el));
    const descEl = $("#avatarDesc");
    if (descEl) descEl.textContent = (state.avatar && state.avatar.desc) || Logic.deriveAvatar("").desc;
    document.querySelectorAll("#avatarPresets button").forEach((b) => {
      b.classList.toggle("on", Boolean(state.avatar && b.dataset.desc === state.avatar.desc));
    });
  }

  function renderAvatarPresets() {
    const box = $("#avatarPresets");
    if (!box) return;
    box.innerHTML = "";
    for (const [label, desc] of Logic.AVATAR_PRESETS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.desc = desc;
      btn.innerHTML = `<span class="agent-avatar mini"></span><span>${Logic.escapeHtml(label)}</span>`;
      renderAvatarInto(btn.querySelector(".agent-avatar"), Logic.deriveAvatar(desc));
      btn.onclick = () => {
        applyAvatar(desc);
        showToast("Avatar atualizado");
      };
      box.appendChild(btn);
    }
  }

  function applyAvatar(desc, imgData) {
    const av = Logic.deriveAvatar(desc);
    if (imgData) av.img = imgData;
    state.avatar = av;
    saveJson("avatar", av);
    document.querySelectorAll(".js-avatar").forEach((el) => {
      renderAvatarInto(el);
      el.classList.remove("morphing");
      void el.offsetWidth;
      el.classList.add("morphing");
    });
    renderAllAvatars();
    syncProfileCloud();
    return av;
  }

  function resetAvatar() {
    state.avatar = null;
    localStorage.removeItem("avatar");
    renderAllAvatars();
    syncProfileCloud();
  }

  function openAvatarModal(open) {
    $("#avatarModal").hidden = !open;
    if (open) {
      renderAvatarPresets();
      renderAllAvatars();
    }
  }

  $("#agentAvatarBtn").onclick = () => openAvatarModal(true);
  $("#welcomeOrbBtn").onclick = () => openAvatarModal(true);
  $("#btnSidebarAvatar").onclick = () => {
    setSidebarOpenMobile(false);
    openAvatarModal(true);
  };
  $("#btnCloseAvatar").onclick = () => openAvatarModal(false);
  $("#btnDoneAvatar").onclick = () => openAvatarModal(false);
  $("#btnResetAvatar").onclick = () => {
    resetAvatar();
    showToast("Avatar restaurado para o orbe original");
  };
  $("#avatarModal").onclick = (e) => {
    if (e.target.id === "avatarModal") openAvatarModal(false);
  };

  $("#btnAvatarAsk").onclick = () => {
    const v = $("#avatarPrompt").value.trim();
    if (!v) return;
    const req = Logic.detectAvatarRequest(v);
    applyAvatar(req && req.desc ? req.desc : v);
    $("#avatarPrompt").value = "";
    showToast("Avatar atualizado");
  };
  $("#avatarPrompt").onkeydown = (e) => {
    if (e.key === "Enter") $("#btnAvatarAsk").click();
  };

  $("#avatarUpload").onchange = async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const url = await readAsDataURL(f);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      const scale = Math.min(1, 240 / Math.max(img.width, img.height));
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      applyAvatar("Foto enviada por você", c.toDataURL("image/jpeg", 0.85));
      showToast("Foto aplicada ao avatar");
    };
    img.src = url;
  };

  // ---------- Provedores nativos do servidor ----------
  function hasCanvaToken() {
    return Boolean(state.envProviders && state.envProviders.canva);
  }

  async function fetchEnvStatus() {
    try {
      const res = await fetch("/api/chat");
      if (res.ok) {
        const d = await res.json();
        state.envProviders = d.envProviders || {};
      }
    } catch (_) {}
  }

  // ---------- Opcoes do Carrossel (Popover) ----------
  function syncOptionsUI(conv) {
    const s = conv.settings;
    $("#optSize").value = s.size || "1080x1350";
    $("#optSlides").value = s.slides || 6;
    $("#optReasoning").value = s.reasoning || "equilibrado";
    $("#optEngine").value = s.engine || "auto";
    $("#optWeb").checked = Boolean(s.web);
    $("#optSwarm").checked = Boolean(s.swarm);
    $("#optBrandTemplate").value = s.brandTemplate || "";

    const ratioMap = {
      "1080x1350": "4:5",
      "1080x1080": "1:1",
      "1080x1920": "9:16",
      "1920x1080": "16:9",
    };
    $("#optionsBadge").textContent = `${ratioMap[s.size] || s.size} · ${s.slides}p`;
  }

  function toggleOptionsPopover(force) {
    const pop = $("#optionsPopover");
    const next = force !== undefined ? force : pop.hidden;
    pop.hidden = !next;
    $("#btnOptions").setAttribute("aria-expanded", String(next));
  }

  $("#btnOptions").onclick = () => toggleOptionsPopover();
  $("#btnCloseOptions").onclick = () => toggleOptionsPopover(false);
  document.addEventListener("click", (e) => {
    const pop = $("#optionsPopover");
    if (!pop.hidden && !pop.contains(e.target) && !$("#btnOptions").contains(e.target)) {
      toggleOptionsPopover(false);
    }
  });

  function bindOptionChange(id, getter) {
    $(id).onchange = () => {
      const conv = ensureActiveConversation();
      Object.assign(conv.settings, getter());
      if (id === "#optBrandTemplate") {
        state.brandTemplate = conv.settings.brandTemplate || "";
        try {
          localStorage.setItem("autoposts_brand_template", state.brandTemplate);
        } catch (_) {}
      }
      syncOptionsUI(conv);
      persistLocal(conv);
      syncConversationCloud(conv);
    };
  }
  bindOptionChange("#optSize", () => ({ size: $("#optSize").value }));
  bindOptionChange("#optSlides", () => ({ slides: Math.min(30, Math.max(1, Number($("#optSlides").value) || 6)) }));
  bindOptionChange("#optReasoning", () => ({ reasoning: $("#optReasoning").value }));
  bindOptionChange("#optEngine", () => ({ engine: $("#optEngine").value }));
  bindOptionChange("#optWeb", () => ({ web: $("#optWeb").checked }));
  bindOptionChange("#optSwarm", () => ({ swarm: $("#optSwarm").checked }));
  bindOptionChange("#optBrandTemplate", () => ({ brandTemplate: $("#optBrandTemplate").value.trim() }));

  // ---------- Anexos ----------
  function readAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error("Falha ao ler arquivo"));
      r.readAsDataURL(file);
    });
  }

  async function addFiles(fileList) {
    for (const f of [...fileList]) {
      const isPdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
      const isImg = f.type.startsWith("image/");
      if (!isPdf && !isImg) {
        showToast(`Formato não suportado: ${f.name}`);
        continue;
      }
      if (isImg && f.size > 6 * 1024 * 1024) {
        showToast(`Imagem muito grande (máx. 6 MB): ${f.name}`);
        continue;
      }
      if (isPdf && f.size > 12 * 1024 * 1024) {
        showToast(`PDF muito grande (máx. 12 MB): ${f.name}`);
        continue;
      }
      const dataUrl = await readAsDataURL(f);
      state.attachments.push({
        id: uid(),
        name: f.name,
        kind: isPdf ? "pdf" : "image",
        dataUrl,
        extractedText: null,
      });
    }
    renderAttachmentTray();
    updateComposerState();
  }

  function renderAttachmentTray() {
    const tray = $("#attachmentTray");
    if (!state.attachments.length) {
      tray.hidden = true;
      tray.innerHTML = "";
      return;
    }
    tray.hidden = false;
    tray.innerHTML = "";
    state.attachments.forEach((att, idx) => {
      const chip = document.createElement("div");
      chip.className = "tray-item";
      if (att.kind === "image") {
        const img = document.createElement("img");
        img.src = att.dataUrl;
        img.alt = att.name;
        chip.appendChild(img);
      }
      const nameSpan = document.createElement("span");
      nameSpan.className = "tray-name";
      nameSpan.textContent = att.kind === "pdf" ? `PDF · ${att.name}` : att.name;
      chip.appendChild(nameSpan);

      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "tray-remove";
      rm.setAttribute("aria-label", `Remover anexo ${att.name}`);
      rm.textContent = "×";
      rm.onclick = () => {
        state.attachments.splice(idx, 1);
        renderAttachmentTray();
        updateComposerState();
      };
      chip.appendChild(rm);
      tray.appendChild(chip);
    });
  }

  $("#btnAttach").onclick = () => $("#fileInput").click();
  $("#fileInput").onchange = async (e) => {
    if (e.target.files && e.target.files.length) await addFiles(e.target.files);
    e.target.value = "";
  };

  const workspace = document.querySelector(".workspace");
  workspace.addEventListener("dragover", (e) => {
    e.preventDefault();
    $("#dropOverlay").hidden = false;
  });
  workspace.addEventListener("dragleave", (e) => {
    if (!workspace.contains(e.relatedTarget)) $("#dropOverlay").hidden = true;
  });
  workspace.addEventListener("drop", async (e) => {
    e.preventDefault();
    $("#dropOverlay").hidden = true;
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
      await addFiles(e.dataTransfer.files);
    }
  });

  // ---------- APIs ----------
  async function apiChat(body) {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Erro HTTP ${res.status}`);
    return data;
  }

  async function apiCanva(action, extra = {}) {
    const res = await fetch("/api/canva", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...extra }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Erro Canva ${res.status}`);
    return data;
  }

  async function extractPdfAttachment(att) {
    if (att.extractedText !== null) return att.extractedText;
    const res = await fetch("/api/extract-pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pdfBase64: att.dataUrl }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Falha ao ler PDF ${att.name}`);
    att.extractedText = data.text || "";
    att.pdfPages = data.pages || 0;
    return att.extractedText;
  }

  async function renderOwnSvgSlides(structure, sizeStr) {
    const [w, h] = String(sizeStr || "1080x1350").split("x").map(Number);
    const res = await fetch("/api/render", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ structure, width: w || 1080, height: h || 1350 }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Erro ao renderizar (${res.status})`);
    return {
      engine: "own",
      width: data.width || w || 1080,
      height: data.height || h || 1350,
      previewUrls: (data.slides || []).map((svg) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg)),
      svgPages: data.slides || [],
      designId: null,
    };
  }

  async function renderCanvaSlides(structure, settings) {
    const [w, h] = String(settings.size || "1080x1350").split("x").map(Number);
    let designId = null;
    const btId = (settings.brandTemplate || "").trim();
    if (btId) {
      const data = {};
      structure.slides.forEach((s, i) => {
        data["text" + (i + 1)] = { type: "text", text: `${s.title || ""}\n\n${s.text || ""}`.trim() };
      });
      const fillRes = await apiCanva("autofill", { brandTemplateId: btId, data, title: structure.title || "Carrossel" });
      designId = fillRes.design && fillRes.design.id ? fillRes.design.id : null;
    }
    if (!designId) {
      const created = await apiCanva("create", { title: structure.title || "Carrossel", width: w, height: h });
      designId = created.design && created.design.id;
    }
    if (!designId) throw new Error("Canva não retornou o ID do design");
    const exp = await apiCanva("export", { designId, format: "png" });
    const urls = exp.urls || [];
    const previewUrls = [];
    for (const u of urls) {
      const dl = await fetch("/api/canva", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "download", url: u }),
      });
      if (!dl.ok) throw new Error("Falha ao baixar imagem do Canva");
      previewUrls.push(URL.createObjectURL(await dl.blob()));
    }
    return {
      engine: "canva",
      width: w,
      height: h,
      previewUrls,
      svgPages: [],
      designId,
    };
  }

  // Cache em memoria de previews renderizados por mensagem para evitar re-render
  const renderedCache = new Map();

  async function ensurePreviewForCarousel(msgId, carousel, sizeStr) {
    if (renderedCache.has(msgId)) return renderedCache.get(msgId);
    const rendered = await renderOwnSvgSlides(carousel, sizeStr);
    renderedCache.set(msgId, rendered);
    return rendered;
  }

  // ---------- Exportacao PNG / JPG / PDF real ----------
  async function imageSrcToJpegBytes(src, targetW, targetH) {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error("Falha ao carregar imagem do slide"));
      img.src = src;
    });
    const c = document.createElement("canvas");
    c.width = targetW || img.naturalWidth || 1080;
    c.height = targetH || img.naturalHeight || 1350;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((resolve) => c.toBlob(resolve, "image/jpeg", 0.92));
    const buf = await blob.arrayBuffer();
    return { width: c.width, height: c.height, jpegBytes: new Uint8Array(buf), blob };
  }

  async function imageSrcToBlob(src, mime, targetW, targetH) {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error("Falha ao converter slide"));
      img.src = src;
    });
    const c = document.createElement("canvas");
    c.width = targetW || img.naturalWidth || 1080;
    c.height = targetH || img.naturalHeight || 1350;
    const ctx = c.getContext("2d");
    if (mime === "image/jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, c.width, c.height);
    }
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return new Promise((resolve) => c.toBlob(resolve, mime, 0.93));
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function exportCarousel(msgId, carousel, fmt) {
    const conv = ensureActiveConversation();
    const [w, h] = String(conv.settings.size || "1080x1350").split("x").map(Number);
    const rendered = await ensurePreviewForCarousel(msgId, carousel, conv.settings.size);

    if (rendered.engine === "canva" && rendered.designId) {
      showToast(`Exportando ${fmt.toUpperCase()} do Canva…`);
      const exp = await apiCanva("export", { designId: rendered.designId, format: fmt });
      const urls = exp.urls || [];
      for (let i = 0; i < urls.length; i++) {
        const dl = await fetch("/api/canva", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "download", url: urls[i] }),
        });
        if (!dl.ok) throw new Error("Falha ao baixar arquivo do Canva");
        const blob = await dl.blob();
        triggerDownload(blob, urls.length === 1 ? `carrossel.${fmt}` : `carrossel-slide-${i + 1}.${fmt}`);
      }
      showToast(`Download ${fmt.toUpperCase()} concluído`);
      return;
    }

    const urls = rendered.previewUrls || [];
    if (!urls.length) throw new Error("Nenhum slide disponível para exportar");

    if (fmt === "pdf") {
      showToast("Gerando arquivo PDF…");
      const pages = [];
      for (const u of urls) {
        pages.push(await imageSrcToJpegBytes(u, w || 1080, h || 1350));
      }
      const pdfBytes = PdfBuilder.buildPdfFromJpegs(pages);
      const pdfBlob = new Blob([pdfBytes], { type: "application/pdf" });
      triggerDownload(pdfBlob, "carrossel-autoposts.pdf");
      showToast("PDF baixado com sucesso");
      return;
    }

    const mime = fmt === "jpg" ? "image/jpeg" : "image/png";
    for (let i = 0; i < urls.length; i++) {
      const blob = await imageSrcToBlob(urls[i], mime, w || 1080, h || 1350);
      triggerDownload(blob, `carrossel-slide-${i + 1}.${fmt}`);
      if (i < urls.length - 1) await new Promise((r) => setTimeout(r, 250));
    }
    showToast(`${urls.length} arquivos ${fmt.toUpperCase()} baixados`);
  }

  // ---------- Lightbox ----------
  function openLightbox(images, index) {
    state.lightbox = { images, index };
    renderLightbox();
    $("#lightboxModal").hidden = false;
  }

  function renderLightbox() {
    const { images, index } = state.lightbox;
    if (!images.length) return;
    $("#lightboxImg").src = images[index];
    $("#lightboxCounter").textContent = `Slide ${index + 1} / ${images.length}`;
    $("#btnLightboxPrev").disabled = index <= 0;
    $("#btnLightboxNext").disabled = index >= images.length - 1;
  }

  $("#btnLightboxPrev").onclick = () => {
    if (state.lightbox.index > 0) {
      state.lightbox.index--;
      renderLightbox();
    }
  };
  $("#btnLightboxNext").onclick = () => {
    if (state.lightbox.index < state.lightbox.images.length - 1) {
      state.lightbox.index++;
      renderLightbox();
    }
  };
  $("#btnLightboxClose").onclick = () => {
    $("#lightboxModal").hidden = true;
  };
  $("#lightboxModal").onclick = (e) => {
    if (e.target.id === "lightboxModal") $("#lightboxModal").hidden = true;
  };
  document.addEventListener("keydown", (e) => {
    if (!$("#lightboxModal").hidden) {
      if (e.key === "Escape") $("#lightboxModal").hidden = true;
      if (e.key === "ArrowLeft") $("#btnLightboxPrev").click();
      if (e.key === "ArrowRight") $("#btnLightboxNext").click();
    }
  });

  // ---------- Renderizacao de Mensagens e Cards ----------
  function formatProseHtml(text) {
    const safe = Logic.escapeHtml(text || "");
    const blocks = safe.split(/\n{2,}/);
    return blocks
      .map((block) => {
        const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
        const isList = lines.length > 0 && lines.every((l) => /^([-•*]|\d+\.)\s+/.test(l));
        if (isList) {
          const items = lines.map((l) => `<li>${formatInlineMd(l.replace(/^([-•*]|\d+\.)\s+/, ""))}</li>`).join("");
          return `<ul>${items}</ul>`;
        }
        return `<p>${lines.map(formatInlineMd).join("<br>")}</p>`;
      })
      .join("");
  }

  function formatInlineMd(escapedLine) {
    return escapedLine.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  }

  function splitChecagem(text) {
    const m = String(text || "").match(/(?:^|\n)Checagem:\s*(.+)$/im);
    if (!m) return { body: text, checagem: null };
    return {
      body: String(text).replace(/(?:^|\n)Checagem:\s*.+$/im, "").trim(),
      checagem: m[1].trim(),
    };
  }

  function createCarouselCardEl(msg, conv) {
    const c = msg.carousel;
    const card = document.createElement("div");
    card.className = "carousel-card";

    const head = document.createElement("div");
    head.className = "carousel-card-head";

    const titleWrap = document.createElement("div");
    const h3 = document.createElement("h3");
    h3.className = "carousel-card-title";
    h3.textContent = c.title || "Carrossel Pronto";
    const meta = document.createElement("div");
    meta.className = "carousel-card-meta mono-num";
    const engineLabel = c.engine === "canva" ? "Canva Connect" : "Motor próprio AutoPosts";
    meta.textContent = `${c.slides.length} slides · ${conv.settings.size} · ${engineLabel}`;
    titleWrap.appendChild(h3);
    titleWrap.appendChild(meta);

    const seg = document.createElement("div");
    seg.className = "segmented";
    const btnVis = document.createElement("button");
    btnVis.type = "button";
    btnVis.className = "active";
    btnVis.textContent = "Preview visual";
    const btnTxt = document.createElement("button");
    btnTxt.type = "button";
    btnTxt.textContent = "Legenda & texto";
    seg.appendChild(btnVis);
    seg.appendChild(btnTxt);

    head.appendChild(titleWrap);
    head.appendChild(seg);
    card.appendChild(head);

    const visualStage = document.createElement("div");
    visualStage.className = "slides-strip";
    for (let i = 0; i < Math.min(c.slides.length, 4); i++) {
      const sk = document.createElement("div");
      sk.className = "slide-skeleton";
      visualStage.appendChild(sk);
    }

    const captionStage = document.createElement("div");
    captionStage.className = "caption-panel";
    captionStage.hidden = true;

    const capBox = document.createElement("div");
    capBox.className = "caption-box";
    const capHead = document.createElement("div");
    capHead.className = "caption-box-head";
    const capTitle = document.createElement("span");
    capTitle.textContent = "Legenda pronta para Instagram";
    const btnCopyCap = document.createElement("button");
    btnCopyCap.type = "button";
    btnCopyCap.className = "btn-secondary small";
    btnCopyCap.textContent = "Copiar legenda";
    btnCopyCap.onclick = async () => {
      try {
        await navigator.clipboard.writeText(c.caption || c.title || "");
        showToast("Legenda copiada");
      } catch (_) {
        showToast("Não foi possível copiar automaticamente");
      }
    };
    capHead.appendChild(capTitle);
    capHead.appendChild(btnCopyCap);
    const capP = document.createElement("p");
    capP.className = "caption-text";
    capP.textContent = c.caption || "Sem legenda definida.";
    capBox.appendChild(capHead);
    capBox.appendChild(capP);
    captionStage.appendChild(capBox);

    const outline = document.createElement("div");
    outline.className = "slides-outline";
    c.slides.forEach((s, idx) => {
      const item = document.createElement("div");
      item.className = "outline-item";
      const h4 = document.createElement("h4");
      h4.textContent = `${String(s.n || idx + 1).padStart(2, "0")}. ${s.title || ""}`;
      const p = document.createElement("p");
      p.textContent = s.text || "";
      item.appendChild(h4);
      item.appendChild(p);
      outline.appendChild(item);
    });
    captionStage.appendChild(outline);

    btnVis.onclick = () => {
      btnVis.classList.add("active");
      btnTxt.classList.remove("active");
      visualStage.hidden = false;
      captionStage.hidden = true;
    };
    btnTxt.onclick = () => {
      btnTxt.classList.add("active");
      btnVis.classList.remove("active");
      visualStage.hidden = true;
      captionStage.hidden = false;
    };

    card.appendChild(visualStage);
    card.appendChild(captionStage);

    // Populate slide previews asynchronously
    ensurePreviewForCarousel(msg.id, c, conv.settings.size)
      .then((rendered) => {
        visualStage.innerHTML = "";
        (rendered.previewUrls || []).forEach((url, idx) => {
          const tile = document.createElement("div");
          tile.className = "slide-tile";
          const thumbBtn = document.createElement("button");
          thumbBtn.type = "button";
          thumbBtn.className = "slide-thumb-btn";
          thumbBtn.setAttribute("aria-label", `Ampliar slide ${idx + 1}`);
          const img = document.createElement("img");
          img.src = url;
          img.alt = `Slide ${idx + 1}: ${c.slides[idx]?.title || ""}`;
          thumbBtn.appendChild(img);
          thumbBtn.onclick = () => openLightbox(rendered.previewUrls, idx);
          const lbl = document.createElement("div");
          lbl.className = "slide-tile-label mono-num";
          lbl.innerHTML = `<span>Slide ${String(idx + 1).padStart(2, "0")}</span><span>Ampliar</span>`;
          tile.appendChild(thumbBtn);
          tile.appendChild(lbl);
          visualStage.appendChild(tile);
        });
      })
      .catch((err) => {
        visualStage.innerHTML = `<p class="hint-text">Não foi possível renderizar o preview: ${Logic.escapeHtml(err.message)}</p>`;
      });

    const foot = document.createElement("div");
    foot.className = "carousel-card-foot";

    const exportGroup = document.createElement("div");
    exportGroup.className = "export-group";
    for (const fmt of ["png", "jpg", "pdf"]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = fmt === "pdf" ? "btn-primary small" : "btn-secondary small";
      b.textContent = `Baixar ${fmt.toUpperCase()}`;
      b.onclick = async () => {
        b.disabled = true;
        try {
          await exportCarousel(msg.id, c, fmt);
        } catch (err) {
          showToast(err.message || "Falha ao exportar");
        } finally {
          b.disabled = false;
        }
      };
      exportGroup.appendChild(b);
    }

    const editGroup = document.createElement("div");
    editGroup.className = "quick-edit-group";
    const quickChips = [
      ["Mais curto", "Deixe o texto de todos os slides mais curto e direto para leitura rápida no Instagram."],
      ["Mais didático", "Reescreva em linguagem ainda mais simples e acolhedora para pacientes leigos."],
      ["Nova paleta", "Mude a paleta visual para azul científico elegante e mantenha o conteúdo."],
    ];
    for (const [label, promptText] of quickChips) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ai-action-btn";
      b.textContent = label;
      b.onclick = () => sendMessage(promptText);
      editGroup.appendChild(b);
    }

    foot.appendChild(exportGroup);
    foot.appendChild(editGroup);
    card.appendChild(foot);
    return card;
  }

  function renderChatStream(conv) {
    const welcome = $("#welcomeView");
    const stream = $("#chatStream");
    const hasMsgs = conv.messages && conv.messages.length > 0;
    welcome.hidden = hasMsgs;
    stream.hidden = !hasMsgs;
    $("#activeConvTitle").textContent = conv.title || "Nova conversa";
    $("#btnQuickGenerate").hidden = !hasMsgs || Boolean(conv.structure) || state.working;

    if (!hasMsgs) {
      stream.innerHTML = "";
      return;
    }

    stream.innerHTML = "";
    for (const msg of conv.messages) {
      const turn = document.createElement("div");
      turn.className = `turn ${msg.role}`;

      if (msg.role === "user") {
        if (msg.attachments && msg.attachments.length) {
          const attWrap = document.createElement("div");
          attWrap.className = "user-attachments";
          msg.attachments.forEach((a) => {
            if (a.kind === "image" && a.dataUrl) {
              const img = document.createElement("img");
              img.className = "attach-thumb";
              img.src = a.dataUrl;
              img.alt = a.name;
              attWrap.appendChild(img);
            } else {
              const lbl = document.createElement("span");
              lbl.className = "attach-file-label";
              lbl.textContent = `${a.kind === "pdf" ? "PDF" : "Imagem"} · ${a.name}`;
              attWrap.appendChild(lbl);
            }
          });
          turn.appendChild(attWrap);
        }
        if (msg.text) {
          const bubble = document.createElement("div");
          bubble.className = "user-bubble";
          bubble.textContent = msg.text;
          turn.appendChild(bubble);
        }
      } else {
        const row = document.createElement("div");
        row.className = "ai-row";
        const orb = document.createElement("span");
        orb.className = "agent-avatar small js-avatar";
        renderAvatarInto(orb);
        row.appendChild(orb);

        const body = document.createElement("div");
        body.className = "ai-body";

        if (msg.error) {
          const errBox = document.createElement("div");
          errBox.className = "ai-error-box";
          const span = document.createElement("span");
          span.textContent = msg.error;
          errBox.appendChild(span);
          body.appendChild(errBox);
        } else {
          const { body: cleanBody, checagem } = splitChecagem(msg.text);
          if (cleanBody) {
            const prose = document.createElement("div");
            prose.className = "ai-prose";
            prose.innerHTML = formatProseHtml(cleanBody);
            body.appendChild(prose);
          }
          if (msg.checagem || checagem) {
            const check = document.createElement("div");
            check.className = "ai-checagem";
            check.innerHTML = `<strong>Checagem:</strong> ${Logic.escapeHtml(msg.checagem || checagem)}`;
            body.appendChild(check);
          }
          if (msg.searches && msg.searches.length) {
            const srcWrap = document.createElement("div");
            srcWrap.className = "ai-sources";
            const items = [];
            msg.searches.forEach((s) => {
              (s.results || []).forEach((r) => {
                if (r.url && /^https?:\/\//.test(r.url)) {
                  items.push(`<a href="${Logic.escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer">${Logic.escapeHtml(r.title || r.url)}</a>`);
                }
              });
            });
            if (items.length) {
              srcWrap.innerHTML = `<span>Fontes:</span> ${items.join(" · ")}`;
              body.appendChild(srcWrap);
            }
          }
          if (msg.carousel) {
            body.appendChild(createCarouselCardEl(msg, conv));
          }
          const actions = document.createElement("div");
          actions.className = "ai-actions";
          if (!msg.carousel && !conv.structure) {
            const genBtn = document.createElement("button");
            genBtn.type = "button";
            genBtn.className = "ai-action-btn primary";
            genBtn.textContent = "Gerar carrossel agora";
            genBtn.onclick = () => runCarouselGeneration(conv);
            actions.appendChild(genBtn);
          }
          if (cleanBody) {
            const copyBtn = document.createElement("button");
            copyBtn.type = "button";
            copyBtn.className = "ai-action-btn";
            copyBtn.textContent = "Copiar resposta";
            copyBtn.onclick = async () => {
              try {
                await navigator.clipboard.writeText(msg.text || "");
                showToast("Texto copiado");
              } catch (_) {}
            };
            actions.appendChild(copyBtn);
          }
          if (actions.children.length) body.appendChild(actions);
          if (msg.model) {
            const metaLine = document.createElement("div");
            metaLine.className = "ai-meta-line";
            metaLine.textContent = `${msg.model}${msg.swarm ? " · swarm" : ""}`;
            body.appendChild(metaLine);
          }
        }
        row.appendChild(body);
        turn.appendChild(row);
      }

      stream.appendChild(turn);
    }

    scrollToBottom();
  }

  function scrollToBottom() {
    const sc = $("#chatScroll");
    if (sc) sc.scrollTop = sc.scrollHeight;
  }

  // ---------- Sidebar Lista de Conversas ----------
  function renderConversationList() {
    const list = $("#convList");
    const filter = Logic.plainText($("#convSearch").value || "");
    const sorted = [...state.conversations].sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
    const visible = filter ? sorted.filter((c) => Logic.plainText(c.title).includes(filter)) : sorted;

    list.innerHTML = "";
    if (!visible.length) {
      const empty = document.createElement("div");
      empty.className = "conv-empty";
      empty.textContent = filter ? "Nenhuma conversa encontrada." : "Suas conversas aparecerão aqui.";
      list.appendChild(empty);
      return;
    }

    for (const conv of visible) {
      const row = document.createElement("div");
      row.className = `conv-item${conv.id === state.activeId ? " active" : ""}`;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "conv-item-btn";
      const t = document.createElement("span");
      t.className = "conv-item-title";
      t.textContent = conv.title || "Nova conversa";
      const m = document.createElement("span");
      m.className = "conv-item-meta";
      const count = conv.structure ? `${conv.structure.slides.length} slides` : `${(conv.messages || []).length} msgs`;
      m.textContent = count;
      btn.appendChild(t);
      btn.appendChild(m);
      btn.onclick = () => {
        state.activeId = conv.id;
        persistLocal(conv);
        renderAll();
        setSidebarOpenMobile(false);
      };

      const del = document.createElement("button");
      del.type = "button";
      del.className = "conv-del-btn";
      del.setAttribute("aria-label", `Excluir conversa ${conv.title || "Nova conversa"}`);
      del.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2m-1 0v14H9V6"/></svg>`;
      del.onclick = async (e) => {
        e.stopPropagation();
        state.conversations = state.conversations.filter((x) => x.id !== conv.id);
        if (state.activeId === conv.id) state.activeId = null;
        const active = ensureActiveConversation();
        persistLocal(active);
        renderAll();
        if (window.AutoPostsCloud && window.AutoPostsCloud.getUser()) {
          window.AutoPostsCloud.removeConversation(conv.id).catch(() => {});
        }
      };

      row.appendChild(btn);
      row.appendChild(del);
      list.appendChild(row);
    }
  }

  $("#convSearch").oninput = renderConversationList;

  $("#btnNewChat").onclick = () => {
    const fresh = createConversation();
    state.conversations.unshift(fresh);
    state.activeId = fresh.id;
    state.attachments = [];
    renderAttachmentTray();
    persistLocal(fresh);
    renderAll();
    setSidebarOpenMobile(false);
    $("#chatInput").focus();
  };

  // ---------- Working State & Typing ----------
  let workingRowEl = null;
  let workingTimer = null;

  function setWorking(active, phrases = ["Pensando…"]) {
    state.working = active;
    document.body.classList.toggle("working", active);
    updateComposerState();
    const activeConv = ensureActiveConversation();
    $("#btnQuickGenerate").hidden = active || !(activeConv.messages || []).length || Boolean(activeConv.structure);

    if (workingTimer) {
      clearInterval(workingTimer);
      workingTimer = null;
    }
    if (workingRowEl) {
      workingRowEl.remove();
      workingRowEl = null;
    }

    if (active) {
      const stream = $("#chatStream");
      $("#welcomeView").hidden = true;
      stream.hidden = false;
      const row = document.createElement("div");
      row.className = "working-row";
      const orb = document.createElement("span");
      orb.className = "agent-avatar small js-avatar";
      renderAvatarInto(orb);
      const lbl = document.createElement("span");
      lbl.className = "working-label";
      lbl.textContent = phrases[0];
      row.appendChild(orb);
      row.appendChild(lbl);
      stream.appendChild(row);
      workingRowEl = row;
      scrollToBottom();

      if (phrases.length > 1) {
        let i = 0;
        workingTimer = setInterval(() => {
          i = (i + 1) % phrases.length;
          lbl.textContent = phrases[i];
        }, 1800);
      }
    }
  }

  // ---------- Orquestracao Conversacional ----------
  function buildContextMessages(conv) {
    const msgs = [{ role: "system", content: AGENT_SYSTEM }];
    const history = (conv.messages || []).slice(-14);
    for (const m of history) {
      if (m.error) continue;
      const parts = [];
      let textBlock = m.text || "";
      if (m.pdfContexts && m.pdfContexts.length) {
        textBlock += "\n\n" + m.pdfContexts.join("\n\n");
      }
      if (textBlock.trim()) parts.push({ type: "text", text: textBlock.trim() });
      if (m.attachments && m.attachments.length) {
        for (const a of m.attachments) {
          if (a.kind === "image" && a.dataUrl) {
            parts.push({ type: "image_url", image_url: { url: a.dataUrl } });
          }
        }
      }
      if (!parts.length) continue;
      if (parts.length === 1 && parts[0].type === "text") {
        msgs.push({ role: m.role, content: parts[0].text });
      } else {
        msgs.push({ role: m.role, content: parts });
      }
    }
    return msgs;
  }

  async function pollCloudJob(id) {
    for (let i = 0; i < 120; i++) {
      const res = await fetch(`/api/jobs?id=${encodeURIComponent(id)}`);
      const d = await res.json().catch(() => ({}));
      if (d.status === "done") return d;
      if (d.status === "error") throw new Error(d.error || "Erro na nuvem");
      if (d.status === "lost") throw new Error("Trabalho expirado na nuvem; tentando chamada direta.");
      await new Promise((r) => setTimeout(r, 2500));
    }
    throw new Error("Tempo esgotado aguardando geração na nuvem.");
  }

  async function runCarouselGeneration(conv) {
    setWorking(true, [
      `Estruturando ${conv.settings.slides} slides…`,
      "Escrevendo títulos e legenda…",
      conv.settings.engine !== "own" && hasCanvaToken() ? "Montando design no Canva…" : "Renderizando slides em alta definição…",
    ]);

    try {
      const contextLines = [];
      const imgParts = [];
      for (const m of conv.messages || []) {
        if (m.error) continue;
        if (m.text) contextLines.push(`${m.role === "user" ? "Usuário" : "Assistente"}: ${m.text}`);
        if (m.pdfContexts && m.pdfContexts.length) contextLines.push(m.pdfContexts.join("\n"));
        if (m.attachments) {
          m.attachments.forEach((a) => {
            if (a.kind === "image" && a.dataUrl) imgParts.push({ type: "image_url", image_url: { url: a.dataUrl } });
          });
        }
      }

      const promptText =
        `Configurações: formato ${conv.settings.size}, exatamente ${conv.settings.slides} slides.\n` +
        `Conversa e materiais:\n${contextLines.join("\n")}\n\n` +
        `Responda APENAS com JSON válido no formato:\n` +
        `{"title": "Título curto do carrossel", "caption": "Legenda completa para Instagram com hashtags", "palette": "teal|slate|warm", "slides": [{"n": 1, "title": "Título do slide", "text": "Texto claro e educativo"}]}`;

      const messages = [
        { role: "system", content: "Você cria carrosséis científicos de odontologia em JSON estrito. Responda somente com JSON válido." },
        { role: "user", content: imgParts.length ? [{ type: "text", text: promptText }, ...imgParts] : promptText },
      ];

      let out;
      if (!imgParts.length) {
        try {
          const jobRes = await fetch("/api/jobs", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "create", reasoning: conv.settings.reasoning, swarm: conv.settings.swarm, messages }),
          });
          const jobData = await jobRes.json().catch(() => ({}));
          if (jobRes.ok && jobData.jobId) {
            conv.pendingJobId = jobData.jobId;
            persistLocal(conv);
            out = await pollCloudJob(jobData.jobId);
            conv.pendingJobId = null;
          } else {
            out = await apiChat({ reasoning: conv.settings.reasoning, swarm: conv.settings.swarm, allowSearch: conv.settings.web, messages });
          }
        } catch (_) {
          conv.pendingJobId = null;
          out = await apiChat({ reasoning: conv.settings.reasoning, swarm: conv.settings.swarm, allowSearch: conv.settings.web, messages });
        }
      } else {
        out = await apiChat({ reasoning: conv.settings.reasoning, swarm: conv.settings.swarm, allowSearch: conv.settings.web, messages });
      }

      const parsed = Logic.parseJsonLoose(out.text);
      const structure = Logic.normalizeStructure(parsed, conv.settings.slides);
      if (!structure) throw new Error("A IA não retornou a estrutura dos slides em JSON válido.");

      let rendered;
      let fallbackNote = "";
      if (conv.settings.engine !== "own" && hasCanvaToken()) {
        try {
          rendered = await renderCanvaSlides(structure, conv.settings);
        } catch (canvaErr) {
          fallbackNote = ` (Canva indisponível: ${canvaErr.message}; renderizado no motor próprio)`;
          rendered = await renderOwnSvgSlides(structure, conv.settings.size);
        }
      } else {
        rendered = await renderOwnSvgSlides(structure, conv.settings.size);
      }

      structure.engine = rendered.engine;
      structure.designId = rendered.designId;
      conv.structure = structure;
      conv.title = Logic.buildConversationTitle("", null, structure);

      const msgId = uid();
      renderedCache.set(msgId, rendered);
      conv.messages.push({
        id: msgId,
        role: "assistant",
        text: `Carrossel pronto com **${structure.slides.length} slides** no formato ${conv.settings.size}.${fallbackNote}`,
        checagem: "Revise os dados clínicos e doses antes de publicar no perfil profissional.",
        carousel: structure,
        model: out.model,
        swarm: Boolean(out.swarm),
        ts: Date.now(),
      });
    } catch (err) {
      conv.pendingJobId = null;
      conv.messages.push({
        id: uid(),
        role: "assistant",
        error: err.message || "Falha ao gerar o carrossel.",
        ts: Date.now(),
      });
    } finally {
      setWorking(false);
      persistLocal(conv);
      renderAll();
      syncConversationCloud(conv);
    }
  }

  async function runCarouselEdit(conv, editInstruction) {
    setWorking(true, ["Aplicando sua edição nos slides…", "Atualizando o preview visual…"]);
    try {
      const out = await apiChat({
        reasoning: conv.settings.reasoning,
        swarm: false,
        allowSearch: conv.settings.web,
        messages: [
          {
            role: "system",
            content:
              "Você edita carrosséis de odontologia em JSON. Recebe o JSON atual e o pedido de ajuste, e responde APENAS com o JSON atualizado no mesmo formato.",
          },
          { role: "user", content: `JSON atual:\n${JSON.stringify(conv.structure)}\n\nPedido de edição: ${editInstruction}` },
        ],
      });

      const parsed = Logic.parseJsonLoose(out.text);
      const updated = Logic.normalizeStructure(parsed, conv.settings.slides);
      if (!updated) throw new Error("Não consegui interpretar a edição no formato de slides.");

      let rendered;
      if (conv.settings.engine !== "own" && hasCanvaToken()) {
        try {
          rendered = await renderCanvaSlides(updated, conv.settings);
        } catch (_) {
          rendered = await renderOwnSvgSlides(updated, conv.settings.size);
        }
      } else {
        rendered = await renderOwnSvgSlides(updated, conv.settings.size);
      }

      updated.engine = rendered.engine;
      updated.designId = rendered.designId;
      conv.structure = updated;
      conv.title = Logic.buildConversationTitle("", null, updated);

      const msgId = uid();
      renderedCache.set(msgId, rendered);
      conv.messages.push({
        id: msgId,
        role: "assistant",
        text: `Ajuste aplicado ao carrossel **${updated.title}**.`,
        carousel: updated,
        model: out.model,
        ts: Date.now(),
      });
    } catch (err) {
      conv.messages.push({
        id: uid(),
        role: "assistant",
        error: err.message || "Não consegui aplicar essa edição.",
        ts: Date.now(),
      });
    } finally {
      setWorking(false);
      persistLocal(conv);
      renderAll();
      syncConversationCloud(conv);
    }
  }

  async function sendMessage(overrideText) {
    if (state.working) return;
    const conv = ensureActiveConversation();
    const input = $("#chatInput");
    const rawText = overrideText !== undefined ? String(overrideText) : input.value;
    const text = rawText.trim();
    const pendingFiles = [...state.attachments];

    if (!text && !pendingFiles.length) return;

    if (overrideText === undefined) {
      input.value = "";
      autoResizeTextarea();
    }
    state.attachments = [];
    renderAttachmentTray();
    updateComposerState();

    // Extract PDF text upfront if any PDFs are attached
    const pdfContexts = [];
    if (pendingFiles.some((f) => f.kind === "pdf")) {
      setWorking(true, ["Extraindo texto do PDF enviado…"]);
      for (const att of pendingFiles) {
        if (att.kind === "pdf") {
          try {
            const pdfText = await extractPdfAttachment(att);
            if (pdfText) pdfContexts.push(`--- Conteúdo do PDF: ${att.name} ---\n${pdfText}`);
          } catch (e) {
            showToast(e.message);
          }
        }
      }
      setWorking(false);
    }

    const userMsg = {
      id: uid(),
      role: "user",
      text,
      attachments: pendingFiles,
      pdfContexts,
      ts: Date.now(),
    };
    conv.messages.push(userMsg);
    if (conv.title === "Nova conversa") {
      conv.title = Logic.buildConversationTitle(text, pendingFiles, conv.structure);
    }
    persistLocal(conv);
    renderAll();

    const intent = Logic.classifyUserTurn(text, Boolean(conv.structure));

    if (intent === "avatar") {
      const req = Logic.detectAvatarRequest(text);
      setWorking(true, ["Atualizando minha aparência…"]);
      await new Promise((r) => setTimeout(r, 500));
      if (req && req.reset) {
        resetAvatar();
        conv.messages.push({ id: uid(), role: "assistant", text: "Pronto! Voltei ao meu orbe original.", ts: Date.now() });
      } else if (req && req.desc) {
        applyAvatar(req.desc);
        conv.messages.push({ id: uid(), role: "assistant", text: `Pronto! Atualizei meu avatar para **${req.desc}**.`, ts: Date.now() });
      } else {
        conv.messages.push({
          id: uid(),
          role: "assistant",
          text: "Como você quer que eu fique? Por exemplo: *“vire um robô roxo com óculos”* ou *“dentista com coroa”*.",
          ts: Date.now(),
        });
      }
      setWorking(false);
      persistLocal(conv);
      renderAll();
      syncConversationCloud(conv);
      return;
    }

    if (intent === "generate") {
      await runCarouselGeneration(conv);
      return;
    }

    if (intent === "edit" && conv.structure) {
      await runCarouselEdit(conv, text);
      return;
    }

    // Conversa / Grill-me
    setWorking(true, [
      conv.settings.web ? "Pesquisando e analisando sua mensagem…" : "Analisando seu pedido…",
      "Organizando a resposta…",
    ]);

    try {
      const ctxMessages = buildContextMessages(conv);
      const res = await apiChat({
        reasoning: conv.settings.reasoning,
        swarm: conv.settings.swarm,
        allowSearch: conv.settings.web,
        messages: ctxMessages,
      });

      const dir = Logic.extractDirectives(res.text);
      if (dir.avatarDesc) applyAvatar(dir.avatarDesc);

      conv.messages.push({
        id: uid(),
        role: "assistant",
        text: dir.cleanText,
        searches: res.searches || [],
        model: res.model,
        swarm: Boolean(res.swarm),
        ts: Date.now(),
      });
      setWorking(false);
      persistLocal(conv);
      renderAll();

      if (dir.triggerGenerate) {
        await runCarouselGeneration(conv);
      } else {
        syncConversationCloud(conv);
      }
    } catch (err) {
      setWorking(false);
      conv.messages.push({
        id: uid(),
        role: "assistant",
        error: err.message || "Não foi possível falar com a IA.",
        ts: Date.now(),
      });
      persistLocal(conv);
      renderAll();
      syncConversationCloud(conv);
    }
  }

  // ---------- Composer events & Starter Cards ----------
  function autoResizeTextarea() {
    const ta = $("#chatInput");
    ta.style.height = "auto";
    ta.style.height = Math.min(160, ta.scrollHeight) + "px";
  }

  function updateComposerState() {
    const hasInput = Boolean($("#chatInput").value.trim() || state.attachments.length);
    $("#btnSend").disabled = state.working || !hasInput;
  }

  $("#chatInput").oninput = () => {
    autoResizeTextarea();
    updateComposerState();
  };

  $("#chatInput").onkeydown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!$("#btnSend").disabled) sendMessage();
    }
  };

  $("#btnSend").onclick = () => sendMessage();
  $("#btnQuickGenerate").onclick = () => {
    if (!state.working) runCarouselGeneration(ensureActiveConversation());
  };

  document.querySelectorAll(".starter-card").forEach((card) => {
    card.onclick = () => {
      const kind = card.dataset.starter;
      const conv = ensureActiveConversation();
      if (kind === "attach") {
        $("#fileInput").click();
      } else if (kind === "halitose") {
        sendMessage("Quero criar um carrossel educativo sobre halitose para pacientes, com 6 slides no formato 4:5.");
      } else if (kind === "search") {
        conv.settings.web = true;
        syncOptionsUI(conv);
        persistLocal(conv);
        $("#chatInput").value = "Pesquise recomendações atuais sobre higiene da língua e estruture um carrossel de 6 slides.";
        autoResizeTextarea();
        updateComposerState();
        $("#chatInput").focus();
      } else if (kind === "avatar") {
        openAvatarModal(true);
      }
    };
  });

  // ---------- Retomar Job Pendente na Nuvem ----------
  async function resumePendingJobIfAny(conv) {
    if (!conv || !conv.pendingJobId) return;
    const jobId = conv.pendingJobId;
    setWorking(true, ["Retomando geração na nuvem…"]);
    try {
      const out = await pollCloudJob(jobId);
      conv.pendingJobId = null;
      const parsed = Logic.parseJsonLoose(out.text);
      const structure = Logic.normalizeStructure(parsed, conv.settings.slides);
      if (structure) {
        const rendered = await renderOwnSvgSlides(structure, conv.settings.size);
        structure.engine = rendered.engine;
        conv.structure = structure;
        const msgId = uid();
        renderedCache.set(msgId, rendered);
        conv.messages.push({
          id: msgId,
          role: "assistant",
          text: `Geração retomada da nuvem: **${structure.slides.length} slides** prontos.`,
          carousel: structure,
          model: out.model,
          ts: Date.now(),
        });
      }
    } catch (_) {
      conv.pendingJobId = null;
    } finally {
      setWorking(false);
      persistLocal(conv);
      renderAll();
      syncConversationCloud(conv);
    }
  }

  // ---------- Auth Google & Cloud Sync ----------
  function renderAuthUI(user) {
    const topBtn = $("#btnTopAuth");
    const box = $("#sidebarAuthBox");
    if (user) {
      const firstName = (user.displayName || user.email || "Conta").split(" ")[0];
      topBtn.textContent = firstName;
      topBtn.classList.add("signed-in");
      topBtn.onclick = () => {
        if (isMobile()) {
          setSidebarOpenMobile(true);
        } else if (document.body.classList.contains("sidebar-collapsed")) {
          document.body.classList.remove("sidebar-collapsed");
          $("#btnToggleSidebar").setAttribute("aria-expanded", "true");
        } else {
          showToast(`Conectado como ${user.email || firstName}`);
        }
      };

      box.innerHTML = "";
      const info = document.createElement("div");
      info.className = "auth-user-info";
      info.innerHTML = `<span class="auth-user-name">${Logic.escapeHtml(user.displayName || firstName)}</span><span class="auth-user-sub">${Logic.escapeHtml(user.email || "Sincronizado")}</span>`;
      const outBtn = document.createElement("button");
      outBtn.type = "button";
      outBtn.className = "btn-secondary small";
      outBtn.textContent = "Sair";
      outBtn.onclick = async () => {
        await window.AutoPostsCloud.signOut();
        showToast("Você saiu da conta Google");
      };
      box.appendChild(info);
      box.appendChild(outBtn);
    } else {
      topBtn.textContent = "Entrar";
      topBtn.classList.remove("signed-in");
      topBtn.onclick = handleSignIn;

      box.innerHTML = "";
      const info = document.createElement("div");
      info.className = "auth-user-info";
      info.innerHTML = `<span class="auth-user-name">Modo local</span><span class="auth-user-sub">Entre para salvar na nuvem</span>`;
      const inBtn = document.createElement("button");
      inBtn.type = "button";
      inBtn.className = "btn-primary small";
      inBtn.textContent = "Entrar";
      inBtn.onclick = handleSignIn;
      box.appendChild(info);
      box.appendChild(inBtn);
    }
  }

  async function handleSignIn() {
    if (!window.AutoPostsCloud || !window.AutoPostsCloud.isConfigured()) {
      showToast("Firebase ainda não configurado neste servidor.");
      return;
    }
    try {
      await window.AutoPostsCloud.signIn();
      showToast("Conectado com Google");
    } catch (err) {
      showToast("Falha ao entrar: " + (err.message || "tente novamente").slice(0, 80));
    }
  }

  async function hydrateFromCloud(user) {
    if (!user || !window.AutoPostsCloud) return;
    try {
      const profile = await window.AutoPostsCloud.ensureUserProfile(user, {
        theme: state.theme,
        avatar: state.avatar,
      });
      if (profile) {
        if (profile.theme && profile.theme !== state.theme) applyTheme(profile.theme);
        if (profile.avatar && !state.avatar) {
          state.avatar = profile.avatar;
          saveJson("avatar", profile.avatar);
        }
      }

      const cloudConvs = await window.AutoPostsCloud.loadConversations();
      if (cloudConvs && cloudConvs.length) {
        const byId = new Map(state.conversations.map((c) => [c.id, c]));
        for (const cc of cloudConvs) {
          const local = byId.get(cc.id);
          if (!local || (cc.updatedAtMs || 0) >= (local.updatedAtMs || 0)) {
            byId.set(cc.id, cc);
          }
        }
        state.conversations = [...byId.values()].filter((c) => (c.messages && c.messages.length) || c.id === state.activeId);
        if (!state.conversations.length) state.conversations = [createConversation()];
        if (!state.conversations.some((c) => c.id === state.activeId)) {
          state.activeId = state.conversations[0].id;
        }
        persistLocal();
      }
      renderAll();
    } catch (err) {
      console.warn("Cloud hydration warning:", err);
    }
  }

  // ---------- Render Geral ----------
  function renderAll() {
    const active = ensureActiveConversation();
    renderAllAvatars();
    renderConversationList();
    syncOptionsUI(active);
    renderChatStream(active);
    updateComposerState();
  }

  // ---------- Boot ----------
  try {
    localStorage.removeItem("keys");
  } catch (_) {}

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  applyTheme(state.theme);
  const initialConv = ensureActiveConversation();
  renderAll();
  fetchEnvStatus();
  resumePendingJobIfAny(initialConv);

  if (window.AutoPostsCloud) {
    window.AutoPostsCloud.onAuthChange((user) => {
      renderAuthUI(user);
      if (user) hydrateFromCloud(user);
    });
  } else {
    renderAuthUI(null);
  }
})();
