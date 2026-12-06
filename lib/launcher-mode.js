'use strict';

/**
 * 经由官方启动器注入。
 *
 * 流程：
 *   1. 用 ShellExecuteW 打开 launcher.exe（参数 source=2）
 *   2. 你在启动器里点「开始游戏」
 *   3. 轮询等 AzurPromilia.exe 出现
 *   4. 一出现立刻注入 d3d11.dll 与附加 DLL
 *   5. 继续盯一段时间，处理游戏自我重启
 *
 * 与「直接启动」的区别：
 *   这条路径不改游戏命令行，由启动器决定怎么起游戏。
 *   适合直接启动在某些机器上不正常的场景。
 */

const fs = require('fs');
const path = require('path');
const w32 = require('./win32');

const LAUNCHER_ARGS = 'source=2';
const GAME_NAMES = ['AzurPromilia', 'AzurPromiliaJP'];

function injectInto(pid, dll, extraDlls, onProgress) {
  const item = { pid, main: null, extras: [] };

  try {
    const r = w32.injectDll(pid, dll);
    item.main = { base: r.baseHex };
    if (onProgress) onProgress(`✓ 主加载器已注入（基址 ${r.baseHex}）`);
  } catch (e) {
    item.main = { error: e.message };
    if (onProgress) onProgress(`✗ 主加载器注入失败：${e.message}`);
    return item;
  }

  for (const d of extraDlls || []) {
    const name = path.basename(d);
    try {
      const rb = w32.injectDll(pid, d);
      item.extras.push({ file: name, base: rb.baseHex });
      if (onProgress) onProgress(`✓ 附加模块 ${name} 已注入`);
    } catch (e) {
      item.extras.push({ file: name, error: e.message });
      if (onProgress) onProgress(`! 附加模块 ${name} 注入失败：${e.message}`);
    }
  }
  return item;
}

/**
 * @param {object} opts
 *   - launcher     launcher.exe 路径
 *   - dll          主加载器
 *   - extraDlls    附加 DLL
 *   - waitSec      等游戏进程的超时秒数，默认 300
 *   - handOverMs   注入后继续监视的毫秒数，默认 30000
 *   - onProgress   进度回调
 */
async function launchViaLauncherAndInject(opts = {}) {
  const { launcher, dll } = opts;
  if (!launcher || !fs.existsSync(launcher)) throw new Error('找不到 launcher.exe: ' + launcher);
  if (!dll || !fs.existsSync(dll)) throw new Error('找不到加载器: ' + dll);

  const extraDlls = (opts.extraDlls || []).filter(d => d && fs.existsSync(d));
  const waitSec = opts.waitSec || 300;
  const handOverMs = opts.handOverMs == null ? 30000 : opts.handOverMs;
  const onProgress = opts.onProgress || (() => {});

  const startedAt = Date.now();
  const steps = [];

  // 1) 打开启动器
  onProgress('打开官方启动器…');
  let launcherPid = null;
  try {
    launcherPid = w32.shellStart(launcher, LAUNCHER_ARGS, path.dirname(launcher), {});
    steps.push({ step: 'launcher', pid: launcherPid });
    onProgress(`启动器已打开${launcherPid ? `（PID ${launcherPid}）` : ''}，请在启动器里点「开始游戏」`);
  } catch (e) {
    throw new Error('启动启动器失败：' + e.message);
  }

  // 2) 等游戏进程
  onProgress(`等待游戏进程（最多 ${waitSec} 秒）…`);
  const hit = await w32.waitForProcess(GAME_NAMES, { timeoutMs: waitSec * 1000, pollMs: 20 });
  if (!hit) throw new Error(`等待 ${waitSec} 秒后游戏未出现，请在启动器里点「开始游戏」`);

  steps.push({ step: 'game-found', pid: hit.pid });
  onProgress(`检测到游戏进程 ${hit.name}（PID ${hit.pid}）`);

  const seen = [hit.pid];
  const injections = [injectInto(hit.pid, dll, extraDlls, onProgress)];

  // 3) handover：游戏可能自我重启
  if (handOverMs > 0) {
    const deadline = Date.now() + handOverMs;
    onProgress(`监视 ${Math.round(handOverMs / 1000)} 秒，等待可能的进程重启…`);
    while (Date.now() < deadline) {
      const left = deadline - Date.now();
      const np = await w32.waitForProcess(GAME_NAMES, {
        skip: seen,
        timeoutMs: Math.min(left, 1500),
        pollMs: 50,
      });
      if (!np) { if (left <= 1500) break; continue; }
      seen.push(np.pid);
      onProgress(`检测到游戏重启（PID ${np.pid}），重新注入…`);
      injections.push(injectInto(np.pid, dll, extraDlls, onProgress));
    }
  }

  await new Promise(r => setTimeout(r, 1200));
  const alive = seen.filter(pid => w32.isAlive(pid));
  const mainOk = injections.some(i => i.main && !i.main.error);

  return {
    ok: mainOk && alive.length > 0,
    launcherPid,
    gamePid: hit.pid,
    alivePids: alive,
    injections,
    steps,
    durationMs: Date.now() - startedAt,
    detail: mainOk ? null : '注入失败，游戏仍在运行但没有 Mod',
  };
}

module.exports = { launchViaLauncherAndInject, LAUNCHER_ARGS };
