/*
 * src/treasure.js — M3-1 宝箱实体、闪光、标记与开启状态
 *
 * 纯 Three.js 模块，经典同源脚本：无 import / fetch / 外部模型 / 贴图 / 音效。
 * 由 src/ui.js 用同源经典脚本加载，待 player + npc + npcInteraction 就绪后通过
 * CampusGame.registerModule('treasure', CampusTreasure.createModule()) 挂载。
 * 不改 data/campus.js：5 个宝箱的 id / 名称 / 坐标直接读取 CampusData.chests。
 *
 * 可见性规则（M3-1 补充验收）：
 *   未接近：箱体隐藏，只留一个极弱的星光提示（TreasureFaintHint）。
 *   玩家进入 revealRadius：箱体轮廓 / 呼吸辉光 / 地面光环 / 环绕星屑渐显。
 *   对应 NPC 被交谈到第 2 次（npcInteraction.getHintLevel(npcId) >= 2）：
 *   宝箱上方才出现标记与光柱（TreasureMarker），此前不显示。
 *   例外：图书馆旁宝箱 chest-1 的标记/光柱改为“靠近才显示”——解锁状态在
 *   第二次 NPC 对话后立即生效，但光柱只在玩家进入 revealRadius 内才出现；
 *   离开后光柱消失，靠近回来会重新出现。
 *   答对谜题后（openChest / markOpened）：箱盖向后打开、发光停止、整体变暗；
 *   已开启的宝箱不再提供调查提示，也不会再次发放碎片。
 *
 * M4-2（仍在本模块内追加，不改坐标/交互/谜题/HUD/时段逻辑）：
 *   未开启宝箱进入显现范围或已有解锁标记时显示柔和金色光柱，开启后关闭，
 *   重置后按初始规则恢复；首次真实开启时播放一次约 1.35 秒金色粒子并回收。
 *
 * 旧 M0 的 ChestPlaceholders 与「宝箱 N」标签只是占位，本模块初始化后把它们隐藏，
 * 换成真正的可开合宝箱；不移动任何坐标，不新增小地图。
 *
 * Runtime API（context.treasures，context.treasure 为同对象别名）:
 *   count, group, interactionRadius, revealRadius, unlockHintLevel
 *   getById(id)                 -> 内部条目（含 root / lidPivot 等，调试用）
 *   getState(id)                -> 纯数据快照
 *   getStates()                 -> 5 个快照
 *   getNearestInteractable(x,z) -> 当前可调查的最近宝箱快照，或 null
 *   getPromptState(x,z)         -> { chestId, name, text:'按 E 调查' } 或 null
 *   openChest(id, {restore:true}) / markOpened(...) -> 首次开启返回 true，之后一律 false；restore 只恢复状态、不播放开箱粒子
 *   getProgress()               -> { opened, total, fragments:[{chestId, fragmentId, fragmentName}] }
 *   subscribe(listener)         -> 监听 opened / reset 事件，返回取消订阅函数
 *   resetAll()                  -> 全部恢复未开启（M3-3 重开可调用）
 *   update(deltaSeconds, elapsedSeconds), dispose()
 */
