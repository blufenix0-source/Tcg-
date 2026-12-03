/* ==========================================================================
 * MÓDULO 3 — CONSTRUCTOR DE MAZOS MULTI-FORMATO (CLÁSICO & COMMANDER)
 * Archivo: tcg/js/deckbuilder.js
 * ========================================================================== */
(function () {
  'use strict';

  const st = {
    subView: 'list', // 'list' | 'editor'
    draft: null,
    q: '',
    filterType: 'all',
    filterColor: 'all',
    onlyCompatible: false,
    inspectCardId: '',
    inspectScope: 'lv0' // 'lv0' | 'lv1' | 'lv2' | 'cmd'
  };

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function uid(p) {
    return `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function createBlankDeck(mode = 'classic') {
    return {
      id: uid('dck'),
      name: mode === 'commander' ? 'Nuevo Escuadrón Commander' : 'Nuevo Mazo Clásico',
      mode,                    // 'classic' | 'commander'
      restriction: 'sandbox',  // 'sandbox' | 'color' | 'franchise'
      commanderId: '',
      emergencyTechIds: ['', '', ''],
      cards: [],               // [{ cardId, qty }]
      updatedAt: Date.now()
    };
  }

  function normalizeDeck(raw) {
    const d = Object.assign(createBlankDeck(raw?.mode || 'classic'), JSON.parse(JSON.stringify(raw || {})));
    if (!Array.isArray(d.cards)) d.cards = [];
    d.cards = d.cards.filter(e => e && e.cardId && Number(e.qty) > 0).map(e => ({
      cardId: e.cardId,
      qty: Math.min(3, Math.max(1, Number(e.qty) || 1))
    }));
    const em = Array.isArray(d.emergencyTechIds) ? d.emergencyTechIds.slice(0, 3) : [];
    while (em.length < 3) em.push('');
    d.emergencyTechIds = em;
    return d;
  }

  async function persistDecks(decksArr) {
    const state = window.TCGBridge.getState();
    state.decks = decksArr;
    await window.TCGBridge.saveState();
  }

  function getDeckCoverCard(deck, cardMap) {
    if (deck.mode === 'commander' && deck.commanderId && cardMap.has(deck.commanderId)) {
      return cardMap.get(deck.commanderId);
    }
    for (const e of (deck.cards || [])) {
      const c = cardMap.get(e.cardId);
      if (c && c.type === 'champion') return c;
    }
    const first = deck.cards?.[0] ? cardMap.get(deck.cards[0].cardId) : null;
    return first || null;
  }

  function getQtyInDraft(d, cardId) {
    const found = (d.cards || []).find(x => x.cardId === cardId);
    return found ? found.qty : 0;
  }

  function isCardCompatibleWithDraft(card, d, valInfo) {
    const S = window.TCGSchema;
    if (!st.onlyCompatible) return true;
    if (card.type === 'emergency') return true;
    if (d.mode === 'commander' && d.commanderId === card.id) return false;

    if (d.restriction === 'color' && card.color && card.color !== 'neutral') {
      if (valInfo.usedColors.length >= 2 && !valInfo.usedColors.includes(card.color)) return false;
    }
    if (d.restriction === 'franchise' && card.franchiseName) {
      const k = S.normKey(card.franchiseName);
      const usedKeys = valInfo.usedFranchises.map(f => S.normKey(f));
      if (usedKeys.length >= 2 && !usedKeys.includes(k)) return false;
    }
    return true;
  }

  /* ------------------------------------------------------------------------
   * 1. RENDER PRINCIPAL DE #view-decks
   * ------------------------------------------------------------------------ */
  function renderDecks() {
    const host = document.getElementById('view-decks');
    if (!host) return;
    const state = window.TCGBridge.getState();
    const allCards = state.cards || [];
    const decks = state.decks || [];

    host.innerHTML = `
      <div class="max-w-6xl mx-auto space-y-3 pb-6">
        ${st.subView === 'editor' ? renderEditorView(allCards) : renderDeckListView(decks, allCards)}
      </div>
      ${st.inspectCardId ? renderInspectModal(allCards) : ''}
    `;
  }

  /* --- SUBVISTA A: GALERÍA DE MAZOS GUARDADOS --- */
  function renderDeckListView(decks, allCards) {
    const S = window.TCGSchema;
    const cardMap = new Map(allCards.map(c => [c.id, c]));
    const playableCount = allCards.filter(c => S.byId(S.CARD_TYPES, c.type)?.inMainDeck).length;

    const restLabel = {
      sandbox:   'Libre Sandbox',
      color:     'Modo Color (Máx. 2)',
      franchise: 'Modo Franquicia (Máx. 2)'
    };

    return `
      <div class="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/10">
        <div>
          <h1 class="text-base font-black text-white flex items-center gap-2">
            <i class="fa-solid fa-layer-group text-[#facc15]"></i>
            <span>Constructor de Mazos (${decks.length})</span>
          </h1>
          <p class="text-[11px] text-slate-400">Cartas jugables en Forja: <strong class="text-white">${playableCount}</strong> (máx. ${playableCount * 3} copias para mazo principal)</p>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <button type="button" onclick="TCGDecks.newDeck('classic')"
                  class="h-8 px-3 rounded-xl bg-[#facc15] text-black text-[11px] font-black whitespace-nowrap">
            + Mazo Clásico (40c)
          </button>
          <button type="button" onclick="TCGDecks.newDeck('commander')"
                  class="h-8 px-3 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[11px] font-black whitespace-nowrap">
            👑 + Mazo Commander (50-60c)
          </button>
        </div>
      </div>

      ${decks.length === 0 ? `
        <div class="py-14 px-4 text-center rounded-2xl bg-[#111824] border border-dashed border-white/15 space-y-2.5">
          <div class="text-sm font-black text-white">Aún no has armado ningún mazo</div>
          <p class="text-xs text-slate-400 max-w-md mx-auto">
            Elige <strong>+ Mazo Clásico (40c · 25 HP)</strong> para partidas estilo Runeterra o <strong>+ Mazo Commander (1 Líder en Trono + 50-60c · 40 HP)</strong>.
          </p>
        </div>
      ` : `
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          ${decks.map(rawDeck => {
            const d = normalizeDeck(rawDeck);
            const v = S.validateDeck(d, allCards);
            const cover = getDeckCoverCard(d, cardMap);
            const targetSize = d.mode === 'commander' ? '50-60' : '40';

            return `
              <div class="rounded-2xl bg-[#111824] border border-white/10 overflow-hidden flex flex-col justify-between shadow-lg">
                <div>
                  <!-- Cabecera con Arte Encuadrado -->
                  <div class="h-24 bg-[#090d14] relative overflow-hidden flex items-center justify-center border-b border-white/10">
                    ${cover?.image ? `<img src="${cover.image}" class="w-full h-full opacity-75" style="${S.imgFrameStyle(cover.imgFrame)}" />`
                                   : `<i class="fa-solid fa-layer-group text-3xl text-slate-700"></i>`}
                    <div class="absolute inset-0 bg-gradient-to-t from-[#111824] via-[#111824]/40 to-transparent"></div>

                    <div class="absolute top-2 left-2 flex flex-wrap gap-1">
                      <span class="px-2 py-0.5 rounded-lg text-[9.5px] font-black ${d.mode === 'commander' ? 'bg-amber-400 text-black' : 'bg-sky-400 text-black'}">
                        ${d.mode === 'commander' ? '👑 COMMANDER · 40♥' : '⚔ CLÁSICO · 25♥'}
                      </span>
                      <span class="px-2 py-0.5 rounded-lg bg-black/75 border border-white/15 text-[9.5px] font-bold text-slate-200">
                        ${esc(restLabel[d.restriction] || 'Libre')}
                      </span>
                    </div>

                    <div class="absolute bottom-2 left-2.5 right-2.5 flex items-end justify-between gap-2">
                      <div class="min-w-0">
                        <div class="text-sm font-black text-white truncate">${esc(d.name)}</div>
                        ${d.mode === 'commander' && cover ? `<div class="text-[10px] text-amber-300 font-bold truncate">Trono: ${esc(cover.name)}</div>` : ''}
                      </div>
                      <div class="flex items-center gap-1 flex-shrink-0">
                        ${v.usedColors.map(cid => {
                          const cMeta = S.byId(S.COLORS, cid);
                          return cMeta ? `<span class="tcg-mana-pip ${cMeta.pipClass}">${cMeta.code}</span>` : '';
                        }).join('')}
                      </div>
                    </div>
                  </div>

                  <!-- Estado y Contadores -->
                  <div class="p-3 space-y-1.5 text-[11px]">
                    <div class="flex items-center justify-between">
                      <span class="text-slate-400">Cartas: <strong class="text-white">${v.totalCards}/${targetSize}</strong> · Escudos: <strong class="text-white">${d.emergencyTechIds.filter(Boolean).length}/3</strong></span>
                      ${v.valid
                        ? `<span class="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-black">✓ Legal</span>`
                        : `<span class="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[10px] font-black">En armado</span>`}
                    </div>
                    ${v.usedFranchises.length ? `
                      <div class="text-[10px] text-slate-400 truncate">Franquicias: <span class="text-slate-200 font-bold">${esc(v.usedFranchises.join(' · '))}</span></div>
                    ` : ''}
                  </div>
                </div>

                <!-- Acciones -->
                <div class="px-3 py-2 bg-[#0b1018] border-t border-white/10 flex items-center justify-between gap-1.5">
                  <button type="button" onclick="TCGDecks.editDeck('${d.id}')"
                          class="flex-1 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-black">
                    Editar Mazo
                  </button>
                  <button type="button" onclick="TCGDecks.duplicateDeck('${d.id}')" title="Duplicar"
                          class="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/15 text-slate-300 text-xs">
                    <i class="fa-solid fa-copy"></i>
                  </button>
                  <button type="button" onclick="TCGDecks.deleteDeck('${d.id}')" title="Eliminar"
                          class="w-8 h-8 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 text-xs">
                    ✕
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    `;
  }

  /* --- SUBVISTA B: EDITOR DIVIDIDO 16:9 (CATÁLOGO + ESTRUCTURA DEL MAZO) --- */
  function renderEditorView(allCards) {
    const S = window.TCGSchema;
    if (!st.draft) st.draft = createBlankDeck('classic');
    const d = st.draft;
    const v = S.validateDeck(d, allCards);

    return `
      <!-- Barra Superior del Constructor -->
      <div class="p-2.5 rounded-2xl bg-[#111824] border border-white/10 flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <button type="button" onclick="TCGDecks.backToList()"
                  class="h-8 px-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-bold">
            <i class="fa-solid fa-arrow-left mr-1"></i>Mazos
          </button>
          <input type="text" value="${esc(d.name)}" placeholder="Nombre del mazo..."
                 oninput="TCGDecks.setDeckName(this.value)"
                 class="h-8 px-3 rounded-xl bg-[#090d14] border border-white/15 text-xs font-black text-white flex-1 min-w-[150px] focus:outline-none" />
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <select onchange="TCGDecks.setMode(this.value)"
                  class="h-8 px-2.5 rounded-xl bg-[#090d14] border border-amber-400/40 text-[11px] font-black text-amber-300">
            <option value="classic" ${d.mode === 'classic' ? 'selected' : ''}>⚔ Modo Clásico (40c · 25 HP)</option>
            <option value="commander" ${d.mode === 'commander' ? 'selected' : ''}>👑 Modo Commander (1+50-60c · 40 HP)</option>
          </select>

          <select onchange="TCGDecks.setRestriction(this.value)"
                  class="h-8 px-2.5 rounded-xl bg-[#090d14] border border-white/15 text-[11px] font-bold text-white">
            <option value="sandbox" ${d.restriction === 'sandbox' ? 'selected' : ''}>Formato: Libre Sandbox</option>
            <option value="color" ${d.restriction === 'color' ? 'selected' : ''}>Formato: Modo Color (Máx. 2)</option>
            <option value="franchise" ${d.restriction === 'franchise' ? 'selected' : ''}>Formato: Modo Franquicia (Máx. 2)</option>
          </select>

          <button type="button" onclick="TCGDecks.autoFillDraft()" title="Rellena huecos respetando formato y curva"
                  class="h-8 px-2.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 text-[11px] font-black whitespace-nowrap">
            ⚡ Autocompletar
          </button>

          <button type="button" onclick="TCGDecks.saveDraft()"
                  class="h-8 px-3.5 rounded-xl bg-[#facc15] hover:brightness-105 text-black text-xs font-black whitespace-nowrap shadow">
            <i class="fa-solid fa-floppy-disk mr-1"></i>Guardar
          </button>
        </div>
      </div>

      <!-- Lienzo Dividido: Izquierda Catálogo / Derecha Mazo Activo -->
      <div class="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_305px] gap-3 items-start">
        <!-- IZQUIERDA: FILTROS + CATÁLOGO DE LA FORJA -->
        <div class="space-y-2.5">
          <div class="p-2.5 rounded-2xl bg-[#111824] border border-white/10 space-y-2">
            <div class="flex flex-wrap items-center gap-2">
              <input id="tcg-dk-q" type="text" value="${esc(st.q)}" placeholder="Buscar carta, franquicia o códice..."
                     oninput="TCGDecks.setQuery(this.value)"
                     class="h-8 px-3 rounded-xl bg-[#090d14] border border-white/10 text-xs text-white flex-1 min-w-[150px] focus:outline-none" />

              <select onchange="TCGDecks.setFilter('filterType', this.value)"
                      class="h-8 px-2 rounded-xl bg-[#090d14] border border-white/10 text-[11px] font-bold text-white">
                <option value="all" ${st.filterType === 'all' ? 'selected' : ''}>Todas las Clases</option>
                ${S.CARD_TYPES.filter(t => t.id !== 'token').map(t => `<option value="${t.id}" ${st.filterType === t.id ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}
              </select>

              <label class="inline-flex items-center gap-1.5 text-[10.5px] font-bold text-slate-300 cursor-pointer px-1">
                <input type="checkbox" ${st.onlyCompatible ? 'checked' : ''}
                       onchange="TCGDecks.toggleCompatible(this.checked)"
                       class="rounded accent-[#facc15]" />
                <span>Solo compatibles</span>
              </label>
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              <button type="button" onclick="TCGDecks.setFilter('filterColor', 'all')"
                      class="px-2.5 py-0.5 rounded-lg text-[10px] font-black border ${st.filterColor === 'all' ? 'bg-white text-black border-white' : 'bg-[#090d14] text-slate-300 border-white/10'}">
                Todos
              </button>
              ${S.COLORS.map(c => `
                <button type="button" onclick="TCGDecks.setFilter('filterColor', '${c.id}')" title="${esc(c.label)}"
                        class="px-1.5 py-0.5 rounded-lg border flex items-center gap-1 text-[10px] font-bold ${
                          st.filterColor === c.id ? 'bg-white/20 border-white text-white' : 'bg-[#090d14] border-white/10 text-slate-400'
                        }">
                  <span class="tcg-mana-pip ${c.pipClass}">${c.code}</span>
                </button>
              `).join('')}
            </div>
          </div>

          <div id="tcg-dk-pool">
            ${renderCardPoolHTML(allCards, d, v)}
          </div>
        </div>

        <!-- DERECHA: COLUMNA DEL MAZO ACTIVO -->
        <div id="tcg-dk-sidebar">
          ${renderDeckSidebarHTML(allCards, d, v)}
        </div>
      </div>
    `;
  }

  function renderCardPoolHTML(allCards, d, v) {
    const S = window.TCGSchema;
    const q = S.normKey(st.q);

    const pool = allCards.filter(c => {
      if (c.type === 'token') return false;
      if (st.filterType !== 'all' && c.type !== st.filterType) return false;
      if (st.filterColor !== 'all' && c.color !== st.filterColor) return false;
      if (!isCardCompatibleWithDraft(c, d, v)) return false;
      if (q && !S.normKey(`${c.name} ${c.franchiseName || ''} ${(c.codexTags || []).join(' ')}`).includes(q)) return false;
      return true;
    }).sort((a, b) => (a.cost ?? 0) - (b.cost ?? 0) || a.name.localeCompare(b.name));

    if (pool.length === 0) {
      return `
        <div class="py-10 text-center rounded-2xl bg-[#111824] border border-dashed border-white/15 text-xs text-slate-400">
          No hay cartas que coincidan con este filtro.
        </div>`;
    }

    return `
      <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
        ${pool.map(c => {
          const clr = S.byId(S.COLORS, c.color) || S.COLORS[0];
          const typ = S.byId(S.CARD_TYPES, c.type) || S.CARD_TYPES[1];
          const isEmerg = c.type === 'emergency';
          const isCmd = d.mode === 'commander' && d.commanderId === c.id;
          const qty = isEmerg ? d.emergencyTechIds.filter(id => id === c.id).length : getQtyInDraft(d, c.id);
          const hasStats = ['champion', 'unit', 'mecha', 'equipment'].includes(c.type);

          return `
            <div class="rounded-xl bg-[#111824] border-2 overflow-hidden flex flex-col justify-between transition-all ${
              isCmd ? 'border-amber-400' : qty > 0 ? 'border-emerald-400/80' : 'border-white/10'
            }">
              <div>
                <!-- Mini Cabecera -->
                <div class="px-2 py-1 bg-[#0b1018] flex items-center gap-1.5 border-b border-white/10">
                  <span class="w-5 h-5 rounded-full bg-sky-500 text-black font-black text-[10px] flex items-center justify-center flex-shrink-0">
                    ${isEmerg ? 0 : (c.cost ?? 0)}
                  </span>
                  <span class="text-[10.5px] font-black text-white truncate flex-1">${esc(c.name)}</span>
                  <span class="tcg-mana-pip ${clr.pipClass}" style="width:15px;height:15px;font-size:8px;">${clr.code}</span>
                </div>

                <!-- Miniatura con Encuadre Manual + Botón Lupa -->
                <div class="h-20 bg-[#090d14] relative overflow-hidden flex items-center justify-center">
                  ${c.image ? `<img src="${c.image}" class="w-full h-full pointer-events-none" style="${S.imgFrameStyle(c.imgFrame)}" />`
                            : `<i class="fa-solid ${typ.icon} text-xl opacity-35" style="color:${clr.hex}"></i>`}
                  <button type="button" onclick="TCGDecks.inspectCard('${c.id}')" title="Inspeccionar carta"
                          class="absolute top-1 right-1 w-6 h-6 rounded-lg bg-black/75 hover:bg-black text-slate-200 text-[10px] flex items-center justify-center border border-white/15">
                    <i class="fa-solid fa-magnifying-glass-plus"></i>
                  </button>
                  ${hasStats ? `
                    <div class="absolute bottom-1 right-1 flex gap-1">
                      <span class="px-1 rounded bg-black/85 text-amber-300 text-[9.5px] font-black">${c.type === 'equipment' ? `+${c.atk}` : c.atk}⚔</span>
                      <span class="px-1 rounded bg-black/85 text-rose-300 text-[9.5px] font-black">${c.type === 'equipment' ? `+${c.hp}` : c.hp}♥</span>
                    </div>` : `
                    <span class="absolute bottom-1 right-1 px-1.5 py-0.2 rounded bg-black/85 text-[8.5px] font-black" style="color:${typ.color}">${esc(typ.label)}</span>
                  `}
                </div>
              </div>

              <!-- Controles de Adición al Mazo / Trono / Escudo -->
              <div class="p-1.5 bg-[#0b1018] border-t border-white/10 flex items-center justify-between gap-1">
                ${isEmerg ? `
                  <button type="button" onclick="TCGDecks.addEmergency('${c.id}')"
                          class="w-full h-7 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-200 text-[10px] font-black">
                    🛡 + Escudo (${qty})
                  </button>
                ` : isCmd ? `
                  <button type="button" onclick="TCGDecks.setCommander('')"
                          class="w-full h-7 rounded-lg bg-amber-400 text-black text-[10px] font-black">
                    👑 En el Trono (Quitar)
                  </button>
                ` : `
                  <div class="flex items-center gap-1 flex-1">
                    <button type="button" onclick="TCGDecks.modCard('${c.id}', -1)"
                            class="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-black">-</button>
                    <span class="flex-1 text-center text-[11px] font-black ${qty > 0 ? 'text-emerald-300' : 'text-slate-400'}">${qty}/3</span>
                    <button type="button" onclick="TCGDecks.modCard('${c.id}', 1)"
                            class="w-7 h-7 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/40 text-emerald-200 text-xs font-black">+</button>
                  </div>
                  ${d.mode === 'commander' && c.type === 'champion' ? `
                    <button type="button" onclick="TCGDecks.setCommander('${c.id}')" title="Asignar como Commander en Zona de Mando"
                            class="h-7 px-2 rounded-lg bg-amber-500/20 hover:bg-amber-400 hover:text-black border border-amber-400/40 text-amber-300 text-[10px] font-black">
                      👑
                    </button>` : ''}
                `}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderDeckSidebarHTML(allCards, d, v) {
    const S = window.TCGSchema;
    const cardMap = new Map(allCards.map(c => [c.id, c]));
    const cmdCard = d.mode === 'commander' && d.commanderId ? cardMap.get(d.commanderId) : null;
    const targetTxt = d.mode === 'commander' ? '50-60' : '40';

    // Cálculo de Curva de Maná (0-1, 2, 3, 4, 5, 6, 7+)
    const buckets = [0, 0, 0, 0, 0, 0, 0];
    (d.cards || []).forEach(({ cardId, qty }) => {
      const c = cardMap.get(cardId);
      if (!c) return;
      const cost = Math.max(0, Number(c.cost) || 0);
      const bIdx = cost <= 1 ? 0 : cost >= 7 ? 6 : cost - 1;
      buckets[bIdx] += qty;
    });
    const maxBucket = Math.max(1, ...buckets);
    const bucketLabels = ['0-1', '2', '3', '4', '5', '6', '7+'];

    const sortedEntries = (d.cards || [])
      .map(e => ({ card: cardMap.get(e.cardId), qty: e.qty }))
      .filter(x => x.card)
      .sort((a, b) => (a.card.cost ?? 0) - (b.card.cost ?? 0) || a.card.name.localeCompare(b.card.name));

    return `
      <div class="p-3 rounded-2xl bg-[#111824] border border-white/10 space-y-3 md:sticky md:top-0">
        <!-- Resumen y Curva de Maná -->
        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-black text-white">Cartas: <span class="${v.valid ? 'text-emerald-300' : 'text-amber-300'}">${v.totalCards}/${targetTxt}</span></span>
            <span class="text-[10.5px] text-slate-400">Campeones: <strong class="text-white">${v.totalChamps}${d.mode === 'classic' ? '/6' : ''}</strong></span>
          </div>

          <div class="grid grid-cols-7 gap-1 items-end h-14 pt-2 px-1 bg-[#090d14] rounded-xl border border-white/10">
            ${buckets.map((count, i) => {
              const pct = Math.round((count / maxBucket) * 100);
              return `
                <div class="flex flex-col items-center gap-0.5 h-full justify-end">
                  <span class="text-[8.5px] font-bold text-slate-400">${count || ''}</span>
                  <div class="w-full rounded-t bg-sky-400/80 transition-all" style="height:${count ? Math.max(14, pct * 0.55) : 2}%;"></div>
                  <span class="text-[8.5px] font-black text-slate-500">${bucketLabels[i]}</span>
                </div>`;
            }).join('')}
          </div>
        </div>

        <!-- Ranura de Zona de Mando (Solo Modo Commander) -->
        ${d.mode === 'commander' ? `
          <div class="p-2 rounded-xl bg-amber-500/10 border border-amber-400/35 space-y-1">
            <div class="text-[10px] font-black text-amber-300 uppercase">👑 Zona de Mando (Commander)</div>
            ${cmdCard ? `
              <div class="flex items-center justify-between gap-2 bg-[#090d14] p-1.5 rounded-lg border border-amber-400/40">
                <div class="min-w-0 flex-1 cursor-pointer" onclick="TCGDecks.inspectCard('${cmdCard.id}', 'cmd')">
                  <div class="text-xs font-black text-white truncate">${esc(cmdCard.name)}</div>
                  <div class="text-[9.5px] text-amber-200/80 truncate">${esc(S.formatLegoBlockText(cmdCard.commanderBlocks?.[0]) || 'Sin pasiva de trono')}</div>
                </div>
                <button type="button" onclick="TCGDecks.setCommander('')" class="text-rose-300 text-xs px-1.5">✕</button>
              </div>
            ` : `<div class="text-[10.5px] text-slate-400">Pulsa el botón <strong>👑</strong> en cualquier Campeón del catálogo.</div>`}
          </div>
        ` : ''}

        <!-- Las 3 Técnicas de Emergencia (Súper-Bloqueo) -->
        <div class="p-2 rounded-xl bg-[#0b1018] border border-white/10 space-y-1.5">
          <div class="flex items-center justify-between">
            <span class="text-[10px] font-black text-rose-300 uppercase">🛡 3 Técnicas de Emergencia</span>
            <button type="button" onclick="TCGDecks.setFilter('filterType', 'emergency')"
                    class="text-[9.5px] font-bold text-sky-300 hover:underline">Filtrar 🛡</button>
          </div>
          <div class="grid grid-cols-1 gap-1">
            ${d.emergencyTechIds.map((eid, idx) => {
              const ec = eid ? cardMap.get(eid) : null;
              return ec ? `
                <div class="h-7 px-2 rounded-lg bg-rose-500/15 border border-rose-400/35 flex items-center justify-between text-[10.5px]">
                  <span onclick="TCGDecks.inspectCard('${ec.id}')" class="font-extrabold text-rose-100 truncate cursor-pointer">Escudo ${idx + 1}: ${esc(ec.name)}</span>
                  <button type="button" onclick="TCGDecks.removeEmergency(${idx})" class="text-rose-300 ml-1">✕</button>
                </div>` : `
                <div onclick="TCGDecks.setFilter('filterType', 'emergency')"
                     class="h-7 px-2 rounded-lg bg-[#141c28] border border-dashed border-white/15 flex items-center text-[10px] text-slate-500 cursor-pointer">
                  Escudo ${idx + 1}: Vacío (Toca 🛡 + Escudo)
                </div>`;
            }).join('')}
          </div>
        </div>

        <!-- Lista Compacta de Cartas Dentro del Mazo -->
        <div class="space-y-1 max-h-[210px] overflow-y-auto pr-0.5">
          ${sortedEntries.length === 0 ? `
            <div class="text-[11px] text-slate-500 text-center py-4">Toca <strong>+</strong> en las cartas para añadirlas al mazo.</div>
          ` : sortedEntries.map(({ card, qty }) => {
            const clr = S.byId(S.COLORS, card.color) || S.COLORS[0];
            return `
              <div class="h-8 px-2 rounded-lg bg-[#090d14] border border-white/10 flex items-center gap-1.5">
                <span class="w-5 h-5 rounded-full bg-sky-500 text-black text-[10px] font-black flex items-center justify-center flex-shrink-0">${card.cost ?? 0}</span>
                <span class="tcg-mana-pip ${clr.pipClass}" style="width:13px;height:13px;font-size:7.5px;">${clr.code}</span>
                <span onclick="TCGDecks.inspectCard('${card.id}')" class="text-[11px] font-bold text-slate-100 truncate flex-1 cursor-pointer">
                  ${card.type === 'champion' ? '👑 ' : ''}${esc(card.name)}
                </span>
                <button type="button" onclick="TCGDecks.modCard('${card.id}', -1)" class="w-5 h-5 rounded bg-white/10 text-white text-[10px] font-black">-</button>
                <span class="text-[11px] font-black text-amber-300 w-4 text-center">x${qty}</span>
                <button type="button" onclick="TCGDecks.modCard('${card.id}', 1)" class="w-5 h-5 rounded bg-white/10 text-white text-[10px] font-black">+</button>
              </div>
            `;
          }).join('')}
        </div>

        <!-- Validador de Reglas en Vivo -->
        <div class="p-2 rounded-xl border text-[10px] space-y-1 ${
          v.valid ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200' : 'bg-amber-500/10 border-amber-400/30 text-amber-200'
        }">
          ${v.valid
            ? `<div class="font-black">✓ Mazo 100 % válido y listo para Duelo o Torre.</div>`
            : v.errors.map(err => `<div>• ${esc(err)}</div>`).join('')}
        </div>
      </div>
    `;
  }

   /* --- MODAL RÁPIDO PARA INSPECCIONAR CARTA COMPLETA Y SUS NIVELES (1..∞) --- */
  function renderInspectModal(allCards) {
    const raw = allCards.find(x => x.id === st.inspectCardId);
    if (!raw) return '';
    const c = window.TCGSchema.normalizeCard(raw);
    const isChamp = c.type === 'champion';
    const showTabs = isChamp || c.levels.length > 1;
    const m = /^lv(\d+)$/.exec(st.inspectScope || '');
    const lvIdx = m ? Math.min(c.levels.length - 1, Number(m[1])) : 0;

    return `
      <div onclick="TCGDecks.closeInspect()" class="fixed inset-0 z-[90] bg-black/80 flex items-center justify-center p-4">
        <div onclick="event.stopPropagation()" class="bg-[#111824] border border-white/20 rounded-2xl p-4 flex flex-col items-center gap-3 shadow-2xl max-w-full">
          ${showTabs ? `
            <div class="flex flex-wrap gap-1.5 justify-center">
              ${isChamp ? `
                <button type="button" onclick="TCGDecks.setInspectScope('cmd')"
                        class="px-2.5 py-1 rounded-lg text-[10.5px] font-black ${st.inspectScope === 'cmd' ? 'bg-amber-400 text-black' : 'bg-[#090d14] text-amber-200'}">👑 Trono</button>` : ''}
              ${c.levels.map((_, i) => `
                <button type="button" onclick="TCGDecks.setInspectScope('lv${i}')"
                        class="px-2.5 py-1 rounded-lg text-[10.5px] font-black ${st.inspectScope === `lv${i}` ? 'bg-amber-400 text-black' : 'bg-[#090d14] text-white'}">Nivel ${i + 1}</button>
              `).join('')}
            </div>` : ''}
          ${window.TCGCardView.render(c, { levelIndex: lvIdx, showCommander: isChamp && st.inspectScope === 'cmd' })}
          <button type="button" onclick="TCGDecks.closeInspect()"
                  class="w-full h-8 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-black">Cerrar vista</button>
        </div>
      </div>
    `;
  }

  function refreshEditorPanels() {
    const allCards = window.TCGBridge.getState().cards || [];
    const d = st.draft;
    if (!d) return;
    const v = window.TCGSchema.validateDeck(d, allCards);
    const poolEl = document.getElementById('tcg-dk-pool');
    const sideEl = document.getElementById('tcg-dk-sidebar');
    if (poolEl) poolEl.innerHTML = renderCardPoolHTML(allCards, d, v);
    if (sideEl) sideEl.innerHTML = renderDeckSidebarHTML(allCards, d, v);
  }

  /* ------------------------------------------------------------------------
   * 2. API PÚBLICA DEL CONSTRUCTOR DE MAZOS
   * ------------------------------------------------------------------------ */
  window.TCGDecks = {
    render: renderDecks,

    newDeck(mode = 'classic') {
      st.draft = createBlankDeck(mode);
      st.subView = 'editor';
      renderDecks();
    },

    editDeck(deckId) {
      const found = (window.TCGBridge.getState().decks || []).find(d => d.id === deckId);
      if (!found) return;
      st.draft = normalizeDeck(found);
      st.subView = 'editor';
      renderDecks();
    },

    backToList() {
      st.subView = 'list';
      renderDecks();
    },

    setDeckName(val) {
      if (st.draft) st.draft.name = val;
    },

    setMode(mode) {
      if (!st.draft) return;
      st.draft.mode = mode;
      if (mode === 'commander' && st.draft.commanderId) {
        st.draft.cards = st.draft.cards.filter(e => e.cardId !== st.draft.commanderId);
      }
      renderDecks();
    },

    setRestriction(rest) {
      if (!st.draft) return;
      st.draft.restriction = rest;
      renderDecks();
    },

    setFilter(k, val) {
      st[k] = val;
      renderDecks();
    },

    toggleCompatible(checked) {
      st.onlyCompatible = Boolean(checked);
      refreshEditorPanels();
    },

    setQuery(val) {
      st.q = val || '';
      refreshEditorPanels();
    },

    setCommander(cardId) {
      if (!st.draft) return;
      st.draft.commanderId = cardId || '';
      if (cardId) {
        st.draft.cards = st.draft.cards.filter(e => e.cardId !== cardId);
      }
      refreshEditorPanels();
    },

    modCard(cardId, delta) {
      const d = st.draft;
      if (!d) return;
      if (d.mode === 'commander' && d.commanderId === cardId) return;
      const idx = d.cards.findIndex(e => e.cardId === cardId);
      const cur = idx > -1 ? d.cards[idx].qty : 0;
      const next = Math.max(0, Math.min(3, cur + delta));
      if (next === 0 && idx > -1) d.cards.splice(idx, 1);
      else if (next > 0 && idx > -1) d.cards[idx].qty = next;
      else if (next > 0) d.cards.push({ cardId, qty: next });
      refreshEditorPanels();
    },

    addEmergency(cardId) {
      const d = st.draft;
      if (!d) return;
      const emptyIdx = d.emergencyTechIds.findIndex(id => !id);
      if (emptyIdx === -1) d.emergencyTechIds[2] = cardId;
      else d.emergencyTechIds[emptyIdx] = cardId;
      refreshEditorPanels();
    },

    removeEmergency(slotIdx) {
      if (!st.draft) return;
      st.draft.emergencyTechIds[slotIdx] = '';
      refreshEditorPanels();
    },

    /* Rellena automáticamente el mazo respetando modo, formato y límites */
    autoFillDraft() {
      const S = window.TCGSchema;
      const d = st.draft;
      if (!d) return;
      const allCards = window.TCGBridge.getState().cards || [];
      const champs = allCards.filter(c => c.type === 'champion');
      const mainPool = allCards.filter(c => S.byId(S.CARD_TYPES, c.type)?.inMainDeck);
      const emergPool = allCards.filter(c => c.type === 'emergency');

      // 1. Asignar Commander si falta
      if (d.mode === 'commander' && !d.commanderId && champs.length > 0) {
        d.commanderId = champs[0].id;
        d.cards = d.cards.filter(e => e.cardId !== d.commanderId);
      }

      // 2. Completar los 3 Escudos de Emergencia
      if (emergPool.length > 0) {
        d.emergencyTechIds = d.emergencyTechIds.map((id, i) => id || emergPool[i % emergPool.length].id);
      }

      // 3. Rellenar mazo principal respetando restricción elegida
      const targetTotal = d.mode === 'commander' ? 50 : 40;
      for (const c of mainPool) {
        let v = S.validateDeck(d, allCards);
        if (v.totalCards >= targetTotal) break;
        if (d.mode === 'commander' && d.commanderId === c.id) continue;

        if (d.restriction === 'color' && c.color && c.color !== 'neutral') {
          if (v.usedColors.length >= 2 && !v.usedColors.includes(c.color)) continue;
        }
        if (d.restriction === 'franchise' && c.franchiseName) {
          const fk = S.normKey(c.franchiseName);
          if (v.usedFranchises.length >= 2 && !v.usedFranchises.map(S.normKey).includes(fk)) continue;
        }

        while (getQtyInDraft(d, c.id) < 3) {
          v = S.validateDeck(d, allCards);
          if (v.totalCards >= targetTotal) break;
          if (d.mode === 'classic' && c.type === 'champion' && v.totalChamps >= 6) break;
          this.modCard(c.id, 1);
        }
      }

      const after = S.validateDeck(d, allCards);
      if (after.totalCards < targetTotal) {
        alert(`Se añadieron todas las copias compatibles disponibles (${after.totalCards}/${targetTotal}). Forja algunas cartas más para llegar a ${targetTotal}.`);
      }
      renderDecks();
    },

    async saveDraft() {
      const d = st.draft;
      if (!d || !String(d.name || '').trim()) {
        alert('Ponle un nombre al mazo antes de guardarlo.');
        return;
      }
      d.updatedAt = Date.now();
      const decks = (window.TCGBridge.getState().decks || []).slice();
      const idx = decks.findIndex(x => x.id === d.id);
      const clean = normalizeDeck(d);
      if (idx > -1) decks[idx] = clean;
      else decks.unshift(clean);
      await persistDecks(decks);
      st.subView = 'list';
      renderDecks();
    },

    async duplicateDeck(deckId) {
      const found = (window.TCGBridge.getState().decks || []).find(d => d.id === deckId);
      if (!found) return;
      const copy = normalizeDeck(found);
      copy.id = uid('dck');
      copy.name = `${copy.name} (Copia)`;
      await persistDecks([copy, ...(window.TCGBridge.getState().decks || [])]);
      renderDecks();
    },

    async deleteDeck(deckId) {
      if (!confirm('¿Eliminar este mazo?')) return;
      const decks = (window.TCGBridge.getState().decks || []).filter(d => d.id !== deckId);
      await persistDecks(decks);
      renderDecks();
    },

    inspectCard(cardId, scope = 'lv0') {
      st.inspectCardId = cardId;
      st.inspectScope = scope;
      renderDecks();
    },
    setInspectScope(sc) {
      st.inspectScope = sc;
      renderDecks();
    },
    closeInspect() {
      st.inspectCardId = '';
      renderDecks();
    }
  };

  /* Enganche automático con TCGApp.switchView */
  document.addEventListener('DOMContentLoaded', () => {
    if (window.TCGApp && !window.TCGApp._decksHooked) {
      window.TCGApp._decksHooked = true;
      const orig = window.TCGApp.switchView.bind(window.TCGApp);
      window.TCGApp.switchView = function (viewId) {
        orig(viewId);
        if (viewId === 'decks') renderDecks();
      };
    }
  });
})();
