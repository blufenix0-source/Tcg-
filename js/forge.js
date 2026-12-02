/* ==========================================================================
 * MÓDULO 2 (V2) — LA FORJA LEGO, ENCUADRE MANUAL, CHIPS DE MEMORIA Y LEVEL UP V2
 * Archivo: tcg/js/forge.js
 * ========================================================================== */
(function () {
  'use strict';

  const st = {
    subTab: 'collection', // 'collection' | 'editor' | 'vault'
    filterType: 'all',
    filterColor: 'all',
    q: '',
    vaultTab: 'characters',
    draft: null,
    editScope: 'lv0', // 'cmd' | 'lv0' | 'lv1' | 'lv2'
    deleteChipMode: false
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

  function compressImg(file, maxSide = 560, quality = 0.84) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onerror = () => reject(new Error('Error leyendo imagen'));
      r.onload = (ev) => {
        const img = new Image();
        img.onerror = () => reject(new Error('Imagen no válida'));
        img.onload = () => {
          let w = img.width, h = img.height;
          if (w > maxSide || h > maxSide) {
            if (w >= h) { h = Math.round((h * maxSide) / w); w = maxSide; }
            else { w = Math.round((w * maxSide) / h); h = maxSide; }
          }
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL('image/webp', quality));
        };
        img.src = ev.target.result;
      };
      r.readAsDataURL(file);
    });
  }

  /* ------------------------------------------------------------------------
   * 1. MEMORIA PERSISTENTE DE FRANQUICIAS Y CÓDICES PROPIOS DEL TCG
   * ------------------------------------------------------------------------ */
  function ensureTagMemory() {
    const state = window.TCGBridge.getState();
    if (!state.tagMemory || typeof state.tagMemory !== 'object') {
      state.tagMemory = { franchises: [], codexTags: [] };
    }
    if (!Array.isArray(state.tagMemory.franchises)) state.tagMemory.franchises = [];
    if (!Array.isArray(state.tagMemory.codexTags)) state.tagMemory.codexTags = [];

    const norm = window.TCGSchema.normKey;
    const frMap = new Map();
    const cxMap = new Map();

    state.tagMemory.franchises.forEach(f => {
      const k = norm(f);
      if (k && !frMap.has(k)) frMap.set(k, String(f).trim());
    });
    state.tagMemory.codexTags.forEach(t => {
      const k = norm(t);
      if (k && !cxMap.has(k)) cxMap.set(k, String(t).trim());
    });

    // Incorpora también las etiquetas que ya existan en cartas guardadas
    (state.cards || []).forEach(c => {
      const fk = norm(c.franchiseName);
      if (fk && !frMap.has(fk)) frMap.set(fk, String(c.franchiseName).trim());
      (c.codexTags || []).forEach(t => {
        const tk = norm(t);
        if (tk && !cxMap.has(tk)) cxMap.set(tk, String(t).trim());
      });
    });

    state.tagMemory.franchises = Array.from(frMap.values());
    state.tagMemory.codexTags  = Array.from(cxMap.values());
    return state.tagMemory;
  }

  function rememberCardTags(card) {
    const mem = ensureTagMemory();
    const norm = window.TCGSchema.normKey;
    const fName = String(card.franchiseName || '').trim();
    if (fName) {
      const fk = norm(fName);
      const idx = mem.franchises.findIndex(x => norm(x) === fk);
      if (idx === -1) mem.franchises.push(fName);
      else mem.franchises[idx] = fName;
    }
    (card.codexTags || []).forEach(raw => {
      const tag = String(raw || '').trim();
      if (!tag) return;
      const tk = norm(tag);
      const idx = mem.codexTags.findIndex(x => norm(x) === tk);
      if (idx === -1) mem.codexTags.push(tag);
      else mem.codexTags[idx] = tag;
    });
  }

  /* ------------------------------------------------------------------------
   * 2. RENDERIZADOR REUTILIZABLE DE CARTA (MARCO CLÁSICO + ENCUADRE MANUAL)
   * ------------------------------------------------------------------------ */
  function renderCardHTML(card, opts = {}) {
    const S = window.TCGSchema;
    if (!card || !S) return '';
    const isChamp = card.type === 'champion';
    const lvIdx = typeof opts.levelIndex === 'number' ? opts.levelIndex : 0;
    const lvObj = isChamp ? (card.levels?.[lvIdx] || card.levels?.[0] || {}) : card;

    const name  = lvObj.name || card.name || 'Sin nombre';
    const img   = lvObj.image || card.image || '';
    const frame = lvObj.imgFrame || card.imgFrame;
    const atk   = lvObj.atk ?? card.atk ?? 0;
    const hp    = lvObj.hp ?? card.hp ?? 0;
    const kws   = Array.isArray(lvObj.keywords) ? lvObj.keywords : (card.keywords || []);
    const blks  = opts.showCommander ? (card.commanderBlocks || []) : (Array.isArray(lvObj.blocks) ? lvObj.blocks : (card.blocks || []));

    const clr = S.byId(S.COLORS, card.color) || S.COLORS[0];
    const typ = S.byId(S.CARD_TYPES, card.type) || S.CARD_TYPES[1];
    const spd = card.type === 'spell' ? S.byId(S.SPELL_SPEEDS, card.spellSpeed) : null;
    const hasStats = ['champion', 'unit', 'mecha', 'token', 'equipment'].includes(card.type);
    const costVal = card.type === 'emergency' ? 0 : (card.cost ?? 0);

    const rulesLines = [];
    if (card.type === 'mecha') rulesLines.push(`Pilotar (+${card.pilotBonusAtk ?? 2}/+${card.pilotBonusHp ?? 2})`);
    blks.forEach(b => rulesLines.push(S.formatLegoBlockText(b)));
    if (isChamp && !opts.showCommander && lvObj.levelUpRule) {
      rulesLines.push(`▲ Subir: ${S.formatLevelUpText(lvObj.levelUpRule)}`);
    }

    return `
      <div class="relative w-[196px] rounded-2xl overflow-hidden bg-[#121926] border-2 shadow-2xl flex flex-col select-none"
           style="border-color:${clr.hex};">
        <!-- Cabecera: Coste + Nombre + Color -->
        <div class="px-2.5 py-1.5 bg-[#0b1018]/95 flex items-center gap-1.5 border-b border-white/10">
          <span class="w-6 h-6 rounded-full bg-sky-500 text-black font-black text-xs flex items-center justify-center flex-shrink-0 shadow">${costVal}</span>
          <div class="min-w-0 flex-1">
            <div class="text-[11px] font-black text-white truncate leading-tight">${esc(name)}</div>
            <div class="text-[8.5px] font-bold uppercase tracking-wider truncate" style="color:${typ.color}">
              ${esc(typ.label)}${spd ? ` · ${esc(spd.label)}` : ''}${isChamp ? (opts.showCommander ? ' · TRONO' : ` · NV.${lvIdx + 1}`) : ''}
            </div>
          </div>
          <span class="tcg-mana-pip ${clr.pipClass}">${clr.code}</span>
        </div>

        <!-- Marco Tradicional de Ilustración con Encuadre X / Y / Zoom -->
        <div class="h-[118px] bg-[#090d14] relative overflow-hidden flex items-center justify-center">
          ${img ? `<img src="${img}" class="w-full h-full pointer-events-none" style="${S.imgFrameStyle(frame)}" />`
                : `<i class="fa-solid ${typ.icon} text-3xl opacity-30" style="color:${clr.hex}"></i>`}
          ${card.franchiseName ? `
            <span class="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/80 text-[8.5px] font-bold text-slate-100 max-w-[175px] truncate z-10">
              ${esc(card.franchiseName)}
            </span>` : ''}
        </div>

        <!-- Chips de Palabras Clave -->
        ${kws.length ? `
          <div class="px-2 py-1 bg-[#0e141f] border-y border-white/10 flex flex-wrap gap-1">
            ${kws.map(k => {
              const meta = S.byId(S.KEYWORDS, k.id);
              if (!meta) return '';
              return `<span class="px-1.5 py-0.2 rounded bg-white/10 text-[8.5px] font-extrabold" style="color:${meta.color}">
                <i class="fa-solid ${meta.icon} mr-0.5"></i>${esc(meta.label)}${meta.hasValue ? ` ${k.value || 1}` : ''}
              </span>`;
            }).join('')}
          </div>` : ''}

        <!-- Caja de Texto LEGO -->
        <div class="p-2 min-h-[64px] max-h-[90px] overflow-y-auto bg-[#101723] text-[9.5px] leading-snug text-slate-200 space-y-1">
          ${rulesLines.length ? rulesLines.map(l => `<div>${esc(l)}</div>`).join('')
            : `<span class="text-slate-500 italic">Sin habilidades adicionales.</span>`}
        </div>

        <!-- Pie: Etiquetas Códice + Estadísticas -->
        <div class="px-2.5 py-1.5 bg-[#0b1018] border-t border-white/10 flex items-center justify-between">
          <span class="text-[8.5px] text-slate-400 truncate max-w-[110px]">${esc((card.codexTags || []).join(' · ') || 'Vault TCG')}</span>
          ${hasStats ? `
            <div class="flex items-center gap-1.5">
              <span class="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[11px] font-black">
                ${card.type === 'equipment' ? `+${atk}` : atk}⚔
              </span>
              <span class="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/50 text-rose-300 text-[11px] font-black">
                ${card.type === 'equipment' ? `+${hp}` : hp}♥
              </span>
            </div>` : `<span class="text-[9px] font-black" style="color:${typ.color}">${esc(typ.label)}</span>`}
        </div>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
   * 3. HELPERS DEL BORRADOR Y ACTUALIZACIÓN EN VIVO SIN PERDER FOCO MÓVIL
   * ------------------------------------------------------------------------ */
  function normalizeCardForEdit(card) {
    const S = window.TCGSchema;
    const c = JSON.parse(JSON.stringify(card));
    c.imgFrame = S.normalizeImgFrame(c.imgFrame);
    if (!Array.isArray(c.codexTags)) c.codexTags = [];
    if (c.type === 'champion' && Array.isArray(c.levels)) {
      c.levels.forEach((lv, idx) => {
        lv.imgFrame = S.normalizeImgFrame(lv.imgFrame || c.imgFrame);
        if (lv.levelUpRule) {
          if (!S.byId(S.LEVEL_UP_TEMPLATES, lv.levelUpRule.templateId)) {
            lv.levelUpRule.templateId = 'strikes_dealt';
          }
          if (typeof lv.levelUpRule.filterTag !== 'string') lv.levelUpRule.filterTag = '';
          lv.levelUpRule.resetOnDeath = Boolean(lv.levelUpRule.resetOnDeath);
        } else if (idx === 0) {
          lv.levelUpRule = { templateId: 'strikes_dealt', goal: 2, filterTag: '', resetOnDeath: false };
        }
      });
    }
    return c;
  }

  function ensureDraft() {
    if (!st.draft) {
      st.draft = window.TCGSchema.createBlankCard('unit');
      st.editScope = 'lv0';
    }
    return st.draft;
  }

  function getActiveChampLevel(d) {
    if (d.type !== 'champion') return null;
    if (st.editScope === 'lv1') return d.levels[1] || d.levels[0];
    if (st.editScope === 'lv2') return d.levels[2] || d.levels[0];
    return d.levels[0];
  }

  function getActiveTargetObj(d) {
    return d.type === 'champion' ? getActiveChampLevel(d) : d;
  }

  function getActiveBlocksArray(d) {
    if (d.type === 'champion') {
      if (st.editScope === 'cmd') return d.commanderBlocks || (d.commanderBlocks = []);
      const lv = getActiveChampLevel(d);
      return lv.blocks || (lv.blocks = []);
    }
    return d.blocks || (d.blocks = []);
  }

  function syncTopChampionFields(d) {
    if (d.type === 'champion' && d.levels?.[0]) {
      d.name     = d.levels[0].name || d.name;
      d.image    = d.levels[0].image || d.image;
      d.imgFrame = window.TCGSchema.normalizeImgFrame(d.levels[0].imgFrame);
      d.atk      = d.levels[0].atk;
      d.hp       = d.levels[0].hp;
    }
  }

  /* Refresca únicamente la carta de vista previa para no cerrar el teclado ni cortar sliders */
  function refreshLivePreview() {
    const slot = document.getElementById('tcg-live-card-slot');
    if (!slot) return;
    const d = ensureDraft();
    syncTopChampionFields(d);
    const isChamp = d.type === 'champion';
    const previewLvIdx = st.editScope === 'lv1' ? 1 : st.editScope === 'lv2' ? 2 : 0;
    slot.innerHTML = renderCardHTML(d, {
      levelIndex: previewLvIdx,
      showCommander: isChamp && st.editScope === 'cmd'
    });
  }

  async function persistCards(cardsArr) {
    const state = window.TCGBridge.getState();
    state.cards = cardsArr;
    state.emergencyTechs = cardsArr.filter(c => c.type === 'emergency');
    ensureTagMemory();
    await window.TCGBridge.saveState();
  }

  /* ------------------------------------------------------------------------
   * 4. RENDER PRINCIPAL DE LA FORJA
   * ------------------------------------------------------------------------ */
  function renderForge() {
    const host = document.getElementById('view-forge');
    if (!host) return;
    const allCards = window.TCGBridge.getState().cards || [];

    host.innerHTML = `
      <div class="space-y-3 max-w-6xl mx-auto">
        <!-- Barra Superior Compacta (Sin desbordes en vertical ni horizontal) -->
        <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
          <div class="flex flex-wrap items-center gap-1.5">
            ${[
              { id: 'collection', label: `Colección (${allCards.length})`, icon: 'fa-grip' },
              { id: 'editor',     label: 'Mesa LEGO',                      icon: 'fa-hammer' },
              { id: 'vault',      label: 'Jalar Bóveda',                   icon: 'fa-vault' }
            ].map(t => `
              <button type="button" onclick="TCGForge.setSubTab('${t.id}')"
                      class="h-8 px-2.5 rounded-xl text-[11px] font-black whitespace-nowrap flex items-center gap-1.5 ${
                        st.subTab === t.id ? 'bg-[#facc15] text-black' : 'bg-[#111824] text-slate-300 hover:text-white border border-white/10'
                      }">
                <i class="fa-solid ${t.icon}"></i><span>${t.label}</span>
              </button>
            `).join('')}
          </div>

          <div class="flex items-center gap-1.5">
            <button type="button" onclick="TCGForge.newCard('unit')"
                    class="h-8 px-3 rounded-xl bg-emerald-500 text-black text-[11px] font-black whitespace-nowrap">
              + Carta desde Cero
            </button>
            <button type="button" onclick="TCGForge.loadStarterPack()"
                    class="h-8 px-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 text-[11px] font-bold whitespace-nowrap"
                    title="Añade cartas variadas + 3 Técnicas de Emergencia para pruebas rápidas">
              ⚡ Pack Prueba
            </button>
          </div>
        </div>

        ${st.subTab === 'collection' ? renderCollectionTab(allCards)
          : st.subTab === 'vault'    ? renderVaultImportTab()
          : renderEditorTab()}
      </div>
    `;
  }

  /* --- PESTAÑA A: COLECCIÓN --- */
  function renderCollectionTab(allCards) {
    const S = window.TCGSchema;
    const q = S.normKey(st.q);
    const list = allCards.filter(c => {
      if (st.filterType !== 'all' && c.type !== st.filterType) return false;
      if (st.filterColor !== 'all' && c.color !== st.filterColor) return false;
      if (q && !S.normKey(`${c.name} ${c.franchiseName || ''} ${(c.codexTags || []).join(' ')}`).includes(q)) return false;
      return true;
    });

    return `
      <div class="flex flex-wrap items-center gap-2 bg-[#111824] p-2.5 rounded-2xl border border-white/10">
        <input id="tcg-fg-q" type="text" value="${esc(st.q)}" placeholder="Buscar por nombre, franquicia o códice..."
               oninput="TCGForge.setQuery(this.value)"
               class="h-8 px-3 rounded-xl bg-[#090d14] border border-white/10 text-xs text-white flex-1 min-w-[160px] focus:outline-none" />
        <select onchange="TCGForge.setFilter('filterType', this.value)"
                class="h-8 px-2.5 rounded-xl bg-[#090d14] border border-white/10 text-xs font-bold text-white">
          <option value="all">Todas las Clases</option>
          ${S.CARD_TYPES.map(t => `<option value="${t.id}" ${st.filterType === t.id ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}
        </select>
        <select onchange="TCGForge.setFilter('filterColor', this.value)"
                class="h-8 px-2.5 rounded-xl bg-[#090d14] border border-white/10 text-xs font-bold text-white">
          <option value="all">Todos los Colores</option>
          ${S.COLORS.map(c => `<option value="${c.id}" ${st.filterColor === c.id ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}
        </select>
      </div>

      ${list.length === 0 ? `
        <div class="py-12 text-center rounded-2xl bg-[#111824] border border-dashed border-white/15 space-y-2">
          <p class="text-xs text-slate-400">No hay cartas en este filtro. Crea una con <strong>"+ Carta desde Cero"</strong>, jala arte de tu <strong>Bóveda</strong> o carga el <strong>⚡ Pack Prueba</strong>.</p>
        </div>
      ` : `
        <div class="flex flex-wrap gap-3 justify-center sm:justify-start pb-6">
          ${list.map(c => `
            <div class="flex flex-col items-center gap-1.5">
              <div onclick="TCGForge.editCard('${c.id}')" class="cursor-pointer transition-transform hover:-translate-y-1">
                ${renderCardHTML(c)}
              </div>
              <div class="flex items-center gap-1">
                <button type="button" onclick="TCGForge.editCard('${c.id}')" class="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold text-white">Editar</button>
                <button type="button" onclick="TCGForge.duplicateCard('${c.id}')" class="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] text-slate-300" title="Duplicar"><i class="fa-solid fa-copy"></i></button>
                <button type="button" onclick="TCGForge.deleteCard('${c.id}')" class="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-[10px] text-rose-300" title="Borrar">✕</button>
              </div>
            </div>
          `).join('')}
        </div>
      `}
    `;
  }

  /* --- PESTAÑA B: JALAR NOMBRE Y ARTE DE MEDIAVAULT (ETIQUETAS 100% TCG) --- */
  function renderVaultImportTab() {
    const cat = window.TCGBridge.getCatalog();
    const tabs = [
      { id: 'characters', label: `Personajes (${cat.characters.length})` },
      { id: 'units',      label: `Mechas/Unid. (${cat.units.length})` },
      { id: 'equipments', label: `Equipamiento (${cat.equipments.length})` },
      { id: 'systems',    label: `Sistemas (${cat.systems.length})` }
    ];
    const items = cat[st.vaultTab] || [];

    return `
      <div class="space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-1.5">
            ${tabs.map(t => `
              <button type="button" onclick="TCGForge.setVaultTab('${t.id}')"
                      class="px-3 py-1.5 rounded-xl text-xs font-extrabold ${st.vaultTab === t.id ? 'bg-sky-400 text-black' : 'bg-[#111824] text-slate-300'}">
                ${t.label}
              </button>
            `).join('')}
          </div>
          <span class="text-[10.5px] text-slate-400">Importa solo nombre y retrato; Franquicia, Códice y stats se eligen a tu gusto en el TCG.</span>
        </div>

        ${items.length === 0 ? `
          <div class="py-10 text-center rounded-2xl bg-[#111824] border border-dashed border-white/15 text-xs text-slate-400">
            Esta categoría de MediaVault aún no tiene fichas en este navegador (usa <strong>"+ Carta desde Cero"</strong> o carga tu JSON en Bóveda).
          </div>
        ` : `
          <div class="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5 pb-6">
            ${items.map(it => {
              const img = it.avatar || it.image || '';
              return `
                <div class="p-2.5 rounded-xl bg-[#111824] border border-white/10 flex flex-col justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <div class="w-11 h-12 rounded-lg overflow-hidden bg-slate-900 flex-shrink-0 flex items-center justify-center">
                      ${img ? `<img src="${img}" class="w-full h-full object-cover object-top" />` : `<i class="fa-solid fa-image text-slate-600"></i>`}
                    </div>
                    <div class="min-w-0">
                      <div class="text-xs font-black text-white truncate">${esc(it.name)}</div>
                      <div class="text-[10px] text-slate-500 truncate">${esc(it.alias || 'Ficha MediaVault')}</div>
                    </div>
                  </div>
                  <div class="flex flex-wrap gap-1">
                    ${st.vaultTab === 'characters' ? `
                      <button type="button" onclick="TCGForge.startFromVault('characters','${it.id}','champion')" class="flex-1 py-1 rounded-lg bg-amber-400 text-black text-[10px] font-black">Campeón</button>
                      <button type="button" onclick="TCGForge.startFromVault('characters','${it.id}','unit')" class="flex-1 py-1 rounded-lg bg-white/15 text-white text-[10px] font-bold">Unidad</button>
                    ` : st.vaultTab === 'units' ? `
                      <button type="button" onclick="TCGForge.startFromVault('units','${it.id}','mecha')" class="w-full py-1 rounded-lg bg-sky-400 text-black text-[10px] font-black">Forjar Mecha</button>
                    ` : st.vaultTab === 'equipments' ? `
                      <button type="button" onclick="TCGForge.startFromVault('equipments','${it.id}','equipment')" class="w-full py-1 rounded-lg bg-orange-400 text-black text-[10px] font-black">Forjar Arma</button>
                    ` : `
                      <button type="button" onclick="TCGForge.startFromVault('systems','${it.id}','spell')" class="flex-1 py-1 rounded-lg bg-purple-400 text-black text-[10px] font-black">Hechizo</button>
                      <button type="button" onclick="TCGForge.startFromVault('systems','${it.id}','emergency')" class="flex-1 py-1 rounded-lg bg-rose-400 text-black text-[10px] font-black">Emergencia</button>
                    `}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>
    `;
  }

  /* --- PESTAÑA C: EDITOR COMPLETO V2 --- */
  function renderEditorTab() {
    const S = window.TCGSchema;
    const d = ensureDraft();
    const mem = ensureTagMemory();
    const isChamp = d.type === 'champion';
    const lvObj = getActiveTargetObj(d);
    const frame = S.normalizeImgFrame(lvObj.imgFrame || d.imgFrame);
    lvObj.imgFrame = frame;

    const activeKws = isChamp ? (lvObj.keywords || (lvObj.keywords = [])) : (d.keywords || (d.keywords = []));
    const activeBlocks = getActiveBlocksArray(d);
    const hasStats = ['champion', 'unit', 'mecha', 'token', 'equipment'].includes(d.type);
    const previewLvIdx = st.editScope === 'lv1' ? 1 : st.editScope === 'lv2' ? 2 : 0;

    const allowedTriggers = S.LEGO_TRIGGERS.filter(t => {
      if (isChamp && st.editScope === 'cmd') return t.scope === 'commander';
      if (d.type === 'spell' || d.type === 'emergency') return t.scope === 'spell';
      if (d.type === 'terrain') return t.scope === 'terrain' || t.id === 'round_start' || t.id === 'round_end' || t.id === 'on_play';
      if (d.type === 'mecha') return t.scope === 'field' || t.scope === 'mecha';
      return t.scope === 'field';
    });

    const spellsForSig = (window.TCGBridge.getState().cards || []).filter(c => c.type === 'spell');
    const tokensList   = (window.TCGBridge.getState().cards || []).filter(c => c.type === 'token');

    return `
      <div class="grid grid-cols-1 md:grid-cols-[216px_minmax(0,1fr)] gap-3.5 items-start pb-8">
        <!-- Columna Izquierda: Carta en Vivo + Guardar -->
        <div class="flex flex-col items-center gap-2 md:sticky md:top-0 bg-[#111824] p-3 rounded-2xl border border-white/10">
          <div id="tcg-live-card-slot">
            ${renderCardHTML(d, { levelIndex: previewLvIdx, showCommander: isChamp && st.editScope === 'cmd' })}
          </div>
          <button type="button" onclick="TCGForge.saveDraft()"
                  class="w-full h-9 rounded-xl bg-[#facc15] hover:brightness-105 text-black text-xs font-black shadow-lg">
            <i class="fa-solid fa-floppy-disk mr-1"></i>Guardar en Forja
          </button>
        </div>

        <!-- Columna Derecha: Configuración Completa -->
        <div class="space-y-3">
          <!-- 1. Clase, Coste, Color y Memoria de Etiquetas TCG -->
          <div class="p-3 rounded-2xl bg-[#111824] border border-white/10 space-y-2.5">
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <label class="block text-[10px] font-bold text-slate-400 mb-1">Clase de Carta</label>
                <select onchange="TCGForge.changeCardType(this.value)"
                        class="w-full h-8 px-2 rounded-xl bg-[#090d14] border border-white/15 text-xs font-black text-white">
                  ${S.CARD_TYPES.map(t => `<option value="${t.id}" ${d.type === t.id ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}
                </select>
              </div>

              <div>
                <label class="block text-[10px] font-bold text-slate-400 mb-1">Coste Maná</label>
                <input type="number" min="0" max="12" ${d.type === 'emergency' ? 'disabled value="0"' : `value="${d.cost ?? 3}"`}
                       oninput="TCGForge.setField('cost', Number(this.value), false)"
                       class="w-full h-8 px-2.5 rounded-xl bg-[#090d14] border border-white/15 text-xs font-black text-sky-300" />
              </div>

              ${d.type === 'spell' ? `
                <div>
                  <label class="block text-[10px] font-bold text-slate-400 mb-1">Velocidad</label>
                  <select onchange="TCGForge.setField('spellSpeed', this.value, true)"
                          class="w-full h-8 px-2 rounded-xl bg-[#090d14] border border-white/15 text-xs font-bold text-white">
                    ${S.SPELL_SPEEDS.map(s => `<option value="${s.id}" ${d.spellSpeed === s.id ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}
                  </select>
                </div>` : ''}

              <div class="col-span-2 sm:col-span-2">
                <label class="block text-[10px] font-bold text-slate-400 mb-1">Color Oficial</label>
                <div class="flex flex-wrap gap-1.5">
                  ${S.COLORS.map(c => `
                    <button type="button" onclick="TCGForge.setField('color', '${c.id}', true)" title="${esc(c.label)}"
                            class="px-2 py-1 rounded-lg border text-[10px] font-black flex items-center gap-1 ${
                              d.color === c.id ? 'bg-white/15 border-white text-white' : 'bg-[#090d14] border-white/10 text-slate-400'
                            }">
                      <span class="tcg-mana-pip ${c.pipClass}">${c.code}</span>
                    </button>
                  `).join('')}
                </div>
              </div>
            </div>

            <!-- Franquicia y Etiquetas Códice 100% del TCG con Chips de Memoria -->
            <div class="pt-2 border-t border-white/10 space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="text-[10.5px] font-black text-slate-200">Taxonomía Propia del TCG (Se recuerda automáticamente al guardar)</span>
                ${(mem.franchises.length || mem.codexTags.length) ? `
                  <button type="button" onclick="TCGForge.toggleChipDeleteMode()"
                          class="px-2 py-0.5 rounded-lg text-[10px] font-bold ${st.deleteChipMode ? 'bg-rose-500 text-white' : 'bg-white/5 text-slate-400 hover:text-white'}">
                    ${st.deleteChipMode ? '✓ Terminar limpieza' : 'Limpiar chips'}
                  </button>` : ''}
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <!-- Campo Franquicia + Chips -->
                <div class="space-y-1.5">
                  <label class="block text-[10px] font-bold text-slate-400">Franquicia (Modo Franquicia / Lealtad)</label>
                  <div class="flex gap-1.5">
                    <input id="tcg-inp-franchise" type="text" value="${esc(d.franchiseName || '')}" placeholder="Escribe nueva o toca un chip abajo..."
                           oninput="TCGForge.setFranchiseInput(this.value)"
                           class="flex-1 h-8 px-2.5 rounded-xl bg-[#090d14] border border-white/15 text-xs text-white focus:outline-none" />
                    <button type="button" onclick="TCGForge.saveCurrentFranchiseChip()" title="Memorizar chip ahora"
                            class="h-8 px-2.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[11px] font-black">+ Chip</button>
                  </div>
                  ${mem.franchises.length ? `
                    <div class="flex flex-wrap gap-1 pt-0.5">
                      ${mem.franchises.map(fr => {
                        const active = S.normKey(d.franchiseName) === S.normKey(fr);
                        return st.deleteChipMode ? `
                          <button type="button" data-val="${esc(fr)}" onclick="TCGForge.deleteMemoryChip('franchises', this.dataset.val)"
                                  class="px-2 py-0.5 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-200 text-[10px] font-bold">
                            ✕ ${esc(fr)}
                          </button>` : `
                          <button type="button" data-val="${esc(fr)}" onclick="TCGForge.pickFranchiseChip(this.dataset.val)"
                                  class="px-2 py-0.5 rounded-lg border text-[10px] font-extrabold ${
                                    active ? 'bg-emerald-400 text-black border-emerald-300' : 'bg-[#090d14] border-white/10 text-slate-300 hover:border-white/30'
                                  }">
                            ${esc(fr)}
                          </button>`;
                      }).join('')}
                    </div>` : `<div class="text-[10px] text-slate-500">Aún no hay franquicias memorizadas.</div>`}
                </div>

                <!-- Campo Etiquetas Códice + Chips -->
                <div class="space-y-1.5">
                  <label class="block text-[10px] font-bold text-slate-400">Etiquetas Códice / Subtipo (separar con coma)</label>
                  <div class="flex gap-1.5">
                    <input id="tcg-inp-codex" type="text" value="${esc((d.codexTags || []).join(', '))}" placeholder="Ej: Hamon, Vampiros, Stand, Mechas..."
                           oninput="TCGForge.setCodexInput(this.value)"
                           class="flex-1 h-8 px-2.5 rounded-xl bg-[#090d14] border border-white/15 text-xs text-white focus:outline-none" />
                    <button type="button" onclick="TCGForge.saveCurrentCodexChips()" title="Memorizar etiquetas ahora"
                            class="h-8 px-2.5 rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-300 text-[11px] font-black">+ Chip</button>
                  </div>
                  ${mem.codexTags.length ? `
                    <div class="flex flex-wrap gap-1 pt-0.5">
                      ${mem.codexTags.map(tg => {
                        const active = (d.codexTags || []).some(x => S.normKey(x) === S.normKey(tg));
                        return st.deleteChipMode ? `
                          <button type="button" data-val="${esc(tg)}" onclick="TCGForge.deleteMemoryChip('codexTags', this.dataset.val)"
                                  class="px-2 py-0.5 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-200 text-[10px] font-bold">
                            ✕ ${esc(tg)}
                          </button>` : `
                          <button type="button" data-val="${esc(tg)}" onclick="TCGForge.toggleCodexChip(this.dataset.val)"
                                  class="px-2 py-0.5 rounded-lg border text-[10px] font-extrabold ${
                                    active ? 'bg-sky-400 text-black border-sky-300' : 'bg-[#090d14] border-white/10 text-slate-300 hover:border-white/30'
                                  }">
                            ${active ? '✓ ' : '+ '}${esc(tg)}
                          </button>`;
                      }).join('')}
                    </div>` : `<div class="text-[10px] text-slate-500">Escribe etiquetas y pulsa "+ Chip" o guarda la carta para recordarlas.</div>`}
                </div>
              </div>
            </div>
          </div>

          <!-- 2. Pestañas de Niveles y Trono (Solo Campeones) -->
          ${isChamp ? `
            <div class="p-2.5 rounded-2xl bg-amber-500/10 border border-amber-400/35 flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap gap-1.5">
                <button type="button" onclick="TCGForge.setScope('cmd')"
                        class="px-3 py-1 rounded-xl text-xs font-black ${st.editScope === 'cmd' ? 'bg-amber-400 text-black' : 'bg-[#090d14] text-amber-200'}">
                  👑 Trono (Commander)
                </button>
                ${d.levels.map((lv, idx) => `
                  <button type="button" onclick="TCGForge.setScope('lv${idx}')"
                          class="px-3 py-1 rounded-xl text-xs font-black ${st.editScope === `lv${idx}` ? 'bg-amber-400 text-black' : 'bg-[#090d14] text-slate-200'}">
                    Nivel ${idx + 1}
                  </button>
                `).join('')}
                ${d.levels.length < 3 ? `
                  <button type="button" onclick="TCGForge.toggleLevel3(true)" class="px-2.5 py-1 rounded-xl bg-white/10 text-[11px] font-bold text-slate-200">+ Nv.3</button>
                ` : `
                  <button type="button" onclick="TCGForge.toggleLevel3(false)" class="px-2.5 py-1 rounded-xl bg-rose-500/20 text-[11px] font-bold text-rose-300">Quitar Nv.3</button>
                `}
              </div>

              <select onchange="TCGForge.setField('signatureSpellId', this.value, false)"
                      class="h-8 px-2 rounded-xl bg-[#090d14] border border-white/15 text-[11px] text-white">
                <option value="">Hechizo Insignia (Opcional)</option>
                ${spellsForSig.map(sp => `<option value="${sp.id}" ${d.signatureSpellId === sp.id ? 'selected' : ''}>Hechizo: ${esc(sp.name)}</option>`).join('')}
              </select>
            </div>
          ` : ''}

          <!-- 3. Arte + Encuadre Manual + Stats + Palabras Clave + Level Up V2 -->
          ${!(isChamp && st.editScope === 'cmd') ? `
            <div class="p-3 rounded-2xl bg-[#111824] border border-white/10 space-y-2.5">
              <div class="flex flex-wrap items-center gap-2.5">
                <label class="h-10 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-dashed border-white/25 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer">
                  <i class="fa-solid fa-camera text-sky-400"></i><span>Subir Arte</span>
                  <input type="file" accept="image/*" class="hidden" onchange="TCGForge.uploadArt(this)" />
                </label>

                <input type="text" value="${esc(lvObj.name || '')}" placeholder="Nombre de la carta o forma..."
                       oninput="TCGForge.setTargetField('name', this.value, false)"
                       class="flex-1 min-w-[155px] h-10 px-3 rounded-xl bg-[#090d14] border border-white/15 text-xs font-black text-white focus:outline-none" />

                ${hasStats ? `
                  <div class="flex items-center gap-2">
                    <div class="flex items-center gap-1 bg-[#090d14] px-2 py-1 rounded-xl border border-amber-400/40">
                      <span class="text-[10px] font-black text-amber-300">${d.type === 'equipment' ? '+ATK' : 'ATK'}</span>
                      <input type="number" min="0" max="99" value="${lvObj.atk ?? 0}"
                             oninput="TCGForge.setTargetField('atk', Number(this.value), false)"
                             class="w-12 bg-transparent text-center text-xs font-black text-white focus:outline-none" />
                    </div>
                    <div class="flex items-center gap-1 bg-[#090d14] px-2 py-1 rounded-xl border border-rose-400/40">
                      <span class="text-[10px] font-black text-rose-300">${d.type === 'equipment' ? '+HP' : 'HP'}</span>
                      <input type="number" min="0" max="99" value="${lvObj.hp ?? 1}"
                             oninput="TCGForge.setTargetField('hp', Number(this.value), false)"
                             class="w-12 bg-transparent text-center text-xs font-black text-white focus:outline-none" />
                    </div>
                  </div>` : ''}
              </div>

              <!-- Controles de Encuadre Manual Libre (X, Y, Zoom y Ajuste) -->
              ${(lvObj.image || d.image) ? `
                <div class="p-2.5 rounded-xl bg-[#0b1018] border border-white/10 space-y-2">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="text-[10.5px] font-black text-sky-300">
                      <i class="fa-solid fa-crop-simple mr-1"></i>Encuadre Manual del Arte ${isChamp ? `(Nivel ${previewLvIdx + 1})` : ''}
                    </span>
                    <div class="flex items-center gap-1.5">
                      <button type="button" onclick="TCGForge.setImgFit('cover')"
                              class="px-2 py-0.5 rounded text-[10px] font-bold ${frame.fit === 'cover' ? 'bg-sky-400 text-black' : 'bg-white/10 text-slate-300'}">
                        Rellenar
                      </button>
                      <button type="button" onclick="TCGForge.setImgFit('contain')"
                              class="px-2 py-0.5 rounded text-[10px] font-bold ${frame.fit === 'contain' ? 'bg-sky-400 text-black' : 'bg-white/10 text-slate-300'}">
                        Completa
                      </button>
                      <button type="button" onclick="TCGForge.resetImgFrame()"
                              class="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-bold text-slate-300">
                        Reset
                      </button>
                    </div>
                  </div>

                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[10.5px]">
                    <label class="space-y-1">
                      <div class="flex justify-between text-slate-300"><span>Vertical (Arriba/Abajo)</span><strong id="tcg-lbl-fy" class="text-sky-300">${frame.y}%</strong></div>
                      <input type="range" min="0" max="100" value="${frame.y}"
                             oninput="TCGForge.setImgFrame('y', this.value)"
                             class="w-full accent-sky-400 cursor-pointer" />
                    </label>
                    <label class="space-y-1">
                      <div class="flex justify-between text-slate-300"><span>Horizontal (Izq/Der)</span><strong id="tcg-lbl-fx" class="text-sky-300">${frame.x}%</strong></div>
                      <input type="range" min="0" max="100" value="${frame.x}"
                             oninput="TCGForge.setImgFrame('x', this.value)"
                             class="w-full accent-sky-400 cursor-pointer" />
                    </label>
                    <label class="space-y-1">
                      <div class="flex justify-between text-slate-300"><span>Zoom</span><strong id="tcg-lbl-fzoom" class="text-amber-300">${frame.zoom}%</strong></div>
                      <input type="range" min="60" max="280" value="${frame.zoom}"
                             oninput="TCGForge.setImgFrame('zoom', this.value)"
                             class="w-full accent-amber-400 cursor-pointer" />
                    </label>
                  </div>
                </div>
              ` : ''}

              ${d.type === 'mecha' ? `
                <div class="flex items-center gap-3 pt-1 border-t border-white/10 text-xs">
                  <span class="font-black text-sky-300"><i class="fa-solid fa-robot mr-1"></i>Bono al ser Pilotado:</span>
                  <label class="text-slate-300">+Atk <input type="number" min="0" max="20" value="${d.pilotBonusAtk ?? 2}" oninput="TCGForge.setField('pilotBonusAtk', Number(this.value), false)" class="w-12 ml-1 px-1.5 py-0.5 rounded bg-[#090d14] border border-white/15 text-white font-black" /></label>
                  <label class="text-slate-300">+Vida <input type="number" min="0" max="20" value="${d.pilotBonusHp ?? 2}" oninput="TCGForge.setField('pilotBonusHp', Number(this.value), false)" class="w-12 ml-1 px-1.5 py-0.5 rounded bg-[#090d14] border border-white/15 text-white font-black" /></label>
                </div>` : ''}

              <!-- Palabras Clave Oficiales -->
              ${hasStats ? `
                <div class="pt-1.5 border-t border-white/10 space-y-1.5">
                  <div class="text-[10px] font-bold uppercase text-slate-400">Palabras Clave Oficiales (${S.KEYWORDS.length})</div>
                  <div class="flex flex-wrap gap-1.5">
                    ${S.KEYWORDS.map(kw => {
                      const found = activeKws.find(x => x.id === kw.id);
                      return `
                        <div class="inline-flex items-center rounded-xl border ${found ? 'bg-white/15 border-white' : 'bg-[#090d14] border-white/10 opacity-75'}">
                          <button type="button" onclick="TCGForge.toggleKeyword('${kw.id}')"
                                  class="px-2.5 py-1 text-[10.5px] font-extrabold flex items-center gap-1" style="color:${kw.color}">
                            <i class="fa-solid ${kw.icon}"></i><span>${esc(kw.label)}</span>
                          </button>
                          ${found && kw.hasValue ? `
                            <input type="number" min="1" max="10" value="${found.value || 1}"
                                   oninput="TCGForge.setKeywordVal('${kw.id}', Number(this.value))"
                                   class="w-9 h-6 mr-1 rounded bg-black/60 text-center text-[10px] font-black text-white" />` : ''}
                        </div>
                      `;
                    }).join('')}
                  </div>
                </div>` : ''}

              <!-- Condición de Level Up V2 -->
              ${isChamp && ((st.editScope === 'lv0') || (st.editScope === 'lv1' && d.levels.length === 3)) ? renderLevelUpEditorV2(lvObj, mem) : ''}
            </div>
          ` : ''}

          <!-- 4. Constructor de Habilidades por Bloques LEGO -->
          <div class="p-3 rounded-2xl bg-[#111824] border border-white/10 space-y-2.5">
            <div class="flex items-center justify-between">
              <span class="text-xs font-black text-white">
                <i class="fa-solid fa-cubes text-[#facc15] mr-1"></i>
                ${isChamp && st.editScope === 'cmd' ? 'Habilidad de Commander (Desde la Zona de Mando)' : 'Bloques LEGO de Habilidad'}
              </span>
              <button type="button" onclick="TCGForge.addBlock('${allowedTriggers[0]?.id || 'on_play'}')"
                      class="h-7 px-3 rounded-lg bg-[#facc15] text-black text-[11px] font-black whitespace-nowrap">
                + Añadir Bloque
              </button>
            </div>

            ${activeBlocks.length === 0 ? `
              <p class="text-[11px] text-slate-400 py-2">Sin bloques activos en esta sección. Pulsa <strong>"+ Añadir Bloque"</strong> para armar un efecto.</p>
            ` : activeBlocks.map((b, idx) => renderSingleLegoBlockEditor(b, idx, allowedTriggers, tokensList)).join('')}
          </div>
        </div>
      </div>
    `;
  }

  /* --- PANEL DE SUBIDA DE NIVEL V2 (24 PLANTILLAS EN 4 CATEGORÍAS, SIN FORZAR VISTO/GLOBAL) --- */
  function renderLevelUpEditorV2(lvObj, mem) {
    const S = window.TCGSchema;
    if (!lvObj.levelUpRule) {
      lvObj.levelUpRule = { templateId: 'strikes_dealt', goal: 2, filterTag: '', resetOnDeath: false };
    }
    const r = lvObj.levelUpRule;
    const tpl = S.byId(S.LEVEL_UP_TEMPLATES, r.templateId) || S.LEVEL_UP_TEMPLATES[0];
    const quickTags = [...mem.codexTags, ...mem.franchises].slice(0, 14);

    return `
      <div class="p-2.5 rounded-xl bg-amber-500/10 border border-amber-400/30 space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-1">
          <span class="text-[10.5px] font-black text-amber-300">▲ Condición para Subir al Siguiente Nivel</span>
          <span class="text-[10px] text-amber-100/80 italic">${esc(S.formatLevelUpText(r))}</span>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
          <div class="${tpl.usesGoal ? 'sm:col-span-9' : 'sm:col-span-12'}">
            <select onchange="TCGForge.changeLvTemplate(this.value)"
                    class="w-full h-8 px-2.5 rounded-lg bg-[#090d14] border border-white/15 text-[11px] font-bold text-white">
              ${S.LEVEL_UP_GROUPS.map(grp => `
                <optgroup label="${esc(grp.label)}">
                  ${S.LEVEL_UP_TEMPLATES.filter(t => t.group === grp.id).map(t => `
                    <option value="${t.id}" ${r.templateId === t.id ? 'selected' : ''}>${esc(t.label)}</option>
                  `).join('')}
                </optgroup>
              `).join('')}
            </select>
          </div>

          ${tpl.usesGoal ? `
            <div class="sm:col-span-3 flex items-center gap-1.5 bg-[#090d14] px-2.5 h-8 rounded-lg border border-amber-400/35">
              <span class="text-[10px] font-bold text-slate-400 whitespace-nowrap">${esc(tpl.goalLabel || 'Meta X')}:</span>
              <input type="number" min="1" max="99" value="${r.goal || tpl.defaultGoal}"
                     oninput="TCGForge.setLvRule('goal', Number(this.value), false)"
                     class="w-full bg-transparent text-right text-xs font-black text-amber-300 focus:outline-none" />
            </div>
          ` : ''}
        </div>

        ${tpl.usesTag ? `
          <div class="space-y-1 pt-1">
            <input id="tcg-inp-lvtag" type="text" value="${esc(r.filterTag || '')}"
                   placeholder="${tpl.reqTag ? 'Nombre o Etiqueta clave requerida (ej: Hamon, Zaku, Zeppeli)...' : 'Filtro opcional de Etiqueta o Franquicia (dejar vacío = cualquiera)...'}"
                   oninput="TCGForge.setLvRule('filterTag', this.value, false)"
                   class="w-full h-8 px-2.5 rounded-lg bg-[#090d14] border border-white/15 text-xs text-white focus:outline-none" />
            ${quickTags.length ? `
              <div class="flex flex-wrap items-center gap-1">
                <span class="text-[9.5px] text-slate-400">Chips rápidos:</span>
                ${quickTags.map(tg => `
                  <button type="button" data-val="${esc(tg)}" onclick="TCGForge.pickLvFilterTag(this.dataset.val)"
                          class="px-2 py-0.5 rounded bg-black/40 border border-white/10 text-[9.5px] font-bold text-amber-200 hover:border-amber-300">
                    ${esc(tg)}
                  </button>
                `).join('')}
              </div>` : ''}
          </div>
        ` : ''}

        ${tpl.canReset ? `
          <label class="inline-flex items-center gap-2 text-[10.5px] text-slate-300 cursor-pointer pt-0.5">
            <input type="checkbox" ${r.resetOnDeath ? 'checked' : ''}
                   onchange="TCGForge.setLvRule('resetOnDeath', this.checked, true)"
                   class="rounded accent-amber-400" />
            <span>Exigir que sobreviva en mesa (reiniciar contador si muere)</span>
          </label>
        ` : ''}
      </div>
    `;
  }

  function renderSingleLegoBlockEditor(b, idx, allowedTriggers, tokensList) {
    const S = window.TCGSchema;
    const trig = S.byId(S.LEGO_TRIGGERS, b.trigger) || allowedTriggers[0];
    const act  = S.byId(S.LEGO_ACTIONS, b.action) || S.LEGO_ACTIONS[0];
    const p    = act.params || [];

    return `
      <div class="p-2.5 rounded-xl bg-[#0b1018] border border-white/10 space-y-2">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[10.5px] font-extrabold text-amber-300 truncate">${esc(S.formatLegoBlockText(b))}</span>
          <button type="button" onclick="TCGForge.removeBlock(${idx})" class="text-rose-400 text-xs px-1.5">✕</button>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <select onchange="TCGForge.setBlockProp(${idx}, 'trigger', this.value)" class="h-8 px-2 rounded-lg bg-[#141c28] border border-white/10 text-[11px] font-bold text-white">
            ${allowedTriggers.map(t => `<option value="${t.id}" ${b.trigger === t.id ? 'selected' : ''}>1. ${esc(t.label)}</option>`).join('')}
          </select>

          <select onchange="TCGForge.setBlockProp(${idx}, 'condition', this.value)" class="h-8 px-2 rounded-lg bg-[#141c28] border border-white/10 text-[11px] text-slate-200">
            ${S.LEGO_CONDITIONS.map(c => `<option value="${c.id}" ${b.condition === c.id ? 'selected' : ''}>2. ${esc(c.label)}</option>`).join('')}
          </select>

          <select onchange="TCGForge.setBlockProp(${idx}, 'action', this.value)" class="h-8 px-2 rounded-lg bg-[#141c28] border border-white/10 text-[11px] font-bold text-sky-300">
            ${S.LEGO_ACTIONS.map(a => `<option value="${a.id}" ${b.action === a.id ? 'selected' : ''}>3. ${esc(a.label)}</option>`).join('')}
          </select>

          <select onchange="TCGForge.setBlockProp(${idx}, 'target', this.value)" class="h-8 px-2 rounded-lg bg-[#141c28] border border-white/10 text-[11px] text-emerald-300">
            ${S.LEGO_TARGETS.map(t => `<option value="${t.id}" ${b.target === t.id ? 'selected' : ''}>4. ${esc(t.label)}</option>`).join('')}
          </select>
        </div>

        <div class="flex flex-wrap items-center gap-2 text-[11px]">
          ${trig?.usesManaCost ? `<label class="text-slate-300">Maná ⚡ <input type="number" min="0" max="10" value="${b.manaCost || 0}" oninput="TCGForge.setBlockProp(${idx},'manaCost',Number(this.value),false)" class="w-12 px-1.5 py-0.5 rounded bg-[#141c28] text-white font-black" /></label>` : ''}
          ${trig?.usesCooldown ? `<label class="text-slate-300">Cooldown <input type="number" min="1" max="6" value="${b.cooldown || 1}" oninput="TCGForge.setBlockProp(${idx},'cooldown',Number(this.value),false)" class="w-12 px-1.5 py-0.5 rounded bg-[#141c28] text-white font-black" /></label>` : ''}
          ${p.includes('amount') ? `<label class="text-slate-300">Valor X <input type="number" min="1" max="30" value="${b.amount ?? 2}" oninput="TCGForge.setBlockProp(${idx},'amount',Number(this.value),false)" class="w-14 px-1.5 py-0.5 rounded bg-[#141c28] text-amber-300 font-black" /></label>` : ''}
          ${p.includes('atkMod') ? `<label class="text-slate-300">+Atk <input type="number" min="-10" max="20" value="${b.atkMod ?? 1}" oninput="TCGForge.setBlockProp(${idx},'atkMod',Number(this.value),false)" class="w-12 px-1.5 py-0.5 rounded bg-[#141c28] text-white font-black" /></label>` : ''}
          ${p.includes('hpMod')  ? `<label class="text-slate-300">+Vida <input type="number" min="-10" max="20" value="${b.hpMod ?? 1}" oninput="TCGForge.setBlockProp(${idx},'hpMod',Number(this.value),false)" class="w-12 px-1.5 py-0.5 rounded bg-[#141c28] text-white font-black" /></label>` : ''}
          ${p.includes('keywordId') ? `
            <select onchange="TCGForge.setBlockProp(${idx},'keywordId',this.value)" class="h-7 px-2 rounded bg-[#141c28] text-white">
              ${S.KEYWORDS.map(k => `<option value="${k.id}" ${b.keywordId === k.id ? 'selected' : ''}>${esc(k.label)}</option>`).join('')}
            </select>` : ''}
          ${p.includes('duration') ? `
            <select onchange="TCGForge.setBlockProp(${idx},'duration',this.value)" class="h-7 px-2 rounded bg-[#141c28] text-white">
              <option value="permanent" ${b.duration === 'permanent' ? 'selected' : ''}>Permanente</option>
              <option value="round" ${b.duration === 'round' ? 'selected' : ''}>Esta ronda</option>
            </select>` : ''}
          ${p.includes('laneDest') ? `
            <select onchange="TCGForge.setBlockProp(${idx},'laneDest',this.value)" class="h-7 px-2 rounded bg-[#141c28] text-white">
              <option value="adjacent" ${b.laneDest === 'adjacent' ? 'selected' : ''}>A carril adyacente</option>
              <option value="water" ${b.laneDest === 'water' ? 'selected' : ''}>Al Carril Acuático</option>
              <option value="air" ${b.laneDest === 'air' ? 'selected' : ''}>Al Carril Aéreo</option>
            </select>` : ''}
          ${p.includes('tokenRef') ? `
            <select onchange="TCGForge.setBlockProp(${idx},'tokenRef',this.value)" class="h-7 px-2 rounded bg-[#141c28] text-white">
              <option value="self_copy" ${b.tokenRef === 'self_copy' ? 'selected' : ''}>Clon exacto</option>
              ${tokensList.map(tk => `<option value="${tk.id}" ${b.tokenRef === tk.id ? 'selected' : ''}>Token: ${esc(tk.name)}</option>`).join('')}
            </select>` : ''}
        </div>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
   * 5. PACK DE PRUEBA RÁPIDA (ACTUALIZADO AL ESQUEMA V2)
   * ------------------------------------------------------------------------ */
  function buildStarterCards() {
    const S = window.TCGSchema;
    const mk = (type, name, color, cost, atk, hp, kws, blkSpec, extra = {}) => {
      const c = S.createBlankCard(type);
      Object.assign(c, { name, color, cost, atk, hp, keywords: kws.map(id => ({ id, value: 1 })), blocks: [], ...extra });
      if (blkSpec) c.blocks.push(Object.assign(S.createLegoBlock(blkSpec[0]), { action: blkSpec[1], target: blkSpec[2], amount: blkSpec[3] ?? 2 }));
      if (type === 'champion') {
        c.levels[0] = Object.assign(S.createChampLevel(1, name, ''), {
          atk, hp, keywords: c.keywords, blocks: c.blocks,
          levelUpRule: { templateId: extra.lvTpl || 'strikes_dealt', goal: extra.lvGoal || 2, filterTag: '', resetOnDeath: false }
        });
        c.levels[1] = Object.assign(S.createChampLevel(2, `${name} (Despertar)`, ''), {
          atk: atk + 2, hp: hp + 2,
          keywords: [...c.keywords, { id: 'double_attack', value: 1 }],
          blocks: [Object.assign(S.createLegoBlock('on_attack'), { action: 'stun', target: 'strongest_enemy' })]
        });
        c.commanderBlocks = [Object.assign(S.createLegoBlock('cmd_round'), { action: 'gain_spell_mana', target: 'ally_nexus', amount: 1 })];
      }
      return c;
    };

    return [
      mk('champion',  'Señor de la Noche',     'black',   4, 4, 4, ['regen'],                   ['on_kill', 'drain', 'enemy_nexus', 2], { lvTpl: 'direct_kills', lvGoal: 2 }),
      mk('champion',  'Coloso Atómico',        'green',   7, 7, 8, ['amphibious', 'overwhelm'], ['on_attack', 'burn', 'all_enemies', 2], { lvTpl: 'damage_dealt', lvGoal: 12 }),
      mk('unit',      'Espadachín Veloz',      'yellow',  2, 3, 2, ['quick_attack'],            ['on_play', 'buff_stats', 'self', 1]),
      mk('unit',      'Centinela Pesado',      'white',   3, 2, 5, ['guard', 'armor'],          null),
      mk('unit',      'Caza Estelar',          'blue',    3, 3, 2, ['flying'],                  ['on_play', 'draw_cards', 'player_hand', 1]),
      mk('mecha',     'Unidad Blindada Z-II',  'neutral', 4, 3, 4, ['armor'],                   ['on_pilot', 'grant_keyword', 'self', 1], { pilotBonusAtk: 2, pilotBonusHp: 2 }),
      mk('equipment', 'Hoja de Plasma',        'red',     2, 2, 1, ['piercing'],                null),
      mk('spell',     'Impacto Carmesí',       'red',     2, 0, 0, [],                          ['spell_resolve', 'deal_damage', 'chosen_enemy', 3], { spellSpeed: 'fast' }),
      mk('spell',     'Pulso Temporal',        'purple',  3, 0, 0, [],                          ['spell_resolve', 'stun', 'lane_enemies', 1], { spellSpeed: 'burst' }),
      mk('terrain',   'Callejón Nocturno',     'black',   2, 0, 0, [],                          ['aura_lane', 'drain', 'enemy_nexus', 1]),
      mk('emergency', 'Escudo Inversor',       'blue',    0, 0, 0, [],                          ['spell_resolve', 'stun', 'strongest_enemy', 1]),
      mk('emergency', 'Sobrecarga Vital',      'green',   0, 0, 0, [],                          ['spell_resolve', 'heal', 'ally_nexus', 5]),
      mk('emergency', 'Descarga de Emergencia','red',     0, 0, 0, [],                          ['spell_resolve', 'deal_damage', 'all_enemies', 2])
    ];
  }

  /* ------------------------------------------------------------------------
   * 6. API PÚBLICA DE LA FORJA V2
   * ------------------------------------------------------------------------ */
  window.TCGCardView = { render: renderCardHTML };

  window.TCGForge = {
    render: renderForge,
    setSubTab(t) { st.subTab = t; renderForge(); },
    setVaultTab(t) { st.vaultTab = t; renderForge(); },
    setFilter(k, v) { st[k] = v; renderForge(); },
    setQuery(v) {
      st.q = v || '';
      const pos = document.getElementById('tcg-fg-q')?.selectionStart || st.q.length;
      renderForge();
      const inp = document.getElementById('tcg-fg-q');
      if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
    },

    newCard(type = 'unit') {
      st.draft = window.TCGSchema.createBlankCard(type);
      st.editScope = 'lv0';
      st.subTab = 'editor';
      renderForge();
    },

    /* Jala SOLO nombre y retrato de MediaVault; Franquicia y Códice quedan limpios para el TCG */
    startFromVault(catKey, itemId, cardType) {
      const cat = window.TCGBridge.getCatalog();
      const src = (cat[catKey] || []).find(x => x.id === itemId);
      if (!src) return;
      const d = window.TCGSchema.createBlankCard(cardType);
      d.name = src.name || '';
      d.image = src.avatar || src.image || '';
      d.vaultRef = { kind: catKey, id: src.id };
      d.franchiseId = '';
      d.franchiseName = '';
      d.codexTags = [];

      if (cardType === 'champion') {
        d.levels[0].name = src.name;
        d.levels[0].image = d.image;
        const form2 = src.versions?.[0]?.forms?.[0] || src.versions?.[1];
        d.levels[1].name = form2 ? `${src.name} — ${form2.name || form2.label}` : `${src.name} (Nv.2)`;
        d.levels[1].image = form2?.image || form2?.avatar || d.image;
      }
      st.draft = d;
      st.editScope = 'lv0';
      st.subTab = 'editor';
      renderForge();
    },

    changeCardType(newType) {
      const prev = ensureDraft();
      const next = window.TCGSchema.createBlankCard(newType);
      next.id = prev.id;
      next.name = prev.name;
      next.image = prev.image;
      next.imgFrame = window.TCGSchema.normalizeImgFrame(prev.imgFrame);
      next.color = prev.color;
      next.franchiseName = prev.franchiseName;
      next.codexTags = prev.codexTags;
      if (newType === 'champion') {
        next.levels[0].name = prev.name;
        next.levels[0].image = prev.image;
        next.levels[0].imgFrame = window.TCGSchema.normalizeImgFrame(prev.imgFrame);
        next.levels[1].name = prev.name ? `${prev.name} (Nv.2)` : '';
        next.levels[1].image = prev.image;
        next.levels[1].imgFrame = window.TCGSchema.normalizeImgFrame(prev.imgFrame);
      }
      st.draft = next;
      st.editScope = 'lv0';
      renderForge();
    },

    setScope(sc) { st.editScope = sc; renderForge(); },
    toggleLevel3(on) {
      const d = ensureDraft();
      if (d.type !== 'champion') return;
      if (on && d.levels.length < 3) {
        d.levels[1].levelUpRule = { templateId: 'damage_dealt', goal: 12, filterTag: '', resetOnDeath: false };
        const lv3 = window.TCGSchema.createChampLevel(3, `${d.name || 'Campeón'} (Nv.3)`, d.image);
        lv3.imgFrame = window.TCGSchema.normalizeImgFrame(d.levels[1].imgFrame);
        d.levels.push(lv3);
        st.editScope = 'lv2';
      } else if (!on && d.levels.length === 3) {
        d.levels.pop();
        d.levels[1].levelUpRule = null;
        st.editScope = 'lv1';
      }
      renderForge();
    },

    setField(k, v, fullRender = true) {
      ensureDraft()[k] = v;
      if (fullRender) renderForge();
      else refreshLivePreview();
    },

    setTargetField(k, v, fullRender = true) {
      const d = ensureDraft();
      const target = getActiveTargetObj(d);
      target[k] = v;
      syncTopChampionFields(d);
      if (fullRender) renderForge();
      else refreshLivePreview();
    },

    /* Controles de Encuadre Manual sin romper el arrastre táctil */
    setImgFrame(prop, rawVal) {
      const S = window.TCGSchema;
      const d = ensureDraft();
      const target = getActiveTargetObj(d);
      target.imgFrame = S.normalizeImgFrame(Object.assign({}, target.imgFrame, { [prop]: Number(rawVal) }));
      syncTopChampionFields(d);

      const lblId = prop === 'x' ? 'tcg-lbl-fx' : prop === 'y' ? 'tcg-lbl-fy' : 'tcg-lbl-fzoom';
      const lbl = document.getElementById(lblId);
      if (lbl) lbl.textContent = `${target.imgFrame[prop]}%`;
      refreshLivePreview();
    },

    setImgFit(fitMode) {
      const d = ensureDraft();
      const target = getActiveTargetObj(d);
      target.imgFrame = window.TCGSchema.normalizeImgFrame(Object.assign({}, target.imgFrame, { fit: fitMode }));
      syncTopChampionFields(d);
      renderForge();
    },

    resetImgFrame() {
      const d = ensureDraft();
      const target = getActiveTargetObj(d);
      target.imgFrame = window.TCGSchema.createImgFrame();
      syncTopChampionFields(d);
      renderForge();
    },

    /* Controles de Franquicia y Códices con Memoria */
    setFranchiseInput(val) {
      ensureDraft().franchiseName = String(val || '').trim();
      refreshLivePreview();
    },

    pickFranchiseChip(val) {
      const d = ensureDraft();
      const same = window.TCGSchema.normKey(d.franchiseName) === window.TCGSchema.normKey(val);
      d.franchiseName = same ? '' : val;
      renderForge();
    },

    async saveCurrentFranchiseChip() {
      const d = ensureDraft();
      if (!d.franchiseName) return;
      rememberCardTags(d);
      await window.TCGBridge.saveState();
      renderForge();
    },

    setCodexInput(raw) {
      ensureDraft().codexTags = String(raw || '').split(',').map(s => s.trim()).filter(Boolean);
      refreshLivePreview();
    },

    toggleCodexChip(tag) {
      const S = window.TCGSchema;
      const d = ensureDraft();
      if (!Array.isArray(d.codexTags)) d.codexTags = [];
      const idx = d.codexTags.findIndex(x => S.normKey(x) === S.normKey(tag));
      if (idx > -1) d.codexTags.splice(idx, 1);
      else d.codexTags.push(tag);
      renderForge();
    },

    async saveCurrentCodexChips() {
      const d = ensureDraft();
      if (!d.codexTags?.length) return;
      rememberCardTags(d);
      await window.TCGBridge.saveState();
      renderForge();
    },

    toggleChipDeleteMode() {
      st.deleteChipMode = !st.deleteChipMode;
      renderForge();
    },

    async deleteMemoryChip(kind, val) {
      const S = window.TCGSchema;
      const mem = ensureTagMemory();
      const k = S.normKey(val);
      mem[kind] = (mem[kind] || []).filter(x => S.normKey(x) !== k);
      await window.TCGBridge.saveState();
      renderForge();
    },

    async uploadArt(input) {
      const f = input?.files?.[0];
      if (!f) return;
      const dataUrl = await compressImg(f);
      const d = ensureDraft();
      const target = getActiveTargetObj(d);
      target.image = dataUrl;
      target.imgFrame = window.TCGSchema.normalizeImgFrame(target.imgFrame);
      syncTopChampionFields(d);
      renderForge();
    },

    toggleKeyword(kwId) {
      const target = getActiveTargetObj(ensureDraft());
      if (!Array.isArray(target.keywords)) target.keywords = [];
      const i = target.keywords.findIndex(k => k.id === kwId);
      if (i > -1) target.keywords.splice(i, 1);
      else target.keywords.push({ id: kwId, value: 1 });
      renderForge();
    },

    setKeywordVal(kwId, val) {
      const target = getActiveTargetObj(ensureDraft());
      const found = (target.keywords || []).find(k => k.id === kwId);
      if (found) {
        found.value = Math.max(1, val || 1);
        refreshLivePreview();
      }
    },

    /* Controles de Level Up V2 */
    changeLvTemplate(tplId) {
      const S = window.TCGSchema;
      const lv = getActiveChampLevel(ensureDraft());
      if (!lv) return;
      const tpl = S.byId(S.LEVEL_UP_TEMPLATES, tplId) || S.LEVEL_UP_TEMPLATES[0];
      lv.levelUpRule = {
        templateId: tpl.id,
        goal: tpl.defaultGoal || 1,
        filterTag: lv.levelUpRule?.filterTag || '',
        resetOnDeath: false
      };
      renderForge();
    },

    setLvRule(k, v, fullRender = false) {
      const lv = getActiveChampLevel(ensureDraft());
      if (!lv?.levelUpRule) return;
      lv.levelUpRule[k] = v;
      if (fullRender) renderForge();
      else refreshLivePreview();
    },

    pickLvFilterTag(tag) {
      const lv = getActiveChampLevel(ensureDraft());
      if (!lv?.levelUpRule) return;
      lv.levelUpRule.filterTag = tag;
      renderForge();
    },

    /* Controles de Bloques LEGO */
    addBlock(trigId) {
      getActiveBlocksArray(ensureDraft()).push(window.TCGSchema.createLegoBlock(trigId));
      renderForge();
    },
    removeBlock(idx) {
      getActiveBlocksArray(ensureDraft()).splice(idx, 1);
      renderForge();
    },
    setBlockProp(idx, k, v, fullRender = true) {
      const arr = getActiveBlocksArray(ensureDraft());
      if (!arr[idx]) return;
      arr[idx][k] = v;
      if (fullRender) renderForge();
      else refreshLivePreview();
    },

    async saveDraft() {
      const d = ensureDraft();
      syncTopChampionFields(d);
      if (!d.name || !d.name.trim()) {
        alert('Escribe un nombre para la carta antes de guardar.');
        return;
      }
      rememberCardTags(d);
      const cards = (window.TCGBridge.getState().cards || []).slice();
      const idx = cards.findIndex(c => c.id === d.id);
      const clean = JSON.parse(JSON.stringify(d));
      if (idx > -1) cards[idx] = clean;
      else cards.unshift(clean);
      await persistCards(cards);
      st.subTab = 'collection';
      renderForge();
    },

    editCard(cardId) {
      const found = (window.TCGBridge.getState().cards || []).find(c => c.id === cardId);
      if (!found) return;
      st.draft = normalizeCardForEdit(found);
      st.editScope = 'lv0';
      st.subTab = 'editor';
      renderForge();
    },

    async duplicateCard(cardId) {
      const found = (window.TCGBridge.getState().cards || []).find(c => c.id === cardId);
      if (!found) return;
      const copy = normalizeCardForEdit(found);
      copy.id = uid('crd');
      copy.name = `${copy.name} (Copia)`;
      if (copy.type === 'champion' && copy.levels?.[0]) copy.levels[0].name = copy.name;
      const cards = [copy, ...(window.TCGBridge.getState().cards || [])];
      await persistCards(cards);
      renderForge();
    },

    async deleteCard(cardId) {
      if (!confirm('¿Eliminar esta carta de la Forja?')) return;
      const cards = (window.TCGBridge.getState().cards || []).filter(c => c.id !== cardId);
      await persistCards(cards);
      renderForge();
    },

    async loadStarterPack() {
      const current = window.TCGBridge.getState().cards || [];
      if (current.length > 0 && !confirm('¿Añadir las 13 cartas del Pack de Prueba a tu colección actual?')) return;
      await persistCards([...buildStarterCards(), ...current]);
      st.subTab = 'collection';
      renderForge();
    }
  };

  /* Enganche limpio con TCGApp.switchView */
  document.addEventListener('DOMContentLoaded', () => {
    if (window.TCGApp && !window.TCGApp._forgeHooked) {
      window.TCGApp._forgeHooked = true;
      const orig = window.TCGApp.switchView.bind(window.TCGApp);
      window.TCGApp.switchView = function (viewId) {
        orig(viewId);
        if (viewId === 'forge') renderForge();
      };
    }
  });
})();
