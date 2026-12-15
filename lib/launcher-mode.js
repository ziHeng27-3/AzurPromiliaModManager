'use strict';

/**
 * 经由官方启动器注入。
 *
 * 流程：
 *   1. 用 ShellExecuteW 打开官方启动器
 *   2. 你在启动器里点「开始游戏」
 *   3. 轮询等游戏主程序进程出现（国服 / 台服 / 日服的 exe 名都认）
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
const { t } = require('./i18n');

/** 国服启动器认的私有参数：直接进「开始游戏」，跳过登录页停留 */
const LAUNCHER_ARGS = 'source=2';
const GAME_NAMES = require('./regions').GAME_PROCESS_NAMES;

/**
 * 启动器要带的参数。
 *
 * source=2 是国服 launcher.exe 的私有约定，日服（Yostar）和台服（Jimi）
 * 的启动器没有这个约定，硬塞一个不认识的参数有可能被它们当成「异常启动」
 * 而不给游戏进程 —— 所以只对国服带，别的区服走空参数（= 双击启动器的效果）。
 */
function launcherArgsFor(launcherPath, gameDir) {
  const regions = require('./regions');
  // 有游戏目录就以它为准（最可靠：目录名就是区服名）
  if (gameDir) {
    const r = regions.detectRegion(gameDir);
    if (r) return r.label === '国服' ? LAUNCHER_ARGS : '';
  }
  // 退一步：从启动器路径里找区服目录名
  const segs = String(launcherPath || '').split(/[\\/]/);
  for (const s of segs) {
    const r = regions.detectRegion(s);
    if (r) return r.label === '国服' ? LAUNCHER_ARGS : '';
  }
  // 认不出区服：保持原有行为，别去动一个能跑的路径
  return LAUNCHER_ARGS;
}

function injectInto(pid, dll, extraDlls, onProgress) {
  const item = { pid, main: null, extras: [] };

  try {
    const r = w32.injectDll(pid, dll);
    item.main = { base: r.baseHex };
    if (onProgress) onProgress(t('✓ 主加载器已注入（基址 {0}）', r.baseHex));
  } catch (e) {
    item.main = { error: e.message };
    if (onProgress) onProgress(t('✗ 主加载器注入失败：{0}', e.message));
    return item;
  }

  for (const d of extraDlls || []) {
    const name = path.basename(d);
    try {
      const rb = w32.injectDll(pid, d);
      item.extras.push({ file: name, base: rb.baseHex });
      if (onProgress) onProgress(t('✓ 附加模块 {0} 已注入', name));
    } catch (e) {
      item.extras.push({ file: name, error: e.message });
      if (onProgress) onProgress(t('! 附加模块 {0} 注入失败：{1}', name, e.message));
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
  if (!launcher || !fs.existsSync(launcher)) throw new Error(t('找不到官方启动器：{0}', launcher || t('未指定')));
  if (!dll || !fs.existsSync(dll)) throw new Error(t('找不到加载器: {0}', dll));

  const extraDlls = (opts.extraDlls || []).filter(d => d && fs.existsSync(d));
  const waitSec = opts.waitSec || 300;
  const handOverMs = opts.handOverMs == null ? 30000 : opts.handOverMs;
  const onProgress = opts.onProgress || (() => {});

  const startedAt = Date.now();
  const steps = [];

  // 1) 打开启动器
  onProgress(t('打开官方启动器…'));
  let launcherPid = null;
  try {
    launcherPid = w32.shellStart(launcher, launcherArgsFor(launcher, opts.gameDir), path.dirname(launcher), {});
    steps.push({ step: 'launcher', pid: launcherPid });
    onProgress(t('启动器已打开{0}，请在启动器里点「开始游戏」', launcherPid ? t('（PID {0}）', launcherPid) : ''));
  } catch (e) {
    throw new Error(t('启动启动器失败：{0}', e.message));
  }

  // 2) 等游戏进程
  onProgress(t('等待游戏进程（最多 {0} 秒）…', waitSec));
  const hit = await w32.waitForProcess(GAME_NAMES, { timeoutMs: waitSec * 1000, pollMs: 20 });
  if (!hit) throw new Error(t('等待 {0} 秒后游戏未出现，请在启动器里点「开始游戏」', waitSec));

  steps.push({ step: 'game-found', pid: hit.pid });
  onProgress(t('检测到游戏进程 {0}（PID {1}）', hit.name, hit.pid));

  const seen = [hit.pid];
  const injections = [injectInto(hit.pid, dll, extraDlls, onProgress)];

  // 3) handover：游戏可能自我重启
  if (handOverMs > 0) {
    const deadline = Date.now() + handOverMs;
    onProgress(t('监视 {0} 秒，等待可能的进程重启…', Math.round(handOverMs / 1000)));
    while (Date.now() < deadline) {
      const left = deadline - Date.now();
      const np = await w32.waitForProcess(GAME_NAMES, {
        skip: seen,
        timeoutMs: Math.min(left, 1500),
        pollMs: 50,
      });
      if (!np) { if (left <= 1500) break; continue; }
      seen.push(np.pid);
      onProgress(t('检测到游戏重启（PID {0}），重新注入…', np.pid));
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
    detail: mainOk ? null : t('注入失败，游戏仍在运行但没有 Mod'),
  };
}

module.exports = { launchViaLauncherAndInject, launcherArgsFor, LAUNCHER_ARGS };
