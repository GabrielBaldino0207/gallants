import { loadSavedOverrides, clearOverrides } from "./storage.js";
import { createMasterController } from "./master.js";

const ABAS_POR_TIPO = {
  capital: [
    ["descricao_comercio", "Descrição/Comércio"],
    ["missoes", "Missões"],
    ["lendas", "Lendas"],
    ["guildas", "Guildas"]
  ],
  cidade: [
    ["descricao_comercio", "Descrição/Comércio"],
    ["missoes", "Missões"],
    ["lendas", "Lendas"]
  ],
  vila: [
    ["descricao_comercio", "Descrição/Comércio"],
    ["lendas", "Lendas"]
  ],
  dungeon: [
    ["descricao_comercio", "Descrição/Comércio"],
    ["missoes", "Missões"],
    ["lendas", "Lendas"]
  ]
};

const DEFAULT_BOUNDS = [
  [0, 0],
  [1000, 1400]
];

const GITHUB_SYNC_CONFIG_KEY = "atlas_drakon_github_sync_v1";

const state = {
  masterMode: false,
  activeHighlight: null,
  world: null,
  highlights: [],
  locationsData: { hexagonos: [], locais: [] },
  navStack: [],
  currentMapId: "tebryn",
  currentMapImage: "assets/mapas/tebryn.png",
  map: null,
  baseOverlay: null,
  layerGroup: null,
  localModalMap: null,
  localModalOverlay: null,
  master: null
};

async function loadJson(path) {
  const res = await fetch(path, { cache: "no-store" });
  if (!res.ok) throw new Error(`Falha ao carregar ${path} (${res.status})`);
  return res.json();
}

function getCandidateUrls(src) {
  if (!src) return [];
  if (/^data:|^blob:/i.test(src)) return [src];

  const match = src.match(/^(.*)\.(png|jpe?g)$/i);
  if (!match) return [src];

  const [, base, ext] = match;
  const altExt = ext.toLowerCase() === "png" ? "jpg" : "png";
  return [...new Set([src, `${base}.${altExt}`, `${base}.jpeg`])];
}

function loadImageWithFallback(src, onLoad, onError) {
  const candidates = getCandidateUrls(src);
  let index = 0;

  const tryNext = () => {
    if (index >= candidates.length) {
      onError?.();
      return;
    }
    const url = candidates[index++];
    const probe = new Image();
    probe.onload = () => onLoad(url, probe);
    probe.onerror = tryNext;
    probe.src = url;
  };

  tryNext();
}

export function canSee(obj) {
  return state.masterMode || obj?.visivel_jogadores !== false;
}

export function renderHighlightBadges(destaqueIds = []) {
  return destaqueIds
    .map((id) => state.highlights.find((h) => h.id === id))
    .filter((h) => h && (state.masterMode || h.padrao_visivel !== false))
    .map((h) => {
      const symbol = h.icone === "home" ? "⌂" : h.rotulo;
      const title = h.descricao || h.rotulo;
      return `<span class="badge" style="background:${h.cor}" title="${title}">${symbol}</span>`;
    })
    .join("");
}

export function openLocalMapModal(local) {
  if (!local?.mapa?.imagem) return;
  if (!state.masterMode && local.mapa.visivel_jogadores === false) return;

  const dialog = document.getElementById("local-map-modal");
  const titleEl = document.getElementById("local-map-title");
  titleEl.textContent = local.mapa.titulo || local.nome;
  dialog.showModal();

  if (!state.localModalMap) {
    state.localModalMap = L.map("local-map-canvas", {
      crs: L.CRS.Simple,
      minZoom: -2,
      maxZoom: 3
    });
  }

  if (state.localModalOverlay) {
    state.localModalMap.removeLayer(state.localModalOverlay);
    state.localModalOverlay = null;
  }

  state.localModalMap.eachLayer((layer) => {
    if (layer instanceof L.ImageOverlay) {
      state.localModalMap.removeLayer(layer);
    }
  });

  loadImageWithFallback(
    local.mapa.imagem,
    (resolvedUrl, img) => {
      const h = img.naturalHeight || 1000;
      const w = img.naturalWidth || 1400;
      const bounds = [
        [0, 0],
        [h, w]
      ];
      state.localModalOverlay = L.imageOverlay(resolvedUrl, bounds).addTo(state.localModalMap);
      state.localModalMap.fitBounds(bounds);
      state.localModalMap.invalidateSize();
    },
    () => {
      state.localModalOverlay = L.imageOverlay(local.mapa.imagem, DEFAULT_BOUNDS).addTo(
        state.localModalMap
      );
      state.localModalMap.fitBounds(DEFAULT_BOUNDS);
      state.localModalMap.invalidateSize();
    }
  );
}

