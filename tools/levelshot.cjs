/* =========================================================================
 * levelshot.cjs — 每关布局俯视图（隐藏遮罩，纯看赛道与平台位置）
 * ========================================================================= */
const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer');

const ROOT = path.resolve(__dirname, '..');
const INDEX = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/');
const SHOT = path.join(process.env.TEMP || '.', 'neontd-play');
fs.mkdirSync(SHOT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=1600,1100']
  });
  for (let n = 1; n <= 4; n++) {
    const page = await browser.newPage();
    await page.setViewport({ width: 1100, height: 1100 });
    await page.goto(INDEX + '?level=' + n, { waitUntil: 'load' });
    await page.waitForFunction('window.TD && TD.game', { timeout: 30000 });
    await sleep(1200);
    await page.click('#btnStart');
    await sleep(900);
    await page.evaluate(() => {
      const m = document.getElementById('modal');
      if (m) m.style.display = 'none';
      const fx = document.getElementById('fx');
      if (fx) fx.style.display = 'none';
      const hud = document.getElementById('hud');
      if (hud) hud.style.opacity = '.25';
      const cards = document.getElementById('cards');
      if (cards) cards.style.opacity = '.2';
      const self = TD.game;
      self.paused = true;
      const cam = self.camera;
      cam.alpha = -Math.PI / 2;
      cam.beta = 0.22;
      cam.radius = TD.CONFIG.camera.radius * 1.14;
      if (cam.target) cam.target.set(0, 0, 0);
    });
    await sleep(900);
    await page.screenshot({ path: path.join(SHOT, 'map-lv' + n + '.png') });
    await page.close();
  }
  await browser.close();
  console.log('done');
})();
