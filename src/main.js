/*
 * src/main.js — entry point (M0-1 bootstrap; M0-3 registered the player +
 * placeholder camera module from src/player.js; M1-1 uses the low-poly
 * character built by src/character.js).
 *
 * Responsibilities of this file:
 *   1. Bootstrap checks (THREE r128 loaded, scene factory available) + fatal UI.
 *   2. Create the app context from window.CampusScaffold.createScene.
 *   3. Own the single requestAnimationFrame loop, delta timing and resize / DPR handling.
 *   4. Expose a stable mounting point for later milestones and a clean dispose path.
 *   5. Load src/player.js and register the player + placeholder camera module
 *      before app.start(); src/character.js provides the M1-1 low-poly avatar.
 *
 * Public API (on window.CampusGame once boot succeeds):
 *
 *   const app = window.CampusGame;
 *   app.THREE / app.revision             // global THREE and "128"
 *   app.renderer / app.scene / app.camera / app.canvas
 *   app.viewport                         // { width, height, pixelRatio } live object
 *   app.context                          // same core objects passed to module hooks
 *   app.context.player / app.context.playerCamera // player actor + placeholder camera rig
 *   app.context.playerInput              // keyboard state
 *
 *   const unregister = app.registerModule('world', {
 *     init(context)                      { ... },   // optional
 *     update(delta, elapsed, context)    { ... },   // optional, seconds
 *     resize(viewport, context)          { ... },   // optional, called on init and resize
 *     dispose(context)                   { ... }    // optional, called on unregister/dispose
 *   });
 *   unregister();                        // calls the module's dispose hook and removes it
 *
 *   app.start() / app.stop()             // pause-resume the same single rAF loop
 *   app.resize()                         // manual sync (window resize is already automatic)
 *   app.dispose() (alias app.destroy())  // stop loop, dispose modules + scene, release renderer
 *
 * Modules registered while the app is running are initialised immediately.
 * Gameplay logic lives in the registered modules, not in this bootstrap file.
 */