function getAllMapsIndex() {
  const list = [];
  const mundo = state.world;
  if (!mundo) return list;

  if (mundo.mapa?.imagem) {
    list.push({ id: mundo.id, nome: mundo.nome, imagem: mundo.mapa.imagem, nivel: "mundo" });
  }

  for (const cont of mundo.continentes || []) {
    if (cont.mapa?.imagem) {
      list.push({ id: cont.id, nome: cont.nome, imagem: cont.mapa.imagem, nivel: "continente" });
    }
    for (const reg of cont.regioes || []) {
      if (reg.mapa?.imagem) {
        list.push({ id: reg.id, nome: reg.nome, imagem: reg.mapa.imagem, nivel: "regiao" });
      }
      for (const alt of reg.camadas_alternativas || []) {
        if (alt.imagem) {
          list.push({ id: alt.id, nome: alt.nome, imagem: alt.imagem, nivel: "camada" });
        }
      }
    }
  }
  return list;
}

function renderBreadcrumb() {
  const nav = document.getElementById("breadcrumb");
  if (!nav) return;

  const maps = getAllMapsIndex();
  const crumbs = state.navStack.map((item, idx) => {
    const active = item.id === state.currentMapId ? "active" : "";
    const canClose = state.navStack.length > 1;
    const closeBtn = canClose
      ? `<button type="button" class="crumb-close" data-close-idx="${idx}" title="Fechar mapa do histórico">×</button>`
      : "";

    return `
      <span class="crumb-item">
        <button type="button" data-nav-idx="${idx}" class="${active}">${item.nome}</button>
        ${closeBtn}
      </span>
    `;
  });

  const selector = maps.length
    ? `<select id="map-switcher" title="Trocar mapa">
        ${maps
          .map(
            (m) =>
              `<option value="${m.id}" ${m.id === state.currentMapId ? "selected" : ""}>${m.nome}</option>`
          )
          .join("")}
      </select>`
    : "";

  nav.innerHTML = `${crumbs.join(" <span class='sep'>/</span> ")} ${selector}`;

  nav.querySelectorAll("[data-nav-idx]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.navIdx);
      const target = state.navStack[idx];
      if (!target) return;
      setActiveMap(target.id, target.imagem, false);
    });
  });

  nav.querySelectorAll("[data-close-idx]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const idx = Number(btn.dataset.closeIdx);
      const removed = state.navStack[idx];
      if (!removed || state.navStack.length <= 1) return;

      const wasActive = removed.id === state.currentMapId;
      state.navStack.splice(idx, 1);

      if (wasActive) {
        const next = state.navStack[Math.min(idx, state.navStack.length - 1)];
        setActiveMap(next.id, next.imagem, false);
      } else {
        renderBreadcrumb();
      }
    });
  });

  const switcher = nav.querySelector("#map-switcher");
  if (switcher) {
    switcher.addEventListener("change", (e) => {
      const chosen = maps.find((m) => m.id === e.target.value);
      if (!chosen) return;
      state.navStack.push({ id: chosen.id, nome: chosen.nome, imagem: chosen.imagem });
      setActiveMap(chosen.id, chosen.imagem, true);
    });
  }
}

