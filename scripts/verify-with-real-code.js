'use strict';

// 用打包产物里**真实的 elevate.js** 跑提权，不做任何手写命令。
//
// 这是唯一有意义的验证：测的是真正会运行的代码。
// 会弹 UAC，请点「是」。

const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = process.argv[2] || path.join(__dirname, '..', 'dist', 'win-unpacked');
const UNPACKED_LIB = path.join(ROOT, 'resources', 'app.asar.unpacked', 'lib');
const ELEVATE = path.join(UNPACKED_LIB, 'elevate.js');
const WORKER = path.join(UNPACKED_LIB, 'launch-worker.js');

console.log('=== 环境 ===');
console.log('目录   =', ROOT);
console.log('elevate =', ELEVATE, fs.existsSync(ELEVATE) ? '[存在]' : '[缺失]');
console.log('worker  =', WORKER, fs.existsSync(WORKER) ? '[存在]' : '[缺失]');

if (!fs.existsSync(ELEVATE) || !fs.existsSync(WORKER)) process.exit(1);

// 关键：必须用「真实的 elevate.js」。
// 但它内部用 process.execPath 当宿主 —— 我们是普通 node 在跑，
// execPath 是 node.exe，这跟应用里跑不一样。
//
// 为了模拟真实情况，用一个包装：临时把 process.execPath 指到打包的 exe。
// Node 的 process.execPath 是只读 getter，所以改用 spawn 一个子进程来模拟。

const stamp = Date.now();
const reqPath = path.join(os.tmpdir(), `amm-real-req-${stamp}.json`);
const resPath = path.join(os.tmpdir(), `amm-real-res-${stamp}.json`);

fs.writeFileSync(reqPath, JSON.stringify({
  gameDir: 'Z:\\amm-no-such-game',
  dll: 'Z:\\no.dll',
  extraDlls: [],
  args: '',
  verifyMs: 100,
  result: resPath,
}), 'utf8');

// 让打包后的 exe 以 node 模式跑一个 driver，
// driver 里 require 真实的 elevate.js 并调用 runElevated
const driverPath = path.join(os.tmpdir(), `amm-driver-${stamp}.js`);
fs.writeFileSync(driverPath, `
'use strict';
const fs = require('fs');
const path = require('path');

const LIB = ${JSON.stringify(UNPACKED_LIB)};
const { runElevated } = require(path.join(LIB, 'elevate.js'));

const log = (m) => { try { fs.appendFileSync(process.env.AMM_DRIVER_LOG, m + '\\n'); } catch {} };

(async () => {
  log('driver started, execPath=' + process.execPath);
  try {
    const r = await runElevated(
      ${JSON.stringify(WORKER)},
      { note: 'driver-test' },
      {
        timeoutMs: 60000,
        onProgress: (m) => log('[progress] ' + m),
      },
    );
    log('SUCCESS: ' + JSON.stringify(r));
  } catch (e) {
    log('FAILED code=' + e.code + ' msg=' + e.message);
  }
})();
`, 'utf8');

const driverLog = path.join(os.tmpdir(), `amm-driver-${stamp}.log`);
const EXE = path.join(ROOT, 'AzurModManager.exe');

console.log('\n=== 用打包 exe 加载真实 elevate.js 跑提权 ===');
console.log('>>> 会弹 UAC，请点「是」\n');

const { spawn } = require('child_process');
const child = spawn(EXE, [driverPath], {
  env: {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    AMM_DRIVER_LOG: driverLog,
  },
  windowsHide: true,
});

let out = '', err = '';
child.stdout.on('data', d => { out += d.toString(); });
child.stderr.on('data', d => { err += d.toString(); });

const t0 = Date.now();
const timer = setTimeout(() => { try { child.kill(); } catch {} }, 120000);

child.on('close', (code) => {
  clearTimeout(timer);
  console.log(`driver 退出码 = ${code}  耗时 = ${Date.now() - t0} ms`);
  if (out.trim()) console.log('stdout:', out.trim().slice(0, 300));
  if (err.trim()) console.log('stderr:', err.trim().slice(0, 400));

  console.log('\n=== driver 日志 ===');
  if (fs.existsSync(driverLog)) {
    const log = fs.readFileSync(driverLog, 'utf8');
    console.log(log);
    if (log.includes('SUCCESS')) console.log('✅ 提权链路通了');
    else console.log('❌ 提权仍然失败');
  } else {
    console.log('(日志不存在 —— driver 没跑起来)');
  }

  for (const p of [reqPath, driverPath, driverLog]) { try { fs.unlinkSync(p); } catch {} }
  try { if (fs.existsSync(resPath)) fs.unlinkSync(resPath); } catch {}
});
