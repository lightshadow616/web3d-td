/* =========================================================================
 * NEON TD — 实体层
 * Enemy  : 沿路径寻路、血条（DynamicTexture 绘制）、减速、受击闪白
 * Tower  : 建造/升级/出售、自动索敌、开火表现
 * Projectile : 追踪弹
 * ========================================================================= */
(function (TD) {
  'use strict';

  var V3 = BABYLON.Vector3;
  var C3 = BABYLON.Color3;

  var uid = 1;

  function emat(scene, hex, opts) {
    opts = opts || {};
    var toon = TD.CONFIG.style === 'toon';
    var m = new BABYLON.StandardMaterial('em' + (uid++), scene);
    var c = C3.FromHexString(hex);
    if (toon) {
      m.diffuseColor = c.scale(opts.diffuse != null ? Math.min(1, opts.diffuse * 2.4) : 0.95);
      m.emissiveColor = c.scale((opts.emissive != null ? opts.emissive : 0.85) * 0.45);
      m.specularColor = C3.Black();
    } else {
      m.diffuseColor = c.scale(opts.diffuse != null ? opts.diffuse : 0.32);
      m.emissiveColor = c.scale(opts.emissive != null ? opts.emissive : 0.85);
      m.specularColor = new C3(0.65, 0.75, 0.9).scale(opts.spec != null ? opts.spec : 0.35);
      m.specularPower = 120;
    }
    if (opts.alpha != null) m.alpha = opts.alpha;
    if (opts.unlit) m.disableLighting = true;
    if (opts.backFace === false) m.backFaceCulling = false;
    return m;
  }
  TD.emat = emat;

  function roundRect(ctx, x, y, w, h, r) {
    if (w < 0) w = 0;
    r = Math.min(r, h / 2, w / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  /* ============================== 敌人 ============================== */
  TD.Enemy = function Enemy(game, type, wave) {
    this.id = uid++;
    this.game = game;
    this.scene = game.scene;
    this.type = type;
    this.def = TD.ENEMIES[type];
    this.wave = wave;

    this.maxHp = Math.round(this.def.hp * TD.hpMul(wave) * (TD.CONFIG.hpBase || 1));
    this.hp = this.maxHp;
    this.baseSpeed = this.def.speed * (1 + 0.034 * (wave - 1)) * (TD.CONFIG.speedBase || 1);
    this.goldValue = Math.max(1, Math.round(this.def.gold * (1 + 0.03 * (wave - 1))));
    this.armor = this.def.armor || 0;
    this.reachDamage = this.def.damage;

    this.slowFactor = 1;
    this.slowTimer = 0;
    this.flash = 0;
    this.barDirty = false;

    this.dead = false;
    this.segIndex = 0;
    this.segT = 0;
    this.progress = 0;
    this.facing = 0;
    this.pos = new V3();

    this.build();
    this.updateTransform();
  };

  TD.Enemy.prototype.build = function () {
    var scene = this.scene;
    var def = this.def;
    var size = def.size;

    this.root = new BABYLON.TransformNode('enemy' + this.id, scene);
    this.bodyMat = emat(scene, def.color, { diffuse: 0.28, emissive: 0.65 });
    var accentMat = emat(scene, def.color, { diffuse: 0.1, emissive: 1.1, unlit: true });

    var self = this;
    function attach(mesh, y, mat) {
      mesh.parent = self.root;
      mesh.isPickable = false;
      mesh.material = mat || self.bodyMat;
      mesh.position.y = y || 0;
      return mesh;
    }

    if (def.shape === 'capsule') {
      var body = BABYLON.MeshBuilder.CreateCapsule('eBody', {
        height: 2.0 * size, radius: 0.42 * size, tessellation: 14, capSubdivisions: 4
      }, scene);
      attach(body, size * 1.0);
      var visor = BABYLON.MeshBuilder.CreateTorus('eVisor', {
        diameter: 0.9 * size, thickness: 0.07 * size, tessellation: 24
      }, scene);
      attach(visor, size * 1.42, accentMat);
      visor.rotation.x = Math.PI / 2;
      this.body = body;
    } else if (def.shape === 'box') {
      var hull = BABYLON.MeshBuilder.CreateBox('eHull', {
        width: 1.5 * size, height: 0.9 * size, depth: 1.9 * size
      }, scene);
      attach(hull, 0.72 * size);
      for (var s = -1; s <= 1; s += 2) {
        var tread = BABYLON.MeshBuilder.CreateCylinder('eTread', {
          height: 0.4 * size, diameter: 0.62 * size, tessellation: 10
        }, scene);
        tread.rotation.z = Math.PI / 2;
        tread.position.x = s * 0.86 * size;
        attach(tread, 0.36 * size);
      }
      var turret = BABYLON.MeshBuilder.CreateBox('eTurret', {
        width: 0.7 * size, height: 0.5 * size, depth: 0.9 * size
      }, scene);
      attach(turret, 1.35 * size);
      this.body = hull;
    } else if (def.shape === 'sphere') {
      var orb = BABYLON.MeshBuilder.CreateSphere('eOrb', { diameter: 1.15 * size, segments: 16 }, scene);
      attach(orb, 0);
      var halo = BABYLON.MeshBuilder.CreateTorus('eHalo', {
        diameter: 1.7 * size, thickness: 0.06 * size, tessellation: 32
      }, scene);
      attach(halo, 0, accentMat);
      this.spinner = halo;
      this.body = orb;
    } else if (def.shape === 'octa') {
      var octa = BABYLON.MeshBuilder.CreatePolyhedron('eOcta', { type: 1, size: 1.05 * size }, scene);
      attach(octa, 0);
      this.body = octa;
      this.spinner = octa;
    } else { // boss
      var shell = BABYLON.MeshBuilder.CreateSphere('eShell', { diameter: 2.0 * size, segments: 24 }, scene);
      attach(shell, 1.0 * size);
      for (var r = 0; r < 2; r++) {
        var ring = BABYLON.MeshBuilder.CreateTorus('eRing', {
          diameter: (2.3 + r * 0.5) * size, thickness: 0.09 * size, tessellation: 48
        }, scene);
        ring.rotation.x = r === 0 ? 0.4 : -0.7;
        attach(ring, 1.0 * size, accentMat);
      }
      var spikeMat = emat(scene, '#ff6a78', { diffuse: 0.2, emissive: 1.3 });
      for (var k = 0; k < 6; k++) {
        var ang = k * Math.PI / 3;
        var spike = BABYLON.MeshBuilder.CreateCylinder('eSpike', {
          height: 0.9 * size, diameterTop: 0, diameterBottom: 0.28 * size, tessellation: 4
        }, scene);
        spike.position.set(Math.cos(ang) * 1.05 * size, 1.1 * size, Math.sin(ang) * 1.05 * size);
        attach(spike, 0, spikeMat);
      }
      this.body = shell;
    }

    /* ---- 卡通风格：给每种敌人加一套"一眼认得出"的剪影细节 ---- */
    if (TD.CONFIG.style === 'toon') this.buildToonDetails(size, accentMat);

    TD.outlineTree(this.root, TD.CONFIG.style === 'toon' ? 0.05 : 0.035);
    this.buildBar();
  };

  TD.Enemy.prototype.buildToonDetails = function (size, accentMat) {
    var scene = this.scene;
    var s = size;
    var self = this;
    var t = this.type;

    function put(mesh, x, y, z, mat) {
      mesh.parent = self.root;
      mesh.position.set(x, y, z);
      mesh.isPickable = false;
      if (mat) mesh.material = mat;
      return mesh;
    }

    var whiteMat = new BABYLON.StandardMaterial('eyeWhite' + this.id, scene);
    whiteMat.diffuseColor = new C3(1, 1, 1);
    whiteMat.emissiveColor = new C3(0.92, 0.92, 0.92);
    whiteMat.specularColor = C3.Black();

    var pupilMat = new BABYLON.StandardMaterial('pupilMat' + this.id, scene);
    pupilMat.diffuseColor = new C3(0.06, 0.07, 0.09);
    pupilMat.emissiveColor = new C3(0.02, 0.02, 0.03);
    pupilMat.specularColor = C3.Black();

    // 一对卡通眼：白球 + 黑瞳，朝 +Z（前进方向）
    function eyes(y, z, spread, dia) {
      for (var e = -1; e <= 1; e += 2) {
        var ball = BABYLON.MeshBuilder.CreateSphere('eyeBall', { diameter: dia, segments: 10 }, scene);
        put(ball, e * spread, y, z, whiteMat);
        var lp = BABYLON.MeshBuilder.CreateSphere('pupil', { diameter: dia * 0.55, segments: 8 }, scene);
        put(lp, e * spread, y, z + dia * 0.34, pupilMat);
      }
    }

    if (t === 'grunt') {
      eyes(1.18 * s, 0.40 * s, 0.17 * s, 0.21 * s);
      // 小短手，一眼看出是"行走单位"
      for (var a = -1; a <= 1; a += 2) {
        var arm = BABYLON.MeshBuilder.CreateCapsule('eArm', {
          height: 0.5 * s, radius: 0.09 * s, tessellation: 8, capSubdivisions: 2
        }, scene);
        put(arm, a * 0.44 * s, 1.05 * s, 0);
        arm.rotation.z = a * 0.5;
        arm.material = this.bodyMat;
      }
    } else if (t === 'runner') {
      // 后掠双翼 + 单眼，速度感
      for (var w = -1; w <= 1; w += 2) {
        var wing = BABYLON.MeshBuilder.CreateBox('eFin', {
          width: 0.5 * s, height: 0.07 * s, depth: 0.34 * s
        }, scene);
        put(wing, w * 0.55 * s, 0.05 * s, -0.12 * s, accentMat);
        wing.rotation.y = w * 0.5;
        wing.rotation.z = w * 0.15;
      }
      var eye = BABYLON.MeshBuilder.CreateSphere('eyeBall', { diameter: 0.26 * s, segments: 10 }, scene);
      put(eye, 0, 0.1 * s, 0.42 * s, whiteMat);
      var eyeP = BABYLON.MeshBuilder.CreateSphere('pupil', { diameter: 0.13 * s, segments: 8 }, scene);
      put(eyeP, 0, 0.1 * s, 0.53 * s, pupilMat);
    } else if (t === 'tank') {
      // 前铲 + 双前照灯：重装的"推土机"剪影
      var plow = BABYLON.MeshBuilder.CreateBox('ePlow', {
        width: 1.7 * s, height: 0.5 * s, depth: 0.24 * s
      }, scene);
      put(plow, 0, 0.42 * s, 1.02 * s);
      plow.rotation.x = -0.42;
      plow.material = accentMat;
      for (var l = -1; l <= 1; l += 2) {
        var lamp = BABYLON.MeshBuilder.CreateCylinder('eLamp', {
          height: 0.1 * s, diameter: 0.26 * s, tessellation: 12
        }, scene);
        put(lamp, l * 0.42 * s, 1.0 * s, 0.92 * s, whiteMat);
        lamp.rotation.x = Math.PI / 2;
      }
    } else if (t === 'flyer') {
      // 两片机翼 + 顶部旋翼（旋翼在 updateTransform 里转）
      for (var g = -1; g <= 1; g += 2) {
        var blade = BABYLON.MeshBuilder.CreateBox('eWing', {
          width: 0.9 * s, height: 0.06 * s, depth: 0.26 * s
        }, scene);
        put(blade, g * 0.68 * s, 0.05 * s, 0, accentMat);
        blade.rotation.z = g * 0.1;
      }
      this.rotor = BABYLON.MeshBuilder.CreateBox('eRotor', {
        width: 1.5 * s, height: 0.04 * s, depth: 0.16 * s
      }, scene);
      put(this.rotor, 0, 0.62 * s, 0, accentMat);
      var mast = BABYLON.MeshBuilder.CreateCylinder('eMast', {
        height: 0.3 * s, diameter: 0.09 * s, tessellation: 8
      }, scene);
      put(mast, 0, 0.48 * s, 0);
      mast.material = this.bodyMat;
    } else {
      // BOSS：两只大眼 + 尖角王冠
      eyes(1.15 * s, 1.02 * s, 0.36 * s, 0.42 * s);
      for (var c = -1; c <= 1; c += 2) {
        var horn = BABYLON.MeshBuilder.CreateCylinder('eHorn', {
          height: 0.8 * s, diameterTop: 0, diameterBottom: 0.26 * s, tessellation: 5
        }, scene);
        put(horn, c * 0.62 * s, 1.86 * s, 0.2 * s, accentMat);
        horn.rotation.z = c * 0.42;
      }
    }
  };

  TD.Enemy.prototype.buildBar = function () {
    var scene = this.scene;
    this.barW = 128;
    this.barH = 24;

    this.barTex = new BABYLON.DynamicTexture('barTex' + this.id, { width: this.barW, height: this.barH }, scene, false);
    this.barTex.hasAlpha = true;

    var bmat = new BABYLON.StandardMaterial('barMat' + this.id, scene);
    bmat.diffuseTexture = this.barTex;
    bmat.emissiveTexture = this.barTex;
    bmat.diffuseColor = new C3(1, 1, 1);
    bmat.emissiveColor = new C3(1, 1, 1);
    bmat.specularColor = C3.Black();
    bmat.disableLighting = true;
    bmat.useAlphaFromDiffuseTexture = true;
    bmat.backFaceCulling = false;
    this.barMat = bmat;

    var w = Math.max(1.3, 1.9 * this.def.size * 0.62);
    this.bar = BABYLON.MeshBuilder.CreatePlane('bar' + this.id, { width: w, height: 0.24 }, scene);
    this.bar.material = bmat;
    this.bar.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
    this.bar.isPickable = false;
    this.bar.renderingGroupId = 1;

    this.drawBar();
  };

  TD.Enemy.prototype.drawBar = function () {
    if (!this.barTex) return;
    var ctx = this.barTex.getContext();
    var w = this.barW, h = this.barH;
    ctx.clearRect(0, 0, w, h);

    // 底板 + 描边
    roundRect(ctx, 1.5, 1.5, w - 3, h - 3, 6);
    ctx.fillStyle = 'rgba(2,5,10,0.86)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(150,205,245,0.42)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    var ratio = Math.max(0, Math.min(1, this.hp / this.maxHp));
    var color = ratio > 0.6 ? '#3ef2a4' : (ratio > 0.3 ? '#ffd166' : '#ff5566');
    if (ratio > 0.001) {
      ctx.fillStyle = color;
      roundRect(ctx, 4, 5, (w - 8) * ratio, h - 10, 3);
      ctx.fill();
    }

    if (this.type === 'boss') {
      ctx.strokeStyle = 'rgba(255,90,110,0.9)';
      ctx.lineWidth = 2;
      roundRect(ctx, 1.5, 1.5, w - 3, h - 3, 6);
      ctx.stroke();
    }

    this.barTex.update(false);
    this.barDirty = false;
  };

  TD.Enemy.prototype.updateTransform = function () {
    var segs = this.game.world.pathSegments;
    var px, pz;

    if (this.segIndex >= segs.length) {
      var last = segs[segs.length - 1].end;
      px = last.x; pz = last.z;
    } else {
      var s = segs[this.segIndex];
      px = s.start.x + s.dir.x * this.segT;
      pz = s.start.z + s.dir.z * this.segT;
      this.facing = Math.atan2(s.dir.x, s.dir.z);
    }

    var hover = 0;
    if (this.def.flying) {
      hover = 2.1 + Math.sin(this.game.time * 2.4 + this.id) * 0.22;
    }

    this.pos.set(px, hover, pz);
    this.root.position.copyFrom(this.pos);
    this.root.rotation.y = this.facing;

    if (this.spinner) this.spinner.rotation.y += 0.08;
    if (this.rotor) this.rotor.rotation.y += 0.55;

    if (this.bar) {
      this.bar.position.set(px, hover + this.def.barY, pz);
    }
  };

  TD.Enemy.prototype.update = function (dt) {
    if (this.dead) return;

    if (this.slowTimer > 0) {
      this.slowTimer -= dt;
      if (this.slowTimer <= 0) this.slowFactor = 1;
    }

    if (this.flash > 0) {
      this.flash -= dt;
      var k = Math.max(0, this.flash) / 0.1;
      this.bodyMat.emissiveColor = TD.hexToColor3(this.def.color).scale(0.65 + k * 1.6);
      if (this.flash <= 0) this.bodyMat.emissiveColor = TD.hexToColor3(this.def.color).scale(0.65);
    }

    if (this.barDirty) this.drawBar();

    var segs = this.game.world.pathSegments;
    var remain = this.baseSpeed * this.slowFactor * dt;

    while (remain > 0 && this.segIndex < segs.length) {
      var s = segs[this.segIndex];
      var left = s.length - this.segT;
      if (remain < left) {
        this.segT += remain;
        remain = 0;
      } else {
        remain -= left;
        this.segIndex++;
        this.segT = 0;
      }
    }

    this.updateTransform();

    if (this.segIndex >= segs.length) {
      this.progress = this.game.world.pathTotal;
      this.leak();
      return;
    }
    this.progress = segs[this.segIndex].cum + this.segT;
  };

  TD.Enemy.prototype.takeDamage = function (amount, opts) {
    if (this.dead) return;
    opts = opts || {};
    var real = amount * (1 - this.armor);
    this.hp -= real;
    this.flash = 0.1;
    this.barDirty = true;

    if (opts.slow && opts.slow < 1) {
      this.slowFactor = Math.min(this.slowFactor, opts.slow);
      this.slowTimer = Math.max(this.slowTimer, opts.slowDuration || 2);
    }

    if (this.hp <= 0) {
      this.die();
    }
  };

  TD.Enemy.prototype.die = function () {
    if (this.dead) return;
    this.dead = true;
    var p = this.pos.clone();
    p.y += this.def.flying ? 0 : this.def.size * 0.8;
    TD.fx.explode(p, this.def.color, {
      count: 14 + Math.round(this.def.size * 10),
      size: 0.35 + this.def.size * 0.2,
      power: 5 + this.def.size * 2
    });
    this.game.onEnemyKilled(this);
    this.dispose();
  };

  TD.Enemy.prototype.leak = function () {
    if (this.dead) return;
    this.dead = true;
    this.game.onEnemyLeak(this);
    this.dispose();
  };

  TD.Enemy.prototype.dispose = function () {
    if (this.bar) { this.bar.dispose(); this.bar = null; }
    if (this.barMat) { this.barMat.dispose(); this.barMat = null; }
    if (this.barTex) { this.barTex.dispose(); this.barTex = null; }
    if (this.root) { this.root.dispose(false, true); this.root = null; }
  };

  /* ============================== 炮塔 ============================== */
  TD.Tower = function Tower(game, type, plot) {
    this.id = uid++;
    this.game = game;
    this.scene = game.scene;
    this.type = type;
    this.def = TD.TOWERS[type];
    this.plot = plot;
    this.level = 1;
    this.spent = this.def.cost;
    this.cooldown = 0.2;
    this.targetAngle = 0;
    this.dead = false;
    this.fireCount = 0;
    this.root = null;
    this.rebuild();
  };

  Object.defineProperty(TD.Tower.prototype, 'stats', {
    get: function () { return this.def.levels[this.level - 1]; }
  });
  Object.defineProperty(TD.Tower.prototype, 'range', {
    get: function () { return this.stats.range; }
  });

  TD.Tower.prototype.upgradeCost = function () {
    if (this.level >= this.def.levels.length) return 0;
    return Math.round(this.def.cost * (0.9 + this.level * 0.55));
  };

  TD.Tower.prototype.sellValue = function () {
    return Math.round(this.spent * 0.6);
  };

  TD.Tower.prototype.rebuild = function () {
    if (this.root) this.root.dispose(false, true);

    var scene = this.scene;
    var level = this.level;
    var accent = this.def.color;

    this.root = new BABYLON.TransformNode('tower' + this.id, scene);
    this.root.position.copyFrom(this.plot.position);
    this.root.metadata = { kind: 'tower', tower: this };
    this.turret = null;
    this.spin = null;

    var self = this;
    function mk(mesh, mat, y) {
      mesh.parent = self.root;
      mesh.position.y = y || 0;
      mesh.material = mat;
      mesh.isPickable = true;
      try { self.game.world.shadow.addShadowCaster(mesh); } catch (e) {}
      return mesh;
    }

    // 卡通模式：塔身用奶油白/浅灰，靠高饱和配色的炮口与黑描边出形
    var bodyHex = TD.CONFIG.style === 'toon' ? '#efe4cf' : '#3b4a60';
    var baseMat = emat(scene, bodyHex, { diffuse: 0.42, emissive: 0.08, spec: 0.22 });
    var TOONT = TD.CONFIG.style === 'toon';
    var accentMat = emat(scene, accent, TOONT
      ? { diffuse: 0.78, emissive: 0.16, spec: 0.12 }      // 卡通：颜色像刷的漆，不再发光
      : { diffuse: 0.22, emissive: 0.9, spec: 0.4 });
    var accentDim = emat(scene, accent, TOONT
      ? { diffuse: 0.60, emissive: 0.10, spec: 0.08 }
      : { diffuse: 0.18, emissive: 0.55, spec: 0.3 });

    // 底座
    var foot = BABYLON.MeshBuilder.CreateCylinder('tFoot', {
      height: 0.5, diameterTop: 2.35, diameterBottom: 2.75, tessellation: 8
    }, scene);
    foot.rotation.y = Math.PI / 8;
    mk(foot, baseMat, 0.25);

    var collar = BABYLON.MeshBuilder.CreateCylinder('tCollar', {
      height: 0.18, diameter: 1.7, tessellation: 24
    }, scene);
    mk(collar, accentDim, 0.56);

    // 等级光环
    var ringColor = level === 1 ? '#2ee6a0' : (level === 2 ? '#4da6ff' : (level === 3 ? '#ffd166' : '#ff8a4d'));
    var ringMat = emat(scene, ringColor, { diffuse: 0.15, emissive: 1.1, unlit: true });
    var lvRing = BABYLON.MeshBuilder.CreateTorus('tLvRing', {
      diameter: 2.5, thickness: 0.06, tessellation: 48
    }, scene);
    mk(lvRing, ringMat, 0.62);
    this.lvRingMat = ringMat;

    // 射程指示环（仅选中时显示）
    var rangeMat = emat(scene, accent, {
      diffuse: 0.05, emissive: 0.55, unlit: true, alpha: 0.55, backFace: false
    });
    var rangeRing = BABYLON.MeshBuilder.CreateTorus('tRange', {
      diameter: 2, thickness: 0.012, tessellation: 96
    }, scene);
    rangeRing.parent = this.root;
    rangeRing.position.y = 0.09;
    rangeRing.scaling.set(this.stats.range, 1, this.stats.range);
    rangeRing.material = rangeMat;
    rangeRing.isPickable = false;
    rangeRing.isVisible = false;
    this.rangeRing = rangeRing;

    // 等级小灯
    for (var i = 0; i < level; i++) {
      var pip = BABYLON.MeshBuilder.CreateSphere('tPip', { diameter: 0.16, segments: 8 }, scene);
      var a = -0.6 + i * 0.6;
      pip.position.set(Math.sin(a) * 2.1, 0.42, Math.cos(a) * 2.1);
      pip.parent = this.root;
      pip.isPickable = false;
      pip.material = ringMat;
    }

    if (this.type === 'cannon') {
      var body = BABYLON.MeshBuilder.CreateCylinder('tBody', {
        height: 1.15, diameterTop: 1.25, diameterBottom: 1.55, tessellation: 12
      }, scene);
      mk(body, baseMat, 1.05);

      this.turret = new BABYLON.TransformNode('tTurret', scene);
      this.turret.parent = this.root;
      this.turret.position.y = 1.62;

      var head = BABYLON.MeshBuilder.CreateBox('tHead', {
        width: 1.25, height: 0.66, depth: 1.35
      }, scene);
      head.parent = this.turret;
      head.position.z = 0.12;
      head.material = baseMat;
      head.isPickable = true;
      try { this.game.world.shadow.addShadowCaster(head); } catch (e) {}

      var cap = BABYLON.MeshBuilder.CreateBox('tCap', {
        width: 0.75, height: 0.12, depth: 0.9
      }, scene);
      cap.parent = this.turret;
      cap.position.set(0, 0.36, 0.05);
      cap.material = accentMat;
      cap.isPickable = false;

      var barrels = level === 1 ? 1 : (level === 2 ? 2 : 3);
      for (var b = 0; b < barrels; b++) {
        var off = (b - (barrels - 1) / 2) * 0.36;
        var barrel = BABYLON.MeshBuilder.CreateCylinder('tBarrel', {
          height: 1.7, diameter: 0.22, tessellation: 10
        }, scene);
        barrel.parent = this.turret;
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(off, 0.02, 0.98);
        barrel.material = accentDim;
        barrel.isPickable = false;
      }
    } else if (this.type === 'frost') {
      var pillar = BABYLON.MeshBuilder.CreateCylinder('tPillar', {
        height: 1.5, diameterTop: 0.42, diameterBottom: 0.95, tessellation: 12
      }, scene);
      mk(pillar, baseMat, 1.28);

      this.spin = new BABYLON.TransformNode('tSpin', scene);
      this.spin.parent = this.root;
      this.spin.position.y = 2.45;

      var crystal = BABYLON.MeshBuilder.CreatePolyhedron('tCrystal', { type: 1, size: 0.62 }, scene);
      crystal.parent = this.spin;
      crystal.material = accentMat;
      crystal.isPickable = true;
      try { this.game.world.shadow.addShadowCaster(crystal); } catch (e) {}

      var halo = BABYLON.MeshBuilder.CreateTorus('tHalo', {
        diameter: 1.7, thickness: 0.05, tessellation: 36
      }, scene);
      halo.parent = this.spin;
      halo.rotation.x = Math.PI / 2;
      halo.material = accentDim;
      halo.isPickable = false;

      var halo2 = BABYLON.MeshBuilder.CreateTorus('tHalo2', {
        diameter: 1.15, thickness: 0.04, tessellation: 36
      }, scene);
      halo2.parent = this.spin;
      halo2.rotation.z = Math.PI / 3;
      halo2.material = accentDim;
      halo2.isPickable = false;
    } else {
      // tesla
      var coil = BABYLON.MeshBuilder.CreateCylinder('tCoil', {
        height: 2.0, diameterTop: 0.34, diameterBottom: 0.8, tessellation: 12
      }, scene);
      mk(coil, baseMat, 1.5);

      var coilRings = level + 1;
      for (var r = 0; r < coilRings; r++) {
        var cr = BABYLON.MeshBuilder.CreateTorus('tCoilRing', {
          diameter: 0.82 - r * 0.1, thickness: 0.06, tessellation: 24
        }, scene);
        cr.position.y = 1.0 + r * 0.42;
        cr.parent = this.root;
        cr.material = accentMat;
        cr.isPickable = false;
      }

      var orb = BABYLON.MeshBuilder.CreateSphere('tOrb', { diameter: 0.68, segments: 16 }, scene);
      mk(orb, accentMat, 2.66);
      this.orb = orb;

      this.spin = new BABYLON.TransformNode('tSpin', scene);
      this.spin.parent = this.root;
      this.spin.position.y = 2.66;
      var orbit = BABYLON.MeshBuilder.CreateTorus('tOrbit', {
        diameter: 1.5, thickness: 0.045, tessellation: 32
      }, scene);
      orbit.parent = this.spin;
      orbit.rotation.x = 0.7;
      orbit.material = accentDim;
      orbit.isPickable = false;
    }

    TD.outlineTree(this.root, 0.04);
  };

  TD.Tower.prototype.upgrade = function () {
    if (this.level >= this.def.levels.length) return false;
    this.level++;
    this.rebuild();
    TD.fx.ring(this.plot.position, 0.4, 3.4, this.def.color, 0.55, { y: 0.4 });
    TD.fx.explode(new V3(this.plot.x, 1.6, this.plot.z), this.def.color, { count: 16, power: 5 });
    return true;
  };

  TD.Tower.prototype.findTarget = function () {
    var best = null;
    var bestProgress = -1;
    var r2 = this.range * this.range;
    var ox = this.root.position.x;
    var oz = this.root.position.z;
    var list = this.game.enemies;

    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (e.dead) continue;
      var dx = e.pos.x - ox;
      var dz = e.pos.z - oz;
      if (dx * dx + dz * dz > r2) continue;
      if (e.progress > bestProgress) {
        bestProgress = e.progress;
        best = e;
      }
    }
    return best;
  };

  TD.Tower.prototype.update = function (dt) {
    if (this.dead) return;
    var stats = this.stats;

    if (this.spin) this.spin.rotation.y += dt * 1.8;
    if (this.orb) this.orb.scaling.setAll(1 + Math.sin(this.game.time * 6) * 0.09);

    var target = this.type === 'frost' ? null : this.findTarget();
    this.target = target;

    if (target && this.turret) {
      this.targetAngle = Math.atan2(
        target.pos.x - this.root.position.x,
        target.pos.z - this.root.position.z
      );
      var d = this.targetAngle - this.turret.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.turret.rotation.y += d * Math.min(1, dt * 12);
    }

    this.cooldown -= dt;
    if (this.cooldown > 0) return;

    if (this.type === 'frost') {
      // 只有范围内真的有敌人才放脉冲，否则满屏空光环纯属视觉噪音
      if (this.fireFrost()) this.cooldown = stats.cooldown;
      else this.cooldown = 0.12;
    } else if (target) {
      if (this.type === 'cannon') this.fireCannon(target);
      else this.fireTesla(target);
      this.cooldown = stats.cooldown;
    } else {
      this.cooldown = 0.08;
    }
  };

  TD.Tower.prototype.muzzlePos = function (localZ) {
    var local = new V3(0, 0, localZ);
    if (this.turret) {
      return V3.TransformCoordinates(local, this.turret.getWorldMatrix());
    }
    return new V3(this.root.position.x, 1.7, this.root.position.z);
  };

  TD.Tower.prototype.fireCannon = function (target) {
    var stats = this.stats;
    var from = this.muzzlePos(1.75);
    this.game.projectiles.push(new TD.Projectile(this.game, from, target, {
      damage: stats.damage,
      speed: stats.projSpeed,
      color: this.def.color
    }));
    TD.fx.explode(from, this.def.color, { count: 5, size: 0.25, power: 3.5 });
    this.game.sfx('shoot');

    // 后坐力
    var turret = this.turret;
    if (turret) {
      var baseZ = 0;
      TD.fx.tween(0.22, function (k) {
        turret.position.z = baseZ - Math.sin(k * Math.PI) * 0.16;
      });
    }
  };

  TD.Tower.prototype.fireFrost = function () {
    var stats = this.stats;
    var ox = this.root.position.x;
    var oz = this.root.position.z;
    var r2 = stats.range * stats.range;
    var hit = 0;
    var list = this.game.enemies;

    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (e.dead) continue;
      var dx = e.pos.x - ox;
      var dz = e.pos.z - oz;
      if (dx * dx + dz * dz > r2) continue;
      e.takeDamage(stats.damage, { slow: stats.slow, slowDuration: stats.slowDuration });
      hit++;
    }
    if (!hit) return false;

    TD.fx.ring(this.root.position, 0.5, stats.range, this.def.color, 0.6, { thickness: 0.07 });
    TD.fx.explode(new V3(ox, 2.4, oz), this.def.color, { count: 8, size: 0.28, power: 4 });
    this.game.sfx('frost');
    return true;
  };

  TD.Tower.prototype.fireTesla = function (target) {
    var stats = this.stats;
    var rootPos = this.root.position;
    var from = new V3(rootPos.x, 2.66, rootPos.z);
    var hitSet = [];
    var current = target;
    var dmg = stats.damage;

    for (var i = 0; i < stats.chains && current; i++) {
      var to = current.pos.clone();
      to.y += current.def.flying ? 0 : current.def.size * 0.6;
      TD.fx.beam(from, to, this.def.color, 0.16, 0.1);
      current.takeDamage(dmg, {});
      hitSet.push(current);
      from = to;
      dmg *= 0.82;
      current = this.game.findEnemyNear(to, stats.chainRange, hitSet);
    }
    TD.fx.explode(new V3(rootPos.x, 2.66, rootPos.z), this.def.color, { count: 8, size: 0.3, power: 4 });
    this.game.sfx('tesla');
  };

  TD.Tower.prototype.dispose = function () {
    this.dead = true;
    if (this.root) {
      this.root.dispose(false, true);
      this.root = null;
    }
  };

  /* ============================== 追踪弹 ============================== */
  TD.Projectile = function Projectile(game, from, target, opts) {
    this.game = game;
    this.scene = game.scene;
    this.target = target;
    this.damage = opts.damage;
    this.speed = opts.speed || 40;
    this.color = opts.color || '#7ef2ff';
    this.dead = false;
    this.life = 0;
    this.pos = from.clone();
    this.aim = target ? target.pos.clone() : from.clone();

    var mat = emat(this.scene, this.color, { diffuse: 0.05, emissive: 1.6, unlit: true });
    this.mesh = BABYLON.MeshBuilder.CreateSphere('proj', { diameter: 0.34, segments: 6 }, this.scene);
    this.mesh.material = mat;
    this.mesh.isPickable = false;
    this.mesh.position.copyFrom(this.pos);
    this.mesh.scaling.set(1, 1, 2.2);
    this.mat = mat;
  };

  TD.Projectile.prototype.update = function (dt) {
    if (this.dead) return;
    this.life += dt;
    if (this.life > 4) { this.kill(); return; }

    if (this.target && !this.target.dead) {
      this.aim.copyFrom(this.target.pos);
      this.aim.y += this.target.def.flying ? 0 : this.target.def.size * 0.6;
    }

    var dx = this.aim.x - this.pos.x;
    var dy = this.aim.y - this.pos.y;
    var dz = this.aim.z - this.pos.z;
    var dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    var step = this.speed * dt;

    if (dist <= step + 0.3 || dist < 0.05) {
      this.hit();
      return;
    }

    this.pos.x += dx / dist * step;
    this.pos.y += dy / dist * step;
    this.pos.z += dz / dist * step;

    this.mesh.position.copyFrom(this.pos);
    // 让弹体朝向飞行方向
    this.mesh.rotation.y = Math.atan2(dx, dz);
    this.mesh.rotation.x = -Math.atan2(dy, Math.sqrt(dx * dx + dz * dz));
  };

  TD.Projectile.prototype.hit = function () {
    if (this.target && !this.target.dead) {
      this.target.takeDamage(this.damage, {});
      TD.fx.hit(this.pos, this.color);
    } else {
      TD.fx.hit(this.pos, this.color);
    }
    this.kill();
  };

  TD.Projectile.prototype.kill = function () {
    this.dead = true;
    if (this.mesh) { this.mesh.dispose(); this.mesh = null; }
    if (this.mat) { this.mat.dispose(); this.mat = null; }
  };

})(window.TD);
