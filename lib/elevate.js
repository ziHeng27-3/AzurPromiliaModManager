'use strict';

/**
 * 提权执行器。
 *
 * 注入游戏进程需要管理员权限，而 Electron 主进程通常以普通用户运行。
 * 做法：把自己 fork 成一个独立 node 进程跑注入脚本，再用 UAC 提权启动它；
 * 结果通过临时 JSON 文件回传。这样 UI 不需要整体提权。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const w32 = require('./win32');

/**
 * 以管理员身份运行一个 node 脚本，等待其结束并读回结果。
 *
 * @param {string} scriptPath  node 脚本绝对路径（由本模块生成）
 * @param {object} payload     传给脚本的 JSON 数据
 * @param {object} opts
 *   - timeoutMs  超时，默认 180000
 *   - onProgress 进度回调 (msg)=>void（从子进程 stdout 逐行转发）
 * @returns {Promise<object>} 脚本写回的 result JSON
 */
function runElevated(scriptPath, payload, opts = {}) {
  const timeoutMs = opts.timeoutMs || 180000;
  const onProgress = opts.onProgress || (() => {});

  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const reqPath = path.join(os.tmpdir(), `amm-req-${stamp}.json`);
  const resPath = path.join(os.tmpdir(), `amm-res-${stamp}.json`);

  fs.writeFileSync(reqPath, JSON.stringify({ ...payload, result: resPath }), 'utf8');

  const nodeExe = process.execPath;
  const args = [scriptPath, reqPath];

  // process.execPath 在 Electron 里是 electron.exe。
  // Electron 会把 `electron.exe xxx.js` 当成「加载一个 app」而不是「跑一个 Node 脚本」，
  // 结果就是子进程挂在那里什么都不做，最后超时。
  // 加 ELECTRON_RUN_AS_NODE=1 让它以纯 Node 模式执行。
  const childEnv = { ...process.env, ELECTRON_RUN_AS_NODE: '1' };

  return new Promise((resolve, reject) => {
    let settled = false;
    let timer = null;          // 先声明，finish() 里可能比赋值更早被调用
    let child = null;

    const cleanup = () => {
      for (const p of [reqPath]) { try { fs.unlinkSync(p); } catch { /* ignore */ } }
    };
    const finish = (fn, v) => {
      if (settled) return;
      settled = true;
      if (timer) { try { clearTimeout(timer); } catch { /* ignore */ } }
      cleanup();
      fn(v);
    };

    // 已经提权：直接 spawn
    if (w32.isElevated()) {
      child = spawn(nodeExe, args, {
        windowsHide: true,
        env: childEnv,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      child.stdout.on('data', d => onProgress(d.toString().trimEnd()));
      child.stderr.on('data', d => onProgress(d.toString().trimEnd()));
      timer = setTimeout(() => {
        try { child.kill(); } catch { /* ignore */ }
        const err = new Error('注入进程超时未返回');
        err.code = 'timeout';
        finish(reject, err);
      }, timeoutMs);
      child.on('close', () => readResult(resPath, finish, resolve, reject));
      child.on('error', e => finish(reject, new Error('无法启动注入进程: ' + e.message)));
      return;
    }

    // 未提权：用 PowerShell 的 Start-Process -Verb RunAs
    // 注意：必须用 spawn（异步），不能用 spawnSync——
    // spawnSync 会阻塞 Electron 主进程，界面整个卡死，Windows 判为「未响应」。
    const cmd = [
      `$ErrorActionPreference='Stop'`,
      // 提权后的进程不继承当前 shell 的环境变量，显式带上
      `$env:ELECTRON_RUN_AS_NODE='1'`,
      `$p = Start-Process -FilePath '${esc(nodeExe)}' -ArgumentList '${esc(scriptPath)}','${esc(reqPath)}' ` +
      `-Verb RunAs -WindowStyle Hidden -PassThru`,
      `$p.WaitForExit()`,
      `exit $p.ExitCode`,
    ].join('; ');

    timer = setTimeout(() => {
      // 超时了，但游戏可能已经起来了。检查一下再给结论。
      let gameUp = false;
      try {
        const w = require('./win32');
        const names = require('./regions').GAME_PROCESS_NAMES;
        gameUp = names.some(n => w.findProcesses(n).length > 0);
      } catch { /* ignore */ }

      const detail = gameUp
        ? '注入流程超时，但游戏进程已经在运行。Mod 可能已经加载成功，先看游戏里有没有效果；如果无效，重启一次。'
        : '提权执行超时，游戏没有启动。可能是 UAC 窗口没点，或者被杀毒软件拦了。';

      const e = new Error(detail);
      e.code = 'timeout';
      e.gameUp = gameUp;
      finish(reject, e);
    }, timeoutMs);

    const ps = spawn('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', cmd,
    ], { windowsHide: true });

    let stderr = '';
    ps.stderr.on('data', (d) => {
      const s = d.toString();
      stderr += s;
      onProgress(s.trimEnd());
    });
    ps.stdout.on('data', (d) => onProgress(d.toString().trimEnd()));

    ps.on('error', (e) => {
      finish(reject, new Error('提权失败: ' + e.message));
    });

    ps.on('close', (code) => {
      if (code !== 0) {
        const err = stderr.trim();
        // 用户点了「否」：PowerShell 抛 NativeErrorCode 1223
        if (/1223|取消|cancel/i.test(err) || code === 1) {
          finish(reject, Object.assign(new Error('已取消管理员权限确认，游戏没有启动'), { code: 'cancelled' }));
          return;
        }
        finish(reject, new Error('提权执行失败: ' + (err || `exit ${code}`)));
        return;
      }
      readResult(resPath, finish, resolve, reject);
    });
  });
}

function readResult(resPath, finish, resolve, reject) {
  let out = null;
  try {
    if (fs.existsSync(resPath)) {
      out = JSON.parse(fs.readFileSync(resPath, 'utf8'));
      fs.unlinkSync(resPath);
    }
  } catch { /* ignore */ }

  if (!out) {
    finish(reject, new Error('注入进程没有返回结果（可能被 UAC 拒绝或中途崩溃）'));
    return;
  }
  finish(resolve, out);
}

function esc(s) {
  return String(s).replace(/'/g, "''");
}

module.exports = { runElevated };
