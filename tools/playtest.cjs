/* =========================================================================
 * playtest.cjs — 像真人一样完整玩一局 + 量化「布局/操作」体验指标
 *   NODE_PATH 指向含 puppeteer 的目录后：node tools/playtest.cjs
 * ========================================================================= */
const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer');

const ROOT = path.resolve(__dirname, '..');
const LEVEL = Math.max(1, Math.min(4, parseInt(process.env.LEVEL || '1', 10)));
const URL = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/') + (LEVEL > 1 ? '?level=' + LEVEL : '');
const SHOT_DIR = path.join(process.env.TEMP || '.', 'neontd-play');
fs.mkdirSync(SHOT_DIR, { recursive: true });
const OUT = path.join(__dirname, LEVEL > 1 ? 'playtest-out-lv' + LEVEL + '.json' : 'playtest-out.json');

const VW = 1600, VH = 900;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const report = { level: LEVEL, metrics: {}, waves: [], actions: [], leaks: [], kills: {}, errors: [], shots: [] };

function log(msg) {
  const line = '[' + new Date().toISOString().slice(11, 19) + '] ' + msg;
  report.actions.push(line);
  console.log(line);
}
async function shot(page, name) {
  const p = path.join(SHOT_DIR, name + '.png');
  await page.screenshot({ path: p });
  report.shots.push(p);
}

/* ---------------- 页面内工具函数 ---------------- */
function installHelpers() {
  const w = window;
  w.__pt = {
    leaks: [], kills: {},
    toScreen(x, y, z) {
      const scene = TD.game.scene, engine = scene.getEngine();
      const v = BABYLON.Vector3.Project(
        new BABYLON.Vector3(x, y, z), BABYLON.Matrix.Identity(),
        scene.getTransformMatrix(),
        scene.activeCamera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight())
      );
      const c = engine.getRenderingCanvas();
      return { x: v.x * (c.clientWidth / engine.getRenderWidth()), y: v.y * (c.clientHeight / engine.getRenderHeight()) };
    },
    state() {
      const g = TD.game;
      return {
        gold: g.gold, lives: g.lives, score: g.score, wave: g.wave,
        waveState: g.waveState, enemies: g.enemies.length, towers: g.towers.length,
        nextIn: +Math.max(0, g.nextWaveTimer).toFixed(1), paused: g.paused,
        over: g.over, speed: g.speed, buildType: g.buildType,
        selected: g.selectedTower ? g.selectedTower.type : null
      };
    },
    fps() { return +TD.game.engine.getFps().toFixed(1); },
    plots() {
      return TD.game.plots.map((p, i) => ({
        i, x: p.x, z: p.z, occupied: p.occupied,
        type: p.tower ? p.tower.type : null, level: p.tower ? p.tower.level : 0
      }));
    },
    plotTargets() {
      const scene = TD.game.scene;
      return TD.game.plots.map((p, i) => {
        const c = this.toScreen(p.x, 0.12, p.z);
        const e1 = this.toScreen(p.x + 1.55, 0.12, p.z);
        const e2 = this.toScreen(p.x, 0.12, p.z + 1.55);
        const px = Math.hypot(e1.x - c.x, e1.y - c.y) * 2;
        const pick = scene.pick(c.x, c.y);
        let meta = null;
        if (pick && pick.hit) {
          let q = pick.pickedMesh;
          while (q) { if (q.metadata && q.metadata.kind) { meta = q.metadata; break; } q = q.parent; }
        }
        const el = document.elementFromPoint(c.x, c.y);
        return {
          i, x: +c.x.toFixed(1), y: +c.y.toFixed(1), px: +px.toFixed(1),
          pickKind: meta ? meta.kind : 'none',
          pickIndex: meta && meta.index !== undefined ? meta.index : -1,
          dom: el ? (el.id || el.className || el.tagName) : 'none',
          occupied: p.occupied
        };
      });
    },
    coverage(idx) {
      const p = TD.game.plots[idx], segs = TD.world.pathSegments;
      let n = 0;
      for (const s of segs) {
        const steps = Math.max(1, Math.floor(s.length / 0.6));
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          const x = s.start.x + (s.end.x - s.start.x) * t;
          const z = s.start.z + (s.end.z - s.start.z) * t;
          if (Math.hypot(x - p.x, z - p.z) <= 8.4) n++;
        }
      }
      return n;
    },
    coverages() {
      const out = [];
      TD.game.plots.forEach((p, i) => out.push(this.coverage(i)));
      return out;
    },
    hudRects() {
      const ids = ['hudTop', 'buildCards', 'detailPanel', 'hint', 'banner', 'overlay'];
      const out = {};
      ids.forEach(id => {
        const el = document.getElementById(id);
        if (!el) { out[id] = null; return; }
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        out[id] = {
          x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
          visible: cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05,
          pointer: cs.pointerEvents
        };
      });
      return out;
    },
    towerList() {
      return TD.game.towers.map(t => ({
        type: t.type, level: t.level, maxLevel: t.def.levels.length,
        x: +t.plot.x.toFixed(1), z: +t.plot.z.toFixed(1),
        dmg: Math.round(t.stats.damage), range: +t.stats.range.toFixed(1), spent: t.spent
      }));
    },
    hook() {
      const g = TD.game, self = this;
      const leak = g.onEnemyLeak.bind(g);
      g.onEnemyLeak = function (e) { self.leaks.push(e.type); return leak(e); };
      const kill = g.onEnemyKilled.bind(g);
      g.onEnemyKilled = function (e) {
        self.kills[e.type] = (self.kills[e.type] || 0) + 1;
        return kill(e);
      };
    },
    jumpWave(n) { TD.game.wave = n - 1; TD.game.nextWaveTimer = 0.01; TD.game.waveState = 'idle'; }
  };
}

