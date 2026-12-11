/* =========================================================================
 * NEON TD — 游戏主控
 * 状态机 / 波次调度 / 建造交互 / HUD / 音效
 * ========================================================================= */
(function (TD) {
  'use strict';

  var V3 = BABYLON.Vector3;

  function Game(world) {
    this.world = world;
    this.scene = world.scene;
    this.engine = world.engine;
    this.camera = world.camera;

    this.enemies = [];
    this.towers = [];
    this.projectiles = [];
    this.plots = world.plots;

    this.lives = TD.CONFIG.startLives;
    this.gold = TD.CONFIG.startGold;
    this.score = 0;
    this.kills = 0;
    this.leaks = 0;
    this.wave = 0;
    this.totalWaves = TD.CONFIG.totalWaves;
    this.endless = false;

    this.waveState = 'idle';          // idle | spawning
    this.nextWaveTimer = TD.CONFIG.firstWaveDelay;
    this.spawnQueue = [];
    this.waveClock = 0;
    this.waveTotal = 0;
    this.waveSpawned = 0;

    this.speed = 1;
    this.started = false;
    this.paused = true;
    this.over = false;

    this.buildType = null;
    this.selectedTower = null;
    this.hoverPlot = null;
    this._pointerDirty = true;

    this.time = 0;
    this.shakeTime = 0;
    this.shakeMag = 0;
    this.hudAcc = 0;
    this.audioCtx = null;
    this.soundOn = this.loadPref('sound', '1') === '1';
    this._lastSfx = 0;
    this.playTime = 0;
    this.levelIndex = TD.CONFIG.levelIndex || 0;
    this.level = TD.CONFIG.level || TD.LEVELS[0];
    this.repairs = 0;                       // 本关已修护次数（决定下一次的价格）
    this.maxLives = TD.CONFIG.startLives;
    // 用 ?level=N 直接进关时，把解锁进度推进到该关，避免"正在玩却被标锁"
    if (this.unlockedCount() < this.levelIndex + 1) this.savePref('unlocked', this.levelIndex + 1);

    this.cacheEl();
    this.buildCards();
    this.buildLevelSelect();
    this.bindUI();
    this.bindInput();
    if (this.el.btnSound) this.el.btnSound.textContent = this.soundOn ? '🔊' : '🔇';
    if (this.el.levelTag) this.el.levelTag.textContent = '第 ' + (this.levelIndex + 1) + ' 关 · ' + this.level.name;
    document.body.setAttribute('data-level', this.levelIndex + 1);
    document.body.setAttribute('data-style', TD.CONFIG.style || 'neon');
    this.showBest();
    this.loop();
    this.updateHud(true);
  }
  TD.Game = Game;

  /* ------------------------------ DOM ------------------------------ */
  Game.prototype.cacheEl = function () {
    var ids = ['hud', 'statLives', 'statGold', 'statWave', 'statScore', 'waveStatus', 'waveBar',
      'btnNextWave', 'btnSpeed', 'btnPause', 'btnSound', 'buildCards', 'detailPanel',
      'detailName', 'detailLevel', 'detailDamage', 'detailRange', 'detailRate',
      'btnUpgrade', 'upgradeCost', 'btnSell', 'sellValue', 'btnCloseDetail',
      'hint', 'banner', 'overlay', 'modalStart', 'modalEnd', 'btnStart', 'btnRestart', 'btnNext',
      'btnRepair', 'repairCost',
      'endTitle', 'endSub', 'endWave', 'endKills', 'endLeaks', 'endScore', 'endMeta',
      'bestLine', 'levelTag', 'levelSelect', 'loading'];
    this.el = {};
    for (var i = 0; i < ids.length; i++) {
      this.el[ids[i]] = document.getElementById(ids[i]);
    }
  };

  Game.prototype.buildCards = function () {
    var self = this;
    var wrap = this.el.buildCards;
    wrap.innerHTML = '';
    TD.TOWER_ORDER.forEach(function (id, i) {
      var def = TD.TOWERS[id];
      var card = document.createElement('button');
      card.className = 'card';
      card.type = 'button';
      card.dataset.type = id;
      card.style.setProperty('--card-color', def.color);
      card.innerHTML =
        '<span class="hotkey">' + (i + 1) + '</span>' +
        '<span class="card-name">' + def.icon + ' ' + def.name + '</span>' +
        '<span class="card-desc">' + def.desc + '</span>' +
        '<span class="card-cost">◈ ' + def.cost + '</span>';
      card.addEventListener('click', function () { self.selectBuildType(id); });
      wrap.appendChild(card);
    });
  };

  Game.prototype.refreshCards = function () {
    var cards = this.el.buildCards.children;
    for (var i = 0; i < cards.length; i++) {
      var id = cards[i].dataset.type;
      var def = TD.TOWERS[id];
      cards[i].classList.toggle('active', this.buildType === id);
      cards[i].classList.toggle('locked', this.gold < def.cost);
    }
  };

  /* --------------------------- 关卡选择 --------------------------- */
  Game.prototype.unlockedCount = function () {
    var n = parseInt(this.loadPref('unlocked', '1'), 10) || 1;
    return Math.max(1, Math.min(TD.LEVELS.length, n));
  };

  Game.prototype.buildLevelSelect = function () {
    var self = this;
    var wrap = this.el.levelSelect;
    if (!wrap) return;
    var unlocked = this.unlockedCount();
    var cur = this.levelIndex + 1;
    wrap.innerHTML = '';
    TD.LEVELS.forEach(function (lv, i) {
      var n = i + 1;
      var locked = n > unlocked;
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'level-card' + (n === cur ? ' current' : '') + (locked ? ' locked' : '');
      card.innerHTML =
        '<i>第 ' + n + ' 关' + (n < unlocked ? ' ✓' : '') + '</i>' +
        '<b>' + lv.name + '</b>' +
        '<span>' + (locked ? '通关上一关后解锁' : lv.subtitle) + '</span>' +
        '<em>' + (locked ? '🔒' : (n === cur ? '当前关卡' : '点击切换')) + '</em>';
      card.addEventListener('click', function () {
        if (locked) return;
        self.enterLevel(n);
      });
      wrap.appendChild(card);
    });
  };

  Game.prototype.enterLevel = function (n) {
    if (n === this.levelIndex + 1) { this.startGame(); return; }
    window.location.search = '?level=' + n;
  };

  /* --------------------------- 核心修护 --------------------------- */
  Game.prototype.repairPrice = function () {
    var R = TD.CONFIG.repair;
    return Math.round(R.cost * Math.pow(R.growth, this.repairs || 0));
  };

  Game.prototype.canRepair = function () {
    if (!this.started || this.over) return false;
    if (this.lives >= this.maxLives) return false;
    if ((this.repairs || 0) >= TD.CONFIG.repair.maxTimes) return false;
    return this.gold >= this.repairPrice();
  };

  Game.prototype.repairCore = function () {
    var R = TD.CONFIG.repair;
    if (!this.started || this.over) return;
    if (this.lives >= this.maxLives) { this.hint('核心完好，不需要修护'); return; }
    if ((this.repairs || 0) >= R.maxTimes) { this.hint('修护次数已用完'); return; }
    var price = this.repairPrice();
    if (this.gold < price) { this.hint('金币不足，修护需要 ◈ ' + price); return; }

    this.gold -= price;
    var before = this.lives;
    this.lives = Math.min(this.maxLives, this.lives + R.amount);
    this.repairs = (this.repairs || 0) + 1;
    this.world.healBase && this.world.healBase();
    this.sfx('repair');
    this.hint('核心修护 +' + (this.lives - before) + ' 生命  （-' + price + ' 金币）');
    this.updateHud(true);
    if (this.el.repairCost) {
      // 下一次的价格闪一下，让"越修越贵"看得见
      this.el.repairCost.classList.add('bump');
      var costEl = this.el.repairCost;
      setTimeout(function () { costEl.classList.remove('bump'); }, 420);
    }
  };

  Game.prototype.unlockNext = function () {
    var next = this.levelIndex + 2;
    if (next > TD.LEVELS.length) return 0;
    if (this.unlockedCount() < next) this.savePref('unlocked', next);
    return next;
  };

  Game.prototype.bindUI = function () {
    var self = this;

    this.el.btnStart.addEventListener('click', function () { self.startGame(); });
    if (this.el.btnRepair) {
      this.el.btnRepair.addEventListener('click', function () { self.repairCore(); });
    }
    this.el.btnRestart.addEventListener('click', function () { window.location.reload(); });
    if (this.el.btnNext) {
      this.el.btnNext.addEventListener('click', function () {
        var n = parseInt(self.el.btnNext.dataset.level || '0', 10);
        if (n) self.enterLevel(n);
      });
      this.el.btnNext.classList.add('hidden');
    }
    this.el.btnNextWave.addEventListener('click', function () { self.nextWave(); });
    this.el.btnSpeed.addEventListener('click', function () { self.cycleSpeed(); });
    this.el.btnPause.addEventListener('click', function () { self.togglePause(); });
    this.el.btnSound.addEventListener('click', function () {
      self.soundOn = !self.soundOn;
      self.el.btnSound.textContent = self.soundOn ? '🔊' : '🔇';
      self.savePref('sound', self.soundOn ? '1' : '0');
      if (self.soundOn) self.ensureAudio();
    });
    this.el.btnCloseDetail.addEventListener('click', function () { self.selectTower(null); });
    this.el.btnUpgrade.addEventListener('click', function () { self.upgradeSelected(); });
    this.el.btnSell.addEventListener('click', function () { self.sellSelected(); });

    window.addEventListener('keydown', function (e) {
      if (e.repeat) return;
      var k = e.key;
      if (e.code === 'Space') { e.preventDefault(); self.togglePause(); return; }
      if (k === 'Escape') { self.selectBuildType(null, true); self.selectTower(null); return; }
      if (k === 'n' || k === 'N') { self.nextWave(); return; }
      if (k === 'u' || k === 'U') { self.upgradeSelected(); return; }
      if (k === 'r' || k === 'R') { self.repairCore(); return; }
      if (k === '1' || k === '2' || k === '3') {
        var id = TD.TOWER_ORDER[parseInt(k, 10) - 1];
        if (id) self.selectBuildType(id);
        return;
      }
      // 备用键位（避免与输入法 / 浏览器的数字快捷键冲突）
      var alt = { q: 0, w: 1, e: 2 }[k.toLowerCase()];
      if (alt !== undefined) {
        var altId = TD.TOWER_ORDER[alt];
        if (altId) self.selectBuildType(altId);
      }
    });
  };

  Game.prototype.bindInput = function () {
    var self = this;
    var canvas = this.engine.getRenderingCanvas();
    if (canvas) {
      canvas.addEventListener('pointerdown', function () { self.ensureAudio(); });
    }

    this.scene.onPointerObservable.add(function (pi) {
      if (pi.type === BABYLON.PointerEventTypes.POINTERPICK) {
        if (!self.started || self.over) return;
        if (self.paused) { self.hint('已暂停 · 按空格继续后再生效'); return; }
        self.ensureAudio();
        var meta = (pi.pickInfo && pi.pickInfo.hit) ? self.pickMeta(pi.pickInfo.pickedMesh) : null;
        if (meta && meta.kind === 'plot') {
          self.tryBuild(self.plots[meta.index]);
        } else if (meta && meta.kind === 'tower') {
          self.selectTower(meta.tower);
        } else {
          self.selectTower(null);
        }
      } else if (pi.type === BABYLON.PointerEventTypes.POINTERMOVE) {
        self._pointerDirty = true;
      }
    });
  };

  Game.prototype.pickMeta = function (mesh) {
    var m = mesh;
    while (m) {
      if (m.metadata && m.metadata.kind) return m.metadata;
      m = m.parent;
    }
    return null;
  };

  /* --------------------------- 本地存档 --------------------------- */
  Game.prototype.loadPref = function (key, fallback) {
    try {
      var v = window.localStorage.getItem('neontd.' + key);
      return v === null ? fallback : v;
    } catch (e) { return fallback; }
  };

  Game.prototype.savePref = function (key, value) {
    try { window.localStorage.setItem('neontd.' + key, String(value)); } catch (e) { /* 无痕模式忽略 */ }
  };

  Game.prototype.showBest = function () {
    if (!this.el.bestLine) return;
    var bestScore = parseInt(this.loadPref('bestScore', '0'), 10) || 0;
    var bestWave = parseInt(this.loadPref('bestWave', '0'), 10) || 0;
    if (bestScore <= 0) {
      this.el.bestLine.textContent = '还没有记录 · 这一局就是历史最佳';
      return;
    }
    this.el.bestLine.textContent = '历史最佳 · 第 ' + bestWave + ' 波 · ' + bestScore + ' 分';
  };

  // 返回 { isNewBest, bestScore, bestWave }
  Game.prototype.recordBest = function () {
    var bestScore = parseInt(this.loadPref('bestScore', '0'), 10) || 0;
    var bestWave = parseInt(this.loadPref('bestWave', '0'), 10) || 0;
    var isNewBest = this.score > bestScore;
    if (isNewBest) {
      this.savePref('bestScore', this.score);
      bestScore = this.score;
    }
    if (this.wave > bestWave) {
      bestWave = this.wave;
      this.savePref('bestWave', bestWave);
    }
    return { isNewBest: isNewBest, bestScore: bestScore, bestWave: bestWave };
  };

  /* ---------------------------- 主循环 ---------------------------- */
  Game.prototype.loop = function () {
    var self = this;
    this.scene.onBeforeRenderObservable.add(function () {
      var raw = Math.min(self.engine.getDeltaTime() / 1000, 0.05);
      var active = self.started && !self.paused && !self.over;
      if (active) self.playTime += raw;
      self.tick(active ? raw * self.speed : 0, raw, active);
    });
  };

  Game.prototype.tick = function (dt, raw, active) {
    this.world.updateAmbient(raw);

    if (dt > 0) {
      this.time += dt;
      this.updateWaves(dt);

      var i;
      for (i = 0; i < this.enemies.length; i++) this.enemies[i].update(dt);
      for (i = 0; i < this.towers.length; i++) this.towers[i].update(dt);
      for (i = 0; i < this.projectiles.length; i++) this.projectiles[i].update(dt);

      this.cleanup();
      this.checkWaveEnd();
    }

    TD.fx.update(raw);
    this.updateHover();
    this.updateCamera(raw);

    this.hudAcc += raw;
    if (this.hudAcc >= 0.1) {
      this.hudAcc = 0;
      this.updateHud();
    }
  };

  Game.prototype.cleanup = function () {
    this.enemies = this.enemies.filter(function (e) { return !e.dead; });
    this.projectiles = this.projectiles.filter(function (p) { return !p.dead; });
  };

  /* ---------------------------- 波次 ---------------------------- */
  Game.prototype.updateWaves = function (dt) {
    if (this.over) return;

    if (this.waveState === 'idle') {
      if (this.endless || this.wave < this.totalWaves) {
        this.nextWaveTimer -= dt;
        if (this.nextWaveTimer <= 0) this.startWave();
      }
      return;
    }

    this.waveClock += dt;
    while (this.spawnQueue.length && this.spawnQueue[0].time <= this.waveClock) {
      var item = this.spawnQueue.shift();
      this.spawnEnemy(item.type);
      this.waveSpawned++;
    }
  };

  Game.prototype.startWave = function () {
    this.wave++;
    this.waveState = 'spawning';
    this.waveLeaks = 0;
    this.waveClock = 0;
    this.spawnQueue = [];
    this.waveSpawned = 0;
    this.nextWaveTimer = 0;

    var groups = TD.buildWave(this.wave);
    var total = 0;
    for (var i = 0; i < groups.length; i++) {
      var g = groups[i];
      for (var c = 0; c < g.count; c++) {
        this.spawnQueue.push({ type: g.type, time: g.delay + c * g.gap });
        total++;
      }
    }
    this.spawnQueue.sort(function (a, b) { return a.time - b.time; });
    this.waveTotal = total;

    this.banner('第 ' + this.wave + ' 波', this.wave % 5 === 0 ? 'BOSS 来袭' : '');
    this.sfx('wave');
    this.updateHud(true);
  };

  Game.prototype.checkWaveEnd = function () {
    if (this.waveState !== 'spawning') return;
    if (this.enemies.length > 0) return;
    if (this.spawnQueue.length > 0) return;
    this.completeWave();
  };

  Game.prototype.completeWave = function () {
    this.waveState = 'idle';
    var reward = TD.waveReward(this.wave);
    var leaked = this.waveLeaks || 0;
    var penalty = 0;
    if (leaked > 0) {
      penalty = Math.round(reward * TD.CONFIG.leakPenalty);
      reward -= penalty;
    }
    this.gold += reward;
    this.score += 100 + this.wave * 25;
    this.nextWaveTimer = TD.CONFIG.waveGap;

    if (!this.endless && this.wave >= this.totalWaves) {
      this.win();
      return;
    }
    if (penalty > 0) {
      this.hint('第 ' + this.wave + ' 波清空  +' + reward + ' 金币  · 漏怪 ' + leaked + ' 只，扣 ' + penalty);
      this.banner('波次完成', '+' + reward + ' 金币 · 漏怪 -' + penalty);
    } else {
      this.hint('第 ' + this.wave + ' 波清空  +' + reward + ' 金币');
      this.banner('波次完成', '+' + reward + ' 金币');
    }
    this.sfx('build');
    this.updateHud(true);
  };

  Game.prototype.nextWave = function () {
    if (!this.started || this.over) return;
    if (this.waveState === 'spawning') { this.hint('本波敌人尚未清空'); return; }
    if (!this.endless && this.wave >= this.totalWaves) return;

    var bonus = Math.max(0, Math.round(this.nextWaveTimer * TD.CONFIG.earlyBonusPerSec));
    if (bonus > 0) {
      this.gold += bonus;
      this.hint('提前出击  +' + bonus + ' 金币');
    }
    this.startWave();
  };

  Game.prototype.spawnEnemy = function (type) {
    this.enemies.push(new TD.Enemy(this, type, this.wave));
  };

  Game.prototype.findEnemyNear = function (point, radius, exclude) {
    var best = null;
    var bestD = radius * radius;
    for (var i = 0; i < this.enemies.length; i++) {
      var e = this.enemies[i];
      if (e.dead) continue;
      if (exclude && exclude.indexOf(e) >= 0) continue;
      var dx = e.pos.x - point.x;
      var dy = e.pos.y - point.y;
      var dz = e.pos.z - point.z;
      var d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD) { bestD = d2; best = e; }
    }
    return best;
  };

  Game.prototype.onEnemyKilled = function (e) {
    this.gold += e.goldValue;
    this.score += 10 + e.goldValue * 2;
    this.kills = (this.kills || 0) + 1;
    this.sfx('kill');
    this.refreshCards();
  };

  Game.prototype.onEnemyLeak = function (e) {
    this.lives -= e.reachDamage;
    this.leaks = (this.leaks || 0) + 1;
    this.waveLeaks = (this.waveLeaks || 0) + 1;
    this.shake(1.0);
    this.world.shakeBase();
    this.sfx('leak');
    this.hint('核心受损  -' + e.reachDamage + ' 生命');
    if (this.lives <= 0) {
      this.lives = 0;
      this.gameOver();
    }
    this.updateHud(true);
  };

  /* ---------------------------- 建造 ---------------------------- */
  Game.prototype.selectBuildType = function (id, force) {
    if (this.over) return;
    if (!force && this.buildType === id) {
      this.buildType = null;
    } else {
      this.buildType = id;
    }
    if (this.buildType) this.selectTower(null);
    this.refreshCards();
    if (this.buildType) {
      this.hint('已选择「' + TD.TOWERS[this.buildType].name + '」· 点击发光平台建造');
    }
  };

  Game.prototype.tryBuild = function (plot) {
    if (!plot) return;
    if (plot.occupied) { this.selectTower(plot.tower); return; }
    if (!this.buildType) { this.hint('先在左下角选择一种炮塔'); return; }

    var def = TD.TOWERS[this.buildType];
    if (this.gold < def.cost) {
      this.hint('金币不足，还差 ' + (def.cost - this.gold));
      this.sfx('deny');
      return;
    }

    this.gold -= def.cost;
    var tower = new TD.Tower(this, this.buildType, plot);
    plot.tower = tower;
    plot.occupied = true;
    this.towers.push(tower);

    TD.fx.ring(plot.position, 0.5, 3.4, def.color, 0.5, { y: 0.5 });
    TD.fx.explode(new V3(plot.x, 0.8, plot.z), def.color, { count: 14, power: 5 });
    this.sfx('build');
    this.refreshCards();
    this.updateHud(true);
  };

  Game.prototype.selectTower = function (tower) {
    this.selectedTower = tower || null;
    var panel = this.el.detailPanel;
    for (var i = 0; i < this.towers.length; i++) {
      var t = this.towers[i];
      if (t.rangeRing) t.rangeRing.isVisible = (t === this.selectedTower);
    }
    if (this.selectedTower && !this.selectedTower.dead) {
      this.buildType = null;
      this.refreshCards();
      panel.classList.remove('hidden');
      this.refreshDetail();
    } else {
      this.selectedTower = null;
      panel.classList.add('hidden');
    }
  };

  Game.prototype.refreshDetail = function () {
    var t = this.selectedTower;
    if (!t || t.dead) {
      this.el.detailPanel.classList.add('hidden');
      return;
    }
    var s = t.stats;
    var e = this.el;
    e.detailName.textContent = t.def.name;
    e.detailLevel.textContent = 'Lv.' + t.level + (t.level >= t.def.levels.length ? ' · 满级' : '');
    e.detailDamage.textContent = Math.round(s.damage) + (t.type === 'frost' ? ' / 次' : '');
    e.detailRange.textContent = s.range.toFixed(1);
    e.detailRate.textContent = (1 / s.cooldown).toFixed(2) + ' 次/秒';

    if (t.level >= t.def.levels.length) {
      e.btnUpgrade.disabled = true;
      e.upgradeCost.textContent = '已满级';
    } else {
      var cost = t.upgradeCost();
      var afford = this.gold >= cost;
      // 钱不够就真的禁用，而不是让人点了没反应
      e.btnUpgrade.disabled = !afford;
      e.upgradeCost.textContent = afford ? '◈ ' + cost : '◈ ' + cost + ' 差 ' + (cost - this.gold);
      e.btnUpgrade.classList.toggle('unaffordable', !afford);
    }
    e.sellValue.textContent = '◈ ' + t.sellValue();
  };

  Game.prototype.upgradeSelected = function () {
    var t = this.selectedTower;
    if (!t || t.dead || t.level >= t.def.levels.length) return;
    var cost = t.upgradeCost();
    if (this.gold < cost) { this.hint('金币不足'); this.sfx('deny'); return; }
    this.gold -= cost;
    t.spent += cost;
    t.upgrade();
    if (t.rangeRing) t.rangeRing.isVisible = true;
    this.sfx('upgrade');
    this.refreshDetail();
    this.refreshCards();
    this.updateHud(true);
  };

  Game.prototype.sellSelected = function () {
    var t = this.selectedTower;
    if (!t || t.dead) return;
    var refund = t.sellValue();
    this.gold += refund;
    t.plot.occupied = false;
    t.plot.tower = null;
    this.towers = this.towers.filter(function (x) { return x !== t; });
    t.dispose();
    this.selectTower(null);
    this.hint('已出售  +' + refund + ' 金币');
    this.sfx('sell');
    this.updateHud(true);
  };

  /* ---------------------------- 悬停高亮 ---------------------------- */
  Game.prototype.updateHover = function () {
    if (this._pointerDirty) {
      this._pointerDirty = false;
      var pick = this.scene.pick(this.scene.pointerX, this.scene.pointerY);
      var meta = (pick && pick.hit) ? this.pickMeta(pick.pickedMesh) : null;
      this.hoverPlot = (meta && meta.kind === 'plot') ? this.plots[meta.index] : null;
    }

    var affordable = this.buildType ? (this.gold >= TD.TOWERS[this.buildType].cost) : true;

    // 建造模式：悬停在空平台上时先把射程圈打出来，别让玩家瞎猜
    if (this.buildType && this.hoverPlot && !this.hoverPlot.occupied) {
      var def = TD.TOWERS[this.buildType];
      this.world.previewRange(this.hoverPlot.position, def.levels[0].range, def.color);
    } else {
      this.world.hidePreview();
    }

    for (var i = 0; i < this.plots.length; i++) {
      var p = this.plots[i];
      var mode;
      if (p.occupied) {
        mode = 'occupied';
      } else if (!this.buildType) {
        mode = (p === this.hoverPlot) ? 'hover' : 'idle';
      } else if (!affordable) {
        mode = (p === this.hoverPlot) ? 'deny' : 'idle';
      } else {
        mode = (p === this.hoverPlot) ? 'ready' : 'readyDim';
      }
      this.world.setPlotMode(p, mode);
    }
  };

  /* ---------------------------- 相机抖动 ---------------------------- */
  Game.prototype.shake = function (mag) {
    this.shakeTime = 0.36;
    this.shakeMag = mag;
  };

  Game.prototype.updateCamera = function (raw) {
    var t = this.camera.target;
    var tx = 0, ty = 0, tz = 1;

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - raw);
      var k = (this.shakeTime / 0.36) * this.shakeMag;
      tx += (Math.random() - 0.5) * k * 1.6;
      tz += (Math.random() - 0.5) * k * 1.6;
      ty += (Math.random() - 0.5) * k * 0.6;
    }

    var s = Math.min(1, raw * 10);
    t.x += (tx - t.x) * s;
    t.y += (ty - t.y) * s;
    t.z += (1 + tz - t.z) * s;
  };

  /* ---------------------------- HUD ---------------------------- */
  Game.prototype.updateHud = function (force) {
    var e = this.el;
    if (!e.statLives) return;

    e.statLives.textContent = this.lives;
    e.statLives.classList.toggle('danger', this.lives <= 5);
    e.statGold.textContent = this.gold;
    e.statWave.textContent = this.wave + (this.endless ? ' / ∞' : ' / ' + this.totalWaves);
    e.statScore.textContent = this.score;

    var status = '';
    var barW = 0;

    if (!this.started) {
      status = '等待部署';
      barW = 0;
    } else if (this.over) {
      status = '防线已结束';
      barW = 0;
    } else if (this.waveState === 'spawning') {
      status = '交战中 · 场上 ' + this.enemies.length + ' / 待出 ' + this.spawnQueue.length;
      barW = this.waveTotal ? (this.waveSpawned / this.waveTotal) * 100 : 0;
    } else {
      var cd = Math.max(0, this.nextWaveTimer);
      status = '下一波 ' + cd.toFixed(1) + 's';
      var gap = TD.CONFIG.waveGap;
      barW = Math.max(0, Math.min(1, 1 - cd / gap)) * 100;
    }

    e.waveStatus.textContent = status;
    e.waveBar.style.width = barW.toFixed(1) + '%';

    var spawning = this.waveState === 'spawning';
    e.btnNextWave.disabled = !this.started || this.over || spawning;
    if (spawning) {
      e.btnNextWave.textContent = '本波进行中';
    } else {
      e.btnNextWave.innerHTML = '开始下一波 <kbd>N</kbd>';
    }

    // 核心修护：价格随次数上涨，满血/没钱/没开局时禁用
    if (e.btnRepair) {
      var price = this.repairPrice();
      if (e.repairCost) e.repairCost.textContent = '◈ ' + price;
      var poor = this.gold < price;
      e.btnRepair.disabled = !this.canRepair();
      e.btnRepair.classList.toggle('poor', poor);
      e.btnRepair.classList.toggle('ready', this.canRepair());
      e.btnRepair.title = this.lives >= this.maxLives
        ? '核心已满生命'
        : ('回复 ' + TD.CONFIG.repair.amount + ' 点生命，需 ◈ ' + price + '（R）');
    }

    this.refreshCards();
    if (this.selectedTower && !this.selectedTower.dead) this.refreshDetail();
  };

  Game.prototype.hint = function (text) {
    var el = this.el.hint;
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this._hintTimer);
    this._hintTimer = setTimeout(function () { el.classList.remove('show'); }, 1900);
  };

  Game.prototype.banner = function (title, sub) {
    var b = this.el.banner;
    if (!b) return;
    b.innerHTML = '<strong>' + title + '</strong>' + (sub ? '<small>' + sub + '</small>' : '');
    b.classList.add('show');
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(function () { b.classList.remove('show'); }, 2100);
  };

  /* ---------------------------- 流程控制 ---------------------------- */
  Game.prototype.startGame = function () {
    if (this.started) return;
    this.started = true;
    this.paused = false;
    this.ensureAudio();
    this.el.overlay.classList.add('hidden');
    this.banner('第 ' + (this.levelIndex + 1) + ' 关 · ' + this.level.name, this.level.subtitle);
    this.hint('守住核心！第一波将在 ' + Math.round(this.nextWaveTimer) + ' 秒后来袭');
    this.updateHud(true);
  };

  Game.prototype.togglePause = function () {
    if (!this.started || this.over) return;
    this.paused = !this.paused;
    this.el.btnPause.innerHTML = this.paused ? '继续 <kbd>空格</kbd>' : '暂停 <kbd>空格</kbd>';
    this.hint(this.paused ? '已暂停' : '继续作战');
  };

  Game.prototype.cycleSpeed = function () {
    this.speed = this.speed === 1 ? 2 : (this.speed === 2 ? 3 : 1);
    this.el.btnSpeed.textContent = '速度 ×' + this.speed;
  };

  Game.prototype.showOverlay = function () {
    this.el.overlay.classList.remove('hidden');
    this.el.modalStart.classList.add('hidden');
    this.el.modalEnd.classList.remove('hidden');
  };

  Game.prototype.gameOver = function () {
    if (this.over) return;
    this.over = true;
    this.paused = true;
    this.el.modalEnd.classList.remove('win');
    this.el.modalEnd.classList.add('lose');
    this.el.endTitle.textContent = '核心被摧毁';
    this.el.endSub.textContent = '第 ' + (this.levelIndex + 1) + ' 关在第 ' + this.wave + ' 波崩溃，调整布局再来一次。';
    this.el.endWave.textContent = this.wave;
    this.fillEndCounts();
    this.el.endScore.textContent = this.score;
    this.fillEndMeta(false);
    this.showOverlay();
    this.sfx('lose');
    if (TD.FX) TD.FX.play('lose');
  };

  Game.prototype.win = function () {
    if (this.over) return;
    this.over = true;
    this.paused = true;
    var next = this.unlockNext();
    this.el.modalEnd.classList.remove('lose');
    this.el.modalEnd.classList.add('win');
    this.el.endTitle.textContent = next ? '第 ' + (this.levelIndex + 1) + ' 关 · 防线守住了' : '全部关卡通关';
    this.el.endSub.textContent = next
      ? '全部 ' + this.totalWaves + ' 波敌人都被拦下，第 ' + next + ' 关「' + TD.LEVELS[next - 1].name + '」已解锁。'
      : '4 关 × ' + this.totalWaves + ' 波全部守住，核心完好。';
    this.el.endWave.textContent = this.wave;
    this.fillEndCounts();
    this.el.endScore.textContent = this.score;
    this.fillEndMeta(true);
    if (this.el.btnNext) {
      if (next) {
        this.el.btnNext.dataset.level = next;
        this.el.btnNext.textContent = '进 入 第 ' + next + ' 关';
        this.el.btnNext.classList.remove('hidden');
      } else {
        this.el.btnNext.classList.add('hidden');
      }
    }
    this.showOverlay();
    this.sfx('upgrade');
    if (TD.FX) TD.FX.play('win');
    // 胜利音效叠一层上扬的琶音，和礼花同步
    var self = this;
    [0, 140, 290, 460].forEach(function (d, i) {
      setTimeout(function () { self.sfx('kill'); }, d);
    });
  };

  Game.prototype.fillEndCounts = function () {
    if (this.el.endKills) this.el.endKills.textContent = this.kills || 0;
    if (this.el.endLeaks) this.el.endLeaks.textContent = this.leaks || 0;
  };

  Game.prototype.fillEndMeta = function (won) {
    var best = this.recordBest();
    var t = Math.round(this.playTime || 0);
    var mm = Math.floor(t / 60);
    var ss = t % 60;
    var txt = '用时 ' + mm + ':' + (ss < 10 ? '0' + ss : ss) + ' · 历史最佳 第 ' + best.bestWave + ' 波 / ' + best.bestScore + ' 分';
    if (best.isNewBest) txt += ' · 新纪录！';
    if (this.el.endMeta) this.el.endMeta.textContent = txt;
    this.showBest();
    return won;
  };

  /* ---------------------------- 音效 ---------------------------- */
  Game.prototype.ensureAudio = function () {
    if (this.audioCtx) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.audioCtx = new AC();
    } catch (err) {
      this.audioCtx = null;
    }
  };

  var SFX = {
    shoot:   { f0: 900, f1: 440, dur: 0.07, type: 'square', gain: 0.022 },
    frost:   { f0: 560, f1: 240, dur: 0.2, type: 'sine', gain: 0.03 },
    tesla:   { f0: 1500, f1: 320, dur: 0.11, type: 'sawtooth', gain: 0.018 },
    kill:    { f0: 280, f1: 90, dur: 0.15, type: 'triangle', gain: 0.03 },
    build:   { f0: 420, f1: 900, dur: 0.16, type: 'sine', gain: 0.05 },
    upgrade: { f0: 660, f1: 1200, dur: 0.2, type: 'sine', gain: 0.05 },
    sell:    { f0: 720, f1: 280, dur: 0.14, type: 'triangle', gain: 0.04 },
    deny:    { f0: 180, f1: 120, dur: 0.12, type: 'square', gain: 0.028 },
    wave:    { f0: 300, f1: 780, dur: 0.3, type: 'sine', gain: 0.05 },
    leak:    { f0: 320, f1: 70, dur: 0.34, type: 'sawtooth', gain: 0.055 },
    lose:    { f0: 240, f1: 60, dur: 0.8, type: 'sawtooth', gain: 0.07 },
    repair:  { f0: 380, f1: 820, dur: 0.34, type: 'sine', gain: 0.055 }
  };

  Game.prototype.sfx = function (kind) {
    if (!this.soundOn) return;
    var ctx = this.audioCtx;
    if (!ctx) return;
    if (ctx.state === 'suspended' && ctx.resume) ctx.resume();

    var now = ctx.currentTime;
    if (now - this._lastSfx < 0.03) return;
    this._lastSfx = now;

    var conf = SFX[kind];
    if (!conf) return;

    try {
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = conf.type;
      osc.frequency.setValueAtTime(conf.f0, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, conf.f1), now + conf.dur);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(conf.gain, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + conf.dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + conf.dur + 0.03);
    } catch (err) { /* ignore */ }
  };

  /* ---------------------------- 启动 ---------------------------- */
  TD.boot = function () {
    var canvas = document.getElementById('renderCanvas');
    if (!BABYLON.Engine.isSupported || !BABYLON.Engine.isSupported()) {
      throw new Error('当前浏览器不支持 WebGL');
    }

    // 关卡由 URL 决定：index.html?level=2（1~4），页码刷新即换图
    var m = /[?&]level=(\d+)/.exec(window.location.search || '');
    var idx = m ? Math.max(0, Math.min(TD.LEVELS.length - 1, parseInt(m[1], 10) - 1)) : 0;
    TD.applyLevel(idx);

    var world = TD.createWorld(canvas);
    var game = new Game(world);
    TD.world = world;
    TD.game = game;

    document.getElementById('loading').classList.add('hidden');
    document.getElementById('hud').classList.remove('hidden');

    world.engine.runRenderLoop(function () { world.scene.render(); });
    window.addEventListener('resize', function () { world.engine.resize(); });
  };

})(window.TD);
