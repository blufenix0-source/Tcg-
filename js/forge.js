/* ==========================================================================
 * MÓDULO 2 (V5) — LA FORJA AUTÓNOMA (COMPATIBLE CON CARTAS V1 Y CACHÉ PWA)
 * Archivo: js/forge.js
 * ========================================================================== */
(function () {
  'use strict';

  const st = {
    subView: 'gallery',
    draft: null,
    editingRawIdx: -1,
    scope: 'lv',
    activeLv: 0,
    q: '',
    filterType: 'all',
    filterColor: 'all',
    filterFranchise: 'all'
  };

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function localUid(p = 'id') {
    return `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function normZoom(val) {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return 1;
    return n > 5 ? +(n / 100).toFixed(2) : n;
  }

  function normFrame(frame) {
    const f = frame || {};
    const x = Number.isFinite(Number(f.x ?? f.posX)) ? Number(f.x ?? f.posX) : 50;
    const y = Number.isFinite(Number(f.y ?? f.posY)) ? Number(f.y ?? f.posY) : 25;
    return { x, y, zoom: normZoom(f.zoom ?? f.scale) };
  }

  function localFrameStyle(frame) {
    const f = normFrame(frame);
    return `object-fit:cover;object-position:${f.x}% ${f.y}%;transform:scale(${f.zoom});transform-origin:${f.x}% ${f.y}%;`;
  }

  /* Constructores autónomos (funcionan incluso si schema-lego anterior sigue en caché) */
  function localCreateBlock(trigger = 'on_play') {
    return {
      id: localUid('blk'),
      trigger,
      condition: 'none',
      action: 'deal_damage',
      target: trigger === 'cmd_passive' ? 'synergy_allies' : 'chosen_enemy',
      amount: 2, atkMod: 1, hpMod: 1,
      keywordId: 'quick_attack', duration: 'permanent',
      laneDest: 'adjacent', poolFilter: 'any', tokenRef: 'self_copy',
      manaCost: 1, cooldown: 2
    };
  }

  function localSyncRoot(c) {
    if (!c || !Array.isArray(c.levels) || !c.levels.length) return c;
    const lv0 = c.levels[0];
    if (lv0.name || !c.name) c.name = lv0.name || c.name || '';
    else lv0.name = c.name;
    lv0.imgFrame    = normFrame(lv0.imgFrame);
    c.image         = lv0.image || '';
    c.imgFrame      = normFrame(lv0.imgFrame);
    c.atk           = Number(lv0.atk ?? 0);
    c.hp            = Number(lv0.hp ?? 1);
    c.pilotBonusAtk = Number(lv0.pilotBonusAtk ?? 2);
    c.pilotBonusHp  = Number(lv0.pilotBonusHp ?? 2);
    c.spellSpeed    = lv0.spellSpeed || (c.type === 'emergency' ? 'burst' : 'fast');
    c.keywords      = Array.isArray(lv0.keywords) ? lv0.keywords : [];
    c.blocks        = Array.isArray(lv0.blocks) ? lv0.blocks : [];
    return c;
  }

  function localCreateBlankCard(type = 'unit') {
    const defTrig = (type === 'spell' || type === 'emergency') ? 'spell_resolve'
      : type === 'terrain' ? 'aura_lane' : 'on_play';
    const card = {
      id: localUid('crd'),
      type,
      name: '',
      color: 'neutral',
      cost: type === 'emergency' || type === 'token' ? 0 : 2,
      franchiseName: '',
      codexTags: [],
      signatureSpellId: '',
      commanderBlocks: [],
      levels: [{
        id: localUid('lv'),
        name: '',
        image: '',
        imgFrame: { x: 50, y: 25, zoom: 1 },
        atk: type === 'equipment' ? 1 : (type === 'mecha' ? 3 : 2),
        hp:  type === 'equipment' ? 1 : (type === 'mecha' ? 4 : 3),
        pilotBonusAtk: 2,
        pilotBonusHp: 2,
        spellSpeed: type === 'emergency' ? 'burst' : 'fast',
        keywords: [],
        blocks: (type === 'spell' || type === 'emergency' || type === 'terrain') ? [localCreateBlock(defTrig)] : [],
        levelUpRule: { templateId: 'strikes_dealt', goal: 2, filterTag: '', resetOnDeath: false }
      }],
      updatedAt: Date.now()
    };
    return localSyncRoot(card);
  }

  function localNormalizeCard(raw) {
    if (!raw || typeof raw !== 'object') return localCreateBlankCard('unit');
    const c = JSON.parse(JSON.stringify(raw));
    if (c.id === undefined || c.id === null || c.id === '') c.id = localUid('crd');
    c.type = c.type || 'unit';
    c.color = c.color || 'neutral';
    c.cost = c.type === 'emergency' ? 0 : Math.max(0, Number(c.cost ?? 2));
    c.codexTags = Array.isArray(c.codexTags) ? c.codexTags.filter(Boolean) : [];
    c.commanderBlocks = Array.isArray(c.commanderBlocks) ? c.commanderBlocks : [];

    const normKw = (k) => !k ? null : (typeof k === 'string' ? { id: k, value: 1 } : (k.id ? { id: k.id, value: Math.max(1, Number(k.value) || 1) } : null));
    const rootImg = c.image || c.img || c.art || '';

    if (!Array.isArray(c.levels) || c.levels.length === 0) {
      c.levels = [{
        id: localUid('lv'),
        name: c.name || '',
        image: rootImg,
        imgFrame: normFrame(c.imgFrame),
        atk: Number.isFinite(Number(c.atk)) ? Number(c.atk) : (c.type === 'equipment' ? 1 : 2),
        hp:  Number.isFinite(Number(c.hp))  ? Number(c.hp)  : (c.type === 'equipment' ? 1 : 3),
        pilotBonusAtk: Number(c.pilotBonusAtk ?? 2),
        pilotBonusHp:  Number(c.pilotBonusHp ?? 2),
        spellSpeed: c.spellSpeed || (c.type === 'emergency' ? 'burst' : 'fast'),
        keywords: Array.isArray(c.keywords) ? c.keywords.map(normKw).filter(Boolean) : [],
        blocks:   Array.isArray(c.blocks) ? c.blocks : [],
        levelUpRule: Object.assign({ templateId: 'strikes_dealt', goal: 2, filterTag: '', resetOnDeath: false }, c.levelUpRule || {})
      }];
    } else {
      c.levels = c.levels.map((lv, idx) => ({
        id: lv.id || localUid('lv'),
        name: lv.name || (idx === 0 ? (c.name || '') : `${c.name || 'Carta'} (Nv.${idx + 1})`),
        image: lv.image || lv.img || lv.art || (idx === 0 ? rootImg : ''),
        imgFrame: normFrame(lv.imgFrame || (idx === 0 ? c.imgFrame : null)),
        atk: Number.isFinite(Number(lv.atk)) ? Number(lv.atk) : Number(c.atk ?? 2),
        hp:  Number.isFinite(Number(lv.hp))  ? Number(lv.hp)  : Number(c.hp ?? 3),
        pilotBonusAtk: Number(lv.pilotBonusAtk ?? c.pilotBonusAtk ?? 2),
        pilotBonusHp:  Number(lv.pilotBonusHp ?? c.pilotBonusHp ?? 2),
        spellSpeed: lv.spellSpeed || c.spellSpeed || (c.type === 'emergency' ? 'burst' : 'fast'),
        keywords: Array.isArray(lv.keywords) ? lv.keywords.map(normKw).filter(Boolean) : [],
        blocks:   Array.isArray(lv.blocks) ? lv.blocks : [],
        levelUpRule: Object.assign({ templateId: 'strikes_dealt', goal: 2, filterTag: '', resetOnDeath: false }, lv.levelUpRule || {})
      }));
    }
    return localSyncRoot(c);
  }

  async function persistCards(cardsArr) {
    const state = window.TCGBridge.getState();
    state.cards = cardsArr;
    await window.TCGBridge.saveState();
  }

  function getIndexedCards() {
    const rawList = (window.TCGBridge?.getState?.() || {}).cards || [];
    return rawList.map((raw, rawIdx) => {
      const norm = localNormalizeCard(raw);
      norm._rawIdx = rawIdx;
      return norm;
    });
  }

  function collectCatalogHints(allCards) {
    const franSet = new Set();
    const tagSet = new Set();
    (allCards || []).forEach(c => {
      if (c && c.franchiseName) franSet.add(String(c.franchiseName).trim());
      (c?.codexTags || []).forEach(t => { if (t) tagSet.add(String(t).trim()); });
    });
    const state = window.TCGBridge?.getState?.() || {};
    const vaultList = window.TCGBridge?.getVaultItems?.() || state.vaultItems || state.vault || [];
    if (Array.isArray(vaultList)) {
      vaultList.forEach(v => {
        if (!v || typeof v !== 'object') return;
        const f = v.franchise || v.saga || v.series || v.title;
        if (f) franSet.add(String(f).trim());
      });
    }
    return {
      franchises: Array.from(franSet).filter(Boolean).sort((a, b) => String(a).localeCompare(String(b))),
      tags: Array.from(tagSet).filter(Boolean).sort((a, b) => String(a).localeCompare(String(b)))
    };
  }

  function refreshPreviewOnly() {
    if (!st.draft) return;
    localSyncRoot(st.draft);
    const box = document.getElementById('tcg-forge-preview-box');
    if (box && window.TCGCardView) {
      box.innerHTML = window.TCGCardView.render(st.draft, {
        levelIndex: st.activeLv,
        showCommander: st.scope === 'cmd'
      });
    }
  }

  /* ------------------------------------------------------------------------
   * 1. RENDER PRINCIPAL DE #view-forge
   * ------------------------------------------------------------------------ */
  function renderForge() {
    const host = document.getElementById('view-forge');
    if (!host) return;
    try {
      const allCards = getIndexedCards();
      host.innerHTML = `
        <div class="max-w-6xl mx-auto space-y-3 pb-8">
          ${st.subView === 'editor' ? renderEditorView(allCards) : renderGalleryView(allCards)}
        </div>
      `;
    } catch (err) {
      console.error('[TCGForge Error]', err);
      host.innerHTML = `
        <div class="max-w-xl mx-auto p-4 rounded-2xl bg-rose-950/60 border-2 border-rose-400 text-rose-100 space-y-2">
          <div class="text-sm font-black">⚠ Error en La Forja</div>
          <div class="text-xs font-mono bg-black/50 p-2 rounded-lg">${esc(err?.message || String(err))}</div>
          <button type="button" onclick="TCGForge.backToGallery()" class="h-8 px-3 rounded-lg bg-white/15 text-xs font-bold">Volver</button>
        </div>
      `;
    }
  }

  function filterIndexedCards(allCards) {
    const S = window.TCGSchema;
    const q = S.normKey(st.q);
    return allCards.filter(c => {
      if (st.filterType !== 'all' && c.type !== st.filterType) return false;
      if (st.filterColor !== 'all' && c.color !== st.filterColor) return false;
      if (st.filterFranchise !== 'all' && S.normKey(c.franchiseName) !== S.normKey(st.filterFranchise)) return false;
      if (q && !S.normKey(`${c.name} ${c.franchiseName || ''} ${(c.codexTags || []).join(' ')}`).includes(q)) return false;
      return true;
    }).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  function renderGalleryView(allCards) {
    const S = window.TCGSchema;
    const actionsList = S.LEGO_ACTIONS || S.ACTIONS || [];
    const hints = collectCatalogHints(allCards);
    const filtered = filterIndexedCards(allCards);

    return `
      <div class="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/10">
        <div>
          <h1 class="text-base font-black text-white flex items-center gap-2">
            <i class="fa-solid fa-hammer text-[#facc15]"></i>
            <span>La Forja (${allCards.length} cartas)</span>
          </h1>
          <p class="text-[11px] text-slate-400">${S.KEYWORDS.length} Palabras Clave · ${actionsList.length} Bloques LEGO · Niveles universales (1 a ∞)</p>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <button type="button" onclick="TCGForge.loadSamplePack()"
                  class="h-8 px-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-200 text-[11px] font-black">
            ⚡ Pack Prueba
          </button>
          <button type="button" onclick="TCGForge.newCard('unit')"
                  class="h-8 px-3.5 rounded-xl bg-[#facc15] text-black text-xs font-black shadow">
            + Forjar Nueva Carta
          </button>
        </div>
      </div>

      <div class="p-2.5 rounded-2xl bg-[#111824] border border-white/10 flex flex-wrap items-center gap-2">
        <input type="text" value="${esc(st.q)}" placeholder="Buscar por nombre, franquicia o etiqueta..."
               oninput="TCGForge.setGalleryQuery(this.value)"
               class="h-8 px-3 rounded-xl bg-[#090d14] border border-white/10 text-xs text-white flex-1 min-w-[160px] focus:outline-none" />

        <select onchange="TCGForge.setGalleryFilter('filterType', this.value)"
                class="h-8 px-2.5 rounded-xl bg-[#090d14] border border-white/10 text-[11px] font-bold text-white">
          <option value="all" ${st.filterType === 'all' ? 'selected' : ''}>Todas las Clases</option>
          ${S.CARD_TYPES.map(t => `<option value="${t.id}" ${st.filterType === t.id ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}
        </select>

        <select onchange="TCGForge.setGalleryFilter('filterColor', this.value)"
                class="h-8 px-2.5 rounded-xl bg-[#090d14] border border-white/10 text-[11px] font-bold text-white">
          <option value="all" ${st.filterColor === 'all' ? 'selected' : ''}>Todos los Colores</option>
          ${S.COLORS.map(c => `<option value="${c.id}" ${st.filterColor === c.id ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}
        </select>

        <select onchange="TCGForge.setGalleryFilter('filterFranchise', this.value)"
                class="h-8 px-2.5 rounded-xl bg-[#090d14] border border-white/10 text-[11px] font-bold text-white">
          <option value="all" ${st.filterFranchise === 'all' ? 'selected' : ''}>Todas las Franquicias</option>
          ${hints.franchises.map(f => `<option value="${esc(f)}" ${st.filterFranchise === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}
        </select>
      </div>

      <div id="tcg-forge-grid">
        ${renderGalleryGridHTML(filtered)}
      </div>
    `;
  }

  function renderGalleryGridHTML(cards) {
    const S = window.TCGSchema;
    if (cards.length === 0) {
      return `
        <div class="py-12 text-center rounded-2xl bg-[#111824] border border-dashed border-white/15 space-y-2">
          <div class="text-sm font-black text-white">Sin cartas en esta vista</div>
          <p class="text-xs text-slate-400">Toca <strong>+ Forjar Nueva Carta</strong> arriba a la derecha para empezar.</p>
        </div>`;
    }

    return `
      <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5">
        ${cards.map(c => {
          const clr = S.byId(S.COLORS, c.color) || S.COLORS[0];
          const typ = S.byId(S.CARD_TYPES, c.type) || S.CARD_TYPES[1];
          const lvCount = c.levels?.length || 1;
          const rIdx = c._rawIdx;
          return `
            <div class="rounded-2xl bg-[#111824] border-2 overflow-hidden flex flex-col justify-between shadow" style="border-color:${clr.hex}66">
              <div onclick="TCGForge.editAt(${rIdx})" class="cursor-pointer">
                <div class="px-2 py-1 bg-[#090d14] border-b border-white/10 flex items-center gap-1.5">
                  <span class="w-5 h-5 rounded-full bg-sky-400 text-black text-[10px] font-black flex items-center justify-center flex-shrink-0">${c.type === 'emergency' ? 0 : c.cost}</span>
                  <span class="text-[11px] font-black text-white truncate flex-1">${esc(c.name || 'Sin nombre')}</span>
                  <span class="tcg-mana-pip ${clr.pipClass}" style="width:14px;height:14px;font-size:8px;">${clr.code}</span>
                </div>
                <div class="h-24 bg-[#070a10] relative overflow-hidden flex items-center justify-center">
                  ${c.image ? `<img src="${c.image}" referrerpolicy="no-referrer" class="w-full h-full pointer-events-none" style="${localFrameStyle(c.imgFrame)}" />`
                            : `<i class="fa-solid ${typ.icon} text-2xl opacity-35" style="color:${clr.hex}"></i>`}
                  <span class="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/80 text-[8.5px] font-black" style="color:${typ.color}">${esc(typ.label.split(' ')[0])}</span>
                  ${lvCount > 1 ? `<span class="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-amber-400 text-black text-[8.5px] font-black">${lvCount} Nvs</span>` : ''}
                  ${c.franchiseName ? `<span class="absolute bottom-1 left-1 px-1.5 py-0.2 rounded bg-black/80 text-[8px] font-bold text-amber-200 truncate max-w-[90%]">${esc(c.franchiseName)}</span>` : ''}
                </div>
              </div>

              <div class="px-2 py-1.5 bg-[#0b1018] border-t border-white/10 flex items-center justify-between gap-1">
                <button type="button" onclick="TCGForge.editAt(${rIdx})"
                        class="flex-1 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[10.5px] font-black">Editar</button>
                <button type="button" onclick="TCGForge.duplicateAt(${rIdx})" title="Duplicar"
                        class="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 text-[10.5px]"><i class="fa-solid fa-copy"></i></button>
                <button type="button" onclick="TCGForge.deleteAt(${rIdx})" title="Eliminar"
                        class="w-7 h-7 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 text-[10.5px]">✕</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderEditorView(allCards) {
    const S = window.TCGSchema;
    if (!st.draft) st.draft = localCreateBlankCard('unit');
    const d = st.draft;
    const typ = S.byId(S.CARD_TYPES, d.type) || S.CARD_TYPES[1];
    const isChamp = d.type === 'champion';
    if (!isChamp && st.scope === 'cmd') st.scope = 'lv';
    st.activeLv = Math.max(0, Math.min(d.levels.length - 1, st.activeLv));

    const lv = d.levels[st.activeLv];
    const hasNextLv = st.activeLv < d.levels.length - 1;
    const hints = collectCatalogHints(allCards);
    const spellPool = allCards.filter(c => c.type === 'spell' && String(c.id) !== String(d.id));
    const tokenPool = allCards.filter(c => c.type === 'token' && String(c.id) !== String(d.id));

    return `
      <div class="p-2.5 rounded-2xl bg-[#111824] border border-white/10 flex flex-wrap items-center justify-between gap-2">
        <button type="button" onclick="TCGForge.backToGallery()"
                class="h-8 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-bold">
          <i class="fa-solid fa-arrow-left mr-1"></i>Colección
        </button>
        <div class="text-xs font-black text-slate-300">
          Editando: <span class="text-[#facc15]">${esc(typ.label)}</span> · <span class="text-white">${d.levels.length} Nivel(es)</span>
        </div>
        <button type="button" onclick="TCGForge.saveDraft()"
                class="h-8 px-4 rounded-xl bg-[#facc15] hover:brightness-105 text-black text-xs font-black shadow">
          <i class="fa-solid fa-floppy-disk mr-1"></i>Guardar Carta
        </button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-[212px_minmax(0,1fr)] gap-3.5 items-start">
        <div class="p-2.5 rounded-2xl bg-[#111824] border border-white/10 flex flex-col items-center gap-2 md:sticky md:top-0">
          <div class="flex flex-wrap gap-1 justify-center w-full">
            ${d.levels.map((_, idx) => `
              <button type="button" onclick="TCGForge.selectLevel(${idx})"
                      class="px-2 py-0.5 rounded-lg text-[10px] font-black ${st.scope === 'lv' && st.activeLv === idx ? 'bg-[#facc15] text-black' : 'bg-[#090d14] text-slate-300'}">
                Nv.${idx + 1}
              </button>
            `).join('')}
            ${isChamp ? `
              <button type="button" onclick="TCGForge.selectCmdScope()"
                      class="px-2 py-0.5 rounded-lg text-[10px] font-black ${st.scope === 'cmd' ? 'bg-amber-400 text-black' : 'bg-[#090d14] text-amber-300'}">
                👑
              </button>` : ''}
          </div>
          <div id="tcg-forge-preview-box">
            ${window.TCGCardView ? window.TCGCardView.render(d, { levelIndex: st.activeLv, showCommander: st.scope === 'cmd' }) : ''}
          </div>
        </div>

        <div class="space-y-3">
          <div class="p-3 rounded-2xl bg-[#111824] border border-white/10 space-y-2.5">
            <div class="text-[11px] font-black text-[#facc15] uppercase">1. Identidad Global y Códice</div>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <div>
                <label class="text-[10px] font-bold text-slate-400">Categoría</label>
                <select onchange="TCGForge.setRootProp('type', this.value, true)"
                        class="w-full h-8 px-2 rounded-xl bg-[#090d14] border border-white/15 text-xs font-bold text-white">
                  ${S.CARD_TYPES.map(t => `<option value="${t.id}" ${d.type === t.id ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}
                </select>
              </div>

              <div>
                <label class="text-[10px] font-bold text-slate-400">Color</label>
                <select onchange="TCGForge.setRootProp('color', this.value, true)"
                        class="w-full h-8 px-2 rounded-xl bg-[#090d14] border border-white/15 text-xs font-bold text-white">
                  ${S.COLORS.map(c => `<option value="${c.id}" ${d.color === c.id ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}
                </select>
              </div>

              <div>
                <label class="text-[10px] font-bold text-slate-400">Coste Maná 💎</label>
                <input type="number" min="0" max="15" value="${d.type === 'emergency' ? 0 : d.cost}"
                       ${d.type === 'emergency' ? 'disabled' : ''}
                       oninput="TCGForge.setRootProp('cost', Number(this.value)||0, false)"
                       class="w-full h-8 px-2.5 rounded-xl bg-[#090d14] border border-white/15 text-xs font-black text-sky-300" />
              </div>

              <div>
                <label class="text-[10px] font-bold text-slate-400">Franquicia</label>
                <input type="text" list="tcg-fran-list" value="${esc(d.franchiseName)}" placeholder="Ej: Jojo"
                       oninput="TCGForge.setRootProp('franchiseName', this.value, false)"
                       class="w-full h-8 px-2.5 rounded-xl bg-[#090d14] border border-white/15 text-xs text-white" />
                <datalist id="tcg-fran-list">
                  ${hints.franchises.map(f => `<option value="${esc(f)}"></option>`).join('')}
                </datalist>
              </div>

              <div class="${isChamp ? '' : 'sm:col-span-2'}">
                <label class="text-[10px] font-bold text-slate-400">Etiquetas Códice (separadas por coma)</label>
                <input type="text" value="${esc((d.codexTags || []).join(', '))}" placeholder="Ej: Hamon, Stand, Vampiro"
                       oninput="TCGForge.setTags(this.value)"
                       class="w-full h-8 px-2.5 rounded-xl bg-[#090d14] border border-white/15 text-xs text-white" />
              </div>

              ${isChamp ? `
                <div>
                  <label class="text-[10px] font-bold text-amber-300">Hechizo Insignia (Copias)</label>
                  <select onchange="TCGForge.setRootProp('signatureSpellId', this.value, false)"
                          class="w-full h-8 px-2 rounded-xl bg-[#090d14] border border-amber-400/35 text-xs font-bold text-amber-200">
                    <option value="">Impulso de Campeón (Auto)</option>
                    ${spellPool.map(sp => `<option value="${sp.id}" ${String(d.signatureSpellId) === String(sp.id) ? 'selected' : ''}>${esc(sp.name)}</option>`).join('')}
                  </select>
                </div>` : ''}
            </div>
          </div>

          <div class="p-3 rounded-2xl bg-[#111824] border border-white/10 space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-[11px] font-black text-[#facc15] uppercase">2. Formas y Niveles (${d.levels.length})</span>
              <button type="button" onclick="TCGForge.addLevel()"
                      class="h-7 px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/45 text-emerald-200 text-[11px] font-black">
                + Añadir Nivel (Nv.${d.levels.length + 1})
              </button>
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              ${d.levels.map((_, idx) => `
                <button type="button" onclick="TCGForge.selectLevel(${idx})"
                        class="h-8 px-3 rounded-xl text-xs font-black border ${
                          st.scope === 'lv' && st.activeLv === idx
                            ? 'bg-[#facc15] text-black border-[#facc15]'
                            : 'bg-[#090d14] text-slate-200 border-white/15'
                        }">
                  Nivel ${idx + 1}${idx === d.levels.length - 1 && d.levels.length > 1 ? ' (Final)' : ''}
                </button>
              `).join('')}

              ${isChamp ? `
                <button type="button" onclick="TCGForge.selectCmdScope()"
                        class="h-8 px-3 rounded-xl text-xs font-black border ${
                          st.scope === 'cmd'
                            ? 'bg-amber-400 text-black border-amber-400'
                            : 'bg-amber-500/10 text-amber-200 border-amber-400/35'
                        }">
                  👑 Trono Commander
                </button>` : ''}
            </div>
          </div>

          ${st.scope === 'cmd'
            ? renderCommanderTabPanel(d, tokenPool)
            : renderLevelTabPanel(d, lv, st.activeLv, hasNextLv, typ, tokenPool)}
        </div>
      </div>
    `;
  }

  function renderCommanderTabPanel(d, tokenPool) {
    return `
      <div class="p-3 rounded-2xl bg-[#111824] border border-amber-400/35 space-y-2.5">
        <div class="flex items-center justify-between">
          <div>
            <div class="text-xs font-black text-amber-300">👑 Habilidades desde la Zona de Mando (Commander)</div>
            <p class="text-[10.5px] text-slate-400">Se activan mientras este Campeón permanece sentado en el Trono.</p>
          </div>
          <button type="button" onclick="TCGForge.addBlock(true)"
                  class="h-8 px-3 rounded-xl bg-amber-400 text-black text-[11px] font-black">
            + Habilidad Trono
          </button>
        </div>
        ${renderBlocksListHTML(d.commanderBlocks, true, tokenPool)}
      </div>
    `;
  }

  function renderLevelTabPanel(d, lv, lvIdx, hasNextLv, typ, tokenPool) {
    const S = window.TCGSchema;
    const f = normFrame(lv.imgFrame);
    const activeKws = Array.isArray(lv.keywords) ? lv.keywords : [];
    const activeIds = new Set(activeKws.map(k => k.id));
    const availKws = S.KEYWORDS
      .filter(k => !activeIds.has(k.id))
      .slice()
      .sort((a, b) => String(a.label).localeCompare(String(b.label)));

    return `
      <div class="p-3 rounded-2xl bg-[#111824] border border-white/10 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-xs font-black text-white">Configuración de Nivel ${lvIdx + 1}</span>
          ${d.levels.length > 1 ? `
            <button type="button" onclick="TCGForge.removeLevel(${lvIdx})"
                    class="h-7 px-2.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 text-[10.5px] font-black">
              🗑 Quitar Nv.${lvIdx + 1}
            </button>` : `<span class="text-[10px] text-slate-400">Carta de 1 nivel (sin evolución obligatoria)</span>`}
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label class="text-[10px] font-bold text-slate-400">Nombre en Nivel ${lvIdx + 1}</label>
            <input type="text" value="${esc(lv.name)}" placeholder="Nombre de la carta o forma..."
                   oninput="TCGForge.setLevelProp('name', this.value, false)"
                   class="w-full h-8 px-2.5 rounded-xl bg-[#090d14] border border-white/15 text-xs font-black text-white" />
          </div>

          <div>
            <label class="text-[10px] font-bold text-slate-400">Imagen (URL o Archivo Local)</label>
            <div class="flex gap-1.5">
              <input type="text" value="${esc(lv.image?.startsWith('data:') ? '' : lv.image)}"
                     placeholder="${lv.image?.startsWith('data:') ? 'Imagen local cargada ✓' : 'Pegar URL https://...'}"
                     oninput="TCGForge.setLevelProp('image', this.value, false)"
                     class="flex-1 h-8 px-2.5 rounded-xl bg-[#090d14] border border-white/15 text-xs text-white min-w-0" />
              <label class="h-8 px-2.5 rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-200 text-[11px] font-black flex items-center cursor-pointer flex-shrink-0">
                📁 Subir
                <input type="file" accept="image/*" onchange="TCGForge.uploadImage(this)" class="hidden" />
              </label>
            </div>
          </div>
        </div>

        <div class="p-2 rounded-xl bg-[#090d14] border border-white/10 grid grid-cols-3 gap-2 items-center">
          <div>
            <label class="text-[9.5px] font-bold text-slate-400">Encuadre X (${Math.round(f.x)}%)</label>
            <input type="range" min="0" max="100" value="${f.x}"
                   oninput="TCGForge.setFrame('x', Number(this.value))" class="w-full accent-[#facc15]" />
          </div>
          <div>
            <label class="text-[9.5px] font-bold text-slate-400">Encuadre Y (${Math.round(f.y)}%)</label>
            <input type="range" min="0" max="100" value="${f.y}"
                   oninput="TCGForge.setFrame('y', Number(this.value))" class="w-full accent-[#facc15]" />
          </div>
          <div>
            <div class="flex justify-between text-[9.5px] font-bold text-slate-400">
              <span>Zoom (${Number(f.zoom).toFixed(2)}x)</span>
              <button type="button" onclick="TCGForge.resetFrame()" class="text-sky-300 hover:underline">Reset</button>
            </div>
            <input type="range" min="100" max="260" value="${Math.round(f.zoom * 100)}"
                   oninput="TCGForge.setFrame('zoom', Number(this.value) / 100)" class="w-full accent-[#facc15]" />
          </div>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
          ${typ.hasStats ? `
            <div>
              <label class="text-[10px] font-bold text-amber-300">${d.type === 'equipment' ? 'Bono +ATK ⚔' : 'Ataque ⚔'}</label>
              <input type="number" min="0" max="99" value="${lv.atk}"
                     oninput="TCGForge.setLevelProp('atk', Number(this.value)||0, false)"
                     class="w-full h-8 px-2.5 rounded-xl bg-[#090d14] border border-white/15 text-xs font-black text-amber-300" />
            </div>
            <div>
              <label class="text-[10px] font-bold text-rose-300">${d.type === 'equipment' ? 'Bono +HP ♥' : 'Vida ♥'}</label>
              <input type="number" min="${d.type === 'equipment' ? 0 : 1}" max="99" value="${lv.hp}"
                     oninput="TCGForge.setLevelProp('hp', Number(this.value)||0, false)"
                     class="w-full h-8 px-2.5 rounded-xl bg-[#090d14] border border-white/15 text-xs font-black text-rose-300" />
            </div>` : ''}

          ${d.type === 'mecha' ? `
            <div>
              <label class="text-[10px] font-bold text-cyan-300">Cabina +ATK 🤖</label>
              <input type="number" min="0" max="20" value="${lv.pilotBonusAtk ?? 2}"
                     oninput="TCGForge.setLevelProp('pilotBonusAtk', Number(this.value)||0, false)"
                     class="w-full h-8 px-2.5 rounded-xl bg-[#090d14] border border-cyan-400/35 text-xs font-black text-cyan-200" />
            </div>
            <div>
              <label class="text-[10px] font-bold text-cyan-300">Cabina +HP 🤖</label>
              <input type="number" min="0" max="20" value="${lv.pilotBonusHp ?? 2}"
                     oninput="TCGForge.setLevelProp('pilotBonusHp', Number(this.value)||0, false)"
                     class="w-full h-8 px-2.5 rounded-xl bg-[#090d14] border border-cyan-400/35 text-xs font-black text-cyan-200" />
            </div>` : ''}

          ${d.type === 'spell' ? `
            <div class="col-span-2">
              <label class="text-[10px] font-bold text-purple-300">Velocidad del Hechizo</label>
              <select onchange="TCGForge.setLevelProp('spellSpeed', this.value, true)"
                      class="w-full h-8 px-2.5 rounded-xl bg-[#090d14] border border-purple-400/35 text-xs font-bold text-white">
                ${S.SPELL_SPEEDS.map(sp => `<option value="${sp.id}" ${lv.spellSpeed === sp.id ? 'selected' : ''}>${esc(sp.label)}</option>`).join('')}
              </select>
            </div>` : ''}
        </div>

        ${typ.hasStats ? `
          <div class="p-2.5 rounded-xl bg-[#090d14] border border-white/10 space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <label class="text-[10px] font-black text-slate-300 uppercase">
                Palabras Clave en Nivel ${lvIdx + 1} (${activeKws.length})
              </label>
              <div class="flex items-center gap-1.5 flex-1 sm:flex-initial min-w-[220px]">
                <select id="tcg-kw-picker"
                        class="flex-1 h-8 px-2.5 rounded-xl bg-[#111824] border border-white/15 text-xs font-bold text-white min-w-0">
                  ${availKws.length === 0
                    ? `<option value="">Todas añadidas</option>`
                    : availKws.map(kw => `<option value="${kw.id}">${esc(kw.label)}${kw.hasValue ? ' (Valor X)' : ''}</option>`).join('')}
                </select>
                <button type="button" onclick="TCGForge.addSelectedKeyword()"
                        ${availKws.length === 0 ? 'disabled' : ''}
                        class="h-8 px-3 rounded-xl bg-[#facc15] disabled:opacity-40 text-black text-xs font-black flex-shrink-0">
                  + Añadir
                </button>
              </div>
            </div>

            ${activeKws.length === 0 ? `
              <div class="text-[10.5px] text-slate-500 italic py-1">Sin palabras clave activas en este nivel.</div>
            ` : `
              <div class="flex flex-wrap gap-1.5 pt-0.5">
                ${activeKws.map(item => {
                  const meta = S.byId(S.KEYWORDS, item.id);
                  if (!meta) return '';
                  return `
                    <div class="inline-flex items-center gap-1.5 rounded-xl bg-[#141d2e] border border-white/20 px-2.5 py-1 text-[11px] font-black text-white">
                      <i class="fa-solid ${meta.icon}" style="color:${meta.color}"></i>
                      <span>${esc(meta.label)}</span>
                      ${meta.hasValue ? `
                        <input type="number" min="1" max="20" value="${item.value || 1}"
                               oninput="TCGForge.setKeywordVal('${meta.id}', Number(this.value)||1)"
                               class="w-11 h-5 px-1 rounded bg-black text-center text-[10.5px] text-amber-300 border border-white/25" />
                      ` : ''}
                      <button type="button" onclick="TCGForge.removeKeyword('${meta.id}')"
                              class="ml-0.5 w-4 h-4 rounded-full bg-rose-500/25 hover:bg-rose-500/45 text-rose-200 text-[9.5px] flex items-center justify-center">✕</button>
                    </div>
                  `;
                }).join('')}
              </div>
            `}
          </div>` : ''}
      </div>

      <div class="p-3 rounded-2xl bg-[#111824] border border-white/10 space-y-2.5">
        <div class="flex items-center justify-between">
          <span class="text-xs font-black text-[#facc15]">🧩 Bloques LEGO (Nivel ${lvIdx + 1})</span>
          <button type="button" onclick="TCGForge.addBlock(false)"
                  class="h-7 px-3 rounded-xl bg-[#facc15] text-black text-[11px] font-black">
            + Añadir Bloque LEGO
          </button>
        </div>
        ${renderBlocksListHTML(lv.blocks, false, tokenPool)}
      </div>

      ${hasNextLv ? renderLevelUpRuleBox(lv.levelUpRule, lvIdx + 2) : ''}
    `;
  }

  function renderBlocksListHTML(blocks, isCmd, tokenPool) {
    const S = window.TCGSchema;
    const trigList = isCmd ? (S.CMD_TRIGGERS || S.COMMANDER_TRIGGERS) : (S.LEGO_TRIGGERS || S.TRIGGERS);
    const condList = S.LEGO_CONDITIONS || S.CONDITIONS || [];
    const actList  = S.LEGO_ACTIONS || S.ACTIONS || [];
    const tgtList  = S.LEGO_TARGETS || S.TARGETS || [];
    const sortedKws = S.KEYWORDS.slice().sort((a, b) => String(a.label).localeCompare(String(b.label)));

    if (!blocks || blocks.length === 0) {
      return `<div class="text-[11px] text-slate-500 py-3 text-center bg-[#090d14] rounded-xl border border-dashed border-white/10">Sin bloques LEGO en esta pestaña.</div>`;
    }

    return `
      <div class="space-y-2">
        ${blocks.map((b, idx) => {
          const actMeta = S.byId(actList, b.action) || actList[0] || {};
          const kwTargetMeta = actMeta.needsKeyword ? S.byId(S.KEYWORDS, b.keywordId) : null;
          const showAmount = actMeta.needsAmount || Boolean(kwTargetMeta?.hasValue);

          return `
            <div class="p-2.5 rounded-xl bg-[#090d14] border border-white/15 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[10.5px] font-black text-sky-300 truncate">${idx + 1}. ${esc(S.formatLegoBlockText(b))}</span>
                <button type="button" onclick="TCGForge.removeBlock(${idx}, ${isCmd})"
                        class="w-6 h-6 rounded-lg bg-rose-500/20 text-rose-300 text-xs flex-shrink-0">✕</button>
              </div>

              <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                <div>
                  <label class="text-[9px] text-slate-400">1. Disparador</label>
                  <select onchange="TCGForge.setBlockProp(${idx}, 'trigger', this.value, ${isCmd})"
                          class="w-full h-7 px-1.5 rounded-lg bg-[#111824] border border-white/10 text-[10.5px] font-bold text-white">
                    ${trigList.map(t => `<option value="${t.id}" ${b.trigger === t.id ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}
                  </select>
                </div>

                <div>
                  <label class="text-[9px] text-slate-400">2. Condición</label>
                  <select onchange="TCGForge.setBlockProp(${idx}, 'condition', this.value, ${isCmd})"
                          class="w-full h-7 px-1.5 rounded-lg bg-[#111824] border border-white/10 text-[10.5px] font-bold text-white">
                    ${condList.map(c => `<option value="${c.id}" ${b.condition === c.id ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}
                  </select>
                </div>

                <div>
                  <label class="text-[9px] text-slate-400">3. Acción</label>
                  <select onchange="TCGForge.setBlockProp(${idx}, 'action', this.value, ${isCmd})"
                          class="w-full h-7 px-1.5 rounded-lg bg-[#111824] border border-white/10 text-[10.5px] font-bold text-amber-200">
                    ${actList.map(a => `<option value="${a.id}" ${b.action === a.id ? 'selected' : ''}>${esc(a.label)}</option>`).join('')}
                  </select>
                </div>

                <div>
                  <label class="text-[9px] text-slate-400">4. Objetivo</label>
                  <select onchange="TCGForge.setBlockProp(${idx}, 'target', this.value, ${isCmd})"
                          class="w-full h-7 px-1.5 rounded-lg bg-[#111824] border border-white/10 text-[10.5px] font-bold text-white">
                    ${tgtList.map(t => `<option value="${t.id}" ${b.target === t.id ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}
                  </select>
                </div>
              </div>

              <div class="flex flex-wrap items-end gap-2 pt-0.5">
                ${actMeta.needsKeyword ? `
                  <div>
                    <label class="text-[9px] text-slate-400">Palabra Clave</label>
                    <select onchange="TCGForge.setBlockProp(${idx}, 'keywordId', this.value, ${isCmd})"
                            class="h-7 px-2 rounded-lg bg-[#111824] border border-white/15 text-[10.5px] font-bold text-white">
                      ${sortedKws.map(k => `<option value="${k.id}" ${b.keywordId === k.id ? 'selected' : ''}>${esc(k.label)}</option>`).join('')}
                    </select>
                  </div>` : ''}

                ${showAmount ? `
                  <div>
                    <label class="text-[9px] text-slate-400">${kwTargetMeta?.hasValue ? 'Valor (X)' : 'Cantidad'}</label>
                    <input type="number" min="1" max="30" value="${b.amount ?? 1}"
                           oninput="TCGForge.setBlockProp(${idx}, 'amount', Number(this.value)||1, ${isCmd}, false)"
                           class="w-16 h-7 px-2 rounded-lg bg-[#111824] border border-white/15 text-xs font-black text-white" />
                  </div>` : ''}

                ${actMeta.needsStats ? `
                  <div>
                    <label class="text-[9px] text-amber-300">ATK (X)</label>
                    <input type="number" min="-20" max="30" value="${b.atkMod ?? 1}"
                           oninput="TCGForge.setBlockProp(${idx}, 'atkMod', Number(this.value)||0, ${isCmd}, false)"
                           class="w-16 h-7 px-2 rounded-lg bg-[#111824] border border-white/15 text-xs font-black text-amber-300" />
                  </div>
                  <div>
                    <label class="text-[9px] text-rose-300">HP (Y)</label>
                    <input type="number" min="-20" max="30" value="${b.hpMod ?? 1}"
                           oninput="TCGForge.setBlockProp(${idx}, 'hpMod', Number(this.value)||0, ${isCmd}, false)"
                           class="w-16 h-7 px-2 rounded-lg bg-[#111824] border border-white/15 text-xs font-black text-rose-300" />
                  </div>` : ''}

                ${actMeta.needsDuration ? `
                  <div>
                    <label class="text-[9px] text-slate-400">Duración</label>
                    <select onchange="TCGForge.setBlockProp(${idx}, 'duration', this.value, ${isCmd})"
                            class="h-7 px-2 rounded-lg bg-[#111824] border border-white/15 text-[10.5px] font-bold text-white">
                      <option value="permanent" ${b.duration === 'permanent' ? 'selected' : ''}>Permanente</option>
                      <option value="round" ${b.duration === 'round' ? 'selected' : ''}>Esta ronda</option>
                    </select>
                  </div>` : ''}

                ${actMeta.needsLaneDest ? `
                  <div>
                    <label class="text-[9px] text-slate-400">Destino Empuje</label>
                    <select onchange="TCGForge.setBlockProp(${idx}, 'laneDest', this.value, ${isCmd})"
                            class="h-7 px-2 rounded-lg bg-[#111824] border border-white/15 text-[10.5px] font-bold text-white">
                      <option value="adjacent" ${b.laneDest === 'adjacent' ? 'selected' : ''}>Carril libre cercano</option>
                      <option value="water" ${b.laneDest === 'water' ? 'selected' : ''}>Carril Acuático</option>
                      <option value="air" ${b.laneDest === 'air' ? 'selected' : ''}>Carril Aéreo</option>
                    </select>
                  </div>` : ''}

                ${actMeta.needsPoolFilter ? `
                  <div>
                    <label class="text-[9px] text-slate-400">Filtro Etiqueta/Clase</label>
                    <input type="text" value="${esc(b.poolFilter === 'any' ? '' : b.poolFilter)}" placeholder="Vacío = Cualquiera / Ej: Stand"
                           oninput="TCGForge.setBlockProp(${idx}, 'poolFilter', this.value.trim() || 'any', ${isCmd}, false)"
                           class="w-40 h-7 px-2 rounded-lg bg-[#111824] border border-white/15 text-[10.5px] text-white" />
                  </div>` : ''}

                ${actMeta.needsTokenRef ? `
                  <div>
                    <label class="text-[9px] text-slate-400">Ficha / Transformación</label>
                    <select onchange="TCGForge.setBlockProp(${idx}, 'tokenRef', this.value, ${isCmd})"
                            class="h-7 px-2 rounded-lg bg-[#111824] border border-white/15 text-[10.5px] font-bold text-white">
                      <option value="self_copy" ${b.tokenRef === 'self_copy' ? 'selected' : ''}>Clon de sí mismo</option>
                      ${tokenPool.map(tk => `<option value="${tk.id}" ${String(b.tokenRef) === String(tk.id) ? 'selected' : ''}>Token: ${esc(tk.name)}</option>`).join('')}
                    </select>
                  </div>` : ''}

                ${b.trigger === 'activate_tap' || b.trigger === 'cmd_order' ? `
                  <div>
                    <label class="text-[9px] text-sky-300">Coste [⚡] 💎</label>
                    <input type="number" min="0" max="10" value="${b.manaCost ?? 1}"
                           oninput="TCGForge.setBlockProp(${idx}, 'manaCost', Number(this.value)||0, ${isCmd}, false)"
                           class="w-16 h-7 px-2 rounded-lg bg-[#111824] border border-sky-400/35 text-xs font-black text-sky-300" />
                  </div>` : ''}

                ${b.trigger === 'cmd_order' ? `
                  <div>
                    <label class="text-[9px] text-amber-300">Enfriamiento (Rondas)</label>
                    <input type="number" min="1" max="6" value="${b.cooldown ?? 2}"
                           oninput="TCGForge.setBlockProp(${idx}, 'cooldown', Number(this.value)||1, ${isCmd}, false)"
                           class="w-16 h-7 px-2 rounded-lg bg-[#111824] border border-amber-400/35 text-xs font-black text-amber-300" />
                  </div>` : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderLevelUpRuleBox(rule, nextLvNum) {
    const S = window.TCGSchema;
    const tplList = S.LEVELUP_TEMPLATES || S.LEVEL_UP_TEMPLATES || [];
    const r = rule || { templateId: 'strikes_dealt', goal: 2, filterTag: '', resetOnDeath: false };
    const tpl = S.byId(tplList, r.templateId) || tplList[0] || {};

    return `
      <div class="p-3 rounded-2xl bg-amber-500/10 border border-amber-400/40 space-y-2">
        <div class="text-xs font-black text-amber-300">▲ Condición para Subir a Nivel ${nextLvNum}</div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
          <div class="sm:col-span-2">
            <label class="text-[10px] font-bold text-slate-300">Requisito</label>
            <select onchange="TCGForge.setRuleProp('templateId', this.value, true)"
                    class="w-full h-8 px-2 rounded-xl bg-[#090d14] border border-amber-400/35 text-xs font-bold text-white">
              ${tplList.map(t => `<option value="${t.id}" ${r.templateId === t.id ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}
            </select>
          </div>

          ${tpl.needsGoal ? `
            <div>
              <label class="text-[10px] font-bold text-amber-200">Cantidad / Meta (X)</label>
              <input type="number" min="1" max="50" value="${r.goal ?? 2}"
                     oninput="TCGForge.setRuleProp('goal', Number(this.value)||1, false)"
                     class="w-full h-8 px-2.5 rounded-xl bg-[#090d14] border border-amber-400/35 text-xs font-black text-amber-300" />
            </div>` : ''}

          ${tpl.needsTag ? `
            <div class="sm:col-span-2">
              <label class="text-[10px] font-bold text-slate-300">Filtro de Etiqueta / Nombre (Opcional)</label>
              <input type="text" value="${esc(r.filterTag || '')}" placeholder="Ej: Hamon, Stand o nombre de aliado..."
                     oninput="TCGForge.setRuleProp('filterTag', this.value, false)"
                     class="w-full h-8 px-2.5 rounded-xl bg-[#090d14] border border-white/15 text-xs text-white" />
            </div>` : ''}

          ${tpl.supportsReset ? `
            <label class="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-100 cursor-pointer pb-1">
              <input type="checkbox" ${r.resetOnDeath ? 'checked' : ''}
                     onchange="TCGForge.setRuleProp('resetOnDeath', this.checked, false)"
                     class="rounded accent-amber-400" />
              <span>Debe presenciarlo en mesa</span>
            </label>` : ''}
        </div>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
   * 2. API PÚBLICA PROTEGIDA CON TRY/CATCH E ÍNDICE DIRECTO
   * ------------------------------------------------------------------------ */
  window.TCGForge = {
    render: renderForge,

    setGalleryQuery(val) {
      st.q = val || '';
      const filtered = filterIndexedCards(getIndexedCards());
      const grid = document.getElementById('tcg-forge-grid');
      if (grid) grid.innerHTML = renderGalleryGridHTML(filtered);
    },

    setGalleryFilter(k, val) { st[k] = val; renderForge(); },

    newCard(type = 'unit') {
      try {
        st.editingRawIdx = -1;
        st.draft = localCreateBlankCard(type);
        st.scope = 'lv';
        st.activeLv = 0;
        st.subView = 'editor';
        renderForge();
      } catch (err) {
        alert('Error al crear carta: ' + err.message);
      }
    },

    editAt(rawIdx) {
      try {
        const list = (window.TCGBridge.getState() || {}).cards || [];
        const raw = list[rawIdx];
        if (!raw) return;
        st.editingRawIdx = rawIdx;
        st.draft = localNormalizeCard(raw);
        st.scope = 'lv';
        st.activeLv = 0;
        st.subView = 'editor';
        renderForge();
      } catch (err) {
        alert('Error al abrir carta: ' + err.message);
      }
    },

    editCard(cardId) {
      const list = (window.TCGBridge.getState() || {}).cards || [];
      const idx = list.findIndex(c => String(c?.id) === String(cardId));
      if (idx > -1) this.editAt(idx);
    },

    backToGallery() { st.subView = 'gallery'; renderForge(); },

    setRootProp(key, val, fullRender = false) {
      if (!st.draft) return;
      st.draft[key] = val;
      if (key === 'type' && val === 'emergency') {
        st.draft.cost = 0;
        st.draft.levels.forEach(lv => { lv.spellSpeed = 'burst'; });
      }
      if (fullRender) renderForge();
      else refreshPreviewOnly();
    },

    setTags(rawStr) {
      if (!st.draft) return;
      st.draft.codexTags = String(rawStr || '').split(',').map(s => s.trim()).filter(Boolean);
      refreshPreviewOnly();
    },

    selectLevel(idx) { st.scope = 'lv'; st.activeLv = idx; renderForge(); },
    selectCmdScope() { st.scope = 'cmd'; renderForge(); },

    addLevel() {
      if (!st.draft) return;
      const prev = st.draft.levels[st.draft.levels.length - 1];
      const nextNum = st.draft.levels.length + 1;
      const baseTitle = (st.draft.levels[0]?.name || st.draft.name || 'Carta').replace(/\s*\(Nv\.\d+\)\s*$/i, '');
      const copy = JSON.parse(JSON.stringify(prev));
      copy.id = localUid('lv');
      copy.name = `${baseTitle} (Nv.${nextNum})`;
      if (window.TCGSchema.byId(window.TCGSchema.CARD_TYPES, st.draft.type)?.hasStats) {
        copy.atk = Number(prev.atk ?? 0) + 1;
        copy.hp  = Number(prev.hp ?? 1) + 1;
      }
      copy.levelUpRule = { templateId: 'strikes_dealt', goal: 2, filterTag: '', resetOnDeath: false };
      st.draft.levels.push(copy);
      st.scope = 'lv';
      st.activeLv = st.draft.levels.length - 1;
      renderForge();
    },

    removeLevel(idx) {
      if (!st.draft || st.draft.levels.length <= 1) return;
      st.draft.levels.splice(idx, 1);
      localSyncRoot(st.draft);
      st.activeLv = Math.max(0, Math.min(st.draft.levels.length - 1, idx - 1));
      renderForge();
    },

    setLevelProp(key, val, fullRender = false) {
      const lv = st.draft?.levels?.[st.activeLv];
      if (!lv) return;
      lv[key] = val;
      if (st.activeLv === 0 && key === 'name') st.draft.name = val;
      if (fullRender) renderForge();
      else refreshPreviewOnly();
    },

    setFrame(axis, val) {
      const lv = st.draft?.levels?.[st.activeLv];
      if (!lv) return;
      lv.imgFrame = Object.assign(normFrame(lv.imgFrame), { [axis]: val });
      refreshPreviewOnly();
    },

    resetFrame() {
      const lv = st.draft?.levels?.[st.activeLv];
      if (!lv) return;
      lv.imgFrame = { x: 50, y: 25, zoom: 1 };
      renderForge();
    },

    uploadImage(inputEl) {
      const file = inputEl?.files?.[0];
      const lv = st.draft?.levels?.[st.activeLv];
      if (!file || !lv) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 540;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          lv.image = canvas.toDataURL('image/webp', 0.84);
          renderForge();
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    },

    addSelectedKeyword() {
      const picker = document.getElementById('tcg-kw-picker');
      if (picker && picker.value) this.addKeyword(picker.value);
    },

    addKeyword(kwId) {
      const lv = st.draft?.levels?.[st.activeLv];
      if (!lv || !kwId) return;
      if (!Array.isArray(lv.keywords)) lv.keywords = [];
      if (!lv.keywords.some(k => k.id === kwId)) {
        lv.keywords.push({ id: kwId, value: 1 });
        renderForge();
      }
    },

    removeKeyword(kwId) {
      const lv = st.draft?.levels?.[st.activeLv];
      if (!lv || !Array.isArray(lv.keywords)) return;
      const idx = lv.keywords.findIndex(k => k.id === kwId);
      if (idx > -1) {
        lv.keywords.splice(idx, 1);
        renderForge();
      }
    },

    setKeywordVal(kwId, val) {
      const lv = st.draft?.levels?.[st.activeLv];
      const kw = lv?.keywords?.find(k => k.id === kwId);
      if (!kw) return;
      kw.value = Math.max(1, val);
      refreshPreviewOnly();
    },

    addBlock(isCmd) {
      if (!st.draft) return;
      if (isCmd) {
        st.draft.commanderBlocks.push(localCreateBlock('cmd_passive'));
      } else {
        const defTrig = (st.draft.type === 'spell' || st.draft.type === 'emergency') ? 'spell_resolve'
          : st.draft.type === 'terrain' ? 'aura_lane' : 'on_play';
        st.draft.levels[st.activeLv].blocks.push(localCreateBlock(defTrig));
      }
      renderForge();
    },

    removeBlock(idx, isCmd) {
      if (!st.draft) return;
      const arr = isCmd ? st.draft.commanderBlocks : st.draft.levels[st.activeLv].blocks;
      arr.splice(idx, 1);
      renderForge();
    },

    setBlockProp(idx, key, val, isCmd, fullRender = true) {
      if (!st.draft) return;
      const arr = isCmd ? st.draft.commanderBlocks : st.draft.levels[st.activeLv].blocks;
      if (!arr[idx]) return;
      arr[idx][key] = val;
      if (fullRender) renderForge();
      else refreshPreviewOnly();
    },

    setRuleProp(key, val, fullRender = false) {
      const lv = st.draft?.levels?.[st.activeLv];
      if (!lv) return;
      lv.levelUpRule = Object.assign({ templateId: 'strikes_dealt', goal: 2, filterTag: '', resetOnDeath: false }, lv.levelUpRule || {}, { [key]: val });
      if (fullRender) renderForge();
      else refreshPreviewOnly();
    },

    async saveDraft() {
      try {
        if (!st.draft) return;
        localSyncRoot(st.draft);
        if (!String(st.draft.name || '').trim()) {
          alert('Escribe el nombre en el Nivel 1 antes de guardar la carta.');
          return;
        }
        st.draft.updatedAt = Date.now();
        const clean = localNormalizeCard(st.draft);
        delete clean._rawIdx;
        const cards = ((window.TCGBridge.getState() || {}).cards || []).slice();

        if (st.editingRawIdx >= 0 && st.editingRawIdx < cards.length) {
          cards[st.editingRawIdx] = clean;
        } else {
          const byIdIdx = cards.findIndex(c => String(c?.id) === String(clean.id));
          if (byIdIdx > -1) cards[byIdIdx] = clean;
          else cards.unshift(clean);
        }
        await persistCards(cards);
        st.editingRawIdx = -1;
        st.subView = 'gallery';
        renderForge();
      } catch (err) {
        alert('Error al guardar carta: ' + err.message);
      }
    },

    async duplicateAt(rawIdx) {
      const list = (window.TCGBridge.getState() || {}).cards || [];
      if (!list[rawIdx]) return;
      const copy = localNormalizeCard(list[rawIdx]);
      copy.id = localUid('crd');
      copy.levels[0].name = `${copy.levels[0].name} (Copia)`;
      localSyncRoot(copy);
      copy.updatedAt = Date.now();
      await persistCards([copy, ...list]);
      renderForge();
    },

    async deleteAt(rawIdx) {
      if (!confirm('¿Eliminar esta carta de tu Forja?')) return;
      const list = ((window.TCGBridge.getState() || {}).cards || []).slice();
      if (rawIdx >= 0 && rawIdx < list.length) {
        list.splice(rawIdx, 1);
        await persistCards(list);
        renderForge();
      }
    },

    async loadSamplePack() {
      const cur = ((window.TCGBridge.getState() || {}).cards || []).slice();
      const make = (id, type, color, cost, name, atk, hp, kws = []) => {
        const c = localCreateBlankCard(type);
        c.id = id; c.color = color; c.cost = cost; c.franchiseName = 'Base';
        c.levels[0].name = name; c.levels[0].atk = atk; c.levels[0].hp = hp;
        c.levels[0].keywords = kws.map(k => ({ id: k, value: 1 }));
        return localNormalizeCard(c);
      };
      const samples = [
        make('smp_champ', 'champion', 'yellow', 3, 'Capitán Solar', 3, 4, ['quick_attack']),
        make('smp_air',   'unit',     'blue',   2, 'Halcón Vigía',  2, 2, ['flying']),
        make('smp_water', 'unit',     'green',  3, 'Guardián Abisal', 3, 4, ['amphibious', 'regen']),
        make('smp_equip', 'equipment','neutral',2, 'Hoja Reliquia', 2, 1, ['piercing']),
        make('smp_emerg', 'emergency','red',    0, 'Escudo Reflejo',0, 0, [])
      ];
      let added = 0;
      samples.forEach(sp => {
        if (!cur.some(x => String(x?.id) === String(sp.id))) { cur.push(sp); added++; }
      });
      await persistCards(cur);
      renderForge();
      alert(added ? `Se añadieron ${added} cartas base de prueba.` : 'El Pack Prueba ya estaba en tu colección.');
    }
  };

  function bindForgeToApp() {
    if (window.TCGApp && !window.TCGApp._forgeHooked) {
      window.TCGApp._forgeHooked = true;
      const orig = window.TCGApp.switchView.bind(window.TCGApp);
      window.TCGApp.switchView = function (viewId) {
        orig(viewId);
        if (viewId === 'forge') renderForge();
      };
    }
    const host = document.getElementById('view-forge');
    if (host && !host.classList.contains('hidden')) {
      renderForge();
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindForgeToApp();
    setTimeout(bindForgeToApp, 180);
  });
})();