/* ---------------- 真人操作 ---------------- */
async function humanClick(page, x, y) {
  await page.mouse.move(x - 16, y - 11, { steps: 4 });
  await page.mouse.move(x, y, { steps: 3 });
  await sleep(35);
  await page.mouse.down();
  await sleep(30);
  await page.mouse.up();
  await sleep(85);
}
async function clickSel(page, sel) {
  const box = await page.evaluate(s => {
    const el = document.querySelector(s);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, sel);
  if (!box) throw new Error('not found: ' + sel);
  await humanClick(page, box.x, box.y);
  return box;
}
const state = page => page.evaluate(() => window.__pt.state());

async function boot(page) {
  await page.goto(URL, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.TD && TD.game, { timeout: 30000 });
  await sleep(2400);
  await page.evaluate(installHelpers);
  await page.evaluate(() => window.__pt.hook());
}

async function main() {
  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars',
      '--window-size=1620,980'],
    defaultViewport: { width: VW, height: VH, deviceScaleFactor: 1 }
  });
  const page = await browser.newPage();
  page.on('console', m => { if (m.type() === 'error') { report.errors.push('[console] ' + m.text()); log('ERR ' + m.text()); } });
  page.on('pageerror', e => { report.errors.push('[pageerror] ' + e.message); log('PAGEERR ' + e.message); });

  log('打开 ' + URL);
  await boot(page);
  await shot(page, '01-start');

  /* ====== 开局：先看清单局信息 ====== */
  report.metrics.plotsTotal = await page.evaluate(() => TD.game.plots.length);
  const covs = await page.evaluate(() => window.__pt.coverages());
  const sorted = covs.slice().sort((a, b) => a - b);
  report.metrics.coverage = {
    min: sorted[0], p25: sorted[Math.floor(sorted.length * 0.25)],
    median: sorted[sorted.length >> 1], max: sorted[sorted.length - 1],
    perPlot: covs
  };
  log('平台路径覆盖采样点: min ' + sorted[0] + ' / 中位 ' + sorted[sorted.length >> 1] + ' / max ' + sorted[sorted.length - 1]);

  await clickSel(page, '#btnStart');
  await sleep(900);
  log('开局（生命 20 / 金币 280）');

  /* ====== 指标：开战后（遮罩已隐藏）重测热区/遮挡 ====== */
  const targets = await page.evaluate(() => window.__pt.plotTargets());
  const rects = await page.evaluate(() => window.__pt.hudRects());
  report.metrics.hudRects = rects;
  report.metrics.plotPx = (function () {
    const l = targets.map(t => t.px).sort((a, b) => a - b);
    return { min: l[0], median: l[l.length >> 1], max: l[l.length - 1] };
  })();
  const domBlocked = targets.filter(t => t.dom !== 'renderCanvas');
  const pickBad = targets.filter(t => !(t.pickKind === 'plot' && t.pickIndex === t.i));
  report.metrics.plotTargetsInGame = targets;
  report.metrics.plotsUnderDomInGame = domBlocked.map(d => ({ i: d.i, dom: d.dom }));
  report.metrics.plotsPickFailed = pickBad.map(d => ({ i: d.i, picked: d.pickKind + '#' + d.pickIndex }));
  log('热区直径 px: ' + JSON.stringify(report.metrics.plotPx));
  log('被 DOM 遮住: ' + domBlocked.length + ' | 拾取失败: ' + pickBad.length);
  report.metrics.fpsStart = await page.evaluate(() => window.__pt.fps());

  /* ====== 指标：拖拽转视角是否有效 / 是否误建造 ====== */
  const a0 = await page.evaluate(() => +TD.game.camera.alpha.toFixed(3));
  const g0 = (await state(page)).gold;
  await page.mouse.move(1000, 520); await page.mouse.down();
  for (let i = 1; i <= 10; i++) { await page.mouse.move(1000 - i * 12, 520 + i); await sleep(12); }
  await page.mouse.up();
  await sleep(600);
  const a1 = await page.evaluate(() => +TD.game.camera.alpha.toFixed(3));
  const st1 = await state(page);
  report.metrics.drag = { alphaBefore: a0, alphaAfter: a1, rotated: Math.abs(a1 - a0) > 0.05, goldDelta: st1.gold - g0, towers: st1.towers };
  log('拖拽: alpha ' + a0 + '→' + a1 + ' 转动=' + (Math.abs(a1 - a0) > 0.05) + ' 金币变化=' + (st1.gold - g0));
  await shot(page, '02-rotated');

  // 复位视角
  await page.evaluate(() => {
    const c = TD.game.camera;
    c.alpha = TD.CONFIG.camera.alpha; c.beta = TD.CONFIG.camera.beta; c.radius = TD.CONFIG.camera.radius;
  });
  await sleep(400);

  /* ---- 中局操作便利性探针（在活着的时候跑） ---- */
  async function probeUX(page) {
    const m = await state(page);
    report.metrics.mid = { wave: m.wave, lives: m.lives, gold: m.gold, towers: m.towers };

    // 1) 点塔 → 详情面板
    const tw = await page.evaluate(() => window.__pt.towerList());
    if (tw.length) {
      const t = tw[tw.length - 1];
      const pos = await page.evaluate((x, z) => window.__pt.toScreen(x, 1.5, z), t.x, t.z);
      await humanClick(page, pos.x, pos.y);
      await sleep(350);
      const panel = await page.evaluate(() => {
        const p = document.getElementById('detailPanel');
        const r = p.getBoundingClientRect();
        const up = document.getElementById('btnUpgrade');
        return {
          open: !p.classList.contains('hidden'),
          rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
          inViewport: r.x >= 0 && r.y >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
          upgradeDisabled: up.disabled,
          upgradeText: up.textContent.replace(/\s+/g, ' ').trim()
        };
      });
      report.metrics.detailPanel = panel;
      log('详情面板 ' + JSON.stringify(panel));
      await shot(page, '06-detail');
      await page.keyboard.press('Escape');
      await sleep(200);
    }

    // 2) 建塔时的射程预览：选中卡片 + 悬停平台
    const free = (await page.evaluate(() => window.__pt.plotTargets())).filter(x => !x.occupied);
    if (free.length) {
      await page.evaluate(() => TD.game.selectBuildType('tesla', true));
      await page.mouse.move(free[0].x, free[0].y, { steps: 6 });
      await sleep(400);
      report.metrics.rangePreview = await page.evaluate(() => {
        const r = TD.game.scene.getMeshByName('pvRing');
        return { exists: !!r, visible: !!(r && r.isVisible), scale: r ? +r.scaling.x.toFixed(1) : 0 };
      });
      log('射程预览 ' + JSON.stringify(report.metrics.rangePreview));
      await shot(page, '07-range-preview');
      await page.keyboard.press('Escape');
      await sleep(150);
    }

    // 3) 滚轮缩放
    const r0 = await page.evaluate(() => +TD.game.camera.radius.toFixed(1));
    await page.mouse.move(800, 460);
    for (let i = 0; i < 5; i++) { await page.mouse.wheel({ deltaY: -240 }); await sleep(80); }
    await sleep(500);
    const r1 = await page.evaluate(() => +TD.game.camera.radius.toFixed(1));
    const zt = await page.evaluate(() => window.__pt.plotTargets());
    const onScreen = zt.filter(t => t.x > 0 && t.y > 0 && t.x < 1600 && t.y < 900);
    report.metrics.zoom = {
      radius: [r0, r1], plotsOnScreen: onScreen.length + '/' + zt.length,
      pxMax: Math.max.apply(null, zt.map(t => t.px))
    };
    log('滚轮 ' + JSON.stringify(report.metrics.zoom));
    await shot(page, '08-zoom');
    for (let i = 0; i < 6; i++) { await page.mouse.wheel({ deltaY: 260 }); await sleep(70); }
    await sleep(400);

    // 4) 快捷键
    await page.keyboard.press('Digit2');
    const k2 = (await state(page)).buildType;
    await page.keyboard.press('Digit3');
    const k3 = (await state(page)).buildType;
    await page.keyboard.press('Escape');
    const k4 = (await state(page)).buildType;
    report.metrics.hotkeys = { after2: k2, after3: k3, afterEsc: k4 };
    log('快捷键 2→' + k2 + ' 3→' + k3 + ' Esc→' + k4);

    // 5) 暂停时点击平台
    await page.keyboard.press('Space');
    const p0 = await page.evaluate(() => {
      const p = TD.game.plots[0];
      const s = TD.game.scene, e = s.getEngine();
      const v = BABYLON.Vector3.Project(new BABYLON.Vector3(p.x, 0.12, p.z), BABYLON.Matrix.Identity(),
        s.getTransformMatrix(), s.activeCamera.viewport.toGlobal(e.getRenderWidth(), e.getRenderHeight()));
      return { x: v.x, y: v.y, towers: TD.game.towers.length };
    });
    await page.evaluate(() => { TD.game.gold = 9999; TD.game.selectBuildType('cannon', true); });
    await humanClick(page, p0.x, p0.y);
    await sleep(250);
    const hintText = await page.evaluate(() => document.getElementById('hint').textContent);
    report.metrics.pausedClick = {
      paused: await page.evaluate(() => TD.game.paused),
      built: (await page.evaluate(() => TD.game.towers.length)) - p0.towers,
      hint: hintText
    };
    log('暂停点击 ' + JSON.stringify(report.metrics.pausedClick));
    await page.keyboard.press('Space');
    await page.evaluate(() => { TD.game.gold = 200; });
    await page.keyboard.press('Escape');
  }

  /* ====== 正式开打：策略型真人 ====== */
  let upgrades = 0, builds = 0, fails = 0;

  async function ensureCard(page, type) {
    const s = await state(page);
    if (s.buildType !== type) await clickSel(page, '.card[data-type="' + type + '"]');
  }
  async function buildBest(type) {
    const plots = await page.evaluate(() => window.__pt.plots());
    const free = plots.filter(p => !p.occupied);
    if (!free.length) return false;
    const cov = {};
    for (const p of free) cov[p.i] = await page.evaluate(i => window.__pt.coverage(i), p.i);
    free.sort((a, b) => cov[b.i] - cov[a.i]);
    const cand = free[0];
    await ensureCard(page, type);
    const t = (await page.evaluate(() => window.__pt.plotTargets())).find(x => x.i === cand.i);
    const before = await state(page);
    await humanClick(page, t.x, t.y);
    const after = await state(page);
    if (after.towers > before.towers) {
      builds++;
      log('建造 ' + type + ' @plot' + cand.i + '（覆盖 ' + cov[cand.i] + '，金币 ' + before.gold + '→' + after.gold + '）');
      return true;
    }
    fails++;
    log('建造失败 ' + type + ' @plot' + cand.i + ' 金币 ' + before.gold + ' 类型=' + before.buildType);
    return false;
  }
  async function spendDown() {
    for (let guard = 0; guard < 30; guard++) {
      const s = await state(page);
      if (s.over) return;
      const plots = await page.evaluate(() => window.__pt.plots());
      const free = plots.filter(p => !p.occupied).length;
      let type = null;
      if (free > 0) {
        if (s.gold >= 210 && s.wave >= 5) type = 'tesla';
        else if (s.gold >= 150 && s.wave >= 3) type = 'frost';
        else if (s.gold >= 100) type = 'cannon';
      }
      if (type) { if (!(await buildBest(type))) return; continue; }

      // 没地儿建/钱不够 → 升级
      const tw = await page.evaluate(() => window.__pt.towerList());
      const cand = tw.filter(t => t.level < t.maxLevel).sort((a, b) => (a.level - b.level) || (a.range - b.range))[0];
      if (!cand) return;
      const pos = await page.evaluate((x, z) => window.__pt.toScreen(x, 1.5, z), cand.x, cand.z);
      await humanClick(page, pos.x, pos.y);
      const open = await page.evaluate(() => !document.getElementById('detailPanel').classList.contains('hidden'));
      if (!open) { await page.keyboard.press('Escape'); return; }
      const dis = await page.evaluate(() => document.getElementById('btnUpgrade').disabled);
      if (dis) { await page.keyboard.press('Escape'); return; }
      await clickSel(page, '#btnUpgrade');
      upgrades++;
      log('升级 ' + cand.type + '（原 Lv' + cand.level + '）金币 ' + (await state(page)).gold);
    }
  }

  for (let w = 1; w <= 20; w++) {
    if ((await state(page)).over) break;
    await spendDown();

    const st = await state(page);
    if (st.over) break;
    let sp = st.speed;
    let guard = 0;
    while (sp !== 3 && guard++ < 4) { await clickSel(page, '#btnSpeed'); sp = (await state(page)).speed; }

    const btnDis = await page.evaluate(() => document.getElementById('btnNextWave').disabled);
    if (!btnDis) { await clickSel(page, '#btnNextWave'); log('— 开第 ' + (st.wave + 1) + ' 波 —'); }
    // 用快捷键 N 开下一波（真实玩家会这么干）——二选一，这里测按钮；后面测 N
    const t0 = Date.now();
    while (Date.now() - t0 < 120000) {
      const s = await state(page);
      if (s.over) break;
      if (s.waveState === 'idle' && s.wave >= w) break;
      await sleep(400);
    }
    const s = await state(page);
    const fps = await page.evaluate(() => window.__pt.fps());
    report.waves.push({
      wave: s.wave, lives: s.lives, gold: s.gold, score: s.score,
      towers: s.towers, fps, sec: Math.round((Date.now() - t0) / 1000)
    });
    log('第 ' + s.wave + ' 波结束 | 生命 ' + s.lives + ' 金币 ' + s.gold + ' 塔 ' + s.towers + ' fps ' + fps + ' | ' + Math.round((Date.now() - t0) / 1000) + 's');
    if (w === 3) await shot(page, '03-wave3');
    if (w === 8 && !s.over) await shot(page, '04-wave8');
    if (w === 13 && !s.over) await shot(page, '05-wave13');
    if (w === 4 && !s.over) await probeUX(page);
    if (s.over) break;
  }

  /* ====== 中局/结局信息 ====== */
  let mid = await state(page);
  report.metrics.playerResult = { wave: mid.wave, lives: mid.lives, towers: mid.towers, score: mid.score, over: mid.over };
  log('玩家结局: 第 ' + mid.wave + ' 波 / 生命 ' + mid.lives + ' / 塔 ' + mid.towers + ' / 分 ' + mid.score + (mid.over ? '（已结束）' : ''));

  /* ====== 压测：跳到第 18 波 ====== */
  if (!(await state(page)).over) {
    await page.evaluate(() => window.__pt.jumpWave(18));
    const t1 = Date.now();
    while (Date.now() - t1 < 80000) {
      const s = await state(page);
      if (s.over || s.wave >= 19) break;
      await sleep(400);
    }
    const hv = await state(page);
    report.metrics.heavy = { wave: hv.wave, enemies: hv.enemies, lives: hv.lives, fps: await page.evaluate(() => window.__pt.fps()) };
    log('压测 第 ' + hv.wave + ' 波 | 敌 ' + hv.enemies + ' | 生命 ' + hv.lives + ' | fps ' + report.metrics.heavy.fps);
    await shot(page, '08-heavy');
  }

  if (!(await state(page)).over) {
    await page.evaluate(() => { TD.game.lives = 1; });
    const t2 = Date.now();
    while (!(await state(page)).over && Date.now() - t2 < 60000) {
      await page.evaluate(() => { if (TD.game.waveState === 'idle') TD.game.nextWaveTimer = 0.01; });
      await sleep(400);
    }
  }
  await sleep(800);
  await shot(page, '09-end');
  report.metrics.end = await page.evaluate(() => {
    const b = document.getElementById('btnRestart').getBoundingClientRect();
    return {
      title: document.getElementById('endTitle').textContent,
      wave: document.getElementById('endWave').textContent,
      score: document.getElementById('endScore').textContent,
      restartInView: b.top >= 0 && b.bottom <= innerHeight && b.width > 0
    };
  });
  log('结算 ' + JSON.stringify(report.metrics.end));

  report.leaks = await page.evaluate(() => window.__pt.leaks);
  report.kills = await page.evaluate(() => window.__pt.kills);
  report.counts = { builds, upgrades, fails };

  const leakByType = {};
  report.leaks.forEach(t => leakByType[t] = (leakByType[t] || 0) + 1);
  report.metrics.leakByType = leakByType;
  log('漏怪统计 ' + JSON.stringify(leakByType));
  log('击杀统计 ' + JSON.stringify(report.kills));
  log('建造 ' + builds + ' 次 / 升级 ' + upgrades + ' 次 / 失败 ' + fails + ' 次');
  log('报错 ' + report.errors.length);

  /* ====== 小屏布局检查 1366×768 ====== */
  await page.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });
  await sleep(800);
  await page.evaluate(() => window.__pt.hudRects()).then(r => { report.metrics.hudRectsSmall = r; });
  const ov = await page.evaluate(() => {
    const ids = ['hudTop', 'buildCards', 'detailPanel'];
    const rs = ids.map(id => {
      const el = document.getElementById(id);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return { id, x: r.x, y: r.y, w: r.width, h: r.height, vis: cs.display !== 'none' && cs.visibility !== 'hidden' };
    }).filter(Boolean);
    const pairs = [];
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i], b = rs[j];
      if (!a.vis || !b.vis) continue;
      const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
      const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
      if (ox > 2 && oy > 2) pairs.push(a.id + '×' + b.id + ' ' + Math.round(ox) + 'x' + Math.round(oy));
    }
    return { rects: rs.map(r => ({ id: r.id, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) })), overlaps: pairs };
  });
  report.metrics.smallScreen = ov;
  log('1366×768 HUD 重叠: ' + JSON.stringify(ov.overlaps));
  await shot(page, '10-small-screen');

  fs.writeFileSync(OUT, JSON.stringify(report, null, 2), 'utf8');
  log('结果写入 ' + OUT);
  await browser.close();
}

main().catch(e => {
  report.errors.push('[fatal] ' + (e && e.stack || e));
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2), 'utf8');
  console.error(e);
  process.exit(1);
});
