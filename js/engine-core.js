/* ==========================================================================
 * MÓDULO 4A (V4) — NÚCLEO DEL MOTOR + ENCHUFES UNIVERSALES DE PLUGINS (HOOKS)
 * Archivo: js/engine-core.js
 * ========================================================================== */
(function () {
  'use strict';

  const TCGEngine = (window.TCGEngine = window.TCGEngine || {});

  // Asegurar contenedor de hooks globales en TCGRegistry
  if (window.TCGRegistry) {
    window.TCGRegistry.engineHooks = window.TCGRegistry.engineHooks || [];
    window.TCGRegistry.registerGlobalHook = function (hookObj) {
      if (hookObj && typeof hookObj === 'object') this.engineHooks.push(hookObj);
    };
  }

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
    if (S.normKey(card.type) === f) return true;
    return (card.codexTags || []).some(t => S.normKey(t) === f);
  }

  /* Ejecutores de Enchufes (Hooks) para js/extensions.js */
  function runEngineHook(hookName, ...args) {
    const list = window.TCGRegistry?.engineHooks || [];
    for (let i = 0; i < list.length; i++) {
      if (typeof list[i][hookName] === 'function') {
        list[i][hookName](...args, TCGEngine);
      }
    }
  }

  function getRawUnitKeywords(G, unit) {
    if (!unit || unit.silenced) return [];
    const map = new Map();
    const put = (k) => {
      if (!k || !k.id) return;
      const prev = map.get(k.id);
      map.set(k.id, { id: k.id, value: Math.max(prev?.value || 0, Number(k.value) || 1) });
    };
    const face = getUnitActiveFace(G, unit);
    (face?.keywords || []).forEach(put);
    (unit.permKeywords || []).forEach(put);
    (unit.tempKeywords || []).forEach(put);
    if (unit.equipment) {
      const eqFace = getEquipmentActiveFace(G, unit.equipment);
      (eqFace?.keywords || []).forEach(put);
    }
    return Array.from(map.values());
  }

  function runUnitKeywordHooks(G, unit, laneIdx, hookName, ...extraArgs) {
    const results = [];
    if (!unit || unit.silenced) return results;
    const regHooks = window.TCGRegistry?.keywordHooks || {};
    const effKws = getUnitEffective(G, unit, laneIdx).keywords;
    for (let i = 0; i < effKws.length; i++) {
      const kw = effKws[i];
      const fn = regHooks[kw.id]?.[hookName];
      if (typeof fn === 'function') {
        results.push(fn(G, unit, laneIdx, kw.value || 1, ...extraArgs, TCGEngine));
      }
    }
    return results;
  }

  function getModifiedActionAmount(G, ctx, block, baseAmt) {
    let amt = Math.max(0, Number(baseAmt) || 0);
    const regHooks = window.TCGRegistry?.keywordHooks || {};
    if (ctx?.side) {
      getSideUnits(G, ctx.side).forEach(u => {
        if (u.silenced) return;
        const eff = getUnitEffective(G, u, u._laneIdx);
        eff.keywords.forEach(kw => {
          const fn = regHooks[kw.id]?.onModifyActionAmount;
          if (typeof fn === 'function') {
            amt = fn(G, ctx, block, amt, kw.value || 1, u, TCGEngine);
          }
        });
      });
    }
    return Math.max(0, amt);
  }

  function createSeenStats() {
    return { cardsPlayed: 0, unitsSummoned: 0, afflictionsDone: 0, healedOrDrained: 0, unitsDied: 0, shieldsBroken: 0 };
  }

  function createEquipmentInstance(cardId, levelIdx = 0, bearerUnit = null) {
    return {
      cardId,
      levelIdx: Math.max(0, Number(levelIdx) || 0),
      flags: {},
      baseStats: bearerUnit
        ? Object.assign({}, bearerUnit.stats)
        : { strikes: 0, attacks: 0, nexusStrikes: 0, kills: 0, damageDealt: 0, survivedHits: 0, devoured: 0 },
      seenStats: createSeenStats()
    };
  }

  function getEquipmentActiveFace(G, equipObj) {
    if (!equipObj) return null;
    const card = G.cardMap.get(equipObj.cardId);
    if (!card) return null;
    return window.TCGSchema.getCardLevelFace(card, equipObj.levelIdx || 0);
  }

  function createTerrainInstance(cardId, owner, levelIdx = 0) {
    return {
      cardId,
      owner,
      levelIdx: Math.max(0, Number(levelIdx) || 0),
      flags: {},
      seenStats: createSeenStats()
    };
  }

  function getTerrainActiveFace(G, terrainObj) {
    if (!terrainObj) return null;
    const card = G.cardMap.get(terrainObj.cardId);
    if (!card) return null;
    return window.TCGSchema.getCardLevelFace(card, terrainObj.levelIdx || 0);
  }

  function forEachSideSeenTarget(G, side, cb) {
    G.lanes.forEach(ln => {
      const u = ln.units[side];
      if (u) {
        cb(u.seenStats);
        if (u.pilot) cb(u.pilot.seenStats);
        if (u.equipment?.seenStats) cb(u.equipment.seenStats);
      }
      if (ln.terrain && ln.terrain.owner === side && ln.terrain.seenStats) {
        cb(ln.terrain.seenStats);
      }
    });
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
        mainList.push({ uid: uid('hc'), cardId: c.id, levelIdx: 0, costMod: 0, zeroCost: false });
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
      shieldCharge: 0,
      shieldsLeft: 3,
      emergencyPool: shuffle(emergIds),
      deck: shuffle(mainList),
      hand: [],
      graveyard: [],
      mulliganMarks: {},
      flags: {},
      commandZone: cmdCard ? {
        cardId: cmdCard.id,
        inZone: true,
        timesCast: 0,
        savedLevelIdx: 0,
        orderCooldownLeft: 0,
        allyDiedUsedThisRound: false
      } : null,
      stats: {
        cardsPlayedTags: [],
        unitsSummonedTags: [],
        afflictionsDone: 0,
        healedOrDrained: 0
      }
    };
  }

  function createMatch(opts) {
    const S = window.TCGSchema;
    const allCards = opts.allCards || window.TCGBridge.getState().cards || [];
    const cardMap = new Map(allCards.map(c => {
      const norm = S.normalizeCard(c);
      return [norm.id, norm];
    }));

    const fallbackSig = S.createBlankCard('spell');
    fallbackSig.id = '__champ_impulse__';
    fallbackSig.color = 'yellow';
    fallbackSig.cost = 2;
    fallbackSig.levels[0].name = 'Impulso de Campeón';
    fallbackSig.levels[0].spellSpeed = 'burst';
    fallbackSig.levels[0].blocks = [Object.assign(S.createLegoBlock('spell_resolve'), {
      action: 'buff_stats', target: 'chosen_ally', atkMod: 2, hpMod: 2, duration: 'round'
    })];
    cardMap.set(fallbackSig.id, S.normalizeCard(fallbackSig));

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
      phase: 'mulligan',
      attackToken: firstSide,
      priority: firstSide,
      consecutivePasses: 0,
      attackUsedThisRound: false,
      winner: null,
      winReason: '',
      cardMap,
      lanes,
      stack: [],
      combat: null,
      pendingDiscover: null,
      roundFlags: { player: {}, ai: {}, global: {} },
      globalStats: { unitsDied: 0, shieldsBroken: 0 },
      sides: {
        player: createSideState('player', opts.playerDeck, cardMap, mode),
        ai:     createSideState('ai', opts.aiDeck, cardMap, mode)
      },
      log: []
    };

    drawCards(G, 'player', 5, true);
    drawCards(G, 'ai', 5, true);
    logEvt(G, `Duelo iniciado en Modo ${mode === 'commander' ? 'Commander (40 HP)' : 'Clásico (25 HP)'}.`);
    return G;
  }

  /* ------------------------------------------------------------------------
   * 2. ROBO, MULLIGAN, MANÁ Y NIVEL DINÁMICO EN MANO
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
    G.roundFlags = { player: {}, ai: {}, global: {} };

    ['player', 'ai'].forEach(sd => {
      const S = G.sides[sd];
      S.maxMana = Math.min(10, S.maxMana + 1);
      S.mana = S.maxMana;
      if (S.commandZone) {
        S.commandZone.allyDiedUsedThisRound = false;
        if (S.commandZone.orderCooldownLeft > 0) S.commandZone.orderCooldownLeft -= 1;
      }
      if (!isFirstRound) drawCards(G, sd, 1);

      G.lanes.forEach(ln => {
        const u = ln.units[sd];
        if (!u) return;
        u.exhausted = false;
        u.stunned = false;
        u.frozen = false;
        u.tempAtk = 0;
        u.tempHp = 0;
        u.fixedStatsRound = null;
        u.tempKeywords = [];
        u.roundFlags = {};
        if (u.silencedRound) { u.silenced = false; u.silencedRound = false; }
      });
    });

    logEvt(G, `── Ronda ${G.round} (Ficha de Ataque: ${G.attackToken === 'player' ? 'Jugador' : 'IA'}) ──`);

    if (typeof TCGEngine.fireRoundStartHooks === 'function') {
      TCGEngine.fireRoundStartHooks(G);
    }
    runEngineHook('onRoundStart', G);
    checkAllLevelUps(G);
  }

  function getHandCardUnlockedLevel(G, side, baseCard, startLv = 0) {
    if (!baseCard || !Array.isArray(baseCard.levels) || baseCard.levels.length <= 1) return 0;
    let lv = Math.max(0, Math.min(baseCard.levels.length - 1, Number(startLv) || 0));
    if (baseCard.type === 'spell' || baseCard.type === 'emergency') {
      let guard = 0;
      while (lv < baseCard.levels.length - 1 && guard < 20) {
        guard++;
        const rule = baseCard.levels[lv]?.levelUpRule;
        if (!rule || rule.templateId === 'awaken_mana') break;
        if (evaluateLevelRule(G, side, null, -1, rule)) lv += 1;
        else break;
      }
    }
    return lv;
  }

  function resolveHandEntryCard(G, side, handEntry) {
    const S = window.TCGSchema;
    const base = G.cardMap.get(handEntry.cardId);
    if (!base) return null;
    if (base.type === 'champion') {
      const aliveOnSide = getSideUnits(G, side).some(u => u.baseCardId === base.id);
      if (aliveOnSide) {
        const sigBase = (base.signatureSpellId && G.cardMap.get(base.signatureSpellId)) || G.cardMap.get('__champ_impulse__');
        const sigLv = getHandCardUnlockedLevel(G, side, sigBase, 0);
        return Object.assign({}, S.getCardLevelFace(sigBase, sigLv), {
          _championSpellFrom: base.name,
          _originalChampId: base.id
        });
      }
    }
    const unlockedLv = getHandCardUnlockedLevel(G, side, base, handEntry.levelIdx || 0);
    return S.getCardLevelFace(base, unlockedLv);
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
   * 3. UNIDADES, EQUIPAMIENTOS Y CÁLCULO DE KEYWORDS + HOOKS MODULARES
   * ------------------------------------------------------------------------ */
  function createUnitInstance(G, side, card, opts = {}) {
    const base = G.cardMap.get(card.id) || card;
    const maxLv = Math.max(0, (base.levels?.length || 1) - 1);
    const startLv = Math.max(0, Math.min(maxLv, Number(opts.levelIdx) || 0));

    return {
      uid: uid('unt'),
      baseCardId: base.id,
      owner: side,
      isCommander: Boolean(opts.isCommander),
      levelIdx: startLv,
      enteredRound: G.round || 1,
      permAtk: 0,
      permHp: 0,
      tempAtk: 0,
      tempHp: 0,
      fixedStatsPerm: null,
      fixedStatsRound: null,
      damage: 0,
      armorBroken: 0,
      permKeywords: [],
      tempKeywords: [],
      barrier: false,
      spellshield: false,
      reflectShield: false,
      stealthBroken: false,
      immortalUsed: false,
      attuneUsed: false,
      stunned: false,
      frozen: false,
      silenced: false,
      silencedRound: false,
      exhausted: false,
      burnStacks: 0,
      returnControlSide: null,
      flags: {},      // Estado libre persistente para plugins (ej. bombDmg, incurable)
      roundFlags: {}, // Estado libre por ronda para plugins (ej. dodgedFirst, dieAtRoundEnd)
      pilot: null,
      equipment: null,
      capturedUnits: [],
      stats: { strikes: 0, attacks: 0, nexusStrikes: 0, kills: 0, damageDealt: 0, survivedHits: 0, devoured: 0 },
      seenStats: createSeenStats(),
      _initKeywordsApplied: false
    };
  }

  function getUnitActiveFace(G, unit) {
    const card = G.cardMap.get(unit?.baseCardId);
    if (!card) return null;
    return window.TCGSchema.getCardLevelFace(card, unit.levelIdx || 0);
  }

  function applyInitialShieldFlags(G, unit) {
    if (unit._initKeywordsApplied) return;
    unit._initKeywordsApplied = true;
    const face = getUnitActiveFace(G, unit);
    const kws = face?.keywords || [];
    if (kws.some(k => k.id === 'barrier')) unit.barrier = true;
    if (kws.some(k => k.id === 'spellshield')) unit.spellshield = true;
    if (kws.some(k => k.id === 'reflect')) unit.reflectShield = true;
    if (kws.some(k => k.id === 'attune') && !unit.attuneUsed) {
      unit.attuneUsed = true;
      const S = G.sides[unit.owner];
      if (S) {
        S.spellMana = Math.min(3, S.spellMana + 1);
        logEvt(G, `✦ Sintonía de "${face?.name}": +1 Spell Mana.`);
      }
    }
    const regHooks = window.TCGRegistry?.keywordHooks || {};
    kws.forEach(k => {
      if (typeof regHooks[k.id]?.onInit === 'function') {
        regHooks[k.id].onInit(G, unit, k.value || 1, TCGEngine);
      }
    });
  }

  function getUnitEffective(G, unit, laneIdx = -1) {
    const face = getUnitActiveFace(G, unit);
    const baseCard = G.cardMap.get(unit?.baseCardId);
    if (!face || !baseCard) return { atk: 0, maxHp: 1, hp: 1, keywords: [], kwMap: new Map(), armorVal: 0, blocks: [] };

    const baseAtk = unit.fixedStatsPerm ? unit.fixedStatsPerm.atk : (face.atk ?? 0);
    const baseHp  = unit.fixedStatsPerm ? unit.fixedStatsPerm.hp  : (face.hp ?? 1);

    let atk = unit.fixedStatsRound ? (unit.fixedStatsRound.atk + unit.tempAtk) : (baseAtk + unit.permAtk + unit.tempAtk);
    let maxHp = unit.fixedStatsRound ? (unit.fixedStatsRound.maxHp + unit.tempHp) : (baseHp + unit.permHp + unit.tempHp);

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

    if (baseCard.type === 'mecha' && unit.pilot && !unit.silenced && !unit.fixedStatsRound) {
      atk += (face.pilotBonusAtk ?? 2);
      maxHp += (face.pilotBonusHp ?? 2);
    }

    const eqFace = unit.equipment ? getEquipmentActiveFace(G, unit.equipment) : null;
    if (eqFace) {
      if (!unit.fixedStatsRound) {
        atk += (eqFace.atk ?? 0);
        maxHp += (eqFace.hp ?? 0);
      }
      if (!unit.silenced) (eqFace.keywords || []).forEach(addKw);
    }

    if (laneIdx >= 0 && G.lanes[laneIdx]?.terrain) {
      const tFace = getTerrainActiveFace(G, G.lanes[laneIdx].terrain);
      (tFace?.blocks || []).filter(b => b.trigger === 'aura_lane').forEach(b => {
        if (b.action === 'buff_stats' && !unit.fixedStatsRound) { atk += Number(b.atkMod || 0); maxHp += Number(b.hpMod || 0); }
        if (b.action === 'grant_keyword' && !unit.silenced) addKw({ id: b.keywordId, value: Number(b.amount) || 1 });
      });
    }

    const cz = G.sides[unit.owner]?.commandZone;
    if (cz && cz.inZone) {
      const cmdCard = G.cardMap.get(cz.cardId);
      (cmdCard?.commanderBlocks || []).filter(b => b.trigger === 'cmd_passive').forEach(b => {
        if (b.target === 'synergy_allies' && !matchesUnitSynergy(cmdCard, baseCard)) return;
        if (b.action === 'buff_stats' && !unit.fixedStatsRound) { atk += Number(b.atkMod || 0); maxHp += Number(b.hpMod || 0); }
        if (b.action === 'grant_keyword' && !unit.silenced) addKw({ id: b.keywordId, value: Number(b.amount) || 1 });
      });
    }

    if (unit.stealthBroken) kwMap.delete('stealth');
    if (unit.immortalUsed)  kwMap.delete('immortal');
    if (!unit.reflectShield) kwMap.delete('reflect');
    else if (!unit.silenced && !kwMap.has('reflect')) addKw({ id: 'reflect', value: 1 });

    if (!unit.silenced) {
      if (kwMap.has('rush') && unit.enteredRound === G.round) {
        atk += (kwMap.get('rush').value || 1);
      }
      if (kwMap.has('berserker') && unit.damage > 0) {
        atk += (kwMap.get('berserker').value || 1);
      }
    }

    // Enchufes de modificación de estadísticas propias y del enemigo enfrente (ej. Gravedad)
    const statsCtx = { atk, maxHp, kwMap, addKw };
    const regHooks = window.TCGRegistry?.keywordHooks || {};
    if (!unit.silenced) {
      Array.from(kwMap.values()).forEach(kw => {
        if (typeof regHooks[kw.id]?.onModifyStats === 'function') {
          regHooks[kw.id].onModifyStats(G, unit, laneIdx, statsCtx, kw.value || 1, TCGEngine);
        }
      });
    }
    if (laneIdx >= 0) {
      const oppU = G.lanes[laneIdx]?.units[opp(unit.owner)];
      if (oppU && !oppU.silenced) {
        getRawUnitKeywords(G, oppU).forEach(okw => {
          if (typeof regHooks[okw.id]?.onModifyFrontEnemy === 'function') {
            regHooks[okw.id].onModifyFrontEnemy(G, oppU, unit, laneIdx, statsCtx, okw.value || 1, TCGEngine);
          }
        });
      }
    }
    atk = statsCtx.atk;
    maxHp = statsCtx.maxHp;

    if (unit.frozen) atk = 0;
    atk = Math.max(0, atk);

    const allowZeroHp = Boolean(unit.fixedStatsPerm?.hp === 0 || unit.fixedStatsRound?.maxHp === 0);
    maxHp = allowZeroHp ? Math.max(0, maxHp) : Math.max(1, maxHp);
    const hp = Math.max(0, maxHp - unit.damage);

    const rawArmor = kwMap.get('armor')?.value || 0;
    const armorVal = Math.max(0, rawArmor - (unit.armorBroken || 0));
    const blocks = unit.silenced ? [] : [...(face.blocks || []), ...(eqFace?.blocks || [])];

    return { face, baseCard, atk, maxHp, hp, keywords: Array.from(kwMap.values()), kwMap, armorVal, blocks };
  }

  function unitHasKeyword(G, unit, kwId, laneIdx = -1) {
    if (!unit || unit.silenced) return false;
    if (kwId === 'barrier') return Boolean(unit.barrier);
    if (kwId === 'spellshield') return Boolean(unit.spellshield);
    if (kwId === 'reflect') return Boolean(unit.reflectShield);
    if (kwId === 'stealth' && unit.stealthBroken) return false;
    if (kwId === 'immortal' && unit.immortalUsed) return false;
    return getUnitEffective(G, unit, laneIdx).kwMap.has(kwId);
  }

  function isUnitImmovable(G, unit, laneIdx = -1, logBlock = false) {
    const imm = Boolean(unit && unitHasKeyword(G, unit, 'immovable', laneIdx));
    if (imm && logBlock) {
      logEvt(G, `⚓ Inamovible: "${getUnitActiveFace(G, unit)?.name}" resistió el efecto.`);
    }
    return imm;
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

    const face = window.TCGSchema.getCardLevelFace(card, card._levelIndex || 0);
    const kws = face?.keywords || card.keywords || [];
    const regHooks = window.TCGRegistry?.keywordHooks || {};

    let hookAllowDomain = false;
    for (let i = 0; i < kws.length; i++) {
      const fn = regHooks[kws[i].id]?.canEnterLane;
      if (typeof fn === 'function') {
        const res = fn(card, lane, existingAlly, kws[i].value || 1, G, TCGEngine);
        if (res === false) return false;
        if (res === true) hookAllowDomain = true;
      }
    }

    if (!hookAllowDomain) {
      const hasFly = kws.some(k => k.id === 'flying' || k.id === 'all_terrain');
      const hasAmp = kws.some(k => k.id === 'amphibious' || k.id === 'all_terrain');
      if (lane.kind === 'air' && !hasFly) return false;
      if (lane.kind === 'water' && !hasAmp) return false;
    }

    if (!existingAlly) return true;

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
   * 4. DAÑO, CURACIÓN, MUERTE Y ENCHUFES DE IMPACTO / SUPERVIVENCIA
   * ------------------------------------------------------------------------ */
  function dealDamageToUnit(G, targetUnit, laneIdx, rawAmount, opts = {}) {
    if (!targetUnit || rawAmount <= 0) return { dealt: 0, killed: false };
    const atkUnit = opts.attackerUnit || null;
    const atkLane = typeof opts.attackerLaneIdx === 'number' ? opts.attackerLaneIdx : -1;

    // 1. Ejecutor + Hooks previos de daño (ej. Epitafio, Desviar Infortunio, Solar)
    if (atkUnit && unitHasKeyword(G, atkUnit, 'executioner', atkLane)) {
      if (targetUnit.damage > 0 || targetUnit.stunned || targetUnit.burnStacks > 0) {
        rawAmount *= 2;
      }
    }

    const dmgCtx = {
      amount: rawAmount,
      piercing: Boolean(opts.piercing),
      lethal: Boolean(opts.lethal),
      canceled: false,
      attackerUnit: atkUnit,
      attackerLaneIdx: atkLane,
      isCombatStrike: Boolean(opts.isCombatStrike),
      isStrike: Boolean(opts.isStrike)
    };

    if (atkUnit) runUnitKeywordHooks(G, atkUnit, atkLane, 'onBeforeDamage', dmgCtx, 'attacker', targetUnit, laneIdx);
    runUnitKeywordHooks(G, targetUnit, laneIdx, 'onBeforeDamage', dmgCtx, 'defender', atkUnit, atkLane);
    runEngineHook('onBeforeUnitDamage', G, targetUnit, laneIdx, dmgCtx);

    if (dmgCtx.canceled || dmgCtx.amount <= 0) return { dealt: 0, killed: false };

    // Desvío opcional si un plugin o carta marcó roundFlags.redirectNextDamage
    if (targetUnit.roundFlags?.redirectNextDamage && !opts.fromRedirect) {
      targetUnit.roundFlags.redirectNextDamage = false;
      const enemies = getSideUnits(G, opp(targetUnit.owner));
      logEvt(G, `✨ Infortunio desviado lejos de "${getUnitActiveFace(G, targetUnit)?.name}".`);
      if (enemies.length > 0) {
        const pick = enemies[Math.floor(Math.random() * enemies.length)];
        return dealDamageToUnit(G, pick, pick._laneIdx, dmgCtx.amount, { fromRedirect: true });
      }
      dealDamageToNexus(G, opp(targetUnit.owner), dmgCtx.amount, targetUnit);
      return { dealt: 0, killed: false };
    }

    const eff = getUnitEffective(G, targetUnit, laneIdx);
    const piercing = dmgCtx.piercing;
    const lethal   = dmgCtx.lethal;

    // 2. Barrera (ignorada por Perforante)
    if (targetUnit.barrier && !piercing) {
      targetUnit.barrier = false;
      logEvt(G, `☀ Barrera de "${eff.face.name}" anuló el golpe.`);
      return { dealt: 0, killed: false };
    }

    // 3. Blindaje X y Corrosivo
    const reduction = piercing ? 0 : eff.armorVal;
    const finalDmg = Math.max(0, dmgCtx.amount - reduction);

    if ((opts.isCombatStrike || opts.isStrike) && atkUnit && unitHasKeyword(G, atkUnit, 'corrosive', atkLane)) {
      targetUnit.permAtk -= 1;
      if ((eff.kwMap.get('armor')?.value || 0) > (targetUnit.armorBroken || 0)) {
        targetUnit.armorBroken = (targetUnit.armorBroken || 0) + 1;
      }
      logEvt(G, `🧪 Corrosivo redujo las defensas/ataque de "${eff.face.name}".`);
    }

    if (finalDmg > 0) {
      targetUnit.damage += finalDmg;
      if (atkUnit) {
        atkUnit.stats.damageDealt += finalDmg;
        if (unitHasKeyword(G, atkUnit, 'lifesteal', atkLane)) {
          healNexus(G, atkUnit.owner, finalDmg);
        }
      }

      // Hooks posteriores al daño (ej. Repercusión, Giro Áureo, Solar)
      const resCtx = {
        dealt: finalDmg,
        targetUnit,
        targetLaneIdx: laneIdx,
        attackerUnit: atkUnit,
        attackerLaneIdx: atkLane,
        isCombatStrike: Boolean(opts.isCombatStrike),
        isStrike: Boolean(opts.isStrike)
      };
      if (atkUnit) runUnitKeywordHooks(G, atkUnit, atkLane, 'onAfterDamage', resCtx, 'attacker');
      runUnitKeywordHooks(G, targetUnit, laneIdx, 'onAfterDamage', resCtx, 'defender');
      runEngineHook('onAfterUnitDamage', G, resCtx);
    }

    // 4. Espinas X en golpes de combate
    if (opts.isCombatStrike && atkUnit && eff.kwMap.has('thorns')) {
      const thornVal = eff.kwMap.get('thorns').value || 1;
      const realAtkLn = atkLane >= 0 ? atkLane : G.lanes.findIndex(l => l.units[atkUnit.owner]?.uid === atkUnit.uid);
      if (realAtkLn >= 0 && G.lanes[realAtkLn]?.units[atkUnit.owner]?.uid === atkUnit.uid) {
        logEvt(G, `🌵 Espinas de "${eff.face.name}" devolvió ${thornVal} de daño.`);
        dealDamageToUnit(G, atkUnit, realAtkLn, thornVal, { isCombatStrike: false });
      }
    }

    if (G.lanes[laneIdx]?.units[targetUnit.owner]?.uid !== targetUnit.uid) {
      return { dealt: finalDmg, killed: true };
    }

    const curEff = getUnitEffective(G, targetUnit, laneIdx);
    const isDead = (finalDmg > 0 && lethal) || (curEff.maxHp - targetUnit.damage <= 0);

    if (isDead) {
      // 5. Inmortal o Hooks de prevención de muerte (ej. Determinación)
      if (!targetUnit.immortalUsed && unitHasKeyword(G, targetUnit, 'immortal', laneIdx)) {
        targetUnit.immortalUsed = true;
        targetUnit.damage = Math.max(0, curEff.maxHp - 1);
        logEvt(G, `♾ Inmortal: "${curEff.face.name}" resistió la muerte con 1 HP.`);
        checkAllLevelUps(G);
        return { dealt: finalDmg, killed: false };
      }

      const deathCtx = { preventDeath: false, maxHp: curEff.maxHp, forceSacrifice: false };
      runUnitKeywordHooks(G, targetUnit, laneIdx, 'onBeforeDeath', deathCtx);
      if (deathCtx.preventDeath) {
        targetUnit.damage = Math.max(0, curEff.maxHp - 1);
        checkAllLevelUps(G);
        return { dealt: finalDmg, killed: false };
      }

      if (atkUnit) {
        atkUnit.stats.kills += 1;
        const realAtkLn = atkLane >= 0 ? atkLane : G.lanes.findIndex(l => l.units[atkUnit.owner]?.uid === atkUnit.uid);
        if (realAtkLn >= 0 && G.lanes[realAtkLn]?.units[atkUnit.owner]?.uid === atkUnit.uid) {
          const aEff = getUnitEffective(G, atkUnit, realAtkLn);
          if (aEff.kwMap.has('fury')) {
            const fv = aEff.kwMap.get('fury').value || 1;
            atkUnit.permAtk += fv;
            atkUnit.permHp  += fv;
            logEvt(G, `🔥 Furia: "${aEff.face.name}" ganó +${fv}/+${fv}.`);
          }
        }
      }

      killUnitInLane(G, targetUnit.owner, laneIdx, { piercingHit: piercing, bypassImmortal: true });
      return { dealt: finalDmg, killed: true };
    }

    if (finalDmg > 0) {
      targetUnit.stats.survivedHits += 1;
      if (typeof TCGEngine.fireUnitTrigger === 'function') {
        TCGEngine.fireUnitTrigger(G, targetUnit, laneIdx, 'on_survive');
      }
      checkAllLevelUps(G);
    }
    return { dealt: finalDmg, killed: false };
  }

  function healUnit(G, targetUnit, laneIdx, amount, healerSide = null) {
    if (!targetUnit || amount <= 0) return 0;
    if (targetUnit.flags?.incurable || targetUnit.roundFlags?.incurable) {
      logEvt(G, `🚫 "${getUnitActiveFace(G, targetUnit)?.name}" es Incurable.`);
      return 0;
    }
    const healCtx = { amount, canceled: false };
    runEngineHook('onBeforeHeal', G, targetUnit, laneIdx, healCtx);
    if (healCtx.canceled || healCtx.amount <= 0 || targetUnit.damage <= 0) return 0;

    const before = targetUnit.damage;
    targetUnit.damage = Math.max(0, targetUnit.damage - healCtx.amount);
    const healed = before - targetUnit.damage;
    const sd = healerSide || targetUnit.owner;
    if (healed > 0 && G.sides[sd]) {
      G.sides[sd].stats.healedOrDrained += healCtx.amount;
      forEachSideSeenTarget(G, sd, seen => { seen.healedOrDrained += healCtx.amount; });
      checkAllLevelUps(G);
    }
    return healed;
  }

  function killUnitInLane(G, side, laneIdx, opts = {}) {
    const lane = G.lanes[laneIdx];
    const u = lane?.units[side];
    if (!u) return false;

    if (!opts.bypassImmortal && !opts.forceSacrifice) {
      const curEff = getUnitEffective(G, u, laneIdx);
      if (!u.immortalUsed && unitHasKeyword(G, u, 'immortal', laneIdx)) {
        u.immortalUsed = true;
        u.damage = Math.max(0, curEff.maxHp - 1);
        logEvt(G, `♾ Inmortal: "${curEff.face.name}" sobrevivió a la aniquilación con 1 HP.`);
        checkAllLevelUps(G);
        return false;
      }
      const deathCtx = { preventDeath: false, maxHp: curEff.maxHp, forceSacrifice: false };
      runUnitKeywordHooks(G, u, laneIdx, 'onBeforeDeath', deathCtx);
      if (deathCtx.preventDeath) {
        u.damage = Math.max(0, curEff.maxHp - 1);
        checkAllLevelUps(G);
        return false;
      }
    }

    const face = getUnitActiveFace(G, u);
    lane.units[side] = null;
    logEvt(G, `💀 "${face?.name || 'Unidad'}" fue destruida en ${lane.label}.`);

    if (u.equipment) {
      const eqFlags = u.equipment.flags || {};
      const S = G.sides[side];
      if (S.hand.length < 10) {
        S.hand.push({
          uid: uid('eqr'),
          cardId: u.equipment.cardId,
          levelIdx: u.equipment.levelIdx || 0,
          costMod: 0,
          zeroCost: false
        });
      }
      u.equipment = null;
      if (eqFlags.bombDmg) {
        runEngineHook('onBombTriggered', G, side, laneIdx, eqFlags.bombDmg);
      }
    }

    const suppressLB = Boolean(opts.skipLastBreath || u.flags?.noLastBreath || u.roundFlags?.noLastBreath);
    if (!u.silenced && !suppressLB && typeof TCGEngine.fireUnitTrigger === 'function') {
      TCGEngine.fireUnitTrigger(G, u, laneIdx, 'last_breath');
    }

    runEngineHook('onUnitDied', G, u, laneIdx, opts);

    if (u.capturedUnits?.length) {
      u.capturedUnits.forEach(cap => {
        cap.damage = 0;
        const freeLn = G.lanes.find(l => !l.units[cap.owner] && canCardEnterLane(G.cardMap.get(cap.baseCardId), l, null, G));
        if (freeLn) freeLn.units[cap.owner] = cap;
      });
      u.capturedUnits = [];
    }

    if (u.pilot) {
      const pilot = u.pilot;
      u.pilot = null;
      lane.units[side] = pilot;
      logEvt(G, `⏏ Eyección: "${getUnitActiveFace(G, pilot)?.name}" cayó vivo en ${lane.label}.`);
      if (opts.piercingHit) {
        dealDamageToUnit(G, pilot, laneIdx, 2, { piercing: false });
      }
    }

    const graveOwner = u.returnControlSide || side;
    const S = G.sides[graveOwner];
    if (u.isCommander && S.commandZone) {
      S.commandZone.inZone = true;
      S.commandZone.savedLevelIdx = u.levelIdx;
      logEvt(G, `👑 "${face?.name}" regresó a la Zona de Mando (conserva Nv.${u.levelIdx + 1}).`);
    } else if (!opts.skipGraveyard) {
      S.graveyard.unshift({ uid: u.uid, cardId: u.baseCardId, levelIdx: u.levelIdx || 0, name: face?.name || '' });
    }

    G.globalStats.unitsDied += 1;
    ['player', 'ai'].forEach(sd => {
      forEachSideSeenTarget(G, sd, seen => { seen.unitsDied += 1; });
      G.lanes.forEach(ln => {
        const au = ln.units[sd];
        if (!au || au.uid === u.uid) return;
        if (unitHasKeyword(G, au, 'scavenger', ln.index)) au.permAtk += 1;
        runUnitKeywordHooks(G, au, ln.index, 'onAnyUnitDied', u);
      });
    });

    if (typeof TCGEngine.fireCommanderAllyDied === 'function') {
      TCGEngine.fireCommanderAllyDied(G, side);
    }
    checkAllLevelUps(G);
    return true;
  }

  function dealDamageToNexus(G, targetSide, amount, attackerUnit = null, opts = {}) {
    if (G.winner || amount <= 0) return 0;

    if (G.roundFlags?.[targetSide]?.redirectNextNexusDamage && !opts.fromRedirect) {
      G.roundFlags[targetSide].redirectNextNexusDamage = false;
      const enemies = getSideUnits(G, opp(targetSide));
      logEvt(G, `✨ Daño al Nexo desviado hacia el rival.`);
      if (enemies.length > 0) {
        const pick = enemies[Math.floor(Math.random() * enemies.length)];
        dealDamageToUnit(G, pick, pick._laneIdx, amount, { fromRedirect: true });
      } else {
        dealDamageToNexus(G, opp(targetSide), amount, null, { fromRedirect: true });
      }
      return 0;
    }

    const nexusCtx = { amount, canceled: false, attackerUnit };
    runEngineHook('onBeforeNexusDamage', G, targetSide, nexusCtx);
    if (nexusCtx.canceled || nexusCtx.amount <= 0) return 0;
    amount = nexusCtx.amount;

    if (!opts.fromLifelink && amount > 0) {
      const linkLane = G.lanes.find(ln => ln.units[targetSide] && unitHasKeyword(G, ln.units[targetSide], 'lifelink', ln.index));
      if (linkLane) {
        const linkUnit = linkLane.units[targetSide];
        const intercepted = Math.ceil(amount / 2);
        amount = Math.max(0, amount - intercepted);
        logEvt(G, `🔗 Vínculo Vital: "${getUnitActiveFace(G, linkUnit)?.name}" interceptó ${intercepted} de daño.`);
        dealDamageToUnit(G, linkUnit, linkLane.index, intercepted, { isCombatStrike: false });
        if (amount <= 0 || G.winner) return 0;
      }
    }

    const S = G.sides[targetSide];

    if (S.shieldsLeft > 0) {
      const roll = 1 + Math.floor(Math.random() * 3);
      S.shieldCharge += roll;
      if (S.shieldCharge >= 8) {
        S.shieldCharge = 0;
        S.shieldsLeft -= 1;
        G.globalStats.shieldsBroken += 1;
        ['player', 'ai'].forEach(sd => forEachSideSeenTarget(G, sd, seen => { seen.shieldsBroken += 1; }));

        if (S.emergencyPool.length > 0) {
          const idx = Math.floor(Math.random() * S.emergencyPool.length);
          const [emergId] = S.emergencyPool.splice(idx, 1);
          S.hand.push({ uid: uid('emg'), cardId: emergId, levelIdx: 0, costMod: 0, zeroCost: true });
        }
        logEvt(G, `🛡 ¡SÚPER-BLOQUEO (${targetSide === 'player' ? 'Jugador' : 'IA'})! Golpe anulado y Técnica de Emergencia obtenida.`);
        checkAllLevelUps(G);
        return 0;
      }
    }

    S.hp = Math.max(0, S.hp - amount);
    if (attackerUnit) {
      attackerUnit.stats.damageDealt += amount;
      if (unitHasKeyword(G, attackerUnit, 'lifesteal')) {
        healNexus(G, attackerUnit.owner, amount);
      }
    }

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
    if (S.flags?.incurable || G.roundFlags?.[side]?.incurable) return 0;
    const before = S.hp;
    S.hp = Math.min(S.maxHp, S.hp + amount);
    const gained = Math.max(1, S.hp - before);
    S.stats.healedOrDrained += amount;
    forEachSideSeenTarget(G, side, seen => { seen.healedOrDrained += amount; });
    checkAllLevelUps(G);
    return gained;
  }

  /* ------------------------------------------------------------------------
   * 5. EVALUADOR UNIVERSAL DE NIVELES (1 A ∞) + SOPORTE DE PLUGINS
   * ------------------------------------------------------------------------ */
  function evaluateLevelRule(G, side, targetCtx, laneIdx, rule) {
    if (!rule || !rule.templateId || rule.templateId === 'awaken_mana') return false;

    const customFn = window.TCGRegistry?.levelUpHandlers?.[rule.templateId];
    if (typeof customFn === 'function') {
      return Boolean(customFn(G, side, targetCtx, laneIdx, rule, TCGEngine));
    }

    const goal = Math.max(1, Number(rule.goal) || 1);
    const S = G.sides[side];
    const allies = getSideUnits(G, side);

    const u = targetCtx?.kind === 'equipment' ? targetCtx.bearer
      : targetCtx?.kind === 'unit' ? targetCtx.unit
      : targetCtx?.uid ? targetCtx
      : (laneIdx >= 0 ? G.lanes[laneIdx]?.units[side] : null);

    const seen = targetCtx?.kind === 'equipment' ? targetCtx.equip?.seenStats
      : targetCtx?.kind === 'terrain' ? targetCtx.terrain?.seenStats
      : u?.seenStats;

    const baseStats = targetCtx?.kind === 'equipment' ? targetCtx.equip?.baseStats : null;
    const uStat = (k) => u ? Math.max(0, (u.stats[k] || 0) - (baseStats ? (baseStats[k] || 0) : 0)) : 0;
    const rst = Boolean(rule.resetOnDeath && seen);

    switch (rule.templateId) {
      case 'strikes_dealt':     return uStat('strikes') >= goal;
      case 'attacks_declared':  return uStat('attacks') >= goal;
      case 'nexus_strikes':     return uStat('nexusStrikes') >= goal;
      case 'direct_kills':      return uStat('kills') >= goal;
      case 'damage_dealt':      return uStat('damageDealt') >= goal;
      case 'damage_survived':   return uStat('survivedHits') >= goal;
      case 'reach_atk':         return u ? getUnitEffective(G, u, laneIdx).atk >= goal : allies.some(a => getUnitEffective(G, a, a._laneIdx).atk >= goal);
      case 'reach_hp':          return u ? getUnitEffective(G, u, laneIdx).hp >= goal  : allies.some(a => getUnitEffective(G, a, a._laneIdx).hp >= goal);
      case 'piloted_equipped':  return targetCtx?.kind === 'equipment' ? true : (u ? Boolean(u.equipment || u.pilot) : allies.some(a => a.equipment || a.pilot));
      case 'devour_allies':     return uStat('devoured') >= goal;
      case 'board_presence':    return allies.filter(a => matchesTagFilter(G.cardMap.get(a.baseCardId), rule.filterTag)).length >= goal;
      case 'companion_present': return allies.some(a => (!u || a.uid !== u.uid) && matchesTagFilter(G.cardMap.get(a.baseCardId), rule.filterTag));
      case 'terrain_or_flank':  return laneIdx >= 0 ? (laneIdx === 0 || laneIdx === 5 || Boolean(G.lanes[laneIdx]?.terrain)) : allies.some(a => a._laneIdx === 0 || a._laneIdx === 5 || Boolean(G.lanes[a._laneIdx]?.terrain));
      case 'graveyard_count':   return S.graveyard.length >= goal;
      case 'nexus_critical':    return S.hp <= goal;
      case 'empty_hand':        return S.hand.length === 0;
      case 'mana_or_round':     return G.round >= goal;
      case 'cards_played':      return rst ? seen.cardsPlayed >= goal : S.stats.cardsPlayedTags.filter(c => matchesTagFilter(c, rule.filterTag)).length >= goal;
      case 'units_summoned':    return rst ? seen.unitsSummoned >= goal : S.stats.unitsSummonedTags.filter(c => matchesTagFilter(c, rule.filterTag)).length >= goal;
      case 'afflictions_done':  return (rst ? seen.afflictionsDone : S.stats.afflictionsDone) >= goal;
      case 'nexus_threshold':   return (rst ? seen.healedOrDrained : S.stats.healedOrDrained) >= goal;
      case 'units_died':        return (rst ? seen.unitsDied : G.globalStats.unitsDied) >= goal;
      case 'shields_broken':    return (rst ? seen.shieldsBroken : G.globalStats.shieldsBroken) >= goal;
      default:                  return false;
    }
  }

  function levelUpUnit(G, unit, laneIdx) {
    const card = G.cardMap.get(unit?.baseCardId);
    if (!card || unit.levelIdx >= (card.levels?.length || 1) - 1) return false;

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

  function levelUpEquipment(G, unit, laneIdx) {
    const eq = unit?.equipment;
    const eqCard = eq ? G.cardMap.get(eq.cardId) : null;
    if (!eq || !eqCard || eq.levelIdx >= (eqCard.levels?.length || 1) - 1) return false;

    eq.levelIdx += 1;
    const eqFace = getEquipmentActiveFace(G, eq);
    if ((eqFace?.keywords || []).some(k => k.id === 'barrier')) unit.barrier = true;
    if ((eqFace?.keywords || []).some(k => k.id === 'spellshield')) unit.spellshield = true;
    if ((eqFace?.keywords || []).some(k => k.id === 'reflect')) unit.reflectShield = true;
    logEvt(G, `✨ ¡EVOLUCIÓN DE EQUIPO! "${eqFace?.name}" ascendió a Nivel ${eq.levelIdx + 1}.`);
    return true;
  }

  function levelUpTerrain(G, laneIdx) {
    const tr = G.lanes[laneIdx]?.terrain;
    const tCard = tr ? G.cardMap.get(tr.cardId) : null;
    if (!tr || !tCard || tr.levelIdx >= (tCard.levels?.length || 1) - 1) return false;

    tr.levelIdx += 1;
    const tFace = getTerrainActiveFace(G, tr);
    logEvt(G, `✨ ¡DOMINIO EVOLUCIONADO! "${tFace?.name}" ascendió a Nivel ${tr.levelIdx + 1} en ${G.lanes[laneIdx].label}.`);
    return true;
  }

  function checkAllLevelUps(G) {
    if (G.winner) return;
    ['player', 'ai'].forEach(sd => {
      G.lanes.forEach(ln => {
        const u = ln.units[sd];
        if (u && !u.silenced) {
          const card = G.cardMap.get(u.baseCardId);
          let guardU = 0;
          while (card && u.levelIdx < (card.levels?.length || 1) - 1 && guardU < 15) {
            guardU++;
            const rule = card.levels[u.levelIdx]?.levelUpRule;
            if (rule && evaluateLevelRule(G, sd, { kind: 'unit', unit: u }, ln.index, rule)) {
              levelUpUnit(G, u, ln.index);
            } else break;
          }

          if (u.equipment) {
            const eqCard = G.cardMap.get(u.equipment.cardId);
            let guardE = 0;
            while (eqCard && u.equipment.levelIdx < (eqCard.levels?.length || 1) - 1 && guardE < 15) {
              guardE++;
              const eRule = eqCard.levels[u.equipment.levelIdx]?.levelUpRule;
              if (eRule && evaluateLevelRule(G, sd, { kind: 'equipment', equip: u.equipment, bearer: u }, ln.index, eRule)) {
                levelUpEquipment(G, u, ln.index);
              } else break;
            }
          }
        }

        if (ln.terrain && ln.terrain.owner === sd) {
          const tCard = G.cardMap.get(ln.terrain.cardId);
          let guardT = 0;
          while (tCard && ln.terrain.levelIdx < (tCard.levels?.length || 1) - 1 && guardT < 15) {
            guardT++;
            const tRule = tCard.levels[ln.terrain.levelIdx]?.levelUpRule;
            if (tRule && evaluateLevelRule(G, sd, { kind: 'terrain', terrain: ln.terrain }, ln.index, tRule)) {
              levelUpTerrain(G, ln.index);
            } else break;
          }
        }
      });
    });
  }

  Object.assign(TCGEngine, {
    uid, opp, shuffle, clone, logEvt, matchesTagFilter, matchesUnitSynergy,
    runEngineHook, getRawUnitKeywords, runUnitKeywordHooks, getModifiedActionAmount,
    createEquipmentInstance, getEquipmentActiveFace, createTerrainInstance, getTerrainActiveFace, forEachSideSeenTarget,
    createMatch, drawCards, toggleMulliganIndex, confirmMulligan, startNewRound,
    getHandCardUnlockedLevel, resolveHandEntryCard, getEffectiveCardCost, getCommanderCost, canAffordCard, spendMana,
    createUnitInstance, getUnitActiveFace, applyInitialShieldFlags, getUnitEffective, unitHasKeyword, isUnitImmovable,
    canCardEnterLane, getSideUnits, dealDamageToUnit, healUnit, killUnitInLane, dealDamageToNexus, healNexus,
    evaluateLevelRule, evaluateChampionRule: evaluateLevelRule,
    levelUpUnit, levelUpEquipment, levelUpTerrain, checkAllLevelUps
  });
})();
