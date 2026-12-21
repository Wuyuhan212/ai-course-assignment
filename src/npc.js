/*
 * src/npc.js — M2-1 five low-poly campus NPCs on looping waypoint patrols.
 *
 * Classic script (no imports, fetch, external models/textures/animation code).
 * Exposes window.CampusNPC.createModule() for CampusGame.registerModule().
 * Patrol data, looks, speeds and waypoint pauses all come from
 * window.CampusData.npcPaths in data/campus.js; this file only builds the
 * procedural avatars and advances them along those loops.
 *
 * M2-1 is limited to src/npc.js + data/campus.js. index.html and src/main.js
 * are not in that file set, so data/campus.js appends this file as a same-origin
 * classic script and the small auto-mount below registers the "npc" module
 * once the existing player module has booted.
 *
 * Runtime handle exposed for later milestones:
 *   context.npcs = { group, count, getById(id), getState(id), getStates(),
 *                    update(deltaSeconds, elapsedSeconds), dispose() }
 * Each state includes id/name/role, x/z, heading, targetIndex, completedLoops,
 * waiting/pauseRemaining, moving/actualSpeed, phase and arm swing angles.
 *
 * M2-2 (still src/npc.js only): a step is accepted only if the body circle
 * stays clear of buildings/waters/boundary AND keeps a minimum gap to every
 * other NPC. "blocked" is therefore true only for a refused step. A refused
 * step while the NPC is trying to walk adds to state.stuckTime; once that
 * exceeds NPC_CONFIG.stuckRecoverySeconds (2 s) the NPC jumps to the next safe
 * waypoint on its existing loop and keeps patrolling. Player avoidance is
 * intentionally NOT implemented in this simplified version.
 */