export function setActiveMap(mapId, imagem, pushStack = false) {
  state.currentMapId = mapId;
  state.currentMapImage = imagem;

  if (pushStack) {
    const maps = getAllMapsIndex();
    const found = maps.find((m) => m.id === mapId);
    if (found && state.navStack.at(-1)?.id !== found.id) {
      state.navStack.push({ id: found.id, nome: found.nome, imagem: found.imagem });
    }
  }

  if (state.baseOverlay) {
    state.map.removeLayer(state.baseOverlay);
    state.baseOverlay = null;
  }

  loadImageWithFallback(
    imagem,
    (resolvedUrl, img) => {
      const h = img.naturalHeight || 1000;
      const w = img.naturalWidth || 1400;
      const bounds = [
        [0, 0],
        [h, w]
      ];
      state.baseOverlay = L.imageOverlay(resolvedUrl, bounds).addTo(state.map);
      state.map.fitBounds(bounds);
    },
    () => {
      state.baseOverlay = L.imageOverlay(imagem, DEFAULT_BOUNDS).addTo(state.map);
      state.map.fitBounds(DEFAULT_BOUNDS);
    }
  );

  renderBreadcrumb();
  renderHexLayer(state.currentMapId);
}

export function openHexInspector(hex) {
  const inspector = document.getElementById("inspector");
  const locais = state.locationsData.locais.filter(
    (l) => l.hex_id === hex.id && canSee(l)
  );

  inspector.dataset.hexId = hex.id;
  inspector.classList.remove("hidden");

  const masterHexActions = state.masterMode
    ? `
      <div class="inspector-master-actions">
        <button type="button" id="btn-edit-this-hex">Editar Hexágono</button>
        <button type="button" id="btn-delete-this-hex" class="danger">Excluir Hexágono</button>
      </div>
    `
    : "";

  const extraLists = `
    ${hex.flora?.length ? `<p><strong>Flora:</strong> ${hex.flora.join(", ")}</p>` : ""}
    ${hex.fauna?.length ? `<p><strong>Fauna:</strong> ${hex.fauna.join(", ")}</p>` : ""}
    ${hex.criaturas?.length ? `<p><strong>Criaturas:</strong> ${hex.criaturas.join(", ")}</p>` : ""}
  `;

  inspector.innerHTML = `
    <div class="inspector-head">
      <h2>Hexágono ${hex.id}</h2>
      <button id="close-inspector" title="Fechar">✕</button>
    </div>
    ${masterHexActions}
    <p><strong>Bioma:</strong> ${hex.bioma || "—"} · <strong>Reino:</strong> ${hex.reino || "—"}</p>
    ${hex.condado ? `<p><strong>Condado:</strong> ${hex.condado}</p>` : ""}
    ${extraLists}
    <h3>Locais vinculados (${locais.length})</h3>
    ${
      locais.length
        ? locais
            .map((local) => {
              const abas = ABAS_POR_TIPO[local.tipo] || ABAS_POR_TIPO.vila;
              const temMapa =
                Boolean(local.mapa?.imagem) &&
                (state.masterMode || local.mapa.visivel_jogadores !== false);
              const ocultoBadge =
                state.masterMode && local.visivel_jogadores === false
                  ? `<span class="badge muted">Oculto</span>`
                  : "";

              return `
                <article class="local-card">
                  <div class="local-head">
                    <div>
                      <strong>${local.nome}</strong> <em>(${local.tipo})</em>
                      ${ocultoBadge}
                    </div>
                    <div>${renderHighlightBadges(local.destaques)}</div>
                  </div>
                  ${
                    temMapa
                      ? `<button data-open-map="${local.id}">Ver mapa</button>`
                      : ""
                  }
                  <div class="tabs">
                    ${abas
                      .map(
                        ([key, label]) => `
                          <details>
                            <summary>${label}</summary>
                            <p>${local.abas?.[key] || "Sem registro."}</p>
                          </details>
                        `
                      )
                      .join("")}
                  </div>
                  ${
                    state.masterMode && local.notas_mestre
                      ? `<p class="master-note"><strong>Mestre:</strong> ${local.notas_mestre}</p>`
                      : ""
                  }
                </article>
              `;
            })
            .join("")
        : "<p>Nenhum local visível neste hexágono.</p>"
    }
  `;

  inspector.querySelector("#close-inspector")?.addEventListener("click", () => {
    inspector.classList.add("hidden");
    delete inspector.dataset.hexId;
  });

  inspector.querySelector("#btn-edit-this-hex")?.addEventListener("click", () => {
    state.master?.startEditHex(hex);
  });

  inspector.querySelector("#btn-delete-this-hex")?.addEventListener("click", () => {
    const ok = confirm(`Excluir o hexágono ${hex.id} e os locais vinculados a ele?`);
    if (!ok) return;
    state.master?.deleteHex(hex.id, { removeLinkedLocais: true });
  });

  inspector.querySelectorAll("[data-open-map]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const local = state.locationsData.locais.find((l) => l.id === btn.dataset.openMap);
      openLocalMapModal(local);
    });
  });
}

