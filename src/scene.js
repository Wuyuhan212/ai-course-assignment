/*
 * src/scene.js — M0-1 renderer / scene / camera factory.
 *
 * Loaded as a classic script after lib/three.min.js (r128, global THREE).
 * Exposes window.CampusScaffold.createScene({ canvas }) for src/main.js.
 *
 * The scaffold owns the renderer, an empty-campus placeholder scene built
 * from a sky gradient, a large lawn ground, a small circular plaza with a
 * compass-star inlay, a few low-poly placeholder trees, the perspective
 * camera and the basic lighting (hemisphere + ambient + directional sun).
 * It deliberately contains no player, NPC, chest, puzzle or gameplay logic.
 */
(function (global) {
  'use strict';

  var STYLE = Object.freeze({
    skyTop: '#1d5b88',
    skyUpper: '#2f7fae',
    skyMid: '#67acd0',
    skyLower: '#acd7e6',
    skyHorizon: '#d3eaf0',
    fog: 0xa9d2de,
    fogNear: 75,
    fogFar: 430,
    grassBase: '#4a8659',
    plaza: 0x817866,
    plazaInlay: 0x918872,
    plazaRing: 0xc09a43,
    path: 0x867c68,
    trunk: 0x5a4534,
    crownA: 0x3d7f4d,
    crownB: 0x4c8b54,
    crownC: 0x588f54,
    sunLight: 0xfff0cf,
    ambientLight: 0xbcd9ef,
    hemisphereSky: 0xd7efff,
    hemisphereGround: 0x395340
  });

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

  function makeGrassTexture(THREE, renderer) {
    var size = 256;
    var canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;

    var seed = 0x51a7e5;
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }

    ctx.fillStyle = STYLE.grassBase;
    ctx.fillRect(0, 0, size, size);

    // Soft, low-contrast colour patches so the lawn reads as grass rather than a flat plate.
    for (var i = 0; i < 26; i++) {
      var px = random() * size;
      var py = random() * size;
      var radius = 16 + random() * 34;
      var patch = ctx.createRadialGradient(px, py, 0, px, py, radius);
      var lighter = random() > 0.48;
      patch.addColorStop(0, lighter ? 'rgba(168, 214, 135, 0.16)' : 'rgba(12, 48, 30, 0.16)');
      patch.addColorStop(1, lighter ? 'rgba(168, 214, 135, 0)' : 'rgba(48, 92, 60, 0)');
      ctx.fillStyle = patch;
      ctx.fillRect(px - radius, py - radius, radius * 2, radius * 2);
    }

    // Short grass-blade strokes; deterministic so every load shows the same lawn.
    for (var j = 0; j < 1800; j++) {
      var gx = random() * size;
      var gy = random() * size;
      var length = 2 + random() * 4.5;
      ctx.strokeStyle = random() > 0.55 ? 'rgba(188, 228, 152, 0.20)' : 'rgba(16, 54, 32, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + (random() - 0.5) * 2.4, gy - length);
      ctx.stroke();
    }

    var texture = new THREE.CanvasTexture(canvas);
    texture.name = 'GrassTexture';
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(22, 22);
    texture.encoding = THREE.sRGBEncoding;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    texture.needsUpdate = true;
    return texture;
  }

  function makeStarGeometry(THREE, points, outerRadius, innerRadius) {
    var shape = new THREE.Shape();
    var total = points * 2;
    for (var i = 0; i < total; i++) {
      var radius = i % 2 === 0 ? outerRadius : innerRadius;
      var angle = -Math.PI / 2 + (i / total) * Math.PI * 2;
      var x = Math.cos(angle) * radius;
      var y = Math.sin(angle) * radius;
      if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
    shape.closePath();
    return new THREE.ShapeGeometry(shape);
  }

  function createScene(options) {
    var THREE = global.THREE;
    if (!THREE) {
      throw new Error('Three.js 未加载：找不到全局 THREE，请检查 lib/three.min.js。');
    }

    var canvas = options && options.canvas;
    if (!canvas || typeof canvas.getContext !== 'function') {
      throw new Error('createScene 需要有效的 canvas 元素。');
    }

    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance'
      });
    } catch (error) {
      var webglError = new Error('WebGL 初始化失败：无法创建渲染上下文，请确认浏览器已启用 WebGL（硬件加速）。');
      webglError.cause = error;
      throw webglError;
    }

    renderer.setClearColor(0x8ec8e3, 1);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.autoClear = true;

    var scene = new THREE.Scene();
    scene.name = 'EmptyCampusScene';

    var skyTexture = makeSkyTexture(THREE);
    scene.background = skyTexture || new THREE.Color(0x8ec8e3);
    scene.fog = new THREE.Fog(STYLE.fog, STYLE.fogNear, STYLE.fogFar);

    var camera = new THREE.PerspectiveCamera(50, 1, 0.25, 1600);
    camera.name = 'ScaffoldCamera';
    camera.position.set(46, 27, 56);
    camera.lookAt(0, 8, 0);

    // ---- Basic lighting: cool ambient fill, sky hemisphere fill and a warm directional sun ----
    var hemisphere = new THREE.HemisphereLight(STYLE.hemisphereSky, STYLE.hemisphereGround, 0.38);
    hemisphere.name = 'SkyFillLight';
    hemisphere.position.set(0, 80, 0);
    scene.add(hemisphere);

    var ambient = new THREE.AmbientLight(STYLE.ambientLight, 0.22);
    ambient.name = 'AmbientFillLight';
    scene.add(ambient);

    var sun = new THREE.DirectionalLight(STYLE.sunLight, 1.15);
    sun.name = 'DirectionalSunLight';
    sun.position.set(-42, 56, 30);
    sun.target.position.set(0, 0, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 240;
    sun.shadow.camera.left = -78;
    sun.shadow.camera.right = 78;
    sun.shadow.camera.top = 78;
    sun.shadow.camera.bottom = -78;
    sun.shadow.bias = -0.00035;
    if ('normalBias' in sun.shadow) sun.shadow.normalBias = 0.025;
    sun.shadow.camera.updateProjectionMatrix();
    scene.add(sun);
    scene.add(sun.target);

    // ---- Lawn ground (the empty campus site, no buildings yet) ----
    var GROUND_SIZE = 1000;
    var grassTexture = makeGrassTexture(THREE, renderer);
    var groundMaterial = new THREE.MeshStandardMaterial({
      color: grassTexture ? 0xffffff : 0x4a8659,
      map: grassTexture || null,
      roughness: 0.97,
      metalness: 0.0
    });
    var groundGeometry = new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE, 1, 1);
    var ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.name = 'PlaceholderGround';
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // ---- Generic placeholder campus hardscape: crossing walkways + circular plaza ----
    var PATH_LENGTH = 180;
    var PATH_WIDTH = 4.8;
    var pathMaterial = new THREE.MeshStandardMaterial({
      color: STYLE.path,
      roughness: 0.94,
      metalness: 0.0
    });
    var pathGeometryX = new THREE.PlaneGeometry(PATH_LENGTH, PATH_WIDTH, 1, 1);
    var pathGeometryZ = new THREE.PlaneGeometry(PATH_WIDTH, PATH_LENGTH, 1, 1);
    var pathX = new THREE.Mesh(pathGeometryX, pathMaterial);
    pathX.name = 'PlaceholderWalkwayEastWest';
    pathX.rotation.x = -Math.PI / 2;
    pathX.position.y = 0.02;
    pathX.receiveShadow = true;
    scene.add(pathX);
    var pathZ = new THREE.Mesh(pathGeometryZ, pathMaterial);
    pathZ.name = 'PlaceholderWalkwayNorthSouth';
    pathZ.rotation.x = -Math.PI / 2;
    pathZ.position.y = 0.02;
    pathZ.receiveShadow = true;
    scene.add(pathZ);

    var PLAZA_RADIUS = 15;
    var plazaMaterial = new THREE.MeshStandardMaterial({
      color: STYLE.plaza,
      roughness: 0.9,
      metalness: 0.0
    });
    var plazaGeometry = new THREE.CircleGeometry(PLAZA_RADIUS, 96);
    var plaza = new THREE.Mesh(plazaGeometry, plazaMaterial);
    plaza.name = 'CampusPlazaPlaceholder';
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.y = 0.045;
    plaza.receiveShadow = true;
    scene.add(plaza);

    var inlayGeometry = new THREE.CircleGeometry(9.4, 72);
    var inlayMaterial = new THREE.MeshStandardMaterial({
      color: STYLE.plazaInlay,
      roughness: 0.9,
      metalness: 0.0
    });
    var inlay = new THREE.Mesh(inlayGeometry, inlayMaterial);
    inlay.name = 'CampusPlazaInlayPlaceholder';
    inlay.rotation.x = -Math.PI / 2;
    inlay.position.y = 0.052;
    inlay.receiveShadow = true;
    scene.add(inlay);

    var ringGeometry = new THREE.RingGeometry(12.7, 13.05, 96);
    var ringMaterial = new THREE.MeshStandardMaterial({
      color: STYLE.plazaRing,
      roughness: 0.62,
      metalness: 0.18
    });
    var plazaRing = new THREE.Mesh(ringGeometry, ringMaterial);
    plazaRing.name = 'CampusPlazaRingPlaceholder';
    plazaRing.rotation.x = -Math.PI / 2;
    plazaRing.position.y = 0.06;
    plazaRing.receiveShadow = true;
    scene.add(plazaRing);

    // A compass-star motif ties the placeholder plaza to the "星图" title.
    var starGeometry = makeStarGeometry(THREE, 8, 5.6, 2.1);
    var starMaterial = new THREE.MeshStandardMaterial({
      color: 0xc59a3d,
      roughness: 0.55,
      metalness: 0.22
    });
    var star = new THREE.Mesh(starGeometry, starMaterial);
    star.name = 'CompassStarInlay';
    star.rotation.x = -Math.PI / 2;
    star.position.y = 0.064;
    star.receiveShadow = true;
    scene.add(star);

    // ---- A few low-poly placeholder trees make the sun light and shadows readable ----
    var trees = new THREE.Group();
    trees.name = 'PlaceholderTrees';
    var trunkGeometry = new THREE.CylinderGeometry(0.34, 0.58, 4.4, 7);
    var trunkMaterial = new THREE.MeshStandardMaterial({
      color: STYLE.trunk,
      roughness: 0.95,
      metalness: 0.0,
      flatShading: true
    });
    var crownGeometry = new THREE.IcosahedronGeometry(3.0, 1);
    var crownMaterials = [
      new THREE.MeshStandardMaterial({ color: STYLE.crownA, roughness: 0.94, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: STYLE.crownB, roughness: 0.94, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: STYLE.crownC, roughness: 0.94, flatShading: true })
    ];

    function addPlaceholderTree(index, x, z, scale, crownIndex, rotationY) {
      var tree = new THREE.Group();
      tree.name = 'PlaceholderTree' + index;
      tree.position.set(x, 0, z);
      tree.scale.setScalar(scale);
      tree.rotation.y = rotationY;

      var trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
      trunk.name = 'TreeTrunk' + index;
      trunk.position.y = 2.2;
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      tree.add(trunk);

      var crown = new THREE.Mesh(crownGeometry, crownMaterials[crownIndex % crownMaterials.length]);
      crown.name = 'TreeCrown' + index;
      crown.position.y = 5.9;
      crown.scale.set(1.12, 0.95, 1.08);
      crown.castShadow = true;
      crown.receiveShadow = true;
      tree.add(crown);

      var sideCrown = new THREE.Mesh(crownGeometry, crownMaterials[(crownIndex + 1) % crownMaterials.length]);
      sideCrown.name = 'TreeSideCrown' + index;
      sideCrown.position.set(1.55, 4.8, 0.35);
      sideCrown.scale.set(0.66, 0.7, 0.7);
      sideCrown.castShadow = true;
      sideCrown.receiveShadow = true;
      tree.add(sideCrown);

      trees.add(tree);
    }

    addPlaceholderTree(1, -22, -12, 1.12, 0, 0.3);
    addPlaceholderTree(2, -30, 12, 1.24, 2, 1.1);
    addPlaceholderTree(3, -6, 30, 1.05, 1, 2.0);
    addPlaceholderTree(4, 20, -24, 1.08, 2, 0.6);
    addPlaceholderTree(5, 31, 14, 1.18, 0, 2.8);
    addPlaceholderTree(6, 12, -30, 0.98, 1, 1.7);
    scene.add(trees);

    var disposed = false;

    /**
     * Apply the viewport to renderer + camera. Main.js owns measuring the DOM
     * (clientWidth/clientHeight and devicePixelRatio) and calls this on resize.
     */
    function resize(width, height, pixelRatio) {
      if (disposed) return;
      var w = Math.max(1, Math.floor(width || 1));
      var h = Math.max(1, Math.floor(height || 1));
      var dpr = Math.max(0.5, Number(pixelRatio) || 1);
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }

    /**
     * Per-frame hook owned by the scene layer. Intentionally empty for M0-1;
     * later milestones may animate this layer here without adding another loop.
     */
    function update(deltaSeconds, elapsedSeconds) { // eslint-disable-line no-unused-vars
      // Empty-campus scaffold: static scenery, no gameplay animation yet.
    }

    function render() {
      if (disposed) return;
      renderer.render(scene, camera);
    }

    /** Release every geometry/material/texture owned by the scaffold and the WebGL context. */
    function dispose() {
      if (disposed) return;
      disposed = true;

      var textures = new Set();
      scene.traverse(function (object) {
        if (object.geometry && typeof object.geometry.dispose === 'function') {
          object.geometry.dispose();
        }
        if (object.material) {
          var materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach(function (material) {
            if (!material) return;
            if (material.map) textures.add(material.map);
            if (material.emissiveMap) textures.add(material.emissiveMap);
            if (typeof material.dispose === 'function') material.dispose();
          });
        }
      });
      if (scene.background && scene.background.isTexture) textures.add(scene.background);
      textures.forEach(function (texture) { if (texture && typeof texture.dispose === 'function') texture.dispose(); });

      while (scene.children.length > 0) {
        scene.remove(scene.children[0]);
      }
      renderer.dispose();
      if (typeof renderer.forceContextLoss === 'function') {
        renderer.forceContextLoss();
      }
    }

    return Object.freeze({
      renderer: renderer,
      scene: scene,
      camera: camera,
      lights: Object.freeze({ hemisphere: hemisphere, ambient: ambient, sun: sun }),
      helpers: Object.freeze({ ground: ground, plaza: plaza, star: star, plazaRing: plazaRing, trees: trees, walkways: [pathX, pathZ] }),
      style: STYLE,
      skyTexture: skyTexture,
      groundSize: GROUND_SIZE,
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