(function (global) {
  'use strict';

  var MAX_PIXEL_RATIO = 2;
  var MAX_FRAME_DELTA_SECONDS = 0.1;

  // player.js is attached dynamically so index.html does not list it: locate
  // the sibling player.js from this script's own URL and load it as a
  // same-origin classic script before booting (no fetch/import).
  var MAIN_SCRIPT_URL = (document.currentScript && document.currentScript.src) ||
    new URL('src/main.js', document.baseURI).href;
  var PLAYER_SCRIPT_URL = new URL('player.js', MAIN_SCRIPT_URL).href;

  var dom = {
    canvas: document.getElementById('game-canvas'),
    loading: document.getElementById('loading-overlay'),
    fatal: document.getElementById('fatal-error'),
    fatalMessage: document.getElementById('fatal-error-message'),
    retry: document.getElementById('retry-button')
  };

  function setAppState(value) {
    if (document.documentElement) {
      document.documentElement.setAttribute('data-app-state', value);
    }
  }

  function showFatalError(error) {
    var message = error && error.message ? error.message : String(error);
    console.error('[CampusGame] 初始化失败：' + message, error);

    if (dom.loading) dom.loading.hidden = true;
    if (dom.canvas) dom.canvas.hidden = true;
    if (dom.fatal) dom.fatal.hidden = false;
    if (dom.fatalMessage) dom.fatalMessage.textContent = message;
    if (dom.retry) {
      dom.retry.onclick = function () {
        global.location.reload();
      };
    }
    setAppState('error');
  }

  function clampPixelRatio(value) {
    var dpr = Number(value);
    if (!isFinite(dpr) || dpr <= 0) dpr = 1;
    return Math.min(Math.max(dpr, 0.5), MAX_PIXEL_RATIO);
  }

  function measureViewport(canvas) {
    var rect = canvas.getBoundingClientRect();
    var width = Math.round(rect.width || global.innerWidth || 1);
    var height = Math.round(rect.height || global.innerHeight || 1);
    return {
      width: Math.max(1, width),
      height: Math.max(1, height),
      pixelRatio: clampPixelRatio(global.devicePixelRatio)
    };
  }

  function createApp(scaffold) {
    var THREE = global.THREE;
    var canvas = dom.canvas;

    var viewport = { width: 1, height: 1, pixelRatio: clampPixelRatio(global.devicePixelRatio) };
    var context = {
      THREE: THREE,
      revision: String(THREE.REVISION),
      app: null,
      renderer: scaffold.renderer,
      scene: scaffold.scene,
      camera: scaffold.camera,
      canvas: canvas,
      viewport: viewport,
      scaffold: scaffold,
      player: null,        // player actor from src/player.js (filled during init)
      playerCamera: null,  // placeholder third-person rig (M1-3 replaces)
      playerInput: null    // keyboard state
    };

    var modules = [];
    var moduleByName = Object.create(null);
    var started = false;
    var running = false;
    var disposed = false;
    var rafId = 0;
    var lastTimestamp = 0;
    var elapsedSeconds = 0;

    function copyViewport() {
      return { width: viewport.width, height: viewport.height, pixelRatio: viewport.pixelRatio };
    }

    function callModuleHook(record, hookName, args) {
      var hook = record.hooks[hookName];
      if (typeof hook === 'function') {
        hook.apply(record.hooks, args);
      }
    }

    /** Resize renderer, camera and all initialised modules to the current viewport. */
    function resize() {
      if (disposed) return;
      var next = measureViewport(canvas);

      viewport.width = next.width;
      viewport.height = next.height;
      viewport.pixelRatio = next.pixelRatio;

      scaffold.resize(next.width, next.height, next.pixelRatio);

      var snapshot = copyViewport();
      for (var i = 0; i < modules.length; i++) {
        var record = modules[i];
        if (record.initialized) {
          callModuleHook(record, 'resize', [snapshot, context]);
        }
      }
    }

    function onWindowResize() {
      resize();
    }

    // M5-1 low-risk perf: hidden tabs skip simulation/rendering entirely. Reset the
    // frame clock when visibility changes so returning to the tab never produces a
    // catch-up jump (the per-frame delta clamp remains as a second safety net).
    function onDocumentVisibilityChange() {
      if (global.document && global.document.hidden) {
        lastTimestamp = 0;
      }
    }

    function initRecord(record) {
      if (record.initialized) return;
      callModuleHook(record, 'init', [context]);
      record.initialized = true;
    }

    /**
     * Register a future world / player / camera / NPC / UI module.
     * The returned function unregisters the module (calling its dispose hook).
     */
    function registerModule(name, hooks) {
      if (disposed) {
        throw new Error('CampusGame 已销毁，无法注册模块：' + name);
      }
      if (typeof name !== 'string' || !name.trim()) {
        throw new TypeError('registerModule(name, hooks): name 必须是非空字符串。');
      }
      if (!hooks || typeof hooks !== 'object') {
        throw new TypeError('registerModule(name, hooks): hooks 必须是对象。');
      }
      if (moduleByName[name]) {
        throw new Error('模块已注册：' + name);
      }

      var record = { name: name, hooks: hooks, initialized: false };
      moduleByName[name] = record;
      modules.push(record);

      if (started) {
        try {
          initRecord(record);
          callModuleHook(record, 'resize', [copyViewport(), context]);
        } catch (error) {
          record.initialized = false;
          delete moduleByName[name];
          var idx = modules.indexOf(record);
          if (idx >= 0) modules.splice(idx, 1);
          throw error;
        }
      }

      return function unregisterModule() {
        if (moduleByName[name] !== record) return;
        if (record.initialized) {
          record.initialized = false;
          callModuleHook(record, 'dispose', [context]);
        }
        delete moduleByName[name];
        var index = modules.indexOf(record);
        if (index >= 0) modules.splice(index, 1);
      };
    }

    function frame(timestamp) {
      if (!running || disposed) return;
      rafId = 0;

      if (global.document && global.document.hidden) {
        lastTimestamp = 0;
        if (running && !disposed) {
          rafId = global.requestAnimationFrame(frame);
        }
        return;
      }

      var now = typeof timestamp === 'number' ? timestamp : global.performance.now();
      var delta = lastTimestamp > 0 ? (now - lastTimestamp) / 1000 : 0;
      if (!isFinite(delta) || delta < 0) delta = 0;
      if (delta > MAX_FRAME_DELTA_SECONDS) delta = MAX_FRAME_DELTA_SECONDS;
      lastTimestamp = now;
      elapsedSeconds += delta;

      // devicePixelRatio can change without a window resize (browser zoom / moving displays).
      if (Math.abs(clampPixelRatio(global.devicePixelRatio) - viewport.pixelRatio) > 0.001) {
        resize();
      }

      scaffold.update(delta, elapsedSeconds);
      for (var i = 0; i < modules.length; i++) {
        var record = modules[i];
        if (record.initialized) {
          callModuleHook(record, 'update', [delta, elapsedSeconds, context]);
        }
      }
      scaffold.render();

      if (running && !disposed) {
        rafId = global.requestAnimationFrame(frame);
      }
    }

    /** Start (or resume) the one and only requestAnimationFrame loop. */
    function start() {
      if (disposed) throw new Error('CampusGame 已销毁，不能启动。');
      if (running) return;

      running = true;
      started = true;

      for (var i = 0; i < modules.length; i++) {
        if (!modules[i].initialized) initRecord(modules[i]);
      }

      lastTimestamp = 0;
      if (!rafId) {
        rafId = global.requestAnimationFrame(frame);
      }
    }

    /** Pause the loop without disposing the scene or modules. */
    function stop() {
      if (!running) return;
      running = false;
      if (rafId) {
        global.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    /** Stop the loop, dispose registered modules then the scene and renderer. */
    function dispose() {
      if (disposed) return;
      stop();
      disposed = true;

      global.removeEventListener('resize', onWindowResize);
      if (global.visualViewport) {
        global.visualViewport.removeEventListener('resize', onWindowResize);
      }
      if (global.document) {
        global.document.removeEventListener('visibilitychange', onDocumentVisibilityChange);
      }

      var records = modules.slice();
      for (var i = records.length - 1; i >= 0; i--) {
        var record = records[i];
        if (record.initialized) {
          record.initialized = false;
          try {
            callModuleHook(record, 'dispose', [context]);
          } catch (error) {
            console.error('[CampusGame] 模块销毁失败：' + record.name, error);
          }
        }
        delete moduleByName[record.name];
      }
      modules.length = 0;

      scaffold.dispose();
      setAppState('disposed');
      if (global.CampusGame === app) {
        global.CampusGame = null;
      }
    }

    var app = {
      THREE: THREE,
      revision: context.revision,
      canvas: canvas,
      renderer: scaffold.renderer,
      scene: scaffold.scene,
      camera: scaffold.camera,
      scaffold: scaffold,
      viewport: viewport,
      context: context,
      registerModule: registerModule,
      resize: resize,
      start: start,
      stop: stop,
      dispose: dispose,
      destroy: dispose,
      isRunning: function () { return running; },
      isDisposed: function () { return disposed; },
      getElapsedSeconds: function () { return elapsedSeconds; },
      getModuleNames: function () { return modules.map(function (record) { return record.name; }); }
    };
    context.app = app;

    global.addEventListener('resize', onWindowResize, { passive: true });
    if (global.visualViewport) {
      global.visualViewport.addEventListener('resize', onWindowResize);
    }
    if (global.document) {
      global.document.addEventListener('visibilitychange', onDocumentVisibilityChange);
    }
    resize();

    return app;
  }

  var app = null;
  var booted = false;

  function boot() {
    if (booted) return;
    booted = true;

    try {
      if (!dom.canvas) {
        throw new Error('页面缺少 #game-canvas 画布元素。');
      }
      if (!global.THREE) {
        throw new Error('Three.js 未加载：找不到全局 THREE，请检查 lib/three.min.js。');
      }
      if (String(global.THREE.REVISION) !== '128') {
        throw new Error('Three.js 版本不匹配：需要 r128（当前为 r' + global.THREE.REVISION + '）。');
      }
      if (!global.CampusScaffold || typeof global.CampusScaffold.createScene !== 'function') {
        throw new Error('场景模块 src/scene.js 未加载。');
      }
      if (!global.CampusPlayer || typeof global.CampusPlayer.createModule !== 'function') {
        throw new Error('玩家模块 src/player.js 未加载。');
      }
      if (!global.CampusCharacter || typeof global.CampusCharacter.create !== 'function') {
        throw new Error('角色模块 src/character.js 未加载。');
      }

      var scaffold = global.CampusScaffold.createScene({ canvas: dom.canvas });
      app = createApp(scaffold);
      global.CampusGame = app;

      // M1-1: low-poly player character + walk animation (src/character.js),
      // wired through the existing player module hooks in src/player.js.
      app.registerModule('player', global.CampusPlayer.createModule());

      app.start();
      if (dom.fatal) dom.fatal.hidden = true;
      if (dom.loading) dom.loading.hidden = true;
      setAppState('ready');
      console.info('[CampusGame] M1-1 低模主角与走路动画已启动：Three.js r' + global.THREE.REVISION + '。');
    } catch (error) {
      if (app) {
        try { app.dispose(); } catch (disposeError) { /* ignore during failed boot */ }
      }
      app = null;
      global.CampusGame = null;
      showFatalError(error);
    }
  }

  var loadStarted = false;

  /** Attach the player module script to the page, then boot once it has run. */
  function loadPlayerModule(callback) {
    if (global.CampusPlayer && typeof global.CampusPlayer.createModule === 'function') {
      callback();
      return;
    }
    var script = document.createElement('script');
    script.src = PLAYER_SCRIPT_URL;
    script.onload = function () { callback(); };
    // Boot still runs on failure: its own CampusPlayer check reports the fatal UI.
    script.onerror = function () { callback(); };
    (document.head || document.documentElement).appendChild(script);
  }

  function bootWhenReady() {
    if (loadStarted) return;
    loadStarted = true;
    loadPlayerModule(boot);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootWhenReady, { once: true });
  } else {
    bootWhenReady();
  }
})(window);
