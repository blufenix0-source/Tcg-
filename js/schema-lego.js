/* ==========================================================================
 * MÓDULO 1B (V2) — ESQUEMA OFICIAL, ENCUADRE MANUAL, LEVEL UP V2 Y PLUG&PLAY
 * Archivo: tcg/js/schema-lego.js
 * ========================================================================== */
(function () {
  'use strict';

  /* ------------------------------------------------------------------------
   * 1. RUEDA OFICIAL DE 7 COLORES + INCOLORO (COMODÍN)
   * ------------------------------------------------------------------------ */
  const COLORS = [
    { id: 'red',     code: 'R', label: 'Rojo',     hex: '#ef4444', pipClass: 'pip-red',     theme: 'Agresión, Quemadura y daño directo' },
    { id: 'blue',    code: 'U', label: 'Azul',     hex: '#3b82f6', pipClass: 'pip-blue',    theme: 'Control, Aturdir, hechizos y robo' },
    { id: 'yellow',  code: 'Y', label: 'Amarillo', hex: '#facc15', pipClass: 'pip-yellow',  theme: 'Velocidad, Escudos, Energía y Luz' },
    { id: 'green',   code: 'G', label: 'Verde',    hex: '#22c55e', pipClass: 'pip-green',   theme: 'Colosos, Kaijus, Arrollar y vitalidad' },
    { id: 'white',   code: 'W', label: 'Blanco',   hex: '#f8fafc', pipClass: 'pip-white',   theme: 'Vanguardia, Guardia, Armas y orden' },
    { id: 'black',   code: 'B', label: 'Negro',    hex: '#64748b', pipClass: 'pip-black',   theme: 'Drenar, Devorar, Letal y Cementerio' },
    { id: 'purple',  code: 'P', label: 'Morado',   hex: '#a855f7', pipClass: 'pip-purple',  theme: 'Sistemas Hax, Capturar, Clones y distorsión' },
    { id: 'neutral', code: 'C', label: 'Incoloro', hex: '#94a3b8', pipClass: 'pip-neutral', theme: 'Comodín universal (apto en cualquier mazo)' }
  ];

  /* ------------------------------------------------------------------------
   * 2. CLASES DE CARTA Y VELOCIDADES DE HECHIZO
   * ------------------------------------------------------------------------ */
  const CARD_TYPES = [
    { id: 'champion',  label: 'Campeón',                 icon: 'fa-crown',         color: '#facc15', inMainDeck: true,  hasStats: true  },
    { id: 'unit',      label: 'Unidad / Seguidor',       icon: 'fa-user-shield',   color: '#e2e8f0', inMainDeck: true,  hasStats: true  },
    { id: 'mecha',     label: 'Mecha / Vehículo',        icon: 'fa-robot',         color: '#38bdf8', inMainDeck: true,  hasStats: true  },
    { id: 'equipment', label: 'Equipamiento',            icon: 'fa-khanda',        color: '#fb923c', inMainDeck: true,  hasStats: false },
    { id: 'spell',     label: 'Hechizo / Sistema',       icon: 'fa-wand-sparkles', color: '#c084fc', inMainDeck: true,  hasStats: false },
    { id: 'terrain',   label: 'Terreno (Carril Tierra)', icon: 'fa-mountain-sun',  color: '#22c55e', inMainDeck: true,  hasStats: false },
    { id: 'emergency', label: 'Técnica de Emergencia',   icon: 'fa-shield-halved', color: '#ef4444', inMainDeck: false, hasStats: false },
    { id: 'token',     label: 'Token / Invocación',      icon: 'fa-clone',         color: '#94a3b8', inMainDeck: false, hasStats: true  }
  ];

  const SPELL_SPEEDS = [
    { id: 'burst', label: 'Ráfaga', icon: 'fa-bolt', color: '#38bdf8', desc: 'Instantáneo: se resuelve sin respuesta y conservas el turno.' },
    { id: 'fast',  label: 'Rápido', icon: 'fa-wind', color: '#facc15', desc: 'Jugable en combate o en respuesta; usa la Pila central.' },
    { id: 'slow',  label: 'Lento',  icon: 'fa-fire', color: '#ef4444', desc: 'Solo fuera de combate en tu acción principal; alto impacto.' }
  ];

  /* ------------------------------------------------------------------------
   * 3. PALABRAS CLAVE OFICIALES (PLUG & PLAY: basta 1 línea para nuevas)
   *    aiRole + aiWeight permiten que la IA evalúe cualquier adición futura.
   * ------------------------------------------------------------------------ */
  const KEYWORDS = [
    // Ofensivas
    { id: 'quick_attack',  label: 'Ataque Rápido',      cat: 'offense', icon: 'fa-bolt',             color: '#38bdf8', hasValue: false, aiRole: 'aggro',   aiWeight: 6, desc: 'Al atacar, golpea antes que su bloqueador.' },
    { id: 'double_attack', label: 'Doble Golpe',        cat: 'offense', icon: 'fa-angles-right',     color: '#facc15', hasValue: false, aiRole: 'aggro',   aiWeight: 9, desc: 'Al atacar, golpea antes y vuelve a golpear en el paso normal.' },
    { id: 'overwhelm',     label: 'Arrollar',           cat: 'offense', icon: 'fa-meteor',           color: '#ef4444', hasValue: false, aiRole: 'aggro',   aiWeight: 6, desc: 'El daño sobrante sobre el bloqueador impacta al Nexo enemigo.' },
    { id: 'lethal',        label: 'Letal',              cat: 'offense', icon: 'fa-skull-crossbones', color: '#a855f7', hasValue: false, aiRole: 'control', aiWeight: 8, desc: 'Cualquier daño que inflija a una unidad la destruye (salvo Barrera).' },
    { id: 'piercing',      label: 'Perforante',         cat: 'offense', icon: 'fa-crosshairs',       color: '#fb923c', hasValue: false, aiRole: 'aggro',   aiWeight: 5, desc: 'Ignora Blindaje y Barrera; si destruye un Mecha daña en 2 a su piloto.' },

    // Defensivas
    { id: 'armor',         label: 'Blindaje',           cat: 'defense', icon: 'fa-shield',           color: '#94a3b8', hasValue: true, defaultVal: 1, aiRole: 'tank', aiWeight: 6, desc: 'Recibe X menos de daño de cualquier fuente.' },
    { id: 'spellshield',   label: 'Escudo de Hechizos', cat: 'defense', icon: 'fa-wand-magic',       color: '#c084fc', hasValue: false, aiRole: 'mid',     aiWeight: 6, desc: 'Anula el próximo hechizo o habilidad enemiga que la afecte.' },
    { id: 'barrier',       label: 'Barrera',            cat: 'defense', icon: 'fa-sun',              color: '#fde047', hasValue: false, aiRole: 'mid',     aiWeight: 6, desc: 'Anula la próxima instancia de daño que fuera a recibir.' },
    { id: 'guard',         label: 'Guardia',            cat: 'defense', icon: 'fa-chess-rook',       color: '#f8fafc', hasValue: false, aiRole: 'tank',    aiWeight: 7, desc: 'Obliga a los atacantes terrestres rivales a enfrentarla primero.' },
    { id: 'regen',         label: 'Regeneración',       cat: 'defense', icon: 'fa-heart-pulse',      color: '#22c55e', hasValue: false, aiRole: 'tank',    aiWeight: 7, desc: 'Al final de la ronda cura toda su vida si sobrevivió.' },

    // De Zona / Flanco
    { id: 'flying',        label: 'Volador',            cat: 'lane',    icon: 'fa-feather-pointed',  color: '#7dd3fc', hasValue: false, aiRole: 'flank',   aiWeight: 7, desc: 'Puede plantarse, atacar y bloquear en el Carril 1 (Aéreo) además de Tierra.' },
    { id: 'amphibious',    label: 'Anfibio',            cat: 'lane',    icon: 'fa-water',            color: '#2dd4bf', hasValue: false, aiRole: 'flank',   aiWeight: 7, desc: 'Puede plantarse, atacar y bloquear en el Carril 6 (Acuático) además de Tierra.' }
  ];

  /* ------------------------------------------------------------------------
   * 4. BLOQUES LEGO DE HABILIDADES (PLUG & PLAY)
   * ------------------------------------------------------------------------ */
  const LEGO_TRIGGERS = [
    { id: 'on_play',       scope: 'field',     label: 'Al Entrar al Campo' },
    { id: 'on_attack',     scope: 'field',     label: 'Al Atacar' },
    { id: 'on_strike',     scope: 'field',     label: 'Al Golpear' },
    { id: 'on_nexus_hit',  scope: 'field',     label: 'Al Golpear el Nexo rival' },
    { id: 'on_block',      scope: 'field',     label: 'Al Bloquear' },
    { id: 'on_kill',       scope: 'field',     label: 'Al Matar un enemigo' },
    { id: 'on_survive',    scope: 'field',     label: 'Al Sobrevivir a daño' },
    { id: 'last_breath',   scope: 'field',     label: 'Último Aliento (Al morir)' },
    { id: 'on_pilot',      scope: 'mecha',     label: 'Sincronización (Al ser Pilotado)' },
    { id: 'activate_tap',  scope: 'field',     label: 'Activar / Agotar [⚡]', usesManaCost: true },
    { id: 'round_start',   scope: 'field',     label: 'Inicio de Ronda' },
    { id: 'round_end',     scope: 'field',     label: 'Fin de Ronda' },
    { id: 'on_spell_cast', scope: 'field',     label: 'Cuando lanzas un Hechizo' },
    { id: 'aura_lane',     scope: 'terrain',   label: 'Aura Continua en este Carril' },
    { id: 'aura_board',    scope: 'field',     label: 'Aura Continua en tu Mesa' },
    { id: 'spell_resolve', scope: 'spell',     label: 'Al Resolver' },
    { id: 'cmd_passive',   scope: 'commander', label: 'Trono (Pasiva continua en Zona de Mando)' },
    { id: 'cmd_round',     scope: 'commander', label: 'Trono (Cada Inicio de Ronda)' },
    { id: 'cmd_ally_died', scope: 'commander', label: 'Trono (1 vez por ronda al morir un aliado)' },
    { id: 'cmd_order',     scope: 'commander', label: 'Orden de Mando Activa [⚡]', usesManaCost: true, usesCooldown: true }
  ];

  const LEGO_CONDITIONS = [
    { id: 'none',                label: 'Siempre (Sin requisito extra)' },
    { id: 'resonance_color',     label: 'Resonancia de Color (Otro aliado comparte mi Color)' },
    { id: 'resonance_franchise', label: 'Lealtad de Franquicia (Otro aliado comparte mi Franquicia)' },
    { id: 'resonance_codex',     label: 'Sinergia de Códice (Otro aliado comparte Etiqueta Códice)' },
    { id: 'is_piloted',          label: 'Si esta unidad está Pilotada o Equipada' },
    { id: 'target_afflicted',    label: 'Si el objetivo está Aturdido o con Quemadura' },
    { id: 'in_flank_or_terrain', label: 'Si pelea en Carril Aéreo, Acuático o con Terreno activo' },
    { id: 'nexus_under_half',    label: 'Si tu Nexo tiene la mitad o menos de vida' },
    { id: 'grave_3plus',         label: 'Si hay 3 o más unidades en tu Cementerio' }
  ];

  /* aiIntent ('harm' | 'buff' | 'value' | 'board') guía automáticamente a la IA */
  const LEGO_ACTIONS = [
    { id: 'stun',            label: 'Aturdir objetivo',                      params: [],                               aiIntent: 'harm',  aiWeight: 7 },
    { id: 'drain',           label: 'Drenar X de vida',                      params: ['amount'],                       aiIntent: 'harm',  aiWeight: 8 },
    { id: 'push_lane',       label: 'Desplazar / Empujar de carril',         params: ['laneDest'],                     aiIntent: 'board', aiWeight: 6 },
    { id: 'hunt_duel',       label: 'Cazar / Forzar duelo 1v1',              params: [],                               aiIntent: 'harm',  aiWeight: 7 },
    { id: 'burn',            label: 'Aplicar Quemadura / Radiación X',       params: ['amount'],                       aiIntent: 'harm',  aiWeight: 7 },
    { id: 'silence',         label: 'Silenciar / Sellar Poder',              params: ['duration'],                     aiIntent: 'harm',  aiWeight: 7 },
    { id: 'devour',          label: 'Devorar aliado (absorber +Atk/+Vida)',  params: [],                               aiIntent: 'buff',  aiWeight: 6 },
    { id: 'discover',        label: 'Descubrir 1 de 3 cartas',               params: ['poolFilter'],                   aiIntent: 'value', aiWeight: 6 },
    { id: 'capture',         label: 'Capturar / Encerrar unidad',            params: [],                               aiIntent: 'harm',  aiWeight: 9 },
    { id: 'spawn_clone',     label: 'Clonar / Invocar en carril libre',      params: ['tokenRef', 'amount'],           aiIntent: 'board', aiWeight: 8 },
    { id: 'deal_damage',     label: 'Infligir X de daño',                    params: ['amount'],                       aiIntent: 'harm',  aiWeight: 8 },
    { id: 'buff_stats',      label: 'Otorgar +X / +Y estadísticas',          params: ['atkMod', 'hpMod', 'duration'],  aiIntent: 'buff',  aiWeight: 7 },
    { id: 'grant_keyword',   label: 'Otorgar Palabra Clave',                 params: ['keywordId', 'duration'],        aiIntent: 'buff',  aiWeight: 7 },
    { id: 'heal',            label: 'Curar X de vida',                       params: ['amount'],                       aiIntent: 'buff',  aiWeight: 5 },
    { id: 'draw_cards',      label: 'Robar X carta(s)',                      params: ['amount'],                       aiIntent: 'value', aiWeight: 7 },
    { id: 'gain_spell_mana', label: 'Recargar X de Spell Mana',              params: ['amount'],                       aiIntent: 'value', aiWeight: 6 },
    { id: 'revive_grave',    label: 'Revivir unidad desde tu Cementerio',    params: ['poolFilter'],                   aiIntent: 'board', aiWeight: 9 },
    { id: 'reduce_cost',     label: 'Reducir en X el coste de carta(s)',     params: ['amount', 'poolFilter'],         aiIntent: 'value', aiWeight: 6 },
    { id: 'destroy_equip',   label: 'Romper Equipamiento o Terreno rival',   params: [],                               aiIntent: 'harm',  aiWeight: 6 }
  ];

  const LEGO_TARGETS = [
    { id: 'self',            label: 'A mí mismo' },
    { id: 'front_enemy',     label: 'Enemigo enfrente en este carril' },
    { id: 'chosen_enemy',    label: '1 Enemigo elegido' },
    { id: 'weakest_enemy',   label: 'Enemigo más débil' },
    { id: 'strongest_enemy', label: 'Enemigo más fuerte' },
    { id: 'lane_enemies',    label: 'Enemigos en este carril' },
    { id: 'all_enemies',     label: 'Todos los enemigos' },
    { id: 'chosen_ally',     label: '1 Aliado elegido' },
    { id: 'other_allies',    label: 'Tus demás aliados' },
    { id: 'all_allies',      label: 'Todos tus aliados' },
    { id: 'synergy_allies',  label: 'Aliados de mi Franquicia / Color / Códice' },
    { id: 'lane_all_units',  label: 'Todas las unidades en este carril (Ambos lados)' },
    { id: 'enemy_nexus',     label: 'Nexo enemigo' },
    { id: 'ally_nexus',      label: 'Tu propio Nexo' },
    { id: 'player_hand',     label: 'Tu mano' }
  ];

  /* ------------------------------------------------------------------------
   * 5. CONDICIONES EXPANDIDAS DE LEVEL UP V2 (SIN FORZAR VISTO / GLOBAL)
   * ------------------------------------------------------------------------ */
  const LEVEL_UP_GROUPS = [
    { id: 'self',   label: '1. Hazañas Propias del Campeón' },
    { id: 'state',  label: '2. Estado Instantáneo en Mesa' },
    { id: 'match',  label: '3. Progreso de tu Estrategia en Partida' },
    { id: 'active', label: '4. Despertar Activo Pagando Maná' }
  ];

  const LEVEL_UP_TEMPLATES = [
    // Grupo 1: Hazañas Propias del Campeón
    { id: 'strikes_dealt',     group: 'self',   label: 'Golpear X veces',                        usesGoal: true,  defaultGoal: 2,  text: 'Golpeo {X} vez/veces' },
    { id: 'attacks_declared',  group: 'self',   label: 'Atacar X veces',                         usesGoal: true,  defaultGoal: 3,  text: 'Ataco {X} vez/veces' },
    { id: 'nexus_strikes',     group: 'self',   label: 'Golpear directamente al Nexo rival X veces', usesGoal: true, defaultGoal: 1, text: 'Golpeo al Nexo enemigo {X} vez/veces' },
    { id: 'direct_kills',      group: 'self',   label: 'Eliminar a X unidades enemigas',         usesGoal: true,  defaultGoal: 2,  text: 'Elimino a {X} enemigo(s)' },
    { id: 'damage_dealt',      group: 'self',   label: 'Infligir X+ de daño acumulado',          usesGoal: true,  defaultGoal: 10, text: 'Inflijo {X}+ de daño' },
    { id: 'damage_survived',   group: 'self',   label: 'Sobrevivir a recibir daño X veces',      usesGoal: true,  defaultGoal: 2,  text: 'Sobrevivo a recibir daño {X} vez/veces' },
    { id: 'reach_atk',         group: 'self',   label: 'Alcanzar X o más de Ataque',             usesGoal: true,  defaultGoal: 6,  text: 'Alcanzo {X}+ de Ataque' },
    { id: 'reach_hp',          group: 'self',   label: 'Alcanzar X o más de Vida',               usesGoal: true,  defaultGoal: 8,  text: 'Alcanzo {X}+ de Vida' },
    { id: 'piloted_equipped',  group: 'self',   label: 'Estar Equipado o Pilotando un Mecha',    usesGoal: false, defaultGoal: 1,  text: 'Estoy Equipado con un arma o Pilotando un Mecha' },
    { id: 'devour_allies',     group: 'self',   label: 'Devorar o sacrificar a X aliados',       usesGoal: true,  defaultGoal: 2,  text: 'Devoro a {X} aliado(s)' },

    // Grupo 2: Estado Instantáneo en Mesa
    { id: 'board_presence',    group: 'state',  label: 'Controlar X+ aliados en mesa',           usesGoal: true,  defaultGoal: 3,  usesTag: true, text: 'Controlas {X}+ aliados{TAG} en mesa' },
    { id: 'companion_present', group: 'state',  label: 'Tener un aliado o etiqueta clave en mesa', usesGoal: false, defaultGoal: 1, usesTag: true, reqTag: true, text: 'Controlas en mesa a {TAG_REQ}' },
    { id: 'terrain_or_flank',  group: 'state',  label: 'Pelear en Aire, Agua o Terreno activo',  usesGoal: false, defaultGoal: 1,  text: 'Combato en Carril Aéreo, Acuático o con Terreno activo' },
    { id: 'graveyard_count',   group: 'state',  label: 'Tener X+ unidades en tu Cementerio',     usesGoal: true,  defaultGoal: 4,  text: 'Tienes {X}+ unidades en tu Cementerio' },
    { id: 'nexus_critical',    group: 'state',  label: 'Tu Nexo baja a X o menos de vida',       usesGoal: true,  defaultGoal: 12, text: 'Tu Nexo tiene {X} o menos de vida' },
    { id: 'empty_hand',        group: 'state',  label: 'Tener la mano vacía (0 cartas)',         usesGoal: false, defaultGoal: 1,  text: 'No tienes cartas en la mano' },
    { id: 'mana_or_round',     group: 'state',  label: 'Llegar a la Ronda X+',                   usesGoal: true,  defaultGoal: 7,  text: 'Comienza la Ronda {X}+' },

    // Grupo 3: Progreso de tu Estrategia en la Partida
    { id: 'cards_played',      group: 'match',  label: 'Jugar X Hechizos, Armas o Terrenos',     usesGoal: true,  defaultGoal: 4,  usesTag: true, canReset: true, text: 'Has jugado {X} hechizo(s)/equipo(s){TAG}' },
    { id: 'units_summoned',    group: 'match',  label: 'Invocar X unidades o Tokens',            usesGoal: true,  defaultGoal: 4,  usesTag: true, canReset: true, text: 'Has invocado {X} unidad(es){TAG}' },
    { id: 'afflictions_done',  group: 'match',  label: 'Aplicar estados alterados X veces',      usesGoal: true,  defaultGoal: 4,  canReset: true, text: 'Has aplicado Aturdir, Quemadura o Silenciar {X} veces' },
    { id: 'nexus_threshold',   group: 'match',  label: 'Curar o Drenar X+ puntos de vida',       usesGoal: true,  defaultGoal: 6,  canReset: true, text: 'Has curado o drenado {X}+ de vida' },
    { id: 'units_died',        group: 'match',  label: 'Han muerto X unidades en la batalla',    usesGoal: true,  defaultGoal: 5,  canReset: true, text: 'Han muerto {X} unidades en la partida' },
    { id: 'shields_broken',    group: 'match',  label: 'Romper o activar X Escudos de Bloqueo',  usesGoal: true,  defaultGoal: 2,  canReset: true, text: 'Se han activado {X} Escudo(s) de Súper-Bloqueo' },

    // Grupo 4: Despertar Activo Pagando Maná
    { id: 'awaken_mana',       group: 'active', label: 'Pagar X de Maná en mesa para despertar', usesGoal: true,  defaultGoal: 4,  goalLabel: 'Coste Maná', text: 'Activar en mesa: Paga {X} de Maná para despertar' }
  ];

  /* ------------------------------------------------------------------------
   * 6. UTILIDADES DE ENCUADRE MANUAL, NORMALIZACIÓN Y TEXTO EN ESPAÑOL
   * ------------------------------------------------------------------------ */
  function byId(list, id) {
    return list.find(x => x.id === id) || null;
  }

  function normKey(str) {
    return String(str ?? '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  function createImgFrame() {
    // y: 18 enfoca por defecto rostro/hombros en retratos verticales en vez del torso
    return { x: 50, y: 18, zoom: 100, fit: 'cover' };
  }

  function normalizeImgFrame(raw) {
    if (!raw || typeof raw !== 'object') return createImgFrame();
    return {
      x:    Math.max(0, Math.min(100, Number.isFinite(Number(raw.x)) ? Number(raw.x) : 50)),
      y:    Math.max(0, Math.min(100, Number.isFinite(Number(raw.y)) ? Number(raw.y) : 18)),
      zoom: Math.max(60, Math.min(280, Number.isFinite(Number(raw.zoom)) ? Number(raw.zoom) : 100)),
      fit:  raw.fit === 'contain' ? 'contain' : 'cover'
    };
  }

  function imgFrameStyle(raw) {
    const f = normalizeImgFrame(raw);
    const scale = (f.zoom / 100).toFixed(2);
    return `object-fit:${f.fit};object-position:${f.x}% ${f.y}%;transform:scale(${scale});transform-origin:${f.x}% ${f.y}%;`;
  }

  function formatLegoBlockText(block) {
    if (!block) return '';
    const trig = byId(LEGO_TRIGGERS, block.trigger) || LEGO_TRIGGERS[0];
    const cond = byId(LEGO_CONDITIONS, block.condition);
    const act  = byId(LEGO_ACTIONS, block.action) || LEGO_ACTIONS[0];
    const tgt  = byId(LEGO_TARGETS, block.target) || LEGO_TARGETS[0];

    let prefix = trig.label;
    if (trig.usesManaCost && Number(block.manaCost) > 0) prefix += ` (${block.manaCost} Maná)`;
    if (trig.usesCooldown && Number(block.cooldown) > 1) prefix += ` [CD: ${block.cooldown}R]`;

    const condTxt = (cond && cond.id !== 'none') ? `[${cond.label.split('(')[0].trim()}] ` : '';
    const amt = Number(block.amount ?? 1);
    const dur = block.duration === 'round' ? ' esta ronda' : '';

    let effectTxt = act.label;
    switch (block.action) {
      case 'deal_damage':     effectTxt = `Inflige ${amt} de daño a ${tgt.label.toLowerCase()}`; break;
      case 'drain':           effectTxt = `Drena ${amt} de vida de ${tgt.label.toLowerCase()}`; break;
      case 'burn':            effectTxt = `Aplica Quemadura ${amt} a ${tgt.label.toLowerCase()}`; break;
      case 'stun':            effectTxt = `Aturde a ${tgt.label.toLowerCase()}`; break;
      case 'silence':         effectTxt = `Silencia a ${tgt.label.toLowerCase()}${dur}`; break;
      case 'buff_stats': {
        const a = Number(block.atkMod ?? 1), h = Number(block.hpMod ?? 1);
        effectTxt = `Otorga ${a >= 0 ? `+${a}` : a}/${h >= 0 ? `+${h}` : h}${dur} a ${tgt.label.toLowerCase()}`;
        break;
      }
      case 'grant_keyword': {
        const kw = byId(KEYWORDS, block.keywordId)?.label || 'Ataque Rápido';
        effectTxt = `Otorga ${kw}${dur} a ${tgt.label.toLowerCase()}`;
        break;
      }
      case 'heal':            effectTxt = `Cura ${amt} a ${tgt.label.toLowerCase()}`; break;
      case 'draw_cards':      effectTxt = `Roba ${amt} carta(s)`; break;
      case 'gain_spell_mana': effectTxt = `Recarga ${amt} de Spell Mana`; break;
      case 'push_lane': {
        const destMap = { water: 'el Carril Acuático', air: 'el Carril Aéreo', adjacent: 'un carril adyacente' };
        effectTxt = `Empuja a ${tgt.label.toLowerCase()} hacia ${destMap[block.laneDest] || 'otro carril'}`;
        break;
      }
      case 'hunt_duel':       effectTxt = `Caza y fuerza a pelear a ${tgt.label.toLowerCase()}`; break;
      case 'devour':          effectTxt = `Devora a ${tgt.label.toLowerCase()} y absorbe sus estadísticas`; break;
      case 'capture':         effectTxt = `Captura a ${tgt.label.toLowerCase()}`; break;
      case 'discover':        effectTxt = `Descubre 1 carta (${block.poolFilter || 'cualquiera'})`; break;
      case 'spawn_clone':     effectTxt = `Invoca ${amt} copia/token en carril libre`; break;
      case 'revive_grave':    effectTxt = `Revive 1 aliado desde tu Cementerio`; break;
      case 'reduce_cost':     effectTxt = `Reduce en ${amt} el coste de ${tgt.label.toLowerCase()}`; break;
      case 'destroy_equip':   effectTxt = `Destruye el Equipamiento o Terreno rival en el objetivo`; break;
    }

    return `${prefix}: ${condTxt}${effectTxt}.`;
  }

  function formatLevelUpText(rule) {
    if (!rule || !rule.templateId) return '';
    const tpl = byId(LEVEL_UP_TEMPLATES, rule.templateId) || LEVEL_UP_TEMPLATES[0];
    const goalVal = Number(rule.goal || tpl.defaultGoal || 1);
    const cleanTag = String(rule.filterTag || '').trim();

    let out = tpl.text.replace('{X}', String(goalVal));
    if (tpl.reqTag) {
      out = out.replace('{TAG_REQ}', cleanTag ? `«${cleanTag}»` : 'un aliado clave');
    } else {
      out = out.replace('{TAG}', cleanTag ? ` de «${cleanTag}»` : '');
    }
    if (tpl.canReset && rule.resetOnDeath) {
      out += ' (se reinicia si muere)';
    }
    return `${out}.`;
  }

  /* ------------------------------------------------------------------------
   * 7. CONSTRUCTORES DE OBJETOS LIMPIOS Y VALIDADOR DE MAZOS MULTI-FORMATO
   * ------------------------------------------------------------------------ */
  function uid(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function createLegoBlock(defaultTrigger = 'on_play') {
    return {
      id: uid('blk'),
      trigger: defaultTrigger,
      condition: 'none',
      action: 'deal_damage',
      target: 'front_enemy',
      amount: 2,
      atkMod: 1,
      hpMod: 1,
      keywordId: 'quick_attack',
      duration: 'permanent',
      laneDest: 'adjacent',
      poolFilter: 'any',
      tokenRef: 'self_copy',
      manaCost: 0,
      cooldown: 1
    };
  }

  function createChampLevel(levelNum = 1, baseName = '', baseImg = '') {
    return {
      level: levelNum,
      name: baseName,
      subtitle: levelNum === 1 ? 'Nivel 1' : `Nivel ${levelNum}`,
      image: baseImg,
      imgFrame: createImgFrame(),
      atk: levelNum === 1 ? 3 : 5,
      hp:  levelNum === 1 ? 4 : 6,
      keywords: [],
      blocks: [],
      levelUpRule: levelNum === 1 ? {
        templateId: 'strikes_dealt',
        goal: 2,
        filterTag: '',
        resetOnDeath: false
      } : null
    };
  }

  function createBlankCard(cardType = 'unit') {
    const isChamp = cardType === 'champion';
    return {
      id: uid('crd'),
      type: cardType,
      name: '',
      subtitle: '',
      color: 'red',
      cost: 3,
      spellSpeed: 'fast',
      image: '',
      imgFrame: createImgFrame(),
      vaultRef: null,
      franchiseId: '',
      franchiseName: '',
      codexTags: [],
      atk: cardType === 'equipment' ? 2 : 3,
      hp:  cardType === 'equipment' ? 1 : 3,
      keywords: [],
      blocks: cardType === 'spell' || cardType === 'emergency' ? [createLegoBlock('spell_resolve')]
            : cardType === 'terrain' ? [createLegoBlock('aura_lane')]
            : [],
      pilotBonusAtk: 2,
      pilotBonusHp: 2,
      commanderBlocks: isChamp ? [createLegoBlock('cmd_passive')] : [],
      signatureSpellId: '',
      levels: isChamp ? [createChampLevel(1), createChampLevel(2)] : [],
      createdAt: Date.now()
    };
  }

  function validateDeck(deck, allCards) {
    const errors = [];
    const cardMap = new Map((allCards || []).map(c => [c.id, c]));
    const mode = deck.mode || 'classic';
    const restriction = deck.restriction || 'sandbox';

    const entries = Array.isArray(deck.cards) ? deck.cards : [];
    let totalCards = 0;
    let totalChamps = 0;
    const usedColors = new Set();
    const usedFranchisesMap = new Map(); // normKey -> nombre original

    const trackFranchise = (rawName) => {
      const k = normKey(rawName);
      if (k && !usedFranchisesMap.has(k)) usedFranchisesMap.set(k, String(rawName).trim());
    };

    const commanderCard = mode === 'commander' && deck.commanderId ? cardMap.get(deck.commanderId) : null;
    if (mode === 'commander') {
      if (!commanderCard || commanderCard.type !== 'champion') {
        errors.push('Falta elegir 1 Campeón como Commander en la Zona de Mando.');
      } else {
        if (commanderCard.color && commanderCard.color !== 'neutral') usedColors.add(commanderCard.color);
        trackFranchise(commanderCard.franchiseName);
      }
    }

    entries.forEach(({ cardId, qty }) => {
      const c = cardMap.get(cardId);
      const count = Number(qty) || 0;
      if (!c || count <= 0) return;
      totalCards += count;
      if (count > 3) errors.push(`"${c.name}" supera el máximo de 3 copias.`);
      if (c.type === 'champion') totalChamps += count;
      if (mode === 'commander' && deck.commanderId === c.id) {
        errors.push(`"${c.name}" ya está en la Zona de Mando y no puede repetirse en el mazo.`);
      }
      if (c.color && c.color !== 'neutral') usedColors.add(c.color);
      trackFranchise(c.franchiseName);
    });

    if (mode === 'classic') {
      if (totalCards !== 40) errors.push(`Modo Clásico requiere 40 cartas exactas (llevas ${totalCards}/40).`);
      if (totalChamps > 6) errors.push(`Modo Clásico permite máximo 6 Campeones (${totalChamps}/6).`);
    } else {
      if (totalCards < 50 || totalCards > 60) {
        errors.push(`Modo Commander requiere entre 50 y 60 cartas en el mazo (llevas ${totalCards}).`);
      }
    }

    const emergencyIds = Array.isArray(deck.emergencyTechIds) ? deck.emergencyTechIds.filter(Boolean) : [];
    if (emergencyIds.length !== 3) {
      errors.push(`Debes asignar las 3 Técnicas de Emergencia del Súper-Bloqueo (${emergencyIds.length}/3).`);
    }

    if (restriction === 'color' && usedColors.size > 2) {
      errors.push(`Modo Color permite máximo 2 colores más Incoloro (tienes ${usedColors.size}).`);
    }
    if (restriction === 'franchise' && usedFranchisesMap.size > 2) {
      errors.push(`Modo Franquicia permite máximo 2 franquicias distintas (tienes ${usedFranchisesMap.size}).`);
    }

    return {
      valid: errors.length === 0,
      totalCards,
      totalChamps,
      nexusHp: mode === 'commander' ? 40 : 25,
      usedColors: Array.from(usedColors),
      usedFranchises: Array.from(usedFranchisesMap.values()),
      errors
    };
  }

  window.TCGSchema = {
    COLORS,
    CARD_TYPES,
    SPELL_SPEEDS,
    KEYWORDS,
    LEGO_TRIGGERS,
    LEGO_CONDITIONS,
    LEGO_ACTIONS,
    LEGO_TARGETS,
    LEVEL_UP_GROUPS,
    LEVEL_UP_TEMPLATES,
    byId,
    normKey,
    createImgFrame,
    normalizeImgFrame,
    imgFrameStyle,
    formatLegoBlockText,
    formatLevelUpText,
    createLegoBlock,
    createChampLevel,
    createBlankCard,
    validateDeck
  };
})();
