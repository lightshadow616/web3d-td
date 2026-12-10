/* 关卡选择面板快检：当前关卡高亮、无锁、点击可切换 */
const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer');
const ROOT = path.resolve(__dirname, '..');
const INDEX = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/');
const SHOT = path.join(process.env.TEMP || '.', 'neontd-play');
fs.mkdirSync(SHOT, { recursive: true });
(async () => {
  const b = await puppeteer.launch({ headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const p = await b.newPage();
  await p.setViewport({ width: 1400, height: 900 });
  await p.goto(INDEX + '?level=3', { waitUntil: 'load' });
  await p.waitForFunction('window.TD && TD.game');
  await new Promise(r => setTimeout(r, 1400));
  const info = await p.evaluate(() => {
    return [...document.querySelectorAll('.level-card')].map(c => ({
      text: c.querySelector('b').textContent,
      cls: c.className,
      em: c.querySelector('em').textContent
    }));
  });
  console.log(JSON.stringify(info, null, 1));
  await p.screenshot({ path: path.join(SHOT, 'level-select.png') });
  await b.close();
})();
