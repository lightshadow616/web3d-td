/* =========================================================================
 * NEON TD 场景 / 世界
 * Babylon.js: Engine + Scene + ArcRotateCamera + 灯光阴影 + 后处+ 地图
 * ========================================================================= */
(function (TD) {
  'use strict';

  var V3 = BABYLON.Vector3;
  var C3 = BABYLON.Color3;
  var C4 = BABYLON.Color4;

  TD.hexToColor3 = function (hex) { return C3.FromHexString(hex); };
  TD.hexToColor4 = function (hex, alpha) {
    var c = C4.FromHexString(hex);
    if (alpha !== undefined) c.a = alpha;
    return c;
  };

  /* ------------------------------------------------------------------
   * 通用材质工厂：把 HEX 拆成 diffuse / emissive 两档，方便统一霓虹质感
   * ---------------------------------------------------------------- */
  TD.mat = function (scene, hex, opts) {
    opts = opts || {};
    var toon = TD.CONFIG.style === 'toon';
    var m = new BABYLON.StandardMaterial('m_' + hex.replace('#', '') + '_' + Math.random().toString(36).slice(2, 7), scene);
    var c = C3.FromHexString(hex);
    if (toon) {
      // 卡通：靠漫反射吃光，自发光只留一点点（避免整块发白、丢体积
      m.diffuseColor = c.scale(opts.diffuse != null ? Math.min(1, opts.diffuse * 1.9) : 0.98);
      m.emissiveColor = c.scale((opts.emissive != null ? opts.emissive : 0.85) * 0.5);
      m.specularColor = C3.Black();
    } else {
      m.diffuseColor = c.scale(opts.diffuse != null ? opts.diffuse : 0.45);
      m.emissiveColor = c.scale(opts.emissive != null ? opts.emissive : 0.85);
      if (opts.spec != null) {
        m.specularColor = new C3(0.7, 0.8, 0.95).scale(opts.spec);
      } else {
        m.specularColor = new C3(0.12, 0.16, 0.24);
      }
      m.specularPower = 96;
    }
    if (opts.alpha != null) m.alpha = opts.alpha;
    if (opts.unlit) m.disableLighting = true;
    if (opts.backFace === false) m.backFaceCulling = false;
    return m;
  };

  /* 卡通描边：给一棵节点下的所有网格加黑色轮廓 */
  TD.outlineTree = function (node, width) {
    if (TD.CONFIG.style !== 'toon' || !node) return;
    var list = [];
    if (node.getChildMeshes) list = node.getChildMeshes(false);
    else if (node.getTotalVertices) list = [node];
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (!m || !m.getTotalVertices || m.getTotalVertices() === 0) continue;
      if (m.name.indexOf('bar') === 0) continue;      // 血条不要描
      if (m.name.indexOf('eye') === 0 || m.name.indexOf('pupil') === 0) continue;  // 眼睛太小，描边会糊
      m.renderOutline = true;
      m.outlineWidth = width || 0.045;
      m.outlineColor = new C3(0.06, 0.08, 0.06);
    }
  };

  /* -------------------------- 程序化贴-------------------------- */
  function makeGroundTexture(scene, toon) {
    var size = 1024;
    var tex = new BABYLON.DynamicTexture('groundTex', { width: size, height: size }, scene, false);
    var ctx = tex.getContext();

    if (toon) {
      // 卡通版：草地绿+ 手绘棋盘格，中间稍亮（像光线打下来）
      ctx.fillStyle = '#8fca6e';
      ctx.fillRect(0, 0, size, size);
      var tg = ctx.createRadialGradient(size / 2, size / 2, size * 0.02, size / 2, size / 2, size * 0.66);
      tg.addColorStop(0, 'rgba(214,244,168,0.95)');
      tg.addColorStop(0.55, 'rgba(160,214,124,0.45)');
      tg.addColorStop(1, 'rgba(96,160,92,0.30)');
      ctx.fillStyle = tg;
      ctx.fillRect(0, 0, size, size);

      // 细碎草点，避免大色块太平
      var sd = 20241210;
      function rnd2() { sd = (sd * 1664525 + 1013904223) % 4294967296; return sd / 4294967296; }
      for (var c2 = 0; c2 < 900; c2++) {
        var px = rnd2() * size, py = rnd2() * size;
        ctx.fillStyle = rnd2() > 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(70,124,64,0.10)';
        ctx.beginPath();
        ctx.arc(px, py, 1.4 + rnd2() * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      var tcells = 18, tstep = size / tcells;
      ctx.lineWidth = 3;
      for (var j = 0; j <= tcells; j++) {
        var q = j * tstep;
        var major2 = (j % 3 === 0);
        ctx.strokeStyle = major2 ? 'rgba(52,104,50,0.20)' : 'rgba(64,120,58,0.09)';
        ctx.beginPath(); ctx.moveTo(q, 0); ctx.lineTo(q, size); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, q); ctx.lineTo(size, q); ctx.stroke();
      }
      tex.update();
      return tex;
    }

    ctx.fillStyle = '#04070c';
    ctx.fillRect(0, 0, size, size);

    var g = ctx.createRadialGradient(size / 2, size / 2, size * 0.03, size / 2, size / 2, size * 0.63);
    g.addColorStop(0, 'rgba(18,44,80,0.8)');
    g.addColorStop(0.5, 'rgba(9,20,40,0.55)');
    g.addColorStop(1, 'rgba(2,4,8,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    var cells = 32;
    var step = size / cells;
    ctx.lineWidth = 1.4;
    for (var i = 0; i <= cells; i++) {
      var p = i * step;
      var major = (i % 4 === 0);
      ctx.strokeStyle = major ? 'rgba(84,168,224,0.42)' : 'rgba(64,116,164,0.2)';
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
    }
    // 中央十字高亮
    ctx.strokeStyle = 'rgba(120,220,255,0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(size / 2, 0); ctx.lineTo(size / 2, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, size / 2); ctx.lineTo(size, size / 2); ctx.stroke();

    tex.update();
    return tex;
  }

  function makeParticleTexture(scene) {
    var s = 64;
    var tex = new BABYLON.DynamicTexture('particleTex', { width: s, height: s }, scene, false);
    var ctx = tex.getContext();
    var g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.3, 'rgba(255,255,255,0.8)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.22)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    tex.hasAlpha = true;
    tex.update();
    return tex;
  }

  /* --------------------------- 特效系统 --------------------------- */
  var FX = {
    scene: null,
    ptex: null,
    tweens: [],
    liveBursts: 0,
    inited: false,

    init: function (scene) {
      this.scene = scene;
      this.ptex = makeParticleTexture(scene);
      this.inited = true;
    },

    tween: function (duration, onUpdate, onDone) {
      this.tweens.push({ t: 0, duration: duration, onUpdate: onUpdate, onDone: onDone });
    },

    update: function (dt) {
      for (var i = this.tweens.length - 1; i >= 0; i--) {
        var tw = this.tweens[i];
        tw.t += dt;
        var k = Math.min(1, tw.t / tw.duration);
        try { tw.onUpdate(k); } catch (e) { /* ignore */ }
        if (k >= 1) {
          this.tweens.splice(i, 1);
          if (tw.onDone) { try { tw.onDone(); } catch (e) {} }
        }
      }
    },

    clear: function () {
      this.tweens.length = 0;
    },

    // 一次粒子爆
    explode: function (pos, hex, opts) {
      if (!this.inited) return;
      if (this.liveBursts >= 14) return;   // 粒子系统上限，防止后期爆
      opts = opts || {};
      this.liveBursts++;
      var count = opts.count || 22;
      var ps = new BABYLON.ParticleSystem('burst', count + 4, this.scene);
      ps.particleTexture = this.ptex;
      ps.emitter = new V3(pos.x, pos.y, pos.z);
      ps.minEmitBox = new V3(-0.12, -0.12, -0.12);
      ps.maxEmitBox = new V3(0.12, 0.12, 0.12);
      ps.color1 = TD.hexToColor4(hex, 1);
      ps.color2 = new C4(1, 1, 1, 0.9);
      ps.colorDead = TD.hexToColor4(hex, 0);
      ps.minSize = 0.12;
      ps.maxSize = opts.size || 0.55;
      ps.minLifeTime = 0.16;
      ps.maxLifeTime = 0.48;
      ps.emitRate = 0;
      ps.manualEmitCount = count;
      ps.blendMode = BABYLON.ParticleSystem.BLENDMODE_ADD;
      ps.gravity = new V3(0, -7, 0);
      ps.direction1 = new V3(-1, -0.35, -1);
      ps.direction2 = new V3(1, 1, 1);
      ps.minEmitPower = 2;
      ps.maxEmitPower = opts.power || 7;
      ps.updateSpeed = 0.016;
      ps.start();
      var self = this;
      this.tween(1.3, function () {}, function () {
        ps.dispose();
        self.liveBursts--;
      });
    },

    hit: function (pos, hex) {
      this.explode(pos, hex, { count: 6, size: 0.28, power: 4 });
    },

    // 地面扩散光环
    ring: function (pos, fromR, toR, hex, duration, opts) {
      if (!this.inited) return;
      opts = opts || {};
      var mat = new BABYLON.StandardMaterial('ringFx', this.scene);
      mat.disableLighting = true;
      mat.diffuseColor = C3.Black();
      mat.emissiveColor = C3.FromHexString(hex);
      mat.specularColor = C3.Black();
      mat.backFaceCulling = false;

      var m = BABYLON.MeshBuilder.CreateTorus('ringFx', {
        diameter: 2, thickness: opts.thickness || 0.055, tessellation: 64
      }, this.scene);
      m.material = mat;
      m.isPickable = false;
      m.rotation.x = opts.vertical ? Math.PI / 2 : 0;
      m.position.set(pos.x, (pos.y || 0) + (opts.y || 0.2), pos.z);

      this.tween(duration, function (k) {
        var r = fromR + (toR - fromR) * k;
        m.scaling.set(r, 1, r);
        mat.alpha = 1 - k * k;
      }, function () {
        m.dispose();
        mat.dispose();
      });
    },

    // 两点之间的能量光束（用细圆柱 + 自发光，交给 GlowLayer 出光
    beam: function (a, b, hex, duration, thickness) {
      if (!this.inited) return;
      var dir = b.subtract(a);
      var len = dir.length();
      if (len < 0.05) return;

      var mat = new BABYLON.StandardMaterial('beamFx', this.scene);
      mat.disableLighting = true;
      mat.diffuseColor = C3.Black();
      mat.emissiveColor = C3.FromHexString(hex);
      mat.specularColor = C3.Black();

      var m = BABYLON.MeshBuilder.CreateCylinder('beamFx', {
        height: 1, diameter: thickness || 0.09, tessellation: 6
      }, this.scene);
      m.material = mat;
      m.isPickable = false;
      m.scaling.y = len;
      m.position.copyFrom(a.add(b).scale(0.5));

      var up = V3.Up();
      var n = dir.normalizeToNew();
      var dot = BABYLON.Vector3.Dot(up, n);
      if (dot > 0.99999) {
        m.rotationQuaternion = BABYLON.Quaternion.Identity();
      } else if (dot < -0.99999) {
        m.rotationQuaternion = BABYLON.Quaternion.RotationAxis(new V3(1, 0, 0), Math.PI);
      } else {
        var axis = BABYLON.Vector3.Cross(up, n).normalize();
        m.rotationQuaternion = BABYLON.Quaternion.RotationAxis(axis, Math.acos(dot));
      }

      var self = this;
      var d = duration || 0.16;
      this.tween(d, function (k) {
        mat.alpha = 1 - k;
        m.scaling.x = 1 - k * 0.5;
        m.scaling.z = 1 - k * 0.5;
      }, function () {
        m.dispose();
        mat.dispose();
      });
    }
  };
  TD.fx = FX;

  /* --------------------------- 路径几何 --------------------------- */
  function distanceToPath(x, z, segs) {
    var best = Infinity;
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      var ax = s.start.x, az = s.start.z;
      var dx = s.end.x - ax, dz = s.end.z - az;
      var l2 = dx * dx + dz * dz;
      var t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
      t = Math.max(0, Math.min(1, t));
      var px = ax + dx * t, pz = az + dz * t;
      var d = Math.hypot(x - px, z - pz);
      if (d < best) best = d;
    }
    return best;
  }

  function buildSegments(points) {
    var segs = [];
    var cum = 0;
    for (var i = 0; i < points.length - 1; i++) {
      var a = points[i];
      var b = points[i + 1];
      var d = b.subtract(a);
      var len = d.length();
      var dir = d.scale(1 / len);
      segs.push({ start: a, end: b, dir: dir, length: len, cum: cum });
      cum += len;
    }
    return { segs: segs, total: cum };
  }

  /* --------------------------- 轨道外观 --------------------------- */
  function buildPath(scene, pts, segs) {
    var group = new BABYLON.TransformNode('pathGroup', scene);
    var W = TD.CONFIG.pathWidth;

    var TH = TD.CONFIG.theme;
    var TOONP = TD.CONFIG.style === 'toon';
    var surf = new BABYLON.StandardMaterial('pathSurface', scene);
    if (TOONP) {
      // 卡通：浅沙色跑道，几乎不反光，靠黑描边与深色路缘出
      surf.diffuseColor = new C3(0.84, 0.72, 0.53);
      surf.emissiveColor = C3.Black();
      surf.specularColor = C3.Black();
      surf.ambientColor = new C3(0.30, 0.30, 0.30);
    } else {
      surf.diffuseColor = new C3(TH.pathSurface[0], TH.pathSurface[1], TH.pathSurface[2]);
      surf.emissiveColor = new C3(TH.pathEmissive[0], TH.pathEmissive[1], TH.pathEmissive[2]);
      surf.specularColor = new C3(TH.pathSpec[0], TH.pathSpec[1], TH.pathSpec[2]);
      surf.specularPower = 96;
    }

    var edge = new BABYLON.StandardMaterial('pathEdge', scene);
    edge.disableLighting = true;
    edge.diffuseColor = C3.Black();
    if (TOONP) {
      edge.emissiveColor = new C3(0.46, 0.33, 0.18);      // 暖棕路缘
    } else {
      edge.emissiveColor = new C3(TH.edge[0], TH.edge[1], TH.edge[2]);
    }
    edge.specularColor = C3.Black();

    var dashMat = new BABYLON.StandardMaterial('pathDash', scene);
    dashMat.disableLighting = true;
    dashMat.diffuseColor = C3.Black();
    if (TOONP) {
      dashMat.emissiveColor = new C3(0.62, 0.45, 0.24);   // 暖棕地标
    } else {
      dashMat.emissiveColor = new C3(TH.dash[0], TH.dash[1], TH.dash[2]);
    }
    dashMat.specularColor = C3.Black();

    var i, sign, s, mid, ang, off;

    for (i = 0; i < segs.length; i++) {
      s = segs[i];
      mid = s.start.add(s.end).scale(0.5);
      ang = Math.atan2(s.dir.x, s.dir.z);

      var box = BABYLON.MeshBuilder.CreateBox('pathSeg', {
        width: W, height: 0.16, depth: s.length + 0.02
      }, scene);
      box.position.set(mid.x, 0.03, mid.z);
      box.rotation.y = ang;
      box.material = surf;
      box.receiveShadows = true;
      box.isPickable = false;
      box.parent = group;

      if (TOONP) {
        // 卡通：整条包一圈深路肩"，比细边条干净得多
        var curb = BABYLON.MeshBuilder.CreateBox('pathCurb', {
          width: W + 0.46, height: 0.12, depth: s.length + 0.46
        }, scene);
        curb.position.set(mid.x, 0.005, mid.z);
        curb.rotation.y = ang;
        curb.material = edge;
        curb.isPickable = false;
        curb.receiveShadows = true;
        curb.parent = group;
      } else {
        for (sign = -1; sign <= 1; sign += 2) {
          off = new V3(-s.dir.z, 0, s.dir.x).scale(sign * (W / 2 - 0.05));
          var strip = BABYLON.MeshBuilder.CreateBox('pathEdge', {
            width: 0.14, height: 0.07, depth: s.length
          }, scene);
          strip.position.set(mid.x + off.x, 0.13, mid.z + off.z);
          strip.rotation.y = ang;
          strip.material = edge;
          strip.isPickable = false;
          strip.parent = group;
        }
      }

      // 中线虚线，指示行进方
      var dashCount = Math.max(1, Math.floor(s.length / 3.2));
      for (var d = 0; d < dashCount; d++) {
        var t = (d + 0.5) / dashCount * s.length;
        var dp = s.start.add(s.dir.scale(t));
        var dash = BABYLON.MeshBuilder.CreateBox('dash', {
          width: 0.2, height: 0.03, depth: Math.min(1.15, s.length / dashCount * 0.5)
        }, scene);
        dash.position.set(dp.x, 0.13, dp.z);
        dash.rotation.y = ang;
        dash.material = dashMat;
        dash.isPickable = false;
        dash.parent = group;
      }
    }

    // 拐点补圆，避免直角断
    for (i = 0; i < pts.length; i++) {
      if (TOONP) {
        var jc = BABYLON.MeshBuilder.CreateCylinder('pathCurbJoint', {
          height: 0.12, diameter: W + 0.46, tessellation: 24
        }, scene);
        jc.position.set(pts[i].x, 0.005, pts[i].z);
        jc.material = edge;
        jc.isPickable = false;
        jc.receiveShadows = true;
        jc.parent = group;
      }
      var disc = BABYLON.MeshBuilder.CreateCylinder('pathJoint', {
        height: 0.16, diameter: W, tessellation: 24
      }, scene);
      disc.position.set(pts[i].x, 0.03, pts[i].z);
      disc.material = surf;
      disc.receiveShadows = true;
      disc.isPickable = false;
      disc.parent = group;
    }

    // 出生传送门
    var portalMat = new BABYLON.StandardMaterial('portalMat', scene);
    portalMat.disableLighting = true;
    portalMat.diffuseColor = C3.Black();
    portalMat.emissiveColor = new C3(1.0, 0.25, 0.55);    portalMat.alpha = 0.9;

    var p0 = pts[0];
    var p1 = pts[1];
    var pAng = Math.atan2(p1.x - p0.x, p1.z - p0.z);
    var portal = BABYLON.MeshBuilder.CreateTorus('portal', { diameter: 3.8, thickness: 0.34, tessellation: 48 }, scene);
    portal.position.set(p0.x, 1.9, p0.z);
    // 立起来、正对来路（虚拟环的默认法线+Z，绕 Y pAng 即可
    portal.rotation.y = pAng;
    portal.material = portalMat;
    portal.isPickable = false;

    return { group: group, portal: portal, portalMat: portalMat };
  }

  /* ----------------------------- 基地 ----------------------------- */
  function buildBase(scene, pos) {
    var root = new BABYLON.TransformNode('baseRoot', scene);
    root.position.set(pos.x, 0, pos.z);
    var TOONB = TD.CONFIG.style === 'toon';

    var padMat = new BABYLON.StandardMaterial('basePad', scene);
    if (TOONB) {
      padMat.diffuseColor = new C3(0.80, 0.64, 0.44);    // 暖沙石台
      padMat.emissiveColor = C3.Black();
      padMat.specularColor = C3.Black();
      padMat.ambientColor = new C3(0.35, 0.33, 0.28);
    } else {
      padMat.diffuseColor = new C3(0.06, 0.085, 0.13);
      padMat.emissiveColor = new C3(0.02, 0.1, 0.14);
      padMat.specularColor = new C3(0.35, 0.5, 0.7);
      padMat.specularPower = 64;
    }

    var pad = BABYLON.MeshBuilder.CreateCylinder('basePad', {
      height: 0.6, diameterTop: 5.2, diameterBottom: 6.4, tessellation: 8
    }, scene);
    pad.position.y = 0.3;
    pad.rotation.y = Math.PI / 8;
    pad.material = padMat;
    pad.receiveShadows = true;
    pad.isPickable = false;
    pad.parent = root;

    var ringMat = new BABYLON.StandardMaterial('baseRing', scene);
    ringMat.disableLighting = true;
    ringMat.diffuseColor = C3.Black();
    ringMat.emissiveColor = new C3(0.22, 0.9, 1.0);
    ringMat.specularColor = C3.Black();

    var ringA = BABYLON.MeshBuilder.CreateTorus('baseRingA', { diameter: 4.4, thickness: 0.13, tessellation: 64 }, scene);
    ringA.position.y = 1.3;
    ringA.material = ringMat;
    ringA.isPickable = false;
    ringA.parent = root;

    var ringB = BABYLON.MeshBuilder.CreateTorus('baseRingB', { diameter: 3.3, thickness: 0.09, tessellation: 64 }, scene);
    ringB.position.y = 1.9;
    ringB.rotation.x = 0.55;
    ringB.material = ringMat;
    ringB.isPickable = false;
    ringB.parent = root;

    var coreMat = new BABYLON.StandardMaterial('coreMat', scene);
    var TC = TD.CONFIG.theme.core;
    if (TOONB) {
      coreMat.diffuseColor = new C3(TC[0] * 0.92, TC[1] * 0.94, TC[2] * 0.96);
      coreMat.emissiveColor = new C3(TC[0] * 0.34, TC[1] * 0.34, TC[2] * 0.34);
      coreMat.specularColor = new C3(1, 1, 1).scale(0.5);
      coreMat.specularPower = 160;
      coreMat.alpha = 1;
    } else {
      coreMat.diffuseColor = new C3(TC[0] * 0.42, TC[1] * 0.58, TC[2] * 0.7);
      coreMat.emissiveColor = new C3(TC[0], TC[1], TC[2]);
      coreMat.specularColor = new C3(0.8, 0.95, 1);
      coreMat.specularPower = 200;
      coreMat.alpha = 0.94;
    }

    var core = BABYLON.MeshBuilder.CreateSphere('baseCore', { diameter: 2.3, segments: 28 }, scene);
    core.position.y = 2.5;
    core.material = coreMat;
    core.isPickable = false;
    core.parent = root;

    // 笼状支柱
    var barMat = new BABYLON.StandardMaterial('baseBar', scene);
    if (TOONB) {
      barMat.diffuseColor = new C3(0.76, 0.66, 0.52);
      barMat.emissiveColor = C3.Black();
      barMat.specularColor = C3.Black();
    } else {
      barMat.diffuseColor = new C3(0.09, 0.12, 0.17);
      barMat.emissiveColor = new C3(0.02, 0.12, 0.16);
      barMat.specularColor = new C3(0.3, 0.4, 0.5);
    }
    for (var k = 0; k < 4; k++) {
      var a = k * Math.PI / 2 + Math.PI / 4;
      var bh = TOONB ? 3.2 : 4.2;
      var bar = BABYLON.MeshBuilder.CreateBox('baseBar', {
        width: TOONB ? 0.3 : 0.22, height: bh, depth: TOONB ? 0.3 : 0.22
      }, scene);
      bar.position.set(Math.cos(a) * (TOONB ? 2.28 : 2.45), bh / 2, Math.sin(a) * (TOONB ? 2.28 : 2.45));
      bar.material = barMat;
      bar.isPickable = false;
      bar.parent = root;
    }

    // 冲天光柱
    var beamMat = new BABYLON.StandardMaterial('baseBeam', scene);
    beamMat.disableLighting = true;
    beamMat.diffuseColor = C3.Black();
    beamMat.emissiveColor = new C3(0.1, 0.5, 0.75);
    beamMat.alpha = 0.032;
    beamMat.backFaceCulling = false;
    var beam = BABYLON.MeshBuilder.CreateCylinder('baseBeam', {
      height: 14, diameterTop: 0.25, diameterBottom: 1.0, tessellation: 24,
      cap: BABYLON.Mesh.NO_CAP
    }, scene);
    beam.position.y = 8;
    beam.material = beamMat;
    beam.isPickable = false;
    beam.parent = root;

    var light = new BABYLON.PointLight('baseLight', new V3(pos.x, 3.2, pos.z), scene);
    light.diffuse = new C3(0.3, 0.9, 1.0);
    light.intensity = 1.1;
    light.range = 26;

    return {
      root: root, core: core, coreMat: coreMat, ringA: ringA, ringB: ringB,
      pad: pad, beamMat: beamMat, light: light, pos: new V3(pos.x, 0, pos.z),
      flash: 0, heal: 0, baseEmissive: new C3(0.14, 0.55, 0.72)
    };
  }

  /* --------------------------- 建造平--------------------------- */
  function plotModes() {
    var TH = TD.CONFIG.theme;
    if (TD.CONFIG.style === 'toon') {
      // 卡通：台面保持沙色，只用轻微色+ 亮环表达状
      return {
        idle:     { disc: '#2b2418', ring: TH.ringIdle, ringE: 1.15 },
        hover:    { disc: '#1a3040', ring: TH.ringHover, ringE: 1.8 },
        readyDim: { disc: '#1c3524', ring: TH.ringReadyDim, ringE: 1.3 },
        ready:    { disc: '#1f4a2c', ring: TH.ringReady, ringE: 2.4 },
        deny:     { disc: '#3a1218', ring: '#e0455c', ringE: 1.8 },
        occupied: { disc: '#241f16', ring: '#4a5a50', ringE: 0.5 }
      };
    }
    return {
      idle:     { disc: '#0c1e30', ring: TH.ringIdle, ringE: 1.15 },
      hover:    { disc: '#102a3f', ring: TH.ringHover, ringE: 1.7 },
      readyDim: { disc: '#0b2622', ring: TH.ringReadyDim, ringE: 1.25 },
      ready:    { disc: '#0c2e24', ring: TH.ringReady, ringE: 2.3 },
      deny:     { disc: '#2c0d14', ring: '#ff4d5e', ringE: 1.7 },
      occupied: { disc: '#080d14', ring: '#1d2836', ringE: 0.45 }
    };
  }

  // 平台对路径的"有效覆盖"：沿路径采样，统计落在炮塔标准射程内的点
  function coverageOf(x, z, segs, radius) {
    var n = 0;
    var step = 1.2;
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      var steps = Math.max(1, Math.round(s.length / step));
      for (var k = 0; k <= steps; k++) {
        var t = k / steps;
        var px = s.start.x + (s.end.x - s.start.x) * t;
        var pz = s.start.z + (s.end.z - s.start.z) * t;
        if (Math.hypot(x - px, z - pz) <= radius) n++;
      }
    }
    return n;
  }

  function buildPlots(scene, segs, basePos) {
    var cfg = TD.CONFIG;
    var TOONP = cfg.style === 'toon';
    var candidates = [];
    var lim = Math.max(18, Math.floor(cfg.mapHalf - 3));
    var x, z;

    for (x = -lim; x <= lim; x += cfg.plotGridStep) {
      for (z = -lim; z <= lim; z += cfg.plotGridStep) {
        var d = distanceToPath(x, z, segs);
        if (d < cfg.plotMinPathDist) continue;
        if (Math.hypot(x - basePos.x, z - basePos.z) < 6.6) continue;
        // 覆盖太低的平台只会骗玩家花钱，直接不生成
        var cov = coverageOf(x, z, segs, 8.0);
        if (cov < cfg.plotMinCoverage) continue;
        candidates.push({ x: x, z: z, d: d, cov: cov });
      }
    }

    // 固定种子的伪随机，保证每次布局一
    var seed = 20241209;
    function rnd() {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    }
    candidates.forEach(function (c) { c.k = rnd(); });
    // 覆盖优先，同时稍微打散，避免全部挤在一条边
    candidates.sort(function (a, b) { return (b.cov + b.k * 6) - (a.cov + a.k * 6); });

    var chosen = [];
    for (var i = 0; i < candidates.length; i++) {
      if (chosen.length >= cfg.plotMaxCount) break;
      var c = candidates[i];
      var ok = true;
      for (var j = 0; j < chosen.length; j++) {
        if (Math.hypot(chosen[j].x - c.x, chosen[j].z - c.z) < cfg.plotSpacing) { ok = false; break; }
      }
      if (ok) chosen.push(c);
    }

    var plots = [];
    chosen.forEach(function (c, idx) {
      var root = new BABYLON.TransformNode('plot' + idx, scene);
      root.position.set(c.x, 0, c.z);

      var discMat = new BABYLON.StandardMaterial('plotDiscMat' + idx, scene);
      if (TOONP) {
        discMat.diffuseColor = new C3(0.76, 0.60, 0.40);   // 沙色木台
        discMat.emissiveColor = C3.Black();
        discMat.specularColor = C3.Black();
        discMat.ambientColor = new C3(0.35, 0.33, 0.28);
      } else {
        discMat.diffuseColor = new C3(0.045, 0.07, 0.1);
        discMat.emissiveColor = C3.FromHexString('#0a1622');
        discMat.specularColor = new C3(0.25, 0.35, 0.45);
      }

      var disc = BABYLON.MeshBuilder.CreateCylinder('plotDisc' + idx, {
        height: 0.24, diameterTop: 3.0, diameterBottom: 3.25, tessellation: 8
      }, scene);
      disc.position.y = 0.12;
      disc.rotation.y = Math.PI / 8;
      disc.material = discMat;
      disc.receiveShadows = true;
      disc.parent = root;
      disc.metadata = { kind: 'plot', index: idx };

      var ringMat = new BABYLON.StandardMaterial('plotRingMat' + idx, scene);
      ringMat.disableLighting = true;
      ringMat.diffuseColor = C3.Black();
      ringMat.emissiveColor = C3.FromHexString(TOONP ? cfg.theme.ringIdle : '#1b6a86');
      ringMat.specularColor = C3.Black();

      var ring = BABYLON.MeshBuilder.CreateTorus('plotRing' + idx, {
        diameter: 2.45, thickness: 0.085, tessellation: 44
      }, scene);
      ring.position.y = 0.26;
      ring.material = ringMat;
      ring.isPickable = false;
      ring.parent = root;

      // 四角装饰
      var studMat = new BABYLON.StandardMaterial('plotStudMat' + idx, scene);
      studMat.disableLighting = true;
      studMat.diffuseColor = C3.Black();
      studMat.emissiveColor = TOONP ? new C3(0.18, 0.22, 0.18) : new C3(0.1, 0.3, 0.4);
      studMat.specularColor = C3.Black();
      for (var k = 0; k < 4; k++) {
        var ang = k * Math.PI / 2 + Math.PI / 4;
        var stud = BABYLON.MeshBuilder.CreateBox('plotStud', { width: 0.14, height: 0.42, depth: 0.14 }, scene);
        stud.position.set(Math.cos(ang) * 1.42, 0.3, Math.sin(ang) * 1.42);
        stud.material = studMat;
        stud.isPickable = false;
        stud.parent = root;
      }

      var plot = {
        index: idx, x: c.x, z: c.z,
        cov: c.cov,
        position: new V3(c.x, 0, c.z),
        root: root, disc: disc, ring: ring,
        discMat: discMat, ringMat: ringMat,
        occupied: false, tower: null, mode: 'idle',
        grow: 0, growDelay: 0.12 + idx * 0.035
      };
      root.scaling.setAll(0.001);
      plots.push(plot);
    });

    return plots;
  }

  var PLOT_MODES = null;

  function setPlotMode(plot, mode) {
    if (plot.mode === mode) return;
    plot.mode = mode;
    if (!PLOT_MODES) PLOT_MODES = plotModes();
    var m = PLOT_MODES[mode] || PLOT_MODES.idle;
    plot.ringMat.emissiveColor = C3.FromHexString(m.ring).scale(m.ringE);
    plot.discMat.emissiveColor = C3.FromHexString(m.disc);
  }

  /* --------------------------- 卡通场景小道具 --------------------------- */
  // 点到所有赛道的最近距离（用来把树/石头摆在草地上、不要压到路
  function distToPath(x, z, segs) {
    var best = 1e9;
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      var ax = s.start.x, az = s.start.z;
      var dx = s.end.x - ax, dz = s.end.z - az;
      var len2 = dx * dx + dz * dz;
      var t = len2 > 1e-6 ? ((x - ax) * dx + (z - az) * dz) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      var px = ax + dx * t, pz = az + dz * t;
      var d = Math.hypot(x - px, z - pz);
      if (d < best) best = d;
    }
    return best;
  }

  // 低模/ 石头 / 灌木：只加在卡通风格，纯装饰、不参与拾取
  function buildProps(scene, segs, plots, basePos, shadow) {
    var C = TD.CONFIG;
    var half = C.mapHalf - 1.6;
    var root = new BABYLON.TransformNode('props', scene);

    var trunkMat = new BABYLON.StandardMaterial('propTrunk', scene);
    trunkMat.diffuseColor = new C3(0.52, 0.36, 0.22);
    trunkMat.emissiveColor = C3.Black();
    trunkMat.specularColor = C3.Black();

    var leafDark = new BABYLON.StandardMaterial('propLeafA', scene);
    leafDark.diffuseColor = new C3(0.24, 0.60, 0.30);
    leafDark.emissiveColor = C3.Black();
    leafDark.specularColor = C3.Black();

    var leafLight = new BABYLON.StandardMaterial('propLeafB', scene);
    leafLight.diffuseColor = new C3(0.42, 0.76, 0.36);
    leafLight.emissiveColor = C3.Black();
    leafLight.specularColor = C3.Black();

    var rockMat = new BABYLON.StandardMaterial('propRock', scene);
    rockMat.diffuseColor = new C3(0.62, 0.64, 0.66);
    rockMat.emissiveColor = C3.Black();
    rockMat.specularColor = C3.Black();

    var bushMat = new BABYLON.StandardMaterial('propBush', scene);
    bushMat.diffuseColor = new C3(0.34, 0.70, 0.38);
    bushMat.emissiveColor = C3.Black();
    bushMat.specularColor = C3.Black();

    // 固定种子，保证每关每次进来摆位一
    var seed = 20241211 + (C.levelIndex || 0) * 977;
    function rnd() {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    }

    function freeSpot(clearPath, clearPlot, tries) {
      for (var i = 0; i < (tries || 26); i++) {
        var x = (rnd() * 2 - 1) * half;
        var z = (rnd() * 2 - 1) * half;
        if (Math.hypot(x - basePos.x, z - basePos.z) < 6.4) continue;
        if (distToPath(x, z, segs) < clearPath) continue;
        var ok = true;
        for (var j = 0; j < plots.length; j++) {
          if (Math.hypot(plots[j].x - x, plots[j].z - z) < clearPlot) { ok = false; break; }
        }
        if (!ok) continue;
        return { x: x, z: z };
      }
      return null;
    }

    function outline(mesh, w) {
      mesh.renderOutline = true;
      mesh.outlineWidth = w;
      mesh.outlineColor = new C3(0.06, 0.08, 0.06);
    }

    var props = { trees: [], rocks: [], bushes: [], clouds: root, drift: [] };
    var i, spot, m;

    // 树：低模圆锥+ 圆柱干，两种绿色交替
    for (i = 0; i < 16; i++) {
      spot = freeSpot(4.2, 3.4);
      if (!spot) continue;
      var t = new BABYLON.TransformNode('tree' + i, scene);
      t.position.set(spot.x, 0, spot.z);
      t.parent = root;
      t.scaling.setAll(0.82 + rnd() * 0.5);

      var trunk = BABYLON.MeshBuilder.CreateCylinder('propTrunkMesh', {
        height: 1.1, diameterTop: 0.26, diameterBottom: 0.38, tessellation: 7
      }, scene);
      trunk.parent = t;
      trunk.position.y = 0.55;
      trunk.material = trunkMat;
      trunk.isPickable = false;
      outline(trunk, 0.03);
      try { shadow && shadow.addShadowCaster(trunk); } catch (e) {}

      var layers = rnd() > 0.45 ? 2 : 3;
      for (var L = 0; L < layers; L++) {
        var cone = BABYLON.MeshBuilder.CreateCylinder('propLeafMesh', {
          height: 1.5 - L * 0.28,
          diameterTop: 0.05,
          diameterBottom: 1.85 - L * 0.5,
          tessellation: 8
        }, scene);
        cone.parent = t;
        cone.position.y = 1.5 + L * 0.72;
        cone.material = L % 2 === 0 ? leafDark : leafLight;
        cone.isPickable = false;
        outline(cone, 0.032);
        try { shadow && shadow.addShadowCaster(cone); } catch (e) {}
      }
      props.trees.push(t);
    }

    // 石头：低模多面体，扁平化插在地上
    for (i = 0; i < 12; i++) {
      spot = freeSpot(3.2, 2.6);
      if (!spot) continue;
      var rk = BABYLON.MeshBuilder.CreatePolyhedron('propRockMesh', { type: 2, size: 0.42 + rnd() * 0.34 }, scene);
      rk.parent = root;
      rk.position.set(spot.x, 0.12, spot.z);
      rk.rotation.set(rnd() * 0.4, rnd() * 3.14, rnd() * 0.3);
      rk.scaling.y = 0.62;
      rk.material = rockMat;
      rk.isPickable = false;
      outline(rk, 0.026);
      try { shadow && shadow.addShadowCaster(rk); } catch (e) {}
      props.rocks.push(rk);
    }

    // 灌木：两三个小球挤在一
    for (i = 0; i < 14; i++) {
      spot = freeSpot(3.0, 2.6);
      if (!spot) continue;
      var b = new BABYLON.TransformNode('bush' + i, scene);
      b.position.set(spot.x, 0, spot.z);
      b.parent = root;
      for (var k = 0; k < 3; k++) {
        var ball = BABYLON.MeshBuilder.CreateSphere('propBushMesh', {
          diameter: 0.9 + rnd() * 0.5, segments: 7
        }, scene);
        ball.parent = b;
        ball.position.set((rnd() - 0.5) * 0.8, 0.28 + rnd() * 0.16, (rnd() - 0.5) * 0.8);
        ball.material = bushMat;
        ball.isPickable = false;
        outline(ball, 0.028);
      }
      props.bushes.push(b);
    }

    // 云：几团低模球，慢慢横向飘（只在边缘活动，不进场地中央）
    var cloudMat = new BABYLON.StandardMaterial('propCloud', scene);
    cloudMat.diffuseColor = new C3(1.0, 1.0, 1.0);
    cloudMat.emissiveColor = new C3(0.55, 0.60, 0.62);
    cloudMat.specularColor = C3.Black();
    cloudMat.alpha = 0.82;
    for (i = 0; i < 2; i++) {
      var cl = new BABYLON.TransformNode('cloud' + i, scene);
      // 只放在场地左右两侧的空白天空，避免压住赛道 / 出生点 / HUD
      var ang = (i === 0 ? 0.22 : Math.PI - 0.22);
      var rad = C.mapHalf * (1.16 + rnd() * 0.12);
      cl.position.set(Math.cos(ang) * rad, 8.5 + rnd() * 2, Math.sin(ang) * rad);
      cl.parent = root;
      cl.scaling.setAll(0.68 + rnd() * 0.35);
      for (var n = 0; n < 3; n++) {
        var puff = BABYLON.MeshBuilder.CreateSphere('propCloudMesh', {
          diameter: 2.6 + rnd() * 1.8, segments: 8
        }, scene);
        puff.parent = cl;
        puff.position.set((n - 1) * 1.7, rnd() * 0.7, (rnd() - 0.5) * 1.2);
        puff.material = cloudMat;
        puff.isPickable = false;
        outline(puff, 0.03);
      }
      props.drift.push({ node: cl, base: ang, rad: rad, speed: 0.012 + rnd() * 0.02, y: cl.position.y });
    }

    return props;
  }

  /* ============================== 入口 ============================== */
  TD.createWorld = function (canvas) {
    var C = TD.CONFIG;

    var engine = new BABYLON.Engine(canvas, true, {
      preserveDrawingBuffer: true,
      stencil: true,
      disableWebGL2Support: false
    }, true);

    var TH0 = C.theme;
    var TOON = TD.CONFIG.style === 'toon';
    var scene = new BABYLON.Scene(engine);
    scene.clearColor = new C4(TH0.clear[0], TH0.clear[1], TH0.clear[2], 1);
    scene.ambientColor = TOON ? new C3(0.55, 0.55, 0.52) : new C3(0.1, 0.14, 0.22);
    scene.fogMode = TOON ? BABYLON.Scene.FOGMODE_NONE : BABYLON.Scene.FOGMODE_EXP2;
    scene.fogColor = new C3(TH0.clear[0] + 0.004, TH0.clear[1] + 0.006, TH0.clear[2] + 0.008);
    scene.fogDensity = 0.005;
    // 1 专供血条：保留深度，保证被前景遮挡
    scene.setRenderingAutoClearDepthStencil(1, false);

    /* ---------------- 卡通背景：竖向天光渐变 ---------------- */
    var skyLayer = null;
    if (TOON) {
      var skyTex = new BABYLON.DynamicTexture('skyTex', { width: 8, height: 256 }, scene, false);
      var sctx = skyTex.getContext();
      var sg = sctx.createLinearGradient(0, 0, 0, 256);
      var skyCols = (TH0.sky || ['#bfe6ff', '#ffffff']);
      sg.addColorStop(0, skyCols[0]);
      sg.addColorStop(0.62, skyCols[1]);
      sg.addColorStop(1, skyCols[1]);
      sctx.fillStyle = sg;
      sctx.fillRect(0, 0, 8, 256);
      skyTex.update();
      skyLayer = new BABYLON.Layer('sky', null, scene, true);
      skyLayer.texture = skyTex;
      skyLayer.isBackground = true;
    }

    /* ---------------- 相机 ---------------- */
    var camera = new BABYLON.ArcRotateCamera(
      'camera', C.camera.alpha, C.camera.beta, C.camera.radius,
      new V3(C.camera.target.x, C.camera.target.y, C.camera.target.z), scene
    );
    camera.attachControl(canvas, true);
    camera.lowerRadiusLimit = Math.round(C.camera.radius * 0.46);
    camera.upperRadiusLimit = Math.round(C.camera.radius * 1.4);
    camera.lowerBetaLimit = 0.34;
    camera.upperBetaLimit = 1.32;
    camera.wheelDeltaPercentage = 0.02;
    camera.pinchDeltaPercentage = 0.02;
    camera.panningSensibility = 0;      // 禁止平移，始终看整张地图
    camera.inertia = 0.82;
    camera.minZ = 0.4;
    camera.maxZ = 500;
    camera.useBouncingBehavior = false;

    /* ---------------- 灯光 / 阴影 ---------------- */
    var hemi = new BABYLON.HemisphericLight('hemi', new V3(0.2, 1, 0.1), scene);
    var dir = new BABYLON.DirectionalLight('sun', new V3(-0.55, -1, 0.42), scene);
    var rim = new BABYLON.DirectionalLight('rim', new V3(0.7, -0.35, -0.6), scene);

    if (TOON) {
      hemi.intensity = 0.56;
      hemi.diffuse = new C3(0.96, 0.99, 1.0);
      hemi.groundColor = new C3(0.42, 0.52, 0.38);
      hemi.specular = C3.Black();
      dir.intensity = 0.68;
      dir.diffuse = new C3(1.0, 0.96, 0.86);
      dir.specular = C3.Black();
      rim.intensity = 0.14;
      rim.diffuse = new C3(0.78, 0.90, 1.0);
      rim.specular = C3.Black();
    } else {
      hemi.intensity = 0.30;
      hemi.diffuse = new C3(0.4, 0.58, 1.0);
      hemi.groundColor = new C3(0.03, 0.05, 0.09);
      hemi.specular = new C3(0.05, 0.08, 0.14);

      dir.intensity = 0.72;
      dir.diffuse = new C3(1.0, 0.94, 0.84);
      dir.specular = new C3(0.6, 0.65, 0.6);

      rim.intensity = 0.22;
      rim.diffuse = new C3(0.3, 0.5, 1.0);
      rim.specular = new C3(0.12, 0.22, 0.4);
    }
    dir.position = new V3(28, 46, -24);
    dir.shadowMinZ = 1;
    dir.shadowMaxZ = 140;

    var shadow = new BABYLON.ShadowGenerator(2048, dir);
    shadow.usePercentageCloserFiltering = true;
    if (BABYLON.ShadowGenerator.QUALITY_MEDIUM !== undefined) {
      shadow.filteringQuality = BABYLON.ShadowGenerator.QUALITY_MEDIUM;
    }
    shadow.bias = 0.004;
    shadow.normalBias = 0.02;
    if (TOON && shadow.setDarkness) shadow.setDarkness(0.45);

    /* ---------------- 后处---------------- */
    var pipeline = new BABYLON.DefaultRenderingPipeline('pipeline', true, scene, [camera]);
    pipeline.samples = 4;
    pipeline.fxaaEnabled = true;
    pipeline.bloomEnabled = !TOON;
    pipeline.bloomThreshold = 1.0;
    pipeline.bloomWeight = 0.26;
    pipeline.bloomKernel = 32;
    pipeline.bloomScale = 0.5;
    pipeline.imageProcessingEnabled = true;
    pipeline.imageProcessing.toneMappingEnabled = false;
    pipeline.imageProcessing.exposure = TOON ? 1.02 : 0.96;
    pipeline.imageProcessing.contrast = TOON ? 1.10 : 1.14;

    var glow = new BABYLON.GlowLayer('glow', scene, { mainTextureFixedSize: 1024, blurKernelSize: 24 });
    glow.intensity = TOON ? 0.06 : 0.34;

    FX.init(scene);

    /* ---------------- 地面 ---------------- */
    var groundMat = new BABYLON.StandardMaterial('groundMat', scene);
    groundMat.diffuseTexture = makeGroundTexture(scene, TOON);
    if (TOON) {
      groundMat.diffuseColor = new C3(0.86, 0.90, 0.82);
      groundMat.emissiveColor = C3.Black();
      groundMat.specularColor = C3.Black();
      groundMat.ambientColor = new C3(0.38, 0.38, 0.38);
    } else {
      groundMat.diffuseColor = new C3(TH0.ground[0], TH0.ground[1], TH0.ground[2]);
      groundMat.emissiveColor = new C3(TH0.clear[0] + 0.004, TH0.clear[1] + 0.006, TH0.clear[2] + 0.010);
      groundMat.specularColor = new C3(0.03, 0.05, 0.09);
      groundMat.specularPower = 48;
    }

    var ground = BABYLON.MeshBuilder.CreateGround('ground', {
      width: C.mapHalf * 2, height: C.mapHalf * 2, subdivisions: 1
    }, scene);
    ground.position.y = -0.01;
    ground.material = groundMat;
    ground.receiveShadows = true;
    ground.isPickable = true;

    // 地台侧边 + 发光边框
    var slabMat = new BABYLON.StandardMaterial('slabMat', scene);
    if (TOON) {
      slabMat.diffuseColor = new C3(0.86, 0.78, 0.66);
      slabMat.emissiveColor = C3.Black();
      slabMat.specularColor = C3.Black();
    } else {
      slabMat.diffuseColor = new C3(0.03, 0.045, 0.07);
      slabMat.emissiveColor = new C3(0.01, 0.02, 0.035);
      slabMat.specularColor = C3.Black();
    }
    var slab = BABYLON.MeshBuilder.CreateBox('slab', {
      width: C.mapHalf * 2 + 1.2, height: 1.4, depth: C.mapHalf * 2 + 1.2
    }, scene);
    slab.position.y = -0.72;
    slab.material = slabMat;
    slab.isPickable = false;

    var frameMat = new BABYLON.StandardMaterial('frameMat', scene);
    frameMat.disableLighting = true;
    frameMat.diffuseColor = C3.Black();
    if (TOON) {
      frameMat.emissiveColor = new C3(0.12, 0.19, 0.11);   // 卡通：深绿木边，不用霓虹描边
    } else {
      frameMat.emissiveColor = new C3(TH0.frame[0], TH0.frame[1], TH0.frame[2]);
    }
    frameMat.specularColor = C3.Black();
    for (var f = 0; f < 4; f++) {
      var horiz = f < 2;
      var bar = BABYLON.MeshBuilder.CreateBox('frame', {
        width: horiz ? C.mapHalf * 2 + 0.6 : 0.18,
        height: 0.16,
        depth: horiz ? 0.18 : C.mapHalf * 2 + 0.6
      }, scene);
      bar.position.set(
        horiz ? 0 : (f === 2 ? -C.mapHalf - 0.3 : C.mapHalf + 0.3),
        0.02,
        horiz ? (f === 0 ? -C.mapHalf - 0.3 : C.mapHalf + 0.3) : 0
      );
      bar.material = frameMat;
      bar.isPickable = false;
    }

    /* ---------------- 路径 / 基地 / 平台 ---------------- */
    var pts = C.path.map(function (p) { return new V3(p.x, 0, p.z); });
    var built = buildSegments(pts);
    var pathSegments = built.segs;
    var pathTotal = built.total;

    var pathVisual = buildPath(scene, pts, pathSegments);
    var base = buildBase(scene, pts[pts.length - 1]);
    var plots = buildPlots(scene, pathSegments, pts[pts.length - 1]);
    // 卡通场景点缀：低模树 / 石头 / 灌木 / 云（只装饰，不参与拾取）
    var props = TOON ? buildProps(scene, pathSegments, plots, pts[pts.length - 1], shadow) : null;

    /* ---------------- 建造前的射程预---------------- */
    var pvRingMat = new BABYLON.StandardMaterial('pvRingMat', scene);
    pvRingMat.disableLighting = true;
    pvRingMat.diffuseColor = C3.Black();
    pvRingMat.emissiveColor = new C3(0.25, 0.9, 0.8);
    pvRingMat.specularColor = C3.Black();
    pvRingMat.alpha = 0.55;
    pvRingMat.backFaceCulling = false;

    var pvRing = BABYLON.MeshBuilder.CreateTorus('pvRing', {
      diameter: 2, thickness: 0.018, tessellation: 96
    }, scene);
    pvRing.material = pvRingMat;
    pvRing.isPickable = false;
    pvRing.isVisible = false;

    var pvDiscMat = new BABYLON.StandardMaterial('pvDiscMat', scene);
    pvDiscMat.disableLighting = true;
    pvDiscMat.diffuseColor = C3.Black();
    pvDiscMat.emissiveColor = new C3(0.1, 0.4, 0.35);
    pvDiscMat.specularColor = C3.Black();
    pvDiscMat.alpha = 0.09;
    pvDiscMat.backFaceCulling = false;

    var pvDisc = BABYLON.MeshBuilder.CreateCylinder('pvDisc', {
      height: 0.01, diameter: 2, tessellation: 64
    }, scene);
    pvDisc.material = pvDiscMat;
    pvDisc.isPickable = false;
    pvDisc.isVisible = false;

    kindShadowCasters(scene, shadow);

    // 卡通描边：静态道具一次性打上黑边（地面/台面/特效不进描边
    if (TOON) {
      var noOutline = { ground: 1, slab: 1 };
      var outlineW = {
        plotDisc: 0.07, plotRing: 0, plotStud: 0.03,
        basePad: 0.07, baseCore: 0.06, baseBar: 0.05, baseRingA: 0, baseRingB: 0,
        portal: 0.06
      };
      scene.meshes.forEach(function (m) {
        if (noOutline[m.name]) return;
        var w = outlineW[m.name];
        if (!w) return;
        if (!m.getTotalVertices || m.getTotalVertices() === 0) return;
        m.renderOutline = true;
        m.outlineWidth = w;
        m.outlineColor = new C3(0.06, 0.08, 0.06);
      });
    }

    /* ---------------- 环境浮尘 ---------------- */
    var dust = new BABYLON.ParticleSystem('dust', 260, scene);
    dust.particleTexture = FX.ptex;
    dust.emitter = new V3(0, 8, 0);
    dust.minEmitBox = new V3(-C.mapHalf, -8, -C.mapHalf);
    dust.maxEmitBox = new V3(C.mapHalf, 8, C.mapHalf);
    dust.color1 = new C4(0.35, 0.75, 1.0, 0.45);
    dust.color2 = new C4(0.6, 0.4, 1.0, 0.35);
    dust.colorDead = new C4(0.1, 0.2, 0.4, 0);
    dust.minSize = 0.035;
    dust.maxSize = 0.13;
    dust.minLifeTime = 5;
    dust.maxLifeTime = 11;
    dust.emitRate = 22;
    dust.blendMode = BABYLON.ParticleSystem.BLENDMODE_ADD;
    dust.direction1 = new V3(-0.15, 0.05, -0.15);
    dust.direction2 = new V3(0.15, 0.35, 0.15);
    dust.minEmitPower = 0.05;
    dust.maxEmitPower = 0.3;
    dust.gravity = new V3(0, 0.06, 0);
    dust.updateSpeed = 0.016;
    dust.start();

    /* ---------------- 世界对象 ---------------- */
    var time = 0;
    var world = {
      engine: engine,
      scene: scene,
      camera: camera,
      shadow: shadow,
      glow: glow,
      pipeline: pipeline,
      hemi: hemi,
      sun: dir,
      ground: ground,
      plots: plots,
      base: base,
      pathSegments: pathSegments,
      pathPoints: pts,
      pathTotal: pathTotal,
      pathVisual: pathVisual,
      props: props,
      dust: dust,
      setPlotMode: setPlotMode,

      // 建造前的射程预览：把半透明圆圈套在悬停平台
      previewRange: function (pos, range, hex) {
        var c = C3.FromHexString(hex);
        pvRingMat.emissiveColor = c.scale(0.9);
        pvDiscMat.emissiveColor = c.scale(0.45);
        pvRing.position.set(pos.x, 0.15, pos.z);
        pvRing.scaling.set(range, 1, range);
        pvDisc.position.set(pos.x, 0.13, pos.z);
        pvDisc.scaling.set(range, 1, range);
        pvRing.isVisible = true;
        pvDisc.isVisible = true;
      },

      hidePreview: function () {
        pvRing.isVisible = false;
        pvDisc.isVisible = false;
      },

      updateAmbient: function (dt) {
        time += dt;
        // 平台生长动画
        for (var i = 0; i < plots.length; i++) {
          var p = plots[i];
          if (p.grow < 1) {
            p.growDelay -= dt;
            if (p.growDelay <= 0) {
              p.grow = Math.min(1, p.grow + dt * 3.2);
              var e = 1 - Math.pow(1 - p.grow, 3);
              var s = 0.001 + e * 0.999;
              p.root.scaling.setAll(s);
            }
          }
        }
        base.ringA.rotation.y += dt * 0.7;
        base.ringB.rotation.y -= dt * 1.1;
        base.core.position.y = 2.5 + Math.sin(time * 1.8) * 0.12;
        base.core.scaling.setAll(1 + Math.sin(time * 2.6) * 0.03);
        pathVisual.portalMat.alpha = 0.65 + Math.sin(time * 3.2) * 0.25;

        // 云慢慢绕场飘，让静态沙盘有一点呼吸感
        if (props && props.drift) {
          for (var ci = 0; ci < props.drift.length; ci++) {
            var cd = props.drift[ci];
            var ca = cd.base + time * cd.speed;
            cd.node.position.x = Math.cos(ca) * cd.rad;
            cd.node.position.z = Math.sin(ca) * cd.rad;
            cd.node.position.y = cd.y + Math.sin(time * 0.6 + ci) * 0.35;
          }
        }

        // 受击闪红 / 修护闪绿
        if (base.heal > 0) {
          base.heal = Math.max(0, base.heal - dt * 1.6);
          var hk = base.heal;
          base.coreMat.emissiveColor = new C3(
            0.14 + (0.30 - 0.14) * hk,
            0.55 + (1.00 - 0.55) * hk,
            0.72 * (1 - hk) + 0.42 * hk
          );
          base.light.diffuse = new C3(0.3 + 0.2 * hk, 0.9 + 0.1 * hk, 1.0 - 0.45 * hk);
          base.light.intensity = 0.8 + hk * 2.4;
        } else if (base.flash > 0) {
          base.flash = Math.max(0, base.flash - dt * 2.2);
          var k = base.flash;
          base.coreMat.emissiveColor = new C3(
            0.14 + (1.0 - 0.14) * k,
            0.55 * (1 - k) + 0.10 * k,
            0.72 * (1 - k) + 0.18 * k
          );
          base.light.diffuse = new C3(0.3 + 0.7 * k, 0.9 * (1 - k), 1.0 * (1 - k) + 0.3 * k);
          base.light.intensity = 0.8 + k * 2.0;
        } else {
          base.coreMat.emissiveColor.copyFrom(base.baseEmissive);
          base.light.diffuse.set(0.3, 0.9, 1.0);
          base.light.intensity = 0.8;
        }
      },

      shakeBase: function () {
        base.flash = 1;
        base.heal = 0;
      },

      healBase: function () {
        base.heal = 1;
        base.flash = 0;
      }
    };

    return world;
  };

  // 让主要静态物体投射阴
  function kindShadowCasters(scene, shadow) {
    var skip = { pathGroup: 1, pathSeg: 1, pathEdge: 1, pathJoint: 1, baseBeam: 1, frame: 1, portal: 1, dash: 1 };
    scene.meshes.forEach(function (m) {
      if (skip[m.name]) return;
      if (m.name.indexOf('plot') === 0) return;
      if (m.name === 'ground' || m.name === 'slab') return;
      if (m.getTotalVertices() > 0) shadow.addShadowCaster(m);
    });
  }

})(window.TD);