(function (global) {
  'use strict';

  var TREASURE_CONFIG = Object.freeze({
    expectedCount: 5,
    interactionRadius: 2.15,
    revealRadius: 8,
    revealFullRadius: 3.2,
    unlockHintLevel: 2,
    lidOpenSeconds: 0.55,
    lidOpenAngle: 1.95,
    revealResponse: 10,
    markResponse: 8,
    beamResponse: 6,
    beamOuterOpacity: 0.16,
    beamCoreOpacity: 0.28,
    burstDuration: 1.35,
    burstParticleCount: 18,
    // Sparse exception requested for the library chest: it still unlocks after the
    // matching NPC's second talk, but its marker/pillar is shown only while the
    // player is close enough for the chest to be revealed (<= revealRadius).
    // Other chests keep the global "unlocked => marker" behaviour.
    markerProximityChestIds: Object.freeze(['chest-1'])
  });

  var PALETTE = Object.freeze({
    wood: 0x8a552a,
    lid: 0xa76a31,
    trim: 0xf0c96e,
    dark: 0x35251d,
    gem: 0x74e6cb,
    glow: 0xffd983,
    marker: 0xffe19a,
    faint: 0xffe7ae,
    beam: 0xffd47a,
    beamCore: 0xfff2c4,
    burst: 0xffd36a
  });

  var CHEST_FX_STYLE_ID = 'campus-chest-fx-style';
  var CHEST_FX_STYLE = [
    '.campus-chest-open-fx{position:fixed;inset:0;z-index:66;overflow:hidden;pointer-events:none;contain:strict}',
    '.campus-chest-open-fx[hidden]{display:none !important}',
    '.campus-chest-open-fx__dot{position:absolute;left:0;top:0;width:8px;height:8px;margin:-4px 0 0 -4px;border-radius:50%;background:radial-gradient(circle,#fff6c8 0%,#ffd76a 38%,rgba(255,190,70,0) 72%);box-shadow:0 0 8px rgba(255,206,96,.9),0 0 16px rgba(255,170,50,.45);opacity:0;will-change:transform,opacity;pointer-events:none}'
  ].join('');

  function hasCampusOverlay() {
    var doc = global.document;
    if (!doc || typeof doc.querySelector !== 'function') return false;
    return !!(doc.querySelector('.campus-screen:not([hidden])') || doc.querySelector('.campus-puzzle:not([hidden])'));
  }

  function ensureChestFxStyle() {
    var doc = global.document;
    if (!doc || doc.getElementById(CHEST_FX_STYLE_ID)) return;
    var style = doc.createElement('style');
    style.id = CHEST_FX_STYLE_ID;
    style.textContent = CHEST_FX_STYLE;
    (doc.head || doc.documentElement).appendChild(style);
  }

  function ensureDomBurst(entry) {
    if (entry.domBurst) return entry.domBurst;
    var doc = global.document;
    if (!doc) return null;
    var mount = doc.getElementById('app') || doc.body || doc.documentElement;
    if (!mount) return null;
    ensureChestFxStyle();
    var layer = doc.createElement('div');
    layer.className = 'campus-chest-open-fx';
    layer.setAttribute('aria-hidden', 'true');
    layer.hidden = true;
    var dots = [];
    for (var i = 0; i < TREASURE_CONFIG.burstParticleCount; i++) {
      var dot = doc.createElement('span');
      dot.className = 'campus-chest-open-fx__dot';
      layer.appendChild(dot);
      dots.push(dot);
    }
    mount.appendChild(layer);
    entry.domBurst = layer;
    entry.domDots = dots;
    return layer;
  }

  function projectChestPoint(entry) {
    var w = global.innerWidth || 1;
    var h = global.innerHeight || 1;
    if (!entry.camera || !entry.screenVector) return { x: w / 2, y: h * 0.55 };
    entry.screenVector.set(entry.definition.x, 1.25, entry.definition.z).project(entry.camera);
    var x = (entry.screenVector.x * 0.5 + 0.5) * w;
    var y = (-entry.screenVector.y * 0.5 + 0.5) * h;
    if (!isFinite(x) || !isFinite(y) || entry.screenVector.z > 1) return { x: w / 2, y: h * 0.55 };
    return { x: x, y: y };
  }

  function updateDomBurst(entry, t) {
    if (!hasCampusOverlay()) {
      if (entry.domBurstVisible) {
        entry.domBurstVisible = false;
        if (entry.domBurst) entry.domBurst.hidden = true;
      }
      return;
    }
    var layer = ensureDomBurst(entry);
    if (!layer) return;
    if (!entry.domBurstVisible) {
      entry.domBurstVisible = true;
      entry.domOrigin = projectChestPoint(entry);
      layer.hidden = false;
    }
    var origin = entry.domOrigin;
    var pxPerUnit = Math.max(34, Math.min(64, (global.innerHeight || 900) / 18));
    var ease = 1 - Math.pow(1 - t, 2);
    var fade = Math.pow(1 - t, 1.35);
    for (var i = 0; i < entry.domDots.length; i++) {
      var layout = entry.burstParticles[i].userData.layout;
      var radius = 0.16 + layout.radius * ease;
      var x = origin.x + Math.cos(layout.angle) * radius * pxPerUnit;
      var y = origin.y - (layout.lift * ease - 0.75 * t * t) * pxPerUnit;
      var scale = layout.size * (0.55 + 0.45 * (1 - t));
      var dot = entry.domDots[i];
      dot.style.transform = 'translate3d(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px, 0) scale(' + scale.toFixed(2) + ')';
      dot.style.opacity = fade.toFixed(3);
    }
  }

  function clamp01(value) {
    return value < 0 ? 0 : value > 1 ? 1 : value;
  }

  function smooth01(value) {
    var x = clamp01(value);
    return x * x * (3 - 2 * x);
  }

  function round3(value) {
    return Math.round(value * 1000) / 1000;
  }

  function markerRequiresProximity(entry) {
    return TREASURE_CONFIG.markerProximityChestIds.indexOf(entry.id) !== -1;
  }

  function createTreasureMaterial(THREE, color, emissive, glow, roughness, metalness, dimFactor) {
    var material = new THREE.MeshStandardMaterial({
      color: color,
      emissive: emissive || 0x000000,
      emissiveIntensity: 0,
      roughness: roughness,
      metalness: metalness,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    material.userData.treasure = {
      baseColor: new THREE.Color(color),
      dimColor: new THREE.Color(color).multiplyScalar(dimFactor),
      glow: glow
    };
    return material;
  }

  function createTreasureEntry(THREE, definition, index, info) {
    var root = new THREE.Group();
    root.name = 'TreasureChest:' + definition.id;
    // The M0 placeholders used y=0.07 so the model sits just above road/plaza inlays.
    root.position.set(definition.x, 0.07, definition.z);

    var model = new THREE.Group();
    model.name = 'TreasureModel:' + definition.id;
    root.add(model);

    var geometries = [];
    var materials = [];
    var phase = index * 1.137;

    function rememberGeom(geometry) { geometries.push(geometry); return geometry; }
    function rememberMat(material) { materials.push(material); return material; }

    var woodMat = rememberMat(createTreasureMaterial(THREE, PALETTE.wood, 0x44290e, 0.22, 0.78, 0.06, 0.42));
    var lidMat = rememberMat(createTreasureMaterial(THREE, PALETTE.lid, 0x4a2b0c, 0.24, 0.72, 0.08, 0.42));
    var trimMat = rememberMat(createTreasureMaterial(THREE, PALETTE.trim, 0x7a5514, 0.72, 0.34, 0.55, 0.42));
    var darkMat = rememberMat(createTreasureMaterial(THREE, PALETTE.dark, 0x160e08, 0.04, 0.9, 0.08, 0.5));
    var gemMat = rememberMat(createTreasureMaterial(THREE, PALETTE.gem, 0x27bda6, 1.05, 0.22, 0.3, 0.4));
    var bodyMaterials = [woodMat, lidMat, trimMat, darkMat, gemMat];

    function addBox(parent, name, width, height, depth, x, y, z, material) {
      var geometry = rememberGeom(new THREE.BoxGeometry(width, height, depth));
      var mesh = new THREE.Mesh(geometry, material);
      mesh.name = name;
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    }

    /* ---- body: low-poly wooden chest, feet + base + gold edging ---- */
    addBox(model, 'treasure-foot-fl:' + definition.id, 0.19, 0.12, 0.18, -0.54, 0.06, 0.31, darkMat);
    addBox(model, 'treasure-foot-fr:' + definition.id, 0.19, 0.12, 0.18, 0.54, 0.06, 0.31, darkMat);
    addBox(model, 'treasure-foot-bl:' + definition.id, 0.19, 0.12, 0.18, -0.54, 0.06, -0.31, darkMat);
    addBox(model, 'treasure-foot-br:' + definition.id, 0.19, 0.12, 0.18, 0.54, 0.06, -0.31, darkMat);

    addBox(model, 'treasure-base:' + definition.id, 1.46, 0.66, 0.94, 0, 0.46, 0, woodMat);
    addBox(model, 'treasure-rim-bottom:' + definition.id, 1.54, 0.075, 1.01, 0, 0.157, 0, trimMat);
    addBox(model, 'treasure-rim-top:' + definition.id, 1.54, 0.085, 1.01, 0, 0.795, 0, trimMat);

    addBox(model, 'treasure-corner-fl:' + definition.id, 0.095, 0.6, 0.095, -0.69, 0.47, 0.425, trimMat);
    addBox(model, 'treasure-corner-fr:' + definition.id, 0.095, 0.6, 0.095, 0.69, 0.47, 0.425, trimMat);
    addBox(model, 'treasure-corner-bl:' + definition.id, 0.095, 0.6, 0.095, -0.69, 0.47, -0.425, trimMat);
    addBox(model, 'treasure-corner-br:' + definition.id, 0.095, 0.6, 0.095, 0.69, 0.47, -0.425, trimMat);

    addBox(model, 'treasure-band-front-l:' + definition.id, 0.075, 0.6, 0.035, -0.36, 0.47, 0.482, trimMat);
    addBox(model, 'treasure-band-front-r:' + definition.id, 0.075, 0.6, 0.035, 0.36, 0.47, 0.482, trimMat);
    addBox(model, 'treasure-band-back-l:' + definition.id, 0.075, 0.6, 0.035, -0.36, 0.47, -0.482, trimMat);
    addBox(model, 'treasure-band-back-r:' + definition.id, 0.075, 0.6, 0.035, 0.36, 0.47, -0.482, trimMat);

    /* ---- lock: gold plate, keyhole + teal star gem ---- */
    addBox(model, 'treasure-lock:' + definition.id, 0.28, 0.26, 0.075, 0, 0.69, 0.505, trimMat);
    var keyholeGeom = rememberGeom(new THREE.CylinderGeometry(0.042, 0.042, 0.024, 10));
    var keyhole = new THREE.Mesh(keyholeGeom, darkMat);
    keyhole.name = 'treasure-keyhole:' + definition.id;
    keyhole.rotation.x = Math.PI / 2;
    keyhole.position.set(0, 0.648, 0.548);
    model.add(keyhole);
    var gemGeom = rememberGeom(new THREE.OctahedronGeometry(0.058, 0));
    var gem = new THREE.Mesh(gemGeom, gemMat);
    gem.name = 'treasure-gem:' + definition.id;
    gem.position.set(0, 0.742, 0.553);
    gem.rotation.z = Math.PI / 4;
    model.add(gem);

    /* ---- hinged lid: closed by default, rotates backwards around X ---- */
    var lidPivot = new THREE.Group();
    lidPivot.name = 'TreasureLidPivot:' + definition.id;
    lidPivot.position.set(0, 0.83, -0.47);
    model.add(lidPivot);

    addBox(lidPivot, 'treasure-lid:' + definition.id, 1.5, 0.24, 0.98, 0, 0.12, 0.47, lidMat);
    addBox(lidPivot, 'treasure-lid-top:' + definition.id, 1.2, 0.13, 0.72, 0, 0.305, 0.47, lidMat);
    addBox(lidPivot, 'treasure-lid-crest:' + definition.id, 0.72, 0.085, 0.42, 0, 0.4075, 0.47, lidMat);

    addBox(lidPivot, 'treasure-lid-band-front-l:' + definition.id, 0.075, 0.24, 0.035, -0.36, 0.12, 0.962, trimMat);
    addBox(lidPivot, 'treasure-lid-band-front-r:' + definition.id, 0.075, 0.24, 0.035, 0.36, 0.12, 0.962, trimMat);
    addBox(lidPivot, 'treasure-lid-band-top-l:' + definition.id, 0.075, 0.03, 0.92, -0.36, 0.251, 0.47, trimMat);
    addBox(lidPivot, 'treasure-lid-band-top-r:' + definition.id, 0.075, 0.03, 0.92, 0.36, 0.251, 0.47, trimMat);
    addBox(lidPivot, 'treasure-lid-band-back-l:' + definition.id, 0.075, 0.24, 0.03, -0.36, 0.12, -0.02, trimMat);
    addBox(lidPivot, 'treasure-lid-band-back-r:' + definition.id, 0.075, 0.24, 0.03, 0.36, 0.12, -0.02, trimMat);
    addBox(lidPivot, 'treasure-hinge-l:' + definition.id, 0.18, 0.1, 0.11, -0.48, 0.05, -0.035, trimMat);
    addBox(lidPivot, 'treasure-hinge-r:' + definition.id, 0.18, 0.1, 0.11, 0.48, 0.05, -0.035, trimMat);

    /* ---- faint ambient glint (the only thing visible at the start) ---- */
    var faintGeom = rememberGeom(new THREE.OctahedronGeometry(0.105, 0));
    var faintMat = rememberMat(new THREE.MeshBasicMaterial({
      color: PALETTE.faint,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    }));
    var faintHint = new THREE.Mesh(faintGeom, faintMat);
    faintHint.name = 'TreasureFaintHint:' + definition.id;
    faintHint.position.set(0, 0.72, 0);
    faintHint.renderOrder = 5;
    root.add(faintHint);

    /* ---- reveal ring + orbiting star dust when the player approaches ---- */
    var ringGeom = rememberGeom(new THREE.RingGeometry(1.03, 1.18, 36));
    var ringMat = rememberMat(new THREE.MeshBasicMaterial({
      color: PALETTE.glow,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending
    }));
    var glowRing = new THREE.Mesh(ringGeom, ringMat);
    glowRing.name = 'TreasureRevealRing:' + definition.id;
    glowRing.rotation.x = -Math.PI / 2;
    glowRing.position.y = 0.04;
    glowRing.visible = false;
    root.add(glowRing);

    var sparkleGeom = rememberGeom(new THREE.OctahedronGeometry(0.065, 0));
    var sparkleMat = rememberMat(new THREE.MeshBasicMaterial({
      color: PALETTE.glow,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    }));
    var sparkles = new THREE.Group();
    sparkles.name = 'TreasureSparkles:' + definition.id;
    sparkles.visible = false;
    var sparkleItems = [];
    var sparkleLayout = [
      { radius: 0.92, y: 0.78, speed: 0.62, offset: 0.0, size: 1.0 },
      { radius: 1.02, y: 1.08, speed: -0.48, offset: 1.7, size: 0.72 },
      { radius: 0.86, y: 1.34, speed: 0.78, offset: 3.4, size: 0.62 },
      { radius: 1.08, y: 0.55, speed: -0.57, offset: 4.8, size: 0.82 }
    ];
    for (var si = 0; si < sparkleLayout.length; si++) {
      var sparkle = new THREE.Mesh(sparkleGeom, sparkleMat);
      sparkle.name = 'TreasureSparkle:' + definition.id + ':' + si;
      sparkle.userData.layout = sparkleLayout[si];
      sparkles.add(sparkle);
      sparkleItems.push(sparkle);
    }
    root.add(sparkles);

    /* ---- marker: only after the matching NPC has been conversed with twice ---- */
    var marker = new THREE.Group();
    marker.name = 'TreasureMarker:' + definition.id;
    marker.visible = false;

    var pillarMat = rememberMat(new THREE.MeshBasicMaterial({
      color: PALETTE.marker,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending
    }));
    var pillarGeom = rememberGeom(new THREE.CylinderGeometry(0.42, 0.72, 8.8, 12, 1, true));
    var pillar = new THREE.Mesh(pillarGeom, pillarMat);
    pillar.name = 'TreasureLightPillar:' + definition.id;
    pillar.position.y = 4.4;
    marker.add(pillar);

    var pillarCoreMat = rememberMat(new THREE.MeshBasicMaterial({
      color: 0xfff5cf,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending
    }));
    var pillarCoreGeom = rememberGeom(new THREE.CylinderGeometry(0.13, 0.24, 8.2, 8, 1, true));
    var pillarCore = new THREE.Mesh(pillarCoreGeom, pillarCoreMat);
    pillarCore.name = 'TreasureLightPillarCore:' + definition.id;
    pillarCore.position.y = 4.1;
    marker.add(pillarCore);

    var beaconMat = rememberMat(new THREE.MeshBasicMaterial({
      color: PALETTE.marker,
      transparent: true,
      opacity: 0,
      depthWrite: false
    }));
    var beaconGeom = rememberGeom(new THREE.OctahedronGeometry(0.29, 0));
    var beacon = new THREE.Mesh(beaconGeom, beaconMat);
    beacon.name = 'TreasureMarkerBeacon:' + definition.id;
    beacon.position.y = 4.7;
    marker.add(beacon);

    var haloMat = rememberMat(new THREE.MeshBasicMaterial({
      color: 0x9ff0dc,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending
    }));
    var haloGeom = rememberGeom(new THREE.TorusGeometry(0.53, 0.032, 6, 26));
    var halo = new THREE.Mesh(haloGeom, haloMat);
    halo.name = 'TreasureMarkerHalo:' + definition.id;
    halo.position.y = 4.7;
    halo.rotation.x = Math.PI / 2;
    marker.add(halo);

    root.add(marker);

    /* ---- M4-2: low-poly light beam while the chest is openable ---- */
    var beam = new THREE.Group();
    beam.name = 'TreasureChestBeam:' + definition.id;
    beam.visible = false;

    var beamOuterMat = rememberMat(new THREE.MeshBasicMaterial({
      color: PALETTE.beam,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide
    }));
    var beamOuterGeom = rememberGeom(new THREE.CylinderGeometry(0.22, 0.52, 10.2, 12, 1, true));
    var beamOuter = new THREE.Mesh(beamOuterGeom, beamOuterMat);
    beamOuter.name = 'TreasureChestBeamOuter:' + definition.id;
    beamOuter.position.y = 0.72 + 10.2 / 2;
    beam.add(beamOuter);

    var beamCoreMat = rememberMat(new THREE.MeshBasicMaterial({
      color: PALETTE.beamCore,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending
    }));
    var beamCoreGeom = rememberGeom(new THREE.CylinderGeometry(0.08, 0.22, 9.2, 10, 1, true));
    var beamCore = new THREE.Mesh(beamCoreGeom, beamCoreMat);
    beamCore.name = 'TreasureChestBeamCore:' + definition.id;
    beamCore.position.y = 0.92 + 9.2 / 2;
    beam.add(beamCore);
    root.add(beam);

    /* ---- M4-2: a small, reusable gold particle burst for the opening moment ---- */
    var burstMat = rememberMat(new THREE.MeshBasicMaterial({
      color: PALETTE.burst,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    }));
    var burstGeom = rememberGeom(new THREE.OctahedronGeometry(0.105, 0));
    var burst = new THREE.Group();
    burst.name = 'TreasureOpenBurst:' + definition.id;
    burst.visible = false;
    var burstParticles = [];
    for (var bpi = 0; bpi < TREASURE_CONFIG.burstParticleCount; bpi++) {
      var burstParticle = new THREE.Mesh(burstGeom, burstMat);
      burstParticle.name = 'TreasureOpenParticle:' + definition.id + ':' + bpi;
      burstParticle.visible = false;
      burstParticle.userData.layout = {
        angle: (bpi / TREASURE_CONFIG.burstParticleCount) * Math.PI * 2 + phase + (bpi % 3) * 0.19,
        radius: 1.05 + (bpi % 5) * 0.24,
        lift: 2.0 + (bpi % 4) * 0.36,
        size: 0.82 + (bpi % 3) * 0.2,
        spin: (bpi % 2 ? -1 : 1) * (1.1 + (bpi % 4) * 0.3)
      };
      burst.add(burstParticle);
      burstParticles.push(burstParticle);
    }
    root.add(burst);

    root.userData = {
      kind: 'treasureChest',
      id: definition.id,
      chestId: definition.id,
      name: definition.name,
      order: definition.order,
      locationId: definition.locationId,
      locationName: info.locationName,
      puzzleId: info.puzzleId,
      npcId: info.npcId,
      x: definition.x,
      z: definition.z,
      opened: false,
      unlocked: false
    };

    var entry = {
      id: definition.id,
      index: index,
      definition: definition,
      name: definition.name,
      order: definition.order,
      locationId: definition.locationId,
      locationName: info.locationName,
      puzzleId: info.puzzleId,
      npcId: info.npcId,
      fragmentId: info.fragmentId,
      fragmentName: info.fragmentName,
      phase: phase,
      root: root,
      model: model,
      lidPivot: lidPivot,
      faintHint: faintHint,
      faintMat: faintMat,
      glowRing: glowRing,
      ringMat: ringMat,
      sparkles: sparkles,
      sparkleItems: sparkleItems,
      sparkleMat: sparkleMat,
      marker: marker,
      pillar: pillar,
      pillarCore: pillarCore,
      pillarMat: pillarMat,
      pillarCoreMat: pillarCoreMat,
      beacon: beacon,
      beaconMat: beaconMat,
      halo: halo,
      haloMat: haloMat,
      beam: beam,
      beamOuter: beamOuter,
      beamCore: beamCore,
      beamOuterMat: beamOuterMat,
      beamCoreMat: beamCoreMat,
      burst: burst,
      burstParticles: burstParticles,
      burstMat: burstMat,
      screenVector: new THREE.Vector3(),
      camera: null,
      domBurst: null,
      domDots: null,
      domBurstVisible: false,
      domOrigin: null,
      woodMat: woodMat,
      lidMat: lidMat,
      trimMat: trimMat,
      darkMat: darkMat,
      gemMat: gemMat,
      bodyMaterials: bodyMaterials,
      materials: materials,
      geometries: geometries,
      opened: false,
      unlocked: false,
      hintLevel: 0,
      reveal: 0,
      revealTarget: 0,
      markAmount: 0,
      markTarget: 0,
      beamAmount: 0,
      beamTarget: 0,
      burstActive: false,
      burstElapsed: 0,
      lidProgress: 0,
      distance: Infinity,
      appliedOpacity: 0,
      openedAt: null
    };
    return entry;
  }

  function startOpenBurst(entry) {
    if (!entry || !entry.burst) return;
    entry.burstActive = true;
    entry.burstElapsed = 0;
    entry.burst.visible = true;
    entry.burstMat.opacity = 1;
    entry.domBurstVisible = false;
    if (entry.domBurst) entry.domBurst.hidden = true;
    for (var i = 0; i < entry.burstParticles.length; i++) {
      var particle = entry.burstParticles[i];
      particle.visible = true;
      particle.position.set(0, 0.94, 0);
      particle.scale.setScalar(particle.userData.layout.size);
    }
  }

  function stopOpenBurst(entry) {
    if (!entry) return;
    entry.burstActive = false;
    entry.burstElapsed = 0;
    if (entry.burstMat) entry.burstMat.opacity = 0;
    if (entry.burst) entry.burst.visible = false;
    if (entry.burstParticles) {
      for (var i = 0; i < entry.burstParticles.length; i++) entry.burstParticles[i].visible = false;
    }
    entry.domBurstVisible = false;
    if (entry.domBurst) entry.domBurst.hidden = true;
    if (entry.domDots) {
      for (var di = 0; di < entry.domDots.length; di++) entry.domDots[di].style.opacity = '0';
    }
  }

  function updateOpenBurst(entry, deltaSeconds) {
    if (!entry.burstActive) return;
    entry.burstElapsed += deltaSeconds;
    if (entry.burstElapsed >= TREASURE_CONFIG.burstDuration) {
      stopOpenBurst(entry);
      return;
    }
    var t = clamp01(entry.burstElapsed / TREASURE_CONFIG.burstDuration);
    var ease = 1 - Math.pow(1 - t, 2);
    entry.burstMat.opacity = Math.pow(1 - t, 1.35);
    for (var i = 0; i < entry.burstParticles.length; i++) {
      var particle = entry.burstParticles[i];
      var layout = particle.userData.layout;
      var radius = 0.16 + layout.radius * ease;
      particle.position.set(
        Math.cos(layout.angle) * radius,
        0.94 + layout.lift * ease - 0.75 * t * t,
        Math.sin(layout.angle) * radius
      );
      particle.scale.setScalar(layout.size * (0.55 + 0.45 * (1 - t)));
      particle.rotation.x = layout.spin * t * 2.2;
      particle.rotation.y = layout.angle + layout.spin * t * 1.7;
    }
    updateDomBurst(entry, t);
  }

  function applyChestAppearance(entry, elapsedSeconds) {
    var reveal = clamp01(entry.reveal);
    var revealEase = smooth01(reveal);
    var openEase = smooth01(entry.lidProgress);
    var closed = 1 - openEase;
    var pulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * 2.25 + entry.phase);

    entry.model.visible = reveal > 0.001 || entry.opened;
    entry.lidPivot.rotation.x = openEase > 0 ? -TREASURE_CONFIG.lidOpenAngle * openEase : 0;

    var i;
    for (i = 0; i < entry.bodyMaterials.length; i++) {
      var material = entry.bodyMaterials[i];
      var meta = material.userData.treasure;
      var opacity = (0.035 + 0.965 * revealEase) * closed + 0.6 * openEase;
      material.opacity = clamp01(opacity);
      material.depthWrite = opacity > 0.91;
      material.color.copy(meta.baseColor);
      if (openEase > 0) material.color.lerp(meta.dimColor, openEase);
      material.emissiveIntensity = meta.glow * closed * revealEase * (0.58 + 0.42 * pulse);
    }
    entry.appliedOpacity = entry.bodyMaterials[0].opacity;

    var ringOpacity = 0.3 * revealEase * closed * (0.78 + 0.22 * pulse);
    entry.ringMat.opacity = ringOpacity;
    entry.glowRing.visible = ringOpacity > 0.004;

    var sparkleOpacity = 0.56 * revealEase * closed * (0.65 + 0.35 * pulse);
    entry.sparkleMat.opacity = sparkleOpacity;
    entry.sparkles.visible = sparkleOpacity > 0.004;
    if (entry.sparkles.visible) {
      for (i = 0; i < entry.sparkleItems.length; i++) {
        var sparkle = entry.sparkleItems[i];
        var layout = sparkle.userData.layout;
        var angle = elapsedSeconds * layout.speed + layout.offset + entry.phase;
        sparkle.position.set(
          Math.cos(angle) * layout.radius,
          layout.y + Math.sin(elapsedSeconds * 1.6 + layout.offset) * 0.13,
          Math.sin(angle) * layout.radius
        );
        var scale = layout.size * (0.78 + 0.22 * Math.sin(elapsedSeconds * 2.1 + layout.offset));
        sparkle.scale.setScalar(scale);
        sparkle.rotation.y = elapsedSeconds * 0.9 + layout.offset;
      }
    }

    var fadeBeforeReveal = Math.max(0, 1 - reveal * 1.35);
    var faintOpacity = 0.16 * fadeBeforeReveal * (1 - entry.markAmount) * closed *
      (0.75 + 0.35 * Math.sin(elapsedSeconds * 1.8 + entry.phase));
    entry.faintMat.opacity = Math.max(0, faintOpacity);
    entry.faintHint.visible = entry.faintMat.opacity > 0.004;
    if (entry.faintHint.visible) {
      entry.faintHint.rotation.y = elapsedSeconds * 0.8 + entry.phase;
      var faintScale = 0.85 + 0.2 * Math.sin(elapsedSeconds * 1.8 + entry.phase);
      entry.faintHint.scale.setScalar(faintScale);
      entry.faintHint.position.y = 0.72 + Math.sin(elapsedSeconds * 1.25 + entry.phase) * 0.035;
    }

    var markerAmount = clamp01(entry.markAmount) * closed;
    entry.marker.visible = markerAmount > 0.004;
    if (entry.marker.visible) {
      entry.pillarMat.opacity = 0.095 * markerAmount * (0.86 + 0.14 * Math.sin(elapsedSeconds * 2.1 + entry.phase));
      entry.pillarCoreMat.opacity = 0.16 * markerAmount;
      entry.beaconMat.opacity = 0.95 * markerAmount;
      entry.haloMat.opacity = 0.58 * markerAmount * (0.72 + 0.28 * Math.sin(elapsedSeconds * 2.4 + entry.phase));
      var beaconY = 4.72 + Math.sin(elapsedSeconds * 1.9 + entry.phase) * 0.18;
      entry.beacon.position.y = beaconY;
      entry.halo.position.y = beaconY;
      entry.beacon.rotation.y = elapsedSeconds * 1.2 + entry.phase;
      entry.beacon.rotation.x = elapsedSeconds * 0.55;
      entry.halo.rotation.z = elapsedSeconds * 0.65 + entry.phase;
      var beaconScale = 0.9 + 0.12 * Math.sin(elapsedSeconds * 2.6 + entry.phase);
      entry.beacon.scale.setScalar(beaconScale);
    }

    var beamVisibility = clamp01(entry.beamAmount) * closed;
    entry.beam.visible = beamVisibility > 0.004;
    if (entry.beam.visible) {
      var beamPulse = 0.86 + 0.14 * Math.sin(elapsedSeconds * 2.0 + entry.phase);
      entry.beamOuterMat.opacity = TREASURE_CONFIG.beamOuterOpacity * beamVisibility * beamPulse;
      entry.beamCoreMat.opacity = TREASURE_CONFIG.beamCoreOpacity * beamVisibility * (0.78 + 0.22 * beamPulse);
    } else {
      entry.beamOuterMat.opacity = 0;
      entry.beamCoreMat.opacity = 0;
    }
  }

  function createTreasureSystem(context) {
    var THREE = context.THREE;
    var scene = context.scene;
    var data = context.scaffold && context.scaffold.data ? context.scaffold.data : global.CampusData;
    var player = context.player;
    var npcInteraction = context.npcInteraction;

    if (!THREE || !scene) throw new Error('宝箱模块缺少 THREE 或 scene。');
    if (!data || !Array.isArray(data.chests)) throw new Error('宝箱模块需要 data/campus.js 的 chests 数据。');
    if (data.chests.length !== TREASURE_CONFIG.expectedCount) {
      throw new Error('data/campus.js 的 chests 必须恰好包含 ' + TREASURE_CONFIG.expectedCount + ' 个宝箱。');
    }

    var puzzles = global.PUZZLE_DATA && Array.isArray(global.PUZZLE_DATA.puzzles) ? global.PUZZLE_DATA.puzzles : [];
    var stages = global.PUZZLE_DATA && global.PUZZLE_DATA.story && Array.isArray(global.PUZZLE_DATA.story.stages)
      ? global.PUZZLE_DATA.story.stages : [];
    var puzzleByChest = Object.create(null);
    var stageByChest = Object.create(null);
    var npcByChest = Object.create(null);
    var locationNameById = Object.create(null);
    var i;
    for (i = 0; i < puzzles.length; i++) {
      if (puzzles[i] && puzzles[i].chestId) puzzleByChest[puzzles[i].chestId] = puzzles[i];
    }
    for (i = 0; i < stages.length; i++) {
      if (stages[i] && stages[i].chestId) stageByChest[stages[i].chestId] = stages[i];
    }
    if (data.npcInteractions && Array.isArray(data.npcInteractions.dialogues)) {
      for (i = 0; i < data.npcInteractions.dialogues.length; i++) {
        var dialogue = data.npcInteractions.dialogues[i];
        if (dialogue && dialogue.chestId && dialogue.npcId) npcByChest[dialogue.chestId] = dialogue.npcId;
      }
    }
    if (Array.isArray(data.locations)) {
      for (i = 0; i < data.locations.length; i++) {
        if (data.locations[i] && data.locations[i].id) locationNameById[data.locations[i].id] = data.locations[i].name;
      }
    }

    // Hide the M0 grey-box chest placeholders + their old「宝箱 N」labels.
    // They stay in the scene tree so scaffold.dispose() can still release their resources.
    scene.traverse(function (object) {
      if (!object || !object.name) return;
      if (object.name === 'ChestPlaceholders' || object.name.indexOf('ChestPlaceholder:') === 0 ||
          /^Label:宝箱 \d+$/.test(object.name)) {
        object.visible = false;
      }
    });

    var group = new THREE.Group();
    group.name = 'TreasureChests';
    group.userData = { kind: 'treasureGroup', milestone: 'M3-1', count: TREASURE_CONFIG.expectedCount };

    var entries = [];
    var byId = Object.create(null);
    var listeners = [];
    var disposed = false;
    var lastElapsed = 0;

    function openCount() {
      var count = 0;
      for (var oi = 0; oi < entries.length; oi++) if (entries[oi].opened) count++;
      return count;
    }

    function snapshot(entry) {
      return {
        id: entry.id,
        chestId: entry.id,
        order: entry.order,
        name: entry.name,
        locationId: entry.locationId,
        locationName: entry.locationName,
        puzzleId: entry.puzzleId,
        npcId: entry.npcId,
        x: entry.definition.x,
        y: entry.root.position.y,
        z: entry.definition.z,
        opened: entry.opened,
        fragmentAwarded: entry.opened,
        fragmentId: entry.fragmentId,
        fragmentName: entry.fragmentName,
        unlocked: entry.unlocked,
        marked: entry.unlocked,
        hintLevel: entry.hintLevel,
        requiredHintLevel: TREASURE_CONFIG.unlockHintLevel,
        markerRequiresProximity: markerRequiresProximity(entry),
        revealed: entry.distance <= TREASURE_CONFIG.revealRadius,
        inInteractRange: !entry.opened && entry.distance <= TREASURE_CONFIG.interactionRadius,
        promptAvailable: !entry.opened && entry.distance <= TREASURE_CONFIG.interactionRadius,
        promptText: !entry.opened && entry.distance <= TREASURE_CONFIG.interactionRadius ? '按 E 调查' : null,
        distance: round3(entry.distance),
        revealAmount: round3(entry.reveal),
        markerAmount: round3(entry.markAmount),
        lidOpenAmount: round3(entry.lidProgress),
        modelVisible: entry.model.visible,
        faintHintVisible: entry.faintHint.visible,
        markerVisible: entry.marker.visible,
        glowVisible: entry.glowRing.visible,
        beamVisible: entry.beam.visible,
        beamAmount: round3(entry.beamAmount),
        openBurstActive: entry.burstActive,
        openBurstProgress: entry.burstActive ? round3(clamp01(entry.burstElapsed / TREASURE_CONFIG.burstDuration)) : 0,
        screenBurstVisible: !!entry.domBurstVisible,
        opacity: entry.model.visible ? round3(entry.appliedOpacity) : 0,
        openedAt: entry.openedAt
      };
    }

    function readHintLevel(entry) {
      if (!entry.npcId || !npcInteraction || typeof npcInteraction.getHintLevel !== 'function') return 0;
      var level = Number(npcInteraction.getHintLevel(entry.npcId));
      if (!isFinite(level) || level < 0) return 0;
      return Math.floor(level);
    }

    function distanceToPlayer(entry) {
      if (!player || !player.position) return Infinity;
      var px = Number(player.position.x);
      var pz = Number(player.position.z);
      if (!isFinite(px) || !isFinite(pz)) return Infinity;
      return Math.hypot(entry.definition.x - px, entry.definition.z - pz);
    }

    function computeTargets(entry) {
      entry.hintLevel = readHintLevel(entry);
      entry.unlocked = entry.hintLevel >= TREASURE_CONFIG.unlockHintLevel;
      entry.distance = distanceToPlayer(entry);
      if (entry.opened) {
        entry.revealTarget = 1;
        entry.markTarget = 0;
        entry.beamTarget = 0;
      } else {
        var span = TREASURE_CONFIG.revealRadius - TREASURE_CONFIG.revealFullRadius;
        entry.revealTarget = clamp01((TREASURE_CONFIG.revealRadius - entry.distance) / span);
        var markerAllowed = entry.unlocked;
        if (markerAllowed && markerRequiresProximity(entry) && entry.distance > TREASURE_CONFIG.revealRadius) {
          markerAllowed = false;
        }
        entry.markTarget = markerAllowed ? 1 : 0;
        entry.beamTarget = Math.max(entry.revealTarget, entry.markTarget);
      }
      entry.root.userData.unlocked = entry.unlocked;
      entry.root.userData.opened = entry.opened;
    }

    function updateEntry(entry, deltaSeconds, elapsedSeconds) {
      computeTargets(entry);
      var dt = deltaSeconds > 0 ? deltaSeconds : 0;
      if (dt > 0) {
        var revealStep = 1 - Math.exp(-TREASURE_CONFIG.revealResponse * dt);
        entry.reveal += (entry.revealTarget - entry.reveal) * revealStep;
        if (Math.abs(entry.revealTarget - entry.reveal) < 0.0005) entry.reveal = entry.revealTarget;
        var markStep = 1 - Math.exp(-TREASURE_CONFIG.markResponse * dt);
        entry.markAmount += (entry.markTarget - entry.markAmount) * markStep;
        if (Math.abs(entry.markTarget - entry.markAmount) < 0.0005) entry.markAmount = entry.markTarget;
        var beamStep = 1 - Math.exp(-TREASURE_CONFIG.beamResponse * dt);
        entry.beamAmount += (entry.beamTarget - entry.beamAmount) * beamStep;
        if (Math.abs(entry.beamTarget - entry.beamAmount) < 0.0005) entry.beamAmount = entry.beamTarget;
        var lidStep = dt / TREASURE_CONFIG.lidOpenSeconds;
        if (entry.opened) entry.lidProgress = Math.min(1, entry.lidProgress + lidStep);
        else entry.lidProgress = Math.max(0, entry.lidProgress - lidStep);
      }
      updateOpenBurst(entry, dt);
      applyChestAppearance(entry, elapsedSeconds);
    }

    function update(deltaSeconds, elapsedSeconds) {
      if (disposed) return;
      var dt = isFinite(Number(deltaSeconds)) && Number(deltaSeconds) > 0 ? Number(deltaSeconds) : 0;
      if (isFinite(Number(elapsedSeconds))) lastElapsed = Number(elapsedSeconds);
      for (var ui = 0; ui < entries.length; ui++) updateEntry(entries[ui], dt, lastElapsed);
    }

    function getState(id) {
      var entry = byId[id];
      return entry ? snapshot(entry) : null;
    }

    function getStates() {
      var out = [];
      for (var si = 0; si < entries.length; si++) out.push(snapshot(entries[si]));
      return out;
    }

    function getNearestInteractable(x, z) {
      if (disposed) return null;
      var px = Number(x);
      var pz = Number(z);
      if (!isFinite(px) || !isFinite(pz)) {
        if (!player || !player.position) return null;
        px = Number(player.position.x);
        pz = Number(player.position.z);
      }
      if (!isFinite(px) || !isFinite(pz)) return null;
      var best = null;
      var bestDistance = Infinity;
      for (var ni = 0; ni < entries.length; ni++) {
        var entry = entries[ni];
        if (entry.opened) continue;
        var d = Math.hypot(entry.definition.x - px, entry.definition.z - pz);
        if (d <= TREASURE_CONFIG.interactionRadius && d < bestDistance) {
          best = entry;
          bestDistance = d;
        }
      }
      if (!best) return null;
      var state = snapshot(best);
      state.distance = round3(bestDistance);
      state.inInteractRange = true;
      state.promptAvailable = true;
      state.promptText = '按 E 调查';
      return state;
    }

    function getPromptState(x, z) {
      var chest = getNearestInteractable(x, z);
      if (!chest) return null;
      return { chestId: chest.id, name: chest.name, text: '按 E 调查', puzzleId: chest.puzzleId, distance: chest.distance };
    }

    function emit(type, detail) {
      var copy = listeners.slice();
      for (var li = 0; li < copy.length; li++) {
        try { copy[li](detail); } catch (error) {
          if (typeof console !== 'undefined' && console.error) console.error('[CampusTreasure] 监听器执行失败：', error);
        }
      }
    }

    function openChest(id, options) {
      if (disposed) return false;
      var entry = byId[id];
      if (!entry || entry.opened) return false;
      entry.opened = true;
      entry.openedAt = Date.now();
      entry.revealTarget = 1;
      entry.markTarget = 0;
      entry.beamTarget = 0;
      entry.beamAmount = 0;
      entry.beam.visible = false;
      entry.beamOuterMat.opacity = 0;
      entry.beamCoreMat.opacity = 0;
      entry.root.userData.opened = true;
      if (!options || options.restore !== true) startOpenBurst(entry);
      emit('opened', {
        type: 'opened',
        chest: snapshot(entry),
        openedCount: openCount(),
        total: entries.length
      });
      return true;
    }

    function markOpened(id, options) {
      return openChest(id, options);
    }

    function getProgress() {
      var fragments = [];
      for (var pi = 0; pi < entries.length; pi++) {
        var pe = entries[pi];
        if (pe.opened) fragments.push({ chestId: pe.id, fragmentId: pe.fragmentId, fragmentName: pe.fragmentName });
      }
      return { opened: fragments.length, total: entries.length, fragments: fragments };
    }

    function resetAll() {
      if (disposed) return false;
      for (var ri = 0; ri < entries.length; ri++) {
        var entry = entries[ri];
        entry.opened = false;
        entry.openedAt = null;
        entry.lidProgress = 0;
        entry.markAmount = 0;
        entry.beamAmount = 0;
        stopOpenBurst(entry);
        entry.root.userData.opened = false;
        entry.lidPivot.rotation.x = 0;
      }
      for (var rj = 0; rj < entries.length; rj++) {
        computeTargets(entries[rj]);
        entries[rj].reveal = entries[rj].revealTarget;
        entries[rj].markAmount = entries[rj].markTarget;
        entries[rj].beamAmount = 0;
        applyChestAppearance(entries[rj], lastElapsed);
      }
      emit('reset', { type: 'reset', openedCount: 0, total: entries.length });
      return true;
    }

    function subscribe(listener) {
      if (typeof listener !== 'function') throw new TypeError('subscribe(listener) 需要一个函数。');
      listeners.push(listener);
      return function unsubscribe() {
        var index = listeners.indexOf(listener);
        if (index !== -1) listeners.splice(index, 1);
      };
    }

    try {
      for (var ci = 0; ci < data.chests.length; ci++) {
        var definition = data.chests[ci];
        if (!definition || typeof definition.id !== 'string' || !definition.id) throw new Error('chests[' + ci + '] 缺少 id。');
        if (byId[definition.id]) throw new Error('chests 存在重复 id：' + definition.id);
        if (!isFinite(definition.x) || !isFinite(definition.z)) throw new Error('宝箱坐标无效：' + definition.id);
        var puzzle = puzzleByChest[definition.id] || null;
        var stage = stageByChest[definition.id] || null;
        var entry = createTreasureEntry(THREE, definition, ci, {
          locationName: locationNameById[definition.locationId] || '',
          puzzleId: puzzle ? puzzle.id : 'puzzle-' + definition.order,
          npcId: npcByChest[definition.id] || '',
          fragmentId: stage ? stage.fragmentId : 'fragment-' + definition.order,
          fragmentName: stage ? stage.fragmentName : '星图碎片'
        });
        entry.camera = context.camera;
        byId[entry.id] = entry;
        entries.push(entry);
        group.add(entry.root);
      }
      scene.add(group);
    } catch (error) {
      for (var di = 0; di < entries.length; di++) {
        var de = entries[di];
        if (de.root.parent) de.root.parent.remove(de.root);
      }
      throw error;
    }

    // Initial state: hidden chests, faint hints, no marker, closed lids.
    for (i = 0; i < entries.length; i++) {
      updateEntry(entries[i], 0, 0);
    }

    var api = {
      group: group,
      count: entries.length,
      interactionRadius: TREASURE_CONFIG.interactionRadius,
      interactRadius: TREASURE_CONFIG.interactionRadius,
      revealRadius: TREASURE_CONFIG.revealRadius,
      revealFullRadius: TREASURE_CONFIG.revealFullRadius,
      unlockHintLevel: TREASURE_CONFIG.unlockHintLevel,
      getById: function (id) { return byId[id] || null; },
      getState: getState,
      getStates: getStates,
      getNearestInteractable: getNearestInteractable,
      getPromptState: getPromptState,
      openChest: openChest,
      markOpened: markOpened,
      getProgress: getProgress,
      subscribe: subscribe,
      resetAll: resetAll,
      update: update,
      dispose: function () {
        if (disposed) return;
        disposed = true;
        listeners.length = 0;
        for (var ei = 0; ei < entries.length; ei++) {
          var entry = entries[ei];
          var geoms = new Set(entry.geometries);
          var mats = new Set(entry.materials);
          geoms.forEach(function (g) { if (g && typeof g.dispose === 'function') g.dispose(); });
          mats.forEach(function (m) { if (m && typeof m.dispose === 'function') m.dispose(); });
          if (entry.domBurst && entry.domBurst.parentNode) entry.domBurst.parentNode.removeChild(entry.domBurst);
        }
        var fxStyle = global.document && global.document.getElementById(CHEST_FX_STYLE_ID);
        if (fxStyle && fxStyle.parentNode) fxStyle.parentNode.removeChild(fxStyle);
        if (group.parent) group.parent.remove(group);
        entries.length = 0;
        Object.keys(byId).forEach(function (id) { delete byId[id]; });
      }
    };
    return api;
  }

  function createModule() {
    var system = null;
    return {
      init: function (context) {
        if (system) return;
        system = createTreasureSystem(context);
        context.treasures = system;
        context.treasure = system;
      },
      update: function (deltaSeconds, elapsedSeconds) {
        if (system) system.update(deltaSeconds, elapsedSeconds);
      },
      dispose: function (context) {
        if (!system) return;
        var disposing = system;
        system = null;
        if (context.treasures === disposing) context.treasures = null;
        if (context.treasure === disposing) context.treasure = null;
        disposing.dispose();
      }
    };
  }

  global.CampusTreasure = Object.freeze({
    createModule: createModule,
    TREASURE_CONFIG: TREASURE_CONFIG
  });

  // Loaded as a same-origin classic script by src/ui.js. Auto-mount on the existing
  // single rAF loop once the player, NPCs and NPC dialogue state are running.
  var autoMountTimer = 0;
  function stopAutoMountTimer() {
    if (autoMountTimer) {
      global.clearInterval(autoMountTimer);
      autoMountTimer = 0;
    }
  }
  function autoMountWhenReady() {
    var app = global.CampusGame;
    if (!app || typeof app.registerModule !== 'function' || typeof app.getModuleNames !== 'function' ||
        typeof app.isRunning !== 'function' || !app.isRunning()) return false;
    if (typeof app.isDisposed === 'function' && app.isDisposed()) return false;
    var names = app.getModuleNames();
    if (names.indexOf('treasure') !== -1) {
      stopAutoMountTimer();
      return true;
    }
    if (names.indexOf('player') === -1 || names.indexOf('npc') === -1 || names.indexOf('npcInteraction') === -1) return false;
    if (!app.context || !app.context.npcs || !app.context.npcInteraction) return false;
    try {
      app.registerModule('treasure', createModule());
      stopAutoMountTimer();
      console.info('[CampusTreasure] M3-1 已启动：5 个宝箱按坐标生成，靠近显现、二次 NPC 线索后标记。');
      return true;
    } catch (error) {
      stopAutoMountTimer();
      console.error('[CampusTreasure] 宝箱模块挂载失败：' + (error && error.message ? error.message : error), error);
      return true;
    }
  }

  if (typeof document !== 'undefined' && typeof global.setInterval === 'function') {
    autoMountTimer = global.setInterval(function () {
      var appState = document.documentElement ? document.documentElement.getAttribute('data-app-state') : '';
      if (appState === 'error' || appState === 'disposed') {
        stopAutoMountTimer();
        return;
      }
      autoMountWhenReady();
    }, 40);
    autoMountWhenReady();
  }
})(typeof window !== 'undefined' ? window : globalThis);
