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
    var maxAnisotropy = renderer.capabilities && typeof renderer.capabilities.getMaxAnisotropy === 'function'
      ? Math.min(4, renderer.capabilities.getMaxAnisotropy())
      : 4;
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
