/*
 * src/player.js — player actor + third-person camera rig (M1-1 / M1-2 / M1-3).
 *
 * Classic script (no import/export/fetch). src/main.js attaches it with a
 * same-origin script element and waits for it before booting. Exposes
 * window.CampusPlayer.createModule().
 *
 * The character model and its code-driven idle/walk animation live in
 * src/character.js (window.CampusCharacter); collision + boundary sliding live
 * in src/collision.js (window.CampusCollision); this file owns:
 *   - W/A/S/D + arrow keys relative to the horizontal camera facing
 *   - delta-time movement, normalized diagonals, cleared keys on blur / tab hide
 *   - calling the collision resolver (M1-2) and driving the idle/walk animation
 *   - the damped third-person camera with drag orbit, wheel zoom, building
 *     occlusion pull-in and a height safety floor (M1-3)
 *   - frame-rate-independent smooth turning toward the movement direction (M1-1)
 *
 * Stable handles for later modules (attached on context by init()):
 *   context.player       player    { root, position, heading, moving, config, character, collision, getState() }
 *   context.playerCamera cameraRig { yaw, pitch, distance, update(delta, focus), getState() }
 *   context.playerInput  input     { isDown(code), getAxes(), clear() }
 *   context.playerCollision collision { isFree, resolveMove, setDebug, updateDebug, ... }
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
    bodyRadius: 0.55        // M1-2 collision circle radius (keeps roads/chests reachable)
  });

  var CAMERA_CONFIG = Object.freeze({
    initialYaw: -0.35,      // camera sits south-west of the player
    initialPitch: 0.58,     // ~33° above the horizon
    initialDistance: 24,
    minPitch: 0.2,          // keep the orbit camera above the ground plane
    maxPitch: 1.2,
    minDistance: 12,
    maxDistance: 46,
    targetHeight: 1.7,      // look at chest/head height, not the feet
    dragSensitivity: 0.0045,
    wheelZoomRate: 0.03,    // distance units per wheel deltaY unit
    followResponse: 10,     // 1/s, frame-rate-independent look-target damping
    positionResponse: 14,   // 1/s, frame-rate-independent camera-position damping
    cameraCollisionRadius: 0.3,
    occlusionMargin: 0.04,
    minimumHeight: 1.0,     // world-y safety floor above ground (0) and water (0.02)
    lookLagRatio: 0.35,     // cap look-target lag to a fraction of the camera distance
    minimumNearPlane: 0.05  // tight-occlusion near plane; normal view keeps the scene value
  });

  var LABEL_DISPLAY = Object.freeze({
    maxPixelHeight: 30      // nameplate height cap for the close third-person view
  });

  var TURN_RESPONSE = 14;   // 1/s, frame-rate-independent heading smoothing (M1-1)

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

  /* ------------------------------------------------------- third-person camera */

  // Position and look target are exponentially damped (frame-rate independent).
  // Buildings from the M0-2 layout are tested as 3D OBBs along the player→camera
  // segment; if blocked, the camera pulls in. The user orbit distance itself is
  // unchanged, so the camera eases back out when the obstruction clears.
  function createCameraRig(THREE, camera, canvas, win, data) {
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
    var actualTarget = new THREE.Vector3();
    var desiredCamera = new THREE.Vector3();
    var safeCamera = new THREE.Vector3();
    var smoothedCamera = new THREE.Vector3();
    var initialized = false;
    var baseNear = camera && isFinite(camera.near) ? camera.near : 0.5;

    var cameraObstacles = [];
    if (data && Array.isArray(data.buildings)) {
      for (var bi = 0; bi < data.buildings.length; bi++) {
        var building = data.buildings[bi];
        if (!building || !isFinite(building.x) || !isFinite(building.z) ||
            !isFinite(building.width) || !isFinite(building.depth) || !isFinite(building.height) ||
            !(building.height > 0)) continue;
        var rotation = building.rotationY || 0;
        cameraObstacles.push({
          x: building.x,
          z: building.z,
          hw: building.width / 2,
          hd: building.depth / 2,
          height: building.height,
          cos: Math.cos(rotation),
          sin: Math.sin(rotation)
        });
      }
    }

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

    /**
     * Entry fraction (0..1) of the segment target→candidate into a building box
     * expanded by the camera radius, or Infinity when there is no hit. The box
     * is tested in the building's local XZ frame and includes its real height,
     * so a high camera can see over a low roof while a wall still blocks it.
     */
    function segmentBoxEntry(from, to, obstacle) {
      var pad = CAMERA_CONFIG.cameraCollisionRadius;
      var fx = from.x - obstacle.x;
      var fz = from.z - obstacle.z;
      var tx = to.x - obstacle.x;
      var tz = to.z - obstacle.z;
      var ax = fx * obstacle.cos - fz * obstacle.sin;
      var az = fx * obstacle.sin + fz * obstacle.cos;
      var bx = tx * obstacle.cos - tz * obstacle.sin;
      var bz = tx * obstacle.sin + tz * obstacle.cos;
      var tMin = 0;
      var tMax = 1;
      var axes = [
        [ax, bx, -obstacle.hw - pad, obstacle.hw + pad],
        [from.y, to.y, -pad, obstacle.height + pad],
        [az, bz, -obstacle.hd - pad, obstacle.hd + pad]
      ];
      for (var i = 0; i < axes.length; i++) {
        var start = axes[i][0];
        var end = axes[i][1];
        var low = axes[i][2];
        var high = axes[i][3];
        var delta = end - start;
        if (Math.abs(delta) < 1e-12) {
          if (start < low || start > high) return Infinity;
          continue;
        }
        var t1 = (low - start) / delta;
        var t2 = (high - start) / delta;
        if (t1 > t2) {
          var swap = t1;
          t1 = t2;
          t2 = swap;
        }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return Infinity;
      }
      return tMin;
    }

    /** Pull `candidate` toward `target` until the player→camera segment is clear. */
    function constrainCameraPosition(target, candidate, out) {
      var dx = candidate.x - target.x;
      var dy = candidate.y - target.y;
      var dz = candidate.z - target.z;
      var length = Math.hypot(dx, dy, dz);
      if (length < 1e-9) {
        out.copy(target);
      } else {
        var bestT = Infinity;
        for (var i = 0; i < cameraObstacles.length; i++) {
          var hitT = segmentBoxEntry(target, candidate, cameraObstacles[i]);
          if (hitT < bestT) bestT = hitT;
        }
        var allowed = length;
        if (isFinite(bestT)) {
          allowed = bestT * length - CAMERA_CONFIG.occlusionMargin;
          if (allowed < 0) allowed = 0;
        }
        var ratio = allowed / length;
        out.set(target.x + dx * ratio, target.y + dy * ratio, target.z + dz * ratio);
      }
      if (out.y < CAMERA_CONFIG.minimumHeight) out.y = CAMERA_CONFIG.minimumHeight;
    }

    function getState() {
      var dx = camera.position.x - lookTarget.x;
      var dy = camera.position.y - lookTarget.y;
      var dz = camera.position.z - lookTarget.z;
      return {
        yaw: state.yaw,
        pitch: state.pitch,
        distance: state.distance,
        effectiveDistance: Math.hypot(dx, dy, dz),
        target: { x: lookTarget.x, y: lookTarget.y, z: lookTarget.z },
        position: { x: camera.position.x, y: camera.position.y, z: camera.position.z }
      };
    }

    /** Damped follow of `focus` (a THREE.Vector3 at the player's feet). */
    function update(deltaSeconds, focus) {
      if (disposed) return;
      var dt = deltaSeconds > 0 ? deltaSeconds : 0;
      actualTarget.set(focus.x, focus.y + CAMERA_CONFIG.targetHeight, focus.z);

      var horizontal = Math.cos(state.pitch) * state.distance;
      desiredCamera.set(
        actualTarget.x + Math.sin(state.yaw) * horizontal,
        actualTarget.y + Math.sin(state.pitch) * state.distance,
        actualTarget.z + Math.cos(state.yaw) * horizontal
      );

      if (!initialized || dt <= 0) {
        lookTarget.copy(actualTarget);
        constrainCameraPosition(actualTarget, desiredCamera, smoothedCamera);
        initialized = true;
      } else {
        var followAlpha = 1 - Math.exp(-CAMERA_CONFIG.followResponse * dt);
        lookTarget.lerp(actualTarget, followAlpha);

        constrainCameraPosition(actualTarget, desiredCamera, safeCamera);
        var positionAlpha = 1 - Math.exp(-CAMERA_CONFIG.positionResponse * dt);
        smoothedCamera.lerp(safeCamera, positionAlpha);

        // Final clamp: the smoothed position may still lag behind a newly
        // discovered wall; keep the player→camera segment clear every frame.
        constrainCameraPosition(actualTarget, smoothedCamera, safeCamera);
        smoothedCamera.copy(safeCamera);
      }

      // When a wall squeezes the orbit distance, a look target that is still
      // catching up could leave the player behind the camera. Keep the lag
      // proportional to the remaining camera distance, and only then bring
      // the near plane closer so the character stays visible at tight range.
      var cameraTargetDistance = smoothedCamera.distanceTo(actualTarget);
      var lagX = lookTarget.x - actualTarget.x;
      var lagY = lookTarget.y - actualTarget.y;
      var lagZ = lookTarget.z - actualTarget.z;
      var lagLength = Math.hypot(lagX, lagY, lagZ);
      var maxLag = cameraTargetDistance * CAMERA_CONFIG.lookLagRatio;
      if (lagLength > maxLag) {
        if (maxLag <= 1e-6) {
          lookTarget.copy(actualTarget);
        } else {
          var lagScale = maxLag / lagLength;
          lookTarget.set(
            actualTarget.x + lagX * lagScale,
            actualTarget.y + lagY * lagScale,
            actualTarget.z + lagZ * lagScale
          );
        }
      }
      var closeNear = Math.max(CAMERA_CONFIG.minimumNearPlane, cameraTargetDistance * 0.5);
      var nextNear = Math.min(baseNear, closeNear);
      if (Math.abs(camera.near - nextNear) > 1e-4) {
        camera.near = nextNear;
        camera.updateProjectionMatrix();
      }

      camera.position.copy(smoothedCamera);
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
      if (camera && camera.near !== baseNear) {
        camera.near = baseNear;
        camera.updateProjectionMatrix();
      }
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
      getState: getState,
      dispose: dispose
    });
  }

  /* ------------------------------------ label readability (third-person only) */

  /**
   * The M0-2 sprites (building/water/field/chest labels) are sized for the aerial
   * overview and render with depthTest:false. Seen from ~24 units away they would
   * cover the player, so cap their on-screen height while the third-person camera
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

  /* ------------------------------------------------------------ player actor */

  function createPlayerActor(THREE, scene, data) {
    var characterFactory = global.CampusCharacter;
    if (!characterFactory || typeof characterFactory.create !== 'function') {
      throw new Error('角色模块 src/character.js 未加载。');
    }
    var collisionFactory = global.CampusCollision;
    if (!collisionFactory || typeof collisionFactory.create !== 'function') {
      throw new Error('碰撞模块 src/collision.js 未加载。');
    }
    if (!data || !data.bounds) {
      throw new Error('玩家碰撞缺少校园布局数据。');
    }

    var root = new THREE.Group();
    root.name = 'Player';
    root.position.set(PLAYER_CONFIG.spawnX, 0, PLAYER_CONFIG.spawnZ);
    root.rotation.y = PLAYER_CONFIG.spawnHeading;
    root.userData = { kind: 'player', milestone: 'M1-1', temporary: false };

    var collision = collisionFactory.create(THREE, scene, data, PLAYER_CONFIG.bodyRadius);
    var character = characterFactory.create(THREE);
    var visual = character.group;
    root.add(visual);
    scene.add(root);

    var moving = false;
    var actualSpeed = 0;
    var targetHeading = PLAYER_CONFIG.spawnHeading;

    var mapBounds = null;
    if (data.bounds && isFinite(data.bounds.minX) && isFinite(data.bounds.maxX) &&
        isFinite(data.bounds.minZ) && isFinite(data.bounds.maxZ)) {
      mapBounds = Object.freeze({ minX: data.bounds.minX, maxX: data.bounds.maxX, minZ: data.bounds.minZ, maxZ: data.bounds.maxZ });
    }

    // M1-2: building / water / campus-edge collision and wall sliding are owned
    // by src/collision.js; keep the resolveMove seam signature for later reuse.
    function resolveMove(currentX, currentZ, deltaX, deltaZ) {
      return collision.resolveMove(currentX, currentZ, deltaX, deltaZ);
    }

    // Shortest-path, framerate-independent turn toward the current move heading.
    function updateHeading(dt) {
      if (dt <= 0) return;
      var difference = wrapAngle(targetHeading - root.rotation.y);
      if (Math.abs(difference) < 0.0005) {
        root.rotation.y = targetHeading;
        return;
      }
      root.rotation.y = wrapAngle(root.rotation.y + difference * (1 - Math.exp(-TURN_RESPONSE * dt)));
    }

    /**
     * Move for one frame. `axes` is the raw key vector (x=right, z=forward) in
     * camera space; normalising the combined direction makes diagonals the same
     * speed as a single key. Returns true when the player actually moved.
     */
    function step(deltaSeconds, axes, cameraYaw) {
      var dt = deltaSeconds > 0 ? deltaSeconds : 0;
      var length = Math.hypot(axes.x, axes.z);
      if (length === 0) {
        moving = false;
        actualSpeed = 0;
        updateHeading(dt);
        return false;
      }
      var sinYaw = Math.sin(cameraYaw);
      var cosYaw = Math.cos(cameraYaw);
      // Horizontal camera basis: forward = screen up, right = screen right.
      var worldX = (-sinYaw * axes.z + cosYaw * axes.x) / length;
      var worldZ = (-cosYaw * axes.z - sinYaw * axes.x) / length;
      var distance = PLAYER_CONFIG.moveSpeed * dt;
      var beforeX = root.position.x;
      var beforeZ = root.position.z;
      var next = resolveMove(root.position.x, root.position.z, worldX * distance, worldZ * distance);
      root.position.x = next.x;
      root.position.z = next.z;
      targetHeading = Math.atan2(worldX, worldZ);
      updateHeading(dt);
      var movedDistance = Math.hypot(root.position.x - beforeX, root.position.z - beforeZ);
      moving = movedDistance > 1e-9;
      actualSpeed = moving && dt > 0 ? movedDistance / dt : 0;
      return moving;
    }

    // Drive idle/walk animation from the distance actually moved this frame.
    function updateVisual(deltaSeconds, elapsedSeconds) {
      character.update(deltaSeconds, elapsedSeconds, {
        speed: actualSpeed,
        moving: moving && actualSpeed > 0.01,
        referenceSpeed: PLAYER_CONFIG.moveSpeed
      });
    }

    function updateCollisionDebug() {
      collision.updateDebug(root.position.x, root.position.z);
    }

    function setPosition(x, z) {
      root.position.x = x;
      root.position.z = z;
      moving = false;
      actualSpeed = 0;
    }

    function getState() {
      return {
        x: root.position.x,
        y: root.position.y,
        z: root.position.z,
        heading: root.rotation.y,
        targetHeading: targetHeading,
        moving: moving,
        speed: PLAYER_CONFIG.moveSpeed,
        actualSpeed: actualSpeed,
        character: character.getState()
      };
    }

    function dispose() {
      scene.remove(root);
      character.dispose();
      collision.dispose();
    }

    return {
      root: root,
      visual: visual,
      character: character,
      collision: collision,
      config: PLAYER_CONFIG,
      mapBounds: mapBounds,
      get position() { return root.position; },
      get heading() { return root.rotation.y; },
      isMoving: function () { return moving; },
      getState: getState,
      setPosition: setPosition,
      step: step,
      updateVisual: updateVisual,
      updateCollisionDebug: updateCollisionDebug,
      dispose: dispose
    };
  }

  /* ------------------------------------------------------------- main module */

  // The tiny control legend is created (and removed on dispose) here, together
  // with its scoped style element, so index.html only stays the page shell.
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
    '.campus-player-hint__toggle {',
    '  display: inline-flex;',
    '  align-items: center;',
    '  gap: 5px;',
    '  pointer-events: auto;',
    '  cursor: pointer;',
    '  white-space: nowrap;',
    '}',
    '.campus-player-hint__toggle input {',
    '  width: 13px;',
    '  height: 13px;',
    '  margin: 0;',
    '  accent-color: #8fe3c2;',
    '  cursor: pointer;',
    '}',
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
    hint.setAttribute('aria-label', '操作提示：W A S D 或方向键移动，鼠标拖动环绕，滚轮缩放，可勾选碰撞体调试显示');
    hint.innerHTML =
      '<span class="campus-player-hint__stage">M1-3 平滑相机</span>' +
      '<span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / <kbd>方向键</kbd> 移动</span>' +
      '<span class="campus-player-hint__sep" aria-hidden="true">·</span>' +
      '<span>鼠标拖动 环绕</span>' +
      '<span class="campus-player-hint__sep" aria-hidden="true">·</span>' +
      '<span>滚轮 缩放</span>' +
      '<span class="campus-player-hint__sep" aria-hidden="true">·</span>' +
      '<label class="campus-player-hint__toggle" title="显示碰撞体轮廓（默认关闭）">' +
      '<input type="checkbox" id="campus-collision-debug" aria-label="显示碰撞体调试">碰撞体</label>';
    mount.appendChild(hint);
    return {
      element: hint,
      collisionToggle: hint.querySelector('#campus-collision-debug'),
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
      collisionToggle: null,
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
          player = createPlayerActor(ctx.THREE, ctx.scene, ctx.scaffold ? ctx.scaffold.data : null);
          rig = createCameraRig(ctx.THREE, ctx.camera, ctx.canvas, global, ctx.scaffold ? ctx.scaffold.data : null);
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
        hooks.collisionToggle = hint && hint.collisionToggle ? hint.collisionToggle : null;
        if (hooks.collisionToggle) {
          hooks.collisionToggle.checked = player.collision.isDebugEnabled();
          hooks.collisionToggle.onchange = function () {
            player.collision.setDebug(hooks.collisionToggle.checked);
            // Release focus so WASD/arrow keys keep driving the player after the click.
            if (document.activeElement === hooks.collisionToggle) hooks.collisionToggle.blur();
          };
        }
        ctx.player = player;
        ctx.playerCamera = rig;
        ctx.playerInput = input;
        ctx.playerCollision = player.collision;

        var eyebrow = document.querySelector('.scene-title__eyebrow');
        hooks.eyebrow = eyebrow;
        hooks.previousEyebrow = eyebrow ? eyebrow.textContent : null;
        hooks.previousTitle = document.title;
        document.title = '校园寻宝：星图谜踪 · M1-3 相机平滑跟随与防穿地';
        if (eyebrow) eyebrow.textContent = '✦ M1-3 · 相机平滑跟随与防穿地';
      },

      update: function (deltaSeconds, elapsedSeconds, ctx) {
        if (!hooks.player) return;
        var axes = hooks.input.getAxes();
        hooks.player.step(deltaSeconds, axes, hooks.cameraRig.yaw);
        hooks.player.updateVisual(deltaSeconds, elapsedSeconds);
        hooks.player.updateCollisionDebug();
        hooks.cameraRig.update(deltaSeconds, hooks.player.root.position);
        hooks.labelAdapter.update();
      },

      resize: function (viewport, ctx) {
        if (!hooks.player) return;
        // scaffold.resize() puts the shared camera back into the overview pose;
        // restore the follow pose immediately on resize / DPR change.
        hooks.cameraRig.update(0, hooks.player.root.position);
        hooks.labelAdapter.update();
      },

      dispose: function (ctx) {
        if (hooks.input) hooks.input.dispose();
        if (hooks.cameraRig) hooks.cameraRig.dispose();
        if (hooks.labelAdapter) hooks.labelAdapter.restore();
        if (hooks.collisionToggle) hooks.collisionToggle.onchange = null;
        if (ctx.playerCollision && hooks.player && ctx.playerCollision === hooks.player.collision) ctx.playerCollision = null;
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
        hooks.collisionToggle = null;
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
