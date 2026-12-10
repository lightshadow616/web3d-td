/* 冒烟测试：用 Puppeteer 在无头 Chromium 里真跑一遍游戏
 * 用法：
 *   $env:NODE_PATH='D:\GitSvn\Babylon.js\node_modules'
 *   node tools/smoke-test.cjs
 */
const path = require('path');
const fs = require('fs');
const os = require('os');

const OUT = path.join(os.tmpdir(), 'neontd-test');
fs.mkdirSync(OUT, { recursive: true });

const ROOT = path.resolve(__dirname, '..');
const URL = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const puppeteer = require('puppeteer');

  const errors = [];
  const warns = [];
  const browser = await puppeteer.launch({
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--no-sandbox'
    ]
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1366, height: 820 });
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
  page.on('console', (m) => {
    const t = m.type();
    if (t === 'error') errors.push('CONSOLE: ' + m.text());
    else if (t === 'warning') warns.push(m.text());
  });

  await page.goto(URL, { waitUntil: 'load' });
  await sleep(3500);

  const info = await page.evaluate(() => {
    const g = window.TD && window.TD.game;
    return {
      hasTD: !!window.TD,
      hasGame: !!g,
      plots: g ? g.plots.length : -1,
      fps: g ? Math.round(g.engine.getFps()) : -1,
      webgl: g ? g.engine.webGLVersion : -1,
      pathLen: g ? Math.round(g.world.pathTotal) : -1
    };
  });
  console.log('[init]', JSON.stringify(info));
  await page.screenshot({ path: path.join(OUT, '01-start.png') });

  await page.click('#btnStart');
  await sleep(900);

  /* ---------- 1) 真实鼠标点击建造（验证 DOM 选卡 + 3D 拾取） ---------- */
  await page.click('.card[data-type="cannon"]');
  const target = await page.evaluate(() => {
    const g = window.TD.game;
    const engine = g.engine, scene = g.scene, canvas = engine.getRenderingCanvas();
    const rect = canvas.getBoundingClientRect();
    // 选一个靠上半屏、离出生点最近、屏幕坐标安全的平台
    const list = g.plots.map((p, i) => ({
      i,
      d: Math.hypot(p.x + 19, p.z + 16)
    })).sort((a, b) => a.d - b.d);
    for (const item of list) {
      const p = g.plots[item.i];
      const vp = g.camera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight());
      const c = BABYLON.Vector3.Project(p.position, BABYLON.Matrix.Identity(), scene.getTransformMatrix(), vp);
      const sx = rect.left + (c.x / engine.getRenderWidth()) * rect.width;
      const sy = rect.top + (c.y / engine.getRenderHeight()) * rect.height;
      if (sx > 120 && sx < rect.width - 300 && sy > 130 && sy < rect.height - 220) {
        return { index: item.i, x: sx, y: sy };
      }
    }
    return null;
  });

  let clickBuild = null;
  if (target) {
    await page.mouse.click(target.x, target.y);
    await sleep(400);
    clickBuild = await page.evaluate((i) => {
      const g = window.TD.game;
      return {
        occupied: g.plots[i].occupied,
        towers: g.towers.length,
        gold: g.gold,
        selected: !!g.selectedTower
      };
    }, target.index);
  }
  console.log('[clickBuild]', JSON.stringify({ target, clickBuild }));

  /* ---------- 2) 批量补塔 + 开局 ---------- */
  const built = await page.evaluate(() => {
    const g = window.TD.game;
    g.gold = 4000;
    const types = ['cannon', 'frost', 'tesla'];
    const free = g.plots
      .map((p, i) => ({ i, d: Math.hypot(p.x + 19, p.z + 16), p }))
      .filter((o) => !o.p.occupied)
      .sort((a, b) => a.d - b.d);
    let n = 0;
    for (let k = 0; k < Math.min(8, free.length); k++) {
      g.buildType = types[k % 3];
      g.tryBuild(free[k].p);
      if (free[k].p.occupied) n++;
    }
    g.buildType = null;
    g.speed = 3;
    g.startWave();
    return { built: n, towers: g.towers.length };
  });
  console.log('[build]', JSON.stringify(built));

  /* ---------- 3) 跑完第一波：验证索敌、开火、击杀、结算 ---------- */
  await sleep(9000);
  const mid = await page.evaluate(() => {
    const g = window.TD.game;
    return {
      wave: g.wave,
      waveState: g.waveState,
      enemies: g.enemies.length,
      projectiles: g.projectiles.length,
      score: g.score,
      gold: g.gold,
      lives: g.lives,
      towers: g.towers.length
    };
  });
  console.log('[combat]', JSON.stringify(mid));
  await page.screenshot({ path: path.join(OUT, '02-battle.png') });

  await sleep(14000);
  const afterWave1 = await page.evaluate(() => {
    const g = window.TD.game;
    return {
      wave: g.wave,
      waveState: g.waveState,
      enemies: g.enemies.length,
      score: g.score,
      gold: g.gold,
      lives: g.lives,
      fps: Math.round(g.engine.getFps())
    };
  });
  console.log('[afterWave1]', JSON.stringify(afterWave1));

  /* ---------- 4) 升级 / 出售 / 暂停 / 加速 ---------- */
  const actions = await page.evaluate(() => {
    const g = window.TD.game;
    g.gold = 9999;
    const t = g.towers[0];
    g.selectTower(t);
    g.upgradeSelected();
    const lv2 = t.level;
    g.upgradeSelected();
    const lv3 = t.level;
    g.upgradeSelected();
    const stayed = t.level === 3;
    g.cycleSpeed();
    const speed1 = g.speed;
    g.togglePause();
    const paused = g.paused;
    g.togglePause();
    g.selectTower(g.towers[1]);
    g.sellSelected();
    return { lv2, lv3, stayed, speed1, paused, towersLeft: g.towers.length };
  });
  console.log('[actions]', JSON.stringify(actions));

  /* ---------- 5) 后期压力（第 9 波）----------
   */
  await page.evaluate(() => {
    const g = window.TD.game;
    g.wave = 8;
    g.gold = 99999;
    g.startWave();
  });
  await sleep(16000);
  const late = await page.evaluate(() => {
    const g = window.TD.game;
    return {
      wave: g.wave,
      enemies: g.enemies.length,
      lives: g.lives,
      score: g.score,
      meshes: g.scene.meshes.length,
      materials: g.scene.materials.length,
      particles: g.scene.particleSystems.length,
      fps: Math.round(g.engine.getFps())
    };
  });
  console.log('[wave9]', JSON.stringify(late));
  await page.screenshot({ path: path.join(OUT, '03-late.png') });

  /* ---------- 6) 结算界面 ---------- */
  await page.evaluate(() => {
    const g = window.TD.game;
    g.lives = 1;
    g.onEnemyLeak({ reachDamage: 5, goldValue: 0 });
  });
  await sleep(700);
  const over = await page.evaluate(() => ({
    over: TD.game.over,
    overlayVisible: !document.getElementById('overlay').classList.contains('hidden'),
    endTitle: document.getElementById('endTitle').textContent,
    restartVisible: !!document.getElementById('btnRestart').offsetParent
  }));
  console.log('[gameover]', JSON.stringify(over));
  await page.screenshot({ path: path.join(OUT, '04-over.png') });

  console.log('[errors]', errors.length, JSON.stringify(errors.slice(0, 8)));
  console.log('[warns]', warns.length, JSON.stringify(warns.slice(0, 5)));
  console.log('[shots]', OUT);

  await browser.close();
  process.exit(errors.length ? 1 : 0);
})().catch((e) => {
  console.error('FATAL', e);
  process.exit(3);
});