function renderHexLayer(mapId) {
  if (!state.layerGroup) return;
  state.layerGroup.clearLayers();

  const hexes = state.locationsData.hexagonos.filter(
    (h) => h.mapa_id === mapId && canSee(h)
  );

  hexes.forEach((hex) => {
    const locaisHex = state.locationsData.locais.filter(
      (l) => l.hex_id === hex.id && canSee(l)
    );
    const destaques = [...new Set(locaisHex.flatMap((l) => l.destaques || []))];
    const filtrados = state.activeHighlight
      ? destaques.includes(state.activeHighlight)
      : true;

    const marker = L.circleMarker(hex.coords, {
      radius: 10,
      opacity: filtrados ? 1 : 0.25,
      fillOpacity: filtrados ? 0.75 : 0.15
    });

    if (destaques.length) {
      marker.bindTooltip(renderHighlightBadges(destaques), {
        permanent: true,
        direction: "top",
        className: "hex-badges"
      });
    }

    marker.on("click", () => openHexInspector(hex));
    marker.addTo(state.layerGroup);
  });
}

function renderFilters() {
  const container = document.getElementById("highlight-filters");
  if (!container) return;

  const chips = [
    `<button data-filter="" class="${!state.activeHighlight ? "active" : ""}">Todos</button>`,
    ...state.highlights
      .filter((h) => state.masterMode || h.padrao_visivel !== false)
      .map(
        (h) =>
          `<button data-filter="${h.id}" class="${
            state.activeHighlight === h.id ? "active" : ""
          }">${h.rotulo}</button>`
      )
  ];

  container.innerHTML = chips.join("");
  container.querySelectorAll("button").forEach((b) => {
    b.addEventListener("click", () => {
      state.activeHighlight = b.dataset.filter || null;
      renderFilters();
      renderHexLayer(state.currentMapId);
    });
  });
}

function buildPublicPayload() {
  const publicLocais = state.locationsData.locais
    .filter((l) => l.visivel_jogadores !== false)
    .map(({ notas_mestre, ...rest }) => ({
      ...rest,
      mapa: rest.mapa?.visivel_jogadores === false ? null : rest.mapa
    }));

  return {
    mundo: state.world,
    destaques_catalogo: state.highlights.filter((h) => h.padrao_visivel !== false),
    hexagonos: state.locationsData.hexagonos.filter((h) => h.visivel_jogadores !== false),
    locais: publicLocais
  };
}

function exportJson(filename, payload) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json"
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function setSaveStatus(text, isError = false) {
  const el = document.getElementById("save-status");
  if (!el) return;
  el.textContent = text;
  el.classList.toggle("error", isError);
}

function syncMasterActionsVisibility() {
  const box = document.getElementById("master-actions");
  if (!box) return;
  box.classList.toggle("hidden", !state.masterMode);
}

function getGithubSyncConfig() {
  try {
    return JSON.parse(localStorage.getItem(GITHUB_SYNC_CONFIG_KEY) || "null");
  } catch {
    return null;
  }
}

function toBase64Utf8(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
}

async function upsertGitHubFile(config, path, contentObj, commitMessage) {
  const { owner, repo, branch = "main", token } = config;
  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${path}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json"
  };

  let sha;
  const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, { headers });
  if (getRes.ok) {
    const existing = await getRes.json();
    sha = existing.sha;
  }

  const putRes = await fetch(apiUrl, {
    method: "PUT",
    headers,
    body: JSON.stringify({
      message: commitMessage,
      content: toBase64Utf8(JSON.stringify(contentObj, null, 2)),
      branch,
      ...(sha ? { sha } : {})
    })
  });

  if (!putRes.ok) {
    const errText = await putRes.text();
    throw new Error(`${path} (${putRes.status}): ${errText}`);
  }
}

