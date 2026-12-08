'use strict';

// 快速检查提权链路是否通。
//
// 用法：node scripts/probe-elevate.js
//
// 会弹 UAC，请点「是」。
//
// 检查三件事：
//   1. process.execPath 是什么（源码跑 vs 打包后跑不一样）
//   2. 用 cmd 包装能否把 ELECTRON_RUN_AS_NODE 传进提权进程
//   3. 结果文件能否写回
//
// 如果这是打包后的 exe 在跑，用 scripts/verify-with-real-code.js 更贴近真实场景。

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const stamp = Date.now();
const probePath = path.join(os.tmpdir(), `amm-probe-${stamp}.js`);
const reqPath = path.join(os.tmpdir(), `amm-probe-req-${stamp}.json`);
const resPath = path.join(os.tmpdir(), `amm-probe-res-${stamp}.json`);
const logPath = path.join(os.tmpdir(), `amm-probe-log-${stamp}.txt`);

// 探针：把收到的环境与参数写进日志，结果写进 resPath
fs.writeFileSync(probePath, `
'use strict';
const fs = require('fs');
const log = ${JSON.stringify(logPath)};
const line = (m) => { try { fs.appendFileSync(log, m + '\\n'); } catch {} };
line('runAsNode = ' + (process.env.ELECTRON_RUN_AS_NODE || '(缺失)'));
line('execPath  = ' + process.execPath);
line('argv      = ' + JSON.stringify(process.argv.slice(1)));
fs.writeFileSync(process.argv[3], JSON.stringify({
  ok: true,
  runAsNode: process.env.ELECTRON_RUN_AS_NODE || null,
  execPath: process.execPath,
}), 'utf8');
`, 'utf8');

fs.writeFileSync(reqPath, JSON.stringify({ hello: 'world' }), 'utf8');

const nodeExe = process.execPath;
const esc = (s) => String(s).replace(/'/g, "''");

// 正确写法：cmd 当提权目标，由 cmd 设置环境变量再拉起 exe
const cmd = [
  `$ErrorActionPreference='Stop'`,
  `$res = '${esc(resPath)}'`,
  `$inner = 'set ELECTRON_RUN_AS_NODE=1&& "' + '${esc(nodeExe)}' + '" "' + '${esc(probePath)}' + '" "' + '${esc(reqPath)}' + '" "' + '${esc(resPath)}' + '"'`,
  `$p = Start-Process -FilePath "$env:SystemRoot\\System32\\cmd.exe" -ArgumentList '/c', $inner -Verb RunAs -WindowStyle Hidden -PassThru`,
  `$deadline = [DateTime]::UtcNow.AddSeconds(25)`,
  `while ([DateTime]::UtcNow -lt $deadline) {`,
  `  if (Test-Path -LiteralPath $res) { Write-Output 'RESULT_READY'; exit 0 }`,
  `  Start-Sleep -Milliseconds 150`,
  `}`,
  `Write-Output 'TIMEOUT'; exit 77`,
].join('; ');

console.log('宿主 =', nodeExe);
console.log('探针 =', probePath);
console.log('\n>>> 会弹 UAC，请点「是」\n');

const t0 = Date.now();
const ps = spawn('powershell.exe', [
  '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', cmd,
], { windowsHide: true });

let out = '', err = '';
ps.stdout.on('data', d => { out += d.toString(); });
ps.stderr.on('data', d => { err += d.toString(); });

ps.on('close', (code) => {
  const ms = Date.now() - t0;
  console.log(`退出码 = ${code}   耗时 = ${ms} ms`);
  if (out.trim()) console.log('stdout:', out.trim());
  if (err.trim()) console.log('stderr:', err.trim().slice(0, 400));

  console.log('\n=== 判定 ===');
  if (code === 0 && fs.existsSync(resPath)) {
    console.log('✅ 提权链路正常');
    console.log('   子进程:', fs.readFileSync(resPath, 'utf8'));
    const r = JSON.parse(fs.readFileSync(resPath, 'utf8'));
    if (r.runAsNode === '1') console.log('   ✅ ELECTRON_RUN_AS_NODE 已正确传递');
    else console.log('   ❌ ELECTRON_RUN_AS_NODE 没有传进去（这就是「点了没反应」的原因）');
  } else if (code === 77) {
    console.log('❌ 超时 —— UAC 没人点，或提权后进程没跑起来');
  } else {
    console.log('❌ 失败');
  }

  if (fs.existsSync(logPath)) {
    console.log('\n=== 探针日志 ===');
    console.log(fs.readFileSync(logPath, 'utf8'));
  }

  for (const p of [probePath, reqPath, resPath, logPath]) { try { fs.unlinkSync(p); } catch {} }
});
