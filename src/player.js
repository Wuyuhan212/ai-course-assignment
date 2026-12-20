/*
 * src/player.js — M0-3 临时可操控玩家 + 第三人称相机占位。
 *
 * Classic script (no import/export/fetch). src/main.js attaches it with a
 * same-origin script element (index.html stays untouched) and waits for it
 * before booting. Exposes window.CampusPlayer.createModule().
 *
 * This milestone is intentionally a PLACEHOLDER:
 *   - an orange capsule-ish token with a cyan heading marker (not the final avatar)
 *   - W/A/S/D + arrow keys move relative to the horizontal camera facing
 *   - delta-time movement, normalized diagonals, cleared keys on blur / tab hide
 *   - a direct elevated-back follow camera; drag to orbit, wheel to zoom (clamped)
 * There is deliberately NO building/water collision, walk animation, camera damping
 * or camera obstacle avoidance here — those belong to M1 and replace the seams below.
 * The only guard is a temporary rectangle clamp to data.bounds so the token cannot
 * walk off the campus board ("不飞出地图"); M1-2 replaces it with real boundaries.
 *
 * TODO(M1-1) buildPlaceholderModel(): replace with the low-poly protagonist and
 *            idle/walk animation. Keep the root contract (feet at y=0, local +Z is
 *            forward) and leave input mapping + PLAYER_CONFIG.moveSpeed intact.
 * TODO(M1-2) resolveMove(): replace the pass-through with collision + boundary
 *            sliding built from window.CampusData. The signature
 *            resolveMove(currentX, currentZ, deltaX, deltaZ) -> { x, z } stays.
 * TODO(M1-3) createCameraRig(): replace with the damped, obstacle-aware camera.
 *            Keep rig.yaw / rig.pitch / rig.distance and update(delta, focus).
 *
 * Stable handles for later modules (attached on context by init()):
 *   context.player       player    { root, position, heading, moving, config, getState() }
 *   context.playerCamera cameraRig { yaw, pitch, distance, update(delta, focus) }
 *   context.playerInput  input     { isDown(code), getAxes(), clear() }
 * M0-2 gray-box data and src/scene.js are not modified or rebuilt here.
 *
 * Third-person readability: the M0-2 label sprites were authored for the distant
 * overview camera and use depthTest:false. While this module is active they are
 * only scaled down (never moved/hidden/renamed) so they read as small nameplates;
 * their original transforms are restored on dispose. scene.js / campus.js stay
 * byte-for-byte untouched.
 */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------------ config */

  var PLAYER_CONFIG = Object.freeze({
    moveSpeed: 16,          // world units per second (M1 keeps this parameter)
    spawnX: 59,             // east side of 图书馆前广场 (centre 57/41, radius 6)
    spawnZ: 38.5,           // 3.5 units from the future npc-librarian start
    spawnHeading: 2.7917,   // faces initial camera-forward (north-north-east)
    bodyRadius: 0.78        // placeholder silhouette radius (no collision yet)
  });

  var CAMERA_CONFIG = Object.freeze({
    initialYaw: -0.35,      // camera sits south-west of the player
    initialPitch: 0.58,     // ~33° above the horizon
    initialDistance: 24,
    minPitch: 0.2,          // keep the placeholder camera above the ground plane
    maxPitch: 1.2,
    minDistance: 12,
    maxDistance: 46,
    targetHeight: 1.7,      // look at chest/head height, not the feet
    dragSensitivity: 0.0045,
    wheelZoomRate: 0.03     // distance units per wheel deltaY unit
  });

  var LABEL_DISPLAY = Object.freeze({
    maxPixelHeight: 30      // nameplate height cap for the close third-person view
  });

  // event.code → [x (right), z (forward)] in camera space. Layout independent.
  var KEY_VECTORS = Object.freeze({
    KeyW: Object.freeze([0, 1]),
    ArrowUp: Object.freeze([0, 1]),
    KeyS: Object.freeze([0, -1]),
    ArrowDown: Object.freeze([0, -1]),
    KeyA: Object.freeze([-1, 0]),
    ArrowLeft: Object.freeze([-1, 0]),
    KeyD: Object.freeze([1, 0]),
    ArrowRight: Object.freeze([1, 0])
  });

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function wrapAngle(angle) {
    var twoPi = Math.PI * 2;
    angle = (angle + Math.PI) % twoPi;
    if (angle < 0) angle += twoPi;
    return angle - Math.PI;
  }

  /* ------------------------------------------------------------------- input */

  function createKeyboardInput(win, doc) {
    var down = Object.create(null);
    var disposed = false;

    function isEditable(target) {
      if (!target || !target.tagName) return false;
      var tag = String(target.tagName).toUpperCase();
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable === true;
    }

    function onKeyDown(event) {
      if (disposed) return;
      if (!Object.prototype.hasOwnProperty.call(KEY_VECTORS, event.code)) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditable(event.target)) return;
      down[event.code] = true;
      // Stop arrow keys from scrolling the page while they drive the player.
      if (event.cancelable) event.preventDefault();
    }

    function onKeyUp(event) {
      if (!Object.prototype.hasOwnProperty.call(KEY_VECTORS, event.code)) return;
      delete down[event.code];
    }

    function clear() {
      for (var code in down) delete down[code];
    }

    // A keyup can be lost when focus leaves the page; clear state on every exit.
    function onBlur() { clear(); }
    function onVisibilityChange() { if (doc.hidden) clear(); }
    function onPageHide() { clear(); }

    win.addEventListener('keydown', onKeyDown, { passive: false });
    win.addEventListener('keyup', onKeyUp, { passive: true });
    win.addEventListener('blur', onBlur);
    win.addEventListener('pagehide', onPageHide);
    doc.addEventListener('visibilitychange', onVisibilityChange);

    function getAxes() {
      var x = 0;
      var z = 0;
      for (var code in KEY_VECTORS) {
        if (!down[code]) continue;
        x += KEY_VECTORS[code][0];
        z += KEY_VECTORS[code][1];
      }
      return { x: clamp(x, -1, 1), z: clamp(z, -1, 1) };
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      clear();
      win.removeEventListener('keydown', onKeyDown);
      win.removeEventListener('keyup', onKeyUp);
      win.removeEventListener('blur', onBlur);
      win.removeEventListener('pagehide', onPageHide);
      doc.removeEventListener('visibilitychange', onVisibilityChange);
    }

    return {
      isDown: function (code) { return down[code] === true; },
      getAxes: getAxes,
      clear: clear,
      dispose: dispose
    };
  }

  /* -------------------------------------------------- placeholder camera rig */

  // TODO(M1-3): placeholder only. Position is recomputed directly every frame:
  // no damping, no obstacle raycast, no anti-clip. Pitch and distance are clamped.
  function createCameraRig(THREE, camera, canvas, win) {
    var state = {
      yaw: CAMERA_CONFIG.initialYaw,
      pitch: CAMERA_CONFIG.initialPitch,
      distance: CAMERA_CONFIG.initialDistance
    };
    var disposed = false;
    var dragPointerId = null;
    var lastPointerX = 0;
    var lastPointerY = 0;
    var lookTarget = new THREE.Vector3();

    function orbitBy(deltaYaw, deltaPitch) {
      state.yaw = wrapAngle(state.yaw + deltaYaw);
      state.pitch = clamp(state.pitch + deltaPitch, CAMERA_CONFIG.minPitch, CAMERA_CONFIG.maxPitch);
    }

    function zoomBy(scrollDelta) {
      state.distance = clamp(
        state.distance + scrollDelta * CAMERA_CONFIG.wheelZoomRate,
        CAMERA_CONFIG.minDistance,
        CAMERA_CONFIG.maxDistance
      );
    }

    function onPointerDown(event) {
      if (disposed || dragPointerId !== null) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (event.isPrimary === false) return;
      dragPointerId = event.pointerId;
      lastPointerX = event.clientX;
      lastPointerY = event.clientY;
      if (typeof canvas.setPointerCapture === 'function') {
        try { canvas.setPointerCapture(event.pointerId); } catch (error) { /* capture is optional */ }
      }
      if (event.cancelable) event.preventDefault();
    }

    function onPointerMove(event) {
      if (disposed || event.pointerId !== dragPointerId) return;
      var dx = event.clientX - lastPointerX;
      var dy = event.clientY - lastPointerY;
      lastPointerX = event.clientX;
      lastPointerY = event.clientY;
      // Drag right → orbit right; drag down → raise the camera (orbit-controls feel).
      orbitBy(-dx * CAMERA_CONFIG.dragSensitivity, dy * CAMERA_CONFIG.dragSensitivity);
    }

    function cancelDrag() {
      if (dragPointerId === null) return;
      var id = dragPointerId;
      dragPointerId = null;
      if (typeof canvas.hasPointerCapture === 'function' && canvas.hasPointerCapture(id)) {
        try { canvas.releasePointerCapture(id); } catch (error) { /* already released */ }
      }
    }

    function onPointerUp(event) {
      if (event.pointerId === dragPointerId) cancelDrag();
    }

    function onLostPointerCapture(event) {
      if (event.pointerId === dragPointerId) dragPointerId = null;
    }

    function onWheel(event) {
      if (disposed) return;
      var unit = event.deltaMode === 1 ? 16 : (event.deltaMode === 2 ? 400 : 1);
      if (event.cancelable) event.preventDefault();
      zoomBy(event.deltaY * unit);
    }

    function onWindowBlur() { cancelDrag(); }

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('lostpointercapture', onLostPointerCapture);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    win.addEventListener('blur', onWindowBlur);

    /** Direct elevated-back follow of `focus` (a THREE.Vector3 at the player feet). */
    function update(deltaSeconds, focus) {
      if (disposed) return;
      var horizontal = Math.cos(state.pitch) * state.distance;
      var targetY = focus.y + CAMERA_CONFIG.targetHeight;
      lookTarget.set(focus.x, targetY, focus.z);
      camera.position.set(
        focus.x + Math.sin(state.yaw) * horizontal,
        targetY + Math.sin(state.pitch) * state.distance,
        focus.z + Math.cos(state.yaw) * horizontal
      );
      camera.lookAt(lookTarget);
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      cancelDrag();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('lostpointercapture', onLostPointerCapture);
      canvas.removeEventListener('wheel', onWheel);
      win.removeEventListener('blur', onWindowBlur);
    }

    return Object.freeze({
      limits: CAMERA_CONFIG,
      get yaw() { return state.yaw; },
      get pitch() { return state.pitch; },
      get distance() { return state.distance; },
      get dragging() { return dragPointerId !== null; },
      orbitBy: orbitBy,
      zoomBy: zoomBy,
      cancelDrag: cancelDrag,
      update: update,
      dispose: dispose
    });
  }

  /* ------------------------------------ label readability (third-person only) */

  /**
   * The M0-2 sprites (building/water/field/chest labels) are sized for the aerial
   * overview and render with depthTest:false. Seen from ~24 units away they would
   * cover the player, so cap their on-screen height while the placeholder camera
   * is active. Only `sprite.scale` is touched — never names, positions or data —
   * and restore() puts the authored overview scales back on dispose.
   */
  function createLabelAdapter(scaffold, camera, viewport) {
    var labelGroup = scaffold && scaffold.helpers && scaffold.helpers.labels;
    var items = [];
    if (labelGroup && labelGroup.children) {
      for (var i = 0; i < labelGroup.children.length; i++) {
        var sprite = labelGroup.children[i];
        if (sprite && sprite.isSprite && sprite.scale) {
          items.push({ sprite: sprite, width: sprite.scale.x, height: sprite.scale.y });
        }
      }
    }
    var disposed = false;

    function update() {
      if (disposed || items.length === 0) return;
      var tanHalfFov = Math.tan(camera.fov * Math.PI / 360);
      var viewHeight = Math.max(1, viewport.height || 1);
      for (var i = 0; i < items.length; i++) {
        var item = items[i];
        var depth = Math.max(0.001, camera.position.distanceTo(item.sprite.position));
        var worldPerPixel = 2 * depth * tanHalfFov / viewHeight;
        var shownHeight = Math.min(item.height, worldPerPixel * LABEL_DISPLAY.maxPixelHeight);
        var ratio = shownHeight / item.height;
        item.sprite.scale.set(item.width * ratio, shownHeight, 1);
      }
    }

    function restore() {
      if (disposed) return;
      disposed = true;
      for (var i = 0; i < items.length; i++) {
        items[i].sprite.scale.set(items[i].width, items[i].height, 1);
      }
      items.length = 0;
    }

    return { update: update, restore: restore };
  }

  /* --------------------------------------------------- placeholder avatar/body */

  // TODO(M1-1): delete this temporary silhouette and attach the final low-poly
  // avatar (with idle/walk states) to the same `visual` slot. The orange token and
  // the cyan nose/visor are only here to make position + facing easy to verify.
  function buildPlaceholderModel(THREE) {
    var visual = new THREE.Group();
    visual.name = 'TempPlayerVisual';
    visual.userData = { placeholder: true, milestone: 'M0-3' };

    var bodyMaterial = new THREE.MeshStandardMaterial({
      color: 0xff5a2e,
      emissive: 0x7a2300,
      emissiveIntensity: 0.55,
      roughness: 0.55,
      metalness: 0.02
    });
    var markerMaterial = new THREE.MeshStandardMaterial({
      color: 0x20d8ff,
      emissive: 0x0a657a,
      emissiveIntensity: 0.9,
      roughness: 0.35,
      metalness: 0.02
    });
    var ringMaterial = new THREE.MeshBasicMaterial({
      color: 0x35e6ff,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    var body = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.82, 1.55, 8, 1), bodyMaterial);
    body.name = 'temp-player-body';
    body.position.y = 0.775;
    body.castShadow = true;
    body.receiveShadow = true;
    visual.add(body);

    var head = new THREE.Mesh(new THREE.SphereGeometry(0.52, 12, 8), bodyMaterial);
    head.name = 'temp-player-head';
    head.position.y = 2.02;
    head.castShadow = true;
    visual.add(head);

    var visor = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.22, 0.28), markerMaterial);
    visor.name = 'temp-player-visor';
    visor.position.set(0, 2.08, 0.42);
    visor.castShadow = true;
    visual.add(visor);

    var headingMarker = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.78, 4, 1), markerMaterial);
    headingMarker.name = 'temp-player-heading';
    headingMarker.rotation.x = Math.PI / 2;
    headingMarker.position.set(0, 1.28, 0.88);
    headingMarker.castShadow = true;
    visual.add(headingMarker);

    var ring = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.2, 24), ringMaterial);
    ring.name = 'temp-player-ring';
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.1; // above road/plaza surfaces (0.03–0.06), below the feet
    visual.add(ring);

    return visual;
  }

  /* --------------------------------------------------------- temporary player */

  function createPlayerActor(THREE, scene, bounds) {
    var root = new THREE.Group();
    root.name = 'TempPlayer';
    root.position.set(PLAYER_CONFIG.spawnX, 0, PLAYER_CONFIG.spawnZ);
    root.rotation.y = PLAYER_CONFIG.spawnHeading;
    root.userData = { kind: 'playerPlaceholder', milestone: 'M0-3', temporary: true };

    var visual = buildPlaceholderModel(THREE);
    root.add(visual);
    scene.add(root);

    var moving = false;

    var mapBounds = null;
    if (bounds && isFinite(bounds.minX) && isFinite(bounds.maxX) && isFinite(bounds.minZ) && isFinite(bounds.maxZ)) {
      mapBounds = Object.freeze({ minX: bounds.minX, maxX: bounds.maxX, minZ: bounds.minZ, maxZ: bounds.maxZ });
    }

    // TODO(M1-2): pass-through only — NO building/water collision, NO sliding yet.
    // Replace the body with real resolution and keep this signature.
    function resolveMove(currentX, currentZ, deltaX, deltaZ) {
      return { x: currentX + deltaX, z: currentZ + deltaZ };
    }

    // TODO(M1-2): temporary safety leash, not the final boundary/collision system.
    // Clamping to the M0-2 data.bounds rectangle keeps the token (and therefore
    // the camera) on the campus board. Buildings, water and the irregular campus
    // outline are intentionally NOT collision-checked in M0-3.
    function clampToMapExtents(x, z) {
      if (!mapBounds) return { x: x, z: z };
      return {
        x: clamp(x, mapBounds.minX, mapBounds.maxX),
        z: clamp(z, mapBounds.minZ, mapBounds.maxZ)
      };
    }

    /**
     * Move for one frame. `axes` is the raw key vector (x=right, z=forward) in
     * camera space; normalising the combined direction makes diagonals the same
     * speed as a single key. Returns true when the player actually moved.
     */
    function step(deltaSeconds, axes, cameraYaw) {
      var length = Math.hypot(axes.x, axes.z);
      if (length === 0) {
        moving = false;
        return false;
      }
      var dt = deltaSeconds > 0 ? deltaSeconds : 0;
      var sinYaw = Math.sin(cameraYaw);
      var cosYaw = Math.cos(cameraYaw);
      // Horizontal camera basis: forward = screen up, right = screen right.
      var worldX = (-sinYaw * axes.z + cosYaw * axes.x) / length;
      var worldZ = (-cosYaw * axes.z - sinYaw * axes.x) / length;
      var distance = PLAYER_CONFIG.moveSpeed * dt;
      var beforeX = root.position.x;
      var beforeZ = root.position.z;
      var next = resolveMove(root.position.x, root.position.z, worldX * distance, worldZ * distance);
      next = clampToMapExtents(next.x, next.z);
      root.position.x = next.x;
      root.position.z = next.z;
      // Temporary facing: snap the token's local +Z toward the move direction.
      // TODO(M1-1): smooth turning + walk animation replace this snap.
      root.rotation.y = Math.atan2(worldX, worldZ);
      moving = root.position.x !== beforeX || root.position.z !== beforeZ;
      return moving;
    }

    function setPosition(x, z) {
      root.position.x = x;
      root.position.z = z;
    }

    function getState() {
      return {
        x: root.position.x,
        y: root.position.y,
        z: root.position.z,
        heading: root.rotation.y,
        moving: moving,
        speed: PLAYER_CONFIG.moveSpeed
      };
    }

    function dispose() {
      scene.remove(root);
      var geometries = new Set();
      var materials = new Set();
      visual.traverse(function (object) {
        if (object.geometry) geometries.add(object.geometry);
        if (object.material) materials.add(object.material);
      });
      geometries.forEach(function (geometry) { geometry.dispose(); });
      materials.forEach(function (material) { material.dispose(); });
    }

    return {
      root: root,
      visual: visual,
      config: PLAYER_CONFIG,
      mapBounds: mapBounds,
      get position() { return root.position; },
      get heading() { return root.rotation.y; },
      isMoving: function () { return moving; },
      getState: getState,
      setPosition: setPosition,
      step: step,
      dispose: dispose
    };
  }

  /* ------------------------------------------------------------- main module */

  // index.html is off-limits for M0-3, so the tiny control legend is created
  // (and removed on dispose) here, together with its scoped style element.
  var HINT_STYLE = [
    '.campus-player-hint {',
    '  position: absolute;',
    '  left: 50%;',
    '  bottom: 22px;',
    '  z-index: 5;',
    '  display: flex;',
    '  flex-wrap: wrap;',
    '  align-items: center;',
    '  justify-content: center;',
    '  gap: 4px 10px;',
    '  width: max-content;',
    '  max-width: calc(100vw - 24px);',
    '  margin: 0;',
    '  padding: 9px 18px 10px;',
    '  border: 1px solid rgba(182, 225, 212, 0.2);',
    '  border-radius: 999px;',
    '  background: rgba(6, 20, 27, 0.74);',
    '  box-shadow: 0 8px 24px rgba(0, 18, 26, 0.28);',
    '  -webkit-backdrop-filter: blur(8px);',
    '  backdrop-filter: blur(8px);',
    '  color: #cfe7e0;',
    '  font: 12.5px/1.5 "Segoe UI Variable Text", "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif;',
    '  letter-spacing: 0.02em;',
    '  text-align: center;',
    '  transform: translateX(-50%);',
    '  pointer-events: none;',
    '  user-select: none;',
    '  -webkit-user-select: none;',
    '}',
    '.campus-player-hint__stage {',
    '  color: #f7d88b;',
    '  font-weight: 600;',
    '  white-space: nowrap;',
    '}',
    '.campus-player-hint kbd {',
    '  display: inline-block;',
    '  min-width: 20px;',
    '  margin: 0 1px;',
    '  padding: 1px 5px;',
    '  border: 1px solid rgba(143, 227, 194, 0.3);',
    '  border-bottom-color: rgba(143, 227, 194, 0.5);',
    '  border-radius: 5px;',
    '  background: rgba(143, 227, 194, 0.1);',
    '  color: #e6fff8;',
    '  font-family: "Cascadia Mono", "Consolas", ui-monospace, monospace;',
    '  font-size: 11px;',
    '  font-weight: 600;',
    '  line-height: 1.45;',
    '  text-align: center;',
    '}',
    '.campus-player-hint__sep { color: rgba(182, 225, 212, 0.42); }',
    '@media (max-width: 520px) {',
    '  .campus-player-hint {',
    '    bottom: 12px;',
    '    gap: 2px 8px;',
    '    padding: 7px 12px 8px;',
    '    border-radius: 14px;',
    '    font-size: 11.5px;',
    '  }',
    '}'
  ].join('\n');

  function installControlsHint(doc) {
    var mount = doc.getElementById('app') || doc.body;
    if (!mount) return { dispose: function () {} };
    var style = doc.createElement('style');
    style.id = 'campus-player-hint-style';
    style.textContent = HINT_STYLE;
    (doc.head || doc.documentElement).appendChild(style);
    var hint = doc.createElement('p');
    hint.id = 'campus-player-hint';
    hint.className = 'campus-player-hint';
    hint.setAttribute('role', 'note');
    hint.setAttribute('aria-label', '操作提示：W A S D 或方向键移动，鼠标拖动环绕，滚轮缩放');
    hint.innerHTML =
      '<span class="campus-player-hint__stage">M0-3 占位操控</span>' +
      '<span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / <kbd>方向键</kbd> 移动</span>' +
      '<span class="campus-player-hint__sep" aria-hidden="true">·</span>' +
      '<span>鼠标拖动 环绕</span>' +
      '<span class="campus-player-hint__sep" aria-hidden="true">·</span>' +
      '<span>滚轮 缩放</span>';
    mount.appendChild(hint);
    return {
      element: hint,
      dispose: function () {
        if (hint.parentNode) hint.parentNode.removeChild(hint);
        if (style.parentNode) style.parentNode.removeChild(style);
      }
    };
  }

  /** Create the hooks passed to app.registerModule('player', hooks) by main.js. */
  function createModule() {
    var hooks = {
      player: null,
      cameraRig: null,
      input: null,
      labelAdapter: null,
      hint: null,
      eyebrow: null,
      previousEyebrow: null,
      previousTitle: null,

      init: function (ctx) {
        if (hooks.player) return;
        var input = null;
        var player = null;
        var rig = null;
        var adapter = null;
        var hint = null;
        try {
          input = createKeyboardInput(global, document);
          player = createPlayerActor(ctx.THREE, ctx.scene,
            ctx.scaffold && ctx.scaffold.data ? ctx.scaffold.data.bounds : null);
          rig = createCameraRig(ctx.THREE, ctx.camera, ctx.canvas, global);
          adapter = createLabelAdapter(ctx.scaffold, ctx.camera, ctx.viewport);
          rig.update(0, player.root.position);
          adapter.update();
          hint = installControlsHint(document);
        } catch (error) {
          if (hint) hint.dispose();
          if (adapter) adapter.restore();
          if (rig) rig.dispose();
          if (player) player.dispose();
          if (input) input.dispose();
          throw error;
        }

        hooks.player = player;
        hooks.cameraRig = rig;
        hooks.input = input;
        hooks.labelAdapter = adapter;
        hooks.hint = hint;
        ctx.player = player;
        ctx.playerCamera = rig;
        ctx.playerInput = input;

        var eyebrow = document.querySelector('.scene-title__eyebrow');
        hooks.eyebrow = eyebrow;
        hooks.previousEyebrow = eyebrow ? eyebrow.textContent : null;
        hooks.previousTitle = document.title;
        document.title = '校园寻宝：星图谜踪 · M0-3 临时玩家与相机占位';
        if (eyebrow) eyebrow.textContent = '✦ M0-3 · 临时玩家与相机占位';
      },

      update: function (deltaSeconds, elapsedSeconds, ctx) {
        if (!hooks.player) return;
        var axes = hooks.input.getAxes();
        hooks.player.step(deltaSeconds, axes, hooks.cameraRig.yaw);
        hooks.cameraRig.update(deltaSeconds, hooks.player.root.position);
        hooks.labelAdapter.update();
      },

      resize: function (viewport, ctx) {
        if (!hooks.player) return;
        // scaffold.resize() puts the shared camera back into the overview pose;
        // restore the placeholder follow pose immediately on resize / DPR change.
        hooks.cameraRig.update(0, hooks.player.root.position);
        hooks.labelAdapter.update();
      },

      dispose: function (ctx) {
        if (hooks.input) hooks.input.dispose();
        if (hooks.cameraRig) hooks.cameraRig.dispose();
        if (hooks.labelAdapter) hooks.labelAdapter.restore();
        if (hooks.player) hooks.player.dispose();
        if (hooks.hint) hooks.hint.dispose();
        if (hooks.eyebrow) hooks.eyebrow.textContent = hooks.previousEyebrow;
        if (typeof hooks.previousTitle === 'string') document.title = hooks.previousTitle;
        if (ctx.player === hooks.player) ctx.player = null;
        if (ctx.playerCamera === hooks.cameraRig) ctx.playerCamera = null;
        if (ctx.playerInput === hooks.input) ctx.playerInput = null;
        hooks.input = null;
        hooks.cameraRig = null;
        hooks.labelAdapter = null;
        hooks.player = null;
        hooks.hint = null;
        hooks.eyebrow = null;
        hooks.previousEyebrow = null;
        hooks.previousTitle = null;
      }
    };
    return hooks;
  }

  global.CampusPlayer = Object.freeze({
    createModule: createModule,
    PLAYER_CONFIG: PLAYER_CONFIG,
    CAMERA_CONFIG: CAMERA_CONFIG,
    KEY_VECTORS: KEY_VECTORS
  });
})(window);
