/* ==========================================================================
 * MÓDULO 4A — NÚCLEO DEL MOTOR DE PARTIDA, CARRILES 1-4-1, ESCUDOS Y LEVEL UP
 * Archivo: tcg/js/engine-core.js
 * ========================================================================== */
(function () {
  'use strict';

  const TCGEngine = (window.TCGEngine = window.TCGEngine || {});

  function uid(p) {
    return `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function opp(side) {
    return side === 'player' ? 'ai' : 'player';
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function logEvt(G, msg) {
    G.log.unshift({ id: uid('lg'), round: G.round, text: msg });
    if (G.log.length > 60) G.log.length = 60;
  }

  function matchesTagFilter(card, rawFilter) {
    const S = window.TCGSchema;
    const f = S.normKey(rawFilter);
    if (!f) return true;
    if (!card) return false;
    if (S.normKey(card.name).includes(f)) return true;
    if (S.normKey(card.franchiseName) === f) return true;
    if (S.normKey(card.color) === f) return true;
    return (card.codexTags || []).some(t => S.normKey(t) === f);
  }

  /* ------------------------------------------------------------------------
   * 1. CREACIÓN DEL ESTADO DE PARTIDA (CLÁSICO 25 HP / COMMANDER 40 HP)
   * ------------------------------------------------------------------------ */
  function createSideState(side, deckObj, cardMap, mode) {
    const maxHp = mode === 'commander' ? 40 : 25;
    const mainList = [];

    (deckObj.cards || []).forEach(({ cardId, qty }) => {
      const c = cardMap.get(cardId);
      if (!c) return;
      if (mode === 'commander' && deckObj.commanderId === cardId) return;
      const count = Math.min(3, Math.max(0, Number(qty) || 0));
      for (let i = 0; i < count; i++) {
        mainList.push({ uid: uid('hc'), cardId: c.id, costMod: 0, zeroCost: false });
      }
    });

    const emergIds = (deckObj.emergencyTechIds || []).filter(id => cardMap.has(id));
    const cmdCard = mode === 'commander' && deckObj.commanderId ? cardMap.get(deckObj.commanderId) : null;

    return {
      side,
      deckName: deckObj.name || (side === 'player' ? 'Tu Mazo' : 'Mazo IA'),
      hp: maxHp,
      maxHp,
      mana: 0,
      maxMana: 0,
      spellMana: 0,
      shieldCharge: 0, // Barra de 8 segmentos (PvZ Heroes)
      shieldsLeft: 3,
      emergencyPool: shuffle(emergIds),
      deck: shuffle(mainList),
      hand: [],
      graveyard: [],
      mulliganMarks: {},
      commandZone: cmdCard ? {
        cardId: cmdCard.id,
        inZone: true,
        timesCast: 0,
        savedLevelIdx: 0,
        orderCooldownLeft: 0,
        allyDiedUsedThisRound: false
      } : null,
      stats: {
        cardsPlayedTags: [], // guarda referencias de Hechizos/Armas/Terrenos jugados
        unitsSummonedTags: [],
        afflictionsDone: 0,
        healedOrDrained: 0
      }
    };
  }

  function createMatch(opts) {
    const allCards = opts.allCards || window.TCGBridge.getState().cards || [];
    const cardMap = new Map(allCards.map(c => [c.id, clone(c)]));

    // Hechizo comodín automático para copias repetidas de Campeón sin Hechizo Insignia propio
    const fallbackSig = window.TCGSchema.createBlankCard('spell');
    Object.assign(fallbackSig, {
      id: '__champ_impulse__',
      name: 'Impulso de Campeón',
      color: 'yellow',
      cost: 2,
      spellSpeed: 'burst',
      blocks: [Object.assign(window.TCGSchema.createLegoBlock('spell_resolve'), {
        action: 'buff_stats', target: 'chosen_ally', atkMod: 2, hpMod: 2, duration: 'round'
      })]
    });
    cardMap.set(fallbackSig.id, fallbackSig);

    const mode = opts.mode || opts.playerDeck?.mode || 'classic';
    const firstSide = Math.random() < 0.5 ? 'player' : 'ai';

    const lanes = [
      { index: 0, kind: 'air',   label: 'Aéreo',    terrain: null, units: { player: null, ai: null } },
      { index: 1, kind: 'land',  label: 'Tierra 1', terrain: null, units: { player: null, ai: null } },
      { index: 2, kind: 'land',  label: 'Tierra 2', terrain: null, units: { player: null, ai: null } },
      { index: 3, kind: 'land',  label: 'Tierra 3', terrain: null, units: { player: null, ai: null } },
      { index: 4, kind: 'land',  label: 'Tierra 4', terrain: null, units: { player: null, ai: null } },
      { index: 5, kind: 'water', label: 'Acuático', terrain: null, units: { player: null, ai: null } }
    ];

    const G = {
      id: uid('match'),
      mode,
      aiProfile: opts.aiProfile || 'balanced',
      towerFloor: opts.towerFloor || null,
      round: 0,
      phase: 'mulligan', // 'mulligan' | 'main' | 'combat_block' | 'stack_response' | 'discover' | 'gameover'
      attackToken: firstSide,
      priority: firstSide,
      consecutivePasses: 0,
      attackUsedThisRound: false,
      winner: null,
      winReason: '',
      cardMap,
      lanes,
      stack: [],          // Pila central para hechizos Rápidos / Lentos
      combat: null,       // { attackerSide, pairs: [{ atkLane, blockerLane }] }
      pendingDiscover: null,
      globalStats: { unitsDied: 0, shieldsBroken: 0 },
      sides: {
        player: createSideState('player', opts.playerDeck, cardMap, mode),
        ai:     createSideState('ai', opts.aiDeck, cardMap, mode)
      },
      log: []
    };

    // Robar 5 cartas iniciales para el Mulligan
    drawCards(G, 'player', 5, true);
    drawCards(G, 'ai', 5, true);
    logEvt(G, `Duelo iniciado en Modo ${mode === 'commander' ? 'Commander (40 HP)' : 'Clásico (25 HP)'}.`);
    return G;
  }

  /* ------------------------------------------------------------------------
   * 2. ROBO, MULLIGAN DE 5 CARTAS, MANÁ + SPELL MANA Y REGLA CHAMPION SPELL
   * ------------------------------------------------------------------------ */
  function drawCards(G, side, count = 1, silent = false) {
    const S = G.sides[side];
    for (let i = 0; i < count; i++) {
      if (S.deck.length === 0) {
        if (!G.winner) {
          G.winner = opp(side);
          G.phase = 'gameover';
          G.winReason = `${side === 'player' ? 'Te quedaste' : 'La IA se quedó'} sin cartas en el mazo.`;
          logEvt(G, `⚑ Fin de partida: ${G.winReason}`);
        }
        return;
      }
      const drawn = S.deck.shift();
      if (S.hand.length < 10) {
        S.hand.push(drawn);
      } else if (!silent) {
        const c = G.cardMap.get(drawn.cardId);
        logEvt(G, `Mano llena (10): se quemó "${c?.name || 'Carta'}".`);
      }
    }
  }

  function toggleMulliganIndex(G, idx) {
    if (G.phase !== 'mulligan') return;
    const marks = G.sides.player.mulliganMarks;
    marks[idx] = !marks[idx];
  }

  function confirmMulligan(G) {
    if (G.phase !== 'mulligan') return;

    // 1. Mulligan del Jugador
    const P = G.sides.player;
    const toReplace = [];
    P.hand = P.hand.filter((h, idx) => {
      if (P.mulliganMarks[idx]) { toReplace.push(h); return false; }
      return true;
    });
    P.mulliganMarks = {};
    if (toReplace.length > 0) {
      drawCards(G, 'player', toReplace.length, true);
      P.deck = shuffle([...P.deck, ...toReplace]);
      logEvt(G, `Cambiaste ${toReplace.length} carta(s) en el Mulligan.`);
    }

    // 2. Mulligan automático de la IA (devuelve cartas de coste >= 5)
    const A = G.sides.ai;
    const aiRep = [];
    A.hand = A.hand.filter(h => {
      const c = G.cardMap.get(h.cardId);
      if ((c?.cost ?? 0) >= 5) { aiRep.push(h); return false; }
      return true;
    });
    if (aiRep.length > 0) {
      drawCards(G, 'ai', aiRep.length, true);
      A.deck = shuffle([...A.deck, ...aiRep]);
    }

    startNewRound(G, true);
  }

  function startNewRound(G, isFirstRound = false) {
    if (G.winner) return;
    if (!isFirstRound) {
      // Guardar hasta 3 gemas sobrantes como Spell Mana (estilo Runeterra)
      ['player', 'ai'].forEach(sd => {
        const S = G.sides[sd];
        S.spellMana = Math.min(3, S.spellMana + S.mana);
      });
      G.attackToken = opp(G.attackToken);
    }

    G.round += 1;
    G.phase = 'main';
    G.priority = G.attackToken;
    G.consecutivePasses = 0;
    G.attackUsedThisRound = false;

    ['player', 'ai'].forEach(sd => {
      const S = G.sides[sd];
      S.maxMana = Math.min(10, S.maxMana + 1);
      S.mana = S.maxMana;
      if (S.commandZone) {
        S.commandZone.allyDiedUsedThisRound = false;
        if (S.commandZone.orderCooldownLeft > 0) S.commandZone.orderCooldownLeft -= 1;
      }
      if (!isFirstRound) drawCards(G, sd, 1);

      // Limpiar estados temporales y reactivar botones Agotar [⚡]
      G.lanes.forEach(ln => {
        const u = ln.units[sd];
        if (!u) return;
        u.exhausted = false;
        u.stunned = false;
        u.tempAtk = 0;
        u.tempHp = 0;
        u.tempKeywords = [];
        if (u.silencedRound) { u.silenced = false; u.silencedRound = false; }
      });
    });

    logEvt(G, `── Ronda ${G.round} (Ficha de Ataque: ${G.attackToken === 'player' ? 'Jugador' : 'IA'}) ──`);

    if (typeof TCGEngine.fireRoundStartHooks === 'function') {
      TCGEngine.fireRoundStartHooks(G);
    }
    checkAllLevelUps(G);
  }

  /* Regla Champion Spell: si el Campeón ya está vivo en tu lado, la copia en mano actúa como su Hechizo Insignia */
  function resolveHandEntryCard(G, side, handEntry) {
    const base = G.cardMap.get(handEntry.cardId);
    if (!base) return null;
    if (base.type === 'champion') {
      const aliveOnSide = getSideUnits(G, side).some(u => u.baseCardId === base.id);
      if (aliveOnSide) {
        const sig = (base.signatureSpellId && G.cardMap.get(base.signatureSpellId)) || G.cardMap.get('__champ_impulse__');
        return Object.assign({}, sig, { _championSpellFrom: base.name, _originalChampId: base.id });
      }
    }
    return base;
  }

  function getEffectiveCardCost(G, side, handEntry, resolvedCard) {
    if (handEntry?.zeroCost || resolvedCard.type === 'emergency') return 0;
    return Math.max(0, (resolvedCard.cost ?? 0) + (handEntry?.costMod || 0));
  }

  function getCommanderCost(G, side) {
    const cz = G.sides[side].commandZone;
    if (!cz || !cz.inZone) return 99;
    const c = G.cardMap.get(cz.cardId);
    return Math.max(0, (c?.cost ?? 0) + cz.timesCast * 2);
  }

  function canAffordCard(G, side, cost, cardType) {
    const S = G.sides[side];
    const usesSpellMana = ['spell', 'equipment', 'emergency'].includes(cardType);
    const avail = S.mana + (usesSpellMana ? S.spellMana : 0);
    return avail >= cost;
  }

  function spendMana(G, side, cost, cardType) {
    const S = G.sides[side];
    let rem = Math.max(0, Number(cost) || 0);
    if (['spell', 'equipment', 'emergency'].includes(cardType) && S.spellMana > 0) {
      const fromSpell = Math.min(S.spellMana, rem);
      S.spellMana -= fromSpell;
      rem -= fromSpell;
    }
    S.mana = Math.max(0, S.mana - rem);
  }

  /* ------------------------------------------------------------------------
   * 3. UNIDADES EN MESA, ESTADÍSTICAS EFECTIVAS, PILOTAR Y CARRILES 1-4-1
   * ------------------------------------------------------------------------ */
  function createUnitInstance(G, side, card, opts = {}) {
    const isChamp = card.type === 'champion';
    const startLv = isChamp ? Math.min((card.levels?.length || 1) - 1, opts.levelIdx || 0) : 0;
    const lvData  = isChamp ? (card.levels?.[startLv] || card.levels?.[0]) : card;

    return {
      uid: uid('unt'),
      baseCardId: card.id,
      owner: side,
      isCommander: Boolean(opts.isCommander),
      levelIdx: startLv,
      permAtk: 0,
      permHp: 0,
      tempAtk: 0,
      tempHp: 0,
      damage: 0,
      permKeywords: [],
      tempKeywords: [],
      barrier: false,
      spellshield: false,
      stunned: false,
      silenced: false,
      silencedRound: false,
      exhausted: false,
      burnStacks: 0,
      pilot: null,        // Instancia de unidad piloto dentro de un Mecha
      equipment: null,    // Carta de Equipamiento adjunta
      capturedUnits: [],
      stats: { strikes: 0, attacks: 0, nexusStrikes: 0, kills: 0, damageDealt: 0, survivedHits: 0, devoured: 0 },
      seenStats: { cardsPlayed: 0, unitsSummoned: 0, afflictionsDone: 0, healedOrDrained: 0, unitsDied: 0, shieldsBroken: 0 },
      _initKeywordsApplied: false
    };
  }

  function getUnitActiveFace(G, unit) {
    const card = G.cardMap.get(unit.baseCardId);
    if (!card) return null;
    if (card.type === 'champion') {
      const lv = card.levels?.[unit.levelIdx] || card.levels?.[0];
      return Object.assign({}, card, lv, { type: 'champion', color: card.color, franchiseName: card.franchiseName, codexTags: card.codexTags });
    }
    return card;
  }

  function applyInitialShieldFlags(G, unit) {
    if (unit._initKeywordsApplied) return;
    unit._initKeywordsApplied = true;
    const face = getUnitActiveFace(G, unit);
    const kws = face?.keywords || [];
    if (kws.some(k => k.id === 'barrier')) unit.barrier = true;
    if (kws.some(k => k.id === 'spellshield')) unit.spellshield = true;
  }

  function getUnitEffective(G, unit, laneIdx = -1) {
    const face = getUnitActiveFace(G, unit);
    const baseCard = G.cardMap.get(unit.baseCardId);
    if (!face || !baseCard) return { atk: 0, maxHp: 1, hp: 1, keywords: [], armorVal: 0, blocks: [] };

    let atk = (face.atk ?? 0) + unit.permAtk + unit.tempAtk;
    let maxHp = Math.max(1, (face.hp ?? 1) + unit.permHp + unit.tempHp);
    const kwMap = new Map();

    const addKw = (k) => {
      if (!k || !k.id) return;
      const prev = kwMap.get(k.id);
      kwMap.set(k.id, { id: k.id, value: Math.max(prev?.value || 0, Number(k.value) || 1) });
    };

    if (!unit.silenced) {
      (face.keywords || []).forEach(addKw);
      unit.permKeywords.forEach(addKw);
      unit.tempKeywords.forEach(addKw);
    }

    if (baseCard.type === 'mecha' && unit.pilot && !unit.silenced) {
      atk += (baseCard.pilotBonusAtk ?? 2);
      maxHp += (baseCard.pilotBonusHp ?? 2);
    }

    const eq = unit.equipment ? G.cardMap.get(unit.equipment.cardId) : null;
    if (eq) {
      atk += (eq.atk ?? 0);
      maxHp += (eq.hp ?? 0);
      (eq.keywords || []).forEach(addKw);
    }

    // Auras continuas de Terreno en el carril, Mesa aliada y Trono Commander
    if (laneIdx >= 0 && G.lanes[laneIdx]?.terrain) {
      const tCard = G.cardMap.get(G.lanes[laneIdx].terrain.cardId);
      (tCard?.blocks || []).filter(b => b.trigger === 'aura_lane').forEach(b => {
        if (b.action === 'buff_stats') { atk += Number(b.atkMod || 0); maxHp += Number(b.hpMod || 0); }
        if (b.action === 'grant_keyword') addKw({ id: b.keywordId, value: 1 });
      });
    }

    // Aura desde el Trono Commander
    const cz = G.sides[unit.owner]?.commandZone;
    if (cz && cz.inZone) {
      const cmdCard = G.cardMap.get(cz.cardId);
      (cmdCard?.commanderBlocks || []).filter(b => b.trigger === 'cmd_passive').forEach(b => {
        if (b.target === 'synergy_allies' && !matchesUnitSynergy(cmdCard, baseCard)) return;
        if (b.action === 'buff_stats') { atk += Number(b.atkMod || 0); maxHp += Number(b.hpMod || 0); }
        if (b.action === 'grant_keyword') addKw({ id: b.keywordId, value: 1 });
      });
    }

    atk = Math.max(0, atk);
    maxHp = Math.max(1, maxHp);
    const hp = Math.max(0, maxHp - unit.damage);
    const armorVal = kwMap.get('armor')?.value || 0;
    const blocks = unit.silenced ? [] : [...(face.blocks || []), ...(eq?.blocks || [])];

    return { face, baseCard, atk, maxHp, hp, keywords: Array.from(kwMap.values()), kwMap, armorVal, blocks };
  }

  function unitHasKeyword(G, unit, kwId, laneIdx = -1) {
    if (kwId === 'barrier' && unit.barrier) return true;
    if (kwId === 'spellshield' && unit.spellshield) return true;
    return getUnitEffective(G, unit, laneIdx).kwMap.has(kwId);
  }

  function matchesUnitSynergy(srcCard, otherCard) {
    const S = window.TCGSchema;
    if (!srcCard || !otherCard) return false;
    if (srcCard.color !== 'neutral' && srcCard.color === otherCard.color) return true;
    if (srcCard.franchiseName && S.normKey(srcCard.franchiseName) === S.normKey(otherCard.franchiseName)) return true;
    const tagsA = (srcCard.codexTags || []).map(S.normKey);
    return (otherCard.codexTags || []).some(t => tagsA.includes(S.normKey(t)));
  }

  function canCardEnterLane(card, lane, existingAlly, G) {
    if (!card || !lane) return false;
    if (card.type === 'terrain') return lane.kind === 'land';
    if (card.type === 'equipment') return Boolean(existingAlly);

    const kws = card.type === 'champion' ? (card.levels?.[0]?.keywords || []) : (card.keywords || []);
    const hasFly = kws.some(k => k.id === 'flying');
    const hasAmp = kws.some(k => k.id === 'amphibious');

    if (lane.kind === 'air' && !hasFly) return false;
    if (lane.kind === 'water' && !hasAmp) return false;

    if (!existingAlly) return true;

    // Interacción Pilotar: Mecha sobre Aliado no-Mecha, o Aliado no-Mecha sobre Mecha vacío
    const existingCard = G?.cardMap.get(existingAlly.baseCardId);
    if (card.type === 'mecha' && existingCard?.type !== 'mecha') return true;
    if (existingCard?.type === 'mecha' && !existingAlly.pilot && ['unit', 'champion'].includes(card.type)) return true;
    return false;
  }

  function getSideUnits(G, side) {
    const list = [];
    G.lanes.forEach(ln => {
      if (ln.units[side]) list.push(Object.assign(ln.units[side], { _laneIdx: ln.index }));
    });
    return list;
  }

  /* ------------------------------------------------------------------------
   * 4. DAÑO A UNIDADES, MUERTE, EYECCIÓN DE PILOTO, RECICLAJE Y SÚPER-BLOQUEO
   * ------------------------------------------------------------------------ */
  function dealDamageToUnit(G, targetUnit, laneIdx, rawAmount, opts = {}) {
    if (!targetUnit || rawAmount <= 0) return { dealt: 0, killed: false };
    const eff = getUnitEffective(G, targetUnit, laneIdx);
    const piercing = Boolean(opts.piercing);
    const lethal   = Boolean(opts.lethal);

    // 1. Barrera (ignorada por Perforante)
    if (targetUnit.barrier && !piercing) {
      targetUnit.barrier = false;
      logEvt(G, `☀ Barrera de "${eff.face.name}" anuló el golpe.`);
      return { dealt: 0, killed: false };
    }

    // 2. Blindaje X (ignorado por Perforante)
    const reduction = piercing ? 0 : eff.armorVal;
    const finalDmg = Math.max(0, rawAmount - reduction);
    if (finalDmg === 0) return { dealt: 0, killed: false };

    targetUnit.damage += finalDmg;
    if (opts.attackerUnit) {
      opts.attackerUnit.stats.damageDealt += finalDmg;
    }

    const remainingHp = eff.maxHp - targetUnit.damage;
    const isDead = remainingHp <= 0 || (lethal && finalDmg > 0);

    if (isDead) {
      if (opts.attackerUnit) opts.attackerUnit.stats.kills += 1;
      killUnitInLane(G, targetUnit.owner, laneIdx, { piercingHit: piercing });
      return { dealt: finalDmg, killed: true };
    }

    targetUnit.stats.survivedHits += 1;
    if (typeof TCGEngine.fireUnitTrigger === 'function') {
      TCGEngine.fireUnitTrigger(G, targetUnit, laneIdx, 'on_survive');
    }
    return { dealt: finalDmg, killed: false };
  }

  function killUnitInLane(G, side, laneIdx, opts = {}) {
    const lane = G.lanes[laneIdx];
    const u = lane?.units[side];
    if (!u) return;

    const face = getUnitActiveFace(G, u);
    lane.units[side] = null;
    logEvt(G, `💀 "${face?.name || 'Unidad'}" fue destruida en ${lane.label}.`);

    // 1. Reciclar Equipamiento a la mano (estilo Legends of Runeterra)
    if (u.equipment) {
      const S = G.sides[side];
      if (S.hand.length < 10) {
        S.hand.push({ uid: uid('eqr'), cardId: u.equipment.cardId, costMod: 0, zeroCost: false });
      }
      u.equipment = null;
    }

    // 2. Disparar Último Aliento antes de abandonar el contexto
    if (!u.silenced && typeof TCGEngine.fireUnitTrigger === 'function') {
      TCGEngine.fireUnitTrigger(G, u, laneIdx, 'last_breath');
    }

    // 3. Liberar unidades Capturadas
    if (u.capturedUnits?.length) {
      u.capturedUnits.forEach(cap => {
        cap.damage = 0;
        const freeLn = G.lanes.find(l => !l.units[cap.owner] && canCardEnterLane(G.cardMap.get(cap.baseCardId), l, null, G));
        if (freeLn) freeLn.units[cap.owner] = cap;
      });
      u.capturedUnits = [];
    }

    // 4. Eyección de Emergencia si era un Mecha Pilotado
    if (u.pilot) {
      const pilot = u.pilot;
      u.pilot = null;
      lane.units[side] = pilot;
      logEvt(G, `⏏ Eyección: "${getUnitActiveFace(G, pilot)?.name}" cayó vivo en ${lane.label}.`);
      if (opts.piercingHit) {
        dealDamageToUnit(G, pilot, laneIdx, 2, { piercing: false });
      }
    }

    // 5. Destino: Zona de Mando (si es Commander, conservando Level Up) o Cementerio
    const S = G.sides[side];
    if (u.isCommander && S.commandZone) {
      S.commandZone.inZone = true;
      S.commandZone.savedLevelIdx = u.levelIdx;
      logEvt(G, `👑 "${face?.name}" regresó a la Zona de Mando (conserva Nv.${u.levelIdx + 1}).`);
    } else {
      S.graveyard.unshift({ uid: u.uid, cardId: u.baseCardId, name: face?.name || '' });
    }

    // 6. Contadores globales y Trono al morir aliado
    G.globalStats.unitsDied += 1;
    ['player', 'ai'].forEach(sd => {
      getSideUnits(G, sd).forEach(au => { au.seenStats.unitsDied += 1; });
    });
    if (typeof TCGEngine.fireCommanderAllyDied === 'function') {
      TCGEngine.fireCommanderAllyDied(G, side);
    }
    checkAllLevelUps(G);
  }

  /* Daño al Nexo con Medidor de Súper-Bloqueo de 8 segmentos (1, 2 o 3 al azar) */
  function dealDamageToNexus(G, targetSide, amount, attackerUnit = null) {
    if (G.winner || amount <= 0) return 0;
    const S = G.sides[targetSide];

    if (S.shieldsLeft > 0) {
      const roll = 1 + Math.floor(Math.random() * 3); // 1, 2 o 3 segmentos
      S.shieldCharge += roll;
      if (S.shieldCharge >= 8) {
        S.shieldCharge = 0;
        S.shieldsLeft -= 1;
        G.globalStats.shieldsBroken += 1;
        ['player', 'ai'].forEach(sd => {
          getSideUnits(G, sd).forEach(au => { au.seenStats.shieldsBroken += 1; });
        });

        if (S.emergencyPool.length > 0) {
          const idx = Math.floor(Math.random() * S.emergencyPool.length);
          const [emergId] = S.emergencyPool.splice(idx, 1);
          S.hand.push({ uid: uid('emg'), cardId: emergId, costMod: 0, zeroCost: true });
        }
        logEvt(G, `🛡 ¡SÚPER-BLOQUEO (${targetSide === 'player' ? 'Jugador' : 'IA'})! Golpe anulado y Técnica de Emergencia obtenida (Coste 0).`);
        checkAllLevelUps(G);
        return 0;
      }
    }

    S.hp = Math.max(0, S.hp - amount);
    if (attackerUnit) attackerUnit.stats.damageDealt += amount;

    if (S.hp <= 0) {
      G.winner = opp(targetSide);
      G.phase = 'gameover';
      G.winReason = `El Nexo de ${targetSide === 'player' ? 'Jugador' : 'la IA'} cayó a 0 HP.`;
      logEvt(G, `🏆 ¡Victoria para ${G.winner === 'player' ? 'Jugador' : 'la IA'}!`);
    }
    checkAllLevelUps(G);
    return amount;
  }

  function healNexus(G, side, amount) {
    if (amount <= 0) return 0;
    const S = G.sides[side];
    const before = S.hp;
    S.hp = Math.min(S.maxHp, S.hp + amount);
    const gained = Math.max(1, S.hp - before);
    S.stats.healedOrDrained += amount;
    getSideUnits(G, side).forEach(u => { u.seenStats.healedOrDrained += amount; });
    checkAllLevelUps(G);
    return gained;
  }

  /* ------------------------------------------------------------------------
   * 5. EVALUADOR COMPLETO DE LAS 24 PLANTILLAS DE LEVEL UP V2
   * ------------------------------------------------------------------------ */
  function evaluateChampionRule(G, side, unit, laneIdx, rule) {
    if (!rule || !rule.templateId || rule.templateId === 'awaken_mana') return false;
    const goal = Math.max(1, Number(rule.goal) || 1);
    const S = G.sides[side];
    const eff = getUnitEffective(G, unit, laneIdx);
    const allies = getSideUnits(G, side);
    const rst = Boolean(rule.resetOnDeath);

    switch (rule.templateId) {
      case 'strikes_dealt':     return unit.stats.strikes >= goal;
      case 'attacks_declared':  return unit.stats.attacks >= goal;
      case 'nexus_strikes':     return unit.stats.nexusStrikes >= goal;
      case 'direct_kills':      return unit.stats.kills >= goal;
      case 'damage_dealt':      return unit.stats.damageDealt >= goal;
      case 'damage_survived':   return unit.stats.survivedHits >= goal;
      case 'reach_atk':         return eff.atk >= goal;
      case 'reach_hp':          return eff.hp >= goal;
      case 'piloted_equipped':  return Boolean(unit.equipment || unit.pilot);
      case 'devour_allies':     return unit.stats.devoured >= goal;
      case 'board_presence':    return allies.filter(a => matchesTagFilter(G.cardMap.get(a.baseCardId), rule.filterTag)).length >= goal;
      case 'companion_present': return allies.some(a => a.uid !== unit.uid && matchesTagFilter(G.cardMap.get(a.baseCardId), rule.filterTag));
      case 'terrain_or_flank':  return laneIdx === 0 || laneIdx === 5 || Boolean(G.lanes[laneIdx]?.terrain);
      case 'graveyard_count':   return S.graveyard.length >= goal;
      case 'nexus_critical':    return S.hp <= goal;
      case 'empty_hand':        return S.hand.length === 0;
      case 'mana_or_round':     return G.round >= goal;
      case 'cards_played': {
        if (rst) return unit.seenStats.cardsPlayed >= goal;
        return S.stats.cardsPlayedTags.filter(c => matchesTagFilter(c, rule.filterTag)).length >= goal;
      }
      case 'units_summoned': {
        if (rst) return unit.seenStats.unitsSummoned >= goal;
        return S.stats.unitsSummonedTags.filter(c => matchesTagFilter(c, rule.filterTag)).length >= goal;
      }
      case 'afflictions_done':  return (rst ? unit.seenStats.afflictionsDone : S.stats.afflictionsDone) >= goal;
      case 'nexus_threshold':   return (rst ? unit.seenStats.healedOrDrained : S.stats.healedOrDrained) >= goal;
      case 'units_died':        return (rst ? unit.seenStats.unitsDied : G.globalStats.unitsDied) >= goal;
      case 'shields_broken':    return (rst ? unit.seenStats.shieldsBroken : G.globalStats.shieldsBroken) >= goal;
      default:                  return false;
    }
  }

  function levelUpUnit(G, unit, laneIdx) {
    const card = G.cardMap.get(unit.baseCardId);
    if (!card || card.type !== 'champion') return false;
    if (unit.levelIdx >= (card.levels?.length || 1) - 1) return false;

    unit.levelIdx += 1;
    unit._initKeywordsApplied = false;
    applyInitialShieldFlags(G, unit);
    if (unit.isCommander && G.sides[unit.owner]?.commandZone) {
      G.sides[unit.owner].commandZone.savedLevelIdx = unit.levelIdx;
    }
    const newFace = getUnitActiveFace(G, unit);
    logEvt(G, `✨ ¡SUBIDA DE NIVEL! "${newFace?.name}" ascendió a Nivel ${unit.levelIdx + 1}.`);
    return true;
  }

  function checkAllLevelUps(G) {
    if (G.winner) return;
    ['player', 'ai'].forEach(sd => {
      G.lanes.forEach(ln => {
        const u = ln.units[sd];
        if (!u || u.silenced) return;
        const card = G.cardMap.get(u.baseCardId);
        if (card?.type !== 'champion') return;
        const curLv = card.levels?.[u.levelIdx];
        if (curLv?.levelUpRule && evaluateChampionRule(G, sd, u, ln.index, curLv.levelUpRule)) {
          levelUpUnit(G, u, ln.index);
        }
      });
    });
  }

  Object.assign(TCGEngine, {
    uid, opp, shuffle, clone, logEvt, matchesTagFilter, matchesUnitSynergy,
    createMatch, drawCards, toggleMulliganIndex, confirmMulligan, startNewRound,
    resolveHandEntryCard, getEffectiveCardCost, getCommanderCost, canAffordCard, spendMana,
    createUnitInstance, getUnitActiveFace, applyInitialShieldFlags, getUnitEffective, unitHasKeyword,
    canCardEnterLane, getSideUnits, dealDamageToUnit, killUnitInLane, dealDamageToNexus, healNexus,
    evaluateChampionRule, levelUpUnit, checkAllLevelUps
  });
})();
