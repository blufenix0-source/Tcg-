/* ==========================================================================
 * MÓDULO 4C (FIX) — ARENA 1-4-1, MULLIGAN COMPACTO 16:9 Y DIAGNÓSTICO MÓVIL
 * Archivo: tcg/js/arena-ui.js
 * ========================================================================== */
(function () {
  'use strict';

  const ui = {
    match: null,
    playerDeckId: '',
    aiDeckId: 'auto_quick',
    handOpen: true,
    selectedHandUid: '',
    castingCommander: false,
    usingCmdOrder: false,
    attackMode: false,
    selectedAttackers: {},
    selectedBlockerLane: null,
    inspectInfo: null,
    graveyardSide: '',
    showLog: false,
    toast: '',
    aiTimer: null
  };

  function esc(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    ui.toast = msg;
    renderArena();
    setTimeout(() => { if (ui.toast === msg) { ui.toast = ''; renderArena(); } }, 2200);
  }

  function clearSelection() {
    ui.selectedHandUid = '';
    ui.castingCommander = false;
    ui.usingCmdOrder = false;
    ui.attackMode = false;
    ui.selectedAttackers = {};
    ui.selectedBlockerLane = null;
  }

  function getEngineStatus() {
    const missing = [];
    if (!window.TCGSchema) missing.push('schema-lego.js');
    if (!window.TCGEngine || typeof window.TCGEngine.createMatch !== 'function') missing.push('engine-core.js');
    if (!window.TCGEngine || typeof window.TCGEngine.playHandCard !== 'function') missing.push('engine-lego.js');
    return { ready: missing.length === 0, missing };
  }

  function getSpellTargetNeed(card) {
    const blks = card?.blocks || [];
    if (blks.some(b => b.target === 'chosen_enemy')) return 'enemy_unit';
    if (blks.some(b => b.target === 'chosen_ally')) return 'ally_unit';
    if (blks.some(b => b.target === 'lane_enemies' || b.target === 'lane_all_units' || b.action === 'destroy_equip')) return 'any_lane';
    return 'none';
  }

  /* Construye un mazo completo de 40 o 50 cartas garantizadas aunque haya pocas cartas en Forja */
  function buildQuickTestBundle(rawCards, mode) {
    const S = window.TCGSchema;
    const matchCards = (rawCards || []).map(c => JSON.parse(JSON.stringify(c)));

    // Si en Commander aún no hay ningún Campeón en la Forja, genera un Capitán temporal
    if (mode === 'commander' && !matchCards.some(c => c.type === 'champion')) {
      const tmpChamp = S.createBlankCard('champion');
      tmpChamp.id = '__temp_commander__';
      tmpChamp.name = 'Comandante de Prueba';
      tmpChamp.levels[0].name = 'Comandante de Prueba';
      tmpChamp.levels[1].name = 'Comandante (Nv.2)';
      matchCards.push(tmpChamp);
    }

    const champs = matchCards.filter(c => c.type === 'champion');
    const cmdId = mode === 'commander' && champs[0] ? champs[0].id : '';

    let mainPool = matchCards.filter(c => S.byId(S.CARD_TYPES, c.type)?.inMainDeck && (mode !== 'commander' || c.id !== cmdId));

    // Si solo había 1 Campeón en toda la Forja y se fue al Trono, añade un recluta de respaldo
    if (mainPool.length === 0) {
      const recruit = S.createBlankCard('unit');
      recruit.id = '__temp_recruit__';
      recruit.name = 'Vanguardia de Prueba';
      recruit.cost = 2; recruit.atk = 3; recruit.hp = 3;
      matchCards.push(recruit);
      mainPool = [recruit];
    }

    const emergs = matchCards.filter(c => c.type === 'emergency');
    const target = mode === 'commander' ? 50 : 40;

    // Bloques separados de hasta 3 copias para respetar createSideState y alcanzar siempre 40/50 cartas
    const entries = [];
    let count = 0;
    let safety = 0;
    while (count < target && safety < 250) {
      safety++;
      for (const c of mainPool) {
        if (count >= target) break;
        const batch = Math.min(3, target - count);
        entries.push({ cardId: c.id, qty: batch });
        count += batch;
      }
    }

    const deck = {
      id: 'quick_deck_' + mode,
      name: mode === 'commander' ? 'Escuadrón Rápido' : 'Mazo Rápido',
      mode,
      restriction: 'sandbox',
      commanderId: cmdId,
      emergencyTechIds: [0, 1, 2].map(i => emergs[i % Math.max(1, emergs.length)]?.id || ''),
      cards: entries
    };

    return { matchCards, deck };
  }

  /* ------------------------------------------------------------------------
   * 1. TURNO AUTOMÁTICO DE LA IA
   * ------------------------------------------------------------------------ */
  function scheduleAiIfNeeded() {
    clearTimeout(ui.aiTimer);
    const G = ui.match;
    if (!G || G.winner || G.phase === 'mulligan' || G.phase === 'discover' || G.phase === 'gameover') return;
    if (G.priority !== 'ai') return;

    ui.aiTimer = setTimeout(() => {
      if (!ui.match || ui.match.priority !== 'ai' || ui.match.winner) return;
      try {
        if (window.TCGAi && typeof window.TCGAi.executeStep === 'function') {
          window.TCGAi.executeStep(ui.match);
        } else {
          fallbackAiStep(ui.match);
        }
      } catch (err) {
        console.error('[TCGArena AI]', err);
        window.TCGEngine?.passAction(ui.match, 'ai');
      }
      renderArena();
      scheduleAiIfNeeded();
    }, 520);
  }

  function fallbackAiStep(G) {
    const E = window.TCGEngine;
    if (G.phase === 'stack_response') { E.passAction(G, 'ai'); return; }

    if (G.phase === 'combat_block' && G.combat) {
      const usedBlockers = new Set(G.combat.pairs.map(p => p.blockerLane).filter(x => x !== null));
      const sortedPairs = G.combat.pairs.slice().sort((a, b) =>
        E.getUnitEffective(G, G.lanes[b.atkLane].units.player, b.atkLane).atk -
        E.getUnitEffective(G, G.lanes[a.atkLane].units.player, a.atkLane).atk
      );
      sortedPairs.forEach(p => {
        if (p.blockerLane !== null) return;
        for (let l = 0; l < 6; l++) {
          if (usedBlockers.has(l)) continue;
          if (E.canUnitBlockPair(G, 'ai', p.atkLane, l)) {
            if (E.assignBlocker(G, 'ai', p.atkLane, l)) { usedBlockers.add(l); break; }
          }
        }
      });
      E.confirmBlocks(G, 'ai');
      return;
    }

    if (G.phase === 'main') {
      const cz = G.sides.ai.commandZone;
      if (cz && cz.inZone) {
        const cmdCard = G.cardMap.get(cz.cardId);
        const cmdCost = E.getCommanderCost(G, 'ai');
        if (cmdCard && E.canAffordCard(G, 'ai', cmdCost, 'champion')) {
          const ln = G.lanes.find(l => !l.units.ai && E.canCardEnterLane(cmdCard, l, null, G));
          if (ln && E.castCommander(G, 'ai', ln.index).ok) return;
        }
      }

      for (const h of G.sides.ai.hand.slice()) {
        const card = E.resolveHandEntryCard(G, 'ai', h);
        if (!card) continue;
        const cost = E.getEffectiveCardCost(G, 'ai', h, card);
        if (!E.canAffordCard(G, 'ai', cost, card.type)) continue;

        if (['unit', 'champion', 'mecha'].includes(card.type)) {
          const ln = G.lanes.find(l => E.canCardEnterLane(card, l, l.units.ai, G));
          if (ln && E.playHandCard(G, 'ai', h.uid, { laneIdx: ln.index }).ok) return;
        } else if (card.type === 'equipment') {
          const ln = G.lanes.find(l => l.units.ai && !l.units.ai.equipment);
          if (ln && E.playHandCard(G, 'ai', h.uid, { laneIdx: ln.index }).ok) return;
        } else if (card.type === 'terrain') {
          const ln = G.lanes.find(l => l.kind === 'land' && (!l.terrain || l.terrain.owner !== 'ai'));
          if (ln && E.playHandCard(G, 'ai', h.uid, { laneIdx: ln.index }).ok) return;
        } else if (card.type === 'spell' || card.type === 'emergency') {
          const need = getSpellTargetNeed(card);
          let tLane = 1;
          if (need === 'enemy_unit' || need === 'any_lane') {
            const pUnits = E.getSideUnits(G, 'player');
            if (!pUnits.length && need === 'enemy_unit') continue;
            if (pUnits[0]) tLane = pUnits[0]._laneIdx;
          } else if (need === 'ally_unit') {
            const aUnits = E.getSideUnits(G, 'ai');
            if (!aUnits.length) continue;
            tLane = aUnits[0]._laneIdx;
          }
          if (E.playHandCard(G, 'ai', h.uid, { laneIdx: tLane }).ok) return;
        }
      }

      if (G.attackToken === 'ai' && !G.attackUsedThisRound) {
        const atkLanes = [0, 1, 2, 3, 4, 5].filter(i => {
          const u = G.lanes[i].units.ai;
          return u && !u.stunned && !u.exhausted && E.getUnitEffective(G, u, i).atk > 0;
        });
        if (atkLanes.length && E.declareAttack(G, 'ai', atkLanes).ok) return;
      }

      E.passAction(G, 'ai');
    }
  }

  /* ------------------------------------------------------------------------
   * 2. RENDER PRINCIPAL: SALA PREVIA O TABLERO 16:9 ACTIVO
   * ------------------------------------------------------------------------ */
  function renderArena() {
    const host = document.getElementById('view-duel');
    const shell = document.getElementById('tcg-shell');
    if (!host) return;

    if (!ui.match) {
      shell?.classList.remove('in-match');
      host.innerHTML = renderPreMatchLobby();
      return;
    }

    shell?.classList.add('in-match');
    host.innerHTML = renderActiveBoard(ui.match);
  }

  function renderPreMatchLobby() {
    const state = window.TCGBridge.getState();
    const allCards = state.cards || [];
    const decks = state.decks || [];
    const status = getEngineStatus();

    return `
      <div class="max-w-4xl mx-auto space-y-3.5 pb-6">
        ${!status.ready ? `
          <div class="p-3 rounded-2xl bg-rose-500/20 border-2 border-rose-400 text-rose-100 text-xs space-y-1">
            <div class="font-black">⚠ Falta cargar módulo(s) del motor: ${esc(status.missing.join(', '))}</div>
            <div>Verifica en GitHub que estén dentro de <strong>backlog/tcg/js/</strong> y añadidos en <strong>backlog/tcg/index.html</strong>.</div>
          </div>
        ` : ''}

        <div class="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/10">
          <div>
            <h1 class="text-base font-black text-white flex items-center gap-2">
              <i class="fa-solid fa-khanda text-[#facc15]"></i><span>Arena de Duelo (Tablero 1 - 4 - 1)</span>
            </h1>
            <p class="text-[11px] text-slate-400">1 Carril Aéreo · 4 Carriles Terrestres con Terrenos · 1 Carril Acuático</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" onclick="TCGArena.startQuickTest('classic')"
                    class="h-9 px-3.5 rounded-xl bg-emerald-400 text-black text-xs font-black">
              ⚡ Duelo Rápido Clásico (25♥)
            </button>
            <button type="button" onclick="TCGArena.startQuickTest('commander')"
                    class="h-9 px-3.5 rounded-xl bg-amber-400 text-black text-xs font-black">
              👑 Duelo Rápido Commander (40♥)
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#111824] p-4 rounded-2xl border border-white/10">
          <div class="space-y-1.5">
            <label class="text-xs font-black text-white">Tu Mazo</label>
            <select onchange="TCGArena.setLobbyProp('playerDeckId', this.value)"
                    class="w-full h-9 px-3 rounded-xl bg-[#090d14] border border-white/15 text-xs font-bold text-white">
              <option value="">Auto-Mazo de Prueba (Desde tu Forja)</option>
              ${decks.map(d => `<option value="${d.id}" ${ui.playerDeckId === d.id ? 'selected' : ''}>${esc(d.name)} (${d.mode === 'commander' ? 'Commander' : 'Clásico'})</option>`).join('')}
            </select>
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-black text-white">Mazo de la IA</label>
            <select onchange="TCGArena.setLobbyProp('aiDeckId', this.value)"
                    class="w-full h-9 px-3 rounded-xl bg-[#090d14] border border-white/15 text-xs font-bold text-white">
              <option value="auto_quick" ${ui.aiDeckId === 'auto_quick' ? 'selected' : ''}>🎲 Mazo Generado de la Forja</option>
              ${decks.map(d => `<option value="${d.id}" ${ui.aiDeckId === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}
            </select>
          </div>

          <div class="sm:col-span-2 pt-2 flex items-center justify-between gap-2">
            <span class="text-[11px] text-slate-400">Cartas disponibles en Forja: <strong class="text-white">${allCards.length}</strong></span>
            <button type="button" onclick="TCGArena.startConfiguredDuel()"
                    class="h-10 px-6 rounded-xl bg-[#facc15] text-black text-xs font-black shadow-lg">
              ⚔ Entrar a la Arena 1-4-1
            </button>
          </div>
        </div>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
   * 3. RENDER DEL TABLERO HORIZONTAL 16:9 + HUD LATERAL + CARRILES 1-4-1
   * ------------------------------------------------------------------------ */
  function renderActiveBoard(G) {
    const E = window.TCGEngine;
    const P = G.sides.player;
    const A = G.sides.ai;

    const selHand = P.hand.find(h => h.uid === ui.selectedHandUid);
    const selCard = selHand ? E.resolveHandEntryCard(G, 'player', selHand) : null;
    const cmdCard = ui.castingCommander && P.commandZone ? G.cardMap.get(P.commandZone.cardId) : null;
    const placingCard = cmdCard || selCard;
    const spellNeed = (placingCard && ['spell', 'emergency'].includes(placingCard.type)) ? getSpellTargetNeed(placingCard) : '';

    return `
      <div class="fixed inset-0 z-40 bg-[#070b12] grid grid-cols-[118px_minmax(0,1fr)_116px] w-screen h-[100dvh] overflow-hidden select-none">

        <!-- COLUMNA HUD IZQUIERDA -->
        <aside class="bg-[#0b1019] border-r border-white/10 p-1.5 flex flex-col justify-between gap-1 overflow-y-auto">
          ${renderSideHudBox(G, A, true)}
          ${renderSideHudBox(G, P, false)}
        </aside>

        <!-- CENTRO: LOS 6 CARRILES (1 AÉREO · 4 TIERRA · 1 ACUÁTICO) -->
        <section class="relative p-1.5 grid grid-cols-6 gap-1.5 h-full overflow-hidden">
          ${G.lanes.map(ln => renderSingleLane(G, ln, placingCard, spellNeed)).join('')}

          ${G.stack.length > 0 ? `
            <div class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 px-3 py-1.5 rounded-2xl bg-purple-950/95 border-2 border-purple-400 shadow-2xl flex items-center gap-2">
              <span class="text-[10px] font-black text-purple-200">🌀 PILA (${G.stack.length}):</span>
              ${G.stack.map(stItem => `<span class="px-2 py-0.5 rounded bg-black/60 text-[10px] font-extrabold text-white">${esc(stItem.card.name)}</span>`).join('')}
            </div>` : ''}

          ${placingCard && ['spell', 'emergency'].includes(placingCard.type) && spellNeed === 'none' ? `
            <div class="absolute bottom-2 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 bg-[#111824]/95 px-3 py-2 rounded-2xl border-2 border-sky-400 shadow-2xl">
              <button type="button" onclick="TCGArena.castGlobalSelectedSpell()"
                      class="h-8 px-4 rounded-xl bg-sky-400 text-black text-xs font-black">
                ⚡ Lanzar "${esc(placingCard.name)}"
              </button>
              <button type="button" onclick="TCGArena.cancelSelection()" class="h-8 px-2.5 rounded-xl bg-white/10 text-xs text-white">✕</button>
            </div>` : ''}

          ${ui.toast ? `
            <div class="absolute top-2 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-xl bg-amber-400 text-black text-[11px] font-black shadow-lg">
              ${esc(ui.toast)}
            </div>` : ''}
        </section>

        <!-- COLUMNA HUD DERECHA -->
        <aside class="bg-[#0b1019] border-l border-white/10 p-1.5 flex flex-col justify-between gap-1.5">
          <div class="space-y-1 text-center">
            <div class="px-1.5 py-1 rounded-xl bg-[#131c2b] border border-white/10">
              <div class="text-[10px] font-black text-[#facc15]">RONDA ${G.round}</div>
              <div class="text-[9px] font-bold ${G.attackToken === 'player' ? 'text-emerald-300' : 'text-rose-300'}">
                ${G.attackToken === 'player' ? '⚔ Tu Ficha Ataque' : '🛡 Ficha Ataque IA'}
              </div>
            </div>
            <div class="px-1.5 py-1 rounded-lg text-[9.5px] font-black ${G.priority === 'player' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40' : 'bg-white/5 text-slate-400'}">
              ${G.priority === 'player' ? '● TU PRIORIDAD' : '⏳ Pensando IA...'}
            </div>
            <div class="flex gap-1">
              <button type="button" onclick="TCGArena.toggleLog()" class="flex-1 h-7 rounded-lg bg-white/10 text-[10px] font-bold text-slate-200">📜 Log</button>
              <button type="button" onclick="TCGArena.exitMatch()" class="h-7 px-2 rounded-lg bg-rose-500/20 text-[10px] font-bold text-rose-300">🏳</button>
            </div>
          </div>

          <div class="space-y-1.5">
            ${renderMainActionButtons(G)}
          </div>

          <button type="button" onclick="TCGArena.toggleHand()"
                  class="h-10 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 border ${
                    ui.handOpen ? 'bg-[#facc15] text-black border-[#facc15]' : 'bg-[#152033] text-white border-sky-400/50'
                  }">
            <i class="fa-solid fa-hand-sparkles"></i><span>Mano (${P.hand.length})</span>
          </button>
        </aside>

        ${ui.handOpen && G.phase !== 'mulligan' ? renderHandDrawer(G) : ''}
        ${G.phase === 'mulligan' ? renderMulliganModal(G) : ''}
        ${G.phase === 'discover' ? renderDiscoverModal(G) : ''}
        ${ui.inspectInfo ? renderInspectOverlay(G) : ''}
        ${ui.graveyardSide ? renderGraveyardModal(G) : ''}
        ${ui.showLog ? renderLogModal(G) : ''}
        ${G.phase === 'gameover' ? renderGameOverModal(G) : ''}
      </div>
    `;
  }

  function renderSideHudBox(G, S, isAi) {
    const E = window.TCGEngine;
    const cz = S.commandZone;
    const cmdCard = cz ? G.cardMap.get(cz.cardId) : null;
    const cmdCost = cz ? E.getCommanderCost(G, S.side) : 0;

    const segs = Array.from({ length: 8 }, (_, i) =>
      `<span class="h-1.5 flex-1 rounded ${i < S.shieldCharge ? 'bg-sky-400' : 'bg-white/15'}"></span>`
    ).join('');

    return `
      <div class="p-1.5 rounded-xl bg-[#121a28] border ${isAi ? 'border-rose-400/25' : 'border-emerald-400/30'} space-y-1">
        <div class="flex items-center justify-between">
          <span class="text-[9.5px] font-black ${isAi ? 'text-rose-300' : 'text-emerald-300'}">${isAi ? 'IA RIVAL' : 'TU NEXO'}</span>
          <span class="px-1.5 py-0.2 rounded bg-rose-500/25 text-white text-xs font-black">${S.hp}/${S.maxHp}♥</span>
        </div>

        <div class="space-y-0.5">
          <div class="flex items-center justify-between text-[8.5px] text-slate-400">
            <span>Escudos: <strong class="text-sky-300">${S.shieldsLeft}/3🛡</strong></span>
            <span>${S.shieldCharge}/8</span>
          </div>
          <div class="flex gap-0.5">${segs}</div>
        </div>

        <div class="flex items-center justify-between bg-[#090d14] px-1.5 py-1 rounded-lg">
          <span class="text-[10px] font-black text-sky-300">💎 ${S.mana}/${S.maxMana}</span>
          <span class="text-[9.5px] font-black text-purple-300" title="Spell Mana">+${S.spellMana}✦</span>
        </div>

        <div class="flex items-center justify-between gap-1 text-[9px] text-slate-300">
          <span>📚 ${S.deck.length}${isAi ? ` · 🃏${S.hand.length}` : ''}</span>
          <button type="button" onclick="TCGArena.openGraveyard('${S.side}')"
                  class="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[9px] font-bold text-slate-200">
            ⚰ ${S.graveyard.length}
          </button>
        </div>

        ${cz && cmdCard ? `
          <div class="p-1 rounded-lg bg-amber-500/15 border ${ui.castingCommander && !isAi ? 'border-amber-300' : 'border-amber-400/30'} space-y-1">
            <div class="text-[8.5px] font-black text-amber-300 truncate">👑 ${esc(cmdCard.name)}</div>
            ${cz.inZone ? (isAi ? `<div class="text-[8px] text-amber-100">En Trono (${cmdCost}💎)</div>` : `
              <div class="flex gap-1">
                <button type="button" onclick="TCGArena.toggleCommanderCast()"
                        class="flex-1 py-0.5 rounded bg-amber-400 text-black text-[8.5px] font-black">
                  Bajar (${cmdCost}💎)
                </button>
                ${(cmdCard.commanderBlocks || []).some(b => b.trigger === 'cmd_order') ? `
                  <button type="button" onclick="TCGArena.triggerCmdOrder()"
                          class="px-1.5 py-0.5 rounded bg-sky-400 text-black text-[8.5px] font-black"
                          ${cz.orderCooldownLeft > 0 ? 'disabled' : ''}>
                    ⚡${cz.orderCooldownLeft > 0 ? `${cz.orderCooldownLeft}R` : ''}
                  </button>` : ''}
              </div>
            `) : `<div class="text-[8px] text-emerald-300 font-bold">En Campo</div>`}
          </div>` : ''}
      </div>
    `;
  }

  function renderSingleLane(G, ln, placingCard, spellNeed) {
    const E = window.TCGEngine;
    const laneTheme = ln.kind === 'air'
      ? { border: 'border-sky-400/35', bg: 'bg-sky-950/20', icon: 'fa-feather-pointed', col: 'text-sky-300' }
      : ln.kind === 'water'
      ? { border: 'border-teal-400/35', bg: 'bg-teal-950/20', icon: 'fa-water', col: 'text-teal-300' }
      : { border: 'border-white/10', bg: 'bg-[#101724]', icon: 'fa-mountain-sun', col: 'text-slate-300' };

    let validDrop = false;
    if (G.priority === 'player' && placingCard) {
      if (['unit', 'champion', 'mecha', 'terrain', 'equipment'].includes(placingCard.type)) {
        validDrop = E.canCardEnterLane(placingCard, ln, ln.units.player, G);
      } else if (spellNeed === 'enemy_unit') {
        validDrop = Boolean(ln.units.ai);
      } else if (spellNeed === 'ally_unit') {
        validDrop = Boolean(ln.units.player);
      } else if (spellNeed === 'any_lane') {
        validDrop = true;
      }
    }

    const tCard = ln.terrain ? G.cardMap.get(ln.terrain.cardId) : null;
    const combatPair = G.combat?.pairs.find(p => p.atkLane === ln.index);

    return `
      <div onclick="TCGArena.onLaneTap(${ln.index})"
           class="rounded-xl border ${validDrop ? 'border-emerald-400 ring-2 ring-emerald-400/40 cursor-pointer' : laneTheme.border} ${laneTheme.bg} p-1 flex flex-col justify-between h-full overflow-hidden">

        <div class="flex items-center justify-between px-1 py-0.5 rounded bg-black/40 text-[8.5px] font-black ${laneTheme.col}">
          <span class="truncate"><i class="fa-solid ${laneTheme.icon} mr-0.5"></i>${esc(ln.label)}</span>
          ${tCard ? `
            <button type="button" onclick="event.stopPropagation(); TCGArena.inspectRawCard('${tCard.id}')"
                    class="px-1 rounded bg-emerald-500/25 text-emerald-200 text-[8px] truncate max-w-[54px]">
              ⛰${esc(tCard.name)}
            </button>` : ''}
        </div>

        <div class="flex-1 flex items-center justify-center py-0.5">
          ${ln.units.ai ? renderBoardUnitTile(G, ln.units.ai, ln.index, true) : `<span class="text-[9px] text-white/10">Vacío</span>`}
        </div>

        <div class="h-4 flex items-center justify-center">
          ${combatPair ? `
            <span class="px-1.5 py-0.2 rounded bg-rose-500/30 border border-rose-400/50 text-[8px] font-black text-rose-200">
              ⚔ ${combatPair.blockerLane !== null ? `Bloq C.${combatPair.blockerLane + 1}` : 'Directo'}
            </span>` : `<div class="w-8 h-[1px] bg-white/10"></div>`}
        </div>

        <div class="flex-1 flex items-center justify-center py-0.5">
          ${ln.units.player ? renderBoardUnitTile(G, ln.units.player, ln.index, false)
            : validDrop ? `<span class="text-[9.5px] font-black text-emerald-300 animate-pulse">+ Colocar</span>`
            : `<span class="text-[9px] text-white/10">Vacío</span>`}
        </div>
      </div>
    `;
  }

  function renderBoardUnitTile(G, u, laneIdx, isEnemy) {
    const S = window.TCGSchema;
    const E = window.TCGEngine;
    const eff = E.getUnitEffective(G, u, laneIdx);
    const clr = S.byId(S.COLORS, eff.baseCard.color) || S.COLORS[0];

    const isSelectedAtk = !isEnemy && ui.attackMode && ui.selectedAttackers[laneIdx];
    const isSelectedBlk = !isEnemy && G.phase === 'combat_block' && ui.selectedBlockerLane === laneIdx;
    const canBlockTarget = isEnemy && G.phase === 'combat_block' && G.combat?.attackerSide === 'ai' &&
      G.combat.pairs.some(p => p.atkLane === laneIdx) &&
      (ui.selectedBlockerLane === null || E.canUnitBlockPair(G, 'player', laneIdx, ui.selectedBlockerLane));

    return `
      <div onclick="event.stopPropagation(); TCGArena.onUnitTap('${u.owner}', ${laneIdx})"
           class="w-full h-full max-h-[126px] rounded-xl bg-[#0d131f] border-2 overflow-hidden flex flex-col justify-between cursor-pointer relative ${
             isSelectedAtk ? 'border-amber-400 ring-2 ring-amber-400/50'
             : isSelectedBlk || canBlockTarget ? 'border-sky-400 ring-2 ring-sky-400/50'
             : u.exhausted ? 'opacity-65 border-white/15' : ''
           }" style="${!isSelectedAtk && !isSelectedBlk && !canBlockTarget ? `border-color:${clr.hex}` : ''}">

        <div class="px-1.5 py-0.5 bg-black/80 flex items-center justify-between gap-1">
          <span class="text-[9px] font-black text-white truncate">${esc(eff.face.name)}</span>
          ${eff.baseCard.type === 'champion' ? `<span class="text-[7.5px] font-black text-amber-300">Nv${u.levelIdx + 1}</span>` : ''}
        </div>

        <div class="flex-1 bg-[#070a10] relative overflow-hidden flex items-center justify-center">
          ${eff.face.image ? `<img src="${eff.face.image}" class="w-full h-full pointer-events-none" style="${S.imgFrameStyle(eff.face.imgFrame)}" />`
                           : `<i class="fa-solid fa-shield-halved text-lg opacity-30" style="color:${clr.hex}"></i>`}

          <div class="absolute top-0.5 left-0.5 flex flex-wrap gap-0.5">
            ${u.barrier ? `<span class="px-1 rounded bg-amber-400 text-black text-[7.5px] font-black">☀</span>` : ''}
            ${u.spellshield ? `<span class="px-1 rounded bg-purple-400 text-black text-[7.5px] font-black">🔮</span>` : ''}
            ${u.stunned ? `<span class="px-1 rounded bg-sky-400 text-black text-[7.5px] font-black">💫</span>` : ''}
            ${u.burnStacks > 0 ? `<span class="px-1 rounded bg-rose-500 text-white text-[7.5px] font-black">🔥${u.burnStacks}</span>` : ''}
            ${u.pilot ? `<span class="px-1 rounded bg-sky-500 text-black text-[7.5px] font-black">🤖</span>` : ''}
            ${u.equipment ? `<span class="px-1 rounded bg-orange-400 text-black text-[7.5px] font-black">⚔</span>` : ''}
          </div>
        </div>

        <div class="px-1.5 py-0.5 bg-black/90 flex items-center justify-between text-[10px] font-black">
          <span class="text-amber-300">${eff.atk}⚔</span>
          <div class="flex gap-0.5">
            ${eff.keywords.slice(0, 3).map(k => {
              const m = S.byId(S.KEYWORDS, k.id);
              return m ? `<i class="fa-solid ${m.icon} text-[8px]" style="color:${m.color}" title="${esc(m.label)}"></i>` : '';
            }).join('')}
          </div>
          <span class="${u.damage > 0 ? 'text-rose-400' : 'text-emerald-300'}">${eff.hp}♥</span>
        </div>
      </div>
    `;
  }

  function renderMainActionButtons(G) {
    const E = window.TCGEngine;
    if (G.priority !== 'player') {
      return `<button disabled class="w-full h-11 rounded-xl bg-white/5 text-slate-500 text-[10px] font-black">Turno Rival</button>`;
    }
    if (G.phase === 'combat_block') {
      return `<button type="button" onclick="TCGArena.passOrConfirm()"
                      class="w-full h-12 rounded-xl bg-sky-400 text-black text-[11px] font-black shadow-lg">
                🛡 Confirmar Bloqueo
              </button>`;
    }
    if (G.phase === 'stack_response') {
      return `<button type="button" onclick="TCGArena.passOrConfirm()"
                      class="w-full h-12 rounded-xl bg-purple-400 text-black text-[11px] font-black shadow-lg">
                ✦ Resolver Pila
              </button>`;
    }

    const canStartAtk = G.attackToken === 'player' && !G.attackUsedThisRound &&
      [0, 1, 2, 3, 4, 5].some(i => {
        const u = G.lanes[i].units.player;
        return u && !u.stunned && !u.exhausted && E.getUnitEffective(G, u, i).atk > 0;
      });

    if (ui.attackMode) {
      const cnt = Object.values(ui.selectedAttackers).filter(Boolean).length;
      return `
        <button type="button" onclick="TCGArena.confirmAttackers()"
                class="w-full h-11 rounded-xl bg-rose-500 text-white text-[11px] font-black shadow-lg">
          ⚔ ¡Atacar (${cnt})!
        </button>
        <button type="button" onclick="TCGArena.cancelSelection()"
                class="w-full h-7 rounded-lg bg-white/10 text-slate-200 text-[10px] font-bold">Cancelar</button>
      `;
    }

    return `
      ${canStartAtk ? `
        <button type="button" onclick="TCGArena.enterAttackMode()"
                class="w-full h-10 rounded-xl bg-amber-400 text-black text-[11px] font-black shadow">
          ⚔ Declarar Ataque
        </button>` : ''}
      <button type="button" onclick="TCGArena.passOrConfirm()"
              class="w-full h-10 rounded-xl bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 text-[11px] font-black">
        ${G.consecutivePasses === 1 ? 'Fin de Ronda ⏭' : 'Pasar Turno'}
      </button>
    `;
  }

  /* ------------------------------------------------------------------------
   * 4. CAJÓN DE MANO RETRÁCTIL Y MODALES ADAPTADOS A 16:9 HORIZONTAL
   * ------------------------------------------------------------------------ */
  function renderHandDrawer(G) {
    const S = window.TCGSchema;
    const E = window.TCGEngine;
    const P = G.sides.player;

    return `
      <div class="fixed bottom-1.5 right-[122px] left-[124px] z-30 bg-[#0d1421]/95 border-2 border-white/15 rounded-2xl p-2 shadow-2xl">
        <div class="flex items-center justify-between mb-1 px-1">
          <span class="text-[10px] font-black text-slate-300">Toca una carta para jugarla (o 🔍 para leerla completa)</span>
          <button type="button" onclick="TCGArena.toggleHand()" class="text-xs text-slate-400 px-1.5">▼ Ocultar</button>
        </div>
        <div class="flex items-center gap-2 overflow-x-auto pb-1">
          ${P.hand.length === 0 ? `<div class="text-xs text-slate-500 py-4 px-3">Sin cartas en la mano.</div>`
            : P.hand.map(h => {
              const c = E.resolveHandEntryCard(G, 'player', h);
              if (!c) return '';
              const cost = E.getEffectiveCardCost(G, 'player', h, c);
              const canPay = G.priority === 'player' && E.canAffordCard(G, 'player', cost, c.type);
              const clr = S.byId(S.COLORS, c.color) || S.COLORS[0];
              const active = ui.selectedHandUid === h.uid;
              return `
                <div onclick="TCGArena.selectHandCard('${h.uid}')"
                     class="w-[108px] flex-shrink-0 rounded-xl bg-[#131c2e] border-2 overflow-hidden cursor-pointer transition-transform ${
                       active ? 'border-[#facc15] -translate-y-1' : canPay ? 'border-sky-400/70' : 'border-white/10 opacity-65'
                     }">
                  <div class="px-1.5 py-0.5 bg-black/80 flex items-center justify-between">
                    <span class="w-4 h-4 rounded-full bg-sky-400 text-black text-[9.5px] font-black flex items-center justify-center">${cost}</span>
                    <span class="text-[9px] font-black text-white truncate flex-1 ml-1">${esc(c.name)}</span>
                  </div>
                  <div class="h-14 bg-[#080c14] relative overflow-hidden flex items-center justify-center">
                    ${c.image ? `<img src="${c.image}" class="w-full h-full pointer-events-none" style="${S.imgFrameStyle(c.imgFrame)}" />`
                              : `<span class="tcg-mana-pip ${clr.pipClass}">${clr.code}</span>`}
                    <button type="button" onclick="event.stopPropagation(); TCGArena.inspectHandEntry('${h.uid}')"
                            class="absolute top-0.5 right-0.5 w-5 h-5 rounded bg-black/80 text-white text-[9px]">🔍</button>
                  </div>
                  <div class="px-1.5 py-0.5 bg-black/90 flex items-center justify-between text-[9px] font-black">
                    ${['champion', 'unit', 'mecha', 'equipment'].includes(c.type)
                      ? `<span class="text-amber-300">${c.atk}⚔</span><span class="text-rose-300">${c.hp}♥</span>`
                      : `<span class="text-purple-300 truncate">${esc(c._championSpellFrom ? 'Insignia' : c.type)}</span>`}
                  </div>
                </div>`;
            }).join('')}
        </div>
      </div>
    `;
  }

  /* Mulligan Compacto: Botón de arranque SIEMPRE visible arriba en 16:9 */
  function renderMulliganModal(G) {
    const P = G.sides.player;
    return `
      <div class="fixed inset-0 z-50 bg-black/90 flex flex-col justify-between p-2.5 overflow-y-auto">
        <div class="flex flex-wrap items-center justify-between gap-2 bg-[#111824] px-3 py-2 rounded-2xl border border-white/15 flex-shrink-0">
          <div>
            <h2 class="text-xs font-black text-white">Mano Inicial — Mulligan (5 Cartas)</h2>
            <p class="text-[10px] text-slate-400">Toca las que quieras cambiar y pulsa Empezar Ronda 1.</p>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" onclick="TCGArena.exitMatch()"
                    class="h-9 px-3 rounded-xl bg-white/10 text-slate-300 text-xs font-bold">Salir</button>
            <button type="button" onclick="TCGArena.confirmMulligan()"
                    class="h-9 px-4 rounded-xl bg-[#facc15] text-black text-xs font-black shadow-lg">
              ✓ Empezar Ronda 1
            </button>
          </div>
        </div>

        <div class="flex-1 flex items-center justify-start sm:justify-center gap-2 overflow-x-auto py-2 px-1">
          ${P.hand.map((h, idx) => {
            const c = G.cardMap.get(h.cardId);
            const marked = Boolean(P.mulliganMarks[idx]);
            return `
              <div onclick="TCGArena.toggleMulligan(${idx})"
                   class="cursor-pointer relative flex-shrink-0 w-[154px] h-[238px] overflow-hidden rounded-2xl">
                <div class="origin-top-left scale-[0.78] pointer-events-none">
                  ${window.TCGCardView.render(c)}
                </div>
                ${marked ? `<div class="absolute inset-0 bg-rose-950/80 rounded-2xl border-2 border-rose-400 flex items-center justify-center text-xs font-black text-rose-200">↻ CAMBIAR</div>` : ''}
              </div>`;
          }).join('')}
        </div>
      </div>
    `;
  }

  function renderDiscoverModal(G) {
    const opts = G.pendingDiscover?.options || [];
    return `
      <div class="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-3 gap-2 overflow-y-auto">
        <div class="text-xs font-black text-amber-300 flex-shrink-0">🔍 Descubrir: Toca 1 carta para añadirla a tu mano</div>
        <div class="flex items-center gap-3 overflow-x-auto max-w-full py-1">
          ${opts.map(cid => `
            <div onclick="TCGArena.pickDiscover('${cid}')"
                 class="cursor-pointer flex-shrink-0 w-[158px] h-[242px] overflow-hidden rounded-2xl">
              <div class="origin-top-left scale-[0.8] pointer-events-none">
                ${window.TCGCardView.render(G.cardMap.get(cid))}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function renderInspectOverlay(G) {
    const { card, unit, laneIdx } = ui.inspectInfo;
    if (!card) return '';
    const canTap = unit && unit.owner === 'player' && G.priority === 'player' && G.phase === 'main' && !unit.exhausted && !unit.stunned && !unit.silenced &&
      window.TCGEngine.getUnitEffective(G, unit, laneIdx).blocks.some(b => b.trigger === 'activate_tap');
    const rule = unit && card.type === 'champion' ? card.levels?.[unit.levelIdx]?.levelUpRule : null;
    const canAwaken = unit && unit.owner === 'player' && G.priority === 'player' && G.phase === 'main' && rule?.templateId === 'awaken_mana';

    return `
      <div onclick="TCGArena.closeInspect()" class="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-3 overflow-y-auto">
        <div onclick="event.stopPropagation()" class="bg-[#111824] border border-white/20 rounded-2xl p-3 flex items-center gap-3 max-h-full">
          <div class="w-[162px] h-[246px] overflow-hidden flex-shrink-0">
            <div class="origin-top-left scale-[0.82] pointer-events-none">
              ${window.TCGCardView.render(card, { levelIndex: unit?.levelIdx || 0 })}
            </div>
          </div>
          <div class="space-y-2 max-w-[200px] text-xs">
            ${unit?.pilot ? `<div class="p-2 rounded-xl bg-sky-500/15 border border-sky-400/30 text-sky-200">🤖 Piloto: <strong>${esc(window.TCGEngine.getUnitActiveFace(G, unit.pilot)?.name)}</strong></div>` : ''}
            ${unit?.equipment ? `<div class="p-2 rounded-xl bg-orange-500/15 border border-orange-400/30 text-orange-200">⚔ Equipo: <strong>${esc(G.cardMap.get(unit.equipment.cardId)?.name)}</strong></div>` : ''}
            ${canTap ? `<button type="button" onclick="TCGArena.useUnitTap(${laneIdx})" class="w-full h-9 rounded-xl bg-[#facc15] text-black font-black">⚡ Activar Habilidad</button>` : ''}
            ${canAwaken ? `<button type="button" onclick="TCGArena.useAwaken(${laneIdx})" class="w-full h-9 rounded-xl bg-amber-400 text-black font-black">▲ Despertar (${rule.goal}💎)</button>` : ''}
            <button type="button" onclick="TCGArena.closeInspect()" class="w-full h-8 rounded-xl bg-white/15 text-white font-bold">Cerrar</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderGraveyardModal(G) {
    const S = G.sides[ui.graveyardSide];
    return `
      <div onclick="TCGArena.closeGraveyard()" class="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-3 overflow-y-auto">
        <div onclick="event.stopPropagation()" class="bg-[#111824] border border-white/20 rounded-2xl p-3.5 w-full max-w-2xl space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-black text-white">⚰ Cementerio (${ui.graveyardSide === 'player' ? 'Tuyo' : 'IA'} — ${S.graveyard.length} cartas)</span>
            <button type="button" onclick="TCGArena.closeGraveyard()" class="px-2.5 py-1 rounded-lg bg-white/10 text-xs text-white">Cerrar</button>
          </div>
          <div class="flex gap-2 overflow-x-auto py-1">
            ${S.graveyard.length === 0 ? `<p class="text-xs text-slate-400 py-6">El cementerio está vacío.</p>`
              : S.graveyard.map(g => `
                <div class="flex-shrink-0 w-[154px] h-[238px] overflow-hidden">
                  <div class="origin-top-left scale-[0.78] pointer-events-none">${window.TCGCardView.render(G.cardMap.get(g.cardId))}</div>
                </div>`).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function renderLogModal(G) {
    return `
      <div onclick="TCGArena.toggleLog()" class="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
        <div onclick="event.stopPropagation()" class="bg-[#111824] border border-white/20 rounded-2xl p-4 w-full max-w-lg space-y-2">
          <div class="flex justify-between items-center"><span class="text-xs font-black text-white">📜 Registro de Combate</span><button onclick="TCGArena.toggleLog()" class="text-xs text-slate-300">✕</button></div>
          <div class="max-h-56 overflow-y-auto space-y-1 text-[11px] text-slate-200">
            ${G.log.map(l => `<div class="py-0.5 border-b border-white/5"><span class="text-slate-500">[R${l.round}]</span> ${esc(l.text)}</div>`).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function renderGameOverModal(G) {
    const won = G.winner === 'player';
    return `
      <div class="fixed inset-0 z-50 bg-black/85 flex flex-col items-center justify-center p-6 text-center gap-3">
        <div class="text-2xl font-black ${won ? 'text-[#facc15]' : 'text-rose-400'}">${won ? '🏆 ¡VICTORIA!' : '💀 DERROTA'}</div>
        <p class="text-xs text-slate-300">${esc(G.winReason)}</p>
        <button type="button" onclick="TCGArena.exitMatch()" class="h-10 px-6 rounded-xl bg-[#facc15] text-black text-xs font-black">Volver a la Sala de Duelo</button>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
   * 5. CONTROLADORES DE INTERACCIÓN TÁCTIL Y API PÚBLICA
   * ------------------------------------------------------------------------ */
  window.TCGArena = {
    render: renderArena,

    launchExternalMatch(matchState) {
      clearSelection();
      ui.match = matchState;
      ui.handOpen = true;
      window.TCGApp.switchView('duel');
      renderArena();
      scheduleAiIfNeeded();
    },

    setLobbyProp(k, v) { ui[k] = v; },

    startQuickTest(mode) {
      try {
        const status = getEngineStatus();
        if (!status.ready) {
          alert('Falta cargar archivo(s) JS: ' + status.missing.join(', '));
          return;
        }
        const allCards = window.TCGBridge.getState().cards || [];
        if (allCards.length === 0) {
          alert('Ve a La Forja y carga el ⚡ Pack Prueba o crea al menos 1 carta primero.');
          return;
        }
        const pBundle = buildQuickTestBundle(allCards, mode);
        const aBundle = buildQuickTestBundle(pBundle.matchCards, mode);
        const match = window.TCGEngine.createMatch({
          allCards: aBundle.matchCards,
          playerDeck: pBundle.deck,
          aiDeck: aBundle.deck,
          mode
        });
        this.launchExternalMatch(match);
      } catch (err) {
        alert('Error al iniciar Duelo Rápido: ' + err.message);
      }
    },

    startConfiguredDuel() {
      try {
        const status = getEngineStatus();
        if (!status.ready) {
          alert('Falta cargar archivo(s) JS: ' + status.missing.join(', '));
          return;
        }
        const state = window.TCGBridge.getState();
        const allCards = state.cards || [];
        if (allCards.length === 0) {
          alert('Primero crea cartas o carga el ⚡ Pack Prueba en La Forja.');
          return;
        }
        const pSaved = (state.decks || []).find(d => d.id === ui.playerDeckId);
        const mode = pSaved?.mode || 'classic';
        const fallbackBundle = buildQuickTestBundle(allCards, mode);

        // Si el mazo guardado tiene menos de 10 cartas (en armado), avisa antes de entrar
        if (pSaved) {
          const total = (pSaved.cards || []).reduce((acc, e) => acc + (Number(e.qty) || 0), 0);
          if (total < 10) {
            alert(`El mazo "${pSaved.name}" tiene solo ${total} cartas. Añade más cartas en Mazos o elige "Auto-Mazo de Prueba".`);
            return;
          }
        }

        const pDeck = pSaved || fallbackBundle.deck;
        const aSaved = (state.decks || []).find(d => d.id === ui.aiDeckId);
        const aDeck = aSaved || buildQuickTestBundle(fallbackBundle.matchCards, mode).deck;

        const match = window.TCGEngine.createMatch({
          allCards: fallbackBundle.matchCards,
          playerDeck: pDeck,
          aiDeck: aDeck,
          mode
        });
        this.launchExternalMatch(match);
      } catch (err) {
        alert('Error al iniciar la Arena: ' + err.message);
      }
    },

    exitMatch() {
      clearTimeout(ui.aiTimer);
      ui.match = null;
      clearSelection();
      renderArena();
    },

    toggleHand() { ui.handOpen = !ui.handOpen; renderArena(); },
    toggleLog()  { ui.showLog = !ui.showLog; renderArena(); },
    openGraveyard(sd) { ui.graveyardSide = sd; renderArena(); },
    closeGraveyard()  { ui.graveyardSide = ''; renderArena(); },
    closeInspect()    { ui.inspectInfo = null; renderArena(); },
    cancelSelection() { clearSelection(); renderArena(); },

    toggleMulligan(idx) { window.TCGEngine.toggleMulliganIndex(ui.match, idx); renderArena(); },
    confirmMulligan() {
      try {
        window.TCGEngine.confirmMulligan(ui.match);
        renderArena();
        scheduleAiIfNeeded();
      } catch (err) {
        alert('Error al confirmar Mulligan: ' + err.message);
      }
    },
    pickDiscover(cid) { window.TCGEngine.pickDiscoverOption(ui.match, cid); renderArena(); scheduleAiIfNeeded(); },

    selectHandCard(hUid) {
      if (ui.selectedHandUid === hUid) { clearSelection(); renderArena(); return; }
      clearSelection();
      ui.selectedHandUid = hUid;
      ui.handOpen = false;
      renderArena();
    },

    toggleCommanderCast() {
      const next = !ui.castingCommander;
      clearSelection();
      ui.castingCommander = next;
      ui.handOpen = false;
      renderArena();
    },

    triggerCmdOrder() {
      const res = window.TCGEngine.useCommanderOrder(ui.match, 'player', { laneIdx: 1 });
      if (!res.ok) showToast('No puedes usar la Orden ahora.');
      clearSelection();
      renderArena();
      scheduleAiIfNeeded();
    },

    castGlobalSelectedSpell() {
      if (!ui.selectedHandUid) return;
      const res = window.TCGEngine.playHandCard(ui.match, 'player', ui.selectedHandUid, { laneIdx: -1 });
      if (!res.ok) showToast(res.reason || 'Acción no válida');
      clearSelection();
      renderArena();
      scheduleAiIfNeeded();
    },

    onLaneTap(laneIdx) {
      const G = ui.match;
      const E = window.TCGEngine;
      if (!G) return;

      if (ui.castingCommander) {
        const res = E.castCommander(G, 'player', laneIdx);
        if (!res.ok) showToast('No puedes desplegar al Commander ahí.');
        clearSelection();
        renderArena();
        scheduleAiIfNeeded();
        return;
      }

      if (ui.selectedHandUid) {
        const res = E.playHandCard(G, 'player', ui.selectedHandUid, { laneIdx });
        if (!res.ok) showToast(res.reason || 'Objetivo o carril no válido');
        clearSelection();
        renderArena();
        scheduleAiIfNeeded();
      }
    },

    onUnitTap(owner, laneIdx) {
      const G = ui.match;
      const E = window.TCGEngine;
      if (!G) return;

      if (ui.selectedHandUid || ui.castingCommander) {
        this.onLaneTap(laneIdx);
        return;
      }

      if (ui.attackMode && owner === 'player') {
        const u = G.lanes[laneIdx].units.player;
        if (u && !u.stunned && !u.exhausted && E.getUnitEffective(G, u, laneIdx).atk > 0) {
          ui.selectedAttackers[laneIdx] = !ui.selectedAttackers[laneIdx];
          renderArena();
        }
        return;
      }

      if (G.phase === 'combat_block' && G.priority === 'player') {
        if (owner === 'player') {
          ui.selectedBlockerLane = (ui.selectedBlockerLane === laneIdx) ? null : laneIdx;
          renderArena();
          return;
        }
        if (owner === 'ai') {
          if (ui.selectedBlockerLane !== null) {
            if (!E.assignBlocker(G, 'player', laneIdx, ui.selectedBlockerLane)) {
              showToast('Ese defensor no puede bloquear este carril.');
            }
            ui.selectedBlockerLane = null;
          } else {
            E.assignBlocker(G, 'player', laneIdx, null);
          }
          renderArena();
          return;
        }
      }

      const u = G.lanes[laneIdx]?.units[owner];
      if (u) {
        ui.inspectInfo = { card: G.cardMap.get(u.baseCardId), unit: u, laneIdx };
        renderArena();
      }
    },

    inspectHandEntry(hUid) {
      const h = ui.match?.sides.player.hand.find(x => x.uid === hUid);
      if (!h) return;
      ui.inspectInfo = { card: window.TCGEngine.resolveHandEntryCard(ui.match, 'player', h), unit: null, laneIdx: -1 };
      renderArena();
    },

    inspectRawCard(cardId) {
      ui.inspectInfo = { card: ui.match?.cardMap.get(cardId), unit: null, laneIdx: -1 };
      renderArena();
    },

    useUnitTap(laneIdx) {
      ui.inspectInfo = null;
      window.TCGEngine.activateUnitTap(ui.match, 'player', laneIdx);
      renderArena();
      scheduleAiIfNeeded();
    },

    useAwaken(laneIdx) {
      ui.inspectInfo = null;
      window.TCGEngine.awakenChampionMana(ui.match, 'player', laneIdx);
      renderArena();
      scheduleAiIfNeeded();
    },

    enterAttackMode() {
      const G = ui.match;
      const E = window.TCGEngine;
      clearSelection();
      ui.attackMode = true;
      ui.handOpen = false;
      [0, 1, 2, 3, 4, 5].forEach(i => {
        const u = G.lanes[i].units.player;
        if (u && !u.stunned && !u.exhausted && E.getUnitEffective(G, u, i).atk > 0) {
          ui.selectedAttackers[i] = true;
        }
      });
      renderArena();
    },

    confirmAttackers() {
      const lanes = Object.keys(ui.selectedAttackers).filter(k => ui.selectedAttackers[k]).map(Number);
      const res = window.TCGEngine.declareAttack(ui.match, 'player', lanes);
      if (!res.ok) showToast(res.reason || 'Selecciona al menos 1 atacante');
      clearSelection();
      renderArena();
      scheduleAiIfNeeded();
    },

    passOrConfirm() {
      clearSelection();
      window.TCGEngine.passAction(ui.match, 'player');
      renderArena();
      scheduleAiIfNeeded();
    }
  };

  document.addEventListener('DOMContentLoaded', () => {
    if (window.TCGApp && !window.TCGApp._arenaHooked) {
      window.TCGApp._arenaHooked = true;
      const orig = window.TCGApp.switchView.bind(window.TCGApp);
      window.TCGApp.switchView = function (viewId) {
        orig(viewId);
        if (viewId === 'duel') renderArena();
      };
    }
  });
})();
