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
    water: 0x2f7fa8,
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
      depthTest: options.depthTest === true,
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

  function makeXZShapeGeometry(THREE, points, holes) {
    // Build a shape in the local XY plane with y = -worldZ, then rotate -90°
    // around X so local (x, y) maps to world (x, z) with an upward normal.
    var local = points.map(function (p) { return [p[0], -p[1]]; });
    if (signedArea(local) < 0) local.reverse();
    var shape = new THREE.Shape();
    shape.moveTo(local[0][0], local[0][1]);
    for (var i = 1; i < local.length; i++) shape.lineTo(local[i][0], local[i][1]);
    shape.closePath();
    if (holes && holes.length) {
      for (var h = 0; h < holes.length; h++) {
        var holePoints = holes[h];
        if (!holePoints || holePoints.length < 3) continue;
        var hole = new THREE.Path();
        var localHole = holePoints.map(function (p) { return [p[0], -p[1]]; });
        hole.moveTo(localHole[0][0], localHole[0][1]);
        for (var j = 1; j < localHole.length; j++) hole.lineTo(localHole[j][0], localHole[j][1]);
        hole.closePath();
        shape.holes.push(hole);
      }
    }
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

  // ---- M4-3: procedural low-poly building facades (CanvasTexture + geometry only) ----
  // The reference photos live in refs/ for development only and are NEVER loaded
  // at runtime. Each building box keeps its original data position, size and
  // rotation; only its six box faces receive generated facade/roof materials.
  var BUILDING_DESIGNS = {
    'teaching-main': 'teaching',
    library: 'library',
    gymnasium: 'gym',
    'swimming-hall': 'swim',
    chemistry: 'math',
    'suijue-restaurant': 'dining',
    hospital: 'hospital',
    'liyuan-dorm-a': 'dorm',
    'liyuan-dorm-b': 'dorm',
    'liyuan-dorm-c': 'dorm',
    'rongyuan-dorm': 'dorm',
    'wu-shunde-center': 'exchange'
  };
  // Entrance side per building. Every chosen face is a long horizontal side
  // (width/depth decides +/-x or +/-z). Of the two long faces, the one nearest
  // the football-field central axis is used, unless it is unreachable, faces
  // water, or is a cramped alley; then the other long face wins. Never use a
  // short end wall.
  var BUILDING_PRIMARY_FACES = {
    'teaching-main': '-z',       // 长边；+z 长边临隐湖，故用另一条长边
    library: '-z',               // 长边；+z 长边临慧池，故用北侧长边
    gymnasium: '+x',             // d>w，长边；东长边朝足球场
    'swimming-hall': '-x',       // d>w，长边；西长边朝林荫路与开阔空地，避开东侧 2.6m 夹缝
    chemistry: '-z',             // 长边；北长边朝足球场
    'suijue-restaurant': '-z',   // 长边；北长边朝足球场
    hospital: '+z',              // 长边；南长边朝足球场
    'liyuan-dorm-a': '+z',       // 长边；南长边朝足球场
    'liyuan-dorm-b': '+z',       // 长边；南长边朝足球场
    'liyuan-dorm-c': '+z',       // 长边；南长边朝足球场
    'rongyuan-dorm': '+z',       // 长边；南长边朝足球场
    'wu-shunde-center': '-z'     // 长边；北长边朝足球场（东侧为环湖路短边）
  };

  function fillRect(ctx, x, y, w, h, color) {
    if (w <= 0 || h <= 0) return;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }

  function makeRngFromText(text) {
    var seed = 2166136261;
    var i;
    for (i = 0; i < text.length; i++) {
      seed ^= text.charCodeAt(i);
      seed = Math.imul(seed, 16777619);
    }
    seed = seed >>> 0;
    return function () {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  function paintGlass(ctx, x, y, w, h, cols, rows, options) {
    options = options || {};
    if (w <= 0 || h <= 0) return;
    var frame = options.frame || '#e8e4d8';
    var pad = Math.max(1, Math.min(w, h) * 0.06);
    fillRect(ctx, x, y, w, h, frame);
    var gx = x + pad;
    var gy = y + pad;
    var gw = Math.max(1, w - pad * 2);
    var gh = Math.max(1, h - pad * 2);
    var gradient = ctx.createLinearGradient(0, gy, 0, gy + gh);
    gradient.addColorStop(0, options.top || '#b6d9e4');
    gradient.addColorStop(0.48, options.mid || '#5c8da2');
    gradient.addColorStop(1, options.bottom || '#2a4b5c');
    ctx.fillStyle = gradient;
    ctx.fillRect(gx, gy, gw, gh);
    ctx.strokeStyle = options.mullion || 'rgba(22, 38, 48, 0.58)';
    ctx.lineWidth = Math.max(1, Math.min(w, h) * 0.018);
    var columnCount = Math.max(1, cols || 1);
    var rowCount = Math.max(1, rows || 1);
    var c, r, xc, yr;
    for (c = 1; c < columnCount; c++) {
      xc = gx + (gw * c) / columnCount;
      ctx.beginPath();
      ctx.moveTo(xc, gy);
      ctx.lineTo(xc, gy + gh);
      ctx.stroke();
    }
    for (r = 1; r < rowCount; r++) {
      yr = gy + (gh * r) / rowCount;
      ctx.beginPath();
      ctx.moveTo(gx, yr);
      ctx.lineTo(gx + gw, yr);
      ctx.stroke();
    }
    var shine = ctx.createLinearGradient(0, gy, 0, gy + gh * 0.4);
    shine.addColorStop(0, 'rgba(255, 255, 255, 0.26)');
    shine.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = shine;
    ctx.fillRect(gx, gy, gw, gh * 0.4);
  }

  function paintWindowRow(ctx, x, y, w, h, count, options) {
    count = Math.max(1, count || 1);
    var gap = Math.min((w / count) * 0.28, h * 0.5);
    var ww = (w - gap * (count - 1)) / count;
    var i;
    for (i = 0; i < count; i++) {
      paintGlass(ctx, x + i * (ww + gap), y, ww, h, 1, 1, options);
    }
  }

  function getDoorFraction(faceWidthMeters, doorMeters) {
    var fraction = (doorMeters || 2.6) / Math.max(1, faceWidthMeters);
    return Math.max(0.04, Math.min(0.28, fraction));
  }

  function paintTeachingFacade(ctx, w, h, o) {
    fillRect(ctx, 0, 0, w, h, '#d8d0bc');
    // Subtle panel joints.
    var jointStep = Math.max(18, w / 24);
    for (var j = 0; j < w; j += jointStep) {
      fillRect(ctx, j, h * 0.12, Math.max(1, w * 0.0018), h * 0.8, 'rgba(120, 112, 96, 0.18)');
    }
    fillRect(ctx, 0, h * 0.93, w, h * 0.07, '#b7b0a0');
    fillRect(ctx, 0, 0, w, h * 0.07, '#9c988d');
    fillRect(ctx, 0, h * 0.07, w, h * 0.02, '#c8c2b4');
    // Four ribbon-window floors.
    var floors = 4;
    var top = h * 0.13;
    var bottom = h * 0.9;
    var fh = (bottom - top) / floors;
    var cols = Math.max(8, Math.round(o.widthMeters / 2.4));
    var f;
    for (f = 0; f < floors; f++) {
      var y = top + f * fh + fh * 0.14;
      paintGlass(ctx, w * 0.035, y, w * 0.93, fh * 0.58, cols, 1, {
        frame: '#f2ecdf',
        top: '#b6d8e4',
        mid: '#5c8a9e',
        bottom: '#2f5264',
        mullion: 'rgba(45, 64, 72, 0.62)'
      });
      fillRect(ctx, w * 0.035, y + fh * 0.62, w * 0.93, Math.max(1.5, h * 0.022), 'rgba(255, 255, 255, 0.42)');
    }
    var piers = Math.max(4, Math.round(o.widthMeters / 7.2));
    var p;
    for (p = 1; p < piers; p++) {
      fillRect(ctx, (w * p) / piers - Math.max(1, w * 0.004), h * 0.1, Math.max(1.5, w * 0.008), h * 0.84, 'rgba(248, 243, 232, 0.7)');
    }
    // Large colour accents along the long teaching-building facade.
    if (o.widthMeters >= 24) {
      var colors = ['#c64c3b', '#2f6fa9', '#dfb33a', '#dd7f31', '#c64c3b'];
      var centers = [0.11, 0.3, 0.5, 0.7, 0.89];
      var k;
      for (k = 0; k < centers.length; k++) {
        var bw = w * 0.065;
        var bx = w * centers[k] - bw / 2;
        var by = h * 0.105;
        var bh = h * 0.76;
        fillRect(ctx, bx, by, bw, bh, colors[k]);
        fillRect(ctx, bx + bw * 0.17, by + bh * 0.08, bw * 0.66, bh * 0.84, 'rgba(255, 255, 255, 0.16)');
        var slot;
        for (slot = 0; slot < 3; slot++) {
          fillRect(ctx, bx + bw * 0.24, by + bh * (0.31 + slot * 0.16), bw * 0.52, Math.max(1.5, bh * 0.035), 'rgba(255, 255, 255, 0.62)');
        }
      }
    }
    if (o.primary) {
      var doorFraction = getDoorFraction(o.widthMeters, 3.0);
      var doorW = w * doorFraction;
      var doorX = (w - doorW) / 2;
      var portalPad = Math.min(w * 0.02, doorW * 0.35);
      var canopyPad = Math.min(w * 0.04, doorW * 0.6);
      var stepPad = Math.min(w * 0.06, doorW * 0.7);
      fillRect(ctx, doorX - portalPad, h * 0.775, doorW + portalPad * 2, h * 0.205, '#f0eadc');
      paintGlass(ctx, doorX, h * 0.80, doorW, h * 0.17, 2, 2, {
        frame: '#f7f2e7', top: '#a9ceda', mid: '#446f83', bottom: '#203d4c'
      });
      fillRect(ctx, doorX - canopyPad, h * 0.745, doorW + canopyPad * 2, h * 0.035, '#938c7f');
      fillRect(ctx, doorX - stepPad, h * 0.97, doorW + stepPad * 2, h * 0.018, '#c7bfac');
    }
  }

  function paintLibraryFacade(ctx, w, h, o) {
    fillRect(ctx, 0, 0, w, h, '#e7e2d2');
    fillRect(ctx, 0, 0, w * 0.045, h, '#f4f0e4');
    fillRect(ctx, w * 0.955, 0, w * 0.045, h, '#f4f0e4');
    fillRect(ctx, 0, h * 0.865, w, h * 0.135, '#cdc5b1');
    fillRect(ctx, 0, 0, w, h * 0.075, '#d9cfba');
    fillRect(ctx, 0, h * 0.075, w, h * 0.02, '#c6753a');
    var floors = 5;
    var top = h * 0.13;
    var bottom = h * 0.84;
    var fh = (bottom - top) / floors;
    var bays = Math.max(6, Math.round(o.widthMeters / 1.7));
    var f;
    for (f = 0; f < floors; f++) {
      var y = top + f * fh + fh * 0.08;
      paintGlass(ctx, w * 0.06, y, w * 0.88, fh * 0.62, bays, 1, {
        frame: '#f1ecdf',
        top: '#aed6cf',
        mid: '#3b7b72',
        bottom: '#1c4a50',
        mullion: 'rgba(22, 62, 62, 0.6)'
      });
      fillRect(ctx, w * 0.05, y + fh * 0.66, w * 0.9, Math.max(2, h * 0.03), '#d88943');
      fillRect(ctx, w * 0.05, y + fh * 0.68, w * 0.9, Math.max(1, h * 0.009), 'rgba(255, 255, 255, 0.5)');
    }
    var b;
    for (b = 1; b < bays; b++) {
      fillRect(ctx, w * 0.06 + (w * 0.88 * b) / bays - Math.max(1, w * 0.003), top, Math.max(1.5, w * 0.006), bottom - top, '#f1ecdf');
    }
    if (o.primary) {
      var doorFraction = getDoorFraction(o.widthMeters, 2.6);
      var doorW = w * doorFraction;
      var doorX = (w - doorW) / 2;
      fillRect(ctx, doorX - w * 0.02, h * 0.76, doorW + w * 0.04, h * 0.24, '#f2ede0');
      paintGlass(ctx, doorX, h * 0.79, doorW, h * 0.19, 2, 3, {
        frame: '#fbf7ee', top: '#b8dae2', mid: '#4b788b', bottom: '#233f4d'
      });
      fillRect(ctx, doorX - w * 0.04, h * 0.725, doorW + w * 0.08, h * 0.035, '#d88943');
      fillRect(ctx, doorX - w * 0.05, h * 0.975, doorW + w * 0.1, h * 0.018, '#b9b19f');
    }
  }

  function paintGymFacade(ctx, w, h, o) {
    fillRect(ctx, 0, 0, w, h, '#c9ced1');
    var step = Math.max(2, w / 90);
    var x;
    for (x = 0; x < w; x += step) {
      fillRect(ctx, x, 0, Math.max(1, step * 0.45), h, 'rgba(120, 133, 140, 0.2)');
    }
    // Curved blue roof silhouette.
    var roofEdge = h * 0.31;
    var roofCrest = h * 0.055;
    ctx.beginPath();
    ctx.moveTo(0, roofEdge);
    ctx.bezierCurveTo(w * 0.17, roofCrest, w * 0.83, roofCrest, w, roofEdge);
    ctx.lineTo(w, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    var roofGradient = ctx.createLinearGradient(0, 0, 0, roofEdge);
    roofGradient.addColorStop(0, '#a9d7ec');
    roofGradient.addColorStop(0.55, '#6cb0d5');
    roofGradient.addColorStop(1, '#3d7da6');
    ctx.fillStyle = roofGradient;
    ctx.fill();
    ctx.strokeStyle = 'rgba(43, 91, 122, 0.78)';
    ctx.lineWidth = Math.max(2, h * 0.018);
    ctx.stroke();
    fillRect(ctx, 0, roofEdge - Math.max(1, h * 0.008), w, Math.max(2, h * 0.022), 'rgba(48, 92, 118, 0.35)');
    if (o.widthMeters >= 16) {
      var gx = w * 0.265;
      var gw = w * 0.47;
      var gy = h * 0.35;
      var gh = h * 0.37;
      paintGlass(ctx, gx, gy, gw, gh, 12, 4, {
        frame: '#d7dee1',
        top: '#b2d8e8',
        mid: '#487990',
        bottom: '#1d3a4c',
        mullion: 'rgba(18, 34, 44, 0.72)'
      });
      if (o.primary) {
        var ringR = Math.min(gw, gh) * 0.06;
        var ringCx = gx + gw * 0.5;
        var ringCy = gy + gh * 0.43;
        var ringColors = ['#2c70b5', '#e4b63a', '#343433', '#3f9a5c', '#c8433b'];
        var ringOffsets = [[-2, -0.35], [0, -0.35], [2, -0.35], [-1, 0.65], [1, 0.65]];
        var i;
        for (i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.arc(ringCx + ringOffsets[i][0] * ringR * 1.7, ringCy + ringOffsets[i][1] * ringR * 1.5, ringR, 0, Math.PI * 2);
          ctx.strokeStyle = ringColors[i];
          ctx.lineWidth = Math.max(2, ringR * 0.34);
          ctx.stroke();
        }
        var doorFraction = getDoorFraction(o.widthMeters, 3.2);
        var doorW = w * doorFraction;
        var doorX = (w - doorW) / 2;
        paintGlass(ctx, doorX, h * 0.76, doorW, h * 0.2, 4, 1, {
          frame: '#d9e0e2', top: '#a3ccdd', mid: '#3c667d', bottom: '#1c3444'
        });
        fillRect(ctx, doorX - w * 0.01, h * 0.955, doorW + w * 0.02, h * 0.03, '#b7c0c4');
        fillRect(ctx, doorX - w * 0.02, h * 0.985, doorW + w * 0.04, h * 0.015, '#aab3b7');
        fillRect(ctx, doorX - w * 0.025, h * 0.715, doorW + w * 0.05, h * 0.045, '#e2e7e8');
      }
    }
    var pylons = [0.04, 0.96];
    for (var p = 0; p < pylons.length; p++) {
      var pw = Math.max(2, w * 0.018);
      fillRect(ctx, w * pylons[p] - pw / 2, h * 0.44, pw, h * 0.5, '#c9433c');
      fillRect(ctx, w * pylons[p] - pw / 4, h * 0.42, pw / 2, h * 0.04, '#e2b04a');
    }
    var ribs = Math.max(6, Math.round(o.widthMeters / 2.5));
    for (var r = 0; r <= ribs; r++) {
      var rx = (w * r) / ribs;
      fillRect(ctx, rx, 0, Math.max(1, w * 0.004), roofEdge * 0.92, 'rgba(54, 104, 136, 0.24)');
    }
    fillRect(ctx, 0, h * 0.965, w, h * 0.035, '#9ca4a8');
  }

  function paintSwimFacade(ctx, w, h, o) {
    fillRect(ctx, 0, 0, w, h, '#dbe5e8');
    var step = Math.max(2, w / 70);
    var x;
    for (x = 0; x < w; x += step) {
      fillRect(ctx, x, 0, Math.max(1, step * 0.45), h, 'rgba(120, 140, 148, 0.16)');
    }
    var roofEdge = h * 0.27;
    var roofCrest = h * 0.06;
    ctx.beginPath();
    ctx.moveTo(0, roofEdge);
    ctx.bezierCurveTo(w * 0.2, roofCrest, w * 0.8, roofCrest, w, roofEdge);
    ctx.lineTo(w, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    var grad = ctx.createLinearGradient(0, 0, 0, roofEdge);
    grad.addColorStop(0, '#b3deef');
    grad.addColorStop(0.55, '#6eb6d8');
    grad.addColorStop(1, '#3e82ab');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(43, 91, 122, 0.75)';
    ctx.lineWidth = Math.max(2, h * 0.018);
    ctx.stroke();
    paintGlass(ctx, w * 0.09, h * 0.34, w * 0.82, h * 0.42, Math.max(7, Math.round(o.widthMeters / 1.1)), 1, {
      frame: '#e1e9ec', top: '#c3e2ee', mid: '#4f8ca8', bottom: '#234b60', mullion: 'rgba(20, 44, 58, 0.7)'
    });
    ctx.strokeStyle = 'rgba(230, 250, 255, 0.65)';
    ctx.lineWidth = Math.max(1.5, h * 0.012);
    ctx.beginPath();
    var waveY = h * 0.62;
    var wi;
    for (wi = 0; wi <= 40; wi++) {
      var wx = w * 0.09 + (w * 0.82 * wi) / 40;
      var wy = waveY + Math.sin(wi * 0.9) * h * 0.025;
      if (wi === 0) ctx.moveTo(wx, wy);
      else ctx.lineTo(wx, wy);
    }
    ctx.stroke();
    if (o.primary) {
      var doorFraction = getDoorFraction(o.widthMeters, 2.6);
      var doorW = w * doorFraction;
      var doorX = (w - doorW) / 2;
      fillRect(ctx, doorX - w * 0.02, h * 0.75, doorW + w * 0.04, h * 0.22, '#eef4f6');
      paintGlass(ctx, doorX, h * 0.78, doorW, h * 0.19, 3, 2, {
        frame: '#f7fbfc', top: '#b9dce8', mid: '#4a8199', bottom: '#203f50'
      });
      fillRect(ctx, doorX - w * 0.04, h * 0.715, doorW + w * 0.08, h * 0.035, '#7eb0c8');
      fillRect(ctx, doorX - w * 0.05, h * 0.97, doorW + w * 0.1, h * 0.018, '#b7c8cf');
    }
    fillRect(ctx, 0, h * 0.965, w, h * 0.035, '#8eacb9');
  }

  function paintMathFacade(ctx, w, h, o) {
    fillRect(ctx, 0, 0, w, h, '#e9dfc8');
    // Red-brick upper storeys.
    fillRect(ctx, 0, h * 0.11, w, h * 0.58, '#a84433');
    var courseY;
    for (courseY = h * 0.11; courseY < h * 0.69; courseY += Math.max(5, h * 0.028)) {
      fillRect(ctx, 0, courseY, w, Math.max(1, h * 0.006), 'rgba(70, 28, 22, 0.15)');
    }
    // Tall upper windows with cream piers.
    var bays = Math.max(6, Math.round(o.widthMeters / 1.8));
    var b;
    for (b = 0; b < bays; b++) {
      var bayX = w * 0.07 + (w * 0.86 * b) / bays;
      var bayW = (w * 0.86) / bays;
      paintGlass(ctx, bayX + bayW * 0.2, h * 0.16, bayW * 0.6, h * 0.43, 1, 2, {
        frame: '#efe5d0', top: '#9ec8d8', mid: '#3f6d83', bottom: '#1f3a4a', mullion: 'rgba(25, 40, 50, 0.62)'
      });
      if (b < bays - 1) {
        fillRect(ctx, bayX + bayW * 0.88, h * 0.13, Math.max(1.5, bayW * 0.12), h * 0.5, '#f0e6d3');
      }
    }
    // Ground-floor arched windows in the cream stone base (kept above the
    // pavement so they read as windows, not doors).
    var arches = Math.max(5, Math.round(o.widthMeters / 2.4));
    var ay = h * 0.73;
    var ah = h * 0.19;
    var a;
    for (a = 0; a < arches; a++) {
      var aw = (w * 0.74) / arches;
      var ax = w * 0.13 + aw * a + aw * 0.16;
      var innerW = aw * 0.68;
      ctx.beginPath();
      ctx.moveTo(ax, ay + ah);
      ctx.lineTo(ax, ay);
      ctx.arc(ax + innerW / 2, ay, innerW / 2, Math.PI, 0);
      ctx.lineTo(ax + innerW, ay + ah);
      ctx.closePath();
      ctx.fillStyle = '#3e5d6d';
      ctx.fill();
      ctx.strokeStyle = '#f0e6d2';
      ctx.lineWidth = Math.max(1, h * 0.012);
      ctx.stroke();
      fillRect(ctx, ax - w * 0.005, ay + ah, innerW + w * 0.01, Math.max(1.5, h * 0.012), '#c8bca6');
    }
    // White cornice and green roof.
    fillRect(ctx, 0, h * 0.68, w, h * 0.03, '#f1e7d3');
    fillRect(ctx, 0, 0, w, h * 0.09, '#3f6d54');
    fillRect(ctx, 0, h * 0.09, w, h * 0.022, '#e9dfc7');
    ctx.strokeStyle = 'rgba(20, 48, 34, 0.22)';
    ctx.lineWidth = Math.max(1, h * 0.006);
    var tileY;
    for (tileY = h * 0.015; tileY < h * 0.09; tileY += h * 0.025) {
      ctx.beginPath();
      ctx.moveTo(0, tileY);
      ctx.lineTo(w, tileY);
      ctx.stroke();
    }
    fillRect(ctx, 0, h * 0.07, w * 0.035, h * 0.035, '#f1e7d3');
    fillRect(ctx, w * 0.965, h * 0.07, w * 0.035, h * 0.035, '#f1e7d3');
    // Central portico on the primary (accessible) facade; the building name
    // lives on its floating world label, not on the wall.
    if (o.primary) {
      var pw = w * Math.max(0.28, Math.min(0.42, 3.2 / o.widthMeters));
      var px = (w - pw) / 2;
      fillRect(ctx, px - Math.max(2, w * 0.008), h * 0.17, pw + Math.max(4, w * 0.016), h * 0.83, '#f0e6d2');
      var col;
      for (col = 0; col < 4; col++) {
        fillRect(ctx, px + pw * (0.045 + col * 0.27), h * 0.27, pw * 0.06, h * 0.68, '#f7f1e2');
        fillRect(ctx, px + pw * (0.035 + col * 0.27), h * 0.26, pw * 0.08, h * 0.028, '#fff8ea');
      }
      paintGlass(ctx, px + pw * 0.2, h * 0.31, pw * 0.6, h * 0.52, 4, 4, {
        frame: '#e7e0d0', top: '#a9cedc', mid: '#3e6a80', bottom: '#1e3a4a'
      });
      fillRect(ctx, px - Math.max(3, w * 0.012), h * 0.17, pw + Math.max(6, w * 0.024), h * 0.09, '#f1e7d4');
      var doorW = Math.min(pw * 0.5, w * 0.22);
      var doorX = (w - doorW) / 2;
      fillRect(ctx, doorX, h * 0.84, doorW, h * 0.14, '#382a25');
      fillRect(ctx, doorX + doorW * 0.12, h * 0.86, doorW * 0.76, h * 0.12, '#53788a');
      fillRect(ctx, doorX - w * 0.01, h * 0.98, doorW + w * 0.02, h * 0.015, '#b9ad96');
    }
    fillRect(ctx, 0, h * 0.975, w, h * 0.025, '#c9bda5');
  }

  function paintDiningFacade(ctx, w, h, o) {
    fillRect(ctx, 0, 0, w, h, '#b24535');
    var y;
    for (y = 0; y < h * 0.62; y += Math.max(5, h * 0.035)) {
      fillRect(ctx, 0, y, w, Math.max(1, h * 0.005), 'rgba(80, 28, 22, 0.13)');
    }
    fillRect(ctx, 0, h * 0.66, w, h * 0.34, '#ece2cd');
    fillRect(ctx, 0, h * 0.62, w, h * 0.04, '#f1e9d8');
    var bays = Math.max(7, Math.round(o.widthMeters / 1.6));
    var r;
    for (r = 0; r < 2; r++) {
      var wy = h * (0.12 + r * 0.25);
      paintWindowRow(ctx, w * 0.06, wy, w * 0.88, h * 0.16, bays, {
        frame: '#f0e7d5', top: '#b2d5e2', mid: '#4e7b90', bottom: '#244152'
      });
    }
    var p;
    for (p = 1; p < 5; p++) {
      fillRect(ctx, (w * p) / 5 - Math.max(1, w * 0.004), 0, Math.max(2, w * 0.008), h * 0.62, '#efe5d1');
    }
    var arches = Math.max(4, Math.round(o.widthMeters / 4));
    var a;
    for (a = 0; a < arches; a++) {
      var aw = (w * 0.86) / arches;
      var ax = w * 0.07 + aw * a + aw * 0.2;
      var innerW = aw * 0.6;
      ctx.beginPath();
      ctx.moveTo(ax, h * 0.92);
      ctx.lineTo(ax, h * 0.82);
      ctx.arc(ax + innerW / 2, h * 0.82, innerW / 2, Math.PI, 0);
      ctx.lineTo(ax + innerW, h * 0.92);
      ctx.closePath();
      ctx.fillStyle = '#3f5867';
      ctx.fill();
      ctx.strokeStyle = '#d8ccb5';
      ctx.lineWidth = Math.max(1.5, h * 0.014);
      ctx.stroke();
      fillRect(ctx, ax - w * 0.005, h * 0.925, innerW + w * 0.01, Math.max(1.5, h * 0.012), '#c8bca6');
    }
    if (o.primary) {
      // Blank marquee/awning fascia; the building name stays on the floating label.
      fillRect(ctx, w * 0.34, h * 0.615, w * 0.32, h * 0.09, '#7f2b22');
      fillRect(ctx, w * 0.36, h * 0.635, w * 0.28, h * 0.04, 'rgba(255, 255, 255, 0.14)');
      var doorFraction = getDoorFraction(o.widthMeters, 2.6);
      var doorW = w * doorFraction;
      var doorX = (w - doorW) / 2;
      fillRect(ctx, doorX - w * 0.02, h * 0.82, doorW + w * 0.04, h * 0.16, '#e8dcc6');
      fillRect(ctx, doorX, h * 0.84, doorW, h * 0.14, '#3a2c27');
      fillRect(ctx, doorX + doorW * 0.14, h * 0.86, doorW * 0.72, h * 0.12, '#567b8b');
      fillRect(ctx, doorX - w * 0.04, h * 0.795, doorW + w * 0.08, h * 0.035, '#7f2b22');
      fillRect(ctx, doorX - w * 0.05, h * 0.975, doorW + w * 0.1, h * 0.018, '#cbbfa9');
    }
    fillRect(ctx, 0, 0, w, h * 0.06, '#efe6d4');
    fillRect(ctx, 0, h * 0.06, w, h * 0.012, 'rgba(86, 52, 42, 0.35)');
  }

  function paintHospitalFacade(ctx, w, h, o) {
    fillRect(ctx, 0, 0, w, h, '#e9eef1');
    fillRect(ctx, 0, h * 0.86, w, h * 0.14, '#d8dfe3');
    fillRect(ctx, 0, 0, w, h * 0.07, '#c7d0d5');
    var wingW = w * 0.33;
    var rows = 2;
    var r;
    for (r = 0; r < rows; r++) {
      var wy = h * (0.17 + r * 0.28);
      paintGlass(ctx, w * 0.04, wy, wingW, h * 0.18, 4, 1, {
        frame: '#f4f7f8', top: '#b6dbe8', mid: '#4b88ad', bottom: '#224a63'
      });
      paintGlass(ctx, w * 0.63, wy, wingW, h * 0.18, 4, 1, {
        frame: '#f4f7f8', top: '#b6dbe8', mid: '#4b88ad', bottom: '#224a63'
      });
    }
    if (o.primary) {
      fillRect(ctx, w * 0.4, h * 0.14, w * 0.2, h * 0.79, '#f1f5f6');
      paintGlass(ctx, w * 0.415, h * 0.18, w * 0.17, h * 0.55, 3, 3, {
        frame: '#f7fafb', top: '#b8dce8', mid: '#467f9f', bottom: '#1f4358'
      });
      var doorFraction = getDoorFraction(o.widthMeters, 2.8);
      var doorW = w * doorFraction;
      var doorX = (w - doorW) / 2;
      fillRect(ctx, doorX, h * 0.8, doorW, h * 0.17, '#31566a');
      fillRect(ctx, doorX + doorW * 0.1, h * 0.82, doorW * 0.8, h * 0.15, '#4d7f96');
      fillRect(ctx, w * 0.36, h * 0.73, w * 0.28, h * 0.055, '#3f6577');
      fillRect(ctx, w * 0.375, h * 0.78, w * 0.25, h * 0.015, '#dfe9ed');
      // Red-cross sign panel; no building-name text on the facade.
      fillRect(ctx, w * 0.74, h * 0.1, w * 0.21, h * 0.22, '#f6f8f8');
      fillRect(ctx, w * 0.836, h * 0.125, w * 0.03, h * 0.15, '#c73f36');
      fillRect(ctx, w * 0.789, h * 0.185, w * 0.124, h * 0.04, '#c73f36');
    } else {
      var rr;
      for (rr = 0; rr < rows; rr++) {
        paintGlass(ctx, w * 0.4, h * (0.17 + rr * 0.28), w * 0.2, h * 0.18, 2, 1, {
          frame: '#f4f7f8', top: '#b6dbe8', mid: '#4b88ad', bottom: '#224a63'
        });
      }
    }
    fillRect(ctx, 0, h * 0.97, w, h * 0.03, '#b9c4c9');
  }

  function paintDormFacade(ctx, w, h, o) {
    fillRect(ctx, 0, 0, w, h, '#c6c7c2');
    var rng = makeRngFromText('dorm-' + o.widthMeters + '-' + o.heightMeters + (o.primary ? '-p' : '-s'));
    var i;
    for (i = 0; i < 160; i++) {
      fillRect(ctx, rng() * w, rng() * h, 1.2, 1.2, 'rgba(90, 98, 100, 0.12)');
    }
    fillRect(ctx, 0, 0, w * 0.05, h, '#b3b5b1');
    fillRect(ctx, w * 0.95, 0, w * 0.05, h, '#b3b5b1');
    fillRect(ctx, 0, 0, w, h * 0.07, '#a9aca8');
    fillRect(ctx, 0, h * 0.93, w, h * 0.07, '#aeb0ac');
    var floors = 5;
    var top = h * 0.12;
    var bottom = h * 0.92;
    var fh = (bottom - top) / floors;
    var cols = Math.max(3, Math.round((o.widthMeters - 1) / 1.5));
    var f;
    for (f = 0; f < floors; f++) {
      var y = top + f * fh + fh * 0.18;
      fillRect(ctx, w * 0.06, y + fh * 0.6, w * 0.88, Math.max(2, h * 0.022), '#4c84b0');
      fillRect(ctx, w * 0.06, y + fh * 0.66, w * 0.88, Math.max(1, h * 0.008), 'rgba(255, 255, 255, 0.5)');
      paintWindowRow(ctx, w * 0.08, y, w * 0.84, fh * 0.44, cols, {
        frame: '#ece8dd', top: '#b7d7e3', mid: '#517d93', bottom: '#264455'
      });
      var gap = Math.min((w * 0.84) / cols * 0.28, fh * 0.44 * 0.5);
      var ww = (w * 0.84 - gap * (cols - 1)) / cols;
      var c;
      for (c = 0; c < cols; c++) {
        if ((c + f * 2) % 4 === 1) {
          var wx = w * 0.08 + c * (ww + gap);
          fillRect(ctx, wx + ww * 0.3, y + fh * 0.08, ww * 0.4, fh * 0.34, '#c87d3e');
        }
      }
    }
    if (o.primary) {
      var doorFraction = getDoorFraction(o.widthMeters, 2.1);
      var doorW = w * doorFraction;
      var doorX = (w - doorW) / 2;
      fillRect(ctx, doorX - w * 0.02, h * 0.68, doorW + w * 0.04, h * 0.3, '#e8e1d1');
      paintGlass(ctx, doorX, h * 0.7, doorW, h * 0.27, 2, 2, {
        frame: '#f2eee2', top: '#a9ceda', mid: '#426d81', bottom: '#203d4c'
      });
      fillRect(ctx, doorX - w * 0.04, h * 0.645, doorW + w * 0.08, h * 0.03, '#9da19d');
      fillRect(ctx, doorX - w * 0.05, h * 0.965, doorW + w * 0.1, h * 0.018, '#c7c2b6');
    }
  }

  function paintExchangeFacade(ctx, w, h, o) {
    fillRect(ctx, 0, 0, w, h, '#ac4a36');
    var y;
    for (y = 0; y < h; y += Math.max(5, h * 0.032)) {
      fillRect(ctx, 0, y, w, Math.max(1, h * 0.005), 'rgba(74, 28, 22, 0.16)');
    }
    fillRect(ctx, 0, h * 0.89, w, h * 0.11, '#e7ddc8');
    fillRect(ctx, 0, 0, w, h * 0.1, '#eae1cd');
    fillRect(ctx, 0, h * 0.1, w, h * 0.012, 'rgba(70, 40, 30, 0.35)');
    var glassX = w * 0.06;
    var glassW = w * 0.58;
    paintGlass(ctx, glassX, h * 0.18, glassW, h * 0.63, Math.max(5, Math.round((o.widthMeters * glassW / w) / 1.4)), 4, {
      frame: '#d6d3c7', top: '#b5d8e4', mid: '#3e6a80', bottom: '#1d3848', mullion: 'rgba(20, 36, 46, 0.7)'
    });
    var s;
    for (s = 0; s < 3; s++) {
      fillRect(ctx, glassX, h * (0.18 + (0.63 * s) / 4), glassW, h * 0.012, 'rgba(235, 228, 212, 0.55)');
    }
    var idx;
    for (idx = 0; idx < 3; idx++) {
      paintGlass(ctx, w * 0.7 + idx * w * 0.09, h * 0.24, w * 0.06, h * 0.42, 1, 3, {
        frame: '#e8dfcc', top: '#aacfdd', mid: '#416b80', bottom: '#1f3a4a'
      });
    }
    fillRect(ctx, 0, h * 0.1, w * 0.045, h * 0.79, '#e9e0cb');
    fillRect(ctx, w * 0.955, h * 0.1, w * 0.045, h * 0.79, '#e9e0cb');
    if (o.primary) {
      var doorFraction = getDoorFraction(o.widthMeters, 2.6);
      var doorW = w * doorFraction;
      var doorX = w * 0.35 - doorW / 2;
      fillRect(ctx, doorX - w * 0.02, h * 0.7, doorW + w * 0.04, h * 0.28, '#e6dcc6');
      paintGlass(ctx, doorX, h * 0.72, doorW, h * 0.24, 2, 2, {
        frame: '#e6dcc6', top: '#9ac5d6', mid: '#356274', bottom: '#152e3b'
      });
      fillRect(ctx, doorX - w * 0.04, h * 0.665, doorW + w * 0.08, h * 0.035, '#3f423f');
      fillRect(ctx, doorX - w * 0.05, h * 0.965, doorW + w * 0.1, h * 0.018, '#c8bda6');
    }
    fillRect(ctx, 0, 0, w, h * 0.1, '#eae1cd');
  }

  var FACADE_PAINTERS = {
    teaching: paintTeachingFacade,
    library: paintLibraryFacade,
    gym: paintGymFacade,
    swim: paintSwimFacade,
    math: paintMathFacade,
    dining: paintDiningFacade,
    hospital: paintHospitalFacade,
    dorm: paintDormFacade,
    exchange: paintExchangeFacade
  };

  var ROOF_STYLES = {
    teaching: { base: '#7c8283', inset: '#959a98', edge: '#5f6667', detail: 'skylights' },
    library: { base: '#c98a49', inset: '#dca35e', edge: '#8d5d31', detail: 'caps' },
    gym: { base: '#5d9ac0', inset: '#74b0d2', edge: '#35647f', detail: 'ribs' },
    swim: { base: '#5a9cc3', inset: '#72b5d8', edge: '#35647f', detail: 'ribs' },
    math: { base: '#3d6a51', inset: '#4a7a5e', edge: '#284b38', detail: 'tiles' },
    dining: { base: '#d8ceb9', inset: '#e6dcc7', edge: '#8c816d', detail: 'vents' },
    hospital: { base: '#b7c1c6', inset: '#cdd6da', edge: '#7d898f', detail: 'units' },
    dorm: { base: '#9da09c', inset: '#b3b6b1', edge: '#6f7370', detail: 'solar' },
    exchange: { base: '#626560', inset: '#777a74', edge: '#3f423f', detail: 'skylights' }
  };

  function paintRoofTexture(ctx, w, h, design) {
    var style = ROOF_STYLES[design] || ROOF_STYLES.teaching;
    fillRect(ctx, 0, 0, w, h, style.edge);
    fillRect(ctx, w * 0.045, h * 0.045, w * 0.91, h * 0.91, style.base);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = Math.max(2, w * 0.012);
    ctx.strokeRect(w * 0.075, h * 0.075, w * 0.85, h * 0.85);
    ctx.fillStyle = style.inset;
    ctx.fillRect(w * 0.15, h * 0.14, w * 0.7, h * 0.72);
    var i;
    if (style.detail === 'ribs') {
      for (i = 0; i <= 14; i++) {
        fillRect(ctx, w * (0.08 + i * 0.06), h * 0.08, Math.max(1, w * 0.006), h * 0.84, 'rgba(40, 88, 120, 0.25)');
      }
      fillRect(ctx, w * 0.5 - w * 0.006, h * 0.06, w * 0.012, h * 0.88, 'rgba(255, 255, 255, 0.22)');
    } else if (style.detail === 'tiles') {
      for (i = 1; i < 10; i++) {
        fillRect(ctx, w * 0.08, h * (i / 10), w * 0.84, Math.max(1, h * 0.006), 'rgba(20, 48, 34, 0.25)');
      }
      for (i = 1; i < 8; i++) {
        fillRect(ctx, w * (i / 8), h * 0.1, Math.max(1, w * 0.006), h * 0.8, 'rgba(20, 48, 34, 0.18)');
      }
      fillRect(ctx, w * 0.15, h * 0.49, w * 0.7, h * 0.02, 'rgba(255, 255, 255, 0.2)');
    } else if (style.detail === 'caps') {
      fillRect(ctx, w * 0.2, h * 0.22, w * 0.24, h * 0.5, '#f0eadd');
      fillRect(ctx, w * 0.56, h * 0.22, w * 0.24, h * 0.5, '#f0eadd');
      fillRect(ctx, w * 0.25, h * 0.28, w * 0.14, h * 0.38, '#d79a54');
      fillRect(ctx, w * 0.61, h * 0.28, w * 0.14, h * 0.38, '#d79a54');
    } else if (style.detail === 'skylights') {
      for (i = 0; i < 3; i++) {
        fillRect(ctx, w * 0.2, h * (0.25 + i * 0.18), w * 0.6, h * 0.08, 'rgba(55, 93, 110, 0.55)');
      }
    } else if (style.detail === 'units') {
      fillRect(ctx, w * 0.22, h * 0.22, w * 0.2, h * 0.2, '#d5dde0');
      fillRect(ctx, w * 0.58, h * 0.5, w * 0.18, h * 0.18, '#d5dde0');
      fillRect(ctx, w * 0.25, h * 0.65, w * 0.12, h * 0.12, '#9eabb1');
    } else if (style.detail === 'solar') {
      for (i = 0; i < 2; i++) {
        fillRect(ctx, w * (0.2 + i * 0.34), h * 0.25, w * 0.24, h * 0.42, '#3f5f70');
        var k;
        for (k = 1; k < 3; k++) {
          fillRect(ctx, w * (0.2 + i * 0.34) + (w * 0.24 * k) / 3, h * 0.25, Math.max(1, w * 0.006), h * 0.42, 'rgba(200, 220, 230, 0.35)');
        }
      }
    } else if (style.detail === 'vents') {
      fillRect(ctx, w * 0.25, h * 0.3, w * 0.18, h * 0.16, '#c6bca7');
      fillRect(ctx, w * 0.58, h * 0.55, w * 0.16, h * 0.16, '#c6bca7');
    }
  }

  function createCanvasTexture(THREE, width, height, paint, name, anisotropy) {
    var canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    paint(ctx, width, height);
    var texture = new THREE.CanvasTexture(canvas);
    texture.name = name;
    texture.encoding = THREE.sRGBEncoding;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = anisotropy || 4;
    texture.needsUpdate = true;
    return texture;
  }

  function getFacadeCanvasSize(widthMeters, heightMeters) {
    var aspect = widthMeters / heightMeters;
    if (aspect >= 3.8) return [1024, 256];
    if (aspect >= 1.6) return [512, 256];
    if (aspect <= 0.7) return [256, 512];
    return [256, 256];
  }

  function getFacadeMaterial(THREE, design, widthMeters, heightMeters, primary, fallbackColor, anisotropy, cache) {
    var key = design + '|' + widthMeters + 'x' + heightMeters + '|' + (primary ? 'front' : 'plain');
    if (cache[key]) return cache[key];
    var size = getFacadeCanvasSize(widthMeters, heightMeters);
    var painter = FACADE_PAINTERS[design];
    var texture = createCanvasTexture(THREE, size[0], size[1], function (ctx, w, h) {
      if (painter) painter(ctx, w, h, { widthMeters: widthMeters, heightMeters: heightMeters, primary: !!primary });
    }, 'Facade:' + design + ':' + (primary ? 'front' : 'side'), anisotropy);
    var material;
    if (texture) {
      material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.86, metalness: 0.02 });
    } else {
      material = new THREE.MeshStandardMaterial({ color: fallbackColor, roughness: 0.9, metalness: 0 });
    }
    material.name = 'facade:' + design + ':' + (primary ? 'front' : 'side');
    cache[key] = material;
    return material;
  }

  function getRoofMaterial(THREE, design, fallbackColor, anisotropy, cache) {
    if (cache[design]) return cache[design];
    var texture = createCanvasTexture(THREE, 256, 256, function (ctx, w, h) {
      paintRoofTexture(ctx, w, h, design);
    }, 'Roof:' + design, anisotropy);
    var material;
    if (texture) {
      material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9, metalness: 0.04 });
    } else {
      material = new THREE.MeshStandardMaterial({ color: fallbackColor, roughness: 0.9, metalness: 0 });
    }
    material.name = 'roof:' + design;
    cache[design] = material;
    return material;
  }

  // ---- M4-4: procedural low-poly outdoor surfaces (fields, roads, plazas, water) ----
  // Every footprint, centreline, size and elevation of the original grey-box meshes is
  // preserved; the upgrade is CanvasTexture maps plus decorative trim that stays inside
  // the existing footprint. Collision data (data/campus.js) is never touched.
  var M4_4_COLORS = {
    trackBase: '#7a4a3b',
    trackKerb: '#a79a8c',
    infieldBase: '#396852',
    pitchBase: '#3b6b54',
    pitchLine: 'rgba(240, 244, 232, 0.92)',
    roadCurb: '#6b716a',
    roadCurbJoint: '#565c56',
    roadBase: '#4a6165',
    plazaBase: '#70766b',
    plazaCurb: '#8a8f83',
    waterBase: '#4fa3c7',
    waterDeep: '#2f7fa8',
    waterBed: '#356f8a',
    waterBank: '#4a7f8a',
    waterBankLip: '#78989c',
    skirtTrack: 0x452a21,
    skirtField: 0x334436,
    skirtPlaza: 0x4e554c
  };

  // The water is deliberately recessed below the land plane; the land is cut
  // around the existing lake footprints and the bank closes that cut visually.
  var WATER_SURFACE_Y = -0.2;
  var WATER_BED_Y = -0.222;
  var WATER_BANK_TOP_Y = 0.006;
  var WATER_BANK_RIM_INSET = 0.16;
  var WATER_BANK_BOTTOM_INSET = 0.62;

  // Ripple-only overlay textures: UVs scroll continuously while the shore
  // gradient texture stays fixed, so the shoreline does not slide or shimmer.
  // Layer 1 (main, 14m tile) scrolls at 0.12/0.075 UV per second; layer 2
  // (finer, 1.7x repeat) scrolls the opposite way at a slower speed.
  var WATER_RIPPLE_TILE_METERS = 14;
  var WATER_RIPPLE_UV_SPEED_X = 0.12;
  var WATER_RIPPLE_UV_SPEED_Z = 0.075;
  var WATER_RIPPLE_UV_SPEED2_X = -0.065;
  var WATER_RIPPLE_UV_SPEED2_Z = 0.045;
  var WATER_RIPPLE_TILE2_SCALE = 1.7;

  // The fence follows the complete closed shore loop of every lake. No road or
  // plaza currently crosses a lake footprint (verified against data/campus.js),
  // so there is no entrance gap; the fence stays inside the non-walkable water
  // outline and never blocks a road, plaza, NPC or chest.
  var WATER_FENCE_INSET = 0.08;
  var WATER_FENCE_POST_SPACING = 2.2;

  function mixNumber(a, b, t) { return a + (b - a) * t; }

  function wrapWaterUV(value) {
    value = value % 1;
    return value < 0 ? value + 1 : value;
  }

  function boundsOfPoints(points) {
    var bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    for (var i = 0; i < points.length; i++) {
      bounds.minX = Math.min(bounds.minX, points[i][0]);
      bounds.maxX = Math.max(bounds.maxX, points[i][0]);
      bounds.minZ = Math.min(bounds.minZ, points[i][1]);
      bounds.maxZ = Math.max(bounds.maxZ, points[i][1]);
    }
    return bounds;
  }

  // UVs in the local, unrotated frame of an ellipse/rectangle so procedural lane
  // lines and pitch markings stay aligned with the original geometry rotation.
  function normalizeFieldShapeUVs(geometry, cx, cz, halfWidth, halfDepth, rotationY) {
    var position = geometry.attributes.position;
    var uv = geometry.attributes.uv;
    if (!position || !uv) return;
    var cos = Math.cos(rotationY || 0);
    var sin = Math.sin(rotationY || 0);
    var rangeX = Math.max(1e-6, halfWidth * 2);
    var rangeZ = Math.max(1e-6, halfDepth * 2);
    for (var i = 0; i < position.count; i++) {
      var dx = position.getX(i) - cx;
      var dz = position.getZ(i) - cz;
      var lx = dx * cos - dz * sin;
      var lz = dx * sin + dz * cos;
      uv.setXY(i, lx / rangeX + 0.5, 0.5 - lz / rangeZ);
    }
    uv.needsUpdate = true;
  }

  // World-axis-aligned UVs used by the water painter (which maps world x/z to canvas).
  function normalizeWorldShapeUVs(geometry, bounds) {
    var position = geometry.attributes.position;
    var uv = geometry.attributes.uv;
    if (!position || !uv) return;
    var rangeX = Math.max(1e-6, bounds.maxX - bounds.minX);
    var rangeZ = Math.max(1e-6, bounds.maxZ - bounds.minZ);
    for (var i = 0; i < position.count; i++) {
      var x = position.getX(i);
      var z = position.getZ(i);
      uv.setXY(i, (x - bounds.minX) / rangeX, (bounds.maxZ - z) / rangeZ);
    }
    uv.needsUpdate = true;
  }

  function waterFootprintPoints(water) {
    if (water.shape === 'polygon') return water.polygon;
    return ellipsePoints(water.x, water.z, water.rx, water.rz, water.rotationY || 0, 56);
  }

  // Inset a closed outline toward its interior. Used by the decorative bank and
  // shore fence, both of which remain inside the original water footprint.
  function insetPolygonPoints(points, inset) {
    if (!(inset > 0)) return points.map(function (p) { return [p[0], p[1]]; });
    var ccw = signedArea(points) > 0;
    var out = [];
    var n = points.length;
    for (var i = 0; i < n; i++) {
      var prev = points[(i - 1 + n) % n];
      var cur = points[i];
      var next = points[(i + 1) % n];
      var e1x = cur[0] - prev[0];
      var e1z = cur[1] - prev[1];
      var e2x = next[0] - cur[0];
      var e2z = next[1] - cur[1];
      var l1 = Math.hypot(e1x, e1z) || 1;
      var l2 = Math.hypot(e2x, e2z) || 1;
      var n1x = ccw ? -e1z / l1 : e1z / l1;
      var n1z = ccw ? e1x / l1 : -e1x / l1;
      var n2x = ccw ? -e2z / l2 : e2z / l2;
      var n2z = ccw ? e2x / l2 : -e2x / l2;
      var mx = n1x + n2x;
      var mz = n1z + n2z;
      var ml = Math.hypot(mx, mz);
      if (ml < 1e-6) { mx = n1x; mz = n1z; ml = 1; }
      mx /= ml;
      mz /= ml;
      var dot = n1x * mx + n1z * mz;
      if (dot < 0.25) dot = 0.25;
      var scale = inset / dot;
      out.push([cur[0] + mx * scale, cur[1] + mz * scale]);
    }
    return out;
  }

  function setWorldTiledShapeUVs(geometry, tileMeters) {
    var position = geometry.attributes.position;
    var uv = geometry.attributes.uv;
    if (!position || !uv) return;
    var tile = Math.max(0.5, tileMeters || 14);
    for (var i = 0; i < position.count; i++) {
      uv.setXY(i, position.getX(i) / tile, position.getZ(i) / tile);
    }
    uv.needsUpdate = true;
  }

  function makeWaterBankRimGeometry(THREE, outerPoints, rimPoints, topY, lipBottomY) {
    var positions = [];
    var indices = [];
    function addQuad(a, b, c, d) {
      var base = positions.length / 3;
      positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    for (var i = 0; i < outerPoints.length; i++) {
      var j = (i + 1) % outerPoints.length;
      var p = outerPoints[i];
      var q = outerPoints[j];
      var rp = rimPoints[i];
      var rq = rimPoints[j];
      // Flat bank lip inside the water outline.
      addQuad([p[0], topY, p[1]], [rp[0], topY, rp[1]], [rq[0], topY, rq[1]], [q[0], topY, q[1]]);
      // Short outer face closes the top of the land cut.
      addQuad([p[0], topY, p[1]], [q[0], topY, q[1]], [q[0], lipBottomY, q[1]], [p[0], lipBottomY, p[1]]);
    }
    var geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  function makeWaterBankSlopeGeometry(THREE, rimPoints, bottomPoints, topY, bottomY) {
    var positions = [];
    var indices = [];
    function addQuad(a, b, c, d) {
      var base = positions.length / 3;
      positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    for (var i = 0; i < rimPoints.length; i++) {
      var j = (i + 1) % rimPoints.length;
      var rp = rimPoints[i];
      var rq = rimPoints[j];
      var bp = bottomPoints[i];
      var bq = bottomPoints[j];
      addQuad([rp[0], topY, rp[1]], [bp[0], bottomY, bp[1]], [bq[0], bottomY, bq[1]], [rq[0], topY, rq[1]]);
    }
    var geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  // Thin vertical skirts are drawn from y=0 up to just under the existing slab
  // surface (never above it, never outside the footprint) so flat fields/plazas
  // read as thin slabs without raising anything the player can clip into.
  function makeEllipseSkirtGeometry(THREE, cx, cz, rx, rz, rotationY, segments, yTop) {
    var pts = ellipsePoints(cx, cz, rx, rz, rotationY || 0, segments);
    var positions = [];
    var uvs = [];
    var indices = [];
    var i;
    for (i = 0; i <= segments; i++) {
      var p = pts[i % segments];
      positions.push(p[0], 0, p[1]);
      positions.push(p[0], yTop, p[1]);
      uvs.push(i / segments, 0, i / segments, 1);
    }
    for (i = 0; i < segments; i++) {
      var a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    var geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  function makeRectSkirtGeometry(THREE, cx, cz, width, depth, rotationY, yTop) {
    var corners = rectPoints(cx, cz, width, depth, rotationY || 0);
    var positions = [];
    var uvs = [];
    var indices = [];
    for (var i = 0; i < corners.length; i++) {
      var p0 = corners[i];
      var p1 = corners[(i + 1) % corners.length];
      var base = positions.length / 3;
      positions.push(p0[0], 0, p0[1], p0[0], yTop, p0[1], p1[0], 0, p1[1], p1[0], yTop, p1[1]);
      uvs.push(0, 0, 0, 1, 1, 0, 1, 1);
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
    var geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  function paintTrackTexture(ctx, W, H) {
    var cx = W / 2, cy = H / 2;
    var innerX = 0.71, innerZ = 0.66, lanes = 6;
    fillRect(ctx, 0, 0, W, H, M4_4_COLORS.trackBase);
    var j;
    for (j = 0; j < lanes; j++) {
      var f0 = j / lanes, f1 = (j + 1) / lanes;
      var rx0 = (W / 2) * mixNumber(innerX, 1, f0), rz0 = (H / 2) * mixNumber(innerZ, 1, f0);
      var rx1 = (W / 2) * mixNumber(innerX, 1, f1), rz1 = (H / 2) * mixNumber(innerZ, 1, f1);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx1, rz1, 0, 0, Math.PI * 2, false);
      ctx.ellipse(cx, cy, rx0, rz0, 0, 0, Math.PI * 2, true);
      ctx.fillStyle = j % 2 === 0 ? 'rgba(255, 214, 190, 0.055)' : 'rgba(30, 12, 8, 0.07)';
      ctx.fill('evenodd');
    }
    var rng = makeRngFromText('track-grain');
    for (var n = 0; n < 1200; n++) {
      fillRect(ctx, rng() * W, rng() * H, 1 + rng() * 1.6, 1 + rng() * 1.6,
        rng() < 0.5 ? 'rgba(20, 10, 8, 0.06)' : 'rgba(255, 225, 205, 0.045)');
    }
    // Outer kerb band (inside the footprint) plus white lane separators.
    ctx.beginPath();
    ctx.ellipse(cx, cy, W / 2, H / 2, 0, 0, Math.PI * 2, false);
    ctx.ellipse(cx, cy, (W / 2) * 0.962, (H / 2) * 0.962, 0, 0, Math.PI * 2, true);
    ctx.fillStyle = M4_4_COLORS.trackKerb;
    ctx.fill('evenodd');
    var lineW = Math.max(2, W * 0.0055);
    for (j = 1; j < lanes; j++) {
      var f = j / lanes;
      ctx.beginPath();
      ctx.ellipse(cx, cy, (W / 2) * mixNumber(innerX, 1, f), (H / 2) * mixNumber(innerZ, 1, f), 0, 0, Math.PI * 2, false);
      ctx.strokeStyle = 'rgba(246, 246, 236, 0.82)';
      ctx.lineWidth = lineW;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(cx, cy, (W / 2) * innerX, (H / 2) * innerZ, 0, 0, Math.PI * 2, false);
    ctx.strokeStyle = 'rgba(246, 246, 236, 0.78)';
    ctx.lineWidth = lineW;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy, (W / 2) * 0.962, (H / 2) * 0.962, 0, 0, Math.PI * 2, false);
    ctx.strokeStyle = 'rgba(60, 40, 30, 0.35)';
    ctx.lineWidth = Math.max(1.5, lineW * 0.6);
    ctx.stroke();
  }

  function paintInfieldTexture(ctx, W, H) {
    fillRect(ctx, 0, 0, W, H, M4_4_COLORS.infieldBase);
    var i;
    for (i = 0; i < 8; i++) {
      fillRect(ctx, (W * i) / 8, 0, W / 8, H, i % 2 === 0 ? 'rgba(255, 255, 255, 0.045)' : 'rgba(0, 0, 0, 0.05)');
    }
    var rng = makeRngFromText('infield-grass');
    for (i = 0; i < 900; i++) {
      fillRect(ctx, rng() * W, rng() * H, 1 + rng() * 2, 1 + rng() * 2,
        rng() < 0.5 ? 'rgba(255, 255, 255, 0.04)' : 'rgba(10, 30, 20, 0.07)');
    }
    ctx.beginPath();
    ctx.ellipse(W / 2, H / 2, W / 2, H / 2, 0, 0, Math.PI * 2, false);
    ctx.ellipse(W / 2, H / 2, (W / 2) * 0.955, (H / 2) * 0.955, 0, 0, Math.PI * 2, true);
    ctx.fillStyle = 'rgba(18, 42, 30, 0.32)';
    ctx.fill('evenodd');
    ctx.beginPath();
    ctx.ellipse(W / 2, H / 2, (W / 2) * 0.955, (H / 2) * 0.955, 0, 0, Math.PI * 2, false);
    ctx.strokeStyle = 'rgba(230, 238, 220, 0.25)';
    ctx.lineWidth = Math.max(1.5, W * 0.004);
    ctx.stroke();
  }

  function paintFootballTexture(ctx, W, H, widthMeters, depthMeters) {
    var pxX = W / widthMeters;
    var pxZ = H / depthMeters;
    function X(x) { return (x + widthMeters / 2) * pxX; }
    function Z(z) { return (z + depthMeters / 2) * pxZ; }
    fillRect(ctx, 0, 0, W, H, M4_4_COLORS.pitchBase);
    var i;
    var stripes = 10;
    for (i = 0; i < stripes; i++) {
      fillRect(ctx, (W * i) / stripes, 0, W / stripes, H,
        i % 2 === 0 ? 'rgba(255, 255, 255, 0.045)' : 'rgba(0, 0, 0, 0.055)');
    }
    var rng = makeRngFromText('football-grass');
    for (i = 0; i < 700; i++) {
      fillRect(ctx, rng() * W, rng() * H, 1 + rng() * 2, 1 + rng() * 2,
        rng() < 0.5 ? 'rgba(255, 255, 255, 0.05)' : 'rgba(10, 30, 20, 0.08)');
    }
    ctx.strokeStyle = M4_4_COLORS.pitchLine;
    ctx.fillStyle = M4_4_COLORS.pitchLine;
    ctx.lineWidth = Math.max(2.5, W * 0.006);
    var inset = 0.28;
    // Boundary, halfway line, centre circle/spot and both penalty/goal boxes.
    ctx.strokeRect(X(-widthMeters / 2 + inset), Z(-depthMeters / 2 + inset),
      (widthMeters - inset * 2) * pxX, (depthMeters - inset * 2) * pxZ);
    ctx.beginPath();
    ctx.moveTo(X(0), Z(-depthMeters / 2 + inset));
    ctx.lineTo(X(0), Z(depthMeters / 2 - inset));
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(X(0), Z(0), 1.9 * pxX, 1.9 * pxZ, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(X(0), Z(0), Math.max(1.6, 0.16 * pxX), 0, Math.PI * 2);
    ctx.fill();
    var ends = [-1, 1];
    for (i = 0; i < ends.length; i++) {
      var sign = ends[i];
      var lineX = sign * (widthMeters / 2 - inset);
      var boxDepth = 3.2;
      var boxHalfWidth = 4.2;
      var boxIn = sign * (widthMeters / 2 - inset - boxDepth);
      ctx.strokeRect(Math.min(X(lineX), X(boxIn)), Z(-boxHalfWidth),
        Math.abs(X(boxIn) - X(lineX)), boxHalfWidth * 2 * pxZ);
      var goalDepth = 1.1;
      var goalHalfWidth = 2.2;
      var goalIn = sign * (widthMeters / 2 - inset - goalDepth);
      ctx.strokeRect(Math.min(X(lineX), X(goalIn)), Z(-goalHalfWidth),
        Math.abs(X(goalIn) - X(lineX)), goalHalfWidth * 2 * pxZ);
      ctx.beginPath();
      ctx.arc(X(sign * (widthMeters / 2 - 2.4)), Z(0), Math.max(1.5, 0.14 * pxX), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function paintRoadTexture(ctx, W, H) {
    // Full-width pavement only: raised curb meshes now define the edges, so no
    // longitudinal line is painted into the ribbon (it would otherwise run
    // straight across junction mouths).
    fillRect(ctx, 0, 0, W, H, M4_4_COLORS.roadBase);
    var rng = makeRngFromText('road-pavement');
    for (var i = 0; i < 520; i++) {
      fillRect(ctx, rng() * W, rng() * H, 1 + rng() * 2, 1 + rng() * 2,
        rng() < 0.5 ? 'rgba(255, 255, 255, 0.05)' : 'rgba(15, 24, 26, 0.10)');
    }
    // Transverse expansion joints (they end at the road edge and never span a junction).
    fillRect(ctx, 0, 0, W, Math.max(1, H * 0.006), 'rgba(22, 32, 34, 0.24)');
    fillRect(ctx, 0, H * 0.5, W, Math.max(1, H * 0.006), 'rgba(22, 32, 34, 0.24)');
  }

  function paintPlazaTexture(ctx, W, H) {
    var cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2;
    fillRect(ctx, 0, 0, W, H, M4_4_COLORS.plazaBase);
    var gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
    gradient.addColorStop(0, 'rgba(255, 255, 255, 0.10)');
    gradient.addColorStop(0.7, 'rgba(255, 255, 255, 0.02)');
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0.14)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);
    // Radial paving joints from the centre medallion to the kerb.
    var k;
    ctx.strokeStyle = 'rgba(38, 44, 38, 0.28)';
    ctx.lineWidth = Math.max(1, W * 0.0035);
    for (k = 0; k < 16; k++) {
      var a = (k / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * R * 0.18, cy + Math.sin(a) * R * 0.18);
      ctx.lineTo(cx + Math.cos(a) * R * 0.9, cy + Math.sin(a) * R * 0.9);
      ctx.stroke();
    }
    // Concentric paving rings.
    var rings = [0.18, 0.42, 0.66, 0.9];
    for (k = 0; k < rings.length; k++) {
      ctx.beginPath();
      ctx.arc(cx, cy, R * rings[k], 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(32, 38, 32, 0.38)';
      ctx.lineWidth = Math.max(1.5, W * 0.005);
      ctx.stroke();
    }
    // Outer kerb band (inside the original circle).
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.arc(cx, cy, R * 0.9, 0, Math.PI * 2, true);
    ctx.fillStyle = M4_4_COLORS.plazaCurb;
    ctx.fill('evenodd');
    // Centre medallion.
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = '#7f8579';
    ctx.fill();
    ctx.strokeStyle = 'rgba(35, 41, 35, 0.45)';
    ctx.lineWidth = Math.max(2, W * 0.006);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.075, 0, Math.PI * 2);
    ctx.fillStyle = '#9ba18f';
    ctx.fill();
    var rng = makeRngFromText('plaza-paving');
    for (k = 0; k < 1100; k++) {
      var px = rng() * W, py = rng() * H;
      if (Math.hypot(px - cx, py - cy) <= R) {
        fillRect(ctx, px, py, 1 + rng() * 1.8, 1 + rng() * 1.8,
          rng() < 0.5 ? 'rgba(255, 255, 255, 0.045)' : 'rgba(20, 26, 20, 0.07)');
      }
    }
  }

  function paintWaterTexture(ctx, W, H, points, bounds, seed) {
    var rangeX = Math.max(1e-6, bounds.maxX - bounds.minX);
    var rangeZ = Math.max(1e-6, bounds.maxZ - bounds.minZ);
    var sx = W / rangeX;
    var sz = H / rangeZ;
    function tx(x) { return (x - bounds.minX) * sx; }
    function tz(z) { return (z - bounds.minZ) * sz; }
    function traceWater() {
      ctx.beginPath();
      for (var i = 0; i < points.length; i++) {
        var px = tx(points[i][0]);
        var py = tz(points[i][1]);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    }
    fillRect(ctx, 0, 0, W, H, M4_4_COLORS.waterBase);
    ctx.save();
    traceWater();
    ctx.clip();

    // Deep lake-blue centre (#2f7fa8) fading to the lighter lake-blue rim
    // (#4fa3c7); the shallow tint below stays beside the bank instead of
    // becoming a wide pale shoreline strip.
    var center = polygonCentroid(points);
    var centerX = tx(center.x);
    var centerY = tz(center.z);
    var depth = ctx.createRadialGradient(centerX, centerY, Math.min(W, H) * 0.08,
      centerX, centerY, Math.hypot(W, H) * 0.6);
    depth.addColorStop(0, 'rgba(47, 127, 168, 0.92)');
    depth.addColorStop(0.55, 'rgba(47, 127, 168, 0.55)');
    depth.addColorStop(1, 'rgba(47, 127, 168, 0)');
    ctx.fillStyle = depth;
    ctx.fillRect(0, 0, W, H);

    // Narrow, soft shallow-water tint: low-alpha blurred strokes accumulate
    // toward the clipped edge and fade into the deep centre.
    var ppm = (sx + sz) / 2;
    var band = Math.min(2.2, Math.max(0.8, Math.min(rangeX, rangeZ) * 0.042));
    var bandPx = band * ppm;
    var supportsFilter = 'filter' in ctx;
    if (supportsFilter) ctx.filter = 'blur(' + Math.max(1.5, bandPx * 0.35).toFixed(2) + 'px)';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (var layer = 0; layer < 5; layer++) {
      traceWater();
      ctx.lineWidth = Math.max(2, bandPx * 2 * (1 - layer * 0.12));
      ctx.strokeStyle = 'rgba(150, 205, 222, ' + (0.085 + layer * 0.008).toFixed(3) + ')';
      ctx.stroke();
    }
    if (supportsFilter) ctx.filter = 'none';

    // Soft blue depth mottling; no static highlight lines and no near-black blobs.
    var rng = makeRngFromText('water-depth:' + seed);
    for (var n = 0; n < 24; n++) {
      var px = rng() * W;
      var py = rng() * H;
      var radius = (0.6 + rng() * 1.6) * Math.max(W, H) * 0.08;
      var blob = ctx.createRadialGradient(px, py, 0, px, py, radius);
      var dark = rng() < 0.62;
      blob.addColorStop(0, dark ? 'rgba(30, 96, 135, 0.10)' : 'rgba(160, 214, 232, 0.055)');
      blob.addColorStop(1, dark ? 'rgba(30, 96, 135, 0)' : 'rgba(160, 214, 232, 0)');
      ctx.fillStyle = blob;
      ctx.fillRect(px - radius, py - radius, radius * 2, radius * 2);
    }
    ctx.restore();
  }

  function createWaterTexture(THREE, water, points, bounds, anisotropy) {
    var rangeX = Math.max(1e-6, bounds.maxX - bounds.minX);
    var rangeZ = Math.max(1e-6, bounds.maxZ - bounds.minZ);
    var aspect = rangeX / rangeZ;
    var width = 256, height = 256;
    if (aspect >= 1.55) { width = 512; height = 256; }
    else if (aspect <= 0.645) { width = 256; height = 512; }
    return createCanvasTexture(THREE, width, height, function (ctx, w, h) {
      paintWaterTexture(ctx, w, h, points, bounds, water.id);
    }, 'Water:' + water.id, anisotropy);
  }

  function paintWaterRippleTexture(ctx, W, H, seed) {
    ctx.clearRect(0, 0, W, H);
    var rng = makeRngFromText(seed || 'water-ripple-overlay');
    var supportsFilter = 'filter' in ctx;
    if (supportsFilter) ctx.filter = 'blur(1.4px)';
    ctx.lineCap = 'round';
    for (var i = 0; i < 44; i++) {
      var x0 = rng() * W;
      var y0 = rng() * H;
      var length = (0.14 + rng() * 0.24) * W;
      var amplitude = 2 + rng() * 4.5;
      var slope = (rng() - 0.5) * 0.16;
      var light = rng() < 0.7;
      var alpha = (light ? 0.24 : 0.18) + rng() * 0.16;
      ctx.strokeStyle = light
        ? 'rgba(214, 240, 250, ' + alpha.toFixed(3) + ')'
        : 'rgba(14, 62, 96, ' + alpha.toFixed(3) + ')';
      ctx.lineWidth = Math.max(1.2, (1.0 + rng() * 1.8) * W / 256);
      // Draw wrapped copies so the scrolling tile remains seamless.
      for (var ox = -1; ox <= 1; ox++) {
        for (var oy = -1; oy <= 1; oy++) {
          var bx = x0 + ox * W;
          var by = y0 + oy * H;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.bezierCurveTo(bx + length * 0.32, by - amplitude + length * slope * 0.3,
            bx + length * 0.68, by + amplitude + length * slope * 0.7,
            bx + length, by + length * slope);
          ctx.stroke();
        }
      }
    }
    if (supportsFilter) ctx.filter = 'none';
  }

  function createWaterRippleTexture(THREE, anisotropy, seed) {
    var texture = createCanvasTexture(THREE, 256, 256, function (ctx, W, H) {
      paintWaterRippleTexture(ctx, W, H, seed);
    }, 'Water:Ripples:' + (seed || 'main'), anisotropy);
    if (texture) {
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      // One upload after changing wrap mode; offset animation needs no re-upload.
      texture.needsUpdate = true;
    }
    return texture;
  }

  // Even arc-length resampling of a closed outline. The returned ring always
  // closes on itself (the last sample connects back to the first).
  function resampleClosedLoop(points, targetSpacing) {
    var n = points.length;
    var segmentLengths = new Array(n);
    var perimeter = 0;
    for (var i = 0; i < n; i++) {
      var a = points[i];
      var b = points[(i + 1) % n];
      segmentLengths[i] = Math.hypot(b[0] - a[0], b[1] - a[1]);
      perimeter += segmentLengths[i];
    }
    if (!(perimeter > 1e-6)) return [];
    var count = Math.max(8, Math.round(perimeter / Math.max(0.5, targetSpacing || 2.2)));
    var step = perimeter / count;
    var ring = [];
    var segment = 0;
    var segmentStart = 0;
    for (var k = 0; k < count; k++) {
      var distance = k * step;
      while (segment < n - 1 && distance >= segmentStart + segmentLengths[segment]) {
        segmentStart += segmentLengths[segment];
        segment++;
      }
      var from = points[segment];
      var to = points[(segment + 1) % n];
      var len = segmentLengths[segment];
      var t = len > 1e-9 ? (distance - segmentStart) / len : 0;
      t = Math.max(0, Math.min(1, t));
      ring.push([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]);
    }
    return ring;
  }

  // Build every fence as a fully closed ring. Point-set (polygon) shorelines are
  // walked edge by edge with a post at every vertex, so every rail stays on the
  // inset outline even at concave corners; smooth ellipse shorelines use even
  // arc-length spacing. Either way the last rail closes back onto the first post.
  function collectWaterFenceLayout(fenceSources) {
    var posts = [];
    var rails = [];
    fenceSources.forEach(function (source) {
      var points = insetPolygonPoints(source.points, WATER_FENCE_INSET);
      if (source.water.shape === 'polygon') {
        for (var i = 0; i < points.length; i++) {
          var a = points[i];
          var b = points[(i + 1) % points.length];
          var length = Math.hypot(b[0] - a[0], b[1] - a[1]);
          var pieces = Math.max(1, Math.ceil(length / WATER_FENCE_POST_SPACING));
          for (var k = 0; k < pieces; k++) {
            var t0 = k / pieces;
            var t1 = (k + 1) / pieces;
            var p0 = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
            var p1 = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
            posts.push(p0);
            rails.push({ x1: p0[0], z1: p0[1], x2: p1[0], z2: p1[1] });
          }
        }
      } else {
        var ring = resampleClosedLoop(points, WATER_FENCE_POST_SPACING);
        if (ring.length < 3) return;
        for (var j = 0; j < ring.length; j++) {
          var p = ring[j];
          var q = ring[(j + 1) % ring.length];
          posts.push([p[0], p[1]]);
          rails.push({ x1: p[0], z1: p[1], x2: q[0], z2: q[1] });
        }
      }
    });
    return { posts: posts, rails: rails };
  }

  function buildWaterFenceGroup(THREE, layout, material, parent) {
    var group = new THREE.Group();
    group.name = 'WaterShoreFences';
    parent.add(group);
    if (!layout.posts.length) return group;
    var geometry = new THREE.BoxGeometry(1, 1, 1);
    var dummy = new THREE.Object3D();
    var postMesh = new THREE.InstancedMesh(geometry, material, layout.posts.length);
    postMesh.name = 'water-fence-posts';
    postMesh.frustumCulled = false;
    postMesh.castShadow = false;
    postMesh.receiveShadow = true;
    if (postMesh.instanceMatrix && postMesh.instanceMatrix.setUsage) postMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    for (var i = 0; i < layout.posts.length; i++) {
      dummy.position.set(layout.posts[i][0], WATER_BANK_TOP_Y + 0.46, layout.posts[i][1]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.085, 0.92, 0.085);
      dummy.updateMatrix();
      postMesh.setMatrixAt(i, dummy.matrix);
    }
    postMesh.instanceMatrix.needsUpdate = true;
    group.add(postMesh);

    if (!layout.rails.length) return group;
    var railMesh = new THREE.InstancedMesh(geometry, material, layout.rails.length * 2);
    railMesh.name = 'water-fence-rails';
    railMesh.frustumCulled = false;
    railMesh.castShadow = false;
    railMesh.receiveShadow = true;
    if (railMesh.instanceMatrix && railMesh.instanceMatrix.setUsage) railMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    for (var r = 0; r < layout.rails.length; r++) {
      var rail = layout.rails[r];
      var dx = rail.x2 - rail.x1;
      var dz = rail.z2 - rail.z1;
      var length = Math.hypot(dx, dz);
      var yaw = Math.atan2(-dz, dx);
      for (var level = 0; level < 2; level++) {
        dummy.position.set((rail.x1 + rail.x2) / 2, WATER_BANK_TOP_Y + (level === 0 ? 0.4 : 0.8), (rail.z1 + rail.z2) / 2);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(length + 0.06, level === 0 ? 0.048 : 0.07, level === 0 ? 0.048 : 0.07);
        dummy.updateMatrix();
        railMesh.setMatrixAt(r * 2 + level, dummy.matrix);
      }
    }
    railMesh.instanceMatrix.needsUpdate = true;
    group.add(railMesh);
    return group;
  }

  function paintGoalNetTexture(ctx, W, H) {
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(234, 242, 236, 0.9)';
    ctx.lineWidth = Math.max(1, W * 0.02);
    var i;
    for (i = 0; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo((W * i) / 8, 0);
      ctx.lineTo((W * i) / 8, H);
      ctx.stroke();
    }
    for (i = 0; i <= 6; i++) {
      ctx.beginPath();
      ctx.moveTo(0, (H * i) / 6);
      ctx.lineTo(W, (H * i) / 6);
      ctx.stroke();
    }
  }

  function makeGoalNetGeometry(THREE, positions, uvs, indices) {
    var geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  // Back net spans from the crossbar (front, x=0, y=height) down to the rear
  // bottom bar (x=side*depth, y=0), so every edge lies on a frame member.
  function makeGoalBackNetGeometry(THREE, width, height, depth, side, tile) {
    var slope = Math.sqrt(depth * depth + height * height);
    var half = width / 2;
    var positions = [
      0, height, -half,
      0, height, half,
      side * depth, 0, half,
      side * depth, 0, -half
    ];
    var uvs = [
      0, slope / tile,
      width / tile, slope / tile,
      width / tile, 0,
      0, 0
    ];
    return makeGoalNetGeometry(THREE, positions, uvs, [0, 1, 2, 0, 2, 3]);
  }

  // Side net triangle: front post, diagonal support and ground/base edge.
  function makeGoalSideNetGeometry(THREE, height, depth, side, z, tile) {
    var positions = [
      0, 0, z,
      0, height, z,
      side * depth, 0, z
    ];
    var uvs = [
      0, 0,
      0, height / tile,
      depth / tile, 0
    ];
    return makeGoalNetGeometry(THREE, positions, uvs, [0, 1, 2]);
  }

  // Football goals are decorative low-poly frames inside the original pitch
  // outline (the data football fields are axis-aligned, rotationY = 0).
  function buildGoal(THREE, field, side, frameMaterial, netMaterial) {
    var GOAL_WIDTH = 4.2;
    var GOAL_HEIGHT = 2.0;
    var GOAL_DEPTH = 1.0;
    var GOAL_INSET = 1.3;
    var group = new THREE.Group();
    group.name = 'field:' + field.id + ':goal:' + (side >= 0 ? '+x' : '-x');
    group.position.set(field.x + side * (field.width / 2 - GOAL_INSET), 0.05, field.z);
    var postGeometry = new THREE.BoxGeometry(0.12, GOAL_HEIGHT, 0.12);
    var leftPost = new THREE.Mesh(postGeometry, frameMaterial);
    leftPost.name = 'goal-post-left';
    leftPost.position.set(0, GOAL_HEIGHT / 2, -GOAL_WIDTH / 2);
    leftPost.castShadow = true;
    group.add(leftPost);
    var rightPost = new THREE.Mesh(postGeometry, frameMaterial);
    rightPost.name = 'goal-post-right';
    rightPost.position.set(0, GOAL_HEIGHT / 2, GOAL_WIDTH / 2);
    rightPost.castShadow = true;
    group.add(rightPost);
    var crossbar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, GOAL_WIDTH + 0.12), frameMaterial);
    crossbar.name = 'goal-crossbar';
    crossbar.position.set(0, GOAL_HEIGHT, 0);
    crossbar.castShadow = true;
    group.add(crossbar);
    var supportLength = Math.sqrt(GOAL_DEPTH * GOAL_DEPTH + GOAL_HEIGHT * GOAL_HEIGHT);
    var supportGeometry = new THREE.BoxGeometry(supportLength, 0.08, 0.08);
    var supportAngle = Math.atan2(-GOAL_HEIGHT, side * GOAL_DEPTH);
    var zSigns = [-1, 1];
    for (var k = 0; k < zSigns.length; k++) {
      var support = new THREE.Mesh(supportGeometry, frameMaterial);
      support.name = 'goal-support';
      support.position.set(side * GOAL_DEPTH / 2, GOAL_HEIGHT / 2, zSigns[k] * GOAL_WIDTH / 2);
      support.rotation.z = supportAngle;
      group.add(support);
    }
    var backBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, GOAL_WIDTH), frameMaterial);
    backBar.name = 'goal-back-bar';
    backBar.position.set(side * GOAL_DEPTH, 0.04, 0);
    group.add(backBar);
    // Nets follow the existing frame: the back net slopes from the crossbar to
    // the rear bottom bar (side edges along the diagonal supports), and the side
    // nets close the triangles between front post, support and ground edge.
    var GOAL_NET_TILE = 1.8;
    var backNet = new THREE.Mesh(makeGoalBackNetGeometry(THREE, GOAL_WIDTH, GOAL_HEIGHT, GOAL_DEPTH, side, GOAL_NET_TILE), netMaterial);
    backNet.name = 'goal-net';
    group.add(backNet);
    var sideNetZ = [-GOAL_WIDTH / 2, GOAL_WIDTH / 2];
    var sideNetNames = ['goal-net-side-left', 'goal-net-side-right'];
    for (var sn = 0; sn < sideNetZ.length; sn++) {
      var sideNet = new THREE.Mesh(makeGoalSideNetGeometry(THREE, GOAL_HEIGHT, GOAL_DEPTH, side, sideNetZ[sn], GOAL_NET_TILE), netMaterial);
      sideNet.name = sideNetNames[sn];
      group.add(sideNet);
    }
    // M5-1: static collision for the solid frame only. The player collision world
    // is 2D (XZ), so the vertical posts/supports and the crossbar contribute their
    // ground footprint; no goal or field bounding box is registered. The pitch,
    // the surrounding roads, NPC routes and all five chests stay outside these
    // thin frame strips.
    var frameColliders = [];
    function addFrameCollider(name, localX, localZ, width, depth) {
      frameColliders.push({
        id: group.name + ':' + name,
        name: name,
        x: group.position.x + localX,
        z: group.position.z + localZ,
        width: width,
        depth: depth,
        rotationY: 0
      });
    }
    addFrameCollider('post-left', 0, -GOAL_WIDTH / 2, 0.12, 0.12);
    addFrameCollider('post-right', 0, GOAL_WIDTH / 2, 0.12, 0.12);
    addFrameCollider('crossbar', 0, 0, 0.12, GOAL_WIDTH + 0.12);
    addFrameCollider('support-left', side * GOAL_DEPTH / 2, -GOAL_WIDTH / 2, GOAL_DEPTH, 0.08);
    addFrameCollider('support-right', side * GOAL_DEPTH / 2, GOAL_WIDTH / 2, GOAL_DEPTH, 0.08);
    addFrameCollider('back-bar', side * GOAL_DEPTH, 0, 0.08, GOAL_WIDTH);
    group.userData = { kind: 'football-goal', decorative: true, colliders: frameColliders };
    return group;
  }

  // ---- M4-4: road surfaces (continuous mitred ribbons) + procedural curb overlay ----
  // Each road gets its own surface height (highest: through roads, lowest: side
  // roads) plus a matching polygon offset, so crossing/overlapping roads never
  // share a coplanar layer. Curbs are painted into one road-network CanvasTexture
  // overlay (union footprint minus union of inset footprints), so they follow the
  // real road outline, clip cleanly at junction mouths and never create loose 3D
  // curb fragments. No junction discs are generated.
  var ROAD_SURFACE_BASE_Y = 0.045;
  var ROAD_SURFACE_Y_STEP = 0.003;
  var ROAD_SURFACE_PRIORITY = {
    'liyuan-road': 0,
    'xuetang-road': 1,
    'ruohai-ring': 2,
    'linyin-road': 3,
    'yixian-avenue': 4
  };
  var ROAD_CURB_WIDTH_RATIO = 0.085;
  var ROAD_CURB_MIN_WIDTH = 0.24;
  var ROAD_CURB_MAX_WIDTH = 0.38;
  var ROAD_CURB_OVERLAY_Y = 0.058;
  var ROAD_CURB_OVERLAY_WIDTH = 4096;
  var ROAD_CURB_OVERLAY_HEIGHT = 2048;
  var ROAD_CURB_OVERLAY_MARGIN = 2;
  var ROAD_TILE_METERS = 4;
  // Circular plazas sit (visually) above the road network; this offset is only
  // a draw height and never changes plaza coordinates, radius, collision or
  // walkability.
  var PLAZA_SURFACE_Y = 0.075;
  var PLAZA_SKIRT_TOP_Y = 0.074;

  function roadPriority(road) {
    var priority = ROAD_SURFACE_PRIORITY[road.id];
    return typeof priority === 'number' ? priority : 0;
  }

  function roadSurfaceY(road) {
    return ROAD_SURFACE_BASE_Y + roadPriority(road) * ROAD_SURFACE_Y_STEP;
  }

  function roadCurbWidth(road) {
    return Math.max(ROAD_CURB_MIN_WIDTH, Math.min(ROAD_CURB_MAX_WIDTH, road.width * ROAD_CURB_WIDTH_RATIO));
  }

  // Offset a polyline vertex perpendicular to the road. Positive offsets go to
  // the left of travel, negative to the right; mitre joins make consecutive
  // ribbon quads share their cross-section edge (no overlaps, no wedge gaps).
  function offsetRoadPoint(points, index, offset) {
    var n = points.length;
    var cur = points[index];
    var inDx, inDz, outDx, outDz;
    if (index > 0) {
      var prev = points[index - 1];
      inDx = cur[0] - prev[0];
      inDz = cur[1] - prev[1];
    } else if (n > 1) {
      inDx = points[1][0] - cur[0];
      inDz = points[1][1] - cur[1];
    } else {
      return [cur[0], cur[1]];
    }
    if (index < n - 1) {
      var next = points[index + 1];
      outDx = next[0] - cur[0];
      outDz = next[1] - cur[1];
    } else {
      outDx = inDx;
      outDz = inDz;
    }
    var inLen = Math.hypot(inDx, inDz) || 1;
    var outLen = Math.hypot(outDx, outDz) || 1;
    inDx /= inLen; inDz /= inLen; outDx /= outLen; outDz /= outLen;
    var inNx = -inDz, inNz = inDx;
    var outNx = -outDz, outNz = outDx;
    var mx = inNx + outNx;
    var mz = inNz + outNz;
    var ml = Math.hypot(mx, mz);
    if (ml < 1e-6) { mx = outNx; mz = outNz; ml = 1; }
    mx /= ml; mz /= ml;
    var dot = outNx * mx + outNz * mz;
    if (dot < 0.25) dot = 0.25;
    var sign = offset >= 0 ? 1 : -1;
    var distance = Math.abs(offset) / dot;
    return [cur[0] + mx * sign * distance, cur[1] + mz * sign * distance];
  }

  // True inside a road's ribbon footprint (per-segment rectangle, no round end
  // caps), expanded by margin; used to detect true dead-end road endpoints.
  function pointInRoadFootprint(px, pz, road, margin) {
    var half = road.width / 2 + margin;
    var points = road.points;
    for (var i = 0; i + 1 < points.length; i++) {
      var ax = points[i][0], az = points[i][1];
      var dx = points[i + 1][0] - ax, dz = points[i + 1][1] - az;
      var l2 = dx * dx + dz * dz;
      if (l2 < 1e-12) continue;
      var t = ((px - ax) * dx + (pz - az) * dz) / l2;
      if (t < -1e-6 || t > 1 + 1e-6) continue;
      var ct = Math.max(0, Math.min(1, t));
      if (Math.hypot(px - (ax + dx * ct), pz - (az + dz * ct)) <= half) return true;
    }
    return false;
  }

  function makeRoadRibbonGeometry(THREE, road, roadY) {
    var points = road.points;
    var half = road.width / 2;
    var positions = [];
    var uvs = [];
    var indices = [];
    var distance = 0;
    for (var i = 0; i < points.length; i++) {
      if (i > 0) distance += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
      var left = offsetRoadPoint(points, i, half);
      var right = offsetRoadPoint(points, i, -half);
      positions.push(left[0], roadY, left[1], right[0], roadY, right[1]);
      uvs.push(0, distance / ROAD_TILE_METERS, 1, distance / ROAD_TILE_METERS);
    }
    for (i = 0; i < points.length - 1; i++) {
      var a = i * 2;
      var b = a + 1;
      var c = (i + 1) * 2;
      var d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
    var geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  function roadOverlayBounds(roads) {
    var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (var i = 0; i < roads.length; i++) {
      var road = roads[i];
      var pad = road.width / 2 + roadCurbWidth(road) + ROAD_CURB_OVERLAY_MARGIN;
      for (var j = 0; j < road.points.length; j++) {
        minX = Math.min(minX, road.points[j][0] - pad);
        maxX = Math.max(maxX, road.points[j][0] + pad);
        minZ = Math.min(minZ, road.points[j][1] - pad);
        maxZ = Math.max(maxZ, road.points[j][1] + pad);
      }
    }
    return { minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ };
  }

  function roadEndpointCoveredByOther(road, endIndex, roads) {
    var p = road.points[endIndex];
    for (var i = 0; i < roads.length; i++) {
      if (roads[i] === road) continue;
      if (pointInRoadFootprint(p[0], p[1], roads[i], 0)) return true;
    }
    return false;
  }

  function paintRoadCurbOverlayTexture(ctx, W, H, roads, bounds) {
    var rangeX = Math.max(1e-6, bounds.maxX - bounds.minX);
    var rangeZ = Math.max(1e-6, bounds.maxZ - bounds.minZ);
    function tx(x) { return (x - bounds.minX) / rangeX * W; }
    function tz(z) { return (z - bounds.minZ) / rangeZ * H; }
    function traceRibbon(road, inset) {
      var points = road.points;
      var distance = road.width / 2 - inset;
      var left = [];
      var right = [];
      for (var i = 0; i < points.length; i++) {
        left.push(offsetRoadPoint(points, i, distance));
        right.push(offsetRoadPoint(points, i, -distance));
      }
      ctx.beginPath();
      ctx.moveTo(tx(left[0][0]), tz(left[0][1]));
      for (i = 1; i < left.length; i++) ctx.lineTo(tx(left[i][0]), tz(left[i][1]));
      for (i = right.length - 1; i >= 0; i--) ctx.lineTo(tx(right[i][0]), tz(right[i][1]));
      ctx.closePath();
    }
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = M4_4_COLORS.roadCurb;
    // 1) Union of every road footprint, in curb colour.
    ctx.globalCompositeOperation = 'source-over';
    for (var r = 0; r < roads.length; r++) {
      traceRibbon(roads[r], 0);
      ctx.fill();
    }
    // 2) Erase every road's interior. What remains is the outer curb band of the
    //    whole road network: no line can cross a junction mouth or overlap a
    //    neighbouring road.
    ctx.globalCompositeOperation = 'destination-out';
    for (r = 0; r < roads.length; r++) {
      traceRibbon(roads[r], roadCurbWidth(roads[r]));
      ctx.fill();
    }
    // 3) True dead ends get a transverse curb return. Shared endpoints do not,
    //    so junction mouths stay open.
    ctx.globalCompositeOperation = 'source-over';
    for (r = 0; r < roads.length; r++) {
      var road = roads[r];
      var points = road.points;
      var half = road.width / 2;
      var curb = roadCurbWidth(road);
      var ends = [0, points.length - 1];
      for (var e = 0; e < ends.length; e++) {
        var idx = ends[e];
        if (roadEndpointCoveredByOther(road, idx, roads)) continue;
        var p = points[idx];
        var neighbor = idx === 0 ? points[1] : points[points.length - 2];
        var vx = neighbor[0] - p[0];
        var vz = neighbor[1] - p[1];
        var len = Math.hypot(vx, vz) || 1;
        vx /= len;
        vz /= len;
        var l0 = offsetRoadPoint(points, idx, half);
        var r0 = offsetRoadPoint(points, idx, -half);
        var l1 = [l0[0] + vx * curb, l0[1] + vz * curb];
        var r1 = [r0[0] + vx * curb, r0[1] + vz * curb];
        ctx.beginPath();
        ctx.moveTo(tx(l0[0]), tz(l0[1]));
        ctx.lineTo(tx(l1[0]), tz(l1[1]));
        ctx.lineTo(tx(r1[0]), tz(r1[1]));
        ctx.lineTo(tx(r0[0]), tz(r0[1]));
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function makeRoadCurbOverlayGeometry(THREE, bounds, y) {
    var positions = [
      bounds.minX, y, bounds.minZ,
      bounds.maxX, y, bounds.minZ,
      bounds.maxX, y, bounds.maxZ,
      bounds.minX, y, bounds.maxZ
    ];
    var uvs = [0, 1, 1, 1, 1, 0, 0, 0];
    var geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex([0, 2, 1, 0, 3, 2]);
    geometry.computeVertexNormals();
    return geometry;
  }

  // ---- M4-5: procedural low-poly campus greenery (trees, shrubs, flower beds, lawn patches) ----
  // Everything here is decorative, and only the solid tree trunks and flower-bed
  // border rings are exposed to src/collision.js (M5-1). Low flower cups, blossoms,
  // lawn patches and the whole canopy stay non-colliding. The placement search keeps
  // a generous margin around every existing building, entrance, road, water body,
  // field, plaza, NPC loop, chest, the player spawn and the initial third-person
  // camera corridor. The same deterministic seed always produces the same planting
  // layout; no external model/texture is used.
  var VEGETATION_CONFIG = Object.freeze({
    seed: 'm4-5-campus-green-scenery-v3',
    broadleafCount: 84,
    coniferCount: 36,
    shrubCount: 180,
    lawnCount: 20,
    flowerBedCount: 9,
    maxAttempts: 120000,
    canopyGap: 0.25,
    plantGap: 0.18,
    // The land plane is flat at y=0. Flat lawn decals use polygonOffset instead
    // of a vertical gap, so every planted bottom sits exactly on that plane.
    groundY: 0,
    // Low four-sided flower-bed curb (0.15 high) plus a slightly wider 0.03 cap,
    // for a total border top at 0.18. The soil floor at 0.10 stays below that
    // top while the existing leaf cups and blossoms keep their layout/shapes.
    flowerBedBorderHeight: 0.15,
    flowerBedBorderWidth: 0.10,
    flowerBedCopingHeight: 0.03,
    flowerBedCopingWidth: 0.14,
    flowerBedSoilHeight: 0.10,
    // Low flower-bed leaf cups and low flowering shrub cups. The leaf bases are
    // 0.08-0.18 tall; flower-bed cups are lifted by flowerBedSoilHeight so they
    // sit on the raised soil floor while keeping their layout and shapes.
    leafMinHeight: 0.08,
    leafMaxHeight: 0.16,
    shrubMinHeight: 0.10,
    shrubMaxHeight: 0.17,
    shrubMinRadius: 0.25,
    shrubMaxRadius: 0.55,
    // Mirrors PLAYER_CONFIG.spawn and the initial CAMERA_CONFIG pose in src/player.js.
    // These values are used only to keep the resting view clear of tall plants.
    spawnX: -22,
    spawnZ: 0,
    cameraYaw: -0.35,
    cameraPitch: 0.58,
    cameraDistance: 24
  });

  // Extra clearances beyond the plant's own footprint radius. They are conservative
  // on purpose: clearance is preferable to accidental visual intersection.
  var VEGETATION_CLEARANCE = Object.freeze({
    tree: Object.freeze({ building: 0.7, entrance: 4.5, road: 0.9, water: 0.9, field: 0.65, plaza: 0.85, boundary: 1.5, chest: 6.0, npc: 2.6, spawn: 9.0, camera: 6.0, view: 3.2 }),
    shrub: Object.freeze({ building: 0.6, entrance: 3.5, road: 0.7, water: 0.8, field: 0.6, plaza: 0.7, boundary: 1.2, chest: 5.5, npc: 2.2, spawn: 8.0, camera: 5.0, view: 2.6 }),
    flowerBed: Object.freeze({ building: 0.9, entrance: 4.0, road: 0.8, water: 1.0, field: 0.8, plaza: 1.0, boundary: 1.4, chest: 5.8, npc: 2.4, spawn: 8.5, camera: 5.0, view: 2.8 }),
    lawn: Object.freeze({ building: 0.9, entrance: 3.2, road: 0.8, water: 0.9, field: 0.8, plaza: 1.0, boundary: 1.4, chest: 5.0, npc: 2.0, spawn: 8.0, camera: 4.5, view: 2.5 })
  });

  var VEGETATION_PALETTE = Object.freeze({
    broadleaf: [0x2f6d42, 0x367a48, 0x3f8650, 0x498f55, 0x2d6846, 0x4c955c],
    conifer: [0x215640, 0x27614a, 0x2d6b50, 0x1f503c],
    shrub: [0x3a6847, 0x426f4d, 0x4a7752, 0x356043, 0x507e56],
    lawn: [0x3c7748, 0x437f4c, 0x4b8650, 0x538c56, 0x477b47],
    bedLeaves: [0x3c684a, 0x446f50, 0x4b7754, 0x365f44, 0x527d57],
    // Low-saturation pastel blossoms: pink, white, pale yellow, soft orange,
    // light lavender, muted red and a pale rose accent.
    flowers: [0xe3a7b3, 0xf0ece2, 0xe7d08d, 0xe4b07e, 0xc3aedb, 0xd98f8c, 0xdcaaa0],
    bedRim: [0x8a7e6c, 0x998b76, 0x817968],
    bedCoping: [0xa69a85, 0xb0a48e, 0x998d79],
    bedSoil: [0x5c5344, 0x665b4a, 0x544b3d]
  });

  function vegetationPickDistinctColors(rng, palette, count) {
    var pool = palette.slice();
    var picked = [];
    while (picked.length < count && pool.length) {
      var index = Math.floor(rng() * pool.length);
      picked.push(pool.splice(index, 1)[0]);
    }
    return picked;
  }

  function vegetationPointInPolygon(x, z, polygon) {
    var inside = false;
    for (var i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      var xi = polygon[i][0], zi = polygon[i][1];
      var xj = polygon[j][0], zj = polygon[j][1];
      if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) inside = !inside;
    }
    return inside;
  }

  function vegetationPointSegmentDistance(px, pz, ax, az, bx, bz) {
    var dx = bx - ax;
    var dz = bz - az;
    var len2 = dx * dx + dz * dz;
    var t = len2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    var qx = ax + t * dx;
    var qz = az + t * dz;
    return Math.hypot(px - qx, pz - qz);
  }

  function vegetationPolylineDistance(x, z, points, closed) {
    if (!points || points.length < 2) return Infinity;
    var best = Infinity;
    var edgeCount = closed ? points.length : points.length - 1;
    for (var i = 0; i < edgeCount; i++) {
      var a = points[i];
      var b = points[(i + 1) % points.length];
      var d = vegetationPointSegmentDistance(x, z, a[0], a[1], b[0], b[1]);
      if (d < best) best = d;
    }
    return best;
  }

  function vegetationDistanceToBuilding(x, z, building) {
    var dx = x - building.x;
    var dz = z - building.z;
    var lx = dx * building.cos - dz * building.sin;
    var lz = dx * building.sin + dz * building.cos;
    var qx = Math.max(-building.hw, Math.min(building.hw, lx));
    var qz = Math.max(-building.hd, Math.min(building.hd, lz));
    return Math.hypot(lx - qx, lz - qz);
  }

  function buildVegetationContext(data) {
    var buildings = data.buildings.map(function (b) {
      var rotation = b.rotationY || 0;
      return {
        x: b.x,
        z: b.z,
        hw: b.width / 2,
        hd: b.depth / 2,
        cos: Math.cos(rotation),
        sin: Math.sin(rotation)
      };
    });

    // Primary-facade centre of each building, matching BUILDING_PRIMARY_FACES. This
    // is the entrance-facing protected spot; the player can still reach every door.
    var doors = data.buildings.map(function (b) {
      var face = BUILDING_PRIMARY_FACES[b.id] || '+z';
      var hw = b.width / 2;
      var hd = b.depth / 2;
      var lx = 0;
      var lz = 0;
      if (face === '+x') lx = hw;
      else if (face === '-x') lx = -hw;
      else if (face === '+z') lz = hd;
      else lz = -hd;
      var rotation = b.rotationY || 0;
      var cos = Math.cos(rotation);
      var sin = Math.sin(rotation);
      return {
        id: b.id,
        x: b.x + lx * cos + lz * sin,
        z: b.z - lx * sin + lz * cos
      };
    });

    var roads = data.roads.map(function (road) {
      return { width: road.width, points: road.points };
    });
    var waters = data.waters.map(function (water) {
      return waterFootprintPoints(water);
    });
    var fields = data.fields.map(function (field) {
      if (field.shape === 'ellipse') {
        return ellipsePoints(field.x, field.z, field.rx, field.rz, field.rotationY || 0, 40);
      }
      return rectPoints(field.x, field.z, field.width, field.depth, field.rotationY || 0);
    });
    var plazas = data.plazas.map(function (plaza) {
      if (plaza.shape === 'circle') {
        return ellipsePoints(plaza.x, plaza.z, plaza.radius, plaza.radius, 0, 36);
      }
      return rectPoints(plaza.x, plaza.z, plaza.width, plaza.depth, plaza.rotationY || 0);
    });
    var npcPaths = (data.npcPaths || []).map(function (npc) {
      return (npc.waypoints || []).map(function (waypoint) {
        return [waypoint.x, waypoint.z];
      });
    });

    var spawn = { x: VEGETATION_CONFIG.spawnX, z: VEGETATION_CONFIG.spawnZ };
    var horizontal = Math.cos(VEGETATION_CONFIG.cameraPitch) * VEGETATION_CONFIG.cameraDistance;
    var initialCamera = {
      x: spawn.x + Math.sin(VEGETATION_CONFIG.cameraYaw) * horizontal,
      z: spawn.z + Math.cos(VEGETATION_CONFIG.cameraYaw) * horizontal
    };

    return {
      boundary: data.boundary,
      buildings: buildings,
      doors: doors,
      roads: roads,
      waters: waters,
      fields: fields,
      plazas: plazas,
      chests: data.chests,
      npcPaths: npcPaths,
      spawn: spawn,
      camera: initialCamera
    };
  }

  function vegetationSpotIsOpen(x, z, radius, kind, context) {
    var margin = VEGETATION_CLEARANCE[kind];
    var i, polygon;

    if (!vegetationPointInPolygon(x, z, context.boundary)) return false;
    if (vegetationPolylineDistance(x, z, context.boundary, true) < radius + margin.boundary) return false;

    for (i = 0; i < context.buildings.length; i++) {
      if (vegetationDistanceToBuilding(x, z, context.buildings[i]) < radius + margin.building) return false;
    }
    for (i = 0; i < context.doors.length; i++) {
      if (Math.hypot(x - context.doors[i].x, z - context.doors[i].z) < radius + margin.entrance) return false;
    }
    for (i = 0; i < context.roads.length; i++) {
      if (vegetationPolylineDistance(x, z, context.roads[i].points, false) - context.roads[i].width / 2 < radius + margin.road) return false;
    }
    for (i = 0; i < context.waters.length; i++) {
      polygon = context.waters[i];
      // The shore fence is inset inside each water footprint, so keeping the whole
      // plant footprint outside the water outline (plus this extra margin) also
      // guarantees a clear distance to every fence post/rail.
      if (vegetationPointInPolygon(x, z, polygon) || vegetationPolylineDistance(x, z, polygon, true) < radius + margin.water) return false;
    }
    for (i = 0; i < context.fields.length; i++) {
      polygon = context.fields[i];
      if (vegetationPointInPolygon(x, z, polygon) || vegetationPolylineDistance(x, z, polygon, true) < radius + margin.field) return false;
    }
    for (i = 0; i < context.plazas.length; i++) {
      polygon = context.plazas[i];
      if (vegetationPointInPolygon(x, z, polygon) || vegetationPolylineDistance(x, z, polygon, true) < radius + margin.plaza) return false;
    }
    for (i = 0; i < context.chests.length; i++) {
      if (Math.hypot(x - context.chests[i].x, z - context.chests[i].z) < radius + margin.chest) return false;
    }
    for (i = 0; i < context.npcPaths.length; i++) {
      if (vegetationPolylineDistance(x, z, context.npcPaths[i], true) < radius + margin.npc) return false;
    }
    if (Math.hypot(x - context.spawn.x, z - context.spawn.z) < radius + margin.spawn) return false;
    if (Math.hypot(x - context.camera.x, z - context.camera.z) < radius + margin.camera) return false;
    if (vegetationPointSegmentDistance(x, z, context.spawn.x, context.spawn.z, context.camera.x, context.camera.z) < radius + margin.view) return false;
    return true;
  }

  function vegetationMatrix(THREE, x, y, z, sx, sy, sz, yaw) {
    var position = new THREE.Vector3(x, y, z);
    var quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw || 0);
    var scale = new THREE.Vector3(sx, sy, sz);
    return new THREE.Matrix4().compose(position, quaternion, scale);
  }

  function addVegetationInstances(THREE, group, name, geometry, material, entries, castShadow) {
    if (!entries.length) return null;
    var mesh = new THREE.InstancedMesh(geometry, material, entries.length);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.castShadow = !!castShadow;
    mesh.receiveShadow = true;
    if (mesh.instanceMatrix && mesh.instanceMatrix.setUsage) {
      mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    }
    for (var i = 0; i < entries.length; i++) {
      mesh.setMatrixAt(i, entries[i].matrix);
      if (entries[i].color) mesh.setColorAt(i, entries[i].color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.userData = { decorative: true, collision: false };
    group.add(mesh);
    return mesh;
  }

  function buildVegetationGroup(THREE, data) {
    var rng = makeRngFromText(VEGETATION_CONFIG.seed);
    var context = buildVegetationContext(data);
    var bounds = data.bounds;
    var group = new THREE.Group();
    group.name = 'CampusGreenery';
    var staticColliders = { circles: [], boxes: [] };

    function samplePoint() {
      return {
        x: bounds.minX + 2 + rng() * (bounds.maxX - bounds.minX - 4),
        z: bounds.minZ + 2 + rng() * (bounds.maxZ - bounds.minZ - 4)
      };
    }

    function overlapsRadius(x, z, radius, list, gap) {
      for (var i = 0; i < list.length; i++) {
        var dx = x - list[i].x;
        var dz = z - list[i].z;
        var minimum = radius + list[i].radius + gap;
        if (dx * dx + dz * dz < minimum * minimum) return true;
      }
      return false;
    }

    var trees = [];
    var plan = [
      { species: 'broadleaf', count: VEGETATION_CONFIG.broadleafCount },
      { species: 'conifer', count: VEGETATION_CONFIG.coniferCount }
    ];
    var planIndex, planItem, attempts, added, p, palette, ci, ci2, ci3, treeSize, treeRadius;
    for (planIndex = 0; planIndex < plan.length; planIndex++) {
      planItem = plan[planIndex];
      palette = planItem.species === 'conifer' ? VEGETATION_PALETTE.conifer : VEGETATION_PALETTE.broadleaf;
      attempts = 0;
      added = 0;
      while (added < planItem.count && attempts < VEGETATION_CONFIG.maxAttempts) {
        attempts++;
        p = samplePoint();
        treeSize = planItem.species === 'conifer' ? 0.90 + rng() * 0.28 : 0.90 + rng() * 0.32;
        // Exact horizontal canopy radius of this species/size. The upper broadleaf
        // dome and every conifer tier stay inside this radius.
        treeRadius = (planItem.species === 'conifer' ? 1.55 : 1.85) * treeSize + 0.02;
        if (!vegetationSpotIsOpen(p.x, p.z, treeRadius, 'tree', context)) continue;
        if (overlapsRadius(p.x, p.z, treeRadius, trees, VEGETATION_CONFIG.canopyGap)) continue;
        ci = Math.floor(rng() * palette.length);
        ci2 = Math.floor(rng() * palette.length);
        ci3 = Math.floor(rng() * palette.length);
        trees.push({
          x: p.x,
          z: p.z,
          species: planItem.species,
          size: treeSize,
          radius: treeRadius,
          yaw: rng() * Math.PI * 2,
          colors: [palette[ci], palette[ci2], palette[ci3]]
        });
        added++;
      }
    }

    var shrubs = [];
    attempts = 0;
    var sx, sz, sy, shrubRadius, shrubColor, shrubFlowerColors;
    while (shrubs.length < VEGETATION_CONFIG.shrubCount && attempts < VEGETATION_CONFIG.maxAttempts) {
      attempts++;
      p = samplePoint();
      // Low, small leafy cups instead of waist-high green boulders. Width stays
      // in the 0.5-1.1 band and the leaf base top stays at/below 0.17.
      sx = VEGETATION_CONFIG.shrubMinRadius + rng() * (VEGETATION_CONFIG.shrubMaxRadius - VEGETATION_CONFIG.shrubMinRadius);
      sz = VEGETATION_CONFIG.shrubMinRadius + rng() * (VEGETATION_CONFIG.shrubMaxRadius - VEGETATION_CONFIG.shrubMinRadius);
      sy = VEGETATION_CONFIG.shrubMinHeight + rng() * (VEGETATION_CONFIG.shrubMaxHeight - VEGETATION_CONFIG.shrubMinHeight);
      shrubRadius = Math.max(sx, sz);
      shrubColor = VEGETATION_PALETTE.shrub[Math.floor(rng() * VEGETATION_PALETTE.shrub.length)];
      if (!vegetationSpotIsOpen(p.x, p.z, shrubRadius, 'shrub', context)) continue;
      if (overlapsRadius(p.x, p.z, shrubRadius, shrubs, VEGETATION_CONFIG.plantGap)) continue;
      // Keep every shrub wholly outside the neighbouring tree's entire canopy.
      if (overlapsRadius(p.x, p.z, shrubRadius, trees, VEGETATION_CONFIG.canopyGap)) continue;
      shrubFlowerColors = vegetationPickDistinctColors(rng, VEGETATION_PALETTE.flowers, rng() < 0.4 ? 3 : 2);
      shrubs.push({
        x: p.x,
        z: p.z,
        sx: sx,
        sy: sy,
        sz: sz,
        radius: shrubRadius,
        yaw: rng() * Math.PI * 2,
        color: shrubColor,
        flowerColors: shrubFlowerColors
      });
    }

    var beds = [];
    attempts = 0;
    var length, width, bedRadius, bedFlowerColors, rimColor, rimIndex, copingColor, soilColor, bedOverlap, bi;
    while (beds.length < VEGETATION_CONFIG.flowerBedCount && attempts < VEGETATION_CONFIG.maxAttempts) {
      attempts++;
      p = samplePoint();
      length = 2.8 + rng() * 1.8;
      width = 1.15 + rng() * 0.65;
      bedRadius = Math.hypot(length / 2, width / 2) + 0.15;
      if (!vegetationSpotIsOpen(p.x, p.z, bedRadius, 'flowerBed', context)) continue;
      bedOverlap = false;
      for (bi = 0; bi < beds.length; bi++) {
        if (Math.hypot(p.x - beds[bi].x, p.z - beds[bi].z) < bedRadius + beds[bi].radius + 1.2) {
          bedOverlap = true;
          break;
        }
      }
      if (bedOverlap) continue;
      if (overlapsRadius(p.x, p.z, bedRadius, trees, VEGETATION_CONFIG.canopyGap)) continue;
      if (overlapsRadius(p.x, p.z, bedRadius, shrubs, VEGETATION_CONFIG.plantGap)) continue;
      bedFlowerColors = vegetationPickDistinctColors(rng, VEGETATION_PALETTE.flowers, 3);
      // Same single RNG draw as before; coping/soil reuse this index so the
      // existing bed, shrub, leaf-cluster and blossom layout does not shift.
      rimIndex = Math.floor(rng() * VEGETATION_PALETTE.bedRim.length);
      rimColor = VEGETATION_PALETTE.bedRim[rimIndex];
      copingColor = VEGETATION_PALETTE.bedCoping[rimIndex % VEGETATION_PALETTE.bedCoping.length];
      soilColor = VEGETATION_PALETTE.bedSoil[rimIndex % VEGETATION_PALETTE.bedSoil.length];
      beds.push({
        x: p.x,
        z: p.z,
        length: length,
        width: width,
        radius: bedRadius,
        yaw: (rng() < 0.5 ? 0 : Math.PI / 2) + (rng() - 0.5) * 0.24,
        rimColor: rimColor,
        copingColor: copingColor,
        soilColor: soilColor,
        flowerColors: bedFlowerColors
      });
    }

    var lawns = [];
    attempts = 0;
    var rx, rz, lawnRadius, lawnOverlap, lawnColor;
    while (lawns.length < VEGETATION_CONFIG.lawnCount && attempts < VEGETATION_CONFIG.maxAttempts) {
      attempts++;
      p = samplePoint();
      rx = 2.0 + rng() * 2.0;
      rz = 1.45 + rng() * 1.65;
      lawnRadius = Math.max(rx, rz);
      lawnColor = VEGETATION_PALETTE.lawn[Math.floor(rng() * VEGETATION_PALETTE.lawn.length)];
      if (!vegetationSpotIsOpen(p.x, p.z, lawnRadius, 'lawn', context)) continue;
      lawnOverlap = false;
      for (bi = 0; bi < lawns.length; bi++) {
        if (Math.hypot(p.x - lawns[bi].x, p.z - lawns[bi].z) < lawnRadius + lawns[bi].radius + 0.8) {
          lawnOverlap = true;
          break;
        }
      }
      if (lawnOverlap) continue;
      // Flat lawn colour patches stay in truly open grass: no canopy, shrub,
      // border, trunk or other patch shares their footprint.
      if (overlapsRadius(p.x, p.z, lawnRadius, trees, VEGETATION_CONFIG.plantGap)) continue;
      if (overlapsRadius(p.x, p.z, lawnRadius, shrubs, VEGETATION_CONFIG.plantGap)) continue;
      if (overlapsRadius(p.x, p.z, lawnRadius, beds, VEGETATION_CONFIG.plantGap)) continue;
      lawns.push({
        x: p.x,
        z: p.z,
        rx: rx,
        rz: rz,
        radius: lawnRadius,
        yaw: rng() * Math.PI * 2,
        color: lawnColor
      });
    }

    var unitBoxGeometry = new THREE.BoxGeometry(1, 1, 1);
    var trunkGeometry = new THREE.CylinderGeometry(0.16, 0.24, 1, 6, 1, false);
    var canopyGeometry = new THREE.IcosahedronGeometry(1, 0);
    var coniferGeometry = new THREE.ConeGeometry(1, 1, 7, 1, false);
    // Flat-bottomed upper hemisphere: the exact y=0 base lets shrubs touch the
    // land plane and lets flower-bed leaf cups sit exactly on the raised soil.
    var leafGeometry = new THREE.SphereGeometry(1, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2);
    var lawnGeometry = new THREE.CircleGeometry(1, 9);
    lawnGeometry.rotateX(-Math.PI / 2);
    var flowerGeometry = new THREE.IcosahedronGeometry(0.055, 0);

    var foliageMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0,
      flatShading: true
    });
    foliageMaterial.name = 'vegetation:foliage';
    var trunkMaterial = new THREE.MeshStandardMaterial({
      color: 0x6a5138,
      roughness: 0.98,
      metalness: 0,
      flatShading: true
    });
    trunkMaterial.name = 'vegetation:trunk';
    var bedBorderMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0,
      flatShading: true
    });
    bedBorderMaterial.name = 'vegetation:flower-bed-border';
    var bedSoilMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.99,
      metalness: 0,
      flatShading: true
    });
    bedSoilMaterial.name = 'vegetation:flower-bed-soil';
    var lawnMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0,
      flatShading: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -8
    });
    lawnMaterial.name = 'vegetation:lawn';

    var groundY = VEGETATION_CONFIG.groundY;
    var wallH = VEGETATION_CONFIG.flowerBedBorderHeight;
    var wallW = VEGETATION_CONFIG.flowerBedBorderWidth;
    var capH = VEGETATION_CONFIG.flowerBedCopingHeight;
    var capW = VEGETATION_CONFIG.flowerBedCopingWidth;
    var soilTopY = VEGETATION_CONFIG.flowerBedSoilHeight;
    var trunkItems = [];
    var broadleafItems = [];
    var coniferItems = [];
    var shrubItems = [];
    var lawnItems = [];
    var borderItems = [];
    var soilItems = [];
    var leafClusterItems = [];
    var flowerItems = [];
    var flowerBudItems = [];
    var s, trunkH, ox, oz;

    // Scatter a tiny mixed-colour blossom mini-cluster over one low leaf cup.
    // The colors array is always distinct, and blossoms start at alternating
    // positions, so even a two-flower cluster is not monochrome.
    function addMiniFlowerCluster(cx, cz, baseY, radiusX, radiusZ, leafHeight, yaw, flowerCount, colors) {
      var cosYaw = Math.cos(yaw);
      var sinYaw = Math.sin(yaw);
      for (var fi = 0; fi < flowerCount; fi++) {
        var radial = 0.14 + rng() * 0.38;
        var angle = rng() * Math.PI * 2;
        var localX = radiusX * radial * Math.cos(angle);
        var localZ = radiusZ * radial * Math.sin(angle);
        var flowerX = cx + localX * cosYaw + localZ * sinYaw;
        var flowerZ = cz - localX * sinYaw + localZ * cosYaw;
        var surfaceY = baseY + leafHeight * Math.sqrt(Math.max(0, 1 - radial * radial));
        var flowerColor = colors[fi % colors.length];

        if (rng() < 0.72) {
          var blossomScale = 0.62 + rng() * 0.62;
          flowerItems.push({
            matrix: vegetationMatrix(THREE, flowerX, surfaceY + 0.055 * blossomScale * 0.35, flowerZ, blossomScale, blossomScale * 0.9, blossomScale, rng() * Math.PI * 2),
            color: new THREE.Color(flowerColor)
          });
        } else {
          var budScale = 0.75 + rng() * 0.35;
          var budHeight = 0.065 + rng() * 0.035;
          var budRadius = (0.036 + rng() * 0.018) * budScale;
          flowerBudItems.push({
            matrix: vegetationMatrix(THREE, flowerX, surfaceY + budHeight / 2 - 0.008, flowerZ, budRadius, budHeight, budRadius, rng() * Math.PI * 2),
            color: new THREE.Color(flowerColor)
          });
        }
      }
    }

    trees.forEach(function (tree, treeIndex) {
      s = tree.size;
      // Collision follows the visible trunk base (CylinderGeometry bottom radius
      // 0.24, scaled by the same X/Z factor as the trunk mesh), plus a 0.02
      // cushion. The canopy is never part of the collider.
      staticColliders.circles.push({
        id: 'tree:' + treeIndex,
        x: tree.x,
        z: tree.z,
        radius: 0.24 * s * (tree.species === 'conifer' ? 0.85 : 1) + 0.02
      });
      if (tree.species === 'conifer') {
        trunkH = 2.1 * s;
        trunkItems.push({ matrix: vegetationMatrix(THREE, tree.x, trunkH / 2, tree.z, 0.85 * s, trunkH, 0.85 * s, tree.yaw) });
        coniferItems.push({ matrix: vegetationMatrix(THREE, tree.x, trunkH + 0.9 * s, tree.z, 1.55 * s, 2.0 * s, 1.55 * s, tree.yaw), color: new THREE.Color(tree.colors[0]) });
        coniferItems.push({ matrix: vegetationMatrix(THREE, tree.x, trunkH + 1.7 * s, tree.z, 1.15 * s, 1.8 * s, 1.15 * s, tree.yaw + 0.4), color: new THREE.Color(tree.colors[1]) });
        coniferItems.push({ matrix: vegetationMatrix(THREE, tree.x, trunkH + 2.4 * s, tree.z, 0.75 * s, 1.6 * s, 0.75 * s, tree.yaw + 0.8), color: new THREE.Color(tree.colors[2]) });
      } else {
        trunkH = 2.7 * s;
        trunkItems.push({ matrix: vegetationMatrix(THREE, tree.x, trunkH / 2, tree.z, s, trunkH, s, tree.yaw) });
        broadleafItems.push({ matrix: vegetationMatrix(THREE, tree.x, trunkH + 0.8 * s, tree.z, 1.85 * s, 1.25 * s, 1.85 * s, tree.yaw), color: new THREE.Color(tree.colors[0]) });
        ox = Math.sin(tree.yaw) * 0.32 * s;
        oz = Math.cos(tree.yaw) * 0.32 * s;
        broadleafItems.push({ matrix: vegetationMatrix(THREE, tree.x + ox, trunkH + 1.45 * s, tree.z + oz, 1.2 * s, 0.95 * s, 1.2 * s, tree.yaw + 0.6), color: new THREE.Color(tree.colors[1]) });
      }
    });

    shrubs.forEach(function (shrub) {
      // The old large pure-green domes are now low, multi-colour flowering
      // ground shrub cups (width 0.5-1.1, leaf top <= 0.17).
      shrubItems.push({
        matrix: vegetationMatrix(THREE, shrub.x, groundY, shrub.z, shrub.sx, shrub.sy, shrub.sz, shrub.yaw),
        color: new THREE.Color(shrub.color)
      });
      addMiniFlowerCluster(shrub.x, shrub.z, groundY, shrub.sx, shrub.sz, shrub.sy, shrub.yaw, 2 + Math.floor(rng() * 3), shrub.flowerColors);
    });

    lawns.forEach(function (lawn) {
      // y=groundY: the patch is exactly grounded. polygonOffset supplies the
      // tiny depth preference over CampusLand instead of a floating vertical gap.
      lawnItems.push({
        matrix: vegetationMatrix(THREE, lawn.x, groundY, lawn.z, lawn.rx, 1, lawn.rz, lawn.yaw),
        color: new THREE.Color(lawn.color)
      });
    });

    beds.forEach(function (bed, bedIndex) {
      var bedCos = Math.cos(bed.yaw);
      var bedSin = Math.sin(bed.yaw);
      var innerHalfX = bed.length / 2 - wallW - 0.025;
      var innerHalfZ = bed.width / 2 - wallW - 0.025;

      function bedLocalX(lx, lz) { return bed.x + lx * bedCos + lz * bedSin; }
      function bedLocalZ(lx, lz) { return bed.z - lx * bedSin + lz * bedCos; }

      function addBedCollider(name, localX, localZ, width, depth) {
        staticColliders.boxes.push({
          id: 'flower-bed:' + bedIndex + ':' + name,
          name: name,
          x: bedLocalX(localX, localZ),
          z: bedLocalZ(localX, localZ),
          width: width,
          depth: depth,
          rotationY: bed.yaw
        });
      }

      function addBorderSegment(localX, localZ, sx, sy, sz, y, color) {
        borderItems.push({
          matrix: vegetationMatrix(THREE, bedLocalX(localX, localZ), y, bedLocalZ(localX, localZ), sx, sy, sz, bed.yaw),
          color: new THREE.Color(color)
        });
      }

      // Four low stone walls (0.15 high) with the long sides owning the corners
      // and the short sides fitting exactly between them. The 0.03-high coping
      // overhangs by 0.02 on each side and uses the same non-overlapping corner
      // logic, forming a continuous raised bed rim with no gaps or coplanar tops.
      addBorderSegment(0, bed.width / 2 - wallW / 2, bed.length, wallH, wallW, groundY + wallH / 2, bed.rimColor);
      addBorderSegment(0, -bed.width / 2 + wallW / 2, bed.length, wallH, wallW, groundY + wallH / 2, bed.rimColor);
      addBorderSegment(bed.length / 2 - wallW / 2, 0, wallW, wallH, bed.width - wallW * 2, groundY + wallH / 2, bed.rimColor);
      addBorderSegment(-bed.length / 2 + wallW / 2, 0, wallW, wallH, bed.width - wallW * 2, groundY + wallH / 2, bed.rimColor);

      var capOverhang = (capW - wallW) / 2;
      var outerLength = bed.length + capOverhang * 2;
      var outerWidth = bed.width + capOverhang * 2;
      var capY = groundY + wallH + capH / 2;
      // Only the raised stone border ring is solid. Four thin OBB strips match the
      // outer coping edges; the soil, leaf cups and blossoms inside are untouched.
      addBedCollider('border-north', 0, outerWidth / 2 - capW / 2, outerLength, capW);
      addBedCollider('border-south', 0, -outerWidth / 2 + capW / 2, outerLength, capW);
      addBedCollider('border-east', outerLength / 2 - capW / 2, 0, capW, outerWidth - capW * 2);
      addBedCollider('border-west', -outerLength / 2 + capW / 2, 0, capW, outerWidth - capW * 2);
      addBorderSegment(0, outerWidth / 2 - capW / 2, outerLength, capH, capW, capY, bed.copingColor);
      addBorderSegment(0, -outerWidth / 2 + capW / 2, outerLength, capH, capW, capY, bed.copingColor);
      addBorderSegment(outerLength / 2 - capW / 2, 0, capW, capH, outerWidth - capW * 2, capY, bed.copingColor);
      addBorderSegment(-outerLength / 2 + capW / 2, 0, capW, capH, outerWidth - capW * 2, capY, bed.copingColor);

      // A dark soil floor fills the raised interior just below the rim. Leaf cups
      // and blossoms keep their exact x/z layout, yaw, colours, sizes and shapes,
      // and are lifted together so their bases sit on this soil floor.
      soilItems.push({
        matrix: vegetationMatrix(THREE, bed.x, groundY + soilTopY / 2, bed.z, bed.length - wallW * 2, soilTopY, bed.width - wallW * 2, bed.yaw),
        color: new THREE.Color(bed.soilColor)
      });

      // Many small, low leaf cups instead of a few large green boulders. Each cup
      // is 0.36-0.84 wide, 0.08-0.16 of leaf height, and carries a mixed-colour
      // flower mini-cluster on its curved top.
      var clumpCount = 11 + Math.floor(rng() * 5);
      for (var li = 0; li < clumpCount; li++) {
        var leafRx = 0.20 + rng() * 0.22;
        var leafRz = 0.20 + rng() * 0.08;
        var leafH = VEGETATION_CONFIG.leafMinHeight + rng() * (VEGETATION_CONFIG.leafMaxHeight - VEGETATION_CONFIG.leafMinHeight);
        var leafLocalX = innerHalfX > leafRx ? -innerHalfX + leafRx + rng() * 2 * (innerHalfX - leafRx) : 0;
        var leafLocalZ = innerHalfZ > leafRz ? -innerHalfZ + leafRz + rng() * 2 * (innerHalfZ - leafRz) : 0;
        var leafColor = VEGETATION_PALETTE.bedLeaves[Math.floor(rng() * VEGETATION_PALETTE.bedLeaves.length)];
        leafClusterItems.push({
          // Align the elliptical cup with the bed frame so flower surface math
          // matches the actual leaf geometry exactly.
          matrix: vegetationMatrix(THREE, bedLocalX(leafLocalX, leafLocalZ), soilTopY, bedLocalZ(leafLocalX, leafLocalZ), leafRx, leafH, leafRz, bed.yaw),
          color: new THREE.Color(leafColor)
        });

        // Every leaf cup gets at least two differently coloured tiny blossoms;
        // no bare green clumps and no evenly spaced rows/grid.
        addMiniFlowerCluster(bedLocalX(leafLocalX, leafLocalZ), bedLocalZ(leafLocalX, leafLocalZ), soilTopY, leafRx, leafRz, leafH, bed.yaw, 2 + Math.floor(rng() * 3), bed.flowerColors);
      }
    });

    addVegetationInstances(THREE, group, 'vegetation:tree-trunks', trunkGeometry, trunkMaterial, trunkItems, true);
    addVegetationInstances(THREE, group, 'vegetation:broadleaf-canopies', canopyGeometry, foliageMaterial, broadleafItems, true);
    addVegetationInstances(THREE, group, 'vegetation:conifer-canopies', coniferGeometry, foliageMaterial, coniferItems, true);
    addVegetationInstances(THREE, group, 'vegetation:shrubs', leafGeometry, foliageMaterial, shrubItems, true);
    addVegetationInstances(THREE, group, 'vegetation:lawn-patches', lawnGeometry, lawnMaterial, lawnItems, false);
    addVegetationInstances(THREE, group, 'vegetation:flower-bed-borders', unitBoxGeometry, bedBorderMaterial, borderItems, true);
    addVegetationInstances(THREE, group, 'vegetation:flower-bed-soil', unitBoxGeometry, bedSoilMaterial, soilItems, false);
    addVegetationInstances(THREE, group, 'vegetation:flower-bed-leaves', leafGeometry, foliageMaterial, leafClusterItems, true);
    addVegetationInstances(THREE, group, 'vegetation:flowers', flowerGeometry, foliageMaterial, flowerItems, false);
    addVegetationInstances(THREE, group, 'vegetation:flower-buds', coniferGeometry, foliageMaterial, flowerBudItems, false);

    var broadleafCount = 0;
    for (var ti = 0; ti < trees.length; ti++) {
      if (trees[ti].species === 'broadleaf') broadleafCount++;
    }
    group.userData = {
      kind: 'decorative-vegetation',
      collision: 'partial',
      collisionScope: 'tree-trunks-and-flower-bed-borders',
      walkable: true,
      staticColliders: staticColliders,
      colliderCounts: {
        treeTrunks: staticColliders.circles.length,
        flowerBedBorderBoxes: staticColliders.boxes.length
      },
      counts: {
        trees: trees.length,
        broadleaf: broadleafCount,
        conifer: trees.length - broadleafCount,
        shrubs: shrubs.length,
        lawns: lawns.length,
        flowerBeds: beds.length,
        flowerClusters: shrubs.length + leafClusterItems.length,
        flowerBedBorderSegments: borderItems.length,
        flowerBedWallSegments: beds.length * 4,
        flowerBedCopingSegments: beds.length * 4,
        flowerBedSoilPanels: soilItems.length,
        flowerBedLeafClusters: leafClusterItems.length,
        flowerHeads: flowerItems.length,
        flowerBuds: flowerBudItems.length,
        flowers: flowerItems.length + flowerBudItems.length,
        instancedMeshes: group.children.length,
        instances: trunkItems.length + broadleafItems.length + coniferItems.length + shrubItems.length + lawnItems.length + borderItems.length + soilItems.length + leafClusterItems.length + flowerItems.length + flowerBudItems.length
      }
    };

    return group;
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
    var maxAnisotropy = renderer.capabilities && typeof renderer.capabilities.getMaxAnisotropy === 'function'
      ? Math.min(4, renderer.capabilities.getMaxAnisotropy())
      : 4;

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
    var campusLand = new THREE.Mesh(makeXZShapeGeometry(THREE, data.boundary, data.waters.map(waterFootprintPoints)), campusLandMaterial);
    campusLand.name = 'CampusLand';
    campusLand.position.y = 0;
    campusLand.receiveShadow = true;
    scene.add(campusLand);

    // ---- Waters: recessed blue-green surfaces, low-poly banks and slow ripples ----
    var waterMaterial = new THREE.MeshStandardMaterial({ color: STYLE.water, roughness: 0.68, metalness: 0 });
    waterMaterial.name = 'water:fallback';
    var waterGroup = new THREE.Group();
    waterGroup.name = 'WaterBodies';
    var waterRippleTexture = createWaterRippleTexture(THREE, maxAnisotropy, 'water-ripple-main');
    var waterRippleTexture2 = createWaterRippleTexture(THREE, maxAnisotropy, 'water-ripple-secondary');
    if (waterRippleTexture2) waterRippleTexture2.repeat.set(WATER_RIPPLE_TILE2_SCALE, WATER_RIPPLE_TILE2_SCALE);
    var waterRippleMaterial = null;
    var waterRippleMaterial2 = null;
    if (waterRippleTexture) {
      waterRippleMaterial = new THREE.MeshStandardMaterial({
        map: waterRippleTexture,
        transparent: true,
        opacity: 0.68,
        roughness: 0.78,
        metalness: 0,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      waterRippleMaterial.name = 'water:ripples';
    }
    if (waterRippleTexture2) {
      waterRippleMaterial2 = new THREE.MeshStandardMaterial({
        map: waterRippleTexture2,
        transparent: true,
        opacity: 0.46,
        roughness: 0.78,
        metalness: 0,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      waterRippleMaterial2.name = 'water:ripples-secondary';
    }
    var waterBedMaterial = new THREE.MeshStandardMaterial({ color: M4_4_COLORS.waterBed, roughness: 1, metalness: 0 });
    waterBedMaterial.name = 'water:bed';
    var waterBankMaterial = new THREE.MeshStandardMaterial({ color: M4_4_COLORS.waterBank, roughness: 0.96, metalness: 0, side: THREE.DoubleSide });
    waterBankMaterial.name = 'water:bank';
    var waterBankLipMaterial = new THREE.MeshStandardMaterial({ color: M4_4_COLORS.waterBankLip, roughness: 0.94, metalness: 0, side: THREE.DoubleSide });
    waterBankLipMaterial.name = 'water:bank-lip';
    var waterFenceMaterial = new THREE.MeshStandardMaterial({ color: 0x46524c, roughness: 0.93, metalness: 0 });
    waterFenceMaterial.name = 'water:fence';
    var waterLabels = [];
    var waterFenceSources = [];
    data.waters.forEach(function (w) {
      var pts = waterFootprintPoints(w);
      var labelAt = w.shape === 'polygon'
        ? polygonCentroid(w.polygon)
        : { x: w.x, z: w.z };
      var waterBounds = boundsOfPoints(pts);
      var waterTexture = createWaterTexture(THREE, w, pts, waterBounds, maxAnisotropy);
      // A light blue emissive keeps the lake blue (never black) through morning
      // and dusk while the opaque texture stays fixed under the scrolling ripples.
      var waterSurfaceMaterial = new THREE.MeshStandardMaterial(waterTexture
        ? { map: waterTexture, roughness: 0.7, metalness: 0, emissive: 0x1b5878, emissiveIntensity: 0.32 }
        : { color: STYLE.water, roughness: 0.68, metalness: 0, emissive: 0x1b5878, emissiveIntensity: 0.32 });
      waterSurfaceMaterial.name = 'water:surface:' + w.id;
      var waterGeometry = makeXZShapeGeometry(THREE, pts);
      normalizeWorldShapeUVs(waterGeometry, waterBounds);
      var mesh = new THREE.Mesh(waterGeometry, waterSurfaceMaterial);
      mesh.name = 'water:' + w.id;
      mesh.position.y = WATER_SURFACE_Y;
      mesh.receiveShadow = true;
      mesh.userData = { id: w.id, name: w.name, walkable: w.walkable, role: 'surface', surfaceY: WATER_SURFACE_Y };
      waterGroup.add(mesh);

      if ((waterRippleTexture && waterRippleMaterial) || (waterRippleTexture2 && waterRippleMaterial2)) {
        var rippleGeometry = waterGeometry.clone();
        setWorldTiledShapeUVs(rippleGeometry, WATER_RIPPLE_TILE_METERS);
        if (waterRippleTexture && waterRippleMaterial) {
          var rippleMesh = new THREE.Mesh(rippleGeometry, waterRippleMaterial);
          rippleMesh.name = 'water:' + w.id + ':ripples';
          rippleMesh.position.y = WATER_SURFACE_Y + 0.006;
          rippleMesh.renderOrder = 1;
          waterGroup.add(rippleMesh);
        }
        if (waterRippleTexture2 && waterRippleMaterial2) {
          var rippleMesh2 = new THREE.Mesh(rippleGeometry, waterRippleMaterial2);
          rippleMesh2.name = 'water:' + w.id + ':ripples-secondary';
          rippleMesh2.position.y = WATER_SURFACE_Y + 0.008;
          rippleMesh2.renderOrder = 2;
          waterGroup.add(rippleMesh2);
        }
      }

      // Dark bed closes the bottom of the recessed footprint.
      var bedGeometry = makeXZShapeGeometry(THREE, pts);
      var bedMesh = new THREE.Mesh(bedGeometry, waterBedMaterial);
      bedMesh.name = 'water:' + w.id + ':bed';
      bedMesh.position.y = WATER_BED_Y;
      bedMesh.receiveShadow = true;
      waterGroup.add(bedMesh);

      // Flat stone lip + short outer face + low-poly sloped revetment. All of it
      // stays inside the original lake outline; no collision data is added.
      var rimPoints = insetPolygonPoints(pts, WATER_BANK_RIM_INSET);
      var bottomPoints = insetPolygonPoints(pts, WATER_BANK_BOTTOM_INSET);
      var rimGeometry = makeWaterBankRimGeometry(THREE, pts, rimPoints, WATER_BANK_TOP_Y, WATER_BANK_TOP_Y - 0.026);
      var rimMesh = new THREE.Mesh(rimGeometry, waterBankLipMaterial);
      rimMesh.name = 'water:' + w.id + ':bank-rim';
      rimMesh.receiveShadow = true;
      waterGroup.add(rimMesh);
      var slopeGeometry = makeWaterBankSlopeGeometry(THREE, rimPoints, bottomPoints, WATER_BANK_TOP_Y, WATER_BED_Y);
      var slopeMesh = new THREE.Mesh(slopeGeometry, waterBankMaterial);
      slopeMesh.name = 'water:' + w.id + ':bank-wall';
      slopeMesh.receiveShadow = true;
      waterGroup.add(slopeMesh);

      waterLabels.push({ text: w.name, x: labelAt.x, z: labelAt.z });
      waterFenceSources.push({ water: w, points: pts });
    });
    var waterFenceLayout = collectWaterFenceLayout(waterFenceSources);
    buildWaterFenceGroup(THREE, waterFenceLayout, waterFenceMaterial, waterGroup);
    scene.add(waterGroup);

    // ---- Sports fields (lane-lined tracks, grass infields, striped football pitch) ----
    var fieldGroup = new THREE.Group();
    fieldGroup.name = 'SportsFields';
    var fieldLabels = [];
    var fieldLineMaterial = new THREE.MeshStandardMaterial({ color: 0xdfe5d7, roughness: 0.9, metalness: 0 });
    fieldLineMaterial.name = 'field:line';
    var trackSurfaceMaterial = null;
    var infieldMaterial = null;
    var footballMaterial = null;
    var goalFrameMaterial = null;
    var goalNetMaterial = null;
    var trackSkirtMaterial = new THREE.MeshStandardMaterial({ color: M4_4_COLORS.skirtTrack, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
    trackSkirtMaterial.name = 'field:track-skirt';
    var pitchSkirtMaterial = new THREE.MeshStandardMaterial({ color: M4_4_COLORS.skirtField, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
    pitchSkirtMaterial.name = 'field:pitch-skirt';
    data.fields.forEach(function (f) {
      if (f.shape === 'ellipse') {
        var outerPts = ellipsePoints(f.x, f.z, f.rx, f.rz, f.rotationY || 0, 56);
        var outerGeometry = makeXZShapeGeometry(THREE, outerPts);
        if (!trackSurfaceMaterial) {
          var laneTexture = createCanvasTexture(THREE, 512, 512, paintTrackTexture, 'TrackLanes', maxAnisotropy);
          trackSurfaceMaterial = new THREE.MeshStandardMaterial(laneTexture
            ? { map: laneTexture, roughness: 0.9, metalness: 0 }
            : { color: STYLE.trackOuter, roughness: 0.9, metalness: 0 });
          trackSurfaceMaterial.name = 'field:track-surface';
        }
        normalizeFieldShapeUVs(outerGeometry, f.x, f.z, f.rx, f.rz, f.rotationY || 0);
        var outer = new THREE.Mesh(outerGeometry, trackSurfaceMaterial);
        outer.name = 'field:' + f.id + ':track';
        outer.position.y = 0.03;
        outer.receiveShadow = true;
        fieldGroup.add(outer);

        var innerPts = ellipsePoints(f.x, f.z, f.rx * 0.71, f.rz * 0.66, f.rotationY || 0, 56);
        var innerGeometry = makeXZShapeGeometry(THREE, innerPts);
        if (!infieldMaterial) {
          var infieldTexture = createCanvasTexture(THREE, 512, 512, paintInfieldTexture, 'InfieldGrass', maxAnisotropy);
          infieldMaterial = new THREE.MeshStandardMaterial(infieldTexture
            ? { map: infieldTexture, roughness: 0.96, metalness: 0 }
            : { color: STYLE.trackInner, roughness: 0.95, metalness: 0 });
          infieldMaterial.name = 'field:infield-grass';
        }
        normalizeFieldShapeUVs(innerGeometry, f.x, f.z, f.rx * 0.71, f.rz * 0.66, f.rotationY || 0);
        var inner = new THREE.Mesh(innerGeometry, infieldMaterial);
        inner.name = 'field:' + f.id + ':infield';
        inner.position.y = 0.04;
        inner.receiveShadow = true;
        fieldGroup.add(inner);

        var trackSkirt = new THREE.Mesh(makeEllipseSkirtGeometry(THREE, f.x, f.z, f.rx, f.rz, f.rotationY || 0, 56, 0.029), trackSkirtMaterial);
        trackSkirt.name = 'field:' + f.id + ':track-edge';
        trackSkirt.receiveShadow = true;
        fieldGroup.add(trackSkirt);
      } else {
        var frame = new THREE.Mesh(makeXZShapeGeometry(THREE, rectPoints(f.x, f.z, f.width + 0.7, f.depth + 0.7, f.rotationY || 0)), fieldLineMaterial);
        frame.name = 'field:' + f.id + ':line';
        frame.position.y = 0.03;
        frame.receiveShadow = true;
        fieldGroup.add(frame);

        var pitchPts = rectPoints(f.x, f.z, f.width, f.depth, f.rotationY || 0);
        var pitchGeometry = makeXZShapeGeometry(THREE, pitchPts);
        if (!footballMaterial) {
          var pitchTexture = createCanvasTexture(THREE, 512, 512, function (ctx, w, h) {
            paintFootballTexture(ctx, w, h, f.width, f.depth);
          }, 'FootballPitch', maxAnisotropy);
          footballMaterial = new THREE.MeshStandardMaterial(pitchTexture
            ? { map: pitchTexture, roughness: 0.95, metalness: 0 }
            : { color: STYLE.football, roughness: 0.95, metalness: 0 });
          footballMaterial.name = 'field:pitch-surface';
        }
        normalizeFieldShapeUVs(pitchGeometry, f.x, f.z, f.width / 2, f.depth / 2, f.rotationY || 0);
        var pitch = new THREE.Mesh(pitchGeometry, footballMaterial);
        pitch.name = 'field:' + f.id + ':pitch';
        pitch.position.y = 0.04;
        pitch.receiveShadow = true;
        fieldGroup.add(pitch);

        var pitchSkirt = new THREE.Mesh(makeRectSkirtGeometry(THREE, f.x, f.z, f.width + 0.7, f.depth + 0.7, f.rotationY || 0, 0.029), pitchSkirtMaterial);
        pitchSkirt.name = 'field:' + f.id + ':edge';
        pitchSkirt.receiveShadow = true;
        fieldGroup.add(pitchSkirt);

        if (f.kind === 'football') {
          if (!goalFrameMaterial) {
            goalFrameMaterial = new THREE.MeshStandardMaterial({ color: 0xeef2e8, roughness: 0.65, metalness: 0.04 });
            goalFrameMaterial.name = 'field:goal-frame';
          }
          if (!goalNetMaterial) {
            var netTexture = createCanvasTexture(THREE, 64, 64, paintGoalNetTexture, 'GoalNet', maxAnisotropy);
            if (netTexture) {
              netTexture.wrapS = THREE.RepeatWrapping;
              netTexture.wrapT = THREE.RepeatWrapping;
              netTexture.repeat.set(1, 1);
              netTexture.needsUpdate = true;
            }
            goalNetMaterial = new THREE.MeshStandardMaterial({
              color: 0xe9f0ea,
              map: netTexture || null,
              transparent: true,
              opacity: 0.62,
              roughness: 0.9,
              metalness: 0,
              side: THREE.DoubleSide,
              depthWrite: false
            });
            goalNetMaterial.name = 'field:goal-net';
          }
          fieldGroup.add(buildGoal(THREE, f, 1, goalFrameMaterial, goalNetMaterial));
          fieldGroup.add(buildGoal(THREE, f, -1, goalFrameMaterial, goalNetMaterial));
        }
      }
      fieldLabels.push({ text: f.name, x: f.x, z: f.z });
    });
    scene.add(fieldGroup);

    // ---- Plazas: the three circular data plazas get a paved plaza texture + kerb ----
    var plazaGroup = new THREE.Group();
    plazaGroup.name = 'Plazas';
    var plazaMaterial = new THREE.MeshStandardMaterial({
      color: STYLE.plaza,
      roughness: 0.95,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -3.5,
      polygonOffsetUnits: -14
    });
    plazaMaterial.name = 'plaza:plain';
    var plazaPavingMaterial = null;
    var plazaSkirtMaterial = new THREE.MeshStandardMaterial({ color: M4_4_COLORS.skirtPlaza, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
    plazaSkirtMaterial.name = 'plaza:skirt';
    data.plazas.forEach(function (p) {
      var pts = p.shape === 'circle'
        ? ellipsePoints(p.x, p.z, p.radius, p.radius, 0, 48)
        : rectPoints(p.x, p.z, p.width, p.depth, p.rotationY || 0);
      var plazaGeometry = makeXZShapeGeometry(THREE, pts);
      var plazaSurfaceMaterial = plazaMaterial;
      if (p.shape === 'circle') {
        if (!plazaPavingMaterial) {
          var plazaTexture = createCanvasTexture(THREE, 512, 512, paintPlazaTexture, 'PlazaPaving', maxAnisotropy);
          plazaPavingMaterial = new THREE.MeshStandardMaterial(plazaTexture
            ? { map: plazaTexture, roughness: 0.93, metalness: 0, polygonOffset: true, polygonOffsetFactor: -3.5, polygonOffsetUnits: -14 }
            : { color: STYLE.plaza, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -3.5, polygonOffsetUnits: -14 });
          plazaPavingMaterial.name = 'plaza:paving';
        }
        normalizeFieldShapeUVs(plazaGeometry, p.x, p.z, p.radius, p.radius, 0);
        plazaSurfaceMaterial = plazaPavingMaterial;
      }
      var mesh = new THREE.Mesh(plazaGeometry, plazaSurfaceMaterial);
      mesh.name = 'plaza:' + p.id;
      mesh.position.y = PLAZA_SURFACE_Y;
      mesh.receiveShadow = true;
      plazaGroup.add(mesh);
      if (p.shape === 'circle') {
        var plazaSkirt = new THREE.Mesh(makeEllipseSkirtGeometry(THREE, p.x, p.z, p.radius, p.radius, 0, 48, PLAZA_SKIRT_TOP_Y), plazaSkirtMaterial);
        plazaSkirt.name = 'plaza:' + p.id + ':edge';
        plazaSkirt.receiveShadow = true;
        plazaGroup.add(plazaSkirt);
      }
    });
    scene.add(plazaGroup);

    // ---- Roads: continuous mitred ribbons + procedural curb overlay ----
    var roadGroup = new THREE.Group();
    roadGroup.name = 'RoadNetwork';
    var roadTexture = createCanvasTexture(THREE, 256, 256, paintRoadTexture, 'RoadPavement', maxAnisotropy);
    if (roadTexture) {
      roadTexture.wrapS = THREE.ClampToEdgeWrapping;
      roadTexture.wrapT = THREE.RepeatWrapping;
      roadTexture.needsUpdate = true;
    }
    var roadSegmentCount = 0;
    data.roads.forEach(function (road) {
      var roadY = roadSurfaceY(road);
      var priority = roadPriority(road);
      var ribbonMaterial = new THREE.MeshStandardMaterial(roadTexture
        ? { map: roadTexture, roughness: 0.95, metalness: 0 }
        : { color: STYLE.road, roughness: 0.95, metalness: 0 });
      ribbonMaterial.name = 'road:ribbon:' + road.id;
      // Distinct heights plus a matching polygon offset keep crossing roads out
      // of each other's depth range at overview distances; no cap/disc is drawn.
      ribbonMaterial.polygonOffset = true;
      ribbonMaterial.polygonOffsetFactor = -priority * 0.5;
      ribbonMaterial.polygonOffsetUnits = -priority * 2;
      var ribbon = new THREE.Mesh(makeRoadRibbonGeometry(THREE, road, roadY), ribbonMaterial);
      ribbon.name = 'road:' + road.id;
      ribbon.receiveShadow = true;
      ribbon.userData = { roadId: road.id, walkable: true };
      roadGroup.add(ribbon);
      roadSegmentCount += road.points.length - 1;
    });
    var curbOverlayBounds = roadOverlayBounds(data.roads);
    var curbOverlayTexture = createCanvasTexture(THREE, ROAD_CURB_OVERLAY_WIDTH, ROAD_CURB_OVERLAY_HEIGHT, function (ctx, W, H) {
      paintRoadCurbOverlayTexture(ctx, W, H, data.roads, curbOverlayBounds);
    }, 'RoadCurbOverlay', maxAnisotropy);
    if (curbOverlayTexture) {
      var curbOverlayMaterial = new THREE.MeshStandardMaterial({
        map: curbOverlayTexture,
        transparent: true,
        opacity: 1,
        alphaTest: 0.02,
        depthWrite: false,
        roughness: 0.93,
        metalness: 0,
        polygonOffset: true,
        polygonOffsetFactor: -2.5,
        polygonOffsetUnits: -10
      });
      curbOverlayMaterial.name = 'road:curb-overlay';
      var curbOverlay = new THREE.Mesh(makeRoadCurbOverlayGeometry(THREE, curbOverlayBounds, ROAD_CURB_OVERLAY_Y), curbOverlayMaterial);
      curbOverlay.name = 'road-curbs';
      curbOverlay.renderOrder = -1;
      curbOverlay.receiveShadow = true;
      curbOverlay.userData = {
        kind: 'road-curb-overlay',
        decorative: true,
        bounds: curbOverlayBounds,
        resolution: [ROAD_CURB_OVERLAY_WIDTH, ROAD_CURB_OVERLAY_HEIGHT]
      };
      roadGroup.add(curbOverlay);
    }
    roadGroup.userData = {
      surfaceBaseY: ROAD_SURFACE_BASE_Y,
      surfaceYStep: ROAD_SURFACE_Y_STEP,
      curbOverlayY: ROAD_CURB_OVERLAY_Y,
      curbOverlayResolution: [ROAD_CURB_OVERLAY_WIDTH, ROAD_CURB_OVERLAY_HEIGHT],
      plazaSurfaceY: PLAZA_SURFACE_Y
    };
    scene.add(roadGroup);

    // ---- Buildings: original grey-box volumes, now with procedural low-poly facades ----
    // Geometry data (position, width/depth/height, rotation) stays byte-for-byte
    // identical to data/campus.js; only materials and canvas textures change.
    var buildingGroup = new THREE.Group();
    buildingGroup.name = 'Buildings';
    var buildingMaterials = {};
    Object.keys(STYLE.buildingTones).forEach(function (category) {
      buildingMaterials[category] = new THREE.MeshStandardMaterial({ color: STYLE.buildingTones[category], roughness: 0.9, metalness: 0 });
    });
    var facadeMaterialCache = {};
    var roofMaterialCache = {};
    var buildingBottomMaterial = new THREE.MeshStandardMaterial({ color: 0x343a3c, roughness: 0.95, metalness: 0 });
    buildingBottomMaterial.name = 'building:bottom';
    var buildingMeshes = {};
    data.buildings.forEach(function (b) {
      var design = BUILDING_DESIGNS[b.id];
      var geometry = new THREE.BoxGeometry(b.width, b.height, b.depth);
      var mesh;
      if (design) {
        var primaryFace = BUILDING_PRIMARY_FACES[b.id] || '+z';
        var fallbackColor = STYLE.buildingTones[b.category] || STYLE.buildingTones.default;
        var materials = [
          getFacadeMaterial(THREE, design, b.depth, b.height, primaryFace === '+x', fallbackColor, maxAnisotropy, facadeMaterialCache),
          getFacadeMaterial(THREE, design, b.depth, b.height, primaryFace === '-x', fallbackColor, maxAnisotropy, facadeMaterialCache),
          getRoofMaterial(THREE, design, fallbackColor, maxAnisotropy, roofMaterialCache),
          buildingBottomMaterial,
          getFacadeMaterial(THREE, design, b.width, b.height, primaryFace === '+z', fallbackColor, maxAnisotropy, facadeMaterialCache),
          getFacadeMaterial(THREE, design, b.width, b.height, primaryFace === '-z', fallbackColor, maxAnisotropy, facadeMaterialCache)
        ];
        mesh = new THREE.Mesh(geometry, materials);
      } else {
        mesh = new THREE.Mesh(geometry, buildingMaterials[b.category] || buildingMaterials.default);
      }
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

    // ---- M4-5: decorative low-poly greenery (M5-1 registers only solid trunks/beds) ----
    var vegetationGroup = buildVegetationGroup(THREE, data);
    scene.add(vegetationGroup);

    // M5-1: the player collision world reads these simple static colliders from
    // scene.userData. Goal frames, tree trunks and flower-bed border strips are
    // included; roads, plazas, fields, low flower cups and lawns stay walkable.
    var staticColliders = { circles: [], boxes: [] };
    fieldGroup.traverse(function (object) {
      if (object.userData && object.userData.kind === 'football-goal' &&
          Array.isArray(object.userData.colliders)) {
        Array.prototype.push.apply(staticColliders.boxes, object.userData.colliders);
      }
    });
    var vegetationColliders = vegetationGroup.userData.staticColliders;
    if (vegetationColliders) {
      Array.prototype.push.apply(staticColliders.circles, vegetationColliders.circles);
      Array.prototype.push.apply(staticColliders.boxes, vegetationColliders.boxes);
    }
    scene.userData.staticColliders = staticColliders;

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
      'wu-shunde-center': '学术交流中心'
    };
    data.buildings.forEach(function (b) {
      var text = SHORT_BUILDING_LABELS[b.id] || b.name;
      // Compact world label sitting just above the roof, clear of entrances
      // and of the lower water/field labels.
      var h = b.category === 'dorm' ? 1.8 : 2.2;
      addLabel(text, b.x, b.height + h / 2 + 0.5, b.z, h, { depthTest: true });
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
      if (waterRippleTexture || waterRippleTexture2) {
        var waterDt = typeof deltaSeconds === 'number' && isFinite(deltaSeconds) ? Math.max(0, deltaSeconds) : 0;
        if (waterRippleTexture) {
          waterRippleTexture.offset.x = wrapWaterUV(waterRippleTexture.offset.x + waterDt * WATER_RIPPLE_UV_SPEED_X);
          waterRippleTexture.offset.y = wrapWaterUV(waterRippleTexture.offset.y + waterDt * WATER_RIPPLE_UV_SPEED_Z);
        }
        if (waterRippleTexture2) {
          waterRippleTexture2.offset.x = wrapWaterUV(waterRippleTexture2.offset.x + waterDt * WATER_RIPPLE_UV_SPEED2_X);
          waterRippleTexture2.offset.y = wrapWaterUV(waterRippleTexture2.offset.y + waterDt * WATER_RIPPLE_UV_SPEED2_Z);
        }
        // Texture.offset feeds the per-frame texture matrix, so changing it does
        // not require texImage2D re-upload (needsUpdate stays false after creation).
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
        vegetation: vegetationGroup,
        chests: chestGroup,
        labels: labelGroup
      }),
      data: data,
      staticColliders: staticColliders,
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