(function (global) {
  'use strict';

  var NPC_CONFIG = Object.freeze({
    count: 5,
    bodyRadius: 0.42,
    defaultSpeed: 3.0,
    defaultStrideLength: 1.5,
    defaultTurnResponse: 11,
    maxDelta: 0.1,
    pathSampleStep: 0.1,
    arrivalEpsilon: 0.0005,
    armSwing: 0.62,
    legSwing: 0.46,
    kneeSwing: 0.48,
    torsoTwist: 0.045,
    bob: 0.012,
    moveBlendRate: 10,
    turnSlowMax: 0.55,
    referenceHeight: 1.71,
    stuckRecoverySeconds: 2,
    separationPadding: 0.06
  });

  // Centre-to-centre gap every NPC keeps to every other NPC: both body circles
  // (2 * bodyRadius) plus a small safety margin, so low-poly bodies never overlap.
  var NPC_MIN_SEPARATION = NPC_CONFIG.bodyRadius * 2 + NPC_CONFIG.separationPadding;

  var LOOK_FALLBACK = Object.freeze({
    style: 'student',
    height: 1.68,
    build: 1,
    skin: '#f0c29b',
    hair: '#3a2925',
    top: '#e07a3f',
    topDark: '#b85a28',
    bottom: '#3c5878',
    shoe: '#ece5d7',
    sole: '#c8c1b3',
    shirt: '#f9edd8',
    accent: '#f0bd45',
    accentDark: '#996721',
    glasses: '#292224',
    paper: '#f7eedb'
  });

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function finiteNumber(value, fallback) {
    var number = Number(value);
    return isFinite(number) ? number : fallback;
  }

  function positiveNumber(value, fallback) {
    var number = finiteNumber(value, fallback);
    return number > 0 ? number : fallback;
  }

  function wrapAngle(angle) {
    return Math.atan2(Math.sin(angle), Math.cos(angle));
  }

  /* ------------------------------------------------------ procedural avatar */

  function createAvatar(THREE, rawLook) {
    var look = rawLook || {};
    var style = String(look.style || LOOK_FALLBACK.style);
    var palette = {};
    ['skin', 'hair', 'top', 'topDark', 'bottom', 'shoe', 'sole', 'shirt', 'accent', 'accentDark', 'glasses', 'paper']
      .forEach(function (key) {
        palette[key] = look[key] || LOOK_FALLBACK[key];
      });

    function standard(color, roughness, metalness) {
      return new THREE.MeshStandardMaterial({
        color: new THREE.Color(color),
        roughness: roughness !== undefined ? roughness : 0.84,
        metalness: metalness !== undefined ? metalness : 0.02,
        flatShading: true
      });
    }

    var mats = {
      skin: standard(palette.skin, 0.78),
      hair: standard(palette.hair, 0.9),
      top: standard(palette.top, 0.86),
      topDark: standard(palette.topDark, 0.88),
      bottom: standard(palette.bottom, 0.9),
      shoe: standard(palette.shoe, 0.78),
      sole: standard(palette.sole, 0.95),
      shirt: standard(palette.shirt, 0.86),
      accent: standard(palette.accent, 0.72, 0.06),
      accentDark: standard(palette.accentDark, 0.8),
      paper: standard(palette.paper, 0.96),
      eye: new THREE.MeshBasicMaterial({ color: 0x161a1f }),
      mouth: new THREE.MeshBasicMaterial({ color: 0x8a5141 }),
      glasses: new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.glasses) })
    };

    var visual = new THREE.Group();
    visual.name = 'NpcVisual:' + style;
    var heightScale = positiveNumber(look.height, LOOK_FALLBACK.height) / NPC_CONFIG.referenceHeight;
    var buildScale = clamp(positiveNumber(look.build, 1), 0.8, 1.3);
    visual.scale.set(buildScale, heightScale, buildScale);

    function addPart(parent, name, geometry, material, x, y, z) {
      var mesh = new THREE.Mesh(geometry, material);
      mesh.name = 'npc:' + style + ':' + name;
      mesh.position.set(x || 0, y || 0, z || 0);
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      parent.add(mesh);
      return mesh;
    }

    function addBox(parent, name, width, height, depth, material, x, y, z) {
      return addPart(parent, name, new THREE.BoxGeometry(width, height, depth), material, x, y, z);
    }

    function addSphere(parent, name, radius, material, x, y, z, widthSegments, heightSegments) {
      return addPart(parent, name, new THREE.SphereGeometry(radius, widthSegments || 7, heightSegments || 5), material, x, y, z);
    }

    function buildLeg(side, sign) {
      var hip = new THREE.Group();
      hip.name = 'npc:' + style + ':Hip' + side;
      hip.position.set(sign * 0.108, 0.8, 0);
      visual.add(hip);
      addBox(hip, 'Thigh' + side, 0.165, 0.36, 0.185, mats.bottom, 0, -0.18, 0);

      var knee = new THREE.Group();
      knee.name = 'npc:' + style + ':Knee' + side;
      knee.position.set(0, -0.36, 0);
      hip.add(knee);
      addBox(knee, 'Shin' + side, 0.14, 0.32, 0.16, mats.bottom, 0, -0.16, 0);
      addBox(knee, 'Boot' + side, 0.17, 0.1, 0.27, mats.shoe, 0, -0.37, 0.045);
      addBox(knee, 'Sole' + side, 0.18, 0.03, 0.285, mats.sole, 0, -0.425, 0.045);
      return { hip: hip, knee: knee };
    }

    var legL = buildLeg('L', 1);
    var legR = buildLeg('R', -1);

    // Waist + a few role-specific silhouette pieces live below the breathing torso.
    addBox(visual, 'Waist', 0.415, 0.09, 0.24, mats.topDark, 0, 0.84, 0);
    if (style === 'librarian') {
      addPart(visual, 'CardiganSkirt', new THREE.CylinderGeometry(0.235, 0.315, 0.43, 6, 1), mats.topDark, 0, 0.62, 0);
      addPart(visual, 'SkirtHem', new THREE.CylinderGeometry(0.321, 0.327, 0.032, 6, 1), mats.accent, 0, 0.423, 0);
    } else if (style === 'caretaker') {
      addBox(visual, 'ApronSkirt', 0.34, 0.42, 0.03, mats.shirt, 0, 0.62, 0.135);
      addBox(visual, 'ApronPocket', 0.18, 0.12, 0.018, mats.accentDark, 0, 0.64, 0.158);
    }

    var upperBody = new THREE.Group();
    upperBody.name = 'npc:' + style + ':UpperBody';
    visual.add(upperBody);
    addBox(upperBody, 'Torso', 0.44, 0.47, 0.25, mats.top, 0, 1.035, 0);

    if (style === 'guide') {
      addBox(upperBody, 'ShirtFront', 0.16, 0.25, 0.018, mats.shirt, 0, 1.105, 0.132);
      addBox(upperBody, 'MapPocketL', 0.11, 0.105, 0.024, mats.topDark, 0.125, 0.945, 0.132);
      addBox(upperBody, 'MapPocketR', 0.11, 0.105, 0.024, mats.topDark, -0.125, 0.945, 0.132);
      addBox(upperBody, 'PocketFlapL', 0.115, 0.03, 0.028, mats.accent, 0.125, 0.995, 0.137);
      addBox(upperBody, 'PocketFlapR', 0.115, 0.03, 0.028, mats.accent, -0.125, 0.995, 0.137);
    } else if (style === 'librarian') {
      addBox(upperBody, 'Blouse', 0.155, 0.3, 0.018, mats.shirt, 0, 1.08, 0.132);
      addPart(upperBody, 'Brooch', new THREE.OctahedronGeometry(0.037, 0), mats.accent, 0, 1.21, 0.148);
      addSphere(upperBody, 'Button1', 0.019, mats.accentDark, 0, 1.12, 0.148, 5, 4);
      addSphere(upperBody, 'Button2', 0.019, mats.accentDark, 0, 1.01, 0.148, 5, 4);
    } else if (style === 'caretaker') {
      addBox(upperBody, 'ApronBib', 0.27, 0.32, 0.026, mats.shirt, 0, 1.08, 0.135);
      addBox(upperBody, 'ApronStrapL', 0.055, 0.19, 0.02, mats.accentDark, 0.105, 1.25, 0.128);
      addBox(upperBody, 'ApronStrapR', 0.055, 0.19, 0.02, mats.accentDark, -0.105, 1.25, 0.128);
      addBox(upperBody, 'BibPocket', 0.13, 0.09, 0.018, mats.topDark, 0, 1.1, 0.154);
    } else if (style === 'coach') {
      addBox(upperBody, 'TrackZip', 0.035, 0.43, 0.018, mats.shirt, 0, 1.045, 0.132);
      addBox(upperBody, 'TrackCollar', 0.27, 0.06, 0.03, mats.shirt, 0, 1.255, 0.122);
      addBox(upperBody, 'WhistleCord', 0.018, 0.17, 0.018, mats.accentDark, 0.145, 1.17, 0.148);
      addPart(upperBody, 'Whistle', new THREE.OctahedronGeometry(0.047, 0), mats.accent, 0.145, 1.075, 0.158);
    } else {
      addBox(upperBody, 'HoodiePocket', 0.27, 0.125, 0.026, mats.topDark, 0, 0.95, 0.137);
      addBox(upperBody, 'HoodDrawstringL', 0.022, 0.19, 0.016, mats.shirt, 0.065, 1.13, 0.139);
      addBox(upperBody, 'HoodDrawstringR', 0.022, 0.19, 0.016, mats.shirt, -0.065, 1.13, 0.139);
    }

    function buildArm(side, sign) {
      var shoulder = new THREE.Group();
      shoulder.name = 'npc:' + style + ':Arm' + side;
      shoulder.position.set(sign * 0.285, 1.215, 0);
      upperBody.add(shoulder);
      addSphere(shoulder, 'Shoulder' + side, 0.078, mats.top, 0, 0, 0, 6, 5);
      addBox(shoulder, 'UpperArm' + side, 0.11, 0.26, 0.13, mats.top, 0, -0.13, 0);
      if (style === 'coach') addBox(shoulder, 'SleeveStripe' + side, 0.116, 0.028, 0.136, mats.shirt, 0, -0.105, 0);

      var elbow = new THREE.Group();
      elbow.name = 'npc:' + style + ':Elbow' + side;
      elbow.position.set(0, -0.26, 0);
      elbow.rotation.x = -0.18;
      shoulder.add(elbow);
      var forearmMaterial = style === 'caretaker' ? mats.skin : (style === 'student' ? mats.top : mats.topDark);
      addBox(elbow, 'Forearm' + side, 0.1, 0.23, 0.115, forearmMaterial, 0, -0.115, 0);
      if (style === 'caretaker') addPart(elbow, 'RolledCuff' + side, new THREE.CylinderGeometry(0.068, 0.068, 0.05, 6, 1), mats.top, 0, -0.015, 0);
      addSphere(elbow, 'Hand' + side, 0.055, mats.skin, 0, -0.25, 0, 6, 5);
      if (style === 'coach') addBox(elbow, 'CuffStripe' + side, 0.106, 0.028, 0.12, mats.shirt, 0, -0.205, 0);

      if (style === 'librarian' && side === 'L') {
        var bookCover = addBox(elbow, 'BookCover', 0.065, 0.22, 0.255, mats.accentDark, 0, -0.33, 0.1);
        bookCover.rotation.x = 0.14;
        var bookPages = addBox(elbow, 'BookPages', 0.071, 0.19, 0.228, mats.paper, 0, -0.33, 0.103);
        bookPages.rotation.x = 0.14;
      }
      return { shoulder: shoulder, elbow: elbow };
    }

    var armL = buildArm('L', 1);
    var armR = buildArm('R', -1);

    // Neck, full head, eyes and mouth: every NPC has a readable face and body.
    addPart(upperBody, 'Neck', new THREE.CylinderGeometry(0.065, 0.07, 0.1, 6, 1), mats.skin, 0, 1.32, 0);
    var head = new THREE.Group();
    head.name = 'npc:' + style + ':Head';
    head.position.set(0, 1.5, 0);
    upperBody.add(head);
    addSphere(head, 'Head', 0.19, mats.skin, 0, 0, 0, 8, 6);
    addSphere(head, 'EyeL', 0.026, mats.eye, 0.07, -0.01, 0.176, 5, 4);
    addSphere(head, 'EyeR', 0.026, mats.eye, -0.07, -0.01, 0.176, 5, 4);
    addBox(head, 'Mouth', 0.055, 0.012, 0.012, mats.mouth, 0, -0.105, 0.16);
    addPart(head, 'HairCap', new THREE.SphereGeometry(0.198, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.5), mats.hair, 0, 0.012, 0);
    addBox(head, 'HairFringe', 0.25, 0.05, 0.055, mats.hair, 0, 0.125, 0.135);

    if (style === 'guide' || style === 'coach') {
      addPart(head, 'CapCrown', new THREE.SphereGeometry(0.205, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.5), mats.accent, 0, 0.025, 0);
      addBox(head, 'CapBrim', 0.29, 0.035, 0.2, mats.accentDark, 0, 0.075, 0.18);
      addPart(head, 'CapButton', new THREE.SphereGeometry(0.026, 6, 4), mats.accentDark, 0, 0.228, 0);
    } else if (style === 'librarian') {
      addSphere(head, 'HairBun', 0.095, mats.hair, 0, 0.125, -0.17, 7, 5);
      addPart(head, 'GlassesL', new THREE.TorusGeometry(0.052, 0.011, 5, 10), mats.glasses, 0.072, -0.012, 0.187);
      addPart(head, 'GlassesR', new THREE.TorusGeometry(0.052, 0.011, 5, 10), mats.glasses, -0.072, -0.012, 0.187);
      addBox(head, 'GlassesBridge', 0.034, 0.012, 0.014, mats.glasses, 0, -0.012, 0.187);
    } else if (style === 'caretaker') {
      addPart(head, 'SunHatBrim', new THREE.CylinderGeometry(0.32, 0.33, 0.035, 12, 1), mats.accent, 0, 0.145, 0);
      addPart(head, 'SunHatCrown', new THREE.CylinderGeometry(0.16, 0.21, 0.16, 10, 1), mats.accent, 0, 0.235, 0);
      addPart(head, 'SunHatBand', new THREE.CylinderGeometry(0.213, 0.213, 0.04, 10, 1), mats.accentDark, 0, 0.188, 0);
    } else {
      var hairTail = addSphere(head, 'HairTail', 0.078, mats.hair, 0, 0.0, -0.225, 7, 5);
      hairTail.scale.set(1, 1.8, 0.85);
      addPart(head, 'HairTie', new THREE.TorusGeometry(0.073, 0.018, 5, 8), mats.accent, 0, 0.09, -0.2);
    }

    function addBackpack() {
      addBox(upperBody, 'Backpack', 0.3, 0.34, 0.16, mats.accent, 0, 1.02, -0.2);
      addBox(upperBody, 'BackpackPocket', 0.2, 0.12, 0.04, mats.accentDark, 0, 0.95, -0.295);
      var roll = addPart(upperBody, 'BackpackRoll', new THREE.CylinderGeometry(0.06, 0.06, 0.32, 8, 1), mats.paper, 0, 1.225, -0.2);
      roll.rotation.z = Math.PI / 2;
      addBox(upperBody, 'BackpackStrapL', 0.045, 0.3, 0.015, mats.accentDark, 0.13, 1.08, 0.127);
      addBox(upperBody, 'BackpackStrapR', 0.045, 0.3, 0.015, mats.accentDark, -0.13, 1.08, 0.127);
    }

    if (style === 'guide' || style === 'student') addBackpack();

    return {
      group: visual,
      parts: { upperBody: upperBody, legL: legL, legR: legR, armL: armL, armR: armR, head: head }
    };
  }

  /* ------------------------------------------------------- patrol + control */

  function parseWaypoints(definition) {
    if (!definition || !Array.isArray(definition.waypoints) || definition.waypoints.length < 3) {
      throw new Error('npcPaths 中每个 NPC 至少需要 3 个 waypoints：' + (definition && definition.id));
    }
    return definition.waypoints.map(function (raw, index) {
      var x = Array.isArray(raw) ? Number(raw[0]) : Number(raw && raw.x);
      var z = Array.isArray(raw) ? Number(raw[1]) : Number(raw && raw.z);
      if (!isFinite(x) || !isFinite(z)) {
        throw new Error('NPC 路径点坐标无效：' + definition.id + '[' + index + ']');
      }
      var pause = Array.isArray(raw) ? 0 : finiteNumber(raw && raw.pause, 0);
      return { x: x, z: z, pause: Math.max(0, Math.min(pause, 10)) };
    });
  }

  function validateLoop(id, waypoints, bodyRadius, collision) {
    var i;
    for (i = 0; i < waypoints.length; i++) {
      if (!collision.isFree(waypoints[i].x, waypoints[i].z, bodyRadius)) {
        throw new Error('NPC 路径点不可行走：' + id + '[' + i + ']');
      }
    }
    for (i = 0; i < waypoints.length; i++) {
      var a = waypoints[i];
      var b = waypoints[(i + 1) % waypoints.length];
      var dx = b.x - a.x;
      var dz = b.z - a.z;
      var length = Math.hypot(dx, dz);
      if (length < 1e-6) throw new Error('NPC 路径存在重复相邻点：' + id + '[' + i + ']');
      var steps = Math.max(1, Math.ceil(length / NPC_CONFIG.pathSampleStep));
      for (var step = 1; step < steps; step++) {
        var t = step / steps;
        if (!collision.isFree(a.x + dx * t, a.z + dz * t, bodyRadius)) {
          throw new Error('NPC 路径会穿过障碍：' + id + ' 路段 ' + i + '→' + ((i + 1) % waypoints.length));
        }
      }
    }
  }

  function createNpcEntry(THREE, definition, index, collisionWorld) {
    if (!definition || typeof definition.id !== 'string' || !definition.id ||
        typeof definition.name !== 'string' || !definition.name ||
        typeof definition.role !== 'string' || !definition.role) {
      throw new Error('npcPaths 第 ' + index + ' 项必须包含 id、name、role。');
    }

    var waypoints = parseWaypoints(definition);
    validateLoop(definition.id, waypoints, NPC_CONFIG.bodyRadius, collisionWorld);

    var speed = positiveNumber(definition.speed, NPC_CONFIG.defaultSpeed);
    var strideLength = positiveNumber(definition.strideLength, NPC_CONFIG.defaultStrideLength);
    var turnResponse = positiveNumber(definition.turnResponse, NPC_CONFIG.defaultTurnResponse);
    var avatar = createAvatar(THREE, definition.look || {});
    var root = new THREE.Group();
    root.name = 'NPC:' + definition.id;
    root.position.set(waypoints[0].x, 0, waypoints[0].z);
    var startDx = waypoints[1].x - waypoints[0].x;
    var startDz = waypoints[1].z - waypoints[0].z;
    root.rotation.y = Math.atan2(startDx, startDz);
    root.userData = {
      kind: 'npc',
      milestone: 'M2-1',
      id: definition.id,
      name: definition.name,
      role: definition.role,
      bodyRadius: NPC_CONFIG.bodyRadius
    };
    root.add(avatar.group);

    var entry = {
      id: definition.id,
      name: definition.name,
      role: definition.role,
      hintFocus: typeof definition.hintFocus === 'string' ? definition.hintFocus : '',
      definition: definition,
      root: root,
      visual: avatar.group,
      parts: avatar.parts,
      waypoints: waypoints,
      speed: speed,
      strideLength: strideLength,
      turnResponse: turnResponse,
      bodyRadius: NPC_CONFIG.bodyRadius,
      collision: collisionWorld,
      currentIndex: 0,
      targetIndex: 1,
      completedLoops: 0,
      hasDeparted: false,
      pauseRemaining: 0,
      phase: 0,
      moveBlend: 0,
      actualSpeed: 0,
      moving: false,
      blocked: false,
      blockedBy: null,
      stuckTime: 0,
      recoveryCount: 0,
      lastRecovery: null,
      groundBox: new THREE.Box3()
    };
    return entry;
  }

  function snapshot(entry) {
    return {
      id: entry.id,
      name: entry.name,
      role: entry.role,
      hintFocus: entry.hintFocus,
      x: entry.root.position.x,
      y: entry.root.position.y,
      z: entry.root.position.z,
      heading: entry.root.rotation.y,
      currentIndex: entry.currentIndex,
      targetIndex: entry.targetIndex,
      waypointCount: entry.waypoints.length,
      completedLoops: entry.completedLoops,
      waiting: entry.pauseRemaining > 0,
      pauseRemaining: entry.pauseRemaining,
      moving: entry.moving,
      actualSpeed: entry.actualSpeed,
      speed: entry.speed,
      strideLength: entry.strideLength,
      phase: entry.phase,
      moveBlend: entry.moveBlend,
      blocked: entry.blocked,
      blockedBy: entry.blockedBy,
      stuckTime: entry.stuckTime,
      recoveryCount: entry.recoveryCount,
      lastRecovery: entry.lastRecovery ? {
        fromIndex: entry.lastRecovery.fromIndex,
        requestedIndex: entry.lastRecovery.requestedIndex,
        toIndex: entry.lastRecovery.toIndex,
        skippedWaypoints: entry.lastRecovery.skippedWaypoints,
        time: entry.lastRecovery.time
      } : null,
      armSwingLeft: entry.parts.armL.shoulder.rotation.x,
      armSwingRight: entry.parts.armR.shoulder.rotation.x
    };
  }

  function faceTarget(entry, dt) {
    var target = entry.waypoints[entry.targetIndex];
    var desired = Math.atan2(target.x - entry.root.position.x, target.z - entry.root.position.z);
    var difference = wrapAngle(desired - entry.root.rotation.y);
    if (dt > 0 && Math.abs(difference) > 1e-7) {
      entry.root.rotation.y = wrapAngle(entry.root.rotation.y + difference * (1 - Math.exp(-entry.turnResponse * dt)));
    }
    return difference;
  }

  function arrive(entry, countLoop) {
    var reached = entry.targetIndex;
    entry.currentIndex = reached;
    if (countLoop !== false && reached === 0 && entry.hasDeparted) entry.completedLoops++;
    entry.hasDeparted = true;
    entry.targetIndex = (reached + 1) % entry.waypoints.length;
    entry.pauseRemaining = entry.waypoints[reached].pause;
  }

  /* ------------------------------------------------- M2-2 spacing + recovery */

  function peerTooClose(entry, x, z, peers) {
    if (!peers) return false;
    var limitSquared = NPC_MIN_SEPARATION * NPC_MIN_SEPARATION;
    for (var i = 0; i < peers.length; i++) {
      var other = peers[i];
      if (!other || other === entry || !other.root) continue;
      var ox = other.root.position.x - x;
      var oz = other.root.position.z - z;
      if (ox * ox + oz * oz < limitSquared) return true;
    }
    return false;
  }

  /** Why a candidate position is refused: 'obstacle', 'npc' or null when the step is legal. */
  function findMoveBlocker(entry, x, z, peers) {
    if (!entry.collision.isFree(x, z, entry.bodyRadius)) return 'obstacle';
    if (peerTooClose(entry, x, z, peers)) return 'npc';
    return null;
  }

  /**
   * Called only after a continuously refused step passed stuckRecoverySeconds.
   * The first candidate is the waypoint the NPC was already heading to
   * (targetIndex = the next waypoint of its route). If that landing spot is
   * occupied by another NPC, the next safe waypoint further along the same
   * loop is used, so the jump itself can never create an overlap.
   */
  function recoverToNextWaypoint(entry, elapsedSeconds, peers) {
    var count = entry.waypoints.length;
    var fromIndex = entry.currentIndex;
    var requestedIndex = entry.targetIndex;
    for (var offset = 0; offset < count; offset++) {
      var index = (requestedIndex + offset) % count;
      var waypoint = entry.waypoints[index];
      if (!entry.collision.isFree(waypoint.x, waypoint.z, entry.bodyRadius)) continue;
      if (peerTooClose(entry, waypoint.x, waypoint.z, peers)) continue;
      entry.root.position.x = waypoint.x;
      entry.root.position.z = waypoint.z;
      entry.targetIndex = index;
      arrive(entry, false);
      entry.stuckTime = 0;
      entry.blocked = false;
      entry.blockedBy = null;
      entry.recoveryCount++;
      entry.lastRecovery = {
        fromIndex: fromIndex,
        requestedIndex: requestedIndex,
        toIndex: index,
        skippedWaypoints: offset,
        time: finiteNumber(elapsedSeconds, 0)
      };
      return true;
    }
    return false;
  }

  function updatePose(entry, dt, movedDistance) {
    var moving = movedDistance > 1e-7;
    var targetBlend = moving ? 1 : 0;
    var blendFactor = dt > 0 ? 1 - Math.exp(-NPC_CONFIG.moveBlendRate * dt) : 0;
    entry.moveBlend += (targetBlend - entry.moveBlend) * blendFactor;
    if (entry.moveBlend < 0.0005) entry.moveBlend = 0;

    if (moving && dt > 0) {
      entry.phase += (movedDistance / entry.strideLength) * Math.PI * 2;
      if (entry.phase > Math.PI * 2 * 1024) entry.phase %= Math.PI * 2;
    }

    var swing = Math.sin(entry.phase) * entry.moveBlend;
    var strength = clamp(entry.actualSpeed / entry.speed, 0.55, 1);
    entry.parts.armL.shoulder.rotation.x = -swing * NPC_CONFIG.armSwing * strength;
    entry.parts.armR.shoulder.rotation.x = swing * NPC_CONFIG.armSwing * strength;
    entry.parts.legL.hip.rotation.x = swing * NPC_CONFIG.legSwing * strength;
    entry.parts.legR.hip.rotation.x = -swing * NPC_CONFIG.legSwing * strength;
    entry.parts.legL.knee.rotation.x = Math.max(0, swing) * NPC_CONFIG.kneeSwing;
    entry.parts.legR.knee.rotation.x = Math.max(0, -swing) * NPC_CONFIG.kneeSwing;
    entry.parts.upperBody.position.y = Math.abs(Math.sin(entry.phase * 2)) * NPC_CONFIG.bob * entry.moveBlend;
    entry.parts.upperBody.rotation.y = Math.sin(entry.phase) * NPC_CONFIG.torsoTwist * entry.moveBlend;

    // A rotated leg can dip below y=0; lift the whole visual by the exact amount
    // so feet stay planted and never sink through the ground.
    entry.visual.position.y = 0;
    entry.root.updateMatrixWorld(true);
    entry.groundBox.setFromObject(entry.visual);
    var lift = isFinite(entry.groundBox.min.y) ? -entry.groundBox.min.y : 0;
    entry.visual.position.y = Math.abs(lift) < 0.0005 ? 0 : lift;
  }

  function updateEntry(entry, deltaSeconds, elapsedSeconds, peers) {
    var dt = finiteNumber(deltaSeconds, 0);
    if (dt < 0) dt = 0;
    if (dt > NPC_CONFIG.maxDelta) dt = NPC_CONFIG.maxDelta;
    var beforeX = entry.root.position.x;
    var beforeZ = entry.root.position.z;
    var recoveredThisFrame = false;

    if (entry.pauseRemaining > 0) {
      entry.pauseRemaining = Math.max(0, entry.pauseRemaining - dt);
      faceTarget(entry, dt);
      entry.stuckTime = 0;
      entry.blocked = false;
      entry.blockedBy = null;
    } else if (dt > 0) {
      var target = entry.waypoints[entry.targetIndex];
      var dx = target.x - entry.root.position.x;
      var dz = target.z - entry.root.position.z;
      var distance = Math.hypot(dx, dz);
      if (distance <= NPC_CONFIG.arrivalEpsilon) {
        arrive(entry);
        entry.stuckTime = 0;
        entry.blocked = false;
        entry.blockedBy = null;
      } else {
        var turnDifference = faceTarget(entry, dt);
        var slow = 1 - NPC_CONFIG.turnSlowMax * Math.min(1, Math.abs(turnDifference) / (Math.PI / 2));
        var step = Math.min(distance, entry.speed * dt * slow);
        if (step > 0) {
          var reachesTarget = distance - step <= NPC_CONFIG.arrivalEpsilon;
          var nextX = reachesTarget ? target.x : entry.root.position.x + (dx / distance) * step;
          var nextZ = reachesTarget ? target.z : entry.root.position.z + (dz / distance) * step;
          var blocker = findMoveBlocker(entry, nextX, nextZ, peers);
          if (!blocker) {
            entry.root.position.x = nextX;
            entry.root.position.z = nextZ;
            entry.blocked = false;
            entry.blockedBy = null;
            entry.stuckTime = 0;
            if (reachesTarget) arrive(entry);
          } else {
            // M2-2 simplified: refuse the step (never tunnel into an obstacle or
            // another NPC). Only continuous refusal for more than 2 s triggers
            // the waypoint jump; a paused or normally walking NPC never jumps.
            entry.blocked = true;
            entry.blockedBy = blocker;
            entry.stuckTime += dt;
            if (entry.stuckTime > NPC_CONFIG.stuckRecoverySeconds) {
              recoveredThisFrame = recoverToNextWaypoint(entry, elapsedSeconds, peers);
            }
          }
        }
      }
    }

    // A recovery jump is not walking: do not turn it into one huge stride/swing.
    var moved = recoveredThisFrame ? 0 : Math.hypot(entry.root.position.x - beforeX, entry.root.position.z - beforeZ);
    entry.actualSpeed = dt > 0 ? moved / dt : 0;
    entry.moving = moved > 1e-7;
    updatePose(entry, dt, moved);
  }

  function disposeGroup(root) {
    var geometries = new Set();
    var materials = new Set();
    root.traverse(function (object) {
      if (object.geometry) geometries.add(object.geometry);
      if (object.material) {
        if (Array.isArray(object.material)) {
          object.material.forEach(function (material) { if (material) materials.add(material); });
        } else {
          materials.add(object.material);
        }
      }
    });
    geometries.forEach(function (geometry) { if (geometry && typeof geometry.dispose === 'function') geometry.dispose(); });
    materials.forEach(function (material) { if (material && typeof material.dispose === 'function') material.dispose(); });
    if (root.parent) root.parent.remove(root);
  }

  /* ------------------------------------------------------------- systems/API */

  function createNpcSystem(context) {
    var THREE = context.THREE;
    var scene = context.scene;
    var data = context.scaffold && context.scaffold.data ? context.scaffold.data : global.CampusData;
    var collisionFactory = global.CampusCollision;
    if (!THREE || !scene) throw new Error('NPC 模块缺少 THREE 或 scene。');
    if (!collisionFactory || typeof collisionFactory.create !== 'function') {
      throw new Error('NPC 模块需要 src/collision.js 的 CampusCollision.create。');
    }
    if (!data || !Array.isArray(data.npcPaths) || data.npcPaths.length !== NPC_CONFIG.count) {
      throw new Error('data/campus.js 的 npcPaths 必须恰好包含 ' + NPC_CONFIG.count + ' 名 NPC。');
    }

    var collisionWorld = collisionFactory.create(THREE, null, data, NPC_CONFIG.bodyRadius);
    var group = new THREE.Group();
    group.name = 'NPCs';
    group.userData = { kind: 'npcGroup', milestone: 'M2-1', count: NPC_CONFIG.count };
    var entries = [];
    var byId = Object.create(null);
    var disposed = false;

    try {
      data.npcPaths.forEach(function (definition, index) {
        if (byId[definition && definition.id]) throw new Error('npcPaths 存在重复 id：' + definition.id);
        var entry = createNpcEntry(THREE, definition, index, collisionWorld);
        byId[entry.id] = entry;
        entries.push(entry);
        group.add(entry.root);
        updateEntry(entry, 0, 0, entries);
      });
      scene.add(group);
    } catch (error) {
      entries.forEach(function (entry) { disposeGroup(entry.visual); });
      collisionWorld.dispose();
      throw error;
    }

    var api = {
      group: group,
      count: entries.length,
      bodyRadius: NPC_CONFIG.bodyRadius,
      minSeparation: NPC_MIN_SEPARATION,
      stuckRecoverySeconds: NPC_CONFIG.stuckRecoverySeconds,
      getById: function (id) { return byId[id] || null; },
      getState: function (id) {
        var entry = byId[id];
        return entry ? snapshot(entry) : null;
      },
      getStates: function () { return entries.map(snapshot); },
      update: function (deltaSeconds, elapsedSeconds) {
        if (disposed) return;
        for (var i = 0; i < entries.length; i++) updateEntry(entries[i], deltaSeconds, elapsedSeconds, entries);
      },
      dispose: function () {
        if (disposed) return;
        disposed = true;
        entries.forEach(function (entry) { disposeGroup(entry.visual); });
        if (group.parent) group.parent.remove(group);
        collisionWorld.dispose();
        entries.length = 0;
        Object.keys(byId).forEach(function (key) { delete byId[key]; });
      }
    };
    return api;
  }

  /**
   * Register with the existing single rAF loop:
   *   app.registerModule('npc', CampusNPC.createModule());
   * No timers, input listeners or DOM mutations are installed by the module.
   */
  function createModule() {
    var system = null;
    return {
      init: function (context) {
        if (system) return;
        system = createNpcSystem(context);
        context.npcs = system;
      },
      update: function (deltaSeconds, elapsedSeconds) {
        if (system) system.update(deltaSeconds, elapsedSeconds);
      },
      dispose: function (context) {
        if (!system) return;
        var disposing = system;
        system = null;
        if (context.npcs === disposing) context.npcs = null;
        disposing.dispose();
      }
    };
  }

  global.CampusNPC = Object.freeze({
    createModule: createModule,
    NPC_CONFIG: NPC_CONFIG
  });

  // Temporary M2-1 bridge: only npc.js + campus.js are in scope, so main.js
  // cannot add the module itself. Wait until its player module is running and
  // then use the public registerModule API above.
  var autoMountTimer = 0;
  function autoMountWhenReady() {
    var app = global.CampusGame;
    if (!app || typeof app.registerModule !== 'function' || typeof app.getModuleNames !== 'function' ||
        typeof app.isRunning !== 'function' || !app.isRunning()) return false;
    if (typeof app.isDisposed === 'function' && app.isDisposed()) return false;
    var names = app.getModuleNames();
    if (names.indexOf('npc') !== -1) {
      if (autoMountTimer) { global.clearInterval(autoMountTimer); autoMountTimer = 0; }
      return true;
    }
    if (names.indexOf('player') === -1) return false;
    try {
      app.registerModule('npc', createModule());
      if (autoMountTimer) { global.clearInterval(autoMountTimer); autoMountTimer = 0; }
      console.info('[CampusNPC] M2-1 已启动：' + NPC_CONFIG.count + ' 名低模 NPC 沿 npcPaths 循环巡逻。');
      return true;
    } catch (error) {
      if (autoMountTimer) { global.clearInterval(autoMountTimer); autoMountTimer = 0; }
      console.error('[CampusNPC] NPC 模块挂载失败：' + (error && error.message ? error.message : error), error);
      return true;
    }
  }

  if (typeof document !== 'undefined' && typeof global.setInterval === 'function') {
    autoMountTimer = global.setInterval(function () {
      var appState = document.documentElement ? document.documentElement.getAttribute('data-app-state') : '';
      if (appState === 'error' || appState === 'disposed') {
        if (autoMountTimer) { global.clearInterval(autoMountTimer); autoMountTimer = 0; }
        return;
      }
      autoMountWhenReady();
    }, 40);
    autoMountWhenReady();
  }
})(typeof window !== 'undefined' ? window : globalThis);
