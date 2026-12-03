/* ==========================================================================
 * MÓDULO DE EXPANSIONES Y PLUGINS MODULARES (SIN TOCAR EL MOTOR BASE)
 * Archivo: js/extensions.js
 * ==========================================================================
 * ¿Cómo añadir nuevas Palabras Clave o Bloques LEGO en el futuro?
 * -> Solo pega los bloques nuevos justo encima de la línea final "})();"
 *    sin borrar nada de este archivo ni editar engine-core / engine-lego.
 * ========================================================================== */
(function () {
  'use strict';

  const R = window.TCGRegistry;
  const S = window.TCGSchema;
  if (!R || !S) {
    console.warn('[TCG Extensions] Carga js/schema-lego.js antes de js/extensions.js');
    return;
  }

  // Garantiza soporte de hooks globales sin importar el orden exacto tras schema-lego.js
  R.engineHooks = R.engineHooks || [];
  R.registerGlobalHook = R.registerGlobalHook || function (hookObj) {
    if (hookObj && typeof hookObj === 'object') R.engineHooks.push(hookObj);
  };

  /* ------------------------------------------------------------------------
   * SOPORTE GLOBAL DE DETONACIONES (Para futuras mecánicas de Bombas/Trampas)
   * ------------------------------------------------------------------------ */
  R.registerGlobalHook({
    onBombTriggered(G, victimSide, laneIdx, dmg, E) {
      const amount = Math.max(1, Number(dmg) || 2);
      E.logEvt(G, `💥 ¡Detonación activada en ${G.lanes[laneIdx]?.label || 'el campo'} (${amount} de daño)!`);
      const survivor = G.lanes[laneIdx]?.units[victimSide];
      if (survivor) E.dealDamageToUnit(G, survivor, laneIdx, amount);
      E.dealDamageToNexus(G, victimSide, amount);
    },
    onUnitDied(G, deadUnit, laneIdx, opts, E) {
      if (deadUnit?.flags?.bombDmg) {
        const dmg = Math.max(1, Number(deadUnit.flags.bombDmg) || 2);
        const enemySide = deadUnit.flags.bombTargetSide || deadUnit.owner;
        E.logEvt(G, `💥 ¡"${E.getUnitActiveFace(G, deadUnit)?.name}" explotó (${dmg} de daño)!`);
        const frontEnemy = G.lanes[laneIdx]?.units[enemySide];
        if (frontEnemy) E.dealDamageToUnit(G, frontEnemy, laneIdx, dmg);
        E.dealDamageToNexus(G, enemySide, dmg);
      }
    }
  });

  /* ------------------------------------------------------------------------
   * PLANTILLAS DE REFERENCIA (Comentadas — listas para usar cuando quieras)
   * ------------------------------------------------------------------------
   *
   * 1) Ejemplo de nueva Palabra Clave:
   * R.registerKeyword({
   *   id: 'mi_keyword',
   *   label: 'Nombre Visible',
   *   icon: 'fa-star',
   *   color: '#facc15',
   *   hasValue: false, // true si usa número X (ej. Espinas 2)
   *   hooks: {
   *     // Hooks disponibles: onInit, onModifyStats, onModifyFrontEnemy,
   *     // canEnterLane, canBlock, canBeBlocked, canBeTargeted, onBeforeTarget,
   *     // onWhenBlocked, onBeforeCombatStrike, onBeforeDamage, onAfterDamage,
   *     // onBeforeDeath, onAnyUnitDied, onModifyActionAmount, onRoundStart, onRoundEnd
   *   }
   * });
   *
   * 2) Ejemplo de nuevo Bloque LEGO (Acción):
   * R.registerAction({
   *   id: 'mi_accion',
   *   label: 'Nombre en el selector de La Forja',
   *   aiIntent: 'harm', // 'harm' contra rivales | 'help' para beneficio propio
   *   needsAmount: true,
   *   format: (b, tgt, durTxt) => `Hace ${b.amount ?? 1} efecto a ${tgt}${durTxt}`,
   *   handler(G, ctx, b, tgts, E) {
   *     // Lógica usando tgts.units, tgts.nexusSides, ctx.side, etc.
   *   }
   * });
   * ------------------------------------------------------------------------ */

  /* === PEGAR NUEVOS PAQUETES Y MECÁNICAS DEBAJO DE ESTA LÍNEA === */

})();
