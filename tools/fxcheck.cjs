/* =========================================================================
 * fxcheck.cjs — 30 秒内验证「胜利 / 失败」结算特效与历史最佳存档
 *   NODE_PATH='D:\GitSvn\Babylon.js\node_modules' node tools/fxcheck.cjs
 * ========================================================================= */
const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer');

const ROOT = path.resolve(__dirname, '..');
const URL = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/');
const SHOT_DIR = path.join(process.env.TEMP || '.', 'neontd-play');
fs.mkdirSync(SHOT_DIR, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=1600,900', '--disable-web-security']
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1600, height: 900 });
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });

  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction('window.TD && TD.game', { timeout: 30000 });
  await sleep(1200);
  await page.screenshot({ path: path.join(SHOT_DIR, 'fx-00-start.png') });

  // ---- 胜利 ----
  await page.evaluate(() => {
    const g = TD.game;
    g.started = true;
    g.el.overlay.classList.add('hidden');
    g.score = 44558; g.wave = 20; g.kills = 870; g.leaks = 0; g.playTime = 470;
    g.win();
  });
  await sleep(420);
  await page.screenshot({ path: path.join(SHOT_DIR, 'fx-01-win-early.png') });
  await sleep(1300);
  await page.screenshot({ path: path.join(SHOT_DIR, 'fx-02-win-mid.png') });
  const winInfo = await page.evaluate(() => ({
    cls: document.getElementById('modalEnd').className,
    fxShown: getComputedStyle(document.getElementById('fx')).display,
    meta: document.getElementById('endMeta').textContent,
    best: document.getElementById('bestLine').textContent,
    store: { s: localStorage.getItem('neontd.bestScore'), w: localStorage.getItem('neontd.bestWave') }
  }));
  await sleep(2600);
  const fxAfter = await page.evaluate(() => getComputedStyle(document.getElementById('fx')).display);

  // ---- 失败 ----
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction('window.TD && TD.game', { timeout: 30000 });
  await sleep(900);
  await page.evaluate(() => {
    const g = TD.game;
    g.started = true;
    g.el.overlay.classList.add('hidden');
    g.score = 3120; g.wave = 7; g.kills = 96; g.leaks = 6; g.playTime = 96; g.lives = 0;
    g.gameOver();
  });
  await sleep(380);
  await page.screenshot({ path: path.join(SHOT_DIR, 'fx-03-lose-early.png') });
  await sleep(1100);
  await page.screenshot({ path: path.join(SHOT_DIR, 'fx-04-lose-mid.png') });
  const loseInfo = await page.evaluate(() => ({
    cls: document.getElementById('modalEnd').className,
    meta: document.getElementById('endMeta').textContent,
    best: document.getElementById('bestLine').textContent
  }));

  console.log(JSON.stringify({ winInfo, fxHiddenAfter: fxAfter, loseInfo, errors: errs }, null, 2));
  await browser.close();
})();
