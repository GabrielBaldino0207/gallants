import { saveOverrides, clearOverrides } from "./storage.js";

function parseCsvList(value) {
  return String(value || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function createMasterController(ctx) {
  const { state, persistAndRefresh, openHexInspector } = ctx;
  let placingHex = false;
  let editingHexId = null;
  let editingHighlightId = null;

  function ensurePanel() {
    let panel = document.getElementById("master-drawer");
    if (panel) return panel;

    panel = document.createElement("section");
    panel.id = "master-drawer";
    panel.className = "master-drawer hidden";
    document.querySelector(".layout").prepend(panel);
    return panel;
  }

  function startEditHex(hex) {
    if (!hex) return;
    editingHexId = hex.id;
    placingHex = false;
    if (!state.masterMode) {
      state.masterMode = true;
      const btn = document.getElementById("toggle-master");
      if (btn) {
        btn.textContent = "Modo Mestre: ON";
        btn.classList.add("active");
      }
    }
    renderPanel();
    const panel = document.getElementById("master-drawer");
    panel?.scrollTo({ top: panel.scrollHeight, behavior: "smooth" });
  }

  function deleteHex(hexId, { removeLinkedLocais = true } = {}) {
    const idx = state.locationsData.hexagonos.findIndex((h) => h.id === hexId);
    if (idx === -1) return false;

    state.locationsData.hexagonos.splice(idx, 1);
    if (removeLinkedLocais) {
      state.locationsData.locais = state.locationsData.locais.filter(
        (l) => l.hex_id !== hexId
      );
    }

    if (editingHexId === hexId) {
      editingHexId = null;
    }

    const inspector = document.getElementById("inspector");
    if (inspector && inspector.dataset.hexId === hexId) {
      inspector.classList.add("hidden");
      delete inspector.dataset.hexId;
    }

    persistAndRefresh();
    renderPanel();
    return true;
  }

  function refreshInspectorIfOpen() {
    const inspector = document.getElementById("inspector");
    if (inspector && !inspector.classList.contains("hidden") && inspector.dataset.hexId) {
      const hex = state.locationsData.hexagonos.find((h) => h.id === inspector.dataset.hexId);
      if (hex) openHexInspector(hex);
    }
  }

  function renderPanel() {
    const panel = ensurePanel();
    if (!state.masterMode) {
      panel.classList.add("hidden");
      placingHex = false;
      return;
    }

    panel.classList.remove("hidden");

    const hexes = state.locationsData.hexagonos;
    const activeHex =
      hexes.find((h) => h.id === editingHexId) ||
      hexes.find((h) => h.mapa_id === state.currentMapId) ||
      hexes[0] ||
      null;

    if (activeHex) {
      editingHexId = activeHex.id;
    }

    const hexOptions = hexes
      .map(
        (h) =>
          `<option value="${h.id}" ${
            activeHex && h.id === activeHex.id ? "selected" : ""
          }>${h.id} (${h.mapa_id})</option>`
      )
      .join("");

    const highlights = state.highlights || [];
    const activeHighlight =
      highlights.find((h) => h.id === editingHighlightId) || highlights[0] || null;

    if (activeHighlight) {
      editingHighlightId = activeHighlight.id;
    }

    const highlightOptions = highlights
      .map(
        (h) =>
          `<option value="${h.id}" ${
            activeHighlight && h.id === activeHighlight.id ? "selected" : ""
          }>${h.rotulo} — ${h.descricao || h.id}</option>`
      )
      .join("");

    panel.innerHTML = `
      <h3>Ferramentas do Mestre</h3>
      <div class="master-actions">
        <button id="btn-add-hex" class="${placingHex ? "active" : ""}">
          ${placingHex ? "Clique no mapa..." : "+ Novo Hexágono"}
        </button>
        <button id="btn-reset-storage">Resetar Alterações Locais</button>
      </div>

      <form id="form-edit-hex" class="master-box">
        <h4>Editar / Excluir Hexágono</h4>
        ${
          hexes.length
            ? `
          <label>Hexágono
            <select name="hex_select" id="master-hex-select">${hexOptions}</select>
          </label>
          <div class="master-row">
            <label>Lat
              <input name="lat" type="number" step="0.1" value="${activeHex.coords?.[0] ?? 0}" required />
            </label>
            <label>Lng
              <input name="lng" type="number" step="0.1" value="${activeHex.coords?.[1] ?? 0}" required />
            </label>
          </div>
          <input name="bioma" placeholder="Bioma" value="${activeHex.bioma || ""}" />
          <input name="reino" placeholder="Reino / Região" value="${activeHex.reino || ""}" />
          <input name="condado" placeholder="Condado" value="${activeHex.condado || ""}" />
          <input name="flora" placeholder="Flora (separada por vírgula)" value="${(activeHex.flora || []).join(", ")}" />
          <input name="fauna" placeholder="Fauna (separada por vírgula)" value="${(activeHex.fauna || []).join(", ")}" />
          <input name="criaturas" placeholder="Criaturas (separadas por vírgula)" value="${(activeHex.criaturas || []).join(", ")}" />
          <label>
            <input name="visivel_jogadores" type="checkbox" ${
              activeHex.visivel_jogadores !== false ? "checked" : ""
            } />
            Visível aos jogadores
          </label>
          <label>
            <input name="remove_linked_locais" type="checkbox" checked />
            Excluir também locais vinculados ao remover
          </label>
          <div class="master-actions-inline">
            <button type="submit">Salvar Hexágono</button>
            <button type="button" id="btn-delete-hex" class="danger">Excluir</button>
          </div>
        `
            : `<p class="muted-text">Nenhum hexágono cadastrado ainda.</p>`
        }
      </form>

      <form id="form-edit-highlight" class="master-box">
        <h4>Editar / Excluir Rótulo</h4>
        ${
          highlights.length
            ? `
          <label>Rótulo
            <select name="highlight_select" id="master-highlight-select">${highlightOptions}</select>
          </label>
          <input name="rotulo" placeholder="Rótulo (ex.: SP, Casa, ★)" value="${activeHighlight.rotulo || ""}" required />
          <input name="descricao" placeholder="Descrição (ex.: Simon Petrikov)" value="${activeHighlight.descricao || ""}" />
          <div class="master-row">
            <label>Cor
              <input name="cor" type="color" value="${activeHighlight.cor || "#e11d48"}" />
            </label>
            <label>Ícone
              <select name="icone">
                <option value="badge-letter" ${
                  activeHighlight.icone !== "home" ? "selected" : ""
                }>Texto / Sigla</option>
                <option value="home" ${
                  activeHighlight.icone === "home" ? "selected" : ""
                }>Casa (⌂)</option>
              </select>
            </label>
          </div>
          <label>
            <input name="padrao_visivel" type="checkbox" ${
              activeHighlight.padrao_visivel !== false ? "checked" : ""
            } />
            Visível por padrão aos jogadores
          </label>
          <div class="master-actions-inline">
            <button type="submit">Salvar Rótulo</button>
            <button type="button" id="btn-delete-highlight" class="danger">Excluir</button>
          </div>
        `
            : `<p class="muted-text">Nenhum rótulo cadastrado ainda.</p>`
        }
      </form>

      <form id="form-new-highlight" class="master-box">
        <h4>Novo Rótulo de Destaque</h4>
        <input name="rotulo" placeholder="Ex.: B ou ★" required />
        <input name="descricao" placeholder="Ex.: Jogador Bruno / Base" />
        <input name="cor" type="color" value="#e11d48" />
        <button type="submit">Adicionar Rótulo</button>
      </form>

      <form id="form-new-local" class="master-box">
        <h4>Novo Local / Mapa Interno</h4>
        <input name="nome" placeholder="Nome do local" required />
        <select name="tipo">
          <option value="vila">Vila</option>
          <option value="cidade">Cidade</option>
          <option value="capital">Capital</option>
          <option value="dungeon">Dungeon</option>
        </select>
        <select name="hex_id">${hexOptions}</select>
        <input name="destaques" placeholder="Destaques (ex.: casa,jogador-s)" />
        <input name="mapa_img" placeholder="Mapa (ex.: assets/locais/cripta.png)" />
        <input type="file" name="mapa_file_input" accept="image/*" />
        <textarea name="comercio" placeholder="Descrição / Comércio"></textarea>
        <textarea name="lendas" placeholder="Lendas"></textarea>
        <textarea name="notas_mestre" placeholder="Notas secretas do Mestre"></textarea>
        <label><input type="checkbox" name="visivel_jogadores" checked /> Visível aos jogadores</label>
        <button type="submit">Salvar Local</button>
      </form>
    `;

    panel.querySelector("#btn-add-hex").addEventListener("click", () => {
      placingHex = !placingHex;
      renderPanel();
    });

    panel.querySelector("#btn-reset-storage").addEventListener("click", () => {
      clearOverrides();
      location.reload();
    });

    const hexSelect = panel.querySelector("#master-hex-select");
    if (hexSelect) {
      hexSelect.addEventListener("change", (e) => {
        editingHexId = e.target.value;
        renderPanel();
      });
    }

    const editForm = panel.querySelector("#form-edit-hex");
    if (editForm && activeHex) {
      editForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const targetId = String(fd.get("hex_select") || activeHex.id);
        const hex = state.locationsData.hexagonos.find((h) => h.id === targetId);
        if (!hex) return;

        hex.coords = [
          Number(fd.get("lat")) || 0,
          Number(fd.get("lng")) || 0
        ];
        hex.bioma = String(fd.get("bioma") || "").trim();
        hex.reino = String(fd.get("reino") || "").trim();
        hex.condado = String(fd.get("condado") || "").trim();
        hex.flora = parseCsvList(fd.get("flora"));
        hex.fauna = parseCsvList(fd.get("fauna"));
        hex.criaturas = parseCsvList(fd.get("criaturas"));
        hex.visivel_jogadores = fd.get("visivel_jogadores") === "on";

        editingHexId = hex.id;
        persistAndRefresh();
        renderPanel();
        openHexInspector(hex);
      });

      panel.querySelector("#btn-delete-hex")?.addEventListener("click", () => {
        const fd = new FormData(editForm);
        const targetId = String(fd.get("hex_select") || activeHex.id);
        const removeLinkedLocais = fd.get("remove_linked_locais") === "on";

        const ok = confirm(
          removeLinkedLocais
            ? `Excluir o hexágono ${targetId} e todos os locais vinculados a ele?`
            : `Excluir apenas o hexágono ${targetId}?`
        );
        if (!ok) return;

        deleteHex(targetId, { removeLinkedLocais });
      });
    }

    const highlightSelect = panel.querySelector("#master-highlight-select");
    if (highlightSelect) {
      highlightSelect.addEventListener("change", (e) => {
        editingHighlightId = e.target.value;
        renderPanel();
      });
    }

    const editHighlightForm = panel.querySelector("#form-edit-highlight");
    if (editHighlightForm && activeHighlight) {
      editHighlightForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const targetId = String(fd.get("highlight_select") || activeHighlight.id);
        const item = state.highlights.find((h) => h.id === targetId);
        if (!item) return;

        item.rotulo = String(fd.get("rotulo") || "").trim();
        item.descricao = String(fd.get("descricao") || item.rotulo).trim();
        item.cor = String(fd.get("cor") || "#e11d48");
        item.icone = String(fd.get("icone") || "badge-letter");
        item.padrao_visivel = fd.get("padrao_visivel") === "on";

        editingHighlightId = item.id;
        persistAndRefresh();
        renderPanel();
        refreshInspectorIfOpen();
      });

      panel.querySelector("#btn-delete-highlight")?.addEventListener("click", () => {
        const fd = new FormData(editHighlightForm);
        const targetId = String(fd.get("highlight_select") || activeHighlight.id);
        const item = state.highlights.find((h) => h.id === targetId);
        if (!item) return;

        const ok = confirm(
          `Excluir o rótulo "${item.rotulo}" (${item.descricao || item.id})? Ele também será removido dos locais.`
        );
        if (!ok) return;

        state.highlights = state.highlights.filter((h) => h.id !== targetId);
        state.locationsData.locais.forEach((loc) => {
          if (Array.isArray(loc.destaques)) {
            loc.destaques = loc.destaques.filter((id) => id !== targetId);
          }
        });

        if (state.activeHighlight === targetId) {
          state.activeHighlight = null;
        }
        editingHighlightId = state.highlights[0]?.id || null;

        persistAndRefresh();
        renderPanel();
        refreshInspectorIfOpen();
      });
    }

    panel.querySelector("#form-new-highlight").addEventListener("submit", (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const rotulo = String(fd.get("rotulo")).trim();
      const id = `tag-${rotulo.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString().slice(-3)}`;

      state.highlights.push({
        id,
        rotulo,
        descricao: String(fd.get("descricao") || rotulo).trim(),
        icone: rotulo.toLowerCase() === "casa" ? "home" : "badge-letter",
        cor: String(fd.get("cor") || "#e11d48"),
        padrao_visivel: true
      });
      editingHighlightId = id;
      persistAndRefresh();
      renderPanel();
      e.target.reset();
    });

    panel.querySelector("#form-new-local").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const file = fd.get("mapa_file_input");
      let mapaImg = String(fd.get("mapa_img") || "").trim();

      if (file && file.size > 0) {
        mapaImg = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.readAsDataURL(file);
        });
      }

      const destaques = parseCsvList(fd.get("destaques"));
      const nome = String(fd.get("nome")).trim();
      const hexId = String(fd.get("hex_id"));
      const tipo = String(fd.get("tipo"));
      const visivel = fd.get("visivel_jogadores") === "on";

      const novoLocal = {
        id: `${nome.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString().slice(-4)}`,
        nome,
        tipo,
        hex_id: hexId,
        visivel_jogadores: visivel,
        exibir_rotulo_mapa: false,
        destaques,
        abas: {
          descricao_comercio: String(fd.get("comercio") || ""),
          lendas: String(fd.get("lendas") || ""),
          missoes: "",
          guildas: ""
        },
        notas_mestre: String(fd.get("notas_mestre") || ""),
        mapa: mapaImg
          ? { titulo: `Mapa — ${nome}`, imagem: mapaImg, visivel_jogadores: visivel }
          : null
      };

      state.locationsData.locais.push(novoLocal);
      persistAndRefresh();
      const hex = state.locationsData.hexagonos.find((h) => h.id === hexId);
      if (hex) openHexInspector(hex);
      e.target.reset();
    });
  }

  function bindMapClick(map, getCurrentMapId) {
    map.on("click", (ev) => {
      if (!state.masterMode || !placingHex) return;
      const mapId = getCurrentMapId();
      const bioma = prompt("Bioma do hexágono:", "Planície") || "Planície";
      const reino = prompt("Reino/Região:", mapId) || mapId;
      const hex = {
        id: `${mapId}-h-${state.locationsData.hexagonos.length + 1}`,
        mapa_id: mapId,
        coords: [Number(ev.latlng.lat.toFixed(1)), Number(ev.latlng.lng.toFixed(1))],
        bioma,
        reino,
        condado: "",
        flora: [],
        fauna: [],
        criaturas: [],
        visivel_jogadores: true
      };
      state.locationsData.hexagonos.push(hex);
      editingHexId = hex.id;
      placingHex = false;
      persistAndRefresh();
      renderPanel();
      openHexInspector(hex);
    });
  }

  function saveSnapshot() {
    saveOverrides({
      destaques_catalogo: state.highlights,
      locationsData: state.locationsData
    });
  }

  return { renderPanel, bindMapClick, saveSnapshot, startEditHex, deleteHex };
}