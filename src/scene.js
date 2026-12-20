/*
 * src/scene.js — M0-1 renderer / scene / camera factory.
 *
 * Loaded as a classic script after lib/three.min.js (r128, global THREE).
 * Exposes window.CampusScaffold.createScene({ canvas }) for src/main.js.
 *
 * The scaffold owns the renderer, the empty scene, the perspective camera,
 * the basic lighting (hemisphere + ambient + directional sun) and the
 * placeholder ground / reference grid / origin axes. It deliberately
 * contains no player, NPC, chest, puzzle or UI-gameplay logic.
 */
(function (global) {
  'use strict';

  var STYLE = Object.freeze({
    background: 0x74a0b6,
    fog: 0x86b0c1,
    fogNear: 65,
    fogFar: 230,
    ground: 0x224535,
    gridCenter: 0xf0e3b6,
    gridLine: 0x9bc0aa,
    skyLight: 0xd8efff,
    groundBounce: 0x2e4037,
    sunLight: 0xffe6b8,
    ambientLight: 0xffffff
  });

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

    renderer.setClearColor(STYLE.background, 1);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.autoClear = true;

    var scene = new THREE.Scene();
    scene.name = 'CampusScaffoldScene';
    scene.background = new THREE.Color(STYLE.background);
    scene.fog = new THREE.Fog(STYLE.fog, STYLE.fogNear, STYLE.fogFar);

    var camera = new THREE.PerspectiveCamera(45, 1, 0.1, 700);
    camera.name = 'ScaffoldCamera';
    camera.position.set(48, 36, 56);
    camera.lookAt(0, 1.5, 0);

    // ---- Basic lighting: sky fill, ambient fill, warm directional key light ----
    var hemisphere = new THREE.HemisphereLight(STYLE.skyLight, STYLE.groundBounce, 0.5);
    hemisphere.name = 'SkyFillLight';
    hemisphere.position.set(0, 60, 0);
    scene.add(hemisphere);

    var ambient = new THREE.AmbientLight(STYLE.ambientLight, 0.05);
    ambient.name = 'AmbientFillLight';
    scene.add(ambient);

    var sun = new THREE.DirectionalLight(STYLE.sunLight, 0.95);
    sun.name = 'DirectionalSunLight';
    sun.position.set(38, 62, 26);
    sun.target.position.set(0, 0, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 220;
    sun.shadow.camera.left = -85;
    sun.shadow.camera.right = 85;
    sun.shadow.camera.top = 85;
    sun.shadow.camera.bottom = -85;
    sun.shadow.bias = -0.0004;
    sun.shadow.camera.updateProjectionMatrix();
    scene.add(sun);
    scene.add(sun.target);

    // ---- Placeholder ground + reference grid + origin axes (no real campus geometry yet) ----
    var GROUND_SIZE = 200;
    var GROUND_DIVISIONS = 100;

    var groundGeometry = new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE, 1, 1);
    var groundMaterial = new THREE.MeshStandardMaterial({
      color: STYLE.ground,
      roughness: 0.96,
      metalness: 0.0
    });
    var ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.name = 'PlaceholderGround';
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    var grid = new THREE.GridHelper(GROUND_SIZE, GROUND_DIVISIONS, STYLE.gridCenter, STYLE.gridLine);
    grid.name = 'ReferenceGrid';
    grid.position.y = 0.02;
    grid.material.transparent = true;
    grid.material.opacity = 0.34;
    grid.material.depthWrite = false;
    scene.add(grid);

    var axes = new THREE.AxesHelper(6);
    axes.name = 'OriginAxes';
    axes.position.y = 0.05;
    scene.add(axes);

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
      // No animated scene elements in the empty scaffold.
    }

    function render() {
      if (disposed) return;
      renderer.render(scene, camera);
    }

    /** Release every geometry/material owned by the scaffold and the WebGL context. */
    function dispose() {
      if (disposed) return;
      disposed = true;

      scene.traverse(function (object) {
        if (object.geometry && typeof object.geometry.dispose === 'function') {
          object.geometry.dispose();
        }
        if (object.material) {
          if (Array.isArray(object.material)) {
            object.material.forEach(function (material) {
              if (material && typeof material.dispose === 'function') material.dispose();
            });
          } else if (typeof object.material.dispose === 'function') {
            object.material.dispose();
          }
        }
      });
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
      helpers: Object.freeze({ ground: ground, grid: grid, axes: axes }),
      style: STYLE,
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
