/* =========================================================================
 * levelcheck.cjs — 逐关体检：平台数量/覆盖率/路径长度/报错 + 截图
 *   NODE_PATH='D:\GitSvn\Babylon.js\node_modules' node tools/levelcheck.cjs
 * ========================================================================= */
const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer');

const ROOT = path.resolve(__dirname, '..');
const INDEX = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/');
const SHOT_DIR = path.join(process.env.TEMP || '.', 'neontd-play');
fs.mkdirSync(SHOT_DIR, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=1600,900']
  });
  const out = [];
  for (let n = 1; n <= 4; n++) {
    const page = await browser.newPage();
    await page.setViewport({ width: 1600, height: 900 });
    const errs = [];
    page.on('pageerror', e => errs.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });

    await page.goto(INDEX + '?level=' + n, { waitUntil: 'load' });
    await page.waitForFunction('window.TD && TD.game', { timeout: 30000 });
    await sleep(1400);

    const info = await page.evaluate(() => {
      const g = TD.game, c = TD.CONFIG;
      const covs = g.plots.map(p => p.cov || 0).sort((a, b) => a - b);
      return {
        level: c.levelIndex + 1,
        name: c.level.name,
        mapHalf: c.mapHalf,
        pathPoints: c.path.length,
        pathLen: Math.round(TD.pathLength ? TD.pathLength() : 0),
        plots: g.plots.length,
        covMin: covs[0], covMed: covs[covs.length >> 1], covMax: covs[covs.length - 1],
        gold: g.gold, lives: g.lives,
        hpBase: c.hpBase, speedBase: c.speedBase,
        radius: Math.round(g.camera.radius),
        towersMaxLv: Math.max(...TD.TOWER_ORDER.map(id => TD.TOWERS[id].levels.length))
      };
    });
    await page.screenshot({ path: path.join(SHOT_DIR, 'lv' + n + '-start.png') });

    // 开一局跑 3 波，确认能正常推进
    await page.click('#btnStart');
    await sleep(600);
    await page.evaluate(() => { TD.game.speed = 3; });
    for (let w = 0; w < 3; w++) {
      await page.evaluate(() => { if (!TD.game.over) TD.game.nextWave(); });
      await sleep(8000);
    }
    await page.screenshot({ path: path.join(SHOT_DIR, 'lv' + n + '-wave.png') });
    const st = await page.evaluate(() => ({
      wave: TD.game.wave, lives: TD.game.lives, enemies: TD.game.enemies.length, gold: TD.game.gold
    }));
    info.run = st;
    info.errors = errs;
    out.push(info);
    await page.close();
  }

  fs.writeFileSync(path.join(__dirname, 'levelcheck-out.json'), JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
})();
