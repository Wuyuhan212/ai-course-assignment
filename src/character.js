/*
 * src/character.js — M1-1 original low-poly protagonist + code-driven idle/walk animation.
 *
 * Classic script (no imports, no fetch, no external models, textures or animation
 * libraries). Loaded by index.html before src/main.js; exposes window.CampusCharacter.
 *
 * Contract:
 *   CampusCharacter.create(THREE) -> {
 *     group,                  // THREE.Group; local +Z is forward, feet at y=0
 *     height, config,
 *     update(dt, elapsed, { speed, moving, referenceSpeed }),
 *     getState(),             // { mode, blend, gait, phase, speed, strideLength, footOffset, height }
 *     dispose()
 *   }
 * The group is kept grounded every frame by aligning its lowest vertex with y=0.
 * Player input, movement speed, the player root / collision seam and the camera
 * rig are NOT touched here (player.js keeps those interfaces).
 */
(function (global) {
  'use strict';

  var CONFIG = Object.freeze({
    height: 1.71,
    strideLength: 2.4,       // world units travelled per full two-step cycle
    legSwing: 0.52,          // rad, thigh swing amplitude at full speed
    armSwing: 0.46,          // rad, shoulder swing amplitude at full speed
    kneeSwing: 0.5,          // rad, extra knee bend while a leg is behind
    elbowBend: 0.22,         // rad, constant natural forearm bend
    idleBreathe: 0.006,      // upper-body vertical breathing (world units)
    idleBreatheSpeed: 1.7,   // rad/s
    idleArmSway: 0.025,
    blendRate: 12,           // 1/s, idle <-> walk pose blend
    gaitMin: 0.3,
    gaitMax: 1.2,
    referenceSpeed: 16       // world units/s; swing amplitude scales relative to this
  });

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function createCharacter(THREE) {
    if (!THREE) throw new Error('CampusCharacter.create 需要 THREE（Three.js r128）。');

    var group = new THREE.Group();
    group.name = 'PlayerCharacter';
    group.userData = { kind: 'lowPolyCharacter', milestone: 'M1-1', height: CONFIG.height };

    function material(color, options) {
      var opts = options || {};
      return new THREE.MeshStandardMaterial({
        color: color,
        roughness: opts.roughness !== undefined ? opts.roughness : 0.82,
        metalness: opts.metalness !== undefined ? opts.metalness : 0.02,
        flatShading: true
      });
    }

    var mats = {
      jacket: material(0x2e7d8f),
      jacketDark: material(0x235e70),
      pants: material(0x334155),
      boots: material(0x1d2633),
      sole: material(0xcfd6d2, { roughness: 0.95 }),
      skin: material(0xf1c19a, { roughness: 0.78 }),
      beanie: material(0xe0a940),
      beanieBand: material(0xc98f2e),
      scarf: material(0xd9534f),
      backpack: material(0xe0a940),
      backpackDark: material(0xb57e27),
      strap: material(0x8f6420),
      roll: material(0xe9e2ce),
      trim: material(0xe9e2ce),
      belt: material(0x5a3f2a),
      buckle: material(0xf0d070, { metalness: 0.35, roughness: 0.4 }),
      eye: new THREE.MeshBasicMaterial({ color: 0x161a1f }),
      mouth: new THREE.MeshBasicMaterial({ color: 0x8a5141 })
    };

    function addPart(parent, geometry, materialInstance, name, x, y, z) {
      var mesh = new THREE.Mesh(geometry, materialInstance);
      mesh.name = name;
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      parent.add(mesh);
      return mesh;
    }

    // ---- legs: hip pivot 0.80, knee 0.36 below, sole bottom at y=0 when straight ----
    function buildLeg(side, sign) {
      var hip = new THREE.Group();
      hip.name = 'PlayerLeg' + side;
      hip.position.set(sign * 0.105, 0.80, 0);
      addPart(hip, new THREE.BoxGeometry(0.16, 0.36, 0.18), mats.pants, 'Thigh' + side, 0, -0.18, 0);

      var knee = new THREE.Group();
      knee.name = 'PlayerKnee' + side;
      knee.position.set(0, -0.36, 0);
      hip.add(knee);

      addPart(knee, new THREE.BoxGeometry(0.135, 0.32, 0.155), mats.pants, 'Shin' + side, 0, -0.16, 0);
      addPart(knee, new THREE.BoxGeometry(0.16, 0.095, 0.27), mats.boots, 'Boot' + side, 0, -0.3675, 0.05);
      addPart(knee, new THREE.BoxGeometry(0.17, 0.025, 0.285), mats.sole, 'Sole' + side, 0, -0.4275, 0.05);
      return { hip: hip, knee: knee };
    }
    var legL = buildLeg('L', 1);
    var legR = buildLeg('R', -1);
    group.add(legL.hip);
    group.add(legR.hip);

    // Belt stays with the hips so torso breathing never opens a gap.
    addPart(group, new THREE.BoxGeometry(0.42, 0.055, 0.245), mats.belt, 'Belt', 0, 0.805, 0);
    addPart(group, new THREE.BoxGeometry(0.075, 0.055, 0.02), mats.buckle, 'BeltBuckle', 0, 0.805, 0.128);

    // ---- upper body (breathing bob) ----
    var upperBody = new THREE.Group();
    upperBody.name = 'PlayerUpperBody';
    group.add(upperBody);

    addPart(upperBody, new THREE.BoxGeometry(0.44, 0.48, 0.24), mats.jacket, 'Torso', 0, 1.04, 0);
    addPart(upperBody, new THREE.BoxGeometry(0.022, 0.40, 0.012), mats.trim, 'JacketZipper', 0, 1.04, 0.124);
    addPart(upperBody, new THREE.BoxGeometry(0.045, 0.30, 0.015), mats.strap, 'BackpackStrapL', 0.13, 1.08, 0.127);
    addPart(upperBody, new THREE.BoxGeometry(0.045, 0.30, 0.015), mats.strap, 'BackpackStrapR', -0.13, 1.08, 0.127);

    // ---- arms ----
    function buildArm(side, sign) {
      var shoulder = new THREE.Group();
      shoulder.name = 'PlayerArm' + side;
      shoulder.position.set(sign * 0.285, 1.215, 0);
      addPart(shoulder, new THREE.SphereGeometry(0.078, 6, 5), mats.jacket, 'Shoulder' + side, 0, 0, 0);
      addPart(shoulder, new THREE.BoxGeometry(0.11, 0.26, 0.13), mats.jacket, 'UpperArm' + side, 0, -0.13, 0);

      var elbow = new THREE.Group();
      elbow.name = 'PlayerElbow' + side;
      elbow.position.set(0, -0.26, 0);
      elbow.rotation.x = -CONFIG.elbowBend;
      shoulder.add(elbow);
      addPart(elbow, new THREE.BoxGeometry(0.10, 0.23, 0.115), mats.jacketDark, 'Forearm' + side, 0, -0.115, 0);
      addPart(elbow, new THREE.SphereGeometry(0.055, 6, 5), mats.skin, 'Hand' + side, 0, -0.25, 0);
      return { shoulder: shoulder, elbow: elbow };
    }
    var armL = buildArm('L', 1);
    var armR = buildArm('R', -1);
    upperBody.add(armL.shoulder);
    upperBody.add(armR.shoulder);

    // ---- neck + head (beanie, eyes, mouth) ----
    addPart(upperBody, new THREE.CylinderGeometry(0.065, 0.07, 0.10, 6, 1), mats.skin, 'Neck', 0, 1.32, 0);
    var head = new THREE.Group();
    head.name = 'PlayerHead';
    head.position.set(0, 1.50, 0);
    upperBody.add(head);
    addPart(head, new THREE.SphereGeometry(0.19, 8, 6), mats.skin, 'Head', 0, 0, 0);
    addPart(head, new THREE.SphereGeometry(0.198, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.5), mats.beanie, 'Beanie', 0, 0.012, 0);
    addPart(head, new THREE.CylinderGeometry(0.202, 0.202, 0.05, 10, 1), mats.beanieBand, 'BeanieBand', 0, 0.025, 0);
    addPart(head, new THREE.SphereGeometry(0.026, 5, 4), mats.eye, 'EyeL', 0.07, -0.01, 0.176);
    addPart(head, new THREE.SphereGeometry(0.026, 5, 4), mats.eye, 'EyeR', -0.07, -0.01, 0.176);
    addPart(head, new THREE.BoxGeometry(0.055, 0.012, 0.012), mats.mouth, 'Mouth', 0, -0.105, 0.160);

    // ---- scarf (memory point) ----
    var scarf = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.035, 5, 10), mats.scarf);
    scarf.name = 'Scarf';
    scarf.rotation.x = Math.PI / 2;
    scarf.position.set(0, 1.33, 0);
    scarf.castShadow = true;
    upperBody.add(scarf);
    addPart(upperBody, new THREE.BoxGeometry(0.075, 0.22, 0.035), mats.scarf, 'ScarfTail', 0.085, 1.18, 0.135);

    // ---- backpack (memory point, visible from the default rear camera) ----
    addPart(upperBody, new THREE.BoxGeometry(0.30, 0.34, 0.16), mats.backpack, 'Backpack', 0, 1.02, -0.20);
    addPart(upperBody, new THREE.BoxGeometry(0.20, 0.12, 0.04), mats.backpackDark, 'BackpackPocket', 0, 0.96, -0.295);
    addPart(upperBody, new THREE.CylinderGeometry(0.06, 0.06, 0.32, 8, 1), mats.roll, 'BackpackRoll', 0, 1.225, -0.20)
      .rotation.z = Math.PI / 2;

    // ---- animation state ----
    var state = { mode: 'idle', blend: 0, gait: 0, phase: 0, speed: 0, elapsed: 0 };
    var disposed = false;
    var groundBox = new THREE.Box3();

    function update(deltaSeconds, elapsedSeconds, motion) {
      if (disposed) return;
      motion = motion || {};
      var dt = Number(deltaSeconds);
      if (!isFinite(dt) || dt < 0) dt = 0;
      if (dt > 0.1) dt = 0.1;
      var elapsed = Number(elapsedSeconds);
      if (!isFinite(elapsed)) elapsed = state.elapsed;
      state.elapsed = elapsed;

      var speed = Number(motion.speed);
      if (!isFinite(speed) || speed < 0) speed = 0;
      var referenceSpeed = Number(motion.referenceSpeed);
      if (!isFinite(referenceSpeed) || referenceSpeed <= 0) referenceSpeed = CONFIG.referenceSpeed;
      var moving = motion.moving === true && speed > 0.05;

      state.speed = speed;
      state.mode = moving ? 'walk' : 'idle';

      var blendFactor = dt > 0 ? 1 - Math.exp(-CONFIG.blendRate * dt) : 0;
      var targetBlend = moving ? 1 : 0;
      var speedRatio = clamp(speed / referenceSpeed, CONFIG.gaitMin, CONFIG.gaitMax);
      var targetGait = moving ? speedRatio : 0;
      state.blend += (targetBlend - state.blend) * blendFactor;
      state.gait += (targetGait - state.gait) * blendFactor;
      if (state.blend < 0.0005) state.blend = 0;
      if (state.gait < 0.0005) state.gait = 0;

      if (moving && dt > 0) {
        // Phase advances by distance travelled, so cadence follows speed.
        state.phase += (speed / CONFIG.strideLength) * Math.PI * 2 * dt;
        if (state.phase > Math.PI * 2 * 1024) state.phase %= Math.PI * 2;
      }

      var cycle = Math.sin(state.phase);
      var walk = state.blend * state.gait;
      var idleWave = Math.sin(elapsed * CONFIG.idleBreatheSpeed);
      var idle = 1 - state.blend;

      // Idle breathing moves only the upper body; feet remain planted.
      upperBody.position.y = idleWave * CONFIG.idleBreathe * idle;

      // Arms and legs alternate; swing amplitude follows speed via gait.
      var legAngle = cycle * CONFIG.legSwing * walk;
      legL.hip.rotation.x = legAngle;
      legR.hip.rotation.x = -legAngle;
      legL.knee.rotation.x = Math.max(0, cycle) * CONFIG.kneeSwing * walk;
      legR.knee.rotation.x = Math.max(0, -cycle) * CONFIG.kneeSwing * walk;

      var armAngle = cycle * CONFIG.armSwing * walk;
      var idleArm = idleWave * CONFIG.idleArmSway * idle;
      armL.shoulder.rotation.x = -armAngle + idleArm;
      armR.shoulder.rotation.x = armAngle + idleArm;

      // Keep the lowest vertex on the ground: no floating / sinking while animating.
      group.position.y = 0;
      group.updateMatrixWorld(true);
      groundBox.setFromObject(group);
      var offset = isFinite(groundBox.min.y) ? -groundBox.min.y : 0;
      group.position.y = Math.abs(offset) < 0.0005 ? 0 : offset;
    }

    function getState() {
      return {
        mode: state.mode,
        blend: state.blend,
        gait: state.gait,
        phase: state.phase,
        speed: state.speed,
        strideLength: CONFIG.strideLength,
        footOffset: group.position.y,
        height: CONFIG.height
      };
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      var geometries = new Set();
      var materials = new Set();
      group.traverse(function (object) {
        if (object.geometry) geometries.add(object.geometry);
        if (object.material) {
          if (Array.isArray(object.material)) object.material.forEach(function (m) { if (m) materials.add(m); });
          else materials.add(object.material);
        }
      });
      geometries.forEach(function (geometry) {
        if (geometry && typeof geometry.dispose === 'function') geometry.dispose();
      });
      materials.forEach(function (materialInstance) {
        if (materialInstance && typeof materialInstance.dispose === 'function') materialInstance.dispose();
      });
      if (group.parent) group.parent.remove(group);
    }

    // Put the feet on the ground for the very first rendered frame.
    update(0, 0, {});

    return Object.freeze({
      group: group,
      height: CONFIG.height,
      config: CONFIG,
      update: update,
      getState: getState,
      dispose: dispose
    });
  }

  global.CampusCharacter = Object.freeze({
    create: createCharacter,
    CONFIG: CONFIG
  });
})(window);
