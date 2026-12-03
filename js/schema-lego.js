/* ==========================================================================
 * MÓDULO 4B (V2) — EJECUTOR LEGO, PILA Y COMBATE CON NIVELES UNIVERSALES (1..∞)
 * Archivo: js/engine-lego.js
 * ========================================================================== */
(function () {
  'use strict';

  const E = (window.TCGEngine = window.TCGEngine || {});

  /* ------------------------------------------------------------------------
   * 1. CONDICIONES LEGO Y RESOLUCIÓN DE OBJETIVOS
   * ------------------------------------------------------------------------ */
  function checkLegoCondition(G, ctx, block) {
    const S = window.TCGSchema;
    const cond = block.condition || 'none';
    if (cond === 'none') return true;

    const side = ctx.side;
    const srcCard = ctx.sourceCard;
    const srcUnit = ctx.sourceUnit;
    const allies = E.getSideUnits(G, side).filter(u => !srcUnit || u.uid !== srcUnit.uid);

    switch (cond) {
      case 'resonance_color':
        return Boolean(srcCard && srcCard.color !== 'neutral' &&
          allies.some(u => G.cardMap.get(u.baseCardId)?.color === srcCard.color));
      case 'resonance_franchise': {
        const fk = S.normKey(srcCard?.franchiseName);
        return Boolean(fk && allies.some(u => S.normKey(G.cardMap.get(u.baseCardId)?.franchiseName) === fk));
      }
      case 'resonance_codex': {
        const myTags = (srcCard?.codexTags || []).map(S.normKey).filter(Boolean);
        return myTags.length > 0 && allies.some(u => {
          const c = G.cardMap.get(u.baseCardId);
          return (c?.codexTags || []).some(t => myTags.includes(S.normKey(t)));
        });
      }
      case 'is_piloted':
        return Boolean(srcUnit && (srcUnit.pilot || srcUnit.equipment));
      case 'target_afflicted':
        return E.getSideUnits(G, E.opp(side)).some(u => u.stunned || u.burnStacks > 0);
      case 'in_flank_or_terrain':
        return ctx.laneIdx === 0 || ctx.laneIdx === 5 || Boolean(G.lanes[ctx.laneIdx]?.terrain);
      case 'nexus_under_half':
        return G.sides[side].hp <= Math.floor(G.sides[side].maxHp / 2);
      case 'grave_3plus':
        return G.sides[side].graveyard.length >= 3;
      default:
        return true;
    }
  }

  function resolveTargets(G, ctx, block) {
    const side = ctx.side;
    const enemySide = E.opp(side);
    const laneIdx = typeof ctx.laneIdx === 'number' ? ctx.laneIdx : -1;
    const chosen = ctx.targetSpec || null;

    const out = { units: [], nexusSides: [], handSide: null, laneIdx };
    const allies = E.getSideUnits(G, side);
    const enemies = E.getSideUnits(G, enemySide);

    const sortByAtk = (arr, asc) => arr.slice().sort((a, b) => {
      const aAtk = E.getUnitEffective(G, a, a._laneIdx).atk;
      const bAtk = E.getUnitEffective(G, b, b._laneIdx).atk;
      return asc ? aAtk - bAtk : bAtk - aAtk;
    });

    switch (block.target) {
      case 'self':
        if (ctx.sourceUnit && laneIdx >= 0 && G.lanes[laneIdx]?.units[side]?.uid === ctx.sourceUnit.uid) {
          out.units.push({ unit: ctx.sourceUnit, laneIdx, side });
        }
        break;
      case 'front_enemy':
        if (laneIdx >= 0 && G.lanes[laneIdx]?.units[enemySide]) {
          out.units.push({ unit: G.lanes[laneIdx].units[enemySide], laneIdx, side: enemySide });
        }
        break;
      case 'chosen_enemy': {
        const guards = enemies.filter(u => !u.stunned && E.unitHasKeyword(G, u, 'guard', u._laneIdx));
        let picked = (chosen && typeof chosen.laneIdx === 'number') ? G.lanes[chosen.laneIdx]?.units[enemySide] : null;
        if (guards.length > 0 && (!picked || !E.unitHasKeyword(G, picked, 'guard', chosen?.laneIdx ?? -1))) {
          picked = guards[0];
          out.units.push({ unit: picked, laneIdx: picked._laneIdx, side: enemySide });
        } else if (picked) {
          out.units.push({ unit: picked, laneIdx: chosen.laneIdx, side: enemySide });
        } else if (enemies.length > 0) {
          const best = sortByAtk(enemies, false)[0];
          out.units.push({ unit: best, laneIdx: best._laneIdx, side: enemySide });
        }
        break;
      }
      case 'weakest_enemy':
        if (enemies.length) {
          const w = sortByAtk(enemies, true)[0];
          out.units.push({ unit: w, laneIdx: w._laneIdx, side: enemySide });
        }
        break;
      case 'strongest_enemy':
        if (enemies.length) {
          const s = sortByAtk(enemies, false)[0];
          out.units.push({ unit: s, laneIdx: s._laneIdx, side: enemySide });
        }
        break;
      case 'lane_enemies':
        if (laneIdx >= 0 && G.lanes[laneIdx]?.units[enemySide]) {
          out.units.push({ unit: G.lanes[laneIdx].units[enemySide], laneIdx, side: enemySide });
        }
        break;
      case 'all_enemies':
        enemies.forEach(u => out.units.push({ unit: u, laneIdx: u._laneIdx, side: enemySide }));
        break;
      case 'chosen_ally': {
        const aPick = (chosen && typeof chosen.laneIdx === 'number') ? G.lanes[chosen.laneIdx]?.units[side] : null;
        if (aPick) out.units.push({ unit: aPick, laneIdx: chosen.laneIdx, side });
        else if (ctx.sourceUnit && block.action !== 'devour' && laneIdx >= 0) out.units.push({ unit: ctx.sourceUnit, laneIdx, side });
        else {
          const pool = block.action === 'devour' ? allies.filter(u => u.uid !== ctx.sourceUnit?.uid) : allies;
          if (pool.length) out.units.push({ unit: pool[0], laneIdx: pool[0]._laneIdx, side });
        }
        break;
      }
      case 'other_allies':
        allies.filter(u => u.uid !== ctx.sourceUnit?.uid).forEach(u => out.units.push({ unit: u, laneIdx: u._laneIdx, side }));
        break;
      case 'all_allies':
        allies.forEach(u => out.units.push({ unit: u, laneIdx: u._laneIdx, side }));
        break;
      case 'synergy_allies':
        allies.filter(u => E.matchesUnitSynergy(ctx.sourceCard, G.cardMap.get(u.baseCardId)))
              .forEach(u => out.units.push({ unit: u, laneIdx: u._laneIdx, side }));
        break;
      case 'lane_all_units':
        if (laneIdx >= 0) {
          ['player', 'ai'].forEach(sd => {
            if (G.lanes[laneIdx]?.units[sd]) out.units.push({ unit: G.lanes[laneIdx].units[sd], laneIdx, side: sd });
          });
        }
        break;
      case 'enemy_nexus': out.nexusSides.push(enemySide); break;
      case 'ally_nexus':  out.nexusSides.push(side); break;
      case 'player_hand': out.handSide = side; break;
    }
    return out;
  }

  function passSpellshieldCheck(G, ctx, block, targetEntry) {
    const actMeta = window.TCGSchema.byId(window.TCGSchema.LEGO_ACTIONS, block.action);
    const isHostile = targetEntry.side !== ctx.side && actMeta?.aiIntent === 'harm';
    if (isHostile && targetEntry.unit.spellshield) {
      targetEntry.unit.spellshield = false;
      E.logEvt(G, `🔮 Escudo de Hechizos de "${E.getUnitActiveFace(G, targetEntry.unit)?.name}" anuló el efecto.`);
      return false;
    }
    return true;
  }

  function recordAffliction(G, side) {
    G.sides[side].stats.afflictionsDone += 1;
    E.forEachSideSeenTarget(G, side, seen => { seen.afflictionsDone += 1; });
  }

  /* ------------------------------------------------------------------------
   * 2. DICCIONARIO PLUG & PLAY DE LAS 19 ACCIONES LEGO
   * ------------------------------------------------------------------------ */
  const ACTION_HANDLERS = {
    deal_damage(G, ctx, b, tgts) {
      const amt = Math.max(1, Number(b.amount) || 1);
      const pierce = ctx.sourceUnit ? E.unitHasKeyword(G, ctx.sourceUnit, 'piercing', ctx.laneIdx) : false;
      const lethal = ctx.sourceUnit ? E.unitHasKeyword(G, ctx.sourceUnit, 'lethal', ctx.laneIdx) : false;
      tgts.units.forEach(t => {
        if (!passSpellshieldCheck(G, ctx, b, t)) return;
        E.dealDamageToUnit(G, t.unit, t.laneIdx, amt, { piercing: pierce, lethal, attackerUnit: ctx.sourceUnit });
      });
      tgts.nexusSides.forEach(ns => E.dealDamageToNexus(G, ns, amt, ctx.sourceUnit));
    },

    drain(G, ctx, b, tgts) {
      const amt = Math.max(1, Number(b.amount) || 1);
      let totalDrained = 0;
      tgts.units.forEach(t => {
        if (!passSpellshieldCheck(G, ctx, b, t)) return;
        totalDrained += E.dealDamageToUnit(G, t.unit, t.laneIdx, amt, { attackerUnit: ctx.sourceUnit }).dealt;
      });
      tgts.nexusSides.forEach(ns => { totalDrained += E.dealDamageToNexus(G, ns, amt, ctx.sourceUnit); });
      if (totalDrained > 0) E.healNexus(G, ctx.side, totalDrained);
    },

    stun(G, ctx, b, tgts) {
      tgts.units.forEach(t => {
        if (!passSpellshieldCheck(G, ctx, b, t)) return;
        t.unit.stunned = true;
        recordAffliction(G, ctx.side);
        if (G.combat) {
          G.combat.pairs.forEach(p => {
            if (t.side === G.combat.defenderSide && p.blockerLane === t.laneIdx) p.blockerLane = null;
          });
        }
        E.logEvt(G, `💫 "${E.getUnitActiveFace(G, t.unit)?.name}" quedó Aturdido.`);
      });
    },

    burn(G, ctx, b, tgts) {
      const amt = Math.max(1, Number(b.amount) || 1);
      tgts.units.forEach(t => {
        if (!passSpellshieldCheck(G, ctx, b, t)) return;
        t.unit.burnStacks += amt;
        recordAffliction(G, ctx.side);
        E.logEvt(G, `🔥 "${E.getUnitActiveFace(G, t.unit)?.name}" recibió Quemadura ${amt}.`);
      });
    },

    silence(G, ctx, b, tgts) {
      tgts.units.forEach(t => {
        if (!passSpellshieldCheck(G, ctx, b, t)) return;
        t.unit.silenced = true;
        t.unit.silencedRound = (b.duration === 'round');
        t.unit.barrier = false;
        t.unit.spellshield = false;
        t.unit.tempAtk = 0;
        t.unit.tempHp = 0;
        recordAffliction(G, ctx.side);
        E.logEvt(G, `🔇 "${E.getUnitActiveFace(G, t.unit)?.name}" fue Silenciado.`);
      });
    },

    push_lane(G, ctx, b, tgts) {
      tgts.units.forEach(t => {
        if (!passSpellshieldCheck(G, ctx, b, t)) return;
        const curLn = G.lanes[t.laneIdx];
        if (!curLn || curLn.units[t.side]?.uid !== t.unit.uid) return;
        let destIdx = -1;
        if (b.laneDest === 'water' && !G.lanes[5].units[t.side]) destIdx = 5;
        else if (b.laneDest === 'air' && !G.lanes[0].units[t.side]) destIdx = 0;
        else {
          const order = [t.laneIdx - 1, t.laneIdx + 1, 1, 2, 3, 4, 0, 5];
          destIdx = order.find(i => i >= 0 && i <= 5 && i !== t.laneIdx && !G.lanes[i].units[t.side]) ?? -1;
        }
        if (destIdx >= 0) {
          curLn.units[t.side] = null;
          G.lanes[destIdx].units[t.side] = t.unit;
          recordAffliction(G, ctx.side);
          E.logEvt(G, `⇄ "${E.getUnitActiveFace(G, t.unit)?.name}" fue desplazado a ${G.lanes[destIdx].label}.`);
        }
      });
    },

    hunt_duel(G, ctx, b, tgts) {
      const hunter = ctx.sourceUnit || E.getSideUnits(G, ctx.side)[0];
      const hLane = hunter?._laneIdx ?? ctx.laneIdx;
      if (!hunter || hLane < 0 || !G.lanes[hLane]?.units[ctx.side]) return;
      const t = tgts.units[0];
      if (!t || !passSpellshieldCheck(G, ctx, b, t)) return;
      mutualUnitClash(G, hunter, hLane, t.unit, t.laneIdx, false);
    },

    devour(G, ctx, b, tgts) {
      const eater = ctx.sourceUnit;
      if (!eater) return;
      const prey = tgts.units.find(t => t.side === ctx.side && t.unit.uid !== eater.uid);
      if (!prey) return;
      const pEff = E.getUnitEffective(G, prey.unit, prey.laneIdx);
      eater.permAtk += pEff.atk;
      eater.permHp  += pEff.hp;
      eater.stats.devoured += 1;
      E.killUnitInLane(G, prey.side, prey.laneIdx);
      E.logEvt(G, `🩸 "${E.getUnitActiveFace(G, eater)?.name}" devoró un aliado (+${pEff.atk}/+${pEff.hp}).`);
    },

    capture(G, ctx, b, tgts) {
      const captor = ctx.sourceUnit || E.getSideUnits(G, ctx.side)[0];
      if (!captor) return;
      tgts.units.forEach(t => {
        if (t.unit.uid === captor.uid || !passSpellshieldCheck(G, ctx, b, t)) return;
        G.lanes[t.laneIdx].units[t.side] = null;
        captor.capturedUnits.push(t.unit);
        E.logEvt(G, `⛓ "${E.getUnitActiveFace(G, t.unit)?.name}" fue Capturado.`);
      });
    },

    spawn_clone(G, ctx, b) {
      const amt = Math.max(1, Number(b.amount) || 1);
      const baseId = (b.tokenRef && b.tokenRef !== 'self_copy' && G.cardMap.has(b.tokenRef))
        ? b.tokenRef
        : (ctx.sourceUnit?.baseCardId || Array.from(G.cardMap.values()).find(c => c.type === 'unit')?.id);
      const tplCard = baseId ? G.cardMap.get(baseId) : null;
      if (!tplCard) return;

      for (let i = 0; i < amt; i++) {
        const freeLn = G.lanes.find(ln => !ln.units[ctx.side] && E.canCardEnterLane(tplCard, ln, null, G));
        if (!freeLn) break;
        const inst = E.createUnitInstance(G, ctx.side, tplCard, { levelIdx: ctx.sourceUnit && b.tokenRef === 'self_copy' ? ctx.sourceUnit.levelIdx : 0 });
        E.applyInitialShieldFlags(G, inst);
        freeLn.units[ctx.side] = inst;
        trackUnitSummoned(G, ctx.side, tplCard);
        E.logEvt(G, `👥 "${E.getUnitActiveFace(G, inst)?.name}" fue invocado en ${freeLn.label}.`);
      }
    },

    buff_stats(G, ctx, b, tgts) {
      const a = Number(b.atkMod ?? 1), h = Number(b.hpMod ?? 1);
      const roundOnly = b.duration === 'round';
      tgts.units.forEach(t => {
        if ((a < 0 || h < 0) && !passSpellshieldCheck(G, ctx, b, t)) return;
        if (roundOnly) { t.unit.tempAtk += a; t.unit.tempHp += h; }
        else { t.unit.permAtk += a; t.unit.permHp += h; }
        if (E.getUnitEffective(G, t.unit, t.laneIdx).hp <= 0) E.killUnitInLane(G, t.side, t.laneIdx);
      });
    },

    grant_keyword(G, ctx, b, tgts) {
      const kwId = b.keywordId || 'quick_attack';
      const roundOnly = b.duration === 'round';
      tgts.units.forEach(t => {
        if (kwId === 'barrier') { t.unit.barrier = true; return; }
        if (kwId === 'spellshield') { t.unit.spellshield = true; return; }
        const arr = roundOnly ? t.unit.tempKeywords : t.unit.permKeywords;
        if (!arr.some(k => k.id === kwId)) arr.push({ id: kwId, value: 1 });
      });
    },

    heal(G, ctx, b, tgts) {
      const amt = Math.max(1, Number(b.amount) || 1);
      tgts.units.forEach(t => {
        if (t.unit.damage > 0) {
          t.unit.damage = Math.max(0, t.unit.damage - amt);
          G.sides[ctx.side].stats.healedOrDrained += amt;
          E.forEachSideSeenTarget(G, ctx.side, seen => { seen.healedOrDrained += amt; });
        }
      });
      tgts.nexusSides.forEach(ns => E.healNexus(G, ns, amt));
    },

    draw_cards(G, ctx, b)      { E.drawCards(G, ctx.side, Math.max(1, Number(b.amount) || 1)); },
    gain_spell_mana(G, ctx, b) { G.sides[ctx.side].spellMana = Math.min(3, G.sides[ctx.side].spellMana + Math.max(1, Number(b.amount) || 1)); },

    discover(G, ctx, b) {
      const S = G.sides[ctx.side];
      if (S.hand.length >= 10) return;
      const pool = Array.from(G.cardMap.values()).filter(c =>
        c.id !== '__champ_impulse__' && c.type !== 'token' && c.type !== 'emergency' &&
        (b.poolFilter === 'any' || !b.poolFilter || E.matchesTagFilter(c, b.poolFilter))
      );
      if (!pool.length) return;
      const opts = E.shuffle(pool).slice(0, 3).map(c => c.id);
      if (ctx.side === 'player') {
        G.pendingDiscover = { side: 'player', options: opts, resumePhase: G.phase, resumePriority: G.priority };
        G.phase = 'discover';
      } else {
        S.hand.push({ uid: E.uid('dsc'), cardId: opts[0], levelIdx: 0, costMod: 0, zeroCost: false });
      }
    },

    revive_grave(G, ctx) {
      const S = G.sides[ctx.side];
      const gIdx = S.graveyard.findIndex(g => {
        const c = G.cardMap.get(g.cardId);
        return c && ['unit', 'champion', 'mecha'].includes(c.type) &&
               G.lanes.some(ln => !ln.units[ctx.side] && E.canCardEnterLane(c, ln, null, G));
      });
      if (gIdx === -1) return;
      const [entry] = S.graveyard.splice(gIdx, 1);
      const card = G.cardMap.get(entry.cardId);
      const freeLn = G.lanes.find(ln => !ln.units[ctx.side] && E.canCardEnterLane(card, ln, null, G));
      if (!freeLn) return;
      const inst = E.createUnitInstance(G, ctx.side, card, { levelIdx: entry.levelIdx || 0 });
      E.applyInitialShieldFlags(G, inst);
      freeLn.units[ctx.side] = inst;
      trackUnitSummoned(G, ctx.side, card);
      E.logEvt(G, `⚰ "${E.getUnitActiveFace(G, inst)?.name}" revivió en ${freeLn.label}.`);
    },

    reduce_cost(G, ctx, b) {
      const amt = Math.max(1, Number(b.amount) || 1);
      const targetHand = G.sides[ctx.side].hand.find(h => (G.cardMap.get(h.cardId)?.cost ?? 0) + (h.costMod || 0) > 0);
      if (targetHand) targetHand.costMod = (targetHand.costMod || 0) - amt;
    },

    destroy_equip(G, ctx, b, tgts) {
      const lIdx = tgts.units[0]?.laneIdx ?? ctx.targetSpec?.laneIdx ?? ctx.laneIdx;
      tgts.units.forEach(t => {
        if (t.unit.equipment) { t.unit.equipment = null; E.logEvt(G, `🔨 Equipamiento rival destruido.`); }
      });
      if (lIdx >= 1 && lIdx <= 4 && G.lanes[lIdx]?.terrain && G.lanes[lIdx].terrain.owner !== ctx.side) {
        G.lanes[lIdx].terrain = null;
        E.logEvt(G, `🔨 Terreno rival destruido en ${G.lanes[lIdx].label}.`);
      }
    }
  };

  function executeSingleBlock(G, ctx, block) {
    if (G.winner || !block || !checkLegoCondition(G, ctx, block)) return;
    const handler = ACTION_HANDLERS[block.action];
    if (!handler) return;
    handler(G, ctx, block, resolveTargets(G, ctx, block));
    E.checkAllLevelUps(G);
  }

  function fireUnitTrigger(G, unit, laneIdx, triggerId, targetSpec = null) {
    if (G.winner || !unit || unit.silenced) return;
    const eff = E.getUnitEffective(G, unit, laneIdx);
    eff.blocks.filter(b => b.trigger === triggerId).forEach(b => {
      executeSingleBlock(G, { side: unit.owner, sourceCard: eff.baseCard, sourceUnit: unit, laneIdx, targetSpec }, b);
    });
    if (triggerId === 'on_play' || triggerId === 'round_start') {
      eff.blocks.filter(b => b.trigger === 'aura_board').forEach(b => {
        executeSingleBlock(G, { side: unit.owner, sourceCard: eff.baseCard, sourceUnit: unit, laneIdx, targetSpec }, Object.assign({}, b, { duration: 'round' }));
      });
    }
  }

  /* ------------------------------------------------------------------------
   * 3. JUGAR CARTAS, EQUIPOS/TERRENOS EVOLUTIVOS, PILA Y DESPERTAR UNIVERSAL
   * ------------------------------------------------------------------------ */
  function trackUnitSummoned(G, side, card) {
    G.sides[side].stats.unitsSummonedTags.push(card);
    E.forEachSideSeenTarget(G, side, seen => { seen.unitsSummoned += 1; });
  }

  function trackSupportCardPlayed(G, side, card) {
    G.sides[side].stats.cardsPlayedTags.push(card);
    E.forEachSideSeenTarget(G, side, seen => { seen.cardsPlayed += 1; });
  }

  function passPriorityAfterMainAction(G, side) {
    if (G.winner || G.phase === 'discover') return;
    G.consecutivePasses = 0;
    G.priority = E.opp(side);
  }

  function playHandCard(G, side, handUid, targetSpec = {}) {
    if (G.winner || G.priority !== side) return { ok: false, reason: 'No tienes la prioridad.' };
    const S = G.sides[side];
    const hIdx = S.hand.findIndex(h => h.uid === handUid);
    if (hIdx === -1) return { ok: false, reason: 'Carta no encontrada en mano.' };

    const handEntry = S.hand[hIdx];
    const card = E.resolveHandEntryCard(G, side, handEntry);
    const baseCard = G.cardMap.get(card?.id);
    if (!card || !baseCard) return { ok: false };

    const cost = E.getEffectiveCardCost(G, side, handEntry, card);
    if (!E.canAffordCard(G, side, cost, card.type)) return { ok: false, reason: 'Maná insuficiente.' };

    const isSpellLike = card.type === 'spell' || card.type === 'emergency';
    const spd = card.type === 'emergency' ? 'burst' : (card.spellSpeed || 'fast');

    if (!isSpellLike && G.phase !== 'main') return { ok: false, reason: 'Solo jugable en fase principal.' };
    if (isSpellLike && spd === 'slow' && (G.phase !== 'main' || G.stack.length > 0)) {
      return { ok: false, reason: 'Los hechizos Lentos requieren fase principal y Pila vacía.' };
    }

    const lIdx = typeof targetSpec.laneIdx === 'number' ? targetSpec.laneIdx : -1;
    const lane = lIdx >= 0 ? G.lanes[lIdx] : null;

    if (['unit', 'champion', 'mecha'].includes(card.type)) {
      if (!lane || !E.canCardEnterLane(card, lane, lane.units[side], G)) {
        return { ok: false, reason: 'Carril no válido para esta unidad.' };
      }
      E.spendMana(G, side, cost, card.type);
      S.hand.splice(hIdx, 1);

      const newUnit = E.createUnitInstance(G, side, baseCard, { levelIdx: card._levelIndex || handEntry.levelIdx || 0 });
      E.applyInitialShieldFlags(G, newUnit);
      const existing = lane.units[side];

      if (existing && card.type === 'mecha') {
        newUnit.pilot = existing;
        lane.units[side] = newUnit;
        trackUnitSummoned(G, side, baseCard);
        E.logEvt(G, `🤖 "${card.name}" entró Pilotado por "${E.getUnitActiveFace(G, existing)?.name}" en ${lane.label}.`);
        fireUnitTrigger(G, newUnit, lIdx, 'on_play', targetSpec);
        fireUnitTrigger(G, newUnit, lIdx, 'on_pilot', targetSpec);
      } else if (existing && G.cardMap.get(existing.baseCardId)?.type === 'mecha' && !existing.pilot) {
        existing.pilot = newUnit;
        trackUnitSummoned(G, side, baseCard);
        E.logEvt(G, `🧑‍🚀 "${card.name}" entró a la cabina del Mecha en ${lane.label}.`);
        fireUnitTrigger(G, newUnit, lIdx, 'on_play', targetSpec);
        fireUnitTrigger(G, existing, lIdx, 'on_pilot', targetSpec);
      } else {
        lane.units[side] = newUnit;
        trackUnitSummoned(G, side, baseCard);
        E.logEvt(G, `▶ "${card.name}" se plantó en ${lane.label}.`);
        fireUnitTrigger(G, newUnit, lIdx, 'on_play', targetSpec);
      }

      E.checkAllLevelUps(G);
      passPriorityAfterMainAction(G, side);
      return { ok: true };
    }

    if (card.type === 'equipment') {
      const ally = lane?.units[side];
      if (!ally) return { ok: false, reason: 'Selecciona un aliado en mesa para equipar.' };
      E.spendMana(G, side, cost, card.type);
      S.hand.splice(hIdx, 1);
      if (ally.equipment && S.hand.length < 10) {
        S.hand.push({ uid: E.uid('eqsw'), cardId: ally.equipment.cardId, levelIdx: ally.equipment.levelIdx || 0, costMod: 0, zeroCost: false });
      }
      ally.equipment = E.createEquipmentInstance(baseCard.id, card._levelIndex || handEntry.levelIdx || 0, ally);
      const eqFace = E.getEquipmentActiveFace(G, ally.equipment);
      if ((eqFace?.keywords || []).some(k => k.id === 'barrier')) ally.barrier = true;
      if ((eqFace?.keywords || []).some(k => k.id === 'spellshield')) ally.spellshield = true;
      trackSupportCardPlayed(G, side, baseCard);
      E.logEvt(G, `⚔ "${eqFace?.name || card.name}" equipado a "${E.getUnitActiveFace(G, ally)?.name}".`);
      (eqFace?.blocks || []).filter(b => b.trigger === 'on_play').forEach(b => {
        executeSingleBlock(G, { side, sourceCard: baseCard, sourceUnit: ally, laneIdx: lIdx, targetSpec }, b);
      });
      E.checkAllLevelUps(G);
      passPriorityAfterMainAction(G, side);
      return { ok: true };
    }

    if (card.type === 'terrain') {
      if (!lane || lane.kind !== 'land') return { ok: false, reason: 'Los Terrenos solo van en los 4 carriles de Tierra.' };
      E.spendMana(G, side, cost, card.type);
      S.hand.splice(hIdx, 1);
      lane.terrain = E.createTerrainInstance(baseCard.id, side, card._levelIndex || handEntry.levelIdx || 0);
      const tFace = E.getTerrainActiveFace(G, lane.terrain);
      trackSupportCardPlayed(G, side, baseCard);
      E.logEvt(G, `⛰ Terreno "${tFace?.name || card.name}" activado en ${lane.label}.`);
      (tFace?.blocks || []).filter(b => b.trigger === 'on_play').forEach(b => {
        executeSingleBlock(G, { side, sourceCard: baseCard, sourceUnit: null, laneIdx: lIdx, targetSpec }, b);
      });
      E.checkAllLevelUps(G);
      passPriorityAfterMainAction(G, side);
      return { ok: true };
    }

    // Hechizos y Técnicas de Emergencia (usan la cara evolucionada desbloqueada)
    E.spendMana(G, side, cost, card.type);
    S.hand.splice(hIdx, 1);
    trackSupportCardPlayed(G, side, baseCard);
    E.getSideUnits(G, side).forEach(u => fireUnitTrigger(G, u, u._laneIdx, 'on_spell_cast', targetSpec));
    const lvTag = (card._totalLevels || 1) > 1 ? ` (Nv.${(card._levelIndex || 0) + 1})` : '';

    if (spd === 'burst') {
      E.logEvt(G, `⚡ Ráfaga "${card.name}"${lvTag} resuelta al instante.`);
      resolveSpellBlocks(G, side, card, baseCard, targetSpec);
      finalizeSpellGraveyard(G, side, card);
      if (!G.winner && G.phase !== 'discover') { G.consecutivePasses = 0; G.priority = side; }
      return { ok: true };
    }

    if (G.phase !== 'stack_response') {
      G.stackReturnPhase = G.phase;
      G.phase = 'stack_response';
    }
    G.stack.push({ id: E.uid('stk'), side, card, baseCard, targetSpec });
    G.consecutivePasses = 0;
    G.priority = E.opp(side);
    E.logEvt(G, `🌀 "${card.name}"${lvTag} entró en la Pila.`);
    return { ok: true };
  }

  function resolveSpellBlocks(G, side, spellFace, baseCard, targetSpec) {
    const lIdx = typeof targetSpec?.laneIdx === 'number' ? targetSpec.laneIdx : -1;
    (spellFace.blocks || []).forEach(b => {
      executeSingleBlock(G, { side, sourceCard: baseCard || spellFace, sourceUnit: null, laneIdx: lIdx, targetSpec }, b);
    });
  }

  function finalizeSpellGraveyard(G, side, card) {
    const S = G.sides[side];
    if (card._originalChampId) {
      S.deck = E.shuffle([...S.deck, { uid: E.uid('chb'), cardId: card._originalChampId, levelIdx: 0, costMod: 0, zeroCost: false }]);
    } else if (card.type !== 'emergency') {
      S.graveyard.unshift({ uid: E.uid('grv'), cardId: card.id, levelIdx: card._levelIndex || 0, name: card.name });
    }
  }

  function resolveEntireStack(G) {
    while (G.stack.length > 0 && !G.winner) {
      const item = G.stack.pop();
      E.logEvt(G, `✦ Resolviendo de la Pila: "${item.card.name}".`);
      resolveSpellBlocks(G, item.side, item.card, item.baseCard, item.targetSpec);
      finalizeSpellGraveyard(G, item.side, item.card);
      if (G.phase === 'discover') return;
    }
    if (G.winner) return;
    if (G.stackReturnPhase === 'combat_resolve') resolveCombatDamage(G);
    else if (G.stackReturnPhase === 'combat_block') { G.phase = 'combat_block'; G.priority = G.combat.defenderSide; }
    else { G.phase = 'main'; G.consecutivePasses = 0; }
  }

  function castCommander(G, side, laneIdx, targetSpec = {}) {
    if (G.winner || G.phase !== 'main' || G.priority !== side) return { ok: false };
    const cz = G.sides[side].commandZone;
    if (!cz || !cz.inZone) return { ok: false };
    const card = G.cardMap.get(cz.cardId);
    const lane = G.lanes[laneIdx];
    const cost = E.getCommanderCost(G, side);
    if (!card || !lane || !E.canAffordCard(G, side, cost, 'champion')) return { ok: false };
    if (!E.canCardEnterLane(card, lane, lane.units[side], G)) return { ok: false };

    E.spendMana(G, side, cost, 'champion');
    cz.inZone = false;
    cz.timesCast += 1;

    const cmdUnit = E.createUnitInstance(G, side, card, { isCommander: true, levelIdx: cz.savedLevelIdx });
    E.applyInitialShieldFlags(G, cmdUnit);
    const existing = lane.units[side];
    if (existing && G.cardMap.get(existing.baseCardId)?.type === 'mecha' && !existing.pilot) {
      existing.pilot = cmdUnit;
      fireUnitTrigger(G, existing, laneIdx, 'on_pilot', targetSpec);
    } else {
      lane.units[side] = cmdUnit;
    }
    trackUnitSummoned(G, side, card);
    E.logEvt(G, `👑 Commander "${E.getUnitActiveFace(G, cmdUnit)?.name}" saltó al campo en ${lane.label}.`);
    fireUnitTrigger(G, cmdUnit, laneIdx, 'on_play', targetSpec);
    E.checkAllLevelUps(G);
    passPriorityAfterMainAction(G, side);
    return { ok: true };
  }

  function useCommanderOrder(G, side, targetSpec = {}) {
    if (G.winner || G.phase !== 'main' || G.priority !== side) return { ok: false };
    const cz = G.sides[side].commandZone;
    if (!cz || !cz.inZone || cz.orderCooldownLeft > 0) return { ok: false };
    const card = G.cardMap.get(cz.cardId);
    const orders = (card?.commanderBlocks || []).filter(b => b.trigger === 'cmd_order');
    if (!orders.length) return { ok: false };
    const cost = Number(orders[0].manaCost) || 0;
    if (!E.canAffordCard(G, side, cost, 'unit')) return { ok: false };

    E.spendMana(G, side, cost, 'unit');
    cz.orderCooldownLeft = Math.max(1, Number(orders[0].cooldown) || 1);
    E.logEvt(G, `👑 Orden de Mando activada por "${card.name}".`);
    orders.forEach(b => executeSingleBlock(G, { side, sourceCard: card, sourceUnit: null, laneIdx: targetSpec.laneIdx ?? -1, targetSpec }, b));
    passPriorityAfterMainAction(G, side);
    return { ok: true };
  }

  function activateUnitTap(G, side, laneIdx, targetSpec = {}) {
    if (G.winner || G.phase !== 'main' || G.priority !== side) return { ok: false };
    const u = G.lanes[laneIdx]?.units[side];
    if (!u || u.exhausted || u.stunned || u.silenced) return { ok: false };
    const eff = E.getUnitEffective(G, u, laneIdx);
    const taps = eff.blocks.filter(b => b.trigger === 'activate_tap');
    if (!taps.length) return { ok: false };
    const cost = Number(taps[0].manaCost) || 0;
    if (!E.canAffordCard(G, side, cost, 'unit')) return { ok: false };

    E.spendMana(G, side, cost, 'unit');
    u.exhausted = true;
    E.logEvt(G, `⚡ Habilidad activa de "${eff.face.name}" ejecutada.`);
    taps.forEach(b => executeSingleBlock(G, { side, sourceCard: eff.baseCard, sourceUnit: u, laneIdx, targetSpec }, b));
    passPriorityAfterMainAction(G, side);
    return { ok: true };
  }

  /* Despertar pagando Maná en mesa para Unidades/Campeones/Mechas, Equipamientos o Terrenos */
  function awakenBoardTarget(G, side, laneIdx, targetKind = 'unit') {
    if (G.winner || G.phase !== 'main' || G.priority !== side) return { ok: false };
    const ln = G.lanes[laneIdx];
    if (!ln) return { ok: false };

    if (targetKind === 'equipment') {
      const u = ln.units[side];
      const eq = u?.equipment;
      const eqCard = eq ? G.cardMap.get(eq.cardId) : null;
      if (!u || !eq || !eqCard || eq.levelIdx >= (eqCard.levels?.length || 1) - 1) return { ok: false };
      const rule = eqCard.levels[eq.levelIdx]?.levelUpRule;
      if (!rule || rule.templateId !== 'awaken_mana') return { ok: false };
      const cost = Math.max(1, Number(rule.goal) || 3);
      if (!E.canAffordCard(G, side, cost, 'equipment')) return { ok: false };
      E.spendMana(G, side, cost, 'equipment');
      E.levelUpEquipment(G, u, laneIdx);
      passPriorityAfterMainAction(G, side);
      return { ok: true };
    }

    if (targetKind === 'terrain') {
      const tr = ln.terrain;
      const tCard = tr && tr.owner === side ? G.cardMap.get(tr.cardId) : null;
      if (!tr || !tCard || tr.levelIdx >= (tCard.levels?.length || 1) - 1) return { ok: false };
      const rule = tCard.levels[tr.levelIdx]?.levelUpRule;
      if (!rule || rule.templateId !== 'awaken_mana') return { ok: false };
      const cost = Math.max(1, Number(rule.goal) || 3);
      if (!E.canAffordCard(G, side, cost, 'unit')) return { ok: false };
      E.spendMana(G, side, cost, 'unit');
      E.levelUpTerrain(G, laneIdx);
      passPriorityAfterMainAction(G, side);
      return { ok: true };
    }

    const u = ln.units[side];
    if (!u || u.silenced) return { ok: false };
    const card = G.cardMap.get(u.baseCardId);
    if (!card || u.levelIdx >= (card.levels?.length || 1) - 1) return { ok: false };
    const rule = card.levels[u.levelIdx]?.levelUpRule;
    if (!rule || rule.templateId !== 'awaken_mana') return { ok: false };
    const cost = Math.max(1, Number(rule.goal) || 4);
    if (!E.canAffordCard(G, side, cost, 'unit')) return { ok: false };
    E.spendMana(G, side, cost, 'unit');
    E.levelUpUnit(G, u, laneIdx);
    passPriorityAfterMainAction(G, side);
    return { ok: true };
  }

  /* ------------------------------------------------------------------------
   * 4. COMBATE 1-4-1, PASAR TURNO Y HOOKS DE RONDA
   * ------------------------------------------------------------------------ */
  function canUnitBlockPair(G, defenderSide, atkLaneIdx, blockerLaneIdx) {
    const atkLn = G.lanes[atkLaneIdx];
    const blkLn = G.lanes[blockerLaneIdx];
    const B = blkLn?.units[defenderSide];
    if (!atkLn || !B || B.stunned) return false;
    if (atkLn.kind === 'air') return blockerLaneIdx === 0 || E.unitHasKeyword(G, B, 'flying', blockerLaneIdx);
    if (atkLn.kind === 'water') return blockerLaneIdx === 5 || E.unitHasKeyword(G, B, 'amphibious', blockerLaneIdx);
    return blkLn.kind === 'land';
  }

  function declareAttack(G, side, laneIndices) {
    if (G.winner || G.phase !== 'main' || G.priority !== side || G.attackToken !== side || G.attackUsedThisRound) return { ok: false };
    const validLanes = (laneIndices || []).filter(idx => {
      const u = G.lanes[idx]?.units[side];
      return u && !u.stunned && !u.exhausted && E.getUnitEffective(G, u, idx).atk > 0;
    });
    if (!validLanes.length) return { ok: false, reason: 'Selecciona al menos 1 atacante válido.' };

    G.attackUsedThisRound = true;
    const defSide = E.opp(side);
    const pairs = validLanes.map(idx => ({ atkLane: idx, blockerLane: null }));

    const landGuards = [1, 2, 3, 4].filter(i => {
      const dU = G.lanes[i].units[defSide];
      return dU && !dU.stunned && E.unitHasKeyword(G, dU, 'guard', i);
    });
    const landPairs = pairs
      .filter(p => G.lanes[p.atkLane].kind === 'land')
      .sort((a, b) => E.getUnitEffective(G, G.lanes[b.atkLane].units[side], b.atkLane).atk -
                      E.getUnitEffective(G, G.lanes[a.atkLane].units[side], a.atkLane).atk);
    landGuards.forEach((gLn, i) => { if (landPairs[i]) landPairs[i].blockerLane = gLn; });

    G.combat = { attackerSide: side, defenderSide: defSide, pairs };
    E.logEvt(G, `⚔ ${side === 'player' ? 'Declaraste' : 'La IA declaró'} ataque con ${pairs.length} unidad(es).`);

    validLanes.forEach(idx => {
      const u = G.lanes[idx].units[side];
      if (!u) return;
      u.stats.attacks += 1;
      fireUnitTrigger(G, u, idx, 'on_attack');
    });
    E.checkAllLevelUps(G);
    if (!G.winner) { G.phase = 'combat_block'; G.priority = defSide; }
    return { ok: true };
  }

  function assignBlocker(G, defenderSide, atkLaneIdx, blockerLaneIdx) {
    if (G.phase !== 'combat_block' || G.priority !== defenderSide || !G.combat) return false;
    const pair = G.combat.pairs.find(p => p.atkLane === atkLaneIdx);
    if (!pair) return false;
    if (blockerLaneIdx === null) { pair.blockerLane = null; return true; }
    if (!canUnitBlockPair(G, defenderSide, atkLaneIdx, blockerLaneIdx)) return false;
    G.combat.pairs.forEach(p => { if (p.blockerLane === blockerLaneIdx) p.blockerLane = null; });
    pair.blockerLane = blockerLaneIdx;
    return true;
  }

  function confirmBlocks(G, defenderSide) {
    if (G.phase !== 'combat_block' || !G.combat || G.combat.defenderSide !== defenderSide) return false;
    G.combat.pairs.forEach(p => {
      if (p.blockerLane !== null) {
        const bU = G.lanes[p.blockerLane]?.units[defenderSide];
        if (bU) fireUnitTrigger(G, bU, p.blockerLane, 'on_block');
      }
    });
    G.stackReturnPhase = 'combat_resolve';
    G.phase = 'stack_response';
    G.priority = G.combat.attackerSide;
    G.consecutivePasses = 0;
    return true;
  }

  function unitStrikeUnit(G, striker, sLane, target, tLane, allowOverwhelm = false) {
    if (!striker || !target) return;
    const effS = E.getUnitEffective(G, striker, sLane);
    const effT = E.getUnitEffective(G, target, tLane);
    if (effS.atk <= 0) return;

    const hpBefore = effT.hp;
    const res = E.dealDamageToUnit(G, target, tLane, effS.atk, {
      piercing: effS.kwMap.has('piercing'), lethal: effS.kwMap.has('lethal'), attackerUnit: striker
    });
    striker.stats.strikes += 1;
    fireUnitTrigger(G, striker, sLane, 'on_strike');
    if (res.killed) fireUnitTrigger(G, striker, sLane, 'on_kill');
    if (allowOverwhelm && effS.kwMap.has('overwhelm') && effS.atk > hpBefore) {
      E.dealDamageToNexus(G, target.owner, effS.atk - hpBefore, striker);
    }
  }

  function mutualUnitClash(G, unitA, laneA, unitB, laneB, allowOverwhelmA = true) {
    const effA = E.getUnitEffective(G, unitA, laneA);
    const effB = E.getUnitEffective(G, unitB, laneB);
    const hpB_before = effB.hp;

    if (effA.atk > 0) {
      const rA = E.dealDamageToUnit(G, unitB, laneB, effA.atk, {
        piercing: effA.kwMap.has('piercing'), lethal: effA.kwMap.has('lethal'), attackerUnit: unitA
      });
      unitA.stats.strikes += 1;
      if (G.lanes[laneA]?.units[unitA.owner]?.uid === unitA.uid) {
        fireUnitTrigger(G, unitA, laneA, 'on_strike');
        if (rA.killed) fireUnitTrigger(G, unitA, laneA, 'on_kill');
      }
      if (allowOverwhelmA && effA.kwMap.has('overwhelm') && effA.atk > hpB_before) {
        E.dealDamageToNexus(G, unitB.owner, effA.atk - hpB_before, unitA);
      }
    }

    if (effB.atk > 0) {
      const rB = E.dealDamageToUnit(G, unitA, laneA, effB.atk, {
        piercing: effB.kwMap.has('piercing'), lethal: effB.kwMap.has('lethal'), attackerUnit: unitB
      });
      unitB.stats.strikes += 1;
      if (G.lanes[laneB]?.units[unitB.owner]?.uid === unitB.uid) {
        fireUnitTrigger(G, unitB, laneB, 'on_strike');
        if (rB.killed) fireUnitTrigger(G, unitB, laneB, 'on_kill');
      }
    }
  }

  function strikeNexusDirect(G, A, atkLane, defSide) {
    const effA = E.getUnitEffective(G, A, atkLane);
    if (effA.atk <= 0 || G.winner) return;
    E.dealDamageToNexus(G, defSide, effA.atk, A);
    A.stats.strikes += 1;
    A.stats.nexusStrikes += 1;
    fireUnitTrigger(G, A, atkLane, 'on_strike');
    fireUnitTrigger(G, A, atkLane, 'on_nexus_hit');
  }

  function resolveCombatDamage(G) {
    if (!G.combat || G.winner) return;
    const { attackerSide, defenderSide, pairs } = G.combat;

    for (const pair of pairs) {
      if (G.winner) break;
      const A = G.lanes[pair.atkLane]?.units[attackerSide];
      if (!A || A.stunned) continue;
      const effA = E.getUnitEffective(G, A, pair.atkLane);
      const hasQuick  = effA.kwMap.has('quick_attack');
      const hasDouble = effA.kwMap.has('double_attack');

      if (pair.blockerLane === null) {
        strikeNexusDirect(G, A, pair.atkLane, defenderSide);
        if (hasDouble && !G.winner && G.lanes[pair.atkLane]?.units[attackerSide]?.uid === A.uid) {
          strikeNexusDirect(G, A, pair.atkLane, defenderSide);
        }
      } else {
        const B = G.lanes[pair.blockerLane]?.units[defenderSide];
        if (!B) {
          if (effA.kwMap.has('overwhelm')) strikeNexusDirect(G, A, pair.atkLane, defenderSide);
        } else if (hasQuick || hasDouble) {
          unitStrikeUnit(G, A, pair.atkLane, B, pair.blockerLane, true);
          const bAlive = G.lanes[pair.blockerLane]?.units[defenderSide]?.uid === B.uid;
          if (bAlive && hasDouble) mutualUnitClash(G, A, pair.atkLane, B, pair.blockerLane, true);
          else if (bAlive) unitStrikeUnit(G, B, pair.blockerLane, A, pair.atkLane, false);
          else if (!bAlive && hasDouble && effA.kwMap.has('overwhelm')) strikeNexusDirect(G, A, pair.atkLane, defenderSide);
        } else {
          mutualUnitClash(G, A, pair.atkLane, B, pair.blockerLane, true);
        }
      }
      if (G.lanes[pair.atkLane]?.units[attackerSide]?.uid === A.uid) A.exhausted = true;
      E.checkAllLevelUps(G);
    }

    G.combat = null;
    if (!G.winner && G.phase !== 'discover') {
      G.phase = 'main';
      G.priority = defenderSide;
      G.consecutivePasses = 0;
    }
  }

  function passAction(G, side) {
    if (G.winner || G.priority !== side) return false;
    if (G.phase === 'combat_block') return confirmBlocks(G, side);
    if (G.phase === 'stack_response') { resolveEntireStack(G); return true; }
    if (G.phase === 'main') {
      G.consecutivePasses += 1;
      if (G.consecutivePasses >= 2) endCurrentRound(G);
      else G.priority = E.opp(side);
      return true;
    }
    return false;
  }

  function pickDiscoverOption(G, cardId) {
    if (G.phase !== 'discover' || !G.pendingDiscover) return false;
    const { side, options, resumePhase, resumePriority } = G.pendingDiscover;
    const chosenId = options.includes(cardId) ? cardId : options[0];
    if (chosenId && G.sides[side].hand.length < 10) {
      G.sides[side].hand.push({ uid: E.uid('dsc'), cardId: chosenId, levelIdx: 0, costMod: 0, zeroCost: false });
      E.logEvt(G, `🔍 Descubriste "${G.cardMap.get(chosenId)?.name}".`);
    }
    G.pendingDiscover = null;
    G.phase = resumePhase || 'main';
    G.priority = resumePriority || side;
    if (G.phase === 'stack_response' && G.stack.length > 0) resolveEntireStack(G);
    return true;
  }

  function fireRoundStartHooks(G) {
    ['player', 'ai'].forEach(sd => {
      const cz = G.sides[sd].commandZone;
      if (cz && cz.inZone) {
        const cmdCard = G.cardMap.get(cz.cardId);
        (cmdCard?.commanderBlocks || []).filter(b => b.trigger === 'cmd_round').forEach(b => {
          executeSingleBlock(G, { side: sd, sourceCard: cmdCard, sourceUnit: null, laneIdx: -1 }, b);
        });
      }
      G.lanes.forEach(ln => {
        if (ln.terrain && ln.terrain.owner === sd) {
          const tFace = E.getTerrainActiveFace(G, ln.terrain);
          const tCard = G.cardMap.get(ln.terrain.cardId);
          (tFace?.blocks || []).filter(b => b.trigger === 'round_start').forEach(b => {
            executeSingleBlock(G, { side: sd, sourceCard: tCard, sourceUnit: null, laneIdx: ln.index }, b);
          });
        }
        if (ln.units[sd]) fireUnitTrigger(G, ln.units[sd], ln.index, 'round_start');
      });
    });
  }

  function fireCommanderAllyDied(G, side) {
    const cz = G.sides[side].commandZone;
    if (!cz || !cz.inZone || cz.allyDiedUsedThisRound) return;
    const cmdCard = G.cardMap.get(cz.cardId);
    const blks = (cmdCard?.commanderBlocks || []).filter(b => b.trigger === 'cmd_ally_died');
    if (!blks.length) return;
    cz.allyDiedUsedThisRound = true;
    blks.forEach(b => executeSingleBlock(G, { side, sourceCard: cmdCard, sourceUnit: null, laneIdx: -1 }, b));
  }

  function endCurrentRound(G) {
    ['player', 'ai'].forEach(sd => {
      G.lanes.forEach(ln => {
        if (ln.terrain && ln.terrain.owner === sd) {
          const tFace = E.getTerrainActiveFace(G, ln.terrain);
          const tCard = G.cardMap.get(ln.terrain.cardId);
          (tFace?.blocks || []).filter(b => b.trigger === 'round_end' || b.trigger === 'aura_lane').forEach(b => {
            if (b.trigger === 'round_end' || !['buff_stats', 'grant_keyword'].includes(b.action)) {
              executeSingleBlock(G, { side: sd, sourceCard: tCard, sourceUnit: null, laneIdx: ln.index }, b);
            }
          });
        }
        const u = ln.units[sd];
        if (!u) return;
        fireUnitTrigger(G, u, ln.index, 'round_end');

        const stillThere = ln.units[sd];
        if (stillThere && stillThere.burnStacks > 0) {
          const dmg = stillThere.burnStacks;
          stillThere.burnStacks = Math.max(0, stillThere.burnStacks - 1);
          E.dealDamageToUnit(G, stillThere, ln.index, dmg);
        }

        const survivor = ln.units[sd];
        if (survivor && E.unitHasKeyword(G, survivor, 'regen', ln.index)) {
          survivor.damage = 0;
        }
      });
    });
    if (!G.winner) E.startNewRound(G, false);
  }

  Object.assign(E, {
    ACTION_HANDLERS, checkLegoCondition, executeSingleBlock, fireUnitTrigger,
    fireRoundStartHooks, fireCommanderAllyDied, playHandCard, castCommander, useCommanderOrder,
    activateUnitTap, awakenBoardTarget, awakenChampionMana: (G, s, l) => awakenBoardTarget(G, s, l, 'unit'),
    canUnitBlockPair, declareAttack, assignBlocker, confirmBlocks, resolveCombatDamage,
    passAction, pickDiscoverOption, endCurrentRound
  });
})();
