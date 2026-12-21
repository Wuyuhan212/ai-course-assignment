/*
 * src/daynight.js — M4-1 早晨 / 黄昏 / 夜晚 三套时段预设与 1.2 秒平滑切换。
 *
 * index.html 以同源经典脚本加载本文件；player 模块运行后自动通过
 * CampusGame.registerModule('daynight', ...) 挂载到唯一的 rAF 循环。
 * 只管理光照 / 天空 / 雾 / 阴影参数和时段切换按钮（快捷键 T），不触碰玩家、
 * 相机、NPC、谜题、宝箱、碰撞、数据或 M2-3/M3-2/M3-3 界面逻辑；复用 scene.js
 * 暴露的灯光、雾、清屏色与 4×512 天空渐变画布，不新建任何贴图或灯光。
 */
(function (global) {
  'use strict';

  var ORDER = Object.freeze(['morning', 'dusk', 'night']);
  var DURATION = 1.2;
  var DURATION_MS = DURATION * 1000;
  var SKY_STOPS = [0, 0.08, 0.16, 0.215, 0.25, 1];
  var SKY_INDEX = [0, 1, 2, 3, 4, 4];

  // 早晨与原 M0-2 场景初始值一致；黄昏为暖色低角度夕阳；夜晚为深色天空 + 冷月光。
  var RAW = {
    morning: {
      label: '早晨',
      sky: [0x1d5b88, 0x2f7fae, 0x67acd0, 0xacd7e6, 0xd3eaf0],
      fog: [0xa9d2da, 900, 2400],
      hemi: [0xd7efff, 0x334b3e, 0.38],
      amb: [0xbcd9ef, 0.22],
      sun: [0xfff0cf, 1.15, -150, 190, 110],
      clear: 0xd3eaf0,
      shadow: [650, 1]
    },
    dusk: {
      label: '黄昏',
      sky: [0x2b1b4f, 0x6a2c5f, 0xb84a55, 0xf07c3f, 0xffb45e],
      fog: [0xe08a5c, 200, 950],
      hemi: [0xffb47a, 0x3f2a22, 0.5],
      amb: [0xff8f5e, 0.3],
      sun: [0xff8a4a, 1.25, -230, 68, 60],
      clear: 0xffb45e,
      shadow: [700, 1.6]
    },
    night: {
      label: '夜晚',
      sky: [0x01040c, 0x030a18, 0x07152b, 0x0c2440, 0x1c4162],
      fog: [0x081729, 150, 720],
      hemi: [0x6b8fc8, 0x0a1420, 0.18],
      amb: [0x3f5a8c, 0.14],
      sun: [0xa9c4ff, 0.36, 160, 220, -140],
      clear: 0x1c4162,
      shadow: [700, 2.2]
    }
  };

  function rgb(hex) {
    return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
  }

  function toState(raw) {
    return {
      sky: raw.sky.map(rgb),
      fog: { color: rgb(raw.fog[0]), near: raw.fog[1], far: raw.fog[2] },
      hemi: { sky: rgb(raw.hemi[0]), ground: rgb(raw.hemi[1]), intensity: raw.hemi[2] },
      amb: { color: rgb(raw.amb[0]), intensity: raw.amb[1] },
      sun: { color: rgb(raw.sun[0]), intensity: raw.sun[1], x: raw.sun[2], y: raw.sun[3], z: raw.sun[4] },
      clear: rgb(raw.clear),
      shadow: { far: raw.shadow[0], radius: raw.shadow[1] }
    };
  }

  var LABELS = {};
  var PRESETS = {};
  ORDER.forEach(function (key) {
    LABELS[key] = RAW[key].label;
    PRESETS[key] = toState(RAW[key]);
  });

  var STYLE = [
    '.campus-daynight{position:absolute;top:20px;right:20px;z-index:9;pointer-events:none}',
    '.campus-daynight__button{display:inline-flex;align-items:center;gap:7px;margin:0;padding:6px 11px;border:1px solid rgba(247,216,139,.34);border-radius:999px;background:linear-gradient(180deg,rgba(8,27,37,.82),rgba(5,18,25,.88));box-shadow:0 8px 26px rgba(0,0,0,.28),inset 0 1px 0 rgba(255,255,255,.06);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);color:#edf7f2;font:inherit;font-size:11.5px;line-height:1.4;letter-spacing:.04em;white-space:nowrap;cursor:pointer;pointer-events:auto;-webkit-appearance:none;appearance:none}',
    '.campus-daynight__button:hover{border-color:rgba(255,234,176,.85)}',
    '.campus-daynight__button:active{transform:translateY(1px)}',
    '.campus-daynight__button:focus-visible{outline:2px solid #8fe3c2;outline-offset:3px}',
    '.campus-daynight__kicker{color:#9fb9b3;font-size:10.5px;letter-spacing:.14em}',
    '.campus-daynight__name{color:#ffe7a8;font-size:13px;font-weight:700;letter-spacing:.1em}',
    '.campus-daynight__key{display:inline-flex;align-items:center;justify-content:center;min-width:19px;height:19px;padding:0 5px;border:1px solid rgba(143,227,194,.45);border-bottom-color:rgba(143,227,194,.75);border-radius:6px;background:rgba(143,227,194,.1);color:#eafff8;font:700 10px/1 "Cascadia Mono",Consolas,ui-monospace,monospace}',
    '.campus-daynight[data-period="dusk"] .campus-daynight__button{border-color:rgba(255,183,118,.5)}',
    '.campus-daynight[data-period="night"] .campus-daynight__button{border-color:rgba(145,178,255,.45)}',
    '@media (max-width:1120px){.campus-daynight{top:132px;right:16px}}',
    '@media (max-width:560px){.campus-daynight{top:100px;right:10px}.campus-daynight__button{gap:5px;padding:5px 9px}.campus-daynight__kicker{display:none}.campus-daynight__name{font-size:12px}}'
  ].join('');

  function clamp01(value) { return value < 0 ? 0 : (value > 1 ? 1 : value); }
  function nowMs() {
    return (global.performance && typeof global.performance.now === 'function') ? global.performance.now() : Date.now();
  }
  function toHex(color) {
    var out = '#';
    for (var i = 0; i < 3; i++) {
      var n = Math.max(0, Math.min(255, Math.round(color[i] * 255)));
      out += (n < 16 ? '0' : '') + n.toString(16);
    }
    return out;
  }
  function rgbCss(color) {
    return 'rgb(' + Math.round(color[0] * 255) + ',' + Math.round(color[1] * 255) + ',' + Math.round(color[2] * 255) + ')';
  }
  function clone(state) {
    return {
      sky: state.sky.map(function (c) { return c.slice(); }),
      fog: { color: state.fog.color.slice(), near: state.fog.near, far: state.fog.far },
      hemi: { sky: state.hemi.sky.slice(), ground: state.hemi.ground.slice(), intensity: state.hemi.intensity },
      amb: { color: state.amb.color.slice(), intensity: state.amb.intensity },
      sun: { color: state.sun.color.slice(), intensity: state.sun.intensity, x: state.sun.x, y: state.sun.y, z: state.sun.z },
      clear: state.clear.slice(),
      shadow: { far: state.shadow.far, radius: state.shadow.radius }
    };
  }
  function lerpVec(out, a, b, t) {
    out[0] = a[0] + (b[0] - a[0]) * t;
    out[1] = a[1] + (b[1] - a[1]) * t;
    out[2] = a[2] + (b[2] - a[2]) * t;
  }
  function lerpNum(a, b, t) { return a + (b - a) * t; }
  function lerpState(a, b, t, out) {
    for (var i = 0; i < out.sky.length; i++) lerpVec(out.sky[i], a.sky[i], b.sky[i], t);
    lerpVec(out.fog.color, a.fog.color, b.fog.color, t);
    out.fog.near = lerpNum(a.fog.near, b.fog.near, t);
    out.fog.far = lerpNum(a.fog.far, b.fog.far, t);
    lerpVec(out.hemi.sky, a.hemi.sky, b.hemi.sky, t);
    lerpVec(out.hemi.ground, a.hemi.ground, b.hemi.ground, t);
    out.hemi.intensity = lerpNum(a.hemi.intensity, b.hemi.intensity, t);
    lerpVec(out.amb.color, a.amb.color, b.amb.color, t);
    out.amb.intensity = lerpNum(a.amb.intensity, b.amb.intensity, t);
    lerpVec(out.sun.color, a.sun.color, b.sun.color, t);
    out.sun.intensity = lerpNum(a.sun.intensity, b.sun.intensity, t);
    out.sun.x = lerpNum(a.sun.x, b.sun.x, t);
    out.sun.y = lerpNum(a.sun.y, b.sun.y, t);
    out.sun.z = lerpNum(a.sun.z, b.sun.z, t);
    lerpVec(out.clear, a.clear, b.clear, t);
    out.shadow.far = lerpNum(a.shadow.far, b.shadow.far, t);
    out.shadow.radius = lerpNum(a.shadow.radius, b.shadow.radius, t);
  }

  function createSystem(context) {
    var THREE = context && context.THREE;
    var scaffold = context && context.scaffold;
    var scene = (context && context.scene) || (scaffold && scaffold.scene);
    var renderer = (context && context.renderer) || (scaffold && scaffold.renderer);
    var lights = scaffold && scaffold.lights;
    var sun = (lights && lights.sun) || (scene && scene.getObjectByName ? scene.getObjectByName('DirectionalSunLight') : null);
    var hemisphere = (lights && lights.hemisphere) || (scene && scene.getObjectByName ? scene.getObjectByName('SkyFillLight') : null);
    var ambient = (lights && lights.ambient) || (scene && scene.getObjectByName ? scene.getObjectByName('AmbientFillLight') : null);
    if (!THREE || !scene || !renderer || !sun || !hemisphere || !ambient || !sun.target || !scene.fog) {
      throw new Error('昼夜模块缺少场景、渲染器、光照或雾引用。');
    }

    var bounds = scaffold && scaffold.data && scaffold.data.bounds;
    var center = {
      x: bounds ? (bounds.minX + bounds.maxX) / 2 : sun.target.position.x,
      z: bounds ? (bounds.minZ + bounds.maxZ) / 2 : sun.target.position.z
    };

    var original = {
      background: scene.background,
      fog: { color: scene.fog.color.clone(), near: scene.fog.near, far: scene.fog.far },
      hemi: { color: hemisphere.color.clone(), groundColor: hemisphere.groundColor.clone(), intensity: hemisphere.intensity },
      amb: { color: ambient.color.clone(), intensity: ambient.intensity },
      sun: {
        color: sun.color.clone(),
        intensity: sun.intensity,
        position: sun.position.clone(),
        target: sun.target.position.clone(),
        shadowFar: sun.shadow && sun.shadow.camera ? sun.shadow.camera.far : null,
        shadowRadius: sun.shadow && typeof sun.shadow.radius === 'number' ? sun.shadow.radius : null
      },
      clear: typeof renderer.getClearColor === 'function' ? renderer.getClearColor(new THREE.Color()) : null,
      clearAlpha: typeof renderer.getClearAlpha === 'function' ? renderer.getClearAlpha() : 1
    };

    var skyTexture = scaffold && scaffold.skyTexture ? scaffold.skyTexture : null;
    var skyCanvas = skyTexture && skyTexture.image && typeof skyTexture.image.getContext === 'function' ? skyTexture.image : null;
    var skyCtx = skyCanvas ? skyCanvas.getContext('2d') : null;
    var skyFallback = null;

    function paintSky(colors) {
      if (skyCtx) {
        var height = skyCanvas.height || 512;
        var gradient = skyCtx.createLinearGradient(0, 0, 0, height);
        for (var i = 0; i < SKY_STOPS.length; i++) gradient.addColorStop(SKY_STOPS[i], rgbCss(colors[SKY_INDEX[i]]));
        skyCtx.fillStyle = gradient;
        skyCtx.fillRect(0, 0, skyCanvas.width || 4, height);
        if (skyTexture) skyTexture.needsUpdate = true;
      } else {
        if (!skyFallback) {
          skyFallback = new THREE.Color();
          scene.background = skyFallback;
        }
        skyFallback.setRGB(colors[4][0], colors[4][1], colors[4][2]);
      }
    }

    var clearScratch = new THREE.Color();
    function apply(state) {
      paintSky(state.sky);
      scene.fog.color.setRGB(state.fog.color[0], state.fog.color[1], state.fog.color[2]);
      scene.fog.near = state.fog.near;
      scene.fog.far = state.fog.far;

      hemisphere.color.setRGB(state.hemi.sky[0], state.hemi.sky[1], state.hemi.sky[2]);
      hemisphere.groundColor.setRGB(state.hemi.ground[0], state.hemi.ground[1], state.hemi.ground[2]);
      hemisphere.intensity = state.hemi.intensity;
      ambient.color.setRGB(state.amb.color[0], state.amb.color[1], state.amb.color[2]);
      ambient.intensity = state.amb.intensity;
      sun.color.setRGB(state.sun.color[0], state.sun.color[1], state.sun.color[2]);
      sun.intensity = state.sun.intensity;

      sun.position.set(center.x + state.sun.x, state.sun.y, center.z + state.sun.z);
      sun.target.position.set(center.x, 0, center.z);
      if (sun.shadow) {
        if (sun.shadow.camera && Math.abs(sun.shadow.camera.far - state.shadow.far) > 1e-6) {
          sun.shadow.camera.far = state.shadow.far;
          sun.shadow.camera.updateProjectionMatrix();
        }
        if (typeof state.shadow.radius === 'number') sun.shadow.radius = state.shadow.radius;
      }
      clearScratch.setRGB(state.clear[0], state.clear[1], state.clear[2]);
      renderer.setClearColor(clearScratch, 1);
    }

    var doc = global.document;
    if (!doc) throw new Error('昼夜模块需要浏览器 document。');
    var mount = doc.getElementById('app') || doc.body;
    if (!mount) throw new Error('昼夜切换界面缺少可挂载的 #app 节点。');
    var staleRoot = doc.getElementById('campus-daynight');
    if (staleRoot && staleRoot.parentNode) staleRoot.parentNode.removeChild(staleRoot);
    var staleStyle = doc.getElementById('campus-daynight-style');
    if (staleStyle && staleStyle.parentNode) staleStyle.parentNode.removeChild(staleStyle);
    var style = doc.createElement('style');
    style.id = 'campus-daynight-style';
    style.textContent = STYLE;
    (doc.head || doc.documentElement).appendChild(style);
    var root = doc.createElement('div');
    root.id = 'campus-daynight';
    root.className = 'campus-daynight';
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', '时段切换');
    root.setAttribute('data-period', 'morning');
    root.innerHTML = '<button type="button" id="campus-daynight-toggle" class="campus-daynight__button" title="切换时段（快捷键 T）"><span class="campus-daynight__kicker" aria-hidden="true">时段</span><span class="campus-daynight__name" id="campus-daynight-name" aria-live="polite">早晨</span><span class="campus-daynight__key" aria-hidden="true">T</span></button>';
    mount.appendChild(root);
    var button = doc.getElementById('campus-daynight-toggle');
    var name = doc.getElementById('campus-daynight-name');
    if (!button || !name) throw new Error('昼夜切换界面节点创建失败。');

    var disposed = false;
    var periodKey = 'morning';
    var live = clone(PRESETS.morning);
    var transition = null;

    function updateLabel() {
      var label = LABELS[periodKey];
      name.textContent = label;
      root.setAttribute('data-period', periodKey);
      button.setAttribute('aria-label', '当前时段：' + label + '，点击切换（快捷键 T）');
      button.title = '当前时段：' + label + '（点击或按 T 切换）';
    }

    function setPeriod(nextKey, options) {
      if (disposed || !PRESETS[nextKey]) return false;
      options = options || {};
      if (options.immediate) {
        transition = null;
        live = clone(PRESETS[nextKey]);
        periodKey = nextKey;
        apply(live);
        updateLabel();
        return true;
      }
      if (!transition && nextKey === periodKey) return true;
      if (transition && transition.toKey === nextKey) return true;
      transition = { from: clone(live), to: clone(PRESETS[nextKey]), startedAt: nowMs(), toKey: nextKey };
      periodKey = nextKey;
      updateLabel();
      return true;
    }

    function nextPeriod() {
      return setPeriod(ORDER[(ORDER.indexOf(periodKey) + 1) % ORDER.length]);
    }

    function update() {
      if (disposed || !transition) return;
      var t = clamp01((nowMs() - transition.startedAt) / DURATION_MS);
      lerpState(transition.from, transition.to, t * t * (3 - 2 * t), live);
      apply(live);
      if (t >= 1) {
        live = clone(transition.to);
        periodKey = transition.toKey;
        transition = null;
        apply(live);
      }
    }

    function onButtonClick(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      nextPeriod();
    }

    function onKeyDown(event) {
      if (disposed || !event || event.isComposing || event.keyCode === 229) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || event.defaultPrevented) return;
      var target = event.target;
      if (target && target.tagName) {
        var tag = String(target.tagName).toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable === true) return;
      }
      if (event.code === 'KeyT' || event.key === 't' || event.key === 'T') {
        if (event.cancelable) event.preventDefault();
        nextPeriod();
      }
    }

    function lightingState() {
      return {
        sun: {
          color: toHex(live.sun.color),
          intensity: sun.intensity,
          position: { x: sun.position.x, y: sun.position.y, z: sun.position.z }
        },
        ambient: { color: toHex(live.amb.color), intensity: ambient.intensity },
        hemisphere: {
          sky: toHex(live.hemi.sky),
          ground: toHex(live.hemi.ground),
          intensity: hemisphere.intensity
        },
        fog: { color: toHex(live.fog.color), near: scene.fog.near, far: scene.fog.far },
        sky: live.sky.map(toHex),
        clear: toHex(live.clear),
        shadow: {
          far: sun.shadow && sun.shadow.camera ? sun.shadow.camera.far : null,
          radius: sun.shadow ? sun.shadow.radius : null
        }
      };
    }

    function getState() {
      return {
        period: periodKey,
        label: LABELS[periodKey],
        transitioning: !!transition,
        progress: transition ? clamp01((nowMs() - transition.startedAt) / DURATION_MS) : 1,
        duration: DURATION,
        order: ORDER.slice(),
        lighting: lightingState()
      };
    }

    function restoreOriginal() {
      if (skyCtx) {
        paintSky(PRESETS.morning.sky);
        scene.background = original.background;
      } else {
        scene.background = original.background;
        skyFallback = null;
      }
      scene.fog.color.copy(original.fog.color);
      scene.fog.near = original.fog.near;
      scene.fog.far = original.fog.far;
      hemisphere.color.copy(original.hemi.color);
      hemisphere.groundColor.copy(original.hemi.groundColor);
      hemisphere.intensity = original.hemi.intensity;
      ambient.color.copy(original.amb.color);
      ambient.intensity = original.amb.intensity;
      sun.color.copy(original.sun.color);
      sun.intensity = original.sun.intensity;
      sun.position.copy(original.sun.position);
      sun.target.position.copy(original.sun.target);
      if (sun.shadow) {
        if (original.sun.shadowFar !== null && sun.shadow.camera) {
          sun.shadow.camera.far = original.sun.shadowFar;
          sun.shadow.camera.updateProjectionMatrix();
        }
        if (original.sun.shadowRadius !== null) sun.shadow.radius = original.sun.shadowRadius;
      }
      if (original.clear) renderer.setClearColor(original.clear, original.clearAlpha);
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      transition = null;
      global.removeEventListener('keydown', onKeyDown);
      button.removeEventListener('click', onButtonClick);
      if (root.parentNode) root.parentNode.removeChild(root);
      if (style.parentNode) style.parentNode.removeChild(style);
      restoreOriginal();
    }

    button.addEventListener('click', onButtonClick);
    global.addEventListener('keydown', onKeyDown);
    apply(live);
    updateLabel();
    if (typeof console !== 'undefined' && console.info) {
      console.info('[CampusDayNight] M4-1 已启动：默认早晨，右上角按钮或 T 键循环切换早晨/黄昏/夜晚（' + DURATION + ' 秒平滑过渡）。');
    }

    return {
      getState: getState,
      getPeriod: function () { return periodKey; },
      setPeriod: setPeriod,
      nextPeriod: nextPeriod,
      update: update,
      dispose: dispose
    };
  }

  function createModule() {
    var system = null;
    return {
      init: function (context) {
        if (system) return;
        system = createSystem(context);
        context.dayNight = system;
      },
      update: function () {
        if (system) system.update();
      },
      dispose: function (context) {
        if (!system) return;
        var disposing = system;
        system = null;
        if (context.dayNight === disposing) context.dayNight = null;
        disposing.dispose();
      }
    };
  }

  global.CampusDayNight = {
    createModule: createModule,
    ORDER: ORDER,
    TRANSITION_SECONDS: DURATION,
    PRESETS: PRESETS
  };

  // index.html 不经过 src/main.js 的改动加载本模块：等 player 运行后通过公共
  // registerModule API 自动挂载，挂载成功即清除定时器（与 npc.js 相同的桥接方式）。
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
    if (names.indexOf('daynight') !== -1) {
      stopAutoMountTimer();
      return true;
    }
    if (names.indexOf('player') === -1) return false;
    try {
      app.registerModule('daynight', createModule());
      stopAutoMountTimer();
      return true;
    } catch (error) {
      stopAutoMountTimer();
      if (typeof console !== 'undefined' && console.error) {
        console.error('[CampusDayNight] 昼夜模块挂载失败：' + (error && error.message ? error.message : error), error);
      }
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
