/*
 * src/collision.js — M1-2 player collision world built from the M0-2 gray-box data.
 *
 * Classic script (no imports/export/fetch, no physics engine, no external assets).
 * Exposes window.CampusCollision.create(THREE, scene, data, radius).
 *
 * Shapes are derived from window.CampusData without changing the data or the
 * rendered gray box:
 *   - buildings: rotated rectangles (OBB) from width / depth / rotationY
 *   - waters: their polygons; ellipse waters are sampled to a matching polygon
 *   - campus edge: the outer boundary polygon (the "wall" around the campus)
 *   - static scene colliders (M5-1): optional circles (tree trunks) and OBB
 *     strips (football goal frames, flower-bed border rings) read from
 *     scene.userData.staticColliders. Only the solid parts are registered; roads,
 *     plazas, fields, lawns and low flower cups remain walkable.
 * Player movement is approximated by a circle in the XZ plane. resolveMove()
 * advances in short substeps and pushes the circle out of obstacles, so the
 * player stops at solid faces and slides along them. Roads, plazas, fields and
 * the green land remain walkable.
 *
 * A collision-debug group (wire outlines + player circle) is created hidden;
 * call setDebug(true) / updateDebug(x, z) to show it.
 */
(function (global) {
  'use strict';

  var COLLISION_CONFIG = Object.freeze({
    maxStepLength: 0.25,
    resolveIterations: 6,
    epsilon: 0.0005,
    debugHeight: 0.24,
    playerDebugSegments: 40
  });

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function pointInPolygon(x, z, polygon) {
    var inside = false;
    for (var i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      var xi = polygon[i][0], zi = polygon[i][1];
      var xj = polygon[j][0], zj = polygon[j][1];
      if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) {
        inside = !inside;
      }
    }
    return inside;
  }

  // Reused by every polygon distance query. Collision calls are synchronous and
  // each caller consumes the result before the next query, so the scratch object
  // removes per-frame allocations without changing any result. (M5-1 low-risk perf.)
  var polygonNearestScratch = {
    d: Infinity, d2: Infinity, x: 0, z: 0, index: -1, ax: 0, az: 0, bx: 0, bz: 0
  };

  /** Nearest point on a closed polygon outline to (x, z). */
  function nearestPolygonPoint(x, z, polygon) {
    var best = polygonNearestScratch;
    best.d = Infinity;
    best.d2 = Infinity;
    best.x = 0; best.z = 0;
    best.index = -1;
    best.ax = 0; best.az = 0;
    best.bx = 0; best.bz = 0;
    for (var i = 0; i < polygon.length; i++) {
      var a = polygon[i];
      var b = polygon[(i + 1) % polygon.length];
      var dx = b[0] - a[0], dz = b[1] - a[1];
      var len2 = dx * dx + dz * dz;
      var t = len2 > 0 ? ((x - a[0]) * dx + (z - a[1]) * dz) / len2 : 0;
      t = clamp(t, 0, 1);
      var px = a[0] + t * dx, pz = a[1] + t * dz;
      var ddx = x - px, ddz = z - pz;
      var d2 = ddx * ddx + ddz * ddz;
      if (d2 < best.d2) {
        best.d2 = d2;
        best.d = Math.sqrt(d2);
        best.x = px; best.z = pz;
        best.index = i;
        best.ax = a[0]; best.az = a[1];
        best.bx = b[0]; best.bz = b[1];
      }
    }
    return best;
  }

  /** Unit normal of the nearest edge pointing to the chosen side of the polygon. */
  function edgeNormalToward(near, polygon, wantInside) {
    var dx = near.bx - near.ax, dz = near.bz - near.az;
    var len = Math.hypot(dx, dz) || 1;
    var n1 = { x: -dz / len, z: dx / len };
    var n2 = { x: dz / len, z: -dx / len };
    var probe = 0.01;
    if (pointInPolygon(near.x + n1.x * probe, near.z + n1.z * probe, polygon) === wantInside) return n1;
    if (pointInPolygon(near.x + n2.x * probe, near.z + n2.z * probe, polygon) === wantInside) return n2;
    return n1;
  }

  function ellipsePoints(water) {
    var points = [];
    var segments = 56;
    var rotation = water.rotationY || 0;
    var cos = Math.cos(rotation);
    var sin = Math.sin(rotation);
    for (var i = 0; i < segments; i++) {
      var angle = (i / segments) * Math.PI * 2;
      var lx = water.rx * Math.cos(angle);
      var lz = water.rz * Math.sin(angle);
      points.push([water.x + lx * cos + lz * sin, water.z - lx * sin + lz * cos]);
    }
    return points;
  }

  function prepareBuilding(building) {
    var rotation = building.rotationY || 0;
    var cos = Math.cos(rotation);
    var sin = Math.sin(rotation);
    var hw = building.width / 2;
    var hd = building.depth / 2;
    var local = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
    var corners = [];
    var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (var i = 0; i < local.length; i++) {
      var wx = building.x + local[i][0] * cos + local[i][1] * sin;
      var wz = building.z - local[i][0] * sin + local[i][1] * cos;
      corners.push([wx, wz]);
      minX = Math.min(minX, wx); maxX = Math.max(maxX, wx);
      minZ = Math.min(minZ, wz); maxZ = Math.max(maxZ, wz);
    }
    return {
      id: building.id,
      name: building.name,
      x: building.x,
      z: building.z,
      hw: hw,
      hd: hd,
      cos: cos,
      sin: sin,
      corners: corners,
      minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ
    };
  }

  function prepareWater(water) {
    var polygon = water.shape === 'polygon' ? water.polygon : ellipsePoints(water);
    var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (var i = 0; i < polygon.length; i++) {
      minX = Math.min(minX, polygon[i][0]); maxX = Math.max(maxX, polygon[i][0]);
      minZ = Math.min(minZ, polygon[i][1]); maxZ = Math.max(maxZ, polygon[i][1]);
    }
    return {
      id: water.id,
      name: water.name,
      shape: water.shape,
      polygon: polygon,
      minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ
    };
  }

  function prepareStaticCircle(collider, index) {
    if (!collider) return null;
    var x = Number(collider.x), z = Number(collider.z), radius = Number(collider.radius);
    if (!isFinite(x) || !isFinite(z) || !(radius > 0)) return null;
    return {
      id: collider.id || ('static-circle-' + index),
      name: collider.name || '',
      x: x,
      z: z,
      radius: radius
    };
  }

  function prepareStaticBox(collider, index) {
    if (!collider) return null;
    var x = Number(collider.x), z = Number(collider.z);
    var width = Number(collider.width), depth = Number(collider.depth);
    if (!isFinite(x) || !isFinite(z) || !(width > 0) || !(depth > 0)) return null;
    return prepareBuilding({
      id: collider.id || ('static-box-' + index),
      name: collider.name || '',
      x: x,
      z: z,
      width: width,
      depth: depth,
      rotationY: Number(collider.rotationY) || 0
    });
  }

  function distanceToBuilding(x, z, building) {
    var dx = x - building.x;
    var dz = z - building.z;
    var lx = dx * building.cos - dz * building.sin;
    var lz = dx * building.sin + dz * building.cos;
    var qx = clamp(lx, -building.hw, building.hw);
    var qz = clamp(lz, -building.hd, building.hd);
    return Math.hypot(lx - qx, lz - qz);
  }

  function pushOutOfBuilding(x, z, building, radius) {
    if (x < building.minX - radius || x > building.maxX + radius ||
        z < building.minZ - radius || z > building.maxZ + radius) {
      return null;
    }
    var dx = x - building.x;
    var dz = z - building.z;
    var lx = dx * building.cos - dz * building.sin;
    var lz = dx * building.sin + dz * building.cos;
    var qx = clamp(lx, -building.hw, building.hw);
    var qz = clamp(lz, -building.hd, building.hd);
    var ox = lx - qx;
    var oz = lz - qz;
    var d2 = ox * ox + oz * oz;
    var radius2 = radius * radius;
    if (d2 >= radius2) return null;

    var pushX, pushZ;
    if (d2 > 1e-12) {
      var d = Math.sqrt(d2);
      var penetration = radius - d + COLLISION_CONFIG.epsilon;
      pushX = ox / d * penetration;
      pushZ = oz / d * penetration;
    } else {
      // Circle center is inside (or exactly on the edge of) the building.
      var left = lx + building.hw;
      var right = building.hw - lx;
      var bottom = lz + building.hd;
      var top = building.hd - lz;
      var nearest = Math.min(left, right, bottom, top);
      if (nearest === left) {
        pushX = -(left + radius + COLLISION_CONFIG.epsilon); pushZ = 0;
      } else if (nearest === right) {
        pushX = right + radius + COLLISION_CONFIG.epsilon; pushZ = 0;
      } else if (nearest === bottom) {
        pushX = 0; pushZ = -(bottom + radius + COLLISION_CONFIG.epsilon);
      } else {
        pushX = 0; pushZ = top + radius + COLLISION_CONFIG.epsilon;
      }
    }
    return {
      x: x + pushX * building.cos + pushZ * building.sin,
      z: z - pushX * building.sin + pushZ * building.cos
    };
  }

  function pushOutOfCircle(x, z, circle, radius) {
    var dx = x - circle.x;
    var dz = z - circle.z;
    var combined = radius + circle.radius;
    var d2 = dx * dx + dz * dz;
    var combined2 = combined * combined;
    if (d2 >= combined2) return null;
    var distance = Math.sqrt(d2);
    var penetration = combined - distance + COLLISION_CONFIG.epsilon;
    if (distance < 1e-9) {
      // Degenerate overlap: choose a stable +X escape direction.
      return { x: x + penetration, z: z };
    }
    return {
      x: x + dx / distance * penetration,
      z: z + dz / distance * penetration
    };
  }

  function pushOutOfWater(x, z, water, radius) {
    if (x < water.minX - radius || x > water.maxX + radius ||
        z < water.minZ - radius || z > water.maxZ + radius) {
      return null;
    }
    var inside = pointInPolygon(x, z, water.polygon);
    var near = nearestPolygonPoint(x, z, water.polygon);
    if (inside) {
      var dx = near.x - x;
      var dz = near.z - z;
      var length = Math.hypot(dx, dz);
      if (length < 1e-9) {
        var outward = edgeNormalToward(near, water.polygon, false);
        return {
          x: x + outward.x * (radius + COLLISION_CONFIG.epsilon),
          z: z + outward.z * (radius + COLLISION_CONFIG.epsilon)
        };
      }
      var ux = dx / length;
      var uz = dz / length;
      return {
        x: near.x + ux * (radius + COLLISION_CONFIG.epsilon),
        z: near.z + uz * (radius + COLLISION_CONFIG.epsilon)
      };
    }
    if (near.d >= radius) return null;
    var ax = x - near.x;
    var az = z - near.z;
    var distance = Math.hypot(ax, az);
    if (distance < 1e-9) {
      var away = edgeNormalToward(near, water.polygon, false);
      return {
        x: x + away.x * (radius + COLLISION_CONFIG.epsilon),
        z: z + away.z * (radius + COLLISION_CONFIG.epsilon)
      };
    }
    var penetration = radius - distance + COLLISION_CONFIG.epsilon;
    return {
      x: x + ax / distance * penetration,
      z: z + az / distance * penetration
    };
  }

  function pushInsideBoundary(x, z, boundary, radius) {
    var inside = pointInPolygon(x, z, boundary);
    var near = nearestPolygonPoint(x, z, boundary);
    if (inside) {
      if (near.d >= radius) return null;
      var dx = x - near.x;
      var dz = z - near.z;
      var length = Math.hypot(dx, dz);
      if (length < 1e-9) {
        var inward = edgeNormalToward(near, boundary, true);
        return {
          x: x + inward.x * (radius + COLLISION_CONFIG.epsilon),
          z: z + inward.z * (radius + COLLISION_CONFIG.epsilon)
        };
      }
      var push = radius - near.d + COLLISION_CONFIG.epsilon;
      return {
        x: x + dx / length * push,
        z: z + dz / length * push
      };
    }
    var inwardEdge = edgeNormalToward(near, boundary, true);
    return {
      x: near.x + inwardEdge.x * (radius + COLLISION_CONFIG.epsilon),
      z: near.z + inwardEdge.z * (radius + COLLISION_CONFIG.epsilon)
    };
  }

  function createCollisionWorld(THREE, scene, data, radius) {
    if (!data || !Array.isArray(data.buildings) || !Array.isArray(data.waters) ||
        !Array.isArray(data.boundary) || data.boundary.length < 3) {
      throw new Error('CampusCollision.create 需要有效的校园布局数据（buildings/waters/boundary）。');
    }
    var playerRadius = Number(radius);
    if (!isFinite(playerRadius) || playerRadius <= 0) playerRadius = 0.55;

    var buildings = data.buildings.map(prepareBuilding);
    var waters = data.waters.map(prepareWater);
    var boundary = data.boundary;

    // M5-1: optional simple static colliders authored by src/scene.js. The NPC
    // collision world is created without a scene, so these strips only affect
    // the player; NPC waypoint validation remains exactly as before.
    var staticCircles = [];
    var staticBoxes = [];
    var staticSource = scene && scene.userData ? scene.userData.staticColliders : null;
    if (staticSource) {
      var rawCircles = Array.isArray(staticSource.circles) ? staticSource.circles : [];
      var rawBoxes = Array.isArray(staticSource.boxes) ? staticSource.boxes : [];
      var sc, sb;
      for (var sci = 0; sci < rawCircles.length; sci++) {
        sc = prepareStaticCircle(rawCircles[sci], sci);
        if (sc) staticCircles.push(sc);
      }
      for (var sbi = 0; sbi < rawBoxes.length; sbi++) {
        sb = prepareStaticBox(rawBoxes[sbi], sbi);
        if (sb) staticBoxes.push(sb);
      }
    }

    var disposed = false;
    var debugEnabled = false;
    var debugGroup = null;
    var debugPlayerRing = null;
    var lastDebugX = 0;
    var lastDebugZ = 0;

    function isFree(x, z, overrideRadius) {
      if (!isFinite(x) || !isFinite(z)) return false;
      var rad = isFinite(overrideRadius) && overrideRadius > 0 ? overrideRadius : playerRadius;
      if (!pointInPolygon(x, z, boundary)) return false;
      var nearEdge = nearestPolygonPoint(x, z, boundary);
      if (nearEdge.d < rad - 1e-9) return false;

      for (var i = 0; i < buildings.length; i++) {
        if (distanceToBuilding(x, z, buildings[i]) < rad - 1e-9) return false;
      }
      for (i = 0; i < staticBoxes.length; i++) {
        if (distanceToBuilding(x, z, staticBoxes[i]) < rad - 1e-9) return false;
      }
      for (i = 0; i < staticCircles.length; i++) {
        var circle = staticCircles[i];
        if (Math.hypot(x - circle.x, z - circle.z) < rad + circle.radius - 1e-9) return false;
      }
      for (var j = 0; j < waters.length; j++) {
        var water = waters[j];
        if (pointInPolygon(x, z, water.polygon)) return false;
        if (nearestPolygonPoint(x, z, water.polygon).d < rad - 1e-9) return false;
      }
      return true;
    }

    function resolvePenetrations(x, z, rad) {
      for (var iteration = 0; iteration < COLLISION_CONFIG.resolveIterations; iteration++) {
        var moved = false;
        var i, push;
        for (i = 0; i < buildings.length; i++) {
          push = pushOutOfBuilding(x, z, buildings[i], rad);
          if (push) { x = push.x; z = push.z; moved = true; }
        }
        for (i = 0; i < staticBoxes.length; i++) {
          push = pushOutOfBuilding(x, z, staticBoxes[i], rad);
          if (push) { x = push.x; z = push.z; moved = true; }
        }
        for (i = 0; i < staticCircles.length; i++) {
          push = pushOutOfCircle(x, z, staticCircles[i], rad);
          if (push) { x = push.x; z = push.z; moved = true; }
        }
        for (i = 0; i < waters.length; i++) {
          push = pushOutOfWater(x, z, waters[i], rad);
          if (push) { x = push.x; z = push.z; moved = true; }
        }
        push = pushInsideBoundary(x, z, boundary, rad);
        if (push) { x = push.x; z = push.z; moved = true; }
        if (!moved) break;
      }
      return { x: x, z: z };
    }

    /**
     * Move a circle from (currentX, currentZ) by (deltaX, deltaZ).
     * Large frame deltas are split into short substeps so thin boundaries and
     * water edges cannot be tunnelled through; each substep resolves overlaps
     * by pushing the circle out of the obstacles, which leaves the tangential
     * component for sliding along walls.
     */
    function resolveMove(currentX, currentZ, deltaX, deltaZ) {
      var x = currentX, z = currentZ;
      if (disposed || !isFinite(x) || !isFinite(z) || !isFinite(deltaX) || !isFinite(deltaZ)) {
        return { x: x, z: z };
      }
      var distance = Math.hypot(deltaX, deltaZ);
      if (distance < 1e-12) return { x: x, z: z };

      var maxStep = Math.min(COLLISION_CONFIG.maxStepLength, playerRadius * 0.5);
      var steps = Math.max(1, Math.ceil(distance / maxStep));
      var stepX = deltaX / steps;
      var stepZ = deltaZ / steps;

      for (var s = 0; s < steps; s++) {
        var resolved = resolvePenetrations(x + stepX, z + stepZ, playerRadius);
        if (isFree(resolved.x, resolved.z)) {
          x = resolved.x;
          z = resolved.z;
          continue;
        }
        // A tight corner / overlapping obstacles can keep the push-out from
        // converging; fall back to an axis-aligned slide or stay put.
        if (isFree(x + stepX, z)) {
          x += stepX;
        } else if (isFree(x, z + stepZ)) {
          z += stepZ;
        }
      }
      return { x: x, z: z };
    }

    function buildDebugVisuals() {
      if (!THREE || !scene) return;
      debugGroup = new THREE.Group();
      debugGroup.name = 'CollisionDebug';
      debugGroup.visible = false;

      var buildingMaterial = new THREE.LineBasicMaterial({ color: 0x4ce0ff, transparent: true, opacity: 0.92, depthTest: false, depthWrite: false });
      var waterMaterial = new THREE.LineBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false });
      var boundaryMaterial = new THREE.LineBasicMaterial({ color: 0xff6b6b, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false });
      var playerMaterial = new THREE.LineBasicMaterial({ color: 0x9dffb0, transparent: true, opacity: 0.98, depthTest: false, depthWrite: false });

      function addLoop(points, material, name) {
        var vertices = [];
        for (var i = 0; i < points.length; i++) {
          vertices.push(new THREE.Vector3(points[i][0], COLLISION_CONFIG.debugHeight, points[i][1]));
        }
        var geometry = new THREE.BufferGeometry();
        geometry.setFromPoints(vertices);
        var line = new THREE.LineLoop(geometry, material);
        line.name = name;
        line.frustumCulled = false;
        line.renderOrder = 5;
        debugGroup.add(line);
      }

      var i;
      for (i = 0; i < buildings.length; i++) {
        addLoop(buildings[i].corners, buildingMaterial, 'CollisionDebug:building:' + buildings[i].id);
      }
      for (i = 0; i < waters.length; i++) {
        addLoop(waters[i].polygon, waterMaterial, 'CollisionDebug:water:' + waters[i].id);
      }
      addLoop(boundary, boundaryMaterial, 'CollisionDebug:boundary');

      var circle = [];
      var segments = COLLISION_CONFIG.playerDebugSegments;
      for (i = 0; i < segments; i++) {
        var angle = (i / segments) * Math.PI * 2;
        circle.push([Math.cos(angle) * playerRadius, Math.sin(angle) * playerRadius]);
      }
      var ringGeometry = new THREE.BufferGeometry();
      var ringVertices = [];
      for (i = 0; i < circle.length; i++) {
        ringVertices.push(new THREE.Vector3(circle[i][0], 0, circle[i][1]));
      }
      ringGeometry.setFromPoints(ringVertices);
      debugPlayerRing = new THREE.LineLoop(ringGeometry, playerMaterial);
      debugPlayerRing.name = 'CollisionDebug:player';
      debugPlayerRing.frustumCulled = false;
      debugPlayerRing.renderOrder = 6;
      debugPlayerRing.position.set(lastDebugX, COLLISION_CONFIG.debugHeight, lastDebugZ);
      debugGroup.add(debugPlayerRing);

      scene.add(debugGroup);
    }

    function updateDebug(x, z) {
      lastDebugX = x;
      lastDebugZ = z;
      if (debugEnabled && debugPlayerRing) {
        debugPlayerRing.position.set(x, COLLISION_CONFIG.debugHeight, z);
      }
    }

    function setDebug(enabled) {
      debugEnabled = enabled === true;
      if (debugGroup) debugGroup.visible = debugEnabled;
      if (debugEnabled) updateDebug(lastDebugX, lastDebugZ);
      return debugEnabled;
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      if (debugGroup) {
        var geometries = new Set();
        var materials = new Set();
        debugGroup.traverse(function (object) {
          if (object.geometry) geometries.add(object.geometry);
          if (object.material) {
            if (Array.isArray(object.material)) object.material.forEach(function (m) { if (m) materials.add(m); });
            else materials.add(object.material);
          }
        });
        geometries.forEach(function (geometry) {
          if (geometry && typeof geometry.dispose === 'function') geometry.dispose();
        });
        materials.forEach(function (material) {
          if (material && typeof material.dispose === 'function') material.dispose();
        });
        if (debugGroup.parent) debugGroup.parent.remove(debugGroup);
        debugGroup = null;
        debugPlayerRing = null;
      }
    }

    buildDebugVisuals();

    return Object.freeze({
      radius: playerRadius,
      buildings: buildings,
      waters: waters,
      boundary: boundary,
      staticColliders: Object.freeze({
        circles: Object.freeze(staticCircles),
        boxes: Object.freeze(staticBoxes)
      }),
      isFree: isFree,
      resolveMove: resolveMove,
      setDebug: setDebug,
      isDebugEnabled: function () { return debugEnabled; },
      updateDebug: updateDebug,
      get debugGroup() { return debugGroup; },
      dispose: dispose
    });
  }

  global.CampusCollision = Object.freeze({
    create: createCollisionWorld,
    COLLISION_CONFIG: COLLISION_CONFIG
  });
})(window);
