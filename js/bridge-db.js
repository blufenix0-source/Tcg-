/* ==========================================================================
 * MÓDULO 1A (V2) — PUENTE PROFUNDO SOLO-LECTURA CON MEDIAVAULT + MV_TCG_DB
 * Lee todas las tiendas/llaves de MediaVaultDB_v5 y múltiples esquemas
 * ========================================================================== */
(function () {
  'use strict';

  const TCG_DB_NAME = 'MV_TCG_DB';
  const TCG_STORE   = 'tcg_state_store';
  const TCG_KEY     = 'root_state';
  const LOCATOR_KEY = 'mv_tcg_vault_locator_v1';

  const DEFAULT_TCG_STATE = () => ({
    meta: { version: 1, updatedAt: Date.now() },
    cards: [],
    decks: [],
    towerProgress: { currentFloor: 1, bestFloor: 1, runsCompleted: 0 },
    settings: { defaultAiProfile: 'balanced' },
    cachedVaultSnapshot: null
  });

  const Bridge = {
    tcgState: DEFAULT_TCG_STATE(),
    vaultRaw: null,
    vaultSource: 'none',
    vaultDbName: '',
    debugReport: [],
    catalog: {
      characters: [],
      units: [],
      equipments: [],
      systems: [],
      franchises: [],
      codexFolders: [],
      worksById: {}
    }
  };

  function toArray(val) {
    if (!val) return [];
    if (Array.isArray(val)) return val;
    if (typeof val === 'object') return Object.values(val).filter(x => x && typeof x === 'object');
    return [];
  }

  /* ------------------------------------------------------------------------
   * 1. BASE DE DATOS PROPIA DEL TCG (AISLADA)
   * ------------------------------------------------------------------------ */
  function openOwnTcgDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(TCG_DB_NAME, 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(TCG_STORE)) db.createObjectStore(TCG_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function loadOwnTcgState() {
    try {
      const db = await openOwnTcgDB();
      const saved = await new Promise((resolve) => {
        const tx = db.transaction(TCG_STORE, 'readonly');
        const req = tx.objectStore(TCG_STORE).get(TCG_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
      db.close();
      if (saved && typeof saved === 'object') {
        Bridge.tcgState = Object.assign(DEFAULT_TCG_STATE(), saved);
      }
    } catch (err) {
      console.warn('[TCGBridge] Estado inicial en memoria:', err);
    }
    return Bridge.tcgState;
  }

  async function saveOwnTcgState() {
    Bridge.tcgState.meta.updatedAt = Date.now();
    const db = await openOwnTcgDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(TCG_STORE, 'readwrite');
      tx.objectStore(TCG_STORE).put(Bridge.tcgState, TCG_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }

  /* ------------------------------------------------------------------------
   * 2. ESCÁNER PROFUNDO DE TODAS LAS TIENDAS Y LLAVES DE MEDIAVAULT (READ-ONLY)
   * ------------------------------------------------------------------------ */
  function describeObjectKeys(obj) {
    if (!obj || typeof obj !== 'object') return String(typeof obj);
    if (Array.isArray(obj)) return `Array(${obj.length})`;
    return Object.keys(obj).slice(0, 14).map(k => {
      const v = obj[k];
      if (Array.isArray(v)) return `${k}[${v.length}]`;
      if (v && typeof v === 'object') return `${k}{${Object.keys(v).slice(0, 5).join(',')}}`;
      return k;
    }).join(', ');
  }

  function readEntireDatabaseReadOnly(dbName) {
    return new Promise((resolve) => {
      if (!dbName || dbName === TCG_DB_NAME) { resolve(null); return; }
      let req;
      try { req = indexedDB.open(dbName); } catch (e) { resolve(null); return; }

      req.onerror = () => resolve(null);
      req.onsuccess = () => {
        const db = req.result;
        const storeNames = Array.from(db.objectStoreNames || []);
        if (!storeNames.length) { db.close(); resolve(null); return; }

        const dump = { dbName, stores: {}, report: [] };
        let pending = storeNames.length;

        storeNames.forEach(sName => {
          try {
            const tx = db.transaction(sName, 'readonly');
            const st = tx.objectStore(sName);
            const rVals = st.getAll();
            const rKeys = st.getAllKeys();

            tx.oncomplete = () => {
              const vals = rVals.result || [];
              const keys = rKeys.result || [];
              const entries = keys.map((k, idx) => ({ key: String(k), val: vals[idx] }));
              dump.stores[sName] = entries;
              entries.forEach(en => {
                dump.report.push(`${dbName} → ${sName}[${en.key}]: ${describeObjectKeys(en.val)}`);
              });
              pending--;
              if (pending <= 0) { db.close(); resolve(dump); }
            };
            tx.onerror = () => {
              pending--;
              if (pending <= 0) { db.close(); resolve(dump); }
            };
          } catch (e) {
            pending--;
            if (pending <= 0) { db.close(); resolve(dump); }
          }
        });
      };
    });
  }

  /* Une todos los fragmentos encontrados en las llaves de la DB y localStorage */
  function mergeVaultFragments(dumps) {
    const unified = {
      items: [],
      franchises: [],
      characters: [],
      arsenal: [],
      systems: [],
      folders: [],
      organizations: [],
      imagesMap: {},
      settings: {}
    };

    let bestDbLabel = '';
    let foundAnything = false;

    const absorbObject = (rawObj, sourceLabel) => {
      if (!rawObj || typeof rawObj !== 'object') return;
      // Desempaquetar contenedores tipo { id: 'main', data: {...} } o { state: {...} }
      const candidates = [rawObj];
      if (rawObj.data && typeof rawObj.data === 'object') candidates.push(rawObj.data);
      if (rawObj.state && typeof rawObj.state === 'object') candidates.push(rawObj.state);
      if (rawObj.value && typeof rawObj.value === 'object') candidates.push(rawObj.value);

      candidates.forEach(obj => {
        if (Array.isArray(obj)) return;

        // Obras
        const itArr = toArray(obj.items || obj.works || obj.media);
        if (itArr.length > unified.items.length) {
          unified.items = itArr;
          bestDbLabel = bestDbLabel || sourceLabel;
          foundAnything = true;
        }

        // Settings y sub-almacenes
        if (obj.settings && typeof obj.settings === 'object') {
          unified.settings = Object.assign({}, unified.settings, obj.settings);
          foundAnything = true;
        }

        // Franquicias (Módulo 3 o clásico)
        const frV3 = toArray(obj.settings?.franchiseHubV3?.list || obj.franchiseHubV3?.list);
        const frLegacy = toArray(obj.franchises || obj.settings?.franchises || obj.sagas);
        const bestFr = frV3.length ? frV3 : frLegacy;
        if (bestFr.length > unified.franchises.length) {
          unified.franchises = bestFr;
          bestDbLabel = bestDbLabel || sourceLabel;
          foundAnything = true;
        }

        // Personajes / Masters desde todas las rutas posibles
        const charSources = [
          obj.settings?.charVault?.masters,
          obj.charVault?.masters,
          obj.masters,
          obj.settings?.charVault?.characters,
          obj.charVault?.characters,
          obj.characters,
          obj.settings?.characters,
          obj.personajes,
          obj.charDB,
          obj.globalCharacters,
          obj.versusCharacters,
          obj.roster
        ];
        charSources.forEach(src => {
          const arr = toArray(src);
          if (arr.length > 0) {
            unified.characters.push(...arr);
            bestDbLabel = bestDbLabel || sourceLabel;
            foundAnything = true;
          }
        });

        // Arsenal / Equipamiento
        const arsSources = [
          obj.settings?.charVault?.arsenal,
          obj.charVault?.arsenal,
          obj.arsenal,
          obj.weapons,
          obj.equipments,
          obj.armaments
        ];
        arsSources.forEach(src => {
          const arr = toArray(src);
          if (arr.length > 0) unified.arsenal.push(...arr);
        });

        // Sistemas y Carpetas de Bóveda
        const sysSources = [
          obj.settings?.charVault?.boveda?.systems,
          obj.charVault?.boveda?.systems,
          obj.boveda?.systems,
          obj.systems
        ];
        sysSources.forEach(src => {
          const arr = toArray(src);
          if (arr.length > 0) unified.systems.push(...arr);
        });

        const fldSources = [
          obj.settings?.charVault?.boveda?.folders,
          obj.charVault?.boveda?.folders,
          obj.boveda?.folders
        ];
        fldSources.forEach(src => {
          const arr = toArray(src);
          if (arr.length > 0) unified.folders.push(...arr);
        });
      });
    };

    // 1. Absorber todas las tiendas y llaves de IndexedDB
    dumps.forEach(d => {
      Object.entries(d.stores).forEach(([sName, entries]) => {
        const lowerStore = sName.toLowerCase();
        // Si existe una tabla dedicada a imágenes (key -> base64/blob)
        if (lowerStore.includes('img') || lowerStore.includes('image') || lowerStore.includes('cover') || lowerStore.includes('photo')) {
          entries.forEach(en => {
            if (typeof en.val === 'string' && en.val.startsWith('data:')) {
              unified.imagesMap[en.key] = en.val;
            } else if (en.val && typeof en.val.data === 'string') {
              unified.imagesMap[en.key] = en.val.data;
            }
          });
        }

        // Si la propia tabla es una lista de registros individuales (ej. store "characters" con 1 personaje por fila)
        if ((lowerStore.includes('char') || lowerStore.includes('person') || lowerStore.includes('master')) && entries.length > 0) {
          const looksLikeCharRow = entries[0]?.val && (entries[0].val.name || entries[0].val.nombre);
          if (looksLikeCharRow) {
            unified.characters.push(...entries.map(e => e.val));
            bestDbLabel = bestDbLabel || `${d.dbName} → ${sName}`;
            foundAnything = true;
          }
        }

        entries.forEach(en => {
          const kLower = en.key.toLowerCase();
          if (Array.isArray(en.val)) {
            if (kLower.includes('char') || kLower.includes('person') || kLower.includes('master')) {
              unified.characters.push(...en.val);
              foundAnything = true;
            } else if (kLower.includes('franchis') || kLower.includes('saga')) {
              if (en.val.length > unified.franchises.length) unified.franchises = en.val;
              foundAnything = true;
            } else if (kLower.includes('item') || kLower.includes('work')) {
              if (en.val.length > unified.items.length) unified.items = en.val;
              foundAnything = true;
            }
          } else {
            absorbObject(en.val, `${d.dbName} → ${sName}`);
          }
        });
      });
    });

    // 2. Revisar localStorage del mismo dominio por si alguna sección guarda ahí
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || k.startsWith('mv_tcg_')) continue;
        const rawStr = localStorage.getItem(k);
        if (!rawStr || (rawStr[0] !== '{' && rawStr[0] !== '[')) continue;
        try {
          const parsed = JSON.parse(rawStr);
          Bridge.debugReport.push(`localStorage[${k}]: ${describeObjectKeys(parsed)}`);
          if (Array.isArray(parsed) && (k.toLowerCase().includes('char') || k.toLowerCase().includes('person'))) {
            unified.characters.push(...parsed);
            foundAnything = true;
          } else {
            absorbObject(parsed, `localStorage → ${k}`);
          }
        } catch (e) {}
      }
    } catch (e) {}

    // Deduplicar personajes, arsenal y sistemas por ID
    const dedupeById = (arr) => {
      const map = new Map();
      arr.forEach((item, idx) => {
        if (!item || typeof item !== 'object') return;
        const id = item.id || item.uid || `${item.name || 'item'}_${idx}`;
        const prev = map.get(id);
        // Conservar el objeto con más propiedades/versiones
        if (!prev || JSON.stringify(item).length > JSON.stringify(prev).length) {
          map.set(id, Object.assign({ id }, item));
        }
      });
      return Array.from(map.values());
    };

    unified.characters = dedupeById(unified.characters);
    unified.arsenal    = dedupeById(unified.arsenal);
    unified.systems    = dedupeById(unified.systems);
    unified.folders    = dedupeById(unified.folders);

    return { foundAnything, bestDbLabel, unified };
  }

  async function discoverLiveMediaVault() {
    Bridge.debugReport = [];
    const candidates = new Set();

    const cachedName = localStorage.getItem(LOCATOR_KEY);
    if (cachedName) candidates.add(cachedName);

    if (typeof indexedDB.databases === 'function') {
      try {
        const dbs = await indexedDB.databases();
        dbs.forEach(d => { if (d.name && d.name !== TCG_DB_NAME) candidates.add(d.name); });
      } catch (e) {}
    }

    ['MediaVaultDB_v5', 'MediaVaultDB_v4', 'MediaVaultDB', 'mediavault', 'BacklogDB'].forEach(n => candidates.add(n));

    const dumps = [];
    for (const name of candidates) {
      const d = await readEntireDatabaseReadOnly(name);
      if (d) {
        dumps.push(d);
        Bridge.debugReport.push(...d.report);
      }
    }

    const { foundAnything, bestDbLabel, unified } = mergeVaultFragments(dumps);
    if (foundAnything) {
      if (bestDbLabel.includes('→')) {
        localStorage.setItem(LOCATOR_KEY, bestDbLabel.split('→')[0].trim());
      }
      Bridge.vaultRaw = unified;
      Bridge.vaultSource = 'live-idb';
      Bridge.vaultDbName = bestDbLabel || 'MediaVault Detectado';
      normalizeUnifiedCatalog(unified);
      return true;
    }

    if (Bridge.tcgState.cachedVaultSnapshot) {
      const res = mergeVaultFragments([{ dbName: 'JSON', stores: { snapshot: [{ key: 'root', val: Bridge.tcgState.cachedVaultSnapshot }] }, report: [] }]);
      Bridge.vaultRaw = res.unified;
      Bridge.vaultSource = 'json-cache';
      Bridge.vaultDbName = 'Snapshot JSON importado';
      normalizeUnifiedCatalog(res.unified);
      return true;
    }

    Bridge.vaultSource = 'none';
    Bridge.vaultDbName = '';
    normalizeUnifiedCatalog(null);
    return false;
  }

  /* ------------------------------------------------------------------------
   * 3. NORMALIZADOR MULTI-ESQUEMA (SOPORTA PERSONAJES CLÁSICOS Y BÓVEDA NUEVA)
   * ------------------------------------------------------------------------ */
  function resolveImg(rawImg, imagesMap) {
    if (!rawImg || typeof rawImg !== 'string') return '';
    if (imagesMap && imagesMap[rawImg]) return imagesMap[rawImg];
    return rawImg;
  }

  function pickEntityImage(obj, imagesMap) {
    if (!obj || typeof obj !== 'object') return '';
    const photos = Array.isArray(obj.photos) ? obj.photos : (Array.isArray(obj.images) ? obj.images : []);
    const direct = photos[obj.avatarIdx || 0] || photos[0] || obj.image || obj.avatar || obj.photo || obj.coverData || obj.cover || obj.portrait || obj.img || '';
    return resolveImg(direct, imagesMap);
  }

  function normalizeUnifiedCatalog(u) {
    const empty = { characters: [], units: [], equipments: [], systems: [], franchises: [], codexFolders: [], worksById: {} };
    if (!u) { Bridge.catalog = empty; return empty; }

    const worksById = {};
    (u.items || []).forEach(w => { if (w && w.id) worksById[w.id] = w; });

    const franchises = (u.franchises || []).map(fr => ({
      id: fr.id || fr.name || fr.title,
      name: fr.name || fr.title || 'Franquicia',
      cover: resolveImg(fr.cover || fr.image || '', u.imagesMap),
      workIds: new Set(toArray(fr.entries).map(e => e.itemId || e).concat(toArray(fr.itemIds)).filter(Boolean)),
      manualCharIds: new Set(fr.vaultLinks?.characterIds || []),
      manualUnitIds: new Set(fr.vaultLinks?.unitIds || []),
      manualGearIds: new Set(fr.vaultLinks?.gearIds || []),
      manualSysIds:  new Set(fr.vaultLinks?.systemIds || [])
    }));

    const codexFolders = (u.folders || []).filter(f => f.pillar === 'codex').map(f => ({
      id: f.id,
      name: f.name,
      refs: toArray(f.codexRefs)
    }));

    const codexByRefKey = {};
    codexFolders.forEach(cf => {
      cf.refs.forEach(r => {
        const key = `${r.kind}::${r.id}`;
        if (!codexByRefKey[key]) codexByRefKey[key] = [];
        codexByRefKey[key].push({ id: cf.id, name: cf.name });
      });
    });

    const extractedArsenalFromChars = [];
    const extractedSystemsFromChars = [];

    const mapCharacterOrUnit = (m) => {
      const isUnit = m.bovedaPillar === 'armaments' || m.entityType === 'unit' || m.type === 'mecha';
      const rawVers = toArray(m.versions);

      const versions = rawVers.length > 0 ? rawVers.map((v, idx) => {
        const vImg = pickEntityImage(v, u.imagesMap) || pickEntityImage(m, u.imagesMap);
        const rawForms = toArray(v.forms || v.transformations || v.variants);
        // Si la versión clásica tenía poderes/armas embebidas, exponerlas también si no existían sueltas
        toArray(v.weapons).forEach((w, wi) => {
          if (w && (w.name || typeof w === 'string')) {
            extractedArsenalFromChars.push({
              id: w.id || `emb_wpn_${m.id}_${idx}_${wi}`,
              name: typeof w === 'string' ? w : w.name,
              description: w.description || `Arma de ${m.name}`,
              image: pickEntityImage(w, u.imagesMap),
              originMasterId: m.id
            });
          }
        });
        toArray(v.abilities || v.powers).forEach((ab, ai) => {
          if (ab && (ab.name || typeof ab === 'string')) {
            extractedSystemsFromChars.push({
              id: ab.id || `emb_sys_${m.id}_${idx}_${ai}`,
              name: typeof ab === 'string' ? ab : ab.name,
              systemClass: ab.category || ab.type || `Habilidad (${m.name})`,
              description: ab.description || '',
              image: pickEntityImage(ab, u.imagesMap),
              derivatives: toArray(ab.derivatives || ab.moves),
              originMasterId: m.id
            });
          }
        });

        return {
          id: v.id || `ver_${m.id}_${idx}`,
          label: v.label || v.name || v.title || 'Base',
          avatar: vImg,
          forms: rawForms.map((fm, fi) => ({
            id: fm.id || `frm_${m.id}_${fi}`,
            name: typeof fm === 'string' ? fm : (fm.name || 'Transformación'),
            image: pickEntityImage(fm, u.imagesMap) || vImg,
            powerTierTag: fm.powerTierTag || ''
          }))
        };
      }) : [{
        id: `ver_${m.id}_0`,
        label: m.versionLabel || 'Base',
        avatar: pickEntityImage(m, u.imagesMap),
        forms: toArray(m.forms || m.transformations).map((fm, fi) => ({
          id: fm.id || `frm_${m.id}_${fi}`,
          name: typeof fm === 'string' ? fm : (fm.name || 'Transformación'),
          image: pickEntityImage(fm, u.imagesMap) || pickEntityImage(m, u.imagesMap),
          powerTierTag: ''
        }))
      }];

      // Habilidades o armas embebidas directamente en el personaje plano
      toArray(m.weapons).forEach((w, wi) => {
        extractedArsenalFromChars.push({
          id: w.id || `emb_wpn_${m.id}_${wi}`,
          name: typeof w === 'string' ? w : (w.name || 'Arma'),
          description: w.description || `Arma de ${m.name}`,
          image: pickEntityImage(w, u.imagesMap),
          originMasterId: m.id
        });
      });
      toArray(m.abilities || m.powers).forEach((ab, ai) => {
        extractedSystemsFromChars.push({
          id: ab.id || `emb_sys_${m.id}_${ai}`,
          name: typeof ab === 'string' ? ab : (ab.name || 'Poder'),
          systemClass: ab.category || `Habilidad (${m.name})`,
          description: ab.description || '',
          image: pickEntityImage(ab, u.imagesMap),
          derivatives: toArray(ab.derivatives || ab.moves),
          originMasterId: m.id
        });
      });

      // Detectar Franquicia del personaje
      const mWorkIds = [];
      if (m.workId) mWorkIds.push(m.workId);
      if (m.sourceItemId) mWorkIds.push(m.sourceItemId);
      if (Array.isArray(m.workIds)) mWorkIds.push(...m.workIds);
      rawVers.forEach(v => {
        if (v.sourceItemId) mWorkIds.push(v.sourceItemId);
        if (v.workId) mWorkIds.push(v.workId);
        if (Array.isArray(v.sourceItemIds)) mWorkIds.push(...v.sourceItemIds);
      });

      const matchedFr = franchises
        .filter(fr => (isUnit ? fr.manualUnitIds.has(m.id) : fr.manualCharIds.has(m.id)) || mWorkIds.some(wid => fr.workIds.has(wid)))
        .map(fr => ({ id: fr.id, name: fr.name }));

      if (!matchedFr.length && (m.franchise || m.series || m.origin)) {
        const fname = m.franchise || m.series || m.origin;
        matchedFr.push({ id: fname, name: fname });
      }

      return {
        isUnit,
        data: {
          id: m.id,
          name: m.name || m.nombre || m.title || 'Sin nombre',
          alias: m.alias || m.role || '',
          entityType: m.entityType || (isUnit ? 'unit' : 'character'),
          avatar: versions[0]?.avatar || pickEntityImage(m, u.imagesMap),
          versions,
          franchises: matchedFr,
          codexTags: codexByRefKey[`master::${m.id}`] || []
        }
      };
    };

    const mappedEntities = (u.characters || []).map(mapCharacterOrUnit);
    const normChars = mappedEntities.filter(x => !x.isUnit).map(x => x.data);
    const normUnits = mappedEntities.filter(x => x.isUnit).map(x => x.data);

    const masterFrLookup = {};
    [...normChars, ...normUnits].forEach(m => { masterFrLookup[m.id] = m.franchises; });

    const allSysRaw = [...(u.systems || []), ...extractedSystemsFromChars];
    const sysLegacyIds = new Set(allSysRaw.map(s => s.legacyArsenalId).filter(Boolean));

    const allArsRaw = [...(u.arsenal || []), ...extractedArsenalFromChars];
    const seenArs = new Set();
    const normEquipments = [];
    allArsRaw.forEach(a => {
      if (!a || seenArs.has(a.id) || (sysLegacyIds.has(a.id) && !a.forceArmament)) return;
      seenArs.add(a.id);
      const frs = franchises.filter(fr => fr.manualGearIds.has(a.id)).map(f => ({ id: f.id, name: f.name }));
      const inh = a.originMasterId ? (masterFrLookup[a.originMasterId] || []) : [];
      normEquipments.push({
        id: a.id,
        name: a.name || 'Equipo',
        description: a.description || '',
        image: pickEntityImage(a, u.imagesMap),
        franchises: Array.from(new Map([...frs, ...inh].map(x => [x.id, x])).values()),
        codexTags: codexByRefKey[`arsenal::${a.id}`] || []
      });
    });

    const seenSys = new Set();
    const normSystems = [];
    allSysRaw.forEach(s => {
      if (!s || seenSys.has(s.id)) return;
      seenSys.add(s.id);
      const frs = franchises.filter(fr => fr.manualSysIds.has(s.id)).map(f => ({ id: f.id, name: f.name }));
      const inh = s.originMasterId ? (masterFrLookup[s.originMasterId] || []) : [];
      normSystems.push({
        id: s.id,
        name: s.name || 'Sistema',
        systemClass: s.systemClass || 'Sistema / Poder',
        description: s.description || '',
        image: pickEntityImage(s, u.imagesMap),
        derivatives: toArray(s.derivatives),
        franchises: Array.from(new Map([...frs, ...inh].map(x => [x.id, x])).values()),
        codexTags: codexByRefKey[`system::${s.id}`] || []
      });
    });

    Bridge.catalog = {
      characters: normChars,
      units: normUnits,
      equipments: normEquipments,
      systems: normSystems,
      franchises: franchises.map(f => ({ id: f.id, name: f.name, cover: f.cover })),
      codexFolders: codexFolders.map(c => ({ id: c.id, name: c.name, count: c.refs.length })),
      worksById
    };
    return Bridge.catalog;
  }

  /* ------------------------------------------------------------------------
   * 4. IMPORTAR / EXPORTAR .JSON
   * ------------------------------------------------------------------------ */
  async function importVaultJsonFile(file) {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const res = mergeVaultFragments([{ dbName: file.name, stores: { json: [{ key: 'root', val: parsed }] }, report: [] }]);
    if (!res.foundAnything) throw new Error('El JSON no contiene obras o personajes reconocibles de MediaVault.');
    Bridge.tcgState.cachedVaultSnapshot = parsed;
    await saveOwnTcgState();
    Bridge.vaultRaw = res.unified;
    Bridge.vaultSource = 'json-cache';
    Bridge.vaultDbName = `Archivo: ${file.name}`;
    normalizeUnifiedCatalog(res.unified);
    return Bridge.catalog;
  }

  function exportTcgJsonFile() {
    const payload = Object.assign({}, Bridge.tcgState, { cachedVaultSnapshot: null });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `vault-tcg-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function importTcgJsonFile(file) {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!parsed || !Array.isArray(parsed.cards)) throw new Error('Respaldo de Vault TCG inválido.');
    const keepSnap = Bridge.tcgState.cachedVaultSnapshot;
    Bridge.tcgState = Object.assign(DEFAULT_TCG_STATE(), parsed, { cachedVaultSnapshot: keepSnap });
    await saveOwnTcgState();
    return Bridge.tcgState;
  }

  window.TCGBridge = {
    async init() {
      await loadOwnTcgState();
      await discoverLiveMediaVault();
      return Bridge;
    },
    rescanVault: discoverLiveMediaVault,
    getState: () => Bridge.tcgState,
    saveState: saveOwnTcgState,
    getCatalog: () => Bridge.catalog,
    getDebugReport: () => Bridge.debugReport,
    getSyncInfo: () => ({
      source: Bridge.vaultSource,
      dbName: Bridge.vaultDbName,
      counts: {
        characters: Bridge.catalog.characters.length,
        units:      Bridge.catalog.units.length,
        equipments: Bridge.catalog.equipments.length,
        systems:    Bridge.catalog.systems.length,
        franchises: Bridge.catalog.franchises.length,
        codex:      Bridge.catalog.codexFolders.length,
        forgedCards: Bridge.tcgState.cards.length,
        decks:       Bridge.tcgState.decks.length
      }
    }),
    importVaultJsonFile,
    exportTcgJsonFile,
    importTcgJsonFile
  };
})();