async function publishAllPublicToGitHub(config, publicPayload) {
  const stamp = new Date().toISOString();
  await upsertGitHubFile(
    config,
    config.locationsPath || "data/locations.json",
    {
      hexagonos: publicPayload.hexagonos,
      locais: publicPayload.locais
    },
    `Atualiza locais/hexágonos públicos (${stamp})`
  );
  await upsertGitHubFile(
    config,
    config.highlightsPath || "data/highlights.json",
    {
      destaques_catalogo: publicPayload.destaques_catalogo
    },
    `Atualiza rótulos públicos (${stamp})`
  );
}

function persistAndRefresh() {
  state.master?.saveSnapshot();
  renderFilters();
  renderHexLayer(state.currentMapId);
  const now = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  setSaveStatus(`Rascunho salvo às ${now}`);
}

async function init() {
  const [worldDoc, highlightsDoc, locationsDoc] = await Promise.all([
    loadJson("data/world.json"),
    loadJson("data/highlights.json"),
    loadJson("data/locations.json")
  ]);

  const saved = loadSavedOverrides();

  state.world = worldDoc.mundo;
  state.highlights = saved?.destaques_catalogo || highlightsDoc.destaques_catalogo || [];
  state.locationsData = saved?.locationsData || locationsDoc || { hexagonos: [], locais: [] };

  const tebrynMap = getAllMapsIndex().find((m) => m.id === "tebryn");
  const initialMap = tebrynMap || {
    id: state.world?.id || "drakon",
    nome: state.world?.nome || "Drakon",
    imagem: state.world?.mapa?.imagem || "assets/mapas/drakon.png"
  };
  state.navStack = [initialMap];

  state.map = L.map("map", {
    crs: L.CRS.Simple,
    minZoom: -2,
    maxZoom: 3
  });
  state.layerGroup = L.layerGroup().addTo(state.map);

  state.master = createMasterController({
    state,
    persistAndRefresh,
    openHexInspector
  });
  state.master.bindMapClick(state.map, () => state.currentMapId);

  setActiveMap(initialMap.id, initialMap.imagem, false);
  renderFilters();
  syncMasterActionsVisibility();
  setSaveStatus(saved ? "Rascunho local ativo" : "Dados base");

  document.getElementById("toggle-master").addEventListener("click", (e) => {
    state.masterMode = !state.masterMode;
    e.target.textContent = `Modo Mestre: ${state.masterMode ? "ON" : "OFF"}`;
    e.target.classList.toggle("active", state.masterMode);
    syncMasterActionsVisibility();
    renderFilters();
    renderHexLayer(state.currentMapId);
    state.master.renderPanel();

    const inspector = document.getElementById("inspector");
    if (inspector && !inspector.classList.contains("hidden") && inspector.dataset.hexId) {
      const hex = state.locationsData.hexagonos.find((h) => h.id === inspector.dataset.hexId);
      if (hex) openHexInspector(hex);
    }
  });

  document.getElementById("save-sync-all").addEventListener("click", async () => {
    state.master?.saveSnapshot();
    const publicPayload = buildPublicPayload();
    const cfg = getGithubSyncConfig();

    if (cfg?.owner && cfg?.repo && cfg?.token) {
      setSaveStatus("Publicando no GitHub...");
      try {
        await publishAllPublicToGitHub(cfg, publicPayload);
        clearOverrides();
        const now = new Date().toLocaleTimeString("pt-BR", {
          hour: "2-digit",
          minute: "2-digit"
        });
        setSaveStatus(`Publicado no GitHub às ${now} (aguarde o deploy do Pages)`);
      } catch (err) {
        setSaveStatus(`Salvo local; falha ao publicar (${err.message})`, true);
      }
      return;
    }

    exportJson("atlas-publico.json", publicPayload);
    const now = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    setSaveStatus(`Salvo local + JSON exportado às ${now}`);
  });

  document.getElementById("close-local-map").addEventListener("click", () => {
    document.getElementById("local-map-modal").close();
    if (state.localModalMap && state.localModalOverlay) {
      state.localModalMap.removeLayer(state.localModalOverlay);
      state.localModalOverlay = null;
    }
  });

  document.getElementById("export-full").addEventListener("click", () => {
    exportJson("atlas-backup-mestre.json", {
      mundo: state.world,
      destaques_catalogo: state.highlights,
      ...state.locationsData
    });
  });

  document.getElementById("export-public").addEventListener("click", () => {
    exportJson("atlas-publico.json", buildPublicPayload());
  });
}

init();
