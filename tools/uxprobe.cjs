/* 近距离观察炮塔造型 + 验证滚轮缩放/热键/暂停禁建 */
const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer');
const ROOT = path.resolve(__dirname, '..');
const URL = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/');
const SHOT = path.join(process.env.TEMP || '.', 'neontd-play');
fs.mkdirSync(SHOT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'],
    defaultViewport: { width: 1600, height: 900, deviceScaleFactor: 1 }
  });
  const page = await browser.newPage();
  const out = {};
  page.on('pageerror', e => (out.err = (out.err || []).concat(e.message)));
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => window.TD && TD.game, { timeout: 30000 });
  await sleep(2400);
  await page.evaluate(() => document.getElementById('btnStart').click());
  await sleep(500);

  // 直接放三种塔，看造型
  await page.evaluate(() => {
    const g = TD.game;
    const free = g.plots.filter(p => !p.occupied);
    const pick = (i) => free[i];
    g.gold = 9999;
    ['cannon', 'frost', 'tesla'].forEach((t, i) => {
      g.buildType = t;
      g.tryBuild(pick(i * 3));
    });
    g.buildType = null;
  });
  await sleep(600);

  // 滚轮缩放（在 canvas 上派发真实 wheel 事件）
  out.radius0 = await page.evaluate(() => +TD.game.camera.radius.toFixed(2));
  await page.mouse.move(800, 470);
  for (let i = 0; i < 5; i++) { await page.mouse.wheel({ deltaY: -200 }); await sleep(80); }
  await sleep(500);
  out.radius1 = await page.evaluate(() => +TD.game.camera.radius.toFixed(2));

  // 也试试 DOM 事件
  if (Math.abs(out.radius1 - out.radius0) < 0.5) {
    await page.evaluate(() => {
      const c = document.getElementById('renderCanvas');
      for (let i = 0; i < 5; i++) {
        c.dispatchEvent(new WheelEvent('wheel', { deltaY: -200, bubbles: true, cancelable: true, clientX: 800, clientY: 470 }));
      }
    });
    await sleep(500);
    out.radius2 = await page.evaluate(() => +TD.game.camera.radius.toFixed(2));
  }

  // 近景截图
  await page.evaluate(() => { const c = TD.game.camera; c.radius = 26; c.beta = 1.05; c.target.set(0, 0, 0); });
  await sleep(600);
  await page.screenshot({ path: path.join(SHOT, 'x1-closeup.png') });

  await page.evaluate(() => { const c = TD.game.camera; c.radius = 34; c.beta = 1.15; c.target.set(-6, 0, -8); });
  await sleep(600);
  await page.screenshot({ path: path.join(SHOT, 'x2-closeup2.png') });

  // 复位 + 热键
  await page.evaluate(() => { const c = TD.game.camera; c.radius = 57; c.beta = 0.87; c.target.set(0, 0, 1); });
  await sleep(400);
  await page.keyboard.press('Digit1');
  out.hot1 = await page.evaluate(() => TD.game.buildType);
  await page.keyboard.press('Digit2');
  out.hot2 = await page.evaluate(() => TD.game.buildType);
  await page.keyboard.press('Escape');
  out.hotEsc = await page.evaluate(() => TD.game.buildType);

  // 暂停时点平台能否建造
  await page.keyboard.press('Space');
  out.paused = await page.evaluate(() => TD.game.paused);
  const p0 = await page.evaluate(() => {
    const p = TD.game.plots.find(x => !x.occupied);
    const s = TD.game.scene, e = s.getEngine();
    const v = BABYLON.Vector3.Project(new BABYLON.Vector3(p.x, 0.12, p.z), BABYLON.Matrix.Identity(),
      s.getTransformMatrix(), s.activeCamera.viewport.toGlobal(e.getRenderWidth(), e.getRenderHeight()));
    return { x: v.x, y: v.y, towers: TD.game.towers.length, i: p.index };
  });
  await page.evaluate(() => { TD.game.buildType = 'cannon'; TD.game.gold = 9999; TD.game.selectBuildType('cannon', true); });
  await page.mouse.click(p0.x, p0.y);
  await sleep(300);
  out.buildWhilePaused = await page.evaluate(() => TD.game.towers.length) - p0.towers;
  await page.keyboard.press('Space');
  out.resumed = await page.evaluate(() => !TD.game.paused);

  // 建塔前是否有射程预览（悬停平台时）
  out.rangePreviewExists = await page.evaluate(() => {
    let n = 0;
    TD.game.scene.meshes.forEach(m => { if (/preview|tPreview|rangePreview/i.test(m.name)) n++; });
    return n;
  });

  fs.writeFileSync(path.join(__dirname, 'uxprobe-out.json'), JSON.stringify(out, null, 2), 'utf8');
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
