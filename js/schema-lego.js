/* ==========================================================================
 * MÓDULO 1 (V2) — ESQUEMA UNIVERSAL DE NIVELES (1 A ∞), DICCIONARIO LEGO Y VISTA
 * Archivo: js/schema-lego.js
 * ========================================================================== */
(function () {
  'use strict';

  function uid(p = 'id') {
    return `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normKey(s) {
    return String(s ?? '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  function byId(arr, id) {
    return Array.isArray(arr) ? arr.find(x => x.id === id) || null : null;
  }

  function imgFrameStyle(frame) {
    const f = frame || {};
    const x = Number.isFinite(Number(f.x ?? f.posX)) ? Number(f.x ?? f.posX) : 50;
    const y = Number.isFinite(Number(f.y ?? f.posY)) ? Number(f.y ?? f.posY) : 25;
    const z = Number.isFinite(Number(f.zoom ?? f.scale)) && Number(f.zoom ?? f.scale) > 0 ? Number(f.zoom ?? f.scale) : 1;
    return `object-fit:cover;object-position:${x}% ${y}%;transform:scale(${z});transform-origin:${x}% ${y}%;`;
  }

  /* ------------------------------------------------------------------------
   * 1. CATÁLOGOS BASE (COLORES, CLASES, VELOCIDADES Y PALABRAS CLAVE)
   * ------------------------------------------------------------------------ */
  const COLORS = [
    { id: 'neutral', label: 'Incoloro', code: 'N', hex: '#94a3b8', pipClass: 'pip-neutral' },
    { id: 'red',     label: 'Rojo',     code: 'R', hex: '#f43f5e', pipClass: 'pip-red' },
    { id: 'blue',    label: 'Azul',     code: 'U', hex: '#38bdf8', pipClass: 'pip-blue' },
    { id: 'green',   label: 'Verde',    code: 'G', hex: '#22c55e', pipClass: 'pip-green' },
    { id: 'yellow',  label: 'Amarillo', code: 'Y', hex: '#facc15', pipClass: 'pip-yellow' },
    { id: 'purple',  label: 'Morado',   code: 'P', hex: '#c084fc', pipClass: 'pip-purple' },
    { id: 'black',   label: 'Negro',    code: 'B', hex: '#64748b', pipClass: 'pip-black' }
  ];

  const CARD_TYPES = [
    { id: 'champion',  label: 'Campeón',            icon: 'fa-crown',         color: '#facc15', inMainDeck: true,  hasStats: true },
    { id: 'unit',      label: 'Unidad',             icon: 'fa-user-shield',   color: '#38bdf8', inMainDeck: true,  hasStats: true },
    { id: 'mecha',     label: 'Mecha / Montura',    icon: 'fa-robot',         color: '#22d3ee', inMainDeck: true,  hasStats: true },
    { id: 'equipment', label: 'Equipamiento',       icon: 'fa-khanda',        color: '#fb923c', inMainDeck: true,  hasStats: true },
    { id: 'spell',     label: 'Hechizo',            icon: 'fa-wand-sparkles', color: '#c084fc', inMainDeck: true,  hasStats: false },
    { id: 'terrain',   label: 'Terreno',            icon: 'fa-mountain-sun',  color: '#4ade80', inMainDeck: true,  hasStats: false },
    { id: 'emergency', label: 'Emergencia (Escudo)',icon: 'fa-shield-heart',  color: '#fb7185', inMainDeck: false, hasStats: false },
    { id: 'token',     label: 'Token / Invocación', icon: 'fa-clone',         color: '#94a3b8', inMainDeck: false, hasStats: true }
  ];

  const SPELL_SPEEDS = [
    { id: 'burst', label: 'Ráfaga (Instantáneo)', short: 'Ráfaga', color: '#38bdf8' },
    { id: 'fast',  label: 'Rápido (En Pila)',     short: 'Rápido', color: '#facc15' },
    { id: 'slow',  label: 'Lento (Fuera combate)',short: 'Lento',  color: '#c084fc' }
  ];

  const KEYWORDS = [
    { id: 'quick_attack',  label: 'Ataque Rápido',      icon: 'fa-bolt',            color: '#38bdf8', hasValue: false },
    { id: 'double_attack', label: 'Doble Golpe',        icon: 'fa-angles-right',    color: '#facc15', hasValue: false },
    { id: 'overwhelm',     label: 'Arrollar',           icon: 'fa-burst',           color: '#f97316', hasValue: false },
    { id: 'piercing',      label: 'Perforante',         icon: 'fa-crosshairs',      color: '#fb7185', hasValue: false },
    { id: 'lethal',        label: 'Letal',              icon: 'fa-skull-crossbones',color: '#a855f7', hasValue: false },
    { id: 'guard',         label: 'Guardia',            icon: 'fa-shield-halved',   color: '#fde047', hasValue: false },
    { id: 'armor',         label: 'Blindaje',           icon: 'fa-helmet-safety',   color: '#94a3b8', hasValue: true  },
    { id: 'barrier',       label: 'Barrera',            icon: 'fa-sun',             color: '#fde047', hasValue: false },
    { id: 'spellshield',   label: 'Escudo Hechizos',    icon: 'fa-wand-magic',      color: '#c084fc', hasValue: false },
    { id: 'regen',         label: 'Regeneración',       icon: 'fa-heart-pulse',     color: '#4ade80', hasValue: false },
    { id: 'flying',        label: 'Volador (Aire)',     icon: 'fa-feather-pointed', color: '#7dd3fc', hasValue: false },
    { id: 'amphibious',    label: 'Anfibio (Agua)',     icon: 'fa-water',           color: '#2dd4bf', hasValue: false }
  ];

  /* ------------------------------------------------------------------------
   * 2. PIEZAS DEL SISTEMA LEGO (DISPARADORES, CONDICIONES, ACCIONES, OBJETIVOS)
   * ------------------------------------------------------------------------ */
  const LEGO_TRIGGERS = [
    { id: 'on_play',       label: 'Al Entrar / Equipar',     short: 'Al Entrar' },
    { id: 'spell_resolve', label: 'Al Resolver Hechizo',     short: '' },
    { id: 'on_attack',     label: 'Al Declarar Ataque',      short: 'Al Atacar' },
    { id: 'on_block',      label: 'Al Bloquear',             short: 'Al Bloquear' },
    { id: 'on_strike',     label: 'Al Golpear',              short: 'Al Golpear' },
    { id: 'on_nexus_hit',  label: 'Al Golpear el Nexo',      short: 'Golpe al Nexo' },
    { id: 'on_kill',       label: 'Al Matar un Enemigo',     short: 'Al Matar' },
    { id: 'on_survive',    label: 'Al Sobrevivir a Daño',    short: 'Al Sobrevivir' },
    { id: 'last_breath',   label: 'Último Aliento (Morir)',  short: 'Último Aliento' },
    { id: 'on_pilot',      label: 'Al Sincronizar (Piloto)', short: 'Al Pilotar' },
    { id: 'on_spell_cast', label: 'Al Lanzar un Hechizo',    short: 'Al Lanzar Hechizo' },
    { id: 'round_start',   label: 'Inicio de Ronda',         short: 'Inicio de Ronda' },
    { id: 'round_end',     label: 'Fin de Ronda',            short: 'Fin de Ronda' },
    { id: 'activate_tap',  label: 'Activar [⚡] (Agotar)',   short: 'Activar' },
    { id: 'aura_lane',     label: 'Aura de Carril (Terreno)',short: 'Aura Carril' },
    { id: 'aura_board',    label: 'Aura de Mesa Aliada',     short: 'Aura Mesa' }
  ];

  const CMD_TRIGGERS = [
    { id: 'cmd_passive',   label: 'Pasiva Continua desde el Trono', short: 'Trono (Pasiva)' },
    { id: 'cmd_round',     label: 'Inicio de Ronda desde el Trono', short: 'Trono (Ronda)' },
    { id: 'cmd_ally_died', label: '1 vez/ronda al morir un aliado', short: 'Trono (Aliado muere)' },
    { id: 'cmd_order',     label: 'Orden Activa [⚡] desde Trono',  short: 'Orden de Mando' }
  ];

  const LEGO_CONDITIONS = [
    { id: 'none',                label: 'Siempre (Sin condición)',               short: '' },
    { id: 'resonance_color',     label: 'Lealtad de Color (Otro aliado igual)',  short: '[Lealtad Color]' },
    { id: 'resonance_franchise', label: 'Resonancia de Franquicia',              short: '[Resonancia Franq.]' },
    { id: 'resonance_codex',     label: 'Sinergia de Códice (Comparte etiqueta)',short: '[Sinergia Códice]' },
    { id: 'is_piloted',          label: 'Si está Pilotada o Equipada',           short: '[Si está Equipada/Pilotada]' },
    { id: 'target_afflicted',    label: 'Si hay enemigo Aturdido o Quemado',     short: '[Rival Afligido]' },
    { id: 'in_flank_or_terrain', label: 'En Aire, Agua o Carril con Terreno',    short: '[Flanco/Terreno]' },
    { id: 'nexus_under_half',    label: 'Determinación (Tu Nexo ≤ 50% HP)',      short: '[Nexo ≤ 50%]' },
    { id: 'grave_3plus',         label: 'Cementerio con 3+ cartas',              short: '[Cementerio 3+]' }
  ];

  const LEGO_ACTIONS = [
    { id: 'deal_damage',     label: 'Infligir daño',               aiIntent: 'harm', needsAmount: true },
    { id: 'drain',           label: 'Drenar vida (Daño + Cura)',   aiIntent: 'harm', needsAmount: true },
    { id: 'stun',            label: 'Aturdir',                     aiIntent: 'harm' },
    { id: 'burn',            label: 'Aplicar Quemadura / Rad.',    aiIntent: 'harm', needsAmount: true },
    { id: 'silence',         label: 'Silenciar',                   aiIntent: 'harm', needsDuration: true },
    { id: 'push_lane',       label: 'Desplazar / Empujar carril',  aiIntent: 'harm', needsLaneDest: true },
    { id: 'hunt_duel',       label: 'Cazar (Forzar duelo 1v1)',    aiIntent: 'harm' },
    { id: 'devour',          label: 'Devorar aliado (+Stats)',     aiIntent: 'help' },
    { id: 'capture',         label: 'Capturar unidad',             aiIntent: 'harm' },
    { id: 'spawn_clone',     label: 'Invocar Token / Clon',        aiIntent: 'help', needsAmount: true, needsTokenRef: true },
    { id: 'buff_stats',      label: 'Modificar +ATK / +HP',        aiIntent: 'help', needsStats: true,  needsDuration: true },
    { id: 'grant_keyword',   label: 'Otorgar Palabra Clave',       aiIntent: 'help', needsKeyword: true,needsDuration: true },
    { id: 'heal',            label: 'Curar vida',                  aiIntent: 'help', needsAmount: true },
    { id: 'draw_cards',      label: 'Robar cartas',                aiIntent: 'help', needsAmount: true },
    { id: 'gain_spell_mana', label: 'Recargar Spell Mana',         aiIntent: 'help', needsAmount: true },
    { id: 'discover',        label: 'Descubrir carta (Elegir 1/3)',aiIntent: 'help', needsPoolFilter: true },
    { id: 'revive_grave',    label: 'Revivir del Cementerio',      aiIntent: 'help' },
    { id: 'reduce_cost',     label: 'Reducir coste en mano',       aiIntent: 'help', needsAmount: true },
    { id: 'destroy_equip',   label: 'Destruir Equipo o Terreno',   aiIntent: 'harm' }
  ];

  const LEGO_TARGETS = [
    { id: 'self',            label: 'A mí mismo' },
    { id: 'front_enemy',     label: 'Enemigo enfrente' },
    { id: 'chosen_enemy',    label: '1 Enemigo elegido' },
    { id: 'weakest_enemy',   label: 'Enemigo más débil' },
    { id: 'strongest_enemy', label: 'Enemigo más fuerte' },
    { id: 'lane_enemies',    label: 'Enemigo en este carril' },
    { id: 'all_enemies',     label: 'Todos los enemigos' },
    { id: 'chosen_ally',     label: '1 Aliado elegido' },
    { id: 'other_allies',    label: 'Tus demás aliados' },
    { id: 'all_allies',      label: 'Todos tus aliados' },
    { id: 'synergy_allies',  label: 'Aliados con Sinergia' },
    { id: 'lane_all_units',  label: 'Todas las unidades del carril' },
    { id: 'enemy_nexus',     label: 'Nexo enemigo' },
    { id: 'ally_nexus',      label: 'Tu Nexo' },
    { id: 'player_hand',     label: 'Tu Mano' }
  ];

  /* 24 Plantillas Universales de Subida de Nivel */
  const LEVELUP_TEMPLATES = [
    { id: 'strikes_dealt',     label: 'Golpear X veces',                        needsGoal: true },
    { id: 'attacks_declared',  label: 'Declarar ataque X veces',                needsGoal: true },
    { id: 'nexus_strikes',     label: 'Golpear el Nexo rival X veces',          needsGoal: true },
    { id: 'direct_kills',      label: 'Destruir X enemigos',                    needsGoal: true },
    { id: 'damage_dealt',      label: 'Infligir X+ de daño total',              needsGoal: true },
    { id: 'damage_survived',   label: 'Sobrevivir a daño X veces',              needsGoal: true },
    { id: 'reach_atk',         label: 'Alcanzar X+ de Ataque',                  needsGoal: true },
    { id: 'reach_hp',          label: 'Alcanzar X+ de Vida',                    needsGoal: true },
    { id: 'piloted_equipped',  label: 'Estar Pilotado o Equipado',              needsGoal: false },
    { id: 'devour_allies',     label: 'Devorar X aliados',                      needsGoal: true },
    { id: 'board_presence',    label: 'Controlar X+ aliados (con etiqueta opc.)',needsGoal: true, needsTag: true },
    { id: 'companion_present', label: 'Tener en mesa a compañero / etiqueta',   needsGoal: false,needsTag: true },
    { id: 'terrain_or_flank',  label: 'Estar en Terreno, Aire o Agua',          needsGoal: false },
    { id: 'graveyard_count',   label: 'Tener X+ cartas en tu Cementerio',       needsGoal: true },
    { id: 'nexus_critical',    label: 'Tu Nexo tiene X o menos de vida',        needsGoal: true },
    { id: 'empty_hand',        label: 'Quedarte con 0 cartas en mano',          needsGoal: false },
    { id: 'mana_or_round',     label: 'Llegar a la Ronda X+',                   needsGoal: true },
    { id: 'cards_played',      label: 'Jugar X+ Hechizos/Equipos/Terrenos',     needsGoal: true, needsTag: true, supportsReset: true },
    { id: 'units_summoned',    label: 'Invocar X+ Unidades (con etiqueta opc.)',needsGoal: true, needsTag: true, supportsReset: true },
    { id: 'afflictions_done',  label: 'Aturdir/Quemar/Silenciar/Empujar X veces',needsGoal: true, supportsReset: true },
    { id: 'nexus_threshold',   label: 'Curar o Drenar X+ de vida',              needsGoal: true, supportsReset: true },
    { id: 'units_died',        label: 'Han muerto X+ unidades',                 needsGoal: true, supportsReset: true },
    { id: 'shields_broken',    label: 'Se han roto X+ Escudos',                 needsGoal: true, supportsReset: true },
    { id: 'awaken_mana',       label: 'Despertar Activo: Pagar X💎 en mesa',    needsGoal: true }
  ];

  /* ------------------------------------------------------------------------
   * 3. CONSTRUCTORES Y NORMALIZACIÓN UNIVERSAL DE NIVELES (1 A ∞)
   * ------------------------------------------------------------------------ */
  function createLegoBlock(trigger = 'on_play') {
    return {
      id: uid('blk'),
      trigger,
      condition: 'none',
      action: 'deal_damage',
      target: trigger === 'cmd_passive' ? 'synergy_allies' : 'chosen_enemy',
      amount: 2,
      atkMod: 1,
      hpMod: 1,
      keywordId: 'quick_attack',
      duration: 'permanent',
      laneDest: 'adjacent',
      poolFilter: 'any',
      tokenRef: 'self_copy',
      manaCost: 1,
      cooldown: 2
    };
  }

  function createLevelUpRule() {
    return {
      templateId: 'strikes_dealt',
      goal: 2,
      filterTag: '',
      resetOnDeath: false
    };
  }

  function createBlankLevel(type = 'unit', levelNum = 1, baseName = '') {
    const defaultTrigger = (type === 'spell' || type === 'emergency') ? 'spell_resolve'
      : type === 'terrain' ? 'aura_lane' : 'on_play';
    const labelName = baseName
      ? (levelNum === 1 ? baseName : `${baseName} (Nv.${levelNum})`)
      : (levelNum === 1 ? '' : `Nivel ${levelNum}`);

    return {
      id: uid('lv'),
      name: labelName,
      image: '',
      imgFrame: { x: 50, y: 25, zoom: 1 },
      atk: type === 'equipment' ? 1 : (type === 'mecha' ? 3 : 2),
      hp:  type === 'equipment' ? 1 : (type === 'mecha' ? 4 : 3),
      pilotBonusAtk: 2,
      pilotBonusHp: 2,
      spellSpeed: type === 'emergency' ? 'burst' : 'fast',
      keywords: [],
      blocks: (type === 'spell' || type === 'emergency' || type === 'terrain') ? [createLegoBlock(defaultTrigger)] : [],
      levelUpRule: createLevelUpRule()
    };
  }

  /* Toda carta nueva nace en Nivel 1 (sin evoluciones forzadas). Puedes añadir N niveles con addCardLevel */
  function createBlankCard(type = 'unit') {
    const lv0 = createBlankLevel(type, 1, '');
    const card = {
      id: uid('crd'),
      type,
      name: '',
      color: 'neutral',
      cost: type === 'emergency' || type === 'token' ? 0 : 2,
      franchiseName: '',
      codexTags: [],
      signatureSpellId: '',
      commanderBlocks: [],
      levels: [lv0],
      updatedAt: Date.now()
    };
    syncRootFromLevel0(card);
    return card;
  }

  function syncRootFromLevel0(card) {
    if (!card || !Array.isArray(card.levels) || card.levels.length === 0) return card;
    const lv0 = card.levels[0];
    if (lv0.name || !card.name) card.name = lv0.name || card.name || '';
    else lv0.name = card.name;

    card.image         = lv0.image || '';
    card.imgFrame      = Object.assign({ x: 50, y: 25, zoom: 1 }, lv0.imgFrame || {});
    card.atk           = Number(lv0.atk ?? 0);
    card.hp            = Number(lv0.hp ?? 1);
    card.pilotBonusAtk = Number(lv0.pilotBonusAtk ?? 2);
    card.pilotBonusHp  = Number(lv0.pilotBonusHp ?? 2);
    card.spellSpeed    = lv0.spellSpeed || (card.type === 'emergency' ? 'burst' : 'fast');
    card.keywords      = Array.isArray(lv0.keywords) ? lv0.keywords : [];
    card.blocks        = Array.isArray(lv0.blocks) ? lv0.blocks : [];
    return card;
  }

  /* Convierte cualquier carta guardada (de 1 cara o múltiples niveles) al formato universal 1..∞ */
  function normalizeCard(raw) {
    if (!raw || typeof raw !== 'object') return createBlankCard('unit');
    const c = JSON.parse(JSON.stringify(raw));
    if (!byId(CARD_TYPES, c.type)) c.type = 'unit';
    if (!byId(COLORS, c.color)) c.color = 'neutral';
    c.cost = c.type === 'emergency' ? 0 : Math.max(0, Number(c.cost ?? 2));
    c.codexTags = Array.isArray(c.codexTags) ? c.codexTags.filter(Boolean) : [];
    c.commanderBlocks = Array.isArray(c.commanderBlocks) ? c.commanderBlocks : [];

    if (!Array.isArray(c.levels) || c.levels.length === 0) {
      c.levels = [{
        id: uid('lv'),
        name: c.name || '',
        image: c.image || '',
        imgFrame: Object.assign({ x: 50, y: 25, zoom: 1 }, c.imgFrame || {}),
        atk: Number(c.atk ?? (c.type === 'equipment' ? 1 : 2)),
        hp:  Number(c.hp ?? (c.type === 'equipment' ? 1 : 3)),
        pilotBonusAtk: Number(c.pilotBonusAtk ?? 2),
        pilotBonusHp:  Number(c.pilotBonusHp ?? 2),
        spellSpeed: c.spellSpeed || (c.type === 'emergency' ? 'burst' : 'fast'),
        keywords: Array.isArray(c.keywords) ? c.keywords : [],
        blocks:   Array.isArray(c.blocks) ? c.blocks : [],
        levelUpRule: createLevelUpRule()
      }];
    } else {
      c.levels = c.levels.map((lv, idx) => ({
        id: lv.id || uid('lv'),
        name: lv.name || (idx === 0 ? (c.name || '') : `${c.name || 'Carta'} (Nv.${idx + 1})`),
        image: lv.image ?? (idx === 0 ? (c.image || '') : ''),
        imgFrame: Object.assign({ x: 50, y: 25, zoom: 1 }, lv.imgFrame || (idx === 0 ? c.imgFrame : null) || {}),
        atk: Number(lv.atk ?? c.atk ?? 2),
        hp:  Number(lv.hp ?? c.hp ?? 3),
        pilotBonusAtk: Number(lv.pilotBonusAtk ?? c.pilotBonusAtk ?? 2),
        pilotBonusHp:  Number(lv.pilotBonusHp ?? c.pilotBonusHp ?? 2),
        spellSpeed: lv.spellSpeed || c.spellSpeed || (c.type === 'emergency' ? 'burst' : 'fast'),
        keywords: Array.isArray(lv.keywords) ? lv.keywords : [],
        blocks:   Array.isArray(lv.blocks) ? lv.blocks : [],
        levelUpRule: Object.assign(createLevelUpRule(), lv.levelUpRule || {})
      }));
    }

    syncRootFromLevel0(c);
    return c;
  }

  function addCardLevel(card) {
    if (!Array.isArray(card.levels) || card.levels.length === 0) normalizeCard(card);
    const prev = card.levels[card.levels.length - 1];
    const nextNum = card.levels.length + 1;
    const baseTitle = (card.levels[0]?.name || card.name || 'Carta').replace(/\s*\(Nv\.\d+\)\s*$/i, '');
    const copy = JSON.parse(JSON.stringify(prev));
    copy.id = uid('lv');
    copy.name = `${baseTitle} (Nv.${nextNum})`;
    if (byId(CARD_TYPES, card.type)?.hasStats) {
      copy.atk = Number(prev.atk ?? 0) + 1;
      copy.hp  = Number(prev.hp ?? 1) + 1;
    }
    copy.levelUpRule = createLevelUpRule();
    card.levels.push(copy);
    return card.levels.length - 1;
  }

  function removeCardLevel(card, levelIdx) {
    if (!Array.isArray(card.levels) || card.levels.length <= 1) return 0;
    const idx = Math.max(0, Math.min(card.levels.length - 1, Number(levelIdx) || 0));
    card.levels.splice(idx, 1);
    syncRootFromLevel0(card);
    return Math.max(0, Math.min(card.levels.length - 1, idx - 1));
  }

  /* Devuelve la cara efectiva del nivel solicitado (0..N-1) para cualquier clase de carta */
  function getCardLevelFace(card, levelIdx = 0) {
    if (!card) return null;
    const lvArr = Array.isArray(card.levels) && card.levels.length > 0 ? card.levels : null;
    if (!lvArr) return card;
    const clamped = Math.max(0, Math.min(lvArr.length - 1, Number(levelIdx) || 0));
    const lv = lvArr[clamped];
    return Object.assign({}, card, lv, {
      id: card.id,
      type: card.type,
      color: card.color,
      cost: card.cost,
      franchiseName: card.franchiseName,
      codexTags: card.codexTags,
      _levelIndex: clamped,
      _totalLevels: lvArr.length,
      _hasNextLevel: clamped < lvArr.length - 1
    });
  }

  /* ------------------------------------------------------------------------
   * 4. GENERADORES DE TEXTO LEGIBLE EN ESPAÑOL (BLOQUES LEGO Y LEVEL UP)
   * ------------------------------------------------------------------------ */
  function formatLegoBlockText(b) {
    if (!b || !b.action) return '';
    const trig = byId(LEGO_TRIGGERS, b.trigger) || byId(CMD_TRIGGERS, b.trigger);
    const cond = byId(LEGO_CONDITIONS, b.condition);
    const tgt  = byId(LEGO_TARGETS, b.target)?.label || '';
    const durTxt = b.duration === 'round' ? ' esta ronda' : '';

    let trigPrefix = '';
    if (b.trigger === 'activate_tap') trigPrefix = `Activar [${b.manaCost ?? 1}💎]: `;
    else if (b.trigger === 'cmd_order') trigPrefix = `Orden [${b.manaCost ?? 1}💎 · ${b.cooldown ?? 2}R]: `;
    else if (trig && trig.short) trigPrefix = `${trig.short}: `;

    const condPrefix = (cond && cond.short) ? `${cond.short} ` : '';
    let body = '';

    switch (b.action) {
      case 'deal_damage':     body = `Inflige ${b.amount ?? 1} de daño a ${tgt}`; break;
      case 'drain':           body = `Drena ${b.amount ?? 1} de vida a ${tgt}`; break;
      case 'stun':            body = `Aturde a ${tgt}`; break;
      case 'burn':            body = `Aplica Quemadura ${b.amount ?? 1} a ${tgt}`; break;
      case 'silence':         body = `Silencia a ${tgt}${durTxt}`; break;
      case 'push_lane': {
        const dest = b.laneDest === 'water' ? 'al Agua' : b.laneDest === 'air' ? 'al Aire' : 'a otro carril';
        body = `Empuja a ${tgt} ${dest}`;
        break;
      }
      case 'hunt_duel':       body = `Caza en duelo 1v1 a ${tgt}`; break;
      case 'devour':          body = `Devora a ${tgt} y suma sus stats`; break;
      case 'capture':         body = `Captura a ${tgt}`; break;
      case 'spawn_clone':     body = `Invoca ${b.amount ?? 1} copia(s)/Token`; break;
      case 'buff_stats': {
        const sa = Number(b.atkMod ?? 0) >= 0 ? `+${Number(b.atkMod ?? 0)}` : `${Number(b.atkMod ?? 0)}`;
        const sh = Number(b.hpMod ?? 0) >= 0 ? `+${Number(b.hpMod ?? 0)}` : `${Number(b.hpMod ?? 0)}`;
        body = `Otorga ${sa}/${sh} a ${tgt}${durTxt}`;
        break;
      }
      case 'grant_keyword': {
        const kw = byId(KEYWORDS, b.keywordId)?.label || b.keywordId;
        body = `Otorga ${kw} a ${tgt}${durTxt}`;
        break;
      }
      case 'heal':            body = `Cura ${b.amount ?? 1} a ${tgt}`; break;
      case 'draw_cards':      body = `Roba ${b.amount ?? 1} carta(s)`; break;
      case 'gain_spell_mana': body = `Recarga ${b.amount ?? 1} de Spell Mana`; break;
      case 'discover':        body = `Descubre 1 carta (${b.poolFilter && b.poolFilter !== 'any' ? b.poolFilter : 'cualquiera'})`; break;
      case 'revive_grave':    body = `Revive 1 aliado del Cementerio`; break;
      case 'reduce_cost':     body = `Reduce en ${b.amount ?? 1}💎 el coste en mano`; break;
      case 'destroy_equip':   body = `Destruye Equipo o Terreno rival`; break;
      default:                body = b.action;
    }
    return `${trigPrefix}${condPrefix}${body}.`;
  }

  function formatLevelUpRuleText(rule, nextLevelNum = 2) {
    if (!rule || !rule.templateId) return '';
    const g = Math.max(1, Number(rule.goal) || 1);
    const tag = rule.filterTag ? ` (${rule.filterTag})` : '';
    const seen = rule.resetOnDeath ? ' en mesa' : '';
    const map = {
      strikes_dealt:     `Golpea ${g} vez/veces`,
      attacks_declared:  `Ataca ${g} vez/veces`,
      nexus_strikes:     `Golpea el Nexo rival ${g} vez/veces`,
      direct_kills:      `Destruye ${g} enemigo(s)`,
      damage_dealt:      `Inflige ${g}+ de daño total`,
      damage_survived:   `Sobrevive a daño ${g} vez/veces`,
      reach_atk:         `Alcanza ${g}+ de Ataque`,
      reach_hp:          `Alcanza ${g}+ de Vida`,
      piloted_equipped:  `Estar Pilotado o Equipado`,
      devour_allies:     `Devora ${g} aliado(s)`,
      board_presence:    `Controla ${g}+ aliados${tag}`,
      companion_present: `Aliado "${rule.filterTag || 'clave'}" en mesa`,
      terrain_or_flank:  `Estar en Terreno, Aire o Agua`,
      graveyard_count:   `Ten ${g}+ cartas en tu Cementerio`,
      nexus_critical:    `Tu Nexo baja a ${g} o menos HP`,
      empty_hand:        `Mano vacía (0 cartas)`,
      mana_or_round:     `Llega a la Ronda ${g}+`,
      cards_played:      `Juega ${g}+ soportes/hechizos${tag}${seen}`,
      units_summoned:    `Invoca ${g}+ unidades${tag}${seen}`,
      afflictions_done:  `Aplica ${g}+ aflicciones${seen}`,
      nexus_threshold:   `Cura o Drena ${g}+ de vida${seen}`,
      units_died:        `Han muerto ${g}+ unidades${seen}`,
      shields_broken:    `Se han roto ${g}+ Escudos${seen}`,
      awaken_mana:       `Despertar: Pagar ${g}💎 en mesa`
    };
    return `▲ Nv.${nextLevelNum}: ${map[rule.templateId] || rule.templateId}`;
  }

  /* ------------------------------------------------------------------------
   * 5. VALIDADOR DE MAZOS (CLÁSICO 40C & COMMANDER 50-60C)
   * ------------------------------------------------------------------------ */
  function validateDeck(deck, allCards) {
    const errors = [];
    const cardMap = new Map((allCards || []).map(c => [c.id, c]));
    const isCmd = deck?.mode === 'commander';

    let totalCards = 0;
    let totalChamps = 0;
    const colorSet = new Set();
    const franMap = new Map();

    const registerMeta = (c) => {
      if (!c) return;
      if (c.color && c.color !== 'neutral') colorSet.add(c.color);
      if (c.franchiseName) {
        const k = normKey(c.franchiseName);
        if (k && !franMap.has(k)) franMap.set(k, c.franchiseName);
      }
    };

    if (isCmd) {
      const cmd = deck.commanderId ? cardMap.get(deck.commanderId) : null;
      if (!cmd || cmd.type !== 'champion') errors.push('Asigna 1 Campeón en la Zona de Mando (👑).');
      else registerMeta(cmd);
    }

    (deck?.cards || []).forEach(({ cardId, qty }) => {
      const c = cardMap.get(cardId);
      if (!c) return;
      const n = Math.max(0, Number(qty) || 0);
      totalCards += n;
      if (c.type === 'champion') totalChamps += n;
      if (n > 3) errors.push(`Máx. 3 copias de "${c.name}".`);
      if (isCmd && deck.commanderId === cardId) errors.push('El Commander no puede repetirse dentro del mazo.');
      registerMeta(c);
    });

    if (isCmd) {
      if (totalCards < 50 || totalCards > 60) errors.push(`Mazo Commander requiere entre 50 y 60 cartas (${totalCards}).`);
    } else {
      if (totalCards !== 40) errors.push(`Mazo Clásico requiere exactamente 40 cartas (${totalCards}/40).`);
      if (totalChamps > 6) errors.push(`Máx. 6 Campeones en Modo Clásico (${totalChamps}/6).`);
    }

    const shields = (deck?.emergencyTechIds || []).filter(id => cardMap.has(id)).length;
    if (shields < 3) errors.push(`Asigna las 3 Técnicas de Emergencia (${shields}/3).`);

    const usedColors = Array.from(colorSet);
    const usedFranchises = Array.from(franMap.values());

    if (deck?.restriction === 'color' && usedColors.length > 2) {
      errors.push(`Modo Color permite máx. 2 colores (${usedColors.length}).`);
    }
    if (deck?.restriction === 'franchise' && usedFranchises.length > 2) {
      errors.push(`Modo Franquicia permite máx. 2 franquicias (${usedFranchises.length}).`);
    }

    return { valid: errors.length === 0, errors, totalCards, totalChamps, usedColors, usedFranchises };
  }

  /* ------------------------------------------------------------------------
   * 6. RENDERIZADOR VISUAL UNIVERSAL DE CARTAS (SOPORTA 1 A ∞ NIVELES)
   * ------------------------------------------------------------------------ */
  function renderCardHTML(rawCard, opts = {}) {
    if (!rawCard) return '';
    const norm = normalizeCard(rawCard);
    const lvIdx = Math.max(0, Math.min(norm.levels.length - 1, Number(opts.levelIndex) || 0));
    const face = getCardLevelFace(norm, lvIdx);
    const showCmd = Boolean(opts.showCommander && norm.type === 'champion');

    const clr = byId(COLORS, norm.color) || COLORS[0];
    const typ = byId(CARD_TYPES, norm.type) || CARD_TYPES[1];
    const spd = (norm.type === 'spell' || norm.type === 'emergency') ? byId(SPELL_SPEEDS, face.spellSpeed) : null;
    const hasStats = typ.hasStats;
    const totalLv = norm.levels.length;
    const hasNextLv = !showCmd && lvIdx < totalLv - 1;

    const activeBlocks = showCmd ? (norm.commanderBlocks || []) : (face.blocks || []);

    return `
      <div class="w-[196px] h-[298px] rounded-2xl bg-[#0d131f] border-2 overflow-hidden flex flex-col justify-between shadow-xl select-none text-left"
           style="border-color:${clr.hex}">
        <!-- Cabecera: Coste + Nombre + Color -->
        <div class="px-2 py-1 bg-[#080c14] border-b border-white/10 flex items-center gap-1.5">
          <span class="w-5 h-5 rounded-full bg-sky-400 text-black font-black text-[10.5px] flex items-center justify-center flex-shrink-0">
            ${norm.type === 'emergency' ? 0 : norm.cost}
          </span>
          <div class="min-w-0 flex-1">
            <div class="text-[10.5px] font-black text-white truncate">${esc(face.name || 'Sin nombre')}</div>
          </div>
          <span class="tcg-mana-pip ${clr.pipClass}" style="width:15px;height:15px;font-size:8px;">${clr.code}</span>
        </div>

        <!-- Marco de Arte con Encuadre Manual + Insignias Dinámicas -->
        <div class="h-[112px] bg-[#060910] relative overflow-hidden flex items-center justify-center border-b border-white/10">
          ${face.image
            ? `<img src="${face.image}" class="w-full h-full pointer-events-none" style="${imgFrameStyle(face.imgFrame)}" />`
            : `<i class="fa-solid ${typ.icon} text-3xl opacity-30" style="color:${clr.hex}"></i>`}

          <div class="absolute top-1 left-1 flex flex-wrap gap-1">
            <span class="px-1.5 py-0.5 rounded bg-black/80 text-[8px] font-black" style="color:${typ.color}">
              <i class="fa-solid ${typ.icon} mr-0.5"></i>${esc(typ.label.split(' ')[0])}
            </span>
            ${spd ? `<span class="px-1.5 py-0.5 rounded bg-black/80 text-[8px] font-black" style="color:${spd.color}">${esc(spd.short)}</span>` : ''}
          </div>

          ${showCmd ? `
            <span class="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-amber-400 text-black text-[8px] font-black">👑 TRONO</span>
          ` : totalLv > 1 ? `
            <span class="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-amber-400 text-black text-[8px] font-black">Nv.${lvIdx + 1}/${totalLv}</span>
          ` : ''}

          ${(norm.franchiseName || norm.codexTags.length) ? `
            <div class="absolute bottom-1 left-1 right-1 flex gap-1 overflow-hidden">
              ${norm.franchiseName ? `<span class="px-1.5 py-0.2 rounded bg-black/80 text-[7.5px] font-bold text-amber-200 truncate">${esc(norm.franchiseName)}</span>` : ''}
              ${norm.codexTags.slice(0, 2).map(t => `<span class="px-1 py-0.2 rounded bg-black/75 text-[7.5px] text-slate-300 truncate">${esc(t)}</span>`).join('')}
            </div>` : ''}
        </div>

        <!-- Caja de Palabras Clave, Bloques LEGO y Condición de Subida (Solo si existe Nv siguiente) -->
        <div class="flex-1 p-2 bg-[#0b101b] flex flex-col justify-between overflow-y-auto gap-1">
          <div class="space-y-1">
            ${!showCmd && face.keywords?.length ? `
              <div class="flex flex-wrap gap-1">
                ${face.keywords.map(k => {
                  const m = byId(KEYWORDS, k.id);
                  return m ? `<span class="px-1.5 py-0.2 rounded bg-white/10 text-[8px] font-black" style="color:${m.color}">
                    <i class="fa-solid ${m.icon} mr-0.5"></i>${esc(m.label)}${m.hasValue ? ` ${k.value || 1}` : ''}
                  </span>` : '';
                }).join('')}
              </div>` : ''}

            ${norm.type === 'mecha' && !showCmd ? `
              <div class="text-[8.5px] font-bold text-cyan-300">🤖 Cabina Piloto: +${face.pilotBonusAtk ?? 2}⚔ / +${face.pilotBonusHp ?? 2}♥</div>
            ` : ''}

            <div class="space-y-0.5 text-[9px] leading-tight text-slate-200">
              ${activeBlocks.length === 0
                ? `<span class="text-slate-500 italic">${showCmd ? 'Sin habilidad de Trono.' : 'Sin efectos adicionales.'}</span>`
                : activeBlocks.map(b => `<div>• ${esc(formatLegoBlockText(b))}</div>`).join('')}
            </div>
          </div>

          ${hasNextLv ? `
            <div class="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/35 text-[8px] font-black text-amber-200 leading-tight">
              ${esc(formatLevelUpRuleText(face.levelUpRule, lvIdx + 2))}
            </div>` : ''}
        </div>

        <!-- Pie de Estadísticas -->
        <div class="px-2 py-1 bg-[#070a11] border-t border-white/10 flex items-center justify-between text-[10.5px] font-black">
          ${hasStats ? `
            <span class="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300">${norm.type === 'equipment' ? `+${face.atk}` : face.atk} ⚔</span>
            <span class="text-[8px] text-slate-500 uppercase">${esc(norm.type)}</span>
            <span class="px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-300">${norm.type === 'equipment' ? `+${face.hp}` : face.hp} ♥</span>
          ` : `
            <span class="text-[8.5px] text-slate-400 uppercase tracking-wide mx-auto">${esc(typ.label)}</span>
          `}
        </div>
      </div>
    `;
  }

  window.TCGSchema = {
    uid, normKey, byId, imgFrameStyle,
    COLORS, CARD_TYPES, SPELL_SPEEDS, KEYWORDS,
    LEGO_TRIGGERS, TRIGGERS: LEGO_TRIGGERS,
    CMD_TRIGGERS, COMMANDER_TRIGGERS: CMD_TRIGGERS,
    LEGO_CONDITIONS, CONDITIONS: LEGO_CONDITIONS,
    LEGO_ACTIONS, ACTIONS: LEGO_ACTIONS,
    LEGO_TARGETS, TARGETS: LEGO_TARGETS,
    LEVELUP_TEMPLATES, LEVEL_UP_TEMPLATES: LEVELUP_TEMPLATES,
    createLegoBlock, createLevelUpRule, createBlankLevel, createBlankCard,
    syncRootFromLevel0, normalizeCard, addCardLevel, removeCardLevel, getCardLevelFace,
    formatLegoBlockText, formatLevelUpRuleText, formatLevelUpText: formatLevelUpRuleText,
    validateDeck
  };

  window.TCGCardView = {
    render: renderCardHTML
  };
})();
