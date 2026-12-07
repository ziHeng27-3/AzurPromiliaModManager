// 截图验证：加载真实 ui/index.html + 真实 app.js，切到冲突页并截图。
'use strict';

const path = require('path');
const fs = require('fs');
const { app, BrowserWindow } = require('electron');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(__dirname, 'out');

app.disableHardwareAcceleration();   // 无 GPU 的机器上也能跑

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });

  const win = new BrowserWindow({
    width: 1280,
    height: 940,
    show: false,
    backgroundColor: '#f8f4ed',
    webPreferences: {
      preload: path.join(__dirname, 'preload-mock.js'),
      contextIsolation: false,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const errors = [];
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 2) errors.push(message);
  });
  win.webContents.on('preload-error', (_e, p, err) => errors.push('preload: ' + err.message));

  await win.loadFile(path.join(ROOT, 'ui', 'index.html'));
  await new Promise(r => setTimeout(r, 900));   // 等 init() 跑完

  // 切到冲突页
  await win.webContents.executeJavaScript(`
    (() => {
      const btn = [...document.querySelectorAll('.nav-item')].find(b => b.dataset.view === 'conflicts');
      if (!btn) return 'no-nav';
      btn.click();
      return 'ok';
    })()
  `);
  await new Promise(r => setTimeout(r, 900));

  const info = await win.webContents.executeJavaScript(`
    (() => {
      const view = document.getElementById('view-conflicts');
      const items = document.querySelectorAll('.cf-item');
      const sev = [...items].map(e => e.className.replace('cf-item ', ''));
      return {
        active: view ? view.classList.contains('active') : false,
        summary: (document.getElementById('conflictSummary') || {}).textContent,
        count: items.length,
        sev,
        badge: (document.getElementById('conflictBadge') || {}).textContent,
        badgeHidden: (document.getElementById('conflictBadge') || {}).hidden,
        firstItemHtml: items[0] ? items[0].outerHTML.slice(0, 400) : null,
      };
    })()
  `);
  console.log(JSON.stringify(info, null, 2));
  if (errors.length) console.log('页面报错：', errors.slice(0, 10));

  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(OUT, 'conflicts.png'), img.toPNG());
  console.log('截图 →', path.join(OUT, 'conflicts.png'));

  // 再截一张整窗（先强制回暖色，避免上一次跑测试留下的主题记忆）
  win.show();
  await win.webContents.executeJavaScript(`
    (() => {
      const b = document.querySelector('.theme-btn[data-theme="warm"]');
      if (b) b.click();
      return true;
    })()
  `);
  await new Promise(r => setTimeout(r, 400));
  const img2 = await win.webContents.capturePage();
  fs.writeFileSync(path.join(OUT, 'window.png'), img2.toPNG());
  console.log('截图 →', path.join(OUT, 'window.png'));

  // 暗色主题也要看一眼：三档配色在深底上容易糊
  await win.webContents.executeJavaScript(`
    (() => {
      const b = document.querySelector('.theme-btn[data-theme="cool"]');
      if (b) b.click();
      return true;
    })()
  `);
  await new Promise(r => setTimeout(r, 500));
  const img3 = await win.webContents.capturePage();
  fs.writeFileSync(path.join(OUT, 'window-cool.png'), img3.toPNG());
  console.log('截图 →', path.join(OUT, 'window-cool.png'));

  app.quit();
});
