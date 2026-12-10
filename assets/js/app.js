(function () {
  "use strict";

  const SCHEMA = window.G6_SCHEMA;
  const MARKERS = window.G6_MARKERS || [];
  const VEHICLES = window.G6_VEHICLES || [];
  const SPAWNS = window.G6_SPAWNS || { families: [], models: [] };
  const PLACES = window.G6_PLACES || [];
  const LS_KEY = "gta6_offline_cn_v3";

  // Lookups
  const catById = new Map(SCHEMA.categories.map((c) => [c.id, c]));
  const countyById = new Map(SCHEMA.counties.map((c) => [c.id, c]));
  const markerById = new Map(MARKERS.map((m) => [m.id, m]));
  const vehById = new Map(VEHICLES.map((v) => [v.id, v]));
  const spawnByKey = new Map(SPAWNS.models.map((s) => [s.k, s]));
  const catCounts = new Map();
  MARKERS.forEach((m) => catCounts.set(m.c, (catCounts.get(m.c) || 0) + 1));

  const TR_LABEL = {
    none: "🟢 无追踪器 (第2章可登记)",
    standard: "🔵 普通追踪器 (第3章可登记)",
    advanced: "🟠 高级追踪器 (第4章可登记)",
    military: "🔴 军用载具",
    unknown: "⚪ 追踪器待确认",
  };
  const TR_SHORT = {
    none: "无追踪器", standard: "普通追踪器", advanced: "高级追踪器", military: "军用", unknown: "待确认",
  };
  const LOCK_LABEL = {
    none: "普通门锁（无需破解器）",
    modern: "现代门锁（可能需 Key Cloner）",
    advanced: "高级门锁（需要 Key Cloner）",
  };
  const ED_LABEL = {
    standard: "普通版可获", ultimate: "👑 终极版/豪华版", preorder: "🎁 预购奖励版",
  };

  // Load state: DEFAULT EMPTY MAP (enabledCats = []), migrate favorites from v2 if any
  function loadState() {
    let migratedFavs = [];
    try {
      const old = JSON.parse(localStorage.getItem("gta6_offline_cn_v2") || "null");
      if (old && Array.isArray(old.favs)) migratedFavs = old.favs;
    } catch {}

    const isMob = window.innerWidth <= 768;
    const defs = {
      enabledCats: [],          // Default completely clean empty map!
      enabledSpawns: [],
      onlyCoded: false,
      activePreset: null,
      activeGroup: SCHEMA.groups[0].id,
      activeTab: "layers",
      drawerOpen: !isMob,       // Desktop opens drawer; Mobile lands on 100% full-screen clean map!
      favs: migratedFavs,
      showPlaces: true,
      showCounties: false,
      nightMap: false,
      hideUltimate: true,
      userPos: null,
      iconScale: 1,
      svStdOnly: true,
      svTracker: "all",
      svClass: "all",
    };
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) return defs;
      const merged = Object.assign(defs, JSON.parse(raw));
      if (isMob) merged.drawerOpen = false;
      return merged;
    } catch {
      return defs;
    }
  }

  const state = loadState();
  const enabledCats = new Set(state.enabledCats);
  const enabledSpawns = new Set(state.enabledSpawns);
  const favSet = new Set(state.favs);

  let selectedId = null;
  let compareIds = [];

  // 255-Model Spawn Browser Modal state
  const smState = {
    search: "",
    sg: "all",     // super-group id or "all"
    cls: "all",    // exact in-game class or "all"
    tracker: "all",
    stdOnly: true,
    pickedOnly: false,
  };

  // Vehicle Finder filter state
  const vfState = {
    search: "",
    stdOnly: true,
    regOnly: true,
    noLock: false,
    hasMap: false,
    trackers: new Set(["none", "standard"]),
    kind: "all",
    cls: "all",
    subCls: "all",
    drive: "all",
    sort: "street",
  };

  function saveState() {
    try {
      localStorage.setItem(
        LS_KEY,
        JSON.stringify({
          enabledCats: [...enabledCats],
          enabledSpawns: [...enabledSpawns],
          onlyCoded: state.onlyCoded,
          activePreset: state.activePreset,
          activeGroup: state.activeGroup,
          activeTab: state.activeTab,
          drawerOpen: state.drawerOpen,
          favs: [...favSet],
          showPlaces: state.showPlaces,
          showCounties: state.showCounties,
          nightMap: state.nightMap,
          hideUltimate: state.hideUltimate,
          userPos: state.userPos,
          iconScale: state.iconScale,
          svStdOnly: state.svStdOnly,
          svTracker: state.svTracker,
          svClass: state.svClass,
        })
      );
    } catch {}
  }

  // Helpers
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
  }
  let toastTimer = null;
  function showToast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2300);
  }
  function copyText(text, label) {
    const ok = () => showToast(`已复制${label || ""}：${text}`);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(ok, () => fallbackCopy(text, ok));
    } else {
      fallbackCopy(text, ok);
    }
  }
  function fallbackCopy(text, cb) {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); cb(); } catch {}
    ta.remove();
  }
  function fmtMoney(n) {
    return typeof n === "number" ? "$" + n.toLocaleString() : "—";
  }

  function pointInPoly(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1];
      const xj = poly[j][0], yj = poly[j][1];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi) inside = !inside;
    }
    return inside;
  }
  function detectCounty(x, y) {
    for (const c of SCHEMA.counties) {
      for (const poly of c.polys) {
        if (pointInPoly(x, y, poly)) return c.name;
      }
    }
    return "雷奥尼达海域";
  }

  // =========================================================
  // 1. OPENLAYERS ZERO-DRIFT OFFLINE MAP ENGINE
  // =========================================================
  const HALF = SCHEMA.worldHalf || 16384;
  const TILE_EXTENT = SCHEMA.tileExtent || [-12032, -10112, 5120, 12032];
  const OCEAN_HEX = SCHEMA.oceanHex || "#2f90b0";
  document.documentElement.style.background = OCEAN_HEX;
  document.body.style.background = OCEAN_HEX;
  $("#map").style.background = OCEAN_HEX;

  const projection = new ol.proj.Projection({
    code: "leonida",
    units: "pixels",
    extent: [-HALF, -HALF, HALF, HALF],
  });

  const tileGrid = new ol.tilegrid.TileGrid({
    origin: [-HALF, HALF],
    extent: TILE_EXTENT,
    tileSize: 256,
    resolutions: Array.from({ length: SCHEMA.maxZoom + 1 }, (_, z) => 32 / Math.pow(2, z)),
  });

  const tileSource = new ol.source.XYZ({
    url: "./assets/tiles/{z}/{x}/{y}.jpg",
    projection,
    tileGrid,
    wrapX: false,
    tileLoadFunction(tile, src) {
      const img = tile.getImage();
      img.onerror = () => {
        if (!img.dataset.fb) {
          img.dataset.fb = "1";
          img.src = "./assets/tiles/ocean.jpg";
        }
      };
      img.src = src;
    },
  });

  const tileLayer = new ol.layer.Tile({
    className: "g6-tile-layer",
    extent: TILE_EXTENT,
    source: tileSource,
    preload: 2,
  });

  // County boundaries
  const countySource = new ol.source.Vector();
  SCHEMA.counties.forEach((c) => {
    c.polys.forEach((poly) => {
      countySource.addFeature(new ol.Feature({ geometry: new ol.geom.Polygon([poly]), name: c.name }));
    });
  });
  const countyLayer = new ol.layer.Vector({
    source: countySource,
    visible: state.showCounties,
    zIndex: 10,
    style: new ol.style.Style({
      stroke: new ol.style.Stroke({ color: "rgba(244, 244, 248, 0.76)", width: 1.8 }),
      fill: new ol.style.Fill({ color: "rgba(24, 21, 37, 0.04)" }),
    }),
  });

  // Chinese place & water labels
  const placeSource = new ol.source.Vector();
  PLACES.forEach((p) => {
    placeSource.addFeature(new ol.Feature({
      geometry: new ol.geom.Point([p.x, p.y]),
      label: p.n,
      minZ: p.z,
      isWater: !!p.w,
    }));
  });
  const placeStyleCache = new Map();
  const placeLayer = new ol.layer.Vector({
    source: placeSource,
    visible: state.showPlaces,
    zIndex: 15,
    declutter: true,
    style(feature, resolution) {
      const zoom = Math.log2(32 / resolution);
      const minZ = feature.get("minZ") || 0;
      if (zoom < minZ + 1.2) return null;
      const lbl = feature.get("label");
      const isWater = feature.get("isWater");
      const big = minZ <= -0.5;
      const key = `${lbl}|${isWater ? 1 : 0}|${big ? 1 : 0}`;
      let st = placeStyleCache.get(key);
      if (!st) {
        st = new ol.style.Style({
          text: new ol.style.Text({
            text: lbl,
            font: `${isWater ? "italic 600" : big ? "800" : "700"} ${big ? 14 : 12}px "PingFang SC","Microsoft YaHei",sans-serif`,
            fill: new ol.style.Fill({ color: isWater ? "rgba(186, 230, 253, 0.92)" : "rgba(255, 255, 255, 0.94)" }),
            stroke: new ol.style.Stroke({ color: "rgba(7, 15, 28, 0.9)", width: 3.5 }),
            overflow: true,
          }),
        });
        placeStyleCache.set(key, st);
      }
      return st;
    },
  });

  // Crisp 26-28px Game Icon Renderer
  const iconStyleCache = new Map();
  const badgeCanvasCache = new Map();

  function getEmojiBadgeCanvas(color, emoji) {
    const k = color + "|" + emoji;
    if (badgeCanvasCache.has(k)) return badgeCanvasCache.get(k);
    const sz = 48;
    const c = document.createElement("canvas");
    c.width = sz; c.height = sz;
    const ctx = c.getContext("2d");
    ctx.beginPath();
    ctx.arc(sz / 2, sz / 2, 20, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.font = "22px 'Segoe UI Emoji','Apple Color Emoji',sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(emoji, sz / 2, sz / 2 + 1);
    badgeCanvasCache.set(k, c);
    return c;
  }

  function getMarkerStyle(m, zoom) {
    const cat = catById.get(m.c) || { color: "#94a3b8", icon: "", emoji: "📍" };
    const isFav = favSet.has(m.id);
    const isSel = m.id === selectedId;
    const hasCode = !!m.cd;

    const zoomBucket = zoom < 1.5 ? 0 : zoom < 3.2 ? 1 : 2;
    const baseScale = [0.78, 0.94, 1.08][zoomBucket] * state.iconScale * (isSel ? 1.24 : 1);
    const key = `${m.c}|${zoomBucket}|${state.iconScale}|${isFav ? 1 : 0}|${isSel ? 1 : 0}|${hasCode ? 1 : 0}`;
    if (iconStyleCache.has(key)) return iconStyleCache.get(key);

    const styles = [];
    if (isSel) {
      styles.push(new ol.style.Style({
        image: new ol.style.Circle({
          radius: 19 * baseScale,
          fill: new ol.style.Fill({ color: "rgba(229, 110, 183, 0.24)" }),
          stroke: new ol.style.Stroke({ color: "#f4f4f8", width: 2.5 }),
        }),
        zIndex: 900,
      }));
    } else if (isFav) {
      styles.push(new ol.style.Style({
        image: new ol.style.Circle({
          radius: 15 * baseScale,
          stroke: new ol.style.Stroke({ color: "#e7d98b", width: 2 }),
        }),
        zIndex: 200,
      }));
    }

    if (cat.icon) {
      styles.push(new ol.style.Style({
        image: new ol.style.Icon({
          src: cat.icon,
          width: Math.round(28 * baseScale),
          crossOrigin: null,
        }),
        zIndex: isSel ? 910 : hasCode ? 150 : 100,
      }));
    } else {
      const cvs = getEmojiBadgeCanvas(cat.color || "#ff4d8d", cat.emoji || "📍");
      styles.push(new ol.style.Style({
        image: new ol.style.Icon({
          img: cvs,
          imgSize: [48, 48],
          width: Math.round(26 * baseScale),
        }),
        zIndex: isSel ? 910 : 140,
      }));
    }

    if (hasCode) {
      styles.push(new ol.style.Style({
        image: new ol.style.Circle({
          radius: 3.8,
          displacement: [10 * baseScale, 10 * baseScale],
          fill: new ol.style.Fill({ color: "#fbbf24" }),
          stroke: new ol.style.Stroke({ color: "#09101c", width: 1.4 }),
        }),
        zIndex: isSel ? 920 : 160,
      }));
    }

    iconStyleCache.set(key, styles);
    return styles;
  }

  const markerSource = new ol.source.Vector();
  const markerLayer = new ol.layer.Vector({
    source: markerSource,
    zIndex: 30,
    style(feature, resolution) {
      return getMarkerStyle(feature.get("marker"), Math.log2(32 / resolution));
    },
  });

  const spawnSource = new ol.source.Vector();
  const spawnLayer = new ol.layer.Vector({
    source: spawnSource,
    zIndex: 35,
    style: new ol.style.Style({
      image: new ol.style.RegularShape({
        points: 4, radius: 9,
        fill: new ol.style.Fill({ color: "#e56eb7" }),
        stroke: new ol.style.Stroke({ color: "#181526", width: 2 }),
      }),
    }),
  });

  // Plan / Check-In Route Layers (Delicate Non-Obstructive Lines BELOW Markers + Numbered/Checkable Stops!)
  const PLAN_LS_KEY = "gta6_plan_done_v1";
  const planState = {
    active: false,
    mode: "route", // "route" (ordered + delicate line) | "pins" (unordered collection, no line)
    key: "",
    title: "",
    items: [],     // [{ rawId, kind: "marker"|"spawn", marker?, spawn?, coord: [x,y], name, sub }]
    curIdx: 0,
    doneSet: new Set(),
    showLines: true,
    listOpen: false,
  };

  const planLineSource = new ol.source.Vector();
  const planLineLayer = new ol.layer.Vector({
    source: planLineSource,
    zIndex: 28,
    style(feature) {
      const done = feature.get("segDone");
      return new ol.style.Style({
        stroke: new ol.style.Stroke({
          color: done ? "rgba(255, 255, 255, 0.22)" : "rgba(229, 110, 183, 0.56)",
          width: done ? 1.6 : 2.0,
          lineDash: done ? [4, 7] : [6, 7],
          lineCap: "round",
        }),
      });
    },
  });

  const planMarkerSource = new ol.source.Vector();
  const planMarkerLayer = new ol.layer.Vector({
    source: planMarkerSource,
    zIndex: 40,
    style(feature) {
      const idx = feature.get("planIdx");
      const item = planState.items[idx];
      if (!item) return null;
      const isCur = idx === planState.curIdx;
      const isDone = planState.doneSet.has(idx);
      const scale = state.iconScale * (isCur ? 1.18 : 1.0);
      const styles = [];

      if (isCur) {
        styles.push(new ol.style.Style({
          image: new ol.style.Circle({
            radius: 20 * scale,
            fill: new ol.style.Fill({ color: "rgba(229, 110, 183, 0.22)" }),
            stroke: new ol.style.Stroke({ color: "#f4f4f8", width: 2.4 }),
          }),
          zIndex: 950,
        }));
      } else if (!isDone) {
        styles.push(new ol.style.Style({
          image: new ol.style.Circle({
            radius: 16 * scale,
            fill: new ol.style.Fill({ color: "rgba(23, 20, 36, 0.42)" }),
            stroke: new ol.style.Stroke({ color: planState.mode === "route" ? "rgba(229, 110, 183, 0.78)" : "rgba(231, 217, 139, 0.78)", width: 1.8 }),
          }),
          zIndex: 400,
        }));
      }

      if (item.kind === "marker" && item.marker) {
        const cat = catById.get(item.marker.c) || { color: "#d8b24c", icon: "", emoji: "📍" };
        if (cat.icon) {
          styles.push(new ol.style.Style({
            image: new ol.style.Icon({
              src: cat.icon,
              width: Math.round(28 * scale),
              opacity: isDone ? 0.46 : 1,
              crossOrigin: null,
            }),
            zIndex: isCur ? 960 : 500,
          }));
        } else {
          const cvs = getEmojiBadgeCanvas(cat.color || "#d8b24c", cat.emoji || "📍");
          styles.push(new ol.style.Style({
            image: new ol.style.Icon({ img: cvs, imgSize: [48, 48], width: Math.round(26 * scale), opacity: isDone ? 0.46 : 1 }),
            zIndex: isCur ? 960 : 500,
          }));
        }
      } else {
        styles.push(new ol.style.Style({
          image: new ol.style.RegularShape({
            points: 4, radius: 10 * scale,
            fill: new ol.style.Fill({ color: isDone ? "rgba(229,110,183,0.42)" : "#e56eb7" }),
            stroke: new ol.style.Stroke({ color: "#181526", width: 2 }),
          }),
          zIndex: isCur ? 960 : 500,
        }));
      }

      if (planState.mode === "route" || isDone) {
        styles.push(new ol.style.Style({
          image: new ol.style.Circle({
            radius: 8.5,
            displacement: [11 * scale, 11 * scale],
            fill: new ol.style.Fill({ color: isDone ? "#4ade80" : (isCur ? "#e56eb7" : "#f4f4f8") }),
            stroke: new ol.style.Stroke({ color: "#181526", width: 1.6 }),
          }),
          text: new ol.style.Text({
            text: isDone ? "✓" : String(idx + 1),
            offsetX: 11 * scale,
            offsetY: -11 * scale + 0.5,
            font: '800 10px "Bahnschrift","Segoe UI",sans-serif',
            fill: new ol.style.Fill({ color: isDone ? "#052e16" : "#14121d" }),
          }),
          zIndex: isCur ? 970 : 600,
        }));
      }
      return styles;
    },
  });

  // Player Current Position ("我在这里") + Distance Guide Line Layer
  const playerSource = new ol.source.Vector();
  let selectedCoord = null;
  const playerLayer = new ol.layer.Vector({
    source: playerSource,
    zIndex: 45,
    style(feature) {
      const kind = feature.get("pkind");
      if (kind === "line") {
        return new ol.style.Style({
          stroke: new ol.style.Stroke({
            color: "rgba(229, 110, 183, 0.88)",
            width: 2.2,
            lineDash: [7, 6],
          }),
          text: new ol.style.Text({
            text: feature.get("distLabel") || "",
            font: '700 12px "Bahnschrift","PingFang SC","Microsoft YaHei",sans-serif',
            fill: new ol.style.Fill({ color: "#ffffff" }),
            backgroundFill: new ol.style.Fill({ color: "rgba(23, 20, 36, 0.88)" }),
            backgroundStroke: new ol.style.Stroke({ color: "rgba(229, 110, 183, 0.7)", width: 1 }),
            padding: [2, 6, 2, 6],
            overflow: true,
          }),
        });
      }
      return [
        new ol.style.Style({
          image: new ol.style.Circle({
            radius: 13,
            fill: new ol.style.Fill({ color: "rgba(244, 244, 248, 0.16)" }),
            stroke: new ol.style.Stroke({ color: "rgba(244, 244, 248, 0.82)", width: 1.6, lineDash: [4, 3] }),
          }),
        }),
        new ol.style.Style({
          image: new ol.style.Circle({
            radius: 5.5,
            fill: new ol.style.Fill({ color: "#ffffff" }),
            stroke: new ol.style.Stroke({ color: "#181526", width: 2.2 }),
          }),
        }),
      ];
    },
  });

  function calcDist(x, y) {
    if (!Array.isArray(state.userPos) || state.userPos.length < 2) return null;
    const dx = x - state.userPos[0], dy = y - state.userPos[1];
    return Math.hypot(dx, dy);
  }
  function fmtDist(d) {
    if (d == null || !isFinite(d)) return "";
    return d < 1000 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(2)} km`;
  }
  function vehMinDist(v) {
    if (!Array.isArray(state.userPos)) return null;
    let best = Infinity;
    if (v.mks && v.mks.length) {
      for (const mid of v.mks) {
        const m = markerById.get(mid);
        if (m) {
          const d = calcDist(m.x, m.y);
          if (d != null && d < best) best = d;
        }
      }
    }
    if (v.sk && spawnByKey.has(v.sk)) {
      const pts = spawnByKey.get(v.sk).pts;
      for (let i = 0; i < pts.length; i += 2) {
        const d = calcDist(pts[i], pts[i + 1]);
        if (d != null && d < best) best = d;
      }
    }
    return isFinite(best) ? best : null;
  }

  function rebuildPlayerOverlay() {
    playerSource.clear(true);
    if (!Array.isArray(state.userPos) || state.userPos.length < 2) return;
    playerSource.addFeature(new ol.Feature({ geometry: new ol.geom.Point(state.userPos), pkind: "pos" }));
    if (Array.isArray(selectedCoord) && selectedCoord.length >= 2) {
      const d = calcDist(selectedCoord[0], selectedCoord[1]);
      if (d != null && d > 12) {
        playerSource.addFeature(new ol.Feature({
          geometry: new ol.geom.LineString([state.userPos, selectedCoord]),
          pkind: "line",
          distLabel: fmtDist(d),
        }));
      }
    }
  }

  function setUserPos(coord, silent) {
    state.userPos = [Math.round(coord[0]), Math.round(coord[1])];
    rebuildPlayerOverlay();
    renderActivePills();
    saveState();
    if ($("#vehicle-modal").classList.contains("open")) renderVehicleFinder();
    if ($("#safe-modal").classList.contains("open")) renderSafeList();
    if (!silent) showToast(`📍 已设当前位置（${detectCounty(coord[0], coord[1])}）`);
  }
  function clearUserPos() {
    state.userPos = null;
    rebuildPlayerOverlay();
    renderActivePills();
    saveState();
    if ($("#vehicle-modal").classList.contains("open")) renderVehicleFinder();
    if ($("#safe-modal").classList.contains("open")) renderSafeList();
    showToast("已清除当前位置定位");
  }

  const view = new ol.View({
    projection,
    center: [-2600, 900],
    zoom: 1.4,
    minZoom: 0,
    maxZoom: 7.2,
    extent: [-14500, -12500, 7500, 14500],
    constrainOnlyCenter: true,
    smoothExtentConstraint: true,
    constrainResolution: false,
  });

  const map = new ol.Map({
    target: "map",
    layers: [tileLayer, countyLayer, placeLayer, planLineLayer, markerLayer, spawnLayer, planMarkerLayer, playerLayer],
    view,
    controls: [],
    interactions: ol.interaction.defaults.defaults({
      altShiftDragRotate: false,
      pinchRotate: false,
    }),
  });

  // =========================================================
  // 2. FILTERING, MAP SYNC & FLOATING ACTIVE LAYER PILLS
  // =========================================================
  // 7 Clean Player-Priority Top-Level Vehicle Groups + Cascading Level-2 Sub-Classes
  const VEH_CLASS_GROUPS = [
    {
      id: "sports_all", label: "跑车",
      classes: ["超级跑车", "跑车", "轿跑车"],
      subs: [
        { id: "super",  label: "超级跑车", classes: ["超级跑车"] },
        { id: "sports", label: "跑车",     classes: ["跑车"] },
        { id: "coupe",  label: "轿跑车",   classes: ["轿跑车"] },
      ],
    },
    {
      id: "moto_all", label: "摩托",
      classes: ["超级摩托", "运动摩托车", "越野摩托", "Chopper 摩托", "四轮摩托", "踏板车"],
      subs: [
        { id: "road_moto", label: "公路摩托（超摩+运摩）", classes: ["超级摩托", "运动摩托车"] },
        { id: "off_moto",  label: "越野摩托", classes: ["越野摩托"] },
        { id: "chopper",   label: "Chopper 摩托", classes: ["Chopper 摩托"] },
        { id: "quad",      label: "四轮摩托", classes: ["四轮摩托"] },
        { id: "scooter",   label: "踏板车",   classes: ["踏板车"] },
      ],
    },
    {
      id: "offroad_all", label: "越野与皮卡",
      classes: ["越野车", "皮卡", "SUV"],
      subs: [
        { id: "offroad", label: "越野车", classes: ["越野车"] },
        { id: "pickup",  label: "皮卡",   classes: ["皮卡"] },
        { id: "suv",     label: "SUV",    classes: ["SUV"] },
      ],
    },
    {
      id: "muscle", label: "肌肉车",
      classes: ["肌肉车"],
      subs: [],
    },
    {
      id: "sedan_all", label: "轿车与厢车",
      classes: ["轿车", "厢式车"],
      subs: [
        { id: "sedan", label: "轿车",   classes: ["轿车"] },
        { id: "van",   label: "厢式车", classes: ["厢式车"] },
      ],
    },
    {
      id: "air_sea", label: "航空与船只",
      classes: ["直升机", "飞机", "喷气机", "快艇", "动力艇", "水上摩托", "游艇", "河船", "作业船", "水上载具"],
      subs: [
        { id: "heli",   label: "直升机",       classes: ["直升机"] },
        { id: "plane",  label: "飞机与喷气机", classes: ["飞机", "喷气机"] },
        { id: "speed",  label: "快艇与动力艇", classes: ["快艇", "动力艇"] },
        { id: "jetski", label: "水上摩托",     classes: ["水上摩托"] },
        { id: "boat",   label: "游艇与河船",   classes: ["游艇", "河船", "作业船", "水上载具"] },
      ],
    },
    {
      id: "special_all", label: "特种与单车",
      classes: ["自行车", "军用载具", "特种车", "卡车", "工程车", "工业载具", "交通载具"],
      subs: [
        { id: "bike",     label: "自行车",         classes: ["自行车"] },
        { id: "military", label: "军用载具",       classes: ["军用载具"] },
        { id: "special",  label: "特种车",         classes: ["特种车"] },
        { id: "utility",  label: "卡车与工程/公交", classes: ["卡车", "工程车", "工业载具", "交通载具"] },
      ],
    },
  ];
  const vehClassGroupMap = new Map(VEH_CLASS_GROUPS.map((g) => [g.id, g]));
  const vehClassSetById = new Map();
  VEH_CLASS_GROUPS.forEach((g) => {
    vehClassSetById.set(g.id, new Set(g.classes));
    (g.subs || []).forEach((s) => vehClassSetById.set(s.id, new Set(s.classes)));
  });
  function matchesVehClassFilter(cls, mainVal, subVal) {
    if (subVal && subVal !== "all") {
      const sset = vehClassSetById.get(subVal);
      if (sset) return sset.has(cls);
    }
    if (!mainVal || mainVal === "all") return true;
    const gset = vehClassSetById.get(mainVal);
    if (gset) return gset.has(cls);
    return cls === mainVal;
  }

  function passesStandoutSubfilter(m) {
    if (m.c !== "standout-vehicle") return true;
    const v = m.vid ? vehById.get(m.vid) : null;
    if (!v) return true;
    if (state.svStdOnly && v.ed !== "standard") return false;
    if (!matchesVehClassFilter(v.cls, state.svClass)) return false;
    if (state.svTracker !== "all") {
      if (state.svTracker === "ch3") {
        if (v.tr !== "none" && v.tr !== "standard") return false;
      } else if (v.tr !== state.svTracker) return false;
    }
    return true;
  }

  function rebuildMarkersOnMap() {
    const feats = [];
    for (let i = 0; i < MARKERS.length; i++) {
      const m = MARKERS[i];
      if (!enabledCats.has(m.c)) continue;
      if (state.hideUltimate && m.ult === 1 && m.id !== selectedId) continue;
      if (state.onlyCoded && !m.cd) continue;
      if (!passesStandoutSubfilter(m)) continue;
      const f = new ol.Feature({ geometry: new ol.geom.Point([m.x, m.y]), marker: m, kind: "marker" });
      f.setId(m.id);
      feats.push(f);
    }
    markerSource.clear(true);
    markerSource.addFeatures(feats);
    renderActivePills();
  }

  function rebuildSpawnsOnMap() {
    const feats = [];
    enabledSpawns.forEach((skey) => {
      const sp = spawnByKey.get(skey);
      if (!sp) return;
      for (let i = 0; i < sp.pts.length; i += 2) {
        feats.push(new ol.Feature({
          geometry: new ol.geom.Point([sp.pts[i], sp.pts[i + 1]]),
          spawn: sp,
          spawnIdx: i / 2 + 1,
          kind: "spawn",
        }));
      }
    });
    spawnSource.clear(true);
    spawnSource.addFeatures(feats);
    renderActivePills();
  }

  // Top Floating Active Layer Pills (zero clutter when map is empty!)
  function renderActivePills() {
    const wrap = $("#active-pills");
    const items = [];
    if (Array.isArray(state.userPos)) {
      items.push({ type: "userpos", id: "userpos", name: "我的位置", icon: "", emoji: "📍" });
    }
    if (state.onlyCoded && enabledCats.size > 0) {
      items.push({ type: "coded", id: "coded", name: "仅含密码点", icon: "", emoji: "🔑" });
    }
    enabledCats.forEach((cid) => {
      const c = catById.get(cid);
      if (c) items.push({ type: "cat", id: cid, name: c.name, icon: c.icon, emoji: c.emoji });
    });
    enabledSpawns.forEach((sk) => {
      const sp = spawnByKey.get(sk);
      if (sp) items.push({ type: "spawn", id: sk, name: sp.n, icon: "", emoji: "🚘" });
    });

    if (!items.length) {
      wrap.innerHTML = "";
      syncMobileFabBadge(0);
      return;
    }
    syncMobileFabBadge(enabledCats.size + enabledSpawns.size);

    const MAX_SHOW = 4;
    const shown = items.slice(0, MAX_SHOW);
    let html = shown
      .map((it) => {
        const ic = it.icon ? `<img src="${esc(it.icon)}" alt="">` : (it.emoji ? `<span>${it.emoji}</span>` : "");
        return `<span class="apill">${ic}<span>${esc(it.name)}</span><button data-rm-type="${it.type}" data-rm-id="${esc(it.id)}" title="关闭">&times;</button></span>`;
      })
      .join("");
    if (items.length > MAX_SHOW) {
      html += `<span class="apill" style="color:#94a3b8;">+${items.length - MAX_SHOW} 项</span>`;
    }
    if (items.length >= 2) {
      html += `<button class="apill clear-pill" id="btn-pills-clear">清空</button>`;
    }
    wrap.innerHTML = html;

    wrap.querySelectorAll("[data-rm-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const t = btn.dataset.rmType;
        const id = btn.dataset.rmId;
        if (t === "userpos") { clearUserPos(); return; }
        if (t === "cat") enabledCats.delete(id);
        else if (t === "spawn") enabledSpawns.delete(id);
        else if (t === "coded") state.onlyCoded = false;
        state.activePreset = null;
        rebuildMarkersOnMap();
        rebuildSpawnsOnMap();
        renderRail();
        renderSubPane();
        renderPresetsList();
        saveState();
      });
    });

    const clr = $("#btn-pills-clear");
    if (clr) clr.addEventListener("click", clearAllLayers);
  }

  function clearAllLayers() {
    enabledCats.clear();
    enabledSpawns.clear();
    state.onlyCoded = false;
    state.activePreset = null;
    rebuildMarkersOnMap();
    rebuildSpawnsOnMap();
    renderRail();
    renderSubPane();
    renderPresetsList();
    saveState();
    showToast("已清空地图点位");
  }

  // =========================================================
  // 3. MAP POINTER INTERACTIONS
  // =========================================================
  const hoverTip = $("#hover-tip");
  const mapTarget = map.getTargetElement();

  function hitTestFeature(pixel, coord) {
    try {
      const hit = map.forEachFeatureAtPixel(pixel, (f, layer) => {
        if (layer === planMarkerLayer || layer === markerLayer || layer === spawnLayer) return f;
      }, { hitTolerance: 8 });
      if (hit) return hit;
    } catch {}
    // Fallback for file:// tainted-canvas SecurityError: exact pixel-radius lookup via spatial R-tree
    if (!coord) return null;
    const res = view.getResolution() || 1;
    const r = (isMobile() ? 24 : 18) * res;
    let best = null, bestD2 = r * r;
    const scan = (src) => {
      src.forEachFeatureInExtent([coord[0] - r, coord[1] - r, coord[0] + r, coord[1] + r], (f) => {
        const c = f.getGeometry().getCoordinates();
        const dx = c[0] - coord[0], dy = c[1] - coord[1];
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) { bestD2 = d2; best = f; }
      });
    };
    scan(planMarkerSource);
    scan(spawnSource);
    scan(markerSource);
    return best;
  }

  map.on("pointermove", (evt) => {
    if (evt.dragging || (evt.originalEvent && evt.originalEvent.pointerType === "touch")) {
      hoverTip.classList.remove("show");
      return;
    }
    const [x, y] = evt.coordinate;
    $("#hud-xy").textContent = `${Math.round(x)}, ${Math.round(y)}`;
    $("#hud-county").textContent = detectCounty(x, y);

    const hit = hitTestFeature(evt.pixel, evt.coordinate);

    if (hit) {
      mapTarget.style.cursor = "pointer";
      const k = hit.get("kind");
      if (k === "marker") {
        const m = hit.get("marker");
        const cat = catById.get(m.c) || { name: m.c, color: "#d8b24c" };
        hoverTip.style.setProperty("--tip-accent", cat.color || "#d8b24c");
        const d = calcDist(m.x, m.y);
        $("#ht-cat").textContent = cat.name
          + (m.gn ? ` · ${m.gn}` : "")
          + (m.ult ? " · 👑终极版" : "")
          + (d != null ? ` · ${fmtDist(d)}` : "")
          + (favSet.has(m.id) ? " · ★" : "");
        $("#ht-title").textContent = m.n;
        const meta = $("#ht-meta");
        if (m.cd) {
          meta.textContent = `🔑 ${m.cd}`;
          meta.style.display = "block";
        } else if (m.vid && vehById.has(m.vid)) {
          const v = vehById.get(m.vid);
          meta.textContent = `${v.cls} · ${TR_SHORT[v.tr]} · 柏油 ${v.rt[1] || "—"}` + (v.ed !== "standard" ? ` · ${ED_LABEL[v.ed]}` : "");
          meta.style.display = "block";
        } else {
          meta.style.display = "none";
        }
      } else if (k === "spawn") {
        const sp = hit.get("spawn");
        const v = sp.vid ? vehById.get(sp.vid) : null;
        const sc = hit.getGeometry().getCoordinates();
        const d = calcDist(sc[0], sc[1]);
        hoverTip.style.setProperty("--tip-accent", "#e56eb7");
        $("#ht-cat").textContent = `🚘 车型刷新点 #${hit.get("spawnIdx")}` + (d != null ? ` · ${fmtDist(d)}` : "");
        $("#ht-title").textContent = sp.n;
        const meta = $("#ht-meta");
        if (v) { meta.textContent = `${v.cls} · ${TR_SHORT[v.tr]} · 柏油 ${v.rt[1] || "—"}`; meta.style.display = "block"; }
        else meta.style.display = "none";
      } else if (k === "plan") {
        const idx = hit.get("planIdx");
        const item = planState.items[idx];
        if (item) {
          const d = calcDist(item.coord[0], item.coord[1]);
          hoverTip.style.setProperty("--tip-accent", planState.mode === "route" ? "#e56eb7" : "#e7d98b");
          const prefix = planState.mode === "route" ? `第 ${idx + 1}/${planState.items.length} 站` : `精选标点`;
          $("#ht-cat").textContent = prefix + (planState.doneSet.has(idx) ? " · ✓ 已打卡" : "") + (d != null ? ` · ${fmtDist(d)}` : "");
          $("#ht-title").textContent = item.name;
          const meta = $("#ht-meta");
          if (item.marker && item.marker.cd) { meta.textContent = `🔑 ${item.marker.cd}`; meta.style.display = "block"; }
          else if (item.sub) { meta.textContent = item.sub; meta.style.display = "block"; }
          else meta.style.display = "none";
        }
      }

      const oe = evt.originalEvent;
      let tx = oe.clientX + 15, ty = oe.clientY - 12;
      if (tx + 285 > window.innerWidth) tx = oe.clientX - 290;
      if (ty + 84 > window.innerHeight) ty = window.innerHeight - 94;
      hoverTip.style.left = tx + "px";
      hoverTip.style.top = Math.max(10, ty) + "px";
      hoverTip.classList.add("show");
    } else {
      mapTarget.style.cursor = "";
      hoverTip.classList.remove("show");
    }
  });

  map.getViewport().addEventListener("mouseleave", () => hoverTip.classList.remove("show"));

  // Right-click (Desktop) or 550ms Long-Press (Mobile/Touch) on map -> Set "我的位置" for distance measurement!
  map.getViewport().addEventListener("contextmenu", (e) => {
    e.preventDefault();
    const px = map.getEventPixel(e);
    const coord = map.getCoordinateFromPixel(px);
    if (coord) setUserPos(coord, false);
  });
  let lpTimer = null, lpStart = null;
  map.getViewport().addEventListener("touchstart", (e) => {
    clearTimeout(lpTimer);
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    lpStart = [t.clientX, t.clientY];
    const rect = mapTarget.getBoundingClientRect();
    const px = [t.clientX - rect.left, t.clientY - rect.top];
    lpTimer = setTimeout(() => {
      const coord = map.getCoordinateFromPixel(px);
      if (coord) setUserPos(coord, false);
      lpTimer = null;
    }, 550);
  }, { passive: true });
  map.getViewport().addEventListener("touchmove", (e) => {
    if (!lpTimer || !lpStart || !e.touches.length) return;
    const t = e.touches[0];
    if (Math.hypot(t.clientX - lpStart[0], t.clientY - lpStart[1]) > 12) {
      clearTimeout(lpTimer);
      lpTimer = null;
    }
  }, { passive: true });
  map.getViewport().addEventListener("touchend", () => { clearTimeout(lpTimer); lpTimer = null; }, { passive: true });
  map.getViewport().addEventListener("touchcancel", () => { clearTimeout(lpTimer); lpTimer = null; }, { passive: true });

  map.on("singleclick", (evt) => {
    // Clicking map closes gear popover cleanly
    closeGearPopover();
    const hit = hitTestFeature(evt.pixel, evt.coordinate);
    if (!hit) return;
    const k = hit.get("kind");
    if (k === "plan") focusPlanStop(hit.get("planIdx"), false, true);
    else if (k === "marker") selectMarker(hit.get("marker").id, false);
    else if (k === "spawn") openSpawnInspector(hit.get("spawn"), hit.getGeometry().getCoordinates(), hit.get("spawnIdx"));
  });

  view.on("change:resolution", () => {
    const z = view.getZoom();
    $("#hud-zoom").textContent = "Z" + (z != null ? z.toFixed(1) : "1.4");
  });

  const isMobile = () => window.innerWidth <= 768;

  // =========================================================
  // 4. LEFT DRAWER / MOBILE BOTTOM SHEET & MINIMAL FAB
  // =========================================================
  function syncMobileFabBadge(cnt) {
    const badge = $("#mfab-badge");
    if (!badge) return;
    const n = typeof cnt === "number" ? cnt : enabledCats.size + enabledSpawns.size;
    badge.textContent = n > 0 ? String(n) : "";
    badge.classList.toggle("show", n > 0);
  }

  function syncBackdropAndFab() {
    const insEl = $("#inspector");
    const insOpen = insEl ? insEl.classList.contains("open") : false;
    const sheetUp = isMobile() && (state.drawerOpen || insOpen);
    $("#sheet-backdrop").classList.toggle("show", sheetUp);
    const fab = $("#mobile-fab");
    if (fab) fab.classList.toggle("active", state.drawerOpen);
  }
  window.addEventListener("resize", syncBackdropAndFab);

  function syncDrawerOpen() {
    $("#drawer").classList.toggle("collapsed", !state.drawerOpen);
    $("#drawer-toggle").classList.toggle("open", state.drawerOpen);
    syncBackdropAndFab();
  }
  $("#drawer-toggle").addEventListener("click", () => {
    state.drawerOpen = !state.drawerOpen;
    syncDrawerOpen();
    saveState();
  });

  // Mobile Single Bottom-Left Minimal Button -> Always defaults to "图层" tab when opening
  const mobileFab = $("#mobile-fab");
  if (mobileFab) {
    mobileFab.addEventListener("click", () => {
      closeGearPopover();
      closeInspectorUI();
      if (state.drawerOpen) {
        state.drawerOpen = false;
      } else {
        state.drawerOpen = true;
        switchTab("layers");
      }
      syncDrawerOpen();
    });
  }

  // Backdrop click & touch swipe-down to close Bottom Sheets cleanly
  $("#sheet-backdrop").addEventListener("click", () => {
    if (inspector.classList.contains("open")) closeInspectorUI();
    if (state.drawerOpen && isMobile()) { state.drawerOpen = false; syncDrawerOpen(); }
  });

  function bindSwipeDown(handleEl, onDismiss) {
    if (!handleEl) return;
    let startY = 0;
    handleEl.addEventListener("touchstart", (e) => { startY = e.touches[0].clientY; }, { passive: true });
    handleEl.addEventListener("touchend", (e) => {
      if (e.changedTouches[0].clientY - startY > 36) onDismiss();
    }, { passive: true });
    handleEl.addEventListener("click", () => { if (isMobile()) onDismiss(); });
  }
  bindSwipeDown($("#drawer-handle"), () => { state.drawerOpen = false; syncDrawerOpen(); });
  bindSwipeDown($("#inspector-handle"), closeInspectorUI);

  function switchTab(tabId) {
    state.activeTab = tabId;
    $$(".dtab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabId));
    $$(".tab-pane").forEach((p) => p.classList.toggle("active", p.id === "pane-" + tabId));
    if (tabId === "favs") renderFavoritesList();
    if (tabId === "tools") renderPresetsList();
    saveState();
  }
  $$(".dtab").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));

  const svClasses = [...new Set(VEHICLES.filter((v) => v.k === "s").map((v) => v.cls))].sort((a, b) => a.localeCompare(b, "zh-CN"));

  function renderRail() {
    const rail = $("#group-rail");
    rail.innerHTML = SCHEMA.groups
      .map((g) => {
        const cats = SCHEMA.categories.filter((c) => c.group === g.id && (catCounts.get(c.id) || 0) > 0);
        let activeCats = cats.filter((c) => enabledCats.has(c.id)).length;
        if (g.id === "vehicles" && enabledSpawns.size > 0) activeCats += enabledSpawns.size;
        const isActive = state.activeGroup === g.id;
        const icHtml = g.icon
          ? `<img class="rail-ic" src="${esc(g.icon)}" alt="">`
          : `<span class="rail-dot" style="background:${esc(g.color)}"></span>`;
        return `
          <button class="rail-item ${isActive ? "active" : ""} ${activeCats > 0 ? "has-active" : ""}" data-gid="${esc(g.id)}" title="${esc(g.name)}">
            <span class="rail-left">
              ${icHtml}
              <span class="rail-name">${esc(g.short || g.name)}</span>
            </span>
            ${activeCats ? `<span class="rail-cnt">${activeCats}</span>` : ""}
          </button>`;
      })
      .join("");

    rail.querySelectorAll(".rail-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeGroup = btn.dataset.gid;
        renderRail();
        renderSubPane();
        saveState();
      });
    });
  }

  function renderSubPane() {
    const pane = $("#sub-pane");
    const grp = SCHEMA.groups.find((g) => g.id === state.activeGroup) || SCHEMA.groups[0];
    const cats = SCHEMA.categories.filter((c) => c.group === grp.id && (catCounts.get(c.id) || 0) > 0);
    const allOn = cats.length > 0 && cats.every((c) => enabledCats.has(c.id));
    const isSpacious = cats.length <= 10;

    const cardsHtml = cats
      .map((c) => {
        const on = enabledCats.has(c.id);
        const cnt = catCounts.get(c.id) || 0;
        const ic = c.icon
          ? `<img class="sub-ic" src="${esc(c.icon)}" alt="">`
          : `<span class="sub-ic-emoji" style="background:${esc(c.color)}">${c.emoji || "📍"}</span>`;
        return `
          <div class="sub-card ${on ? "on" : "off"}" data-cid="${esc(c.id)}" title="${esc(c.name)} (${esc(c.name_en)})">
            ${ic}
            <div class="sub-meta">
              <div class="sub-name">${esc(c.name)}</div>
              <div class="sub-cnt">${cnt}</div>
            </div>
            <button class="sub-only" data-only="${esc(c.id)}" title="只显示此项">只看</button>
          </div>`;
      })
      .join("");

    let extraHtml = "";
    if (grp.id === "vehicles" && enabledCats.has("standout-vehicle")) {
      const clsOpts = [`<option value="all">全部车型</option>`]
        .concat(VEH_CLASS_GROUPS.map((g) => `<option value="${esc(g.id)}" ${state.svClass === g.id ? "selected" : ""}>${esc(g.label)}</option>`))
        .join("");
      extraHtml += `
        <div class="sv-subfilter">
          <div class="sv-sub-title">特色载具地图筛选</div>
          <div class="sv-sub-row">
            <select class="sv-sub-select" id="sv-sub-tracker">
              <option value="all" ${state.svTracker === "all" ? "selected" : ""}>追踪器：全部</option>
              <option value="none" ${state.svTracker === "none" ? "selected" : ""}>🟢 无追踪器(第2章)</option>
              <option value="ch3" ${state.svTracker === "ch3" ? "selected" : ""}>🔵 无+普通(第3章)</option>
              <option value="standard" ${state.svTracker === "standard" ? "selected" : ""}>🔵 仅普通追踪器</option>
              <option value="advanced" ${state.svTracker === "advanced" ? "selected" : ""}>🟠 高级追踪器</option>
              <option value="unknown" ${state.svTracker === "unknown" ? "selected" : ""}>⚪ 待确认</option>
            </select>
            <select class="sv-sub-select" id="sv-sub-class">${clsOpts}</select>
          </div>
          <label class="sv-mini-check">
            <input type="checkbox" id="sv-sub-std" ${state.svStdOnly ? "checked" : ""}> 排除终极/豪华版与预购版
          </label>
        </div>`;
    }

    // Clean jump entry to dedicated 255-model Spawn Browser Modal
    if (grp.id === "vehicles") {
      const picked = enabledSpawns.size;
      extraHtml += `
        <button class="spawn-jump-btn" id="btn-jump-spawns">
          <span>🚘 街头刷车点标记（255 款）${picked ? `（已选 ${picked}）` : ""}</span>
          <span>›</span>
        </button>`;
    }

    pane.innerHTML = `
      <div class="sub-head">
        <span class="sub-title">${esc(grp.name)}</span>
        <button class="sub-head-btn" id="sub-toggle-all">${allOn ? "全关" : "全开"}</button>
      </div>
      <div class="sub-grid ${isSpacious ? "spacious" : ""}">${cardsHtml}</div>
      ${extraHtml}
    `;

    $("#sub-toggle-all").addEventListener("click", () => {
      cats.forEach((c) => (allOn ? enabledCats.delete(c.id) : enabledCats.add(c.id)));
      state.activePreset = null;
      state.onlyCoded = false;
      renderRail();
      renderSubPane();
      rebuildMarkersOnMap();
      saveState();
    });

    pane.querySelectorAll(".sub-card").forEach((card) => {
      card.addEventListener("click", (e) => {
        if (e.target.closest(".sub-only")) return;
        const cid = card.dataset.cid;
        if (enabledCats.has(cid)) enabledCats.delete(cid);
        else enabledCats.add(cid);
        state.activePreset = null;
        state.onlyCoded = false;
        renderRail();
        renderSubPane();
        rebuildMarkersOnMap();
        saveState();
      });
    });

    pane.querySelectorAll(".sub-only").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const cid = btn.dataset.only;
        enabledCats.clear();
        enabledCats.add(cid);
        state.activePreset = null;
        state.onlyCoded = false;
        renderRail();
        renderSubPane();
        rebuildMarkersOnMap();
        saveState();
      });
    });

    const st = $("#sv-sub-tracker");
    if (st) st.addEventListener("change", () => { state.svTracker = st.value; rebuildMarkersOnMap(); saveState(); });
    const sc = $("#sv-sub-class");
    if (sc) sc.addEventListener("change", () => { state.svClass = sc.value; rebuildMarkersOnMap(); saveState(); });
    const ss = $("#sv-sub-std");
    if (ss) ss.addEventListener("change", () => { state.svStdOnly = ss.checked; rebuildMarkersOnMap(); saveState(); });

    const jumpBtn = $("#btn-jump-spawns");
    if (jumpBtn) jumpBtn.addEventListener("click", openSpawnModal);
  }

  // Tab 2: Tools & Presets Subpage (True Toggle: click again to deactivate!)
  function renderPresetsList() {
    const wrap = $("#preset-list");
    wrap.innerHTML = SCHEMA.presets
      .map((p) => {
        const isOn = state.activePreset === p.id;
        return `
        <button class="preset-item ${isOn ? "active" : ""}" data-pid="${esc(p.id)}">
          <span class="preset-ic">${p.icon || "📌"}</span>
          <div class="preset-info">
            <div class="preset-name"><span>${esc(p.name)}</span>${isOn ? `<span class="preset-check">已开启</span>` : ""}</div>
            <div class="preset-desc">${esc(p.desc)}</div>
          </div>
        </button>`;
      })
      .join("");

    wrap.querySelectorAll(".preset-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = SCHEMA.presets.find((x) => x.id === btn.dataset.pid);
        if (!p) return;
        if (state.activePreset === p.id) {
          // Second click clears this preset cleanly
          enabledCats.clear();
          state.activePreset = null;
          state.onlyCoded = false;
          rebuildMarkersOnMap();
          renderRail();
          renderSubPane();
          renderPresetsList();
          saveState();
          showToast(`已取消专题：${p.name}`);
          return;
        }
        enabledCats.clear();
        p.cats.forEach((c) => enabledCats.add(c));
        state.activePreset = p.id;
        state.onlyCoded = !!p.onlyCoded;
        rebuildMarkersOnMap();
        renderRail();
        renderSubPane();
        renderPresetsList();
        saveState();
        showToast(`已开启专题：${p.name}`);
      });
    });
  }

  // Tab 3: Favorites
  function syncFavBadge() {
    const txt = favSet.size > 0 ? String(favSet.size) : "";
    $("#fav-tab-count").textContent = txt;
  }
  function renderFavoritesList() {
    syncFavBadge();
    const wrap = $("#favs-list");
    const items = [...favSet].map((id) => markerById.get(id)).filter(Boolean);
    if (!items.length) {
      wrap.innerHTML = `<div class="fav-empty">暂无收藏点位<br>点击地图任意图标，点右上角 <strong>☆</strong> 即可收藏</div>`;
      return;
    }
    wrap.innerHTML = items
      .map((m) => {
        const cat = catById.get(m.c) || { name: m.c, color: "#64748b", emoji: "📍" };
        const county = countyById.get(m.co);
        const ic = cat.icon
          ? `<img class="sr-icon" src="${esc(cat.icon)}" alt="">`
          : `<span class="sr-emoji" style="background:${esc(cat.color)}">${cat.emoji || "📍"}</span>`;
        return `
          <div class="fav-row" data-fid="${esc(m.id)}">
            ${ic}
            <div class="sr-body">
              <div class="sr-title">${esc(m.n)}</div>
              <div class="sr-sub">
                <span>${esc(cat.name)}</span>
                ${county ? `<span>· ${esc(county.name)}</span>` : ""}
                ${m.cd ? `<span class="sr-code">🔑 ${esc(m.cd)}</span>` : ""}
              </div>
            </div>
            <button class="fav-rm" data-unfav="${esc(m.id)}" title="取消收藏">&times;</button>
          </div>`;
      })
      .join("");

    wrap.querySelectorAll(".fav-row").forEach((row) => {
      row.addEventListener("click", (e) => {
        if (e.target.closest(".fav-rm")) return;
        selectMarker(row.dataset.fid, true);
      });
    });
    wrap.querySelectorAll(".fav-rm").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        favSet.delete(btn.dataset.unfav);
        saveState();
        renderFavoritesList();
        markerLayer.changed();
        if (selectedId === btn.dataset.unfav) syncInspectorStar(selectedId);
      });
    });
  }

  // =========================================================
  // 5. GLOBAL BILINGUAL SEARCH
  // =========================================================
  const searchInput = $("#search-input");
  const searchClear = $("#search-clear");
  const searchResults = $("#search-results");

  function runSearch(query) {
    const q = query.trim().toLowerCase();
    searchClear.classList.toggle("show", q.length > 0);
    if (!q) { searchResults.classList.remove("open"); return; }

    const tokens = q.split(/\s+/).filter(Boolean);
    const hits = [];
    for (let i = 0; i < MARKERS.length; i++) {
      const m = MARKERS[i];
      const cat = catById.get(m.c);
      const county = countyById.get(m.co);
      const hay = `${m.n} ${m.ne || ""} ${m.cd || ""} ${m.d || ""} ${m.r || ""} ${cat ? cat.name : ""} ${county ? county.name : ""}`.toLowerCase();
      let ok = true;
      for (const tk of tokens) { if (!hay.includes(tk)) { ok = false; break; } }
      if (ok) {
        let sc = 0;
        if (m.cd && m.cd.toLowerCase().includes(q)) sc += 60;
        if (m.n.toLowerCase().includes(q)) sc += 30;
        if (m.ne && m.ne.toLowerCase().includes(q)) sc += 20;
        if (["safe", "big-bank", "bank", "standout-vehicle", "easter-egg", "vice-city-portal", "unique-weapon"].includes(m.c)) sc += 12;
        hits.push({ m, sc });
      }
    }
    hits.sort((a, b) => b.sc - a.sc);
    const top = hits.slice(0, 50);

    if (!top.length) {
      searchResults.innerHTML = `<div class="sr-head"><span>未找到 “${esc(query)}”</span></div>`;
      searchResults.classList.add("open");
      return;
    }

    searchResults.innerHTML =
      `<div class="sr-head"><span>找到 <strong>${hits.length}</strong> 处${hits.length > 50 ? "（前50条）" : ""}</span><span>点击定位</span></div>` +
      top.map(({ m }) => {
        const cat = catById.get(m.c) || { name: m.c, color: "#64748b", emoji: "📍" };
        const county = countyById.get(m.co);
        const ic = cat.icon ? `<img class="sr-icon" src="${esc(cat.icon)}" alt="">` : `<span class="sr-emoji" style="background:${esc(cat.color)}">${cat.emoji || "📍"}</span>`;
        return `<div class="sr-item" data-id="${esc(m.id)}">
          ${ic}
          <div class="sr-body">
            <div class="sr-title">${esc(m.n)}</div>
            <div class="sr-sub">
              <span>${esc(cat.name)}</span>
              ${county ? `<span>· ${esc(county.name)}</span>` : ""}
              ${m.cd ? `<span class="sr-code">🔑 ${esc(m.cd)}</span>` : ""}
            </div>
          </div>
        </div>`;
      }).join("");

    searchResults.classList.add("open");
    searchResults.querySelectorAll(".sr-item").forEach((el) => {
      el.addEventListener("click", () => {
        searchResults.classList.remove("open");
        selectMarker(el.dataset.id, true);
      });
    });
  }

  let sDeb = null;
  searchInput.addEventListener("input", () => { clearTimeout(sDeb); sDeb = setTimeout(() => runSearch(searchInput.value), 80); });
  searchInput.addEventListener("focus", () => { if (searchInput.value.trim()) runSearch(searchInput.value); });
  searchClear.addEventListener("click", () => { searchInput.value = ""; runSearch(""); searchInput.focus(); });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-box")) searchResults.classList.remove("open");
    if (!e.target.closest("#map-hud")) closeGearPopover();
  });

  // =========================================================
  // 6. SHARED VEHICLE CARD RENDERER
  // =========================================================
  function renderVehicleBadgesHtml(v) {
    const out = [];
    if (v.ed !== "standard") out.push(`<span class="vbadge ed-special">${esc(ED_LABEL[v.ed])}</span>`);
    let trText = TR_SHORT[v.tr] || "待确认";
    if (v.tr === "unknown" && v.btr) trText = `待确认(原版:${TR_SHORT[v.btr]})`;
    out.push(`<span class="vbadge tr-${esc(v.tr)}" title="${esc(TR_LABEL[v.tr])}">${esc(trText)}</span>`);
    if (v.rg === 1) out.push(`<span class="vbadge reg-yes">可登记${v.rc ? " " + fmtMoney(v.rc) : ""}</span>`);
    else if (v.rg === 0) out.push(`<span class="vbadge reg-no">不可登记</span>`);
    if (v.dt) out.push(`<span class="vbadge dt">${esc(v.dt)}</span>`);
    if (v.lk === "advanced") out.push(`<span class="vbadge lock">需 Key Cloner</span>`);
    else if (v.lk === "modern") out.push(`<span class="vbadge lock">现代锁</span>`);
    return out.join("");
  }

  function renderStatBarsHtml(v) {
    const labels = ["速度", "加速", "公路操控", "越野操控", "耐久"];
    return labels.map((lb, i) => {
      const val = Number(v.st[i] || 0);
      return `<div class="stat-row">
        <span class="sk">${lb}</span>
        <div class="stat-track"><div class="stat-fill" style="width:${Math.min(100, Math.max(0, val * 10))}%"></div></div>
        <span class="sv">${val ? val.toFixed(1) : "—"}</span>
      </div>`;
    }).join("");
  }

  function renderInspectorVehicleCard(v) {
    const inCmp = compareIds.includes(v.id);
    return `
      <div class="veh-card-box">
        ${v.img ? `<div class="veh-photo-wrap">
          <img src="${esc(v.img)}" alt="${esc(v.n)}">
          <div class="veh-ovr-float">
            <span class="ovr-pill"><span>柏油</span>${v.rt[1] || "—"}</span>
            <span class="ovr-pill"><span>越野</span>${v.rt[0] || "—"}</span>
          </div>
        </div>` : ""}
        <div class="veh-badges">${renderVehicleBadgesHtml(v)}</div>
        <div class="stat-bars">${renderStatBarsHtml(v)}</div>
        <div class="veh-specs-mini">
          <span>车型：<strong>${esc(v.cls)}</strong></span>
          ${v.set ? `<span>组别：<strong>${esc(v.set)}</strong></span>` : ""}
          ${v.bm ? `<span>基础车：<strong>${esc(v.bm)}</strong></span>` : ""}
          ${v.rl ? `<span>原型：<strong>${esc(v.rl)}</strong></span>` : ""}
          ${v.seats ? `<span>座位：<strong>${esc(v.seats)}</strong></span>` : ""}
          ${v.sv ? `<span>卖车价：<strong>${fmtMoney(v.sv)}</strong></span>` : ""}
          <span>门锁：<strong>${esc(LOCK_LABEL[v.lk])}</strong></span>
        </div>
        <div style="padding:8px 11px;border-top:1px solid var(--border);display:flex;gap:8px;">
          <button class="vf-btn ${inCmp ? "cmp-on" : ""}" id="ins-veh-cmp" data-vid="${esc(v.id)}">${inCmp ? "✓ 已在对比栏" : "+ 加入 4 车对比"}</button>
          <button class="vf-btn locate" id="ins-open-vf">🏎️ 选车神器</button>
        </div>
      </div>`;
  }

  // =========================================================
  // 7. RIGHT INSPECTOR DRAWER (PURE INFO + FAVORITE STAR ONLY)
  // =========================================================
  const inspector = $("#inspector");
  const insStarBtn = $("#ins-star-btn");

  function openInspectorUI() {
    if (isMobile() && state.drawerOpen) {
      state.drawerOpen = false;
      $("#drawer").classList.add("collapsed");
    }
    inspector.classList.add("open");
    $("#map-hud").classList.add("shifted");
    $("#coords-bar").classList.add("shifted");
    syncBackdropAndFab();
  }
  function closeInspectorUI() {
    inspector.classList.remove("open");
    $("#map-hud").classList.remove("shifted");
    $("#coords-bar").classList.remove("shifted");
    selectedId = null;
    selectedCoord = null;
    rebuildPlayerOverlay();
    markerLayer.changed();
    syncBackdropAndFab();
  }
  $("#ins-close").addEventListener("click", closeInspectorUI);

  function syncInspectorStar(id) {
    if (!id) { insStarBtn.style.display = "none"; return; }
    insStarBtn.style.display = "flex";
    const on = favSet.has(id);
    insStarBtn.classList.toggle("on", on);
    insStarBtn.textContent = on ? "★" : "☆";
    insStarBtn.title = on ? "取消收藏" : "加入收藏";
  }

  insStarBtn.addEventListener("click", () => {
    if (!selectedId) return;
    if (favSet.has(selectedId)) { favSet.delete(selectedId); showToast("已取消收藏"); }
    else { favSet.add(selectedId); showToast("⭐ 已加入收藏"); }
    saveState();
    syncInspectorStar(selectedId);
    syncFavBadge();
    if (state.activeTab === "favs") renderFavoritesList();
    markerLayer.changed();
  });

  function flyToCoord(x, y, targetZoom) {
    view.animate({ center: [x, y], zoom: Math.max(view.getZoom() || 2, targetZoom || 5), duration: 400 });
    $("#hud-xy").textContent = `${Math.round(x)}, ${Math.round(y)}`;
    $("#hud-county").textContent = detectCounty(x, y);
  }

  function selectMarker(id, shouldFly) {
    const m = markerById.get(id);
    if (!m) return;

    let dirty = false;
    if (!enabledCats.has(m.c)) { enabledCats.add(m.c); dirty = true; }
    if (state.onlyCoded && !m.cd) { state.onlyCoded = false; dirty = true; }
    if (m.c === "standout-vehicle" && !passesStandoutSubfilter(m)) {
      state.svTracker = "all"; state.svClass = "all";
      const v = m.vid ? vehById.get(m.vid) : null;
      if (v && v.ed !== "standard") state.svStdOnly = false;
      dirty = true;
    }
    if (dirty) {
      renderRail();
      renderSubPane();
      rebuildMarkersOnMap();
      saveState();
    }

    selectedId = m.id;
    selectedCoord = [m.x, m.y];
    if (state.hideUltimate && m.ult === 1) rebuildMarkersOnMap();
    else markerLayer.changed();
    rebuildPlayerOverlay();
    syncInspectorStar(m.id);

    if (shouldFly) flyToCoord(m.x, m.y, 5.2);
    else {
      $("#hud-xy").textContent = `${Math.round(m.x)}, ${Math.round(m.y)}`;
      $("#hud-county").textContent = (countyById.get(m.co) && countyById.get(m.co).name) || detectCounty(m.x, m.y);
    }

    const cat = catById.get(m.c) || { name: m.c, color: "#d8b24c", emoji: "📍" };
    inspector.style.setProperty("--ins-accent", cat.color || "#d8b24c");
    const county = countyById.get(m.co);
    const srcBadge = m.s === "b" ? "双源整合" : m.s === "g" ? "GTABase" : m.s === "r" ? "RealMap" : "gta6map";
    const dist = calcDist(m.x, m.y);

    $("#ins-cat-row").innerHTML = `
      <span class="ins-cat-pill" style="background:${esc(cat.color || "#334155")}">${cat.icon ? `<img src="${esc(cat.icon)}" style="width:14px;height:14px;">` : (cat.emoji || "📍")} ${esc(cat.name)}</span>
      ${m.gn ? `<span class="src-badge" style="color:var(--gold-rail);border-color:rgba(216,178,76,0.42);">🏴 ${esc(m.gn)}</span>` : ""}
      ${m.ult ? `<span class="vbadge ed-special">👑 仅终极版</span>` : ""}
      <span class="src-badge">${srcBadge}</span>`;

    const parts = [];
    parts.push(`
      <div>
        <div class="ins-title">${esc(m.n)}</div>
        ${m.ne ? `<div class="ins-en" id="copy-en-name" title="点击复制英文名">📋 ${esc(m.ne)}</div>` : ""}
      </div>
      <div class="ins-loc-row">
        ${county ? `<span class="loc-chip">郡县：<strong>${esc(county.name)}</strong></span>` : ""}
        <span class="loc-chip">坐标：<strong>${Math.round(m.x)}, ${Math.round(m.y)}</strong></span>
        ${dist != null ? `<span class="loc-chip" style="border-color:rgba(229,110,183,0.45);color:#f7c5e3;">距你：<strong style="color:#fff;">${fmtDist(dist)}</strong></span>` : ""}
      </div>
    `);

    if (m.cd) {
      parts.push(`
        <div class="code-card">
          <div>
            <div class="code-label">🔑 保险箱 / 密码门</div>
            <div class="code-value">${esc(m.cd)}</div>
          </div>
          <button class="copy-code-btn" id="btn-copy-code">复制</button>
        </div>`);
    }

    // Auto-embed nearby internal safe codes inside gang compounds, banks, payday loans & heist spots
    const ROB_BIG_R = new Set(["gang-operation", "gang-compound"]);
    const ROB_SMALL_R = new Set(["big-bank", "bank", "payday-loan", "smash-and-grab", "kitty-litter-lab", "fence", "convenience-store"]);
    if (ROB_BIG_R.has(m.c) || ROB_SMALL_R.has(m.c)) {
      const maxR = ROB_BIG_R.has(m.c) ? 115 : 42;
      const cand = [];
      for (const s of MARKERS) {
        if (s.c !== "safe" || s.id === m.id) continue;
        if (state.hideUltimate && s.ult === 1) continue;
        const d = Math.hypot(s.x - m.x, s.y - m.y);
        if (d <= maxR) cand.push({ s, d });
      }
      cand.sort((a, b) => {
        const ra = a.s.cd ? (a.s.dyn ? 1 : 0) : 2;
        const rb = b.s.cd ? (b.s.dyn ? 1 : 0) : 2;
        return ra - rb || a.d - b.d;
      });
      // Deduplicate identical-code twins right next to each other
      const picked = [];
      for (const item of cand) {
        const dup = picked.some((p) => p.s.cd && p.s.cd === item.s.cd && Math.hypot(p.s.x - item.s.x, p.s.y - item.s.y) < 30);
        if (!dup) picked.push(item);
        if (picked.length >= 3) break;
      }
      if (picked.length) {
        parts.push(`
          <div class="near-safes-card">
            <div class="near-safes-hdr">🔐 该地点内含保险箱（${picked.length} 处 · 无需切图层）</div>
            ${picked.map(({ s, d }) => {
              const codeHtml = s.cd
                ? (s.dyn
                  ? `<span class="near-safe-code dyn">🟡 ${esc(s.cd)}</span>`
                  : `<span class="near-safe-code">🔑 ${esc(s.cd)}</span>`)
                : `<span class="near-safe-code none">🔓 现场探索 / 撬锁</span>`;
              const rawTip = s.r || s.d || "";
              const tip = rawTip.length > 68 ? rawTip.slice(0, 67) + "…" : rawTip;
              return `
                <div class="near-safe-item">
                  <div class="near-safe-top">
                    ${codeHtml}
                    <button class="near-safe-go" data-near-safe="${esc(s.id)}">查看详情 ›</button>
                  </div>
                  <div class="near-safe-name">${esc(s.n)} <span style="color:var(--text-dim);font-weight:500;">· ${Math.round(d)}m</span></div>
                  ${tip ? `<div class="near-safe-tip">${esc(tip)}</div>` : ""}
                </div>`;
            }).join("")}
          </div>`);
      }
    }

    const linkedVeh = m.vid ? vehById.get(m.vid) : null;
    if (linkedVeh) parts.push(renderInspectorVehicleCard(linkedVeh));

    if (m.d) {
      parts.push(`
        <div class="desc-card">
          <div class="desc-title">中文攻略</div>
          <div class="desc-text">${esc(m.d)}</div>
        </div>`);
    }
    if (m.r) {
      parts.push(`
        <div class="desc-card rm-tip">
          <div class="desc-title" style="color:#fde047;">补充实测攻略</div>
          <div class="desc-text">${esc(m.r)}</div>
        </div>`);
    }
    parts.push(`
      <div style="display:flex;gap:7px;">
        <button class="btn-secondary" id="btn-fly-here" style="flex:1;">🎯 缩放高清 (Z6)</button>
        <button class="btn-secondary" id="btn-set-here" style="flex:1;">📍 设为我的位置</button>
      </div>`);

    $("#ins-body").innerHTML = parts.join("");
    openInspectorUI();

    const copyEn = $("#copy-en-name");
    if (copyEn) copyEn.addEventListener("click", () => copyText(m.ne, "英文名"));
    const copyCd = $("#btn-copy-code");
    if (copyCd) copyCd.addEventListener("click", () => copyText(m.cd, "密码"));
    const insCmp = $("#ins-veh-cmp");
    if (insCmp) insCmp.addEventListener("click", () => { toggleCompare(insCmp.dataset.vid); selectMarker(m.id, false); });
    const insVf = $("#ins-open-vf");
    if (insVf) insVf.addEventListener("click", openVehicleFinder);
    $("#ins-body").querySelectorAll("[data-near-safe]").forEach((b) => {
      b.addEventListener("click", () => selectMarker(b.dataset.nearSafe, false));
    });
    $("#btn-fly-here").addEventListener("click", () => flyToCoord(m.x, m.y, 6));
    $("#btn-set-here").addEventListener("click", () => { setUserPos([m.x, m.y], false); selectMarker(m.id, false); });
  }

  function openSpawnInspector(sp, coord, idx) {
    selectedId = null;
    selectedCoord = [coord[0], coord[1]];
    markerLayer.changed();
    rebuildPlayerOverlay();
    syncInspectorStar(null);
    const v = sp.vid ? vehById.get(sp.vid) : null;
    const dist = calcDist(coord[0], coord[1]);
    inspector.style.setProperty("--ins-accent", "#e56eb7");
    $("#ins-cat-row").innerHTML = `<span class="ins-cat-pill" style="background:#9d3d7a;">🚘 车型刷新点 #${idx}</span>`;
    $("#ins-body").innerHTML = `
      <div>
        <div class="ins-title">${esc(sp.n)}</div>
        <div class="ins-en">${esc(sp.en)} · 全图共 ${sp.pts.length / 2} 个潜在刷新点</div>
      </div>
      <div class="ins-loc-row">
        <span class="loc-chip">郡县：<strong>${esc(detectCounty(coord[0], coord[1]))}</strong></span>
        <span class="loc-chip">坐标：<strong>${Math.round(coord[0])}, ${Math.round(coord[1])}</strong></span>
        ${dist != null ? `<span class="loc-chip" style="border-color:rgba(229,110,183,0.45);color:#f7c5e3;">距你：<strong style="color:#fff;">${fmtDist(dist)}</strong></span>` : ""}
      </div>
      ${v ? renderInspectorVehicleCard(v) : ""}
      <div class="desc-card"><div class="desc-title">刷新提示</div><div class="desc-text">常规街车刷新具一定随机性，若当下未刷出可驾车绕离一小段再折返刷新。</div></div>
    `;
    openInspectorUI();
    const insCmp = $("#ins-veh-cmp");
    if (insCmp) insCmp.addEventListener("click", () => { toggleCompare(insCmp.dataset.vid); openSpawnInspector(sp, coord, idx); });
    const insVf = $("#ins-open-vf");
    if (insVf) insVf.addEventListener("click", openVehicleFinder);
    $("#ins-body").querySelectorAll("[data-near-safe]").forEach((b) => {
      b.addEventListener("click", () => selectMarker(b.dataset.nearSafe, false));
    });
  }

  // =========================================================
  // 8. VEHICLE FINDER + DETAIL MODAL + 4-CAR COMPARE (V)
  // =========================================================
  $("#vf-class").innerHTML = `<option value="all">全部车型（7 大类）</option>` +
    VEH_CLASS_GROUPS.map((g) => {
      const cnt = VEHICLES.filter((v) => g.classes.includes(v.cls)).length;
      return `<option value="${esc(g.id)}">${esc(g.label)} (${cnt})</option>`;
    }).join("");

  function syncVfSubClassSelect() {
    const subEl = $("#vf-sub-class");
    if (!subEl) return;
    const grp = vehClassGroupMap.get(vfState.cls);
    if (!grp || !grp.subs || !grp.subs.length) {
      vfState.subCls = "all";
      subEl.style.display = "none";
      subEl.innerHTML = "";
      return;
    }
    const totalCnt = VEHICLES.filter((v) => grp.classes.includes(v.cls)).length;
    subEl.innerHTML = `<option value="all">全部${esc(grp.label)} (${totalCnt})</option>` +
      grp.subs.map((s) => {
        const cnt = VEHICLES.filter((v) => s.classes.includes(v.cls)).length;
        return `<option value="${esc(s.id)}">${esc(s.label)} (${cnt})</option>`;
      }).join("");
    subEl.value = vfState.subCls;
    subEl.style.display = "";
  }

  function openVehicleFinder() {
    if (isMobile() && state.drawerOpen) { state.drawerOpen = false; syncDrawerOpen(); }
    $("#vehicle-modal").classList.add("open");
    renderVehicleFinder();
    if (!isMobile()) setTimeout(() => $("#vf-search").focus(), 40);
  }

  function openVehicleDetail(vid) {
    const v = vehById.get(vid);
    if (!v) return;
    const hasPin = (v.mks && v.mks.length > 0) || !!v.sk;
    const inCmp = compareIds.includes(v.id);
    const md = vehMinDist(v);
    const firstMk = v.mks && v.mks.length ? markerById.get(v.mks[0]) : null;

    $("#vd-title").textContent = v.n;

    // Build honest, high-signal Acquisition / Location Guide
    let acqHtml = "";
    if (v.acq) {
      acqHtml = `
        <div class="desc-card rm-tip">
          <div class="desc-title" style="display:flex;justify-content:space-between;align-items:center;">
            <span>📖 获取方式 / 刷新攻略</span>
            ${v.acqs ? `<span class="src-badge">${esc(v.acqs)}</span>` : ""}
          </div>
          <div class="desc-text">${esc(v.acq)}</div>
        </div>`;
    } else if (firstMk && (firstMk.d || firstMk.r)) {
      const co = countyById.get(firstMk.co);
      acqHtml = `
        <div class="desc-card rm-tip">
          <div class="desc-title">📍 地图停放攻略${co ? " · " + esc(co.name) : ""}</div>
          <div class="desc-text">${esc([firstMk.d, firstMk.r].filter(Boolean).join("\n"))}</div>
        </div>`;
    } else if (v.sk && spawnByKey.has(v.sk)) {
      const sp = spawnByKey.get(v.sk);
      acqHtml = `
        <div class="desc-card">
          <div class="desc-title">📍 街车刷新说明</div>
          <div class="desc-text">常规街车，地图已收录 ${sp.pts.length / 2} 处已知刷新点。点击下方「地图显示刷新点」即可全图高亮；若现场未刷出可绕远一点折返或存档读档刷新。</div>
        </div>`;
    } else {
      acqHtml = `
        <div class="desc-card">
          <div class="desc-title">📖 获取方式说明</div>
          <div class="desc-text">暂未收录精确固定坐标，属于街区随机刷新、剧情/支线或特殊事件载具（后续持续核实补全，绝不编造假坐标）。</div>
        </div>`;
    }

    // Related locatable variants on same chassis
    let relHtml = "";
    const rels = (v.rel || []).map((id) => vehById.get(id)).filter(Boolean);
    if (rels.length) {
      relHtml = `
        <div class="desc-card">
          <div class="desc-title">🔁 同底盘可地图定位变体（推荐直达）</div>
          <div class="vd-rel-list">
            ${rels.map((rv) => `
              <button class="vd-rel-btn" data-rel-loc="${esc(rv.id)}" type="button">
                <span>📍 ${esc(rv.n)}（${esc(TR_SHORT[rv.tr])} · 柏油 ${rv.rt[1] || "—"}）</span>
                <span>去定位 ›</span>
              </button>`).join("")}
          </div>
        </div>`;
    }

    $("#vd-body").innerHTML = `
      <div>
        <div class="ins-title">${esc(v.n)}</div>
        <div class="ins-en" id="vd-copy-en" title="点击复制英文名">📋 ${esc(v.ne)}${v.rl ? " · 原型 " + esc(v.rl) : ""}</div>
      </div>
      <div class="veh-card-box">
        ${v.img ? `<div class="veh-photo-wrap">
          <img src="${esc(v.img)}" alt="${esc(v.n)}">
          <div class="veh-ovr-float">
            ${md != null ? `<span class="ovr-pill" style="border-color:rgba(229,110,183,0.55);color:#f7c5e3;"><span>距</span>${fmtDist(md)}</span>` : ""}
            <span class="ovr-pill"><span>柏油</span>${v.rt[1] || "—"}</span>
            <span class="ovr-pill"><span>越野</span>${v.rt[0] || "—"}</span>
          </div>
        </div>` : ""}
        <div class="veh-badges">${renderVehicleBadgesHtml(v)}</div>
        <div class="stat-bars">${renderStatBarsHtml(v)}</div>
        <div class="veh-specs-mini">
          <span>原厂细分：<strong>${esc(v.cls)}</strong></span>
          ${v.set ? `<span>系列组别：<strong>${esc(v.set)}</strong></span>` : ""}
          ${v.bm ? `<span>基础车：<strong>${esc(v.bm)}</strong></span>` : ""}
          ${v.seats ? `<span>座位：<strong>${esc(v.seats)}</strong></span>` : ""}
          ${v.rc != null ? `<span>登记费：<strong>${fmtMoney(v.rc)}</strong></span>` : ""}
          ${v.sv ? `<span>卖车价：<strong>${fmtMoney(v.sv)}</strong></span>` : ""}
          <span>门锁：<strong>${esc(LOCK_LABEL[v.lk])}</strong></span>
        </div>
      </div>
      ${acqHtml}
      ${relHtml}
      <div style="display:flex;gap:8px;">
        ${hasPin ? `<button class="vf-btn locate" id="vd-locate-btn">📍 在地图上定位拿车</button>` : ""}
        <button class="vf-btn ${inCmp ? "cmp-on" : ""}" id="vd-cmp-btn">${inCmp ? "✓ 已在 4 车对比栏" : "+ 加入 4 车对比"}</button>
      </div>
    `;

    $("#veh-detail-modal").classList.add("open");
    const cp = $("#vd-copy-en");
    if (cp) cp.addEventListener("click", () => copyText(v.ne, "英文车名"));
    const loc = $("#vd-locate-btn");
    if (loc) loc.addEventListener("click", () => {
      $("#veh-detail-modal").classList.remove("open");
      locateVehicleOnMap(v.id);
    });
    $("#vd-cmp-btn").addEventListener("click", () => {
      toggleCompare(v.id);
      if ($("#vehicle-modal").classList.contains("open")) renderVehicleFinder();
      openVehicleDetail(v.id);
    });
    $("#vd-body").querySelectorAll("[data-rel-loc]").forEach((b) => {
      b.addEventListener("click", () => {
        $("#veh-detail-modal").classList.remove("open");
        locateVehicleOnMap(b.dataset.relLoc);
      });
    });
  }

  function renderVehicleFinder() {
    const q = vfState.search.trim().toLowerCase();
    const list = VEHICLES.filter((v) => {
      if (vfState.stdOnly && v.ed !== "standard") return false;
      if (vfState.regOnly && v.rg !== 1) return false;
      if (vfState.noLock && v.lk !== "none") return false;
      if (vfState.hasMap && !(v.mks && v.mks.length) && !v.sk) return false;
      if (!vfState.trackers.has(v.tr)) return false;
      if (vfState.kind !== "all" && v.k !== vfState.kind) return false;
      if (!matchesVehClassFilter(v.cls, vfState.cls, vfState.subCls)) return false;
      if (vfState.drive !== "all" && v.dt !== vfState.drive) return false;
      if (q) {
        const hay = `${v.n} ${v.ne} ${v.cls} ${v.rl || ""} ${v.set || ""} ${v.bm || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      switch (vfState.sort) {
        case "street": return (b.rt[1] || 0) - (a.rt[1] || 0);
        case "offroad": return (b.rt[0] || 0) - (a.rt[0] || 0);
        case "dist": {
          const da = vehMinDist(a), db = vehMinDist(b);
          return (da == null ? 9e9 : da) - (db == null ? 9e9 : db);
        }
        case "speed": return (b.st[0] || 0) - (a.st[0] || 0);
        case "accel": return (b.st[1] || 0) - (a.st[1] || 0);
        case "handling": return (b.st[2] || 0) - (a.st[2] || 0);
        case "strength": return (b.st[4] || 0) - (a.st[4] || 0);
        case "cost": return (a.rc ?? 9e9) - (b.rc ?? 9e9);
        default: return 0;
      }
    });

    $("#vf-count-label").textContent = `${list.length} / ${VEHICLES.length} 辆`;
    const sumEl = $("#vf-mobile-summary");
    if (sumEl) {
      const trNames = [...vfState.trackers].map((t) => TR_SHORT[t]).slice(0, 2).join("+");
      const grp = vehClassGroupMap.get(vfState.cls);
      const subObj = grp && vfState.subCls !== "all" ? (grp.subs || []).find((s) => s.id === vfState.subCls) : null;
      const clsTag = subObj ? ` · ${subObj.label.replace(/（.*）/, "")}` : grp ? ` · ${grp.label}` : "";
      sumEl.textContent = `筛选（${vfState.stdOnly ? "普通版" : "含豪华"} · ${trNames || "无"}${clsTag} · ${list.length}辆）`;
    }
    const grid = $("#vf-grid");
    if (!list.length) {
      grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:48px 20px;color:#94a3b8;">当前筛选无匹配车辆，可尝试勾选「待确认」追踪器或更换车型。</div>`;
      return;
    }

    grid.innerHTML = list.slice(0, 120).map((v) => {
      const hasPin = (v.mks && v.mks.length > 0) || !!v.sk;
      const hasGuide = !!(v.acq || (v.rel && v.rel.length));
      const md = vehMinDist(v);
      const pinText = v.mks && v.mks.length
        ? `📍 定位特色车 (${v.mks.length})`
        : v.sk
          ? `📍 显示刷新点 (${v.sc})`
          : hasGuide
            ? `📖 获取攻略`
            : `📄 查看详情`;
      const inCmp = compareIds.includes(v.id);
      return `
        <div class="vf-card" data-detail-vid="${esc(v.id)}">
          <div class="veh-photo-wrap">
            ${v.img ? `<img src="${esc(v.img)}" alt="${esc(v.n)}" loading="lazy">` : ""}
            <div class="veh-ovr-float">
              ${md != null ? `<span class="ovr-pill" style="border-color:rgba(229,110,183,0.55);color:#f7c5e3;"><span>距</span>${fmtDist(md)}</span>` : ""}
              <span class="ovr-pill"><span>柏油</span>${v.rt[1] || "—"}</span>
              <span class="ovr-pill"><span>越野</span>${v.rt[0] || "—"}</span>
            </div>
          </div>
          <div class="vf-card-head">
            <div class="vf-card-title">${esc(v.n)}</div>
            <div class="vf-card-sub">${esc(v.cls)}${v.k === "s" ? " · 特色改装车" : ""}${v.rl ? " · 原型 " + esc(v.rl) : ""}</div>
          </div>
          <div class="veh-badges">${renderVehicleBadgesHtml(v)}</div>
          <div class="stat-bars">${renderStatBarsHtml(v)}</div>
          <div class="vf-card-foot">
            ${hasPin
              ? `<button class="vf-btn locate" data-loc-vid="${esc(v.id)}">${pinText}</button>`
              : `<button class="vf-btn ${hasGuide ? "acq-guide" : ""}" data-open-detail="${esc(v.id)}">${pinText}</button>`}
            <button class="vf-btn ${inCmp ? "cmp-on" : ""}" data-cmp-vid="${esc(v.id)}">${inCmp ? "✓ 已选对比" : "+ 对比"}</button>
          </div>
        </div>`;
    }).join("") + (list.length > 120 ? `<div style="grid-column:1/-1;text-align:center;padding:12px;color:#94a3b8;">共 ${list.length} 辆，仅展示前 120 辆</div>` : "");

    grid.querySelectorAll("[data-detail-vid]").forEach((card) => card.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      openVehicleDetail(card.dataset.detailVid);
    }));
    grid.querySelectorAll("[data-open-detail]").forEach((b) => b.addEventListener("click", (e) => {
      e.stopPropagation();
      openVehicleDetail(b.dataset.openDetail);
    }));
    grid.querySelectorAll("[data-loc-vid]").forEach((b) => b.addEventListener("click", (e) => {
      e.stopPropagation();
      locateVehicleOnMap(b.dataset.locVid);
    }));
    grid.querySelectorAll("[data-cmp-vid]").forEach((b) => b.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleCompare(b.dataset.cmpVid);
      renderVehicleFinder();
    }));
  }

  function locateVehicleOnMap(vid) {
    const v = vehById.get(vid);
    if (!v) return;
    $("#vehicle-modal").classList.remove("open");
    $("#compare-modal").classList.remove("open");
    $("#veh-detail-modal").classList.remove("open");
    if (v.mks && v.mks.length) {
      selectMarker(v.mks[0], true);
      showToast(`已定位：${v.n}`);
    } else if (v.sk && spawnByKey.has(v.sk)) {
      const sp = spawnByKey.get(v.sk);
      enabledSpawns.add(v.sk);
      rebuildSpawnsOnMap();
      renderRail();
      renderSubPane();
      saveState();
      const x0 = sp.pts[0], y0 = sp.pts[1];
      flyToCoord(x0, y0, 3.8);
      openSpawnInspector(sp, [x0, y0], 1);
      showToast(`已标出「${v.n}」的 ${sp.pts.length / 2} 个刷新点`);
    }
  }

  function toggleCompare(vid) {
    if (compareIds.includes(vid)) compareIds = compareIds.filter((x) => x !== vid);
    else {
      if (compareIds.length >= 4) { showToast("最多同时对比 4 辆车"); return; }
      compareIds.push(vid);
    }
    renderCompareDock();
  }

  function renderCompareDock() {
    const dock = $("#compare-dock");
    if (!compareIds.length) { dock.classList.remove("show"); return; }
    dock.classList.add("show");
    $("#cmp-chips").innerHTML = compareIds.map((id) => {
      const v = vehById.get(id);
      return v ? `<span class="cmp-chip">${esc(v.n)} <button data-rm-cmp="${esc(id)}">&times;</button></span>` : "";
    }).join("");
    $("#cmp-chips").querySelectorAll("[data-rm-cmp]").forEach((b) => b.addEventListener("click", () => {
      toggleCompare(b.dataset.rmCmp);
      if ($("#vehicle-modal").classList.contains("open")) renderVehicleFinder();
    }));
  }

  function openCompareModal() {
    const vs = compareIds.map((id) => vehById.get(id)).filter(Boolean);
    if (!vs.length) return;
    const maxOf = (fn) => Math.max(...vs.map((v) => fn(v) || 0));
    const minCost = Math.min(...vs.map((v) => v.rc ?? 9e9));
    const statRows = [
      ["柏油路评分", (v) => v.rt[1] || 0],
      ["越野路评分", (v) => v.rt[0] || 0],
      ["速度", (v) => v.st[0] || 0],
      ["加速", (v) => v.st[1] || 0],
      ["公路操控", (v) => v.st[2] || 0],
      ["越野操控", (v) => v.st[3] || 0],
      ["耐久度", (v) => v.st[4] || 0],
    ];
    const headCols = vs.map((v) => `
      <td style="min-width:165px;">
        ${v.img ? `<img src="${esc(v.img)}" style="width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:8px;margin-bottom:6px;">` : ""}
        <div style="font-weight:800;font-size:13.5px;color:#fff;">${esc(v.n)}</div>
        <div style="font-size:11px;color:#94a3b8;">${esc(v.cls)}</div>
      </td>`).join("");
    const rowsHtml = [
      `<tr><th>版本</th>${vs.map((v) => `<td><span class="vbadge ${v.ed === "standard" ? "reg-yes" : "ed-special"}">${esc(ED_LABEL[v.ed])}</span></td>`).join("")}</tr>`,
      `<tr><th>追踪器</th>${vs.map((v) => `<td><span class="vbadge tr-${esc(v.tr)}">${esc(TR_SHORT[v.tr])}</span></td>`).join("")}</tr>`,
      `<tr><th>可登记</th>${vs.map((v) => `<td>${v.rg === 1 ? '<span class="vbadge reg-yes">可登记</span>' : v.rg === 0 ? '<span class="vbadge reg-no">不可登记</span>' : "—"}</td>`).join("")}</tr>`,
      `<tr><th>登记费</th>${vs.map((v) => `<td>${v.rc != null ? `<span class="${v.rc === minCost && vs.length > 1 ? "cmp-best" : ""}">${fmtMoney(v.rc)}</span>` : "—"}</td>`).join("")}</tr>`,
      `<tr><th>门锁</th>${vs.map((v) => `<td>${esc(LOCK_LABEL[v.lk])}</td>`).join("")}</tr>`,
      `<tr><th>驱动</th>${vs.map((v) => `<td>${esc(v.dt || "—")}</td>`).join("")}</tr>`,
      `<tr><th>原型</th>${vs.map((v) => `<td>${esc(v.rl || "—")}</td>`).join("")}</tr>`,
      ...statRows.map(([lb, fn]) => {
        const best = maxOf(fn);
        return `<tr><th>${lb}</th>${vs.map((v) => {
          const val = fn(v);
          return `<td><span class="${vs.length > 1 && val > 0 && val === best ? "cmp-best" : ""}">${val || "—"}</span></td>`;
        }).join("")}</tr>`;
      }),
      `<tr><th>定位 / 获取</th>${vs.map((v) => {
        const can = (v.mks && v.mks.length) || v.sk;
        if (can) {
          return `<td><button class="vf-btn locate" data-cmp-loc="${esc(v.id)}">📍 定位拿车</button></td>`;
        }
        const reason = v.ed === "ultimate"
          ? "👑 终极版独占（普通版无法自然获取）"
          : v.ed === "preorder"
            ? "👑 预购版独占（普通版无法自然获取）"
            : v.acq
              ? (v.acq.length > 48 ? v.acq.slice(0, 47) + "…" : v.acq)
              : "暂未收录固定地图标点（街头随机/任务解锁）";
        return `<td>
          <div style="font-size:11px;color:#cbd5e1;line-height:1.45;margin-bottom:6px;">${esc(reason)}</div>
          <button class="vf-btn acq-guide" data-cmp-detail="${esc(v.id)}">📖 完整获取攻略</button>
        </td>`;
      }).join("")}</tr>`,
    ].join("");
    $("#compare-body").innerHTML = `<table class="cmp-table"><tr><th>对比项</th>${headCols}</tr>${rowsHtml}</table>`;
    $("#compare-modal").classList.add("open");
    $("#compare-body").querySelectorAll("[data-cmp-loc]").forEach((b) => b.addEventListener("click", () => {
      $("#compare-modal").classList.remove("open");
      locateVehicleOnMap(b.dataset.cmpLoc);
    }));
    $("#compare-body").querySelectorAll("[data-cmp-detail]").forEach((b) => b.addEventListener("click", () => {
      openVehicleDetail(b.dataset.cmpDetail);
    }));
  }

  $("#btn-open-vehicles").addEventListener("click", openVehicleFinder);
  $("#vf-mobile-toggle").addEventListener("click", () => {
    const panel = $("#vf-filters-panel");
    const open = panel.classList.toggle("mobile-open");
    $("#vf-mobile-arrow").textContent = open ? "▴ 收起筛选" : "▾ 展开筛选";
  });
  $("#vf-search").addEventListener("input", (e) => { vfState.search = e.target.value; renderVehicleFinder(); });
  $("#vf-std-only").addEventListener("change", (e) => { vfState.stdOnly = e.target.checked; renderVehicleFinder(); });
  $("#vf-reg-only").addEventListener("change", (e) => { vfState.regOnly = e.target.checked; renderVehicleFinder(); });
  $("#vf-nolock").addEventListener("change", (e) => { vfState.noLock = e.target.checked; renderVehicleFinder(); });
  $("#vf-has-map").addEventListener("change", (e) => { vfState.hasMap = e.target.checked; renderVehicleFinder(); });
  $("#vf-kind").addEventListener("change", (e) => { vfState.kind = e.target.value; renderVehicleFinder(); });
  $("#vf-class").addEventListener("change", (e) => {
    vfState.cls = e.target.value;
    vfState.subCls = "all";
    syncVfSubClassSelect();
    renderVehicleFinder();
  });
  $("#vf-sub-class").addEventListener("change", (e) => {
    vfState.subCls = e.target.value;
    renderVehicleFinder();
  });
  $("#vf-drive").addEventListener("change", (e) => { vfState.drive = e.target.value; renderVehicleFinder(); });
  $("#vf-sort").addEventListener("change", (e) => {
    vfState.sort = e.target.value;
    if (vfState.sort === "dist" && !Array.isArray(state.userPos)) showToast("提示：先在地图上右键或长按设置「我的位置」即可按距离排");
    renderVehicleFinder();
  });
  function syncTrackerPills() { $$(".vf-pill").forEach((p) => p.classList.toggle("on", vfState.trackers.has(p.dataset.tr))); }
  $$(".vf-pill").forEach((pill) => pill.addEventListener("click", () => {
    const tr = pill.dataset.tr;
    if (vfState.trackers.has(tr)) vfState.trackers.delete(tr); else vfState.trackers.add(tr);
    syncTrackerPills(); renderVehicleFinder();
  }));
  $("#vf-stage-ch2").addEventListener("click", () => {
    vfState.trackers = new Set(["none"]); vfState.regOnly = true; $("#vf-reg-only").checked = true;
    syncTrackerPills(); renderVehicleFinder(); showToast("已切至第2章：仅无追踪器 + 可登记");
  });
  $("#vf-stage-ch3").addEventListener("click", () => {
    vfState.trackers = new Set(["none", "standard"]); vfState.regOnly = true; $("#vf-reg-only").checked = true;
    syncTrackerPills(); renderVehicleFinder(); showToast("已切至第3章：无+普通追踪器 + 可登记");
  });
  $("#vf-stage-all").addEventListener("click", () => {
    vfState.trackers = new Set(["none", "standard", "advanced", "unknown", "military"]);
    vfState.regOnly = false; $("#vf-reg-only").checked = false;
    syncTrackerPills(); renderVehicleFinder();
  });
  $("#btn-cmp-clear").addEventListener("click", () => { compareIds = []; renderCompareDock(); renderVehicleFinder(); });
  $("#btn-cmp-open").addEventListener("click", openCompareModal);

  // =========================================================
  // 9. SAFE CODE LOOKUP (P)
  // =========================================================
  const safeCandidates = MARKERS.filter((m) => m.c === "safe" || m.cd);

  function openSafeModal() {
    if (isMobile() && state.drawerOpen) { state.drawerOpen = false; syncDrawerOpen(); }
    $("#safe-modal").classList.add("open");
    renderSafeList();
    if (!isMobile()) setTimeout(() => { $("#safe-search").focus(); $("#safe-search").select(); }, 40);
  }

  function renderSafeList() {
    const q = $("#safe-search").value.trim().toLowerCase();
    const mode = $("#safe-type").value;
    const list = safeCandidates.filter((m) => {
      if (mode === "coded" && !m.cd) return false;
      if (mode === "fixed" && (!m.cd || m.dyn)) return false;
      if (mode === "dynamic" && (!m.cd || !m.dyn)) return false;
      if (mode === "all" && m.c !== "safe" && !m.cd) return false;
      if (q) {
        const county = countyById.get(m.co);
        const hay = `${m.n} ${m.ne || ""} ${m.cd || ""} ${m.d || ""} ${m.r || ""} ${county ? county.name : ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sortMode = $("#safe-sort") ? $("#safe-sort").value : "default";
    list.sort((a, b) => {
      if (sortMode === "dist" && Array.isArray(state.userPos)) {
        return (calcDist(a.x, a.y) ?? 9e9) - (calcDist(b.x, b.y) ?? 9e9);
      }
      const sa = a.cd ? (a.dyn ? 1 : 2) : 0;
      const sb = b.cd ? (b.dyn ? 1 : 2) : 0;
      return sb !== sa ? sb - sa : a.n.localeCompare(b.n, "zh-CN");
    });

    $("#safe-count-label").textContent = `${list.length} 条`;
    const wrap = $("#safe-list");
    if (!list.length) {
      wrap.innerHTML = `<div style="text-align:center;padding:40px;color:#94a3b8;">无匹配记录</div>`;
      return;
    }

    wrap.innerHTML = list.map((m) => {
      const county = countyById.get(m.co);
      const cat = catById.get(m.c);
      const d = calcDist(m.x, m.y);
      const codeHtml = m.cd
        ? (m.dyn
          ? `<div class="safe-pin-dyn">🟡 ${esc(m.cd)}</div>`
          : `<div class="safe-pin-big">🔑 ${esc(m.cd)}</div>
             <button class="copy-code-btn" style="padding:3px 8px;font-size:11px;width:fit-content;" data-copy-pin="${esc(m.cd)}">复制密码</button>`)
        : `<div style="font-size:12px;color:#64748b;">现场探索/撬锁</div>`;
      const tip = [m.d, m.r].filter(Boolean).join(" ｜ ");
      return `
        <div class="safe-row">
          <div class="safe-code-cell">${codeHtml}</div>
          <div>
            <div class="safe-info-name">${esc(m.n)} ${m.ult ? `<span class="vbadge ed-special" style="padding:0 5px;font-size:10px;vertical-align:middle;">👑终极版</span> ` : ""}<span style="font-size:11px;color:#aba8bf;font-weight:500;">· ${county ? esc(county.name) : ""}${cat && m.c !== "safe" ? " · " + esc(cat.name) : ""}${d != null ? ` · <strong style="color:#f7c5e3;">${fmtDist(d)}</strong>` : ""}</span></div>
            ${tip ? `<div class="safe-info-desc">${esc(tip)}</div>` : ""}
          </div>
          <button class="vf-btn locate" data-safe-loc="${esc(m.id)}" style="flex:0 0 auto;padding:7px 12px;">📍 定位</button>
        </div>`;
    }).join("");

    wrap.querySelectorAll("[data-copy-pin]").forEach((b) => b.addEventListener("click", () => copyText(b.dataset.copyPin, "密码")));
    wrap.querySelectorAll("[data-safe-loc]").forEach((b) => b.addEventListener("click", () => {
      $("#safe-modal").classList.remove("open");
      selectMarker(b.dataset.safeLoc, true);
    }));
  }

  $("#btn-open-safes").addEventListener("click", openSafeModal);
  $("#safe-search").addEventListener("input", renderSafeList);
  $("#safe-type").addEventListener("change", renderSafeList);
  const safeSortEl = $("#safe-sort");
  if (safeSortEl) {
    safeSortEl.addEventListener("change", () => {
      if (safeSortEl.value === "dist" && !Array.isArray(state.userPos)) {
        showToast("提示：先在地图上右键或长按设置「我的位置」即可按距离排");
      }
      renderSafeList();
    });
  }

  // =========================================================
  // 9B. 255-MODEL IN-GAME CLASS SPAWN BROWSER MODAL (S)
  // =========================================================
  function openSpawnModal() {
    if (isMobile() && state.drawerOpen) { state.drawerOpen = false; syncDrawerOpen(); }
    $("#spawn-modal").classList.add("open");
    renderSpawnModal();
    if (!isMobile()) setTimeout(() => $("#sm-search").focus(), 40);
  }

  function passesSpawnModalBaseFilters(sp) {
    const v = sp.vid ? vehById.get(sp.vid) : null;
    if (smState.stdOnly && v && v.ed !== "standard") return false;
    if (smState.pickedOnly && !enabledSpawns.has(sp.k)) return false;
    if (smState.tracker !== "all") {
      if (!v) return false;
      if (smState.tracker === "ch3") {
        if (v.tr !== "none" && v.tr !== "standard") return false;
      } else if (v.tr !== smState.tracker) {
        return false;
      }
    }
    const q = smState.search.trim().toLowerCase();
    if (q) {
      const hay = `${sp.n} ${sp.en} ${sp.cls} ${v ? (v.rl || "") : ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  function renderSpawnModal() {
    const baseFiltered = SPAWNS.models.filter(passesSpawnModalBaseFilters);

    // Build Left In-Game Class Hierarchy Navigation
    const nav = $("#sm-nav");
    const clsCounts = new Map();
    const sgCounts = new Map();
    baseFiltered.forEach((m) => {
      clsCounts.set(m.cls, (clsCounts.get(m.cls) || 0) + 1);
      sgCounts.set(m.sg, (sgCounts.get(m.sg) || 0) + 1);
    });

    let navHtml = `
      <button class="sm-all-btn ${smState.sg === "all" && smState.cls === "all" ? "on" : ""}" data-sg="all" data-cls="all">
        <span>全部载具</span><span class="sm-num">${baseFiltered.length}</span>
      </button>`;

    (SPAWNS.groups || []).forEach((sg) => {
      const sgCnt = sgCounts.get(sg.id) || 0;
      const sgOn = smState.sg === sg.id && smState.cls === "all";
      navHtml += `
        <button class="sm-sg-btn ${sgOn ? "on" : ""}" data-sg="${esc(sg.id)}" data-cls="all">
          <span>${sg.icon} ${esc(sg.name)}</span><span class="sm-num">${sgCnt}</span>
        </button>`;
      // Show sub-classes if group has > 1 class (e.g. bicycles only has 1 so no redundant child!)
      if (sg.classes.length > 1) {
        sg.classes.forEach((cl) => {
          const cnt = clsCounts.get(cl) || 0;
          if (cnt === 0 && smState.cls !== cl) return;
          navHtml += `
            <button class="sm-cls-btn ${smState.cls === cl ? "on" : ""}" data-sg="${esc(sg.id)}" data-cls="${esc(cl)}">
              <span>${esc(cl)}</span><span class="sm-num">${cnt}</span>
            </button>`;
        });
      }
    });
    nav.innerHTML = navHtml;

    nav.querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", () => {
        smState.sg = b.dataset.sg;
        smState.cls = b.dataset.cls;
        renderSpawnModal();
      });
    });

    // Filter right card grid by selected super-group / exact class
    const shown = baseFiltered.filter((m) => {
      if (smState.cls !== "all") return m.cls === smState.cls;
      if (smState.sg !== "all") return m.sg === smState.sg;
      return true;
    });

    $("#sm-count-label").textContent = `匹配 ${shown.length} / ${SPAWNS.models.length} 款 · 已勾选 ${enabledSpawns.size} 款`;

    const grid = $("#sm-grid");
    if (!shown.length) {
      grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:48px 20px;color:#94a3b8;">当前分类/条件下无匹配车型</div>`;
    } else {
      grid.innerHTML = shown.map((sp) => {
        const v = sp.vid ? vehById.get(sp.vid) : null;
        const on = enabledSpawns.has(sp.k);
        const ptsCnt = sp.pts.length / 2;
        const imgHtml = v && v.img
          ? `<img src="${esc(v.img)}" alt="${esc(sp.n)}" loading="lazy">`
          : `<div class="sm-photo-empty">🚘</div>`;
        let badges = `<span style="color:#94a3b8;">${esc(sp.cls)}</span>`;
        if (v) {
          badges += ` <span class="vbadge tr-${esc(v.tr)}" style="padding:0.5px 5px;font-size:10px;">${esc(TR_SHORT[v.tr])}</span>`;
          if (v.ed !== "standard") badges += ` <span class="vbadge ed-special" style="padding:0.5px 5px;font-size:10px;">${esc(ED_LABEL[v.ed])}</span>`;
        }
        return `
          <div class="sm-card ${on ? "on" : ""}" data-sk="${esc(sp.k)}">
            <div class="sm-photo">
              ${imgHtml}
              <span class="sm-check-pill">${on ? "✓" : ""}</span>
              <span class="sm-pts-pill">📍 ${ptsCnt} 处刷新</span>
            </div>
            <div class="sm-card-info">
              <div class="sm-card-name" title="${esc(sp.n)}">${esc(sp.n)}</div>
              <div class="sm-card-meta">${badges}</div>
            </div>
          </div>`;
      }).join("");

      grid.querySelectorAll(".sm-card").forEach((card) => {
        card.addEventListener("click", () => {
          const sk = card.dataset.sk;
          if (enabledSpawns.has(sk)) enabledSpawns.delete(sk);
          else enabledSpawns.add(sk);
          rebuildSpawnsOnMap();
          renderRail();
          renderSubPane();
          saveState();
          renderSpawnModal();
        });
      });
    }

    // Bottom selected dock
    const dock = $("#sm-dock");
    if (!enabledSpawns.size) {
      dock.classList.remove("show");
    } else {
      dock.classList.add("show");
      $("#sm-chips").innerHTML = [...enabledSpawns].map((sk) => {
        const sp = spawnByKey.get(sk);
        return sp ? `<span class="cmp-chip">${esc(sp.n)} (${sp.pts.length / 2}) <button data-rm-sp="${esc(sk)}">&times;</button></span>` : "";
      }).join("");
      $("#sm-chips").querySelectorAll("[data-rm-sp]").forEach((b) => {
        b.addEventListener("click", () => {
          enabledSpawns.delete(b.dataset.rmSp);
          rebuildSpawnsOnMap();
          renderRail();
          renderSubPane();
          saveState();
          renderSpawnModal();
        });
      });
    }
  }

  $("#btn-open-spawns").addEventListener("click", openSpawnModal);
  $("#sm-search").addEventListener("input", (e) => { smState.search = e.target.value; renderSpawnModal(); });
  $("#sm-tracker").addEventListener("change", (e) => { smState.tracker = e.target.value; renderSpawnModal(); });
  $("#sm-std-only").addEventListener("change", (e) => { smState.stdOnly = e.target.checked; renderSpawnModal(); });
  $("#sm-picked-only").addEventListener("change", (e) => { smState.pickedOnly = e.target.checked; renderSpawnModal(); });
  $("#btn-sm-clear").addEventListener("click", () => {
    enabledSpawns.clear();
    rebuildSpawnsOnMap();
    renderRail();
    renderSubPane();
    saveState();
    renderSpawnModal();
  });
  $("#btn-sm-view").addEventListener("click", () => {
    $("#spawn-modal").classList.remove("open");
    const feats = spawnSource.getFeatures();
    if (feats.length) {
      const ext = spawnSource.getExtent();
      if (ext && isFinite(ext[0])) {
        const pad = isMobile() ? [95, 28, 95, 28] : [90, 90, 90, 430];
        view.fit(ext, { padding: pad, maxZoom: 4.2, duration: 420 });
      }
      if (isMobile() && state.drawerOpen) { state.drawerOpen = false; syncDrawerOpen(); }
      showToast(`已在地图高亮 ${enabledSpawns.size} 款车型共 ${feats.length} 个刷新点`);
    }
  });

  // =========================================================
  // 10. TOP-RIGHT HUD, TINY GEAR POPOVER & SHORTCUTS
  // =========================================================
  $("#btn-zoom-in").addEventListener("click", () => view.animate({ zoom: (view.getZoom() || 1) + 0.8, duration: 220 }));
  $("#btn-zoom-out").addEventListener("click", () => view.animate({ zoom: (view.getZoom() || 1) - 0.8, duration: 220 }));
  $("#btn-fit-map").addEventListener("click", () => view.animate({ center: [-2600, 900], zoom: 1.4, duration: 340 }));

  const gearBtn = $("#btn-gear");
  const gearPop = $("#gear-popover");
  function closeGearPopover() { gearPop.classList.remove("open"); gearBtn.classList.remove("open"); }
  gearBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = gearPop.classList.toggle("open");
    gearBtn.classList.toggle("open", open);
  });

  // Gear options
  function syncNightMap() {
    document.body.classList.toggle("night-map", !!state.nightMap);
    document.documentElement.style.background = state.nightMap ? "#142b47" : OCEAN_HEX;
  }
  function syncGearUI() {
    $$("#seg-icon-size button").forEach((b) => b.classList.toggle("on", parseFloat(b.dataset.scale) === state.iconScale));
    if ($("#opt-night")) $("#opt-night").checked = !!state.nightMap;
    if ($("#opt-hide-ult")) $("#opt-hide-ult").checked = !!state.hideUltimate;
    $("#opt-places").checked = state.showPlaces;
    $("#opt-counties").checked = state.showCounties;
  }
  $$("#seg-icon-size button").forEach((b) => {
    b.addEventListener("click", () => {
      state.iconScale = parseFloat(b.dataset.scale) || 1;
      iconStyleCache.clear();
      markerLayer.changed();
      syncGearUI();
      saveState();
    });
  });
  if ($("#opt-night")) {
    $("#opt-night").addEventListener("change", (e) => {
      state.nightMap = e.target.checked;
      syncNightMap();
      saveState();
      showToast(state.nightMap ? "🌙 已开启暗夜护眼底图" : "☀️ 已切回白天底图");
    });
  }
  if ($("#opt-hide-ult")) {
    $("#opt-hide-ult").addEventListener("change", (e) => {
      state.hideUltimate = e.target.checked;
      rebuildMarkersOnMap();
      saveState();
      showToast(state.hideUltimate ? "已隐藏终极版专属点位" : "已显示全部含终极版点位");
    });
  }
  $("#opt-places").addEventListener("change", (e) => {
    state.showPlaces = e.target.checked;
    placeLayer.setVisible(state.showPlaces);
    saveState();
  });
  $("#opt-counties").addEventListener("change", (e) => {
    state.showCounties = e.target.checked;
    countyLayer.setVisible(state.showCounties);
    saveState();
  });
  $("#opt-clear-all").addEventListener("click", () => { clearAllLayers(); closeGearPopover(); });

  // Modals close
  $$("[data-close]").forEach((b) => b.addEventListener("click", () => $("#" + b.dataset.close).classList.remove("open")));
  $$(".modal-mask").forEach((m) => m.addEventListener("click", (e) => { if (e.target === m) m.classList.remove("open"); }));

  // Shortcuts
  document.addEventListener("keydown", (e) => {
    const inInput = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);
    if (e.key === "Escape") {
      const openModals = $$(".modal-mask.open");
      if (openModals.length) { openModals[openModals.length - 1].classList.remove("open"); return; }
      closeGearPopover();
      searchResults.classList.remove("open");
      closeInspectorUI();
      if (inInput) document.activeElement.blur();
      return;
    }
    if (inInput) return;
    if (e.key === "/") {
      e.preventDefault();
      requestAnimationFrame(() => { searchInput.focus(); searchInput.select(); });
    } else if (e.key.toLowerCase() === "v") {
      e.preventDefault(); openVehicleFinder();
    } else if (e.key.toLowerCase() === "s") {
      e.preventDefault(); openSpawnModal();
    } else if (e.key.toLowerCase() === "p") {
      e.preventDefault(); openSafeModal();
    } else if (e.key.toLowerCase() === "a") {
      e.preventDefault(); openAiModal();
    } else if (e.key.toLowerCase() === "h") {
      state.drawerOpen = !state.drawerOpen; syncDrawerOpen(); saveState();
    }
  });

  // =========================================================
  // 10B. AI ASSISTANT PROMPT MODAL (Shortcut A)
  // =========================================================
  function openAiModal() {
    if (isMobile() && state.drawerOpen) { state.drawerOpen = false; syncDrawerOpen(); }
    $("#ai-modal").classList.add("open");
  }
  const btnOpenAi = $("#btn-open-ai");
  if (btnOpenAi) btnOpenAi.addEventListener("click", openAiModal);
  const btnAiCopyBase = $("#btn-ai-copy-base");
  if (btnAiCopyBase) {
    btnAiCopyBase.addEventListener("click", () => {
      const txt = $("#ai-base-prompt") ? $("#ai-base-prompt").textContent.trim() : "联网读 https://gta6map.top/ai 帮我";
      copyText(txt, "AI 万能启动口令");
    });
  }
  $$("[data-ai-prompt]").forEach((card) => {
    card.addEventListener("click", () => {
      copyText(card.dataset.aiPrompt, "AI 玩法提示词");
      const badge = card.querySelector(".ai-tpl-copy");
      if (badge) {
        badge.textContent = "已复制 ✓";
        setTimeout(() => { badge.textContent = "复制"; }, 1400);
      }
    });
  });

  // =========================================================
  // 11. STATELESS AI URL PROTOCOL (?focus / ?pins / ?route / ?compare / ?cats / ?spawns)
  // =========================================================
  function loadPlanDoneMap() {
    try { return JSON.parse(localStorage.getItem(PLAN_LS_KEY) || "{}"); } catch { return {}; }
  }
  function savePlanDone() {
    if (!planState.key) return;
    try {
      const all = loadPlanDoneMap();
      all[planState.key] = [...planState.doneSet];
      localStorage.setItem(PLAN_LS_KEY, JSON.stringify(all));
    } catch {}
  }

  function normRawId(raw) {
    return (raw || "").replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g, "-").trim();
  }

  function resolveVehicleId(raw) {
    const q = normRawId(raw);
    if (!q) return null;
    if (vehById.has(q)) return q;
    if (markerById.has(q) && markerById.get(q).vid && vehById.has(markerById.get(q).vid)) {
      return markerById.get(q).vid;
    }
    const ql = q.toLowerCase();
    for (const v of VEHICLES) {
      if ((v.ne && v.ne.toLowerCase() === ql) || (v.sk && v.sk.toLowerCase() === ql) || v.n === q) return v.id;
    }
    for (const v of VEHICLES) {
      if ((v.ne && v.ne.toLowerCase().includes(ql)) || v.n.includes(q)) return v.id;
    }
    return null;
  }

  function resolvePlanItem(rawId) {
    const id = normRawId(rawId);
    if (!id) return null;
    if (markerById.has(id)) {
      const m = markerById.get(id);
      const cat = catById.get(m.c);
      const co = countyById.get(m.co);
      return {
        rawId: id,
        kind: "marker",
        marker: m,
        coord: [m.x, m.y],
        name: m.n,
        sub: [cat ? cat.name : "", co ? co.name : "", m.cd ? `🔑 ${m.cd}` : ""].filter(Boolean).join(" · "),
      };
    }
    const vid = resolveVehicleId(id);
    if (vid && vehById.has(vid)) {
      const v = vehById.get(vid);
      if (v.mks && v.mks.length && markerById.has(v.mks[0])) {
        return resolvePlanItem(v.mks[0]);
      }
      if (v.sk && spawnByKey.has(v.sk)) {
        const sp = spawnByKey.get(v.sk);
        return {
          rawId: id,
          kind: "spawn",
          spawn: sp,
          coord: [sp.pts[0], sp.pts[1]],
          name: sp.n,
          sub: `${v.cls} · ${TR_SHORT[v.tr]} · ${sp.pts.length / 2} 处刷新`,
        };
      }
    }
    if (spawnByKey.has(id)) {
      const sp = spawnByKey.get(id);
      return {
        rawId: id,
        kind: "spawn",
        spawn: sp,
        coord: [sp.pts[0], sp.pts[1]],
        name: sp.n,
        sub: `${sp.cls} · ${sp.pts.length / 2} 处刷新`,
      };
    }
    return null;
  }

  function rebuildPlanCanvas() {
    planMarkerSource.clear(true);
    planLineSource.clear(true);
    if (!planState.active || !planState.items.length) return;

    const mFeats = planState.items.map((it, idx) => new ol.Feature({
      geometry: new ol.geom.Point(it.coord),
      kind: "plan",
      planIdx: idx,
    }));
    planMarkerSource.addFeatures(mFeats);

    if (planState.mode === "route" && planState.showLines && planState.items.length > 1) {
      const lFeats = [];
      for (let i = 0; i < planState.items.length - 1; i++) {
        lFeats.push(new ol.Feature({
          geometry: new ol.geom.LineString([planState.items[i].coord, planState.items[i + 1].coord]),
          segDone: planState.doneSet.has(i) && planState.doneSet.has(i + 1),
        }));
      }
      planLineSource.addFeatures(lFeats);
    }
  }

  function renderPlanDock() {
    const dock = $("#plan-dock");
    document.body.classList.toggle("plan-active", planState.active);
    if (!planState.active || !planState.items.length) {
      dock.classList.remove("show");
      return;
    }
    dock.classList.add("show");
    const isRoute = planState.mode === "route";
    const tag = $("#plan-mode-tag");
    tag.textContent = isRoute ? "打卡路线" : "精选标点";
    tag.classList.toggle("pins", !isRoute);

    $("#plan-title-txt").textContent = planState.title || (isRoute ? "定制打卡路线" : "精选点位合集");
    $("#plan-prog").textContent = `${planState.doneSet.size}/${planState.items.length}`;

    const lineBtn = $("#plan-line-toggle");
    lineBtn.style.display = isRoute ? "flex" : "none";
    lineBtn.classList.toggle("on", planState.showLines);
    lineBtn.textContent = planState.showLines ? "连线开" : "连线关";

    const cur = planState.items[planState.curIdx] || planState.items[0];
    const curDone = planState.doneSet.has(planState.curIdx);
    const idxEl = $("#plan-cur-idx");
    idxEl.textContent = curDone ? "✓" : (isRoute ? String(planState.curIdx + 1) : "•");
    idxEl.classList.toggle("done", curDone);
    $("#plan-cur-name").textContent = cur.name;

    const chkBtn = $("#plan-check-btn");
    chkBtn.classList.toggle("done", curDone);
    chkBtn.textContent = curDone ? "✓ 已打卡" : "✓ 打卡";

    const listEl = $("#plan-list");
    listEl.classList.toggle("open", planState.listOpen);
    listEl.innerHTML = planState.items.map((it, idx) => {
      const done = planState.doneSet.has(idx);
      const isCur = idx === planState.curIdx;
      return `
        <div class="pl-row ${isCur ? "cur" : ""} ${done ? "done" : ""}" data-pidx="${idx}">
          <span class="pl-num">${done ? "✓" : (isRoute ? idx + 1 : "•")}</span>
          <div class="pl-info">
            <div class="pl-name">${esc(it.name)}</div>
            ${it.sub ? `<div class="pl-sub">${esc(it.sub)}</div>` : ""}
          </div>
          <button class="pl-chk ${done ? "on" : ""}" data-pchk="${idx}" type="button">${done ? "已打卡" : "打卡"}</button>
        </div>`;
    }).join("");

    listEl.querySelectorAll(".pl-row").forEach((row) => {
      row.addEventListener("click", (e) => {
        if (e.target.closest("[data-pchk]")) return;
        planState.listOpen = false;
        focusPlanStop(Number(row.dataset.pidx), true, true);
      });
    });
    listEl.querySelectorAll("[data-pchk]").forEach((b) => {
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        togglePlanDone(Number(b.dataset.pchk));
      });
    });
  }

  function focusPlanStop(idx, shouldFly, openDetail) {
    if (!planState.items.length) return;
    const n = planState.items.length;
    planState.curIdx = ((idx % n) + n) % n;
    const item = planState.items[planState.curIdx];
    rebuildPlanCanvas();
    renderPlanDock();
    if (shouldFly) flyToCoord(item.coord[0], item.coord[1], 4.8);
    if (openDetail) {
      if (item.kind === "marker" && item.marker) selectMarker(item.marker.id, false);
      else if (item.kind === "spawn" && item.spawn) openSpawnInspector(item.spawn, item.coord, 1);
    }
  }

  function togglePlanDone(idx) {
    if (planState.doneSet.has(idx)) {
      planState.doneSet.delete(idx);
    } else {
      planState.doneSet.add(idx);
      // Auto-advance to the next unchecked stop in route mode!
      if (planState.mode === "route" && idx === planState.curIdx) {
        const nextUnchecked = planState.items.findIndex((_, i) => i > idx && !planState.doneSet.has(i));
        if (nextUnchecked !== -1) {
          planState.curIdx = nextUnchecked;
          const nxt = planState.items[nextUnchecked];
          flyToCoord(nxt.coord[0], nxt.coord[1], 4.6);
        }
      }
    }
    savePlanDone();
    rebuildPlanCanvas();
    renderPlanDock();
    if (planState.doneSet.size === planState.items.length) {
      showToast(`🎉 全部 ${planState.items.length} 站已打卡完成！`);
    }
  }

  function autoPlanTitle(mode, items) {
    const suffix = mode === "route" ? "打卡路线" : "精选标点";
    const counties = new Set();
    const cats = new Set();
    items.forEach((it) => {
      if (it.marker) {
        if (it.marker.co && countyById.has(it.marker.co)) counties.add(countyById.get(it.marker.co).name);
        if (it.marker.c && catById.has(it.marker.c)) cats.add(catById.get(it.marker.c).name);
      } else if (it.spawn) {
        cats.add("载具刷新点");
      }
    });
    const coLabel = counties.size === 1 ? [...counties][0] : "";
    const catLabel = cats.size === 1 ? [...cats][0] : "";
    if (coLabel && catLabel) return `${coLabel} · ${catLabel}${suffix}`;
    if (catLabel) return `${catLabel} · ${suffix}`;
    if (coLabel) return `${coLabel} · 定制${suffix}`;
    return mode === "route" ? `定制打卡路线` : `精选点位合集`;
  }

  function startPlanMode(mode, rawIds, title) {
    const items = rawIds.map(resolvePlanItem).filter(Boolean);
    if (!items.length) return false;
    planState.active = true;
    planState.mode = mode;
    planState.items = items;
    planState.title = title || autoPlanTitle(mode, items);
    planState.key = mode + ":" + items.map((x) => x.rawId).join(",");
    planState.showLines = mode === "route";
    planState.listOpen = false;

    const saved = loadPlanDoneMap()[planState.key];
    planState.doneSet = new Set(Array.isArray(saved) ? saved.filter((i) => i >= 0 && i < items.length) : []);
    const firstTodo = items.findIndex((_, i) => !planState.doneSet.has(i));
    planState.curIdx = firstTodo !== -1 ? firstTodo : 0;

    // Clean background clutter temporarily (do NOT wipe saved user state!)
    markerSource.clear(true);
    spawnSource.clear(true);
    if (state.drawerOpen) { state.drawerOpen = false; syncDrawerOpen(); }

    rebuildPlanCanvas();
    renderPlanDock();

    const ext = planMarkerSource.getExtent();
    if (ext && isFinite(ext[0])) {
      if (items.length === 1) {
        flyToCoord(items[0].coord[0], items[0].coord[1], 5.0);
      } else {
        const pad = isMobile() ? [95, 36, 130, 36] : [80, 90, 125, 90];
        view.fit(ext, { padding: pad, maxZoom: 4.5, duration: 480 });
      }
    }
    showToast(`${mode === "route" ? "🗺️ 已载入打卡路线" : "📍 已载入精选标点"}：${planState.title}（${items.length} 处）`);
    return true;
  }

  function exitPlanMode() {
    planState.active = false;
    planState.items = [];
    planState.listOpen = false;
    planLineSource.clear(true);
    planMarkerSource.clear(true);
    renderPlanDock();
    rebuildMarkersOnMap();
    rebuildSpawnsOnMap();
    try { history.replaceState(null, "", location.pathname); } catch {}
    showToast("已退出路线模式，恢复自由地图");
  }

  $("#plan-toggle-list").addEventListener("click", () => { planState.listOpen = !planState.listOpen; renderPlanDock(); });
  $("#plan-line-toggle").addEventListener("click", () => { planState.showLines = !planState.showLines; rebuildPlanCanvas(); renderPlanDock(); });
  $("#plan-exit").addEventListener("click", exitPlanMode);
  $("#plan-prev").addEventListener("click", () => focusPlanStop(planState.curIdx - 1, true, true));
  $("#plan-next").addEventListener("click", () => focusPlanStop(planState.curIdx + 1, true, true));
  $("#plan-cur-btn").addEventListener("click", () => focusPlanStop(planState.curIdx, true, true));
  $("#plan-check-btn").addEventListener("click", () => togglePlanDone(planState.curIdx));

  function fitCountyById(cid) {
    const co = countyById.get(cid);
    if (!co || !co.polys || !co.polys.length) return false;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    co.polys.forEach((poly) => poly.forEach(([x, y]) => {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }));
    if (!isFinite(minX)) return false;
    const pad = isMobile() ? [95, 24, 95, 24] : [70, 70, 70, 420];
    view.fit([minX, minY, maxX, maxY], { padding: pad, maxZoom: 3.6, duration: 480 });
    return true;
  }

  function applyUrlProtocol() {
    const sp = new URLSearchParams(location.search);
    if (![...sp.keys()].length) return;

    // Modifiers: ?night=1 & ?me=x,y
    if (sp.get("night") === "1") {
      state.nightMap = true;
      syncNightMap();
      syncGearUI();
    }
    const meParam = sp.get("me");
    if (meParam && meParam.includes(",")) {
      const [mx, my] = meParam.split(",").map(Number);
      if (isFinite(mx) && isFinite(my)) setUserPos([mx, my], true);
    }

    const title = sp.get("title") || sp.get("t") || "";

    // Mode 1: ?route=id1,id2,id3 (Ordered Check-in Route + Delicate Line)
    const routeParam = sp.get("route");
    if (routeParam) {
      const ids = routeParam.split(",").map((s) => s.trim()).filter(Boolean);
      if (startPlanMode("route", ids, title)) return;
    }

    // Mode 2: ?pins=id1,id2,id3 (Unordered Pin Collection, NO Line)
    const pinsParam = sp.get("pins");
    if (pinsParam) {
      const ids = pinsParam.split(",").map((s) => s.trim()).filter(Boolean);
      if (startPlanMode("pins", ids, title)) return;
    }

    // Mode 3: ?compare=vid1,vid2,vid3 (4-Car Side-by-Side Comparison)
    const cmpParam = sp.get("compare");
    if (cmpParam) {
      const vids = cmpParam.split(",").map(resolveVehicleId).filter(Boolean).slice(0, 4);
      if (vids.length) {
        compareIds = [...new Set(vids)];
        renderCompareDock();
        openCompareModal();
        return;
      }
    }

    // Mode 4: ?focus=id (Single Spot Direct Focus + Auto Inspector)
    const focusParam = sp.get("focus");
    if (focusParam) {
      const item = resolvePlanItem(focusParam);
      if (item) {
        if (state.drawerOpen && isMobile()) { state.drawerOpen = false; syncDrawerOpen(); }
        if (item.kind === "marker" && item.marker) {
          selectMarker(item.marker.id, true);
        } else if (item.kind === "spawn" && item.spawn) {
          enabledSpawns.add(item.spawn.k);
          rebuildSpawnsOnMap();
          flyToCoord(item.coord[0], item.coord[1], 4.5);
          openSpawnInspector(item.spawn, item.coord, 1);
        }
        return;
      }
    }

    // Mode 5: ?cats=c1,c2 & ?spawns=sk1,sk2 & ?county=cid
    const catsParam = sp.get("cats");
    const spawnsParam = sp.get("spawns");
    const countyParam = sp.get("county");
    let touched = false;
    if (catsParam) {
      enabledCats.clear();
      catsParam.split(",").map((s) => s.trim()).filter((c) => catById.has(c)).forEach((c) => enabledCats.add(c));
      state.activePreset = null;
      state.onlyCoded = sp.get("coded") === "1";
      rebuildMarkersOnMap();
      renderRail();
      renderSubPane();
      touched = true;
    }
    if (spawnsParam) {
      enabledSpawns.clear();
      spawnsParam.split(",").map((s) => s.trim().toLowerCase()).forEach((k) => {
        if (spawnByKey.has(k)) enabledSpawns.add(k);
        else {
          const vid = resolveVehicleId(k);
          const v = vid ? vehById.get(vid) : null;
          if (v && v.sk && spawnByKey.has(v.sk)) enabledSpawns.add(v.sk);
        }
      });
      rebuildSpawnsOnMap();
      renderRail();
      renderSubPane();
      touched = true;
    }
    if (countyParam && fitCountyById(countyParam.trim())) {
      const co = countyById.get(countyParam.trim());
      if (co) showToast(`已定位区域：${co.name}`);
    } else if (touched && enabledSpawns.size && !enabledCats.size) {
      const ext = spawnSource.getExtent();
      if (ext && isFinite(ext[0])) {
        const pad = isMobile() ? [95, 28, 95, 28] : [80, 80, 80, 420];
        view.fit(ext, { padding: pad, maxZoom: 4.0, duration: 480 });
      }
    }
  }

  // =========================================================
  // 12. BOOTSTRAP & SAFE PWA SERVICE WORKER REGISTRATION
  // =========================================================
  syncDrawerOpen();
  syncNightMap();
  syncGearUI();
  syncFavBadge();
  switchTab(state.activeTab || "layers");
  renderRail();
  renderSubPane();
  renderPresetsList();
  rebuildPlayerOverlay();
  rebuildMarkersOnMap();
  rebuildSpawnsOnMap();
  applyUrlProtocol();
  $("#hud-zoom").textContent = "Z" + view.getZoom().toFixed(1);

  if ("serviceWorker" in navigator && (location.protocol === "http:" || location.protocol === "https:")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
})();
