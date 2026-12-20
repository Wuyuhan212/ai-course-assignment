/*
 * src/scene.js — M0-2 gray-box campus built from data/campus.js.
 *
 * Loaded as a classic script after lib/three.min.js (r128, global THREE).
 * Exposes window.CampusScaffold.createScene({ canvas }) for src/main.js.
 *
 * Rendering is entirely data-driven: window.CampusData (data/campus.js) supplies
 * the boundary, roads, plazas, buildings, waters, sports fields, NPC starts,
 * five named quest locations and the five fixed chest coordinates. There is
 * no runtime random placement for chests and no debug grid / axes helper.
 */
(function (global) {
  'use strict';

  var scriptEl = document.currentScript;
  var DATA_URL = scriptEl && scriptEl.src
    ? new URL('../data/campus.js', scriptEl.src).href
    : new URL('data/campus.js', document.baseURI).href;

  var STYLE = Object.freeze({
    skyTop: '#1d5b88',
    skyUpper: '#2f7fae',
    skyMid: '#67acd0',
    skyLower: '#acd7e6',
    skyHorizon: '#d3eaf0',
    fog: 0xa9d2da,
    fogNear: 900,
    fogFar: 2400,
    board: 0x18363a,
    boardInset: 0x2e585d,
    campusLand: 0x2a5140,
    road: 0x4a6165,
    plaza: 0x70766b,
    water: 0x245d73,
    trackOuter: 0x784c3d,
    trackInner: 0x355f4e,
    football: 0x396852,
    fieldLine: 0xa8b7a8,
    buildingTones: {
      teaching: 0x7d8784,
      library: 0x8a8c7f,
      sports: 0x6f838a,
      academic: 0x7c847b,
      dining: 0x8c806c,
      dorm: 0x837e6e,
      medical: 0x8d7e7c,
      default: 0x7b837f
    },
    sunLight: 0xfff0cf,
    ambientLight: 0xbcd9ef,
    hemisphereSky: 0xd7efff,
    hemisphereGround: 0x334b3e,
    chestBody: 0xb88a35,
    chestLid: 0xd9af58,
    chestTrim: 0x4e3a22,
    beacon: 0xffd76a,
    labelBackground: 'rgba(9, 24, 30, 0.82)',
    labelBorder: 'rgba(243, 222, 159, 0.5)',
    labelText: '#fff4d4'
  });

  /**
   * data/campus.js is a plain script that assigns global.CampusData.
   * It is loaded synchronously here because the scaffold is only allowed to
   * change src/scene.js and data/campus.js (index.html is unchanged and does
   * not contain a data script tag). If a future index includes the data script
   * itself, global.CampusData already exists and no request is made.
   */
  function loadCampusData() {
    if (global.CampusData) return global.CampusData;
    var xhr = new XMLHttpRequest();
    xhr.open('GET', DATA_URL, false);
    xhr.send(null);
    if (!(xhr.status >= 200 && xhr.status < 300) && xhr.status !== 0) {
      throw new Error('无法加载校园布局数据 data/campus.js（HTTP ' + xhr.status + '）。');
    }
    // eslint-disable-next-line no-new-func
    (new Function(xhr.responseText + '\n//# sourceURL=' + DATA_URL))();
    if (!global.CampusData) {
      throw new Error('data/campus.js 已加载，但没有导出 window.CampusData。');
    }
    return global.CampusData;
  }

  function makeSkyTexture(THREE) {
    var canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 512;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    var gradient = ctx.createLinearGradient(0, 0, 0, 512);
    gradient.addColorStop(0.0, STYLE.skyTop);
    gradient.addColorStop(0.08, STYLE.skyUpper);
    gradient.addColorStop(0.16, STYLE.skyMid);
    gradient.addColorStop(0.215, STYLE.skyLower);
    gradient.addColorStop(0.25, STYLE.skyHorizon);
    gradient.addColorStop(1.0, STYLE.skyHorizon);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 4, 512);
    var texture = new THREE.CanvasTexture(canvas);
    texture.name = 'SkyGradient';
    texture.encoding = THREE.sRGBEncoding;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.needsUpdate = true;
    return texture;
  }

  function makeLabelSprite(THREE, text, options) {
    options = options || {};
    var fontSize = 56;
    var padX = 26;
    var padY = 14;
    var font = '600 ' + fontSize + 'px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Segoe UI", sans-serif';
    var canvas = document.createElement('canvas');
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.font = font;
    var textWidth = ctx.measureText(text).width;
    var width = Math.max(96, Math.ceil(textWidth + padX * 2));
    var height = fontSize + padY * 2;
    canvas.width = width;
    canvas.height = height;
    ctx = canvas.getContext('2d');
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var r = height / 2;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(width - r, 0);
    ctx.quadraticCurveTo(width, 0, width, r);
    ctx.lineTo(width, height - r);
    ctx.quadraticCurveTo(width, height, width - r, height);
    ctx.lineTo(r, height);
    ctx.quadraticCurveTo(0, height, 0, height - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();
    ctx.fillStyle = options.background || STYLE.labelBackground;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = options.border || STYLE.labelBorder;
    ctx.stroke();
    ctx.fillStyle = options.color || STYLE.labelText;
    ctx.fillText(text, width / 2, height / 2 + 2);

    var texture = new THREE.CanvasTexture(canvas);
    texture.name = 'Label:' + text;
    texture.encoding = THREE.sRGBEncoding;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;

    var material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false
    });
    var sprite = new THREE.Sprite(material);
    sprite.name = 'Label:' + text;
    sprite.userData.aspect = width / height;
    return sprite;
  }

  function signedArea(points) {
    var area = 0;
    for (var i = 0; i < points.length; i++) {
      var j = (i + 1) % points.length;
      area += points[i][0] * points[j][1] - points[j][0] * points[i][1];
    }
    return area / 2;
  }

  function makeXZShapeGeometry(THREE, points) {
    // Build a shape in the local XY plane with y = -worldZ, then rotate -90°
    // around X so local (x, y) maps to world (x, z) with an upward normal.
    var local = points.map(function (p) { return [p[0], -p[1]]; });
    if (signedArea(local) < 0) local.reverse();
    var shape = new THREE.Shape();
    shape.moveTo(local[0][0], local[0][1]);
    for (var i = 1; i < local.length; i++) shape.lineTo(local[i][0], local[i][1]);
    shape.closePath();
    var geometry = new THREE.ShapeGeometry(shape);
    geometry.rotateX(-Math.PI / 2);
    return geometry;
  }

  function ellipsePoints(cx, cz, rx, rz, rotationY, segments) {
    var pts = [];
    var cos = Math.cos(rotationY || 0);
    var sin = Math.sin(rotationY || 0);
    for (var i = 0; i < segments; i++) {
      var a = (i / segments) * Math.PI * 2;
      var lx = rx * Math.cos(a);
      var lz = rz * Math.sin(a);
      pts.push([cx + lx * cos + lz * sin, cz - lx * sin + lz * cos]);
    }
    return pts;
  }

  function rectPoints(x, z, width, depth, rotationY) {
    var cos = Math.cos(rotationY || 0);
    var sin = Math.sin(rotationY || 0);
    var hw = width / 2;
    var hd = depth / 2;
    return [[hw, hd], [hw, -hd], [-hw, -hd], [-hw, hd]].map(function (p) {
      return [x + p[0] * cos + p[1] * sin, z - p[0] * sin + p[1] * cos];
    });
  }

  function polygonCentroid(points) {
    var cx = 0, cz = 0, a = 0;
    for (var i = 0; i < points.length; i++) {
      var j = (i + 1) % points.length;
      var cross = points[i][0] * points[j][1] - points[j][0] * points[i][1];
      a += cross;
      cx += (points[i][0] + points[j][0]) * cross;
      cz += (points[i][1] + points[j][1]) * cross;
    }
    if (Math.abs(a) < 1e-6) return { x: points[0][0], z: points[0][1] };
    return { x: cx / (3 * a), z: cz / (3 * a) };
  }

  function createScene(options) {
    var THREE = global.THREE;
    if (!THREE) throw new Error('Three.js 未加载：找不到全局 THREE，请检查 lib/three.min.js。');
    var canvas = options && options.canvas;
    if (!canvas || typeof canvas.getContext !== 'function') throw new Error('createScene 需要有效的 canvas 元素。');

    var data = loadCampusData();
    if (!data || !Array.isArray(data.buildings) || !Array.isArray(data.chests) || !Array.isArray(data.boundary)) {
      throw new Error('data/campus.js 数据格式无效：缺少 buildings / chests / boundary。');
    }
    if (data.chests.length !== 5) throw new Error('data/campus.js 必须提供 5 个固定宝箱坐标。');

    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch (error) {
      var webglError = new Error('WebGL 初始化失败：无法创建渲染上下文，请确认浏览器已启用 WebGL（硬件加速）。');
      webglError.cause = error;
      throw webglError;
    }

    renderer.setClearColor(0xd3eaf0, 1);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.autoClear = true;

    var scene = new THREE.Scene();
    scene.name = 'CampusGrayboxScene';
    var skyTexture = makeSkyTexture(THREE);
    scene.background = skyTexture || new THREE.Color(0x8ec8e3);
    scene.fog = new THREE.Fog(STYLE.fog, STYLE.fogNear, STYLE.fogFar);

    var center = {
      x: (data.bounds.minX + data.bounds.maxX) / 2,
      z: (data.bounds.minZ + data.bounds.maxZ) / 2
    };
    if (typeof center.x !== 'number' || typeof center.z !== 'number') throw new Error('data/campus.js 缺少 bounds。');

    // Overview camera: a three-quarter aerial view from the south-east that shows
    // the whole campus footprint and still leaves the gradient backdrop visible.
    var camera = new THREE.PerspectiveCamera(52, 1, 0.5, 2600);
    camera.name = 'CampusOverviewCamera';
    var CAMERA_RIG = { dx: 120, height: 195, dz: 210, targetY: 0 };
    camera.position.set(center.x + CAMERA_RIG.dx, CAMERA_RIG.height, center.z + CAMERA_RIG.dz);
    camera.lookAt(center.x, CAMERA_RIG.targetY, center.z);
    camera.userData.rig = CAMERA_RIG;

    // ---- Lighting: cool ambient + sky fill + warm directional sun with shadows ----
    var hemisphere = new THREE.HemisphereLight(STYLE.hemisphereSky, STYLE.hemisphereGround, 0.38);
    hemisphere.name = 'SkyFillLight';
    hemisphere.position.set(center.x, 240, center.z);
    scene.add(hemisphere);

    var ambient = new THREE.AmbientLight(STYLE.ambientLight, 0.22);
    ambient.name = 'AmbientFillLight';
    scene.add(ambient);

    var sun = new THREE.DirectionalLight(STYLE.sunLight, 1.15);
    sun.name = 'DirectionalSunLight';
    sun.position.set(center.x - 150, 190, center.z + 110);
    sun.target.position.set(center.x, 0, center.z);
    sun.target.name = 'DirectionalSunTarget';
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 650;
    sun.shadow.camera.left = -260;
    sun.shadow.camera.right = 260;
    sun.shadow.camera.top = 230;
    sun.shadow.camera.bottom = -230;
    sun.shadow.bias = -0.00035;
    if ('normalBias' in sun.shadow) sun.shadow.normalBias = 0.03;
    sun.shadow.camera.updateProjectionMatrix();
    scene.add(sun);
    scene.add(sun.target);

    // ---- A finite architectural-model board floating over the sky gradient + green campus land ----
    var boardMinX = data.bounds.minX - 22;
    var boardMaxX = data.bounds.maxX + 22;
    var boardMinZ = data.bounds.minZ - 26;
    var boardMaxZ = data.bounds.maxZ + 26;
    var boardWidth = boardMaxX - boardMinX;
    var boardDepth = boardMaxZ - boardMinZ;
    var boardCenterX = (boardMinX + boardMaxX) / 2;
    var boardCenterZ = (boardMinZ + boardMaxZ) / 2;
    var BOARD_THICKNESS = 9;
    var BOARD_TOP_Y = -0.24;
    var boardGeometry = new THREE.BoxGeometry(boardWidth, BOARD_THICKNESS, boardDepth);
    var boardMaterial = new THREE.MeshStandardMaterial({ color: STYLE.board, roughness: 0.92, metalness: 0 });
    var siteBoard = new THREE.Mesh(boardGeometry, boardMaterial);
    siteBoard.name = 'SiteBoard';
    siteBoard.position.set(boardCenterX, BOARD_TOP_Y - BOARD_THICKNESS / 2, boardCenterZ);
    siteBoard.castShadow = true;
    siteBoard.receiveShadow = true;
    scene.add(siteBoard);

    var insetGeometry = new THREE.PlaneGeometry(boardWidth - 7, boardDepth - 7, 1, 1);
    var insetMaterial = new THREE.MeshBasicMaterial({ color: STYLE.boardInset, transparent: true, opacity: 0.55, depthWrite: false });
    var boardInset = new THREE.Mesh(insetGeometry, insetMaterial);
    boardInset.name = 'SiteBoardInset';
    boardInset.rotation.x = -Math.PI / 2;
    boardInset.position.set(boardCenterX, BOARD_TOP_Y + 0.015, boardCenterZ);
    scene.add(boardInset);

    var campusLandMaterial = new THREE.MeshStandardMaterial({ color: STYLE.campusLand, roughness: 0.97, metalness: 0 });
    var campusLand = new THREE.Mesh(makeXZShapeGeometry(THREE, data.boundary), campusLandMaterial);
    campusLand.name = 'CampusLand';
    campusLand.position.y = 0;
    campusLand.receiveShadow = true;
    scene.add(campusLand);

    // ---- Waters ----
    var waterMaterial = new THREE.MeshStandardMaterial({ color: STYLE.water, roughness: 0.34, metalness: 0.08 });
    var waterGroup = new THREE.Group();
    waterGroup.name = 'WaterBodies';
    var waterLabels = [];
    data.waters.forEach(function (w) {
      var pts;
      var labelAt;
      if (w.shape === 'polygon') {
        pts = w.polygon;
        labelAt = polygonCentroid(w.polygon);
      } else {
        pts = ellipsePoints(w.x, w.z, w.rx, w.rz, w.rotationY || 0, 56);
        labelAt = { x: w.x, z: w.z };
      }
      var mesh = new THREE.Mesh(makeXZShapeGeometry(THREE, pts), waterMaterial);
      mesh.name = 'water:' + w.id;
      mesh.position.y = 0.02;
      mesh.receiveShadow = true;
      mesh.userData = { id: w.id, name: w.name, walkable: w.walkable };
      waterGroup.add(mesh);
      waterLabels.push({ text: w.name, x: labelAt.x, z: labelAt.z });
    });
    scene.add(waterGroup);

    // ---- Sports fields (ellipse tracks, rectangle pitch) ----
    var fieldGroup = new THREE.Group();
    fieldGroup.name = 'SportsFields';
    var trackOuterMaterial = new THREE.MeshStandardMaterial({ color: STYLE.trackOuter, roughness: 0.9, metalness: 0 });
    var trackInnerMaterial = new THREE.MeshStandardMaterial({ color: STYLE.trackInner, roughness: 0.95, metalness: 0 });
    var footballMaterial = new THREE.MeshStandardMaterial({ color: STYLE.football, roughness: 0.95, metalness: 0 });
    var fieldLineMaterial = new THREE.MeshStandardMaterial({ color: STYLE.fieldLine, roughness: 0.9, metalness: 0 });
    var fieldLabels = [];
    data.fields.forEach(function (f) {
      if (f.shape === 'ellipse') {
        var outer = new THREE.Mesh(makeXZShapeGeometry(THREE, ellipsePoints(f.x, f.z, f.rx, f.rz, f.rotationY || 0, 56)), trackOuterMaterial);
        outer.name = 'field:' + f.id + ':track';
        outer.position.y = 0.03;
        outer.receiveShadow = true;
        fieldGroup.add(outer);
        var inner = new THREE.Mesh(makeXZShapeGeometry(THREE, ellipsePoints(f.x, f.z, f.rx * 0.71, f.rz * 0.66, f.rotationY || 0, 56)), trackInnerMaterial);
        inner.name = 'field:' + f.id + ':infield';
        inner.position.y = 0.04;
        inner.receiveShadow = true;
        fieldGroup.add(inner);
      } else {
        var frame = new THREE.Mesh(makeXZShapeGeometry(THREE, rectPoints(f.x, f.z, f.width + 0.7, f.depth + 0.7, f.rotationY || 0)), fieldLineMaterial);
        frame.name = 'field:' + f.id + ':line';
        frame.position.y = 0.03;
        frame.receiveShadow = true;
        fieldGroup.add(frame);
        var pitch = new THREE.Mesh(makeXZShapeGeometry(THREE, rectPoints(f.x, f.z, f.width, f.depth, f.rotationY || 0)), footballMaterial);
        pitch.name = 'field:' + f.id + ':pitch';
        pitch.position.y = 0.04;
        pitch.receiveShadow = true;
        fieldGroup.add(pitch);
      }
      fieldLabels.push({ text: f.name, x: f.x, z: f.z });
    });
    scene.add(fieldGroup);

    // ---- Plazas ----
    var plazaGroup = new THREE.Group();
    plazaGroup.name = 'Plazas';
    var plazaMaterial = new THREE.MeshStandardMaterial({ color: STYLE.plaza, roughness: 0.95, metalness: 0 });
    data.plazas.forEach(function (p) {
      var pts = p.shape === 'circle'
        ? ellipsePoints(p.x, p.z, p.radius, p.radius, 0, 48)
        : rectPoints(p.x, p.z, p.width, p.depth, p.rotationY || 0);
      var mesh = new THREE.Mesh(makeXZShapeGeometry(THREE, pts), plazaMaterial);
      mesh.name = 'plaza:' + p.id;
      mesh.position.y = 0.06;
      mesh.receiveShadow = true;
      plazaGroup.add(mesh);
    });
    scene.add(plazaGroup);

    // ---- Roads: flat ribbon segments + round junction discs so bends stay continuous ----
    var roadGroup = new THREE.Group();
    roadGroup.name = 'RoadNetwork';
    var roadMaterial = new THREE.MeshStandardMaterial({ color: STYLE.road, roughness: 0.95, metalness: 0 });
    var roadSegmentCount = 0;
    data.roads.forEach(function (road) {
      var half = road.width / 2;
      for (var i = 0; i < road.points.length - 1; i++) {
        var a = road.points[i], b = road.points[i + 1];
        var dx = b[0] - a[0], dz = b[1] - a[1];
        var len = Math.hypot(dx, dz);
        if (len < 1e-6) continue;
        var nx = -dz / len, nz = dx / len;
        var pts = [
          [a[0] + nx * half, a[1] + nz * half],
          [b[0] + nx * half, b[1] + nz * half],
          [b[0] - nx * half, b[1] - nz * half],
          [a[0] - nx * half, a[1] - nz * half]
        ];
        var mesh = new THREE.Mesh(makeXZShapeGeometry(THREE, pts), roadMaterial);
        mesh.name = 'road:' + road.id + ':' + i;
        mesh.position.y = 0.045;
        mesh.receiveShadow = true;
        mesh.userData = { roadId: road.id, walkable: true };
        roadGroup.add(mesh);
        roadSegmentCount++;
      }
      for (var v = 0; v < road.points.length; v++) {
        var cap = new THREE.Mesh(makeXZShapeGeometry(THREE, ellipsePoints(road.points[v][0], road.points[v][1], half, half, 0, 20)), roadMaterial);
        cap.name = 'roadcap:' + road.id + ':' + v;
        cap.position.y = 0.046;
        cap.receiveShadow = true;
        roadGroup.add(cap);
      }
    });
    scene.add(roadGroup);

    // ---- Buildings: gray-box volumes resting exactly on the ground (bottom at y=0) ----
    var buildingGroup = new THREE.Group();
    buildingGroup.name = 'Buildings';
    var buildingMaterials = {};
    Object.keys(STYLE.buildingTones).forEach(function (category) {
      buildingMaterials[category] = new THREE.MeshStandardMaterial({ color: STYLE.buildingTones[category], roughness: 0.9, metalness: 0 });
    });
    var buildingMeshes = {};
    data.buildings.forEach(function (b) {
      var material = buildingMaterials[b.category] || buildingMaterials.default;
      var geometry = new THREE.BoxGeometry(b.width, b.height, b.depth);
      var mesh = new THREE.Mesh(geometry, material);
      mesh.name = 'building:' + b.id;
      mesh.position.set(b.x, b.height / 2, b.z);
      mesh.rotation.y = b.rotationY || 0;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { id: b.id, name: b.name, category: b.category, walkable: false };
      buildingGroup.add(mesh);
      buildingMeshes[b.id] = mesh;
    });
    scene.add(buildingGroup);

    // ---- Five fixed chest placeholders (coordinates read from data.chests; never generated at runtime) ----
    var chestGroup = new THREE.Group();
    chestGroup.name = 'ChestPlaceholders';
    var chestBodyMaterial = new THREE.MeshStandardMaterial({ color: STYLE.chestBody, roughness: 0.55, metalness: 0.18, emissive: 0x3a2400, emissiveIntensity: 0.35 });
    var chestLidMaterial = new THREE.MeshStandardMaterial({ color: STYLE.chestLid, roughness: 0.5, metalness: 0.22, emissive: 0x3a2400, emissiveIntensity: 0.28 });
    var chestTrimMaterial = new THREE.MeshStandardMaterial({ color: STYLE.chestTrim, roughness: 0.8, metalness: 0.1 });
    var beaconMaterial = new THREE.MeshStandardMaterial({ color: STYLE.beacon, roughness: 0.4, metalness: 0.1, emissive: 0x6a4a00, emissiveIntensity: 0.7 });
    var beaconRingMaterial = new THREE.MeshBasicMaterial({ color: 0xe8c366, transparent: true, opacity: 0.55, depthWrite: false });
    var chestBeacons = [];
    data.chests.forEach(function (c, index) {
      var root = new THREE.Group();
      root.name = 'ChestPlaceholder:' + c.id;
      root.position.set(c.x, 0.07, c.z);
      root.userData = { id: c.id, name: c.name, locationId: c.locationId, x: c.x, z: c.z };

      var body = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.55, 2.2), chestBodyMaterial);
      body.name = 'chest-body:' + c.id;
      body.position.y = 0.78;
      body.castShadow = true;
      body.receiveShadow = true;
      root.add(body);

      var lid = new THREE.Mesh(new THREE.BoxGeometry(3.18, 0.62, 2.34), chestLidMaterial);
      lid.name = 'chest-lid:' + c.id;
      lid.position.y = 1.86;
      lid.castShadow = true;
      root.add(lid);

      var lock = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.8, 0.18), chestTrimMaterial);
      lock.name = 'chest-lock:' + c.id;
      lock.position.set(0, 1.42, 1.17);
      root.add(lock);

      var ring = new THREE.Mesh(new THREE.RingGeometry(2.25, 2.62, 40), beaconRingMaterial);
      ring.name = 'chest-ring:' + c.id;
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      root.add(ring);

      var beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.72, 0), beaconMaterial);
      beacon.name = 'chest-beacon:' + c.id;
      beacon.position.y = 6.3;
      root.add(beacon);
      chestBeacons.push({ mesh: beacon, baseY: 6.3, phase: index * 1.2 });

      chestGroup.add(root);
    });
    scene.add(chestGroup);

    // ---- Labels for named landmarks / waters / fields + the five treasure spots ----
    var labelGroup = new THREE.Group();
    labelGroup.name = 'SceneLabels';
    function addLabel(text, x, y, z, height, options) {
      var sprite = makeLabelSprite(THREE, text, options);
      if (!sprite) return null;
      sprite.scale.set(height * sprite.userData.aspect, height, 1);
      sprite.position.set(x, y, z);
      labelGroup.add(sprite);
      return sprite;
    }
    var SHORT_BUILDING_LABELS = {
      'liyuan-dorm-a': '荔园A栋',
      'liyuan-dorm-b': '荔园B栋',
      'liyuan-dorm-c': '荔园C栋',
      'rongyuan-dorm': '榕园宿舍',
      'wu-shunde-center': '伍舜德学术交流中心'
    };
    data.buildings.forEach(function (b) {
      var text = SHORT_BUILDING_LABELS[b.id] || b.name;
      var h = b.category === 'dorm' ? 4.0 : 4.9;
      addLabel(text, b.x, b.height + 2.1, b.z, h);
    });
    waterLabels.forEach(function (w) { addLabel(w.text, w.x, 1.9, w.z, 4.2, { background: 'rgba(10, 38, 50, 0.78)', border: 'rgba(169, 219, 229, 0.48)' }); });
    fieldLabels.forEach(function (f) { addLabel(f.text, f.x, 1.7, f.z, 4.0, { background: 'rgba(22, 34, 26, 0.78)', border: 'rgba(197, 221, 186, 0.45)' }); });
    data.chests.forEach(function (c) { addLabel('宝箱 ' + c.order, c.x, 8.4, c.z, 4.2, { background: 'rgba(52, 34, 6, 0.86)', border: 'rgba(255, 211, 105, 0.8)', color: '#ffe9a6' }); });
    scene.add(labelGroup);

    // Small HUD hint update (index.html's title text itself is untouched).
    var eyebrow = document.querySelector('.scene-title__eyebrow');
    if (eyebrow && data.meta && data.meta.stage === 'M0-2') {
      eyebrow.textContent = '✦ M0-2 · 灰盒校园布局';
    }

    var disposed = false;

    function resize(width, height, pixelRatio) {
      if (disposed) return;
      var w = Math.max(1, Math.floor(width || 1));
      var h = Math.max(1, Math.floor(height || 1));
      var dpr = Math.max(0.5, Number(pixelRatio) || 1);
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);

      // Keep the whole campus width in view on narrow / portrait screens by
      // backing the overview camera away when aspect < 1.6 (16:10 reference).
      var aspect = w / h;
      var backoff = Math.max(1, 1.6 / Math.max(aspect, 0.25));
      camera.position.set(
        center.x + CAMERA_RIG.dx * backoff,
        CAMERA_RIG.height * (0.55 + 0.45 * backoff),
        center.z + CAMERA_RIG.dz * backoff
      );
      camera.lookAt(center.x, CAMERA_RIG.targetY, center.z);
      camera.aspect = aspect;
      camera.far = 2600 + 1200 * backoff;
      camera.updateProjectionMatrix();
    }

    function update(deltaSeconds, elapsedSeconds) {
      // Subtle idle motion on the chest beacon only; gameplay is not implemented here.
      for (var i = 0; i < chestBeacons.length; i++) {
        var b = chestBeacons[i];
        b.mesh.rotation.y += deltaSeconds * 0.9;
        b.mesh.position.y = b.baseY + Math.sin(elapsedSeconds * 2.2 + b.phase) * 0.28;
      }
    }

    function render() {
      if (disposed) return;
      renderer.render(scene, camera);
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      var geometries = new Set();
      var materials = new Set();
      var textures = new Set();
      scene.traverse(function (object) {
        if (object.geometry) geometries.add(object.geometry);
        if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach(function (m) { if (m) materials.add(m); });
      });
      materials.forEach(function (material) {
        if (material.map) textures.add(material.map);
        if (material.emissiveMap) textures.add(material.emissiveMap);
      });
      if (scene.background && scene.background.isTexture) textures.add(scene.background);
      textures.forEach(function (texture) { if (texture && typeof texture.dispose === 'function') texture.dispose(); });
      materials.forEach(function (material) { if (typeof material.dispose === 'function') material.dispose(); });
      geometries.forEach(function (geometry) { if (typeof geometry.dispose === 'function') geometry.dispose(); });
      while (scene.children.length > 0) scene.remove(scene.children[0]);
      renderer.dispose();
      if (typeof renderer.forceContextLoss === 'function') renderer.forceContextLoss();
    }

    return Object.freeze({
      renderer: renderer,
      scene: scene,
      camera: camera,
      lights: Object.freeze({ hemisphere: hemisphere, ambient: ambient, sun: sun }),
      helpers: Object.freeze({
        ground: campusLand,
        board: siteBoard,
        buildings: buildingGroup,
        roads: roadGroup,
        waters: waterGroup,
        fields: fieldGroup,
        plazas: plazaGroup,
        chests: chestGroup,
        labels: labelGroup
      }),
      data: data,
      style: STYLE,
      skyTexture: skyTexture,
      buildingMeshes: Object.freeze(buildingMeshes),
      roadSegmentCount: roadSegmentCount,
      resize: resize,
      update: update,
      render: render,
      dispose: dispose
    });
  }

  global.CampusScaffold = Object.freeze({
    createScene: createScene,
    STYLE: STYLE
  });
})(window);
