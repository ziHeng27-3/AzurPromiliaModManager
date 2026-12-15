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
const i18n = require('./i18n');
const { t } = i18n;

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

  fs.writeFileSync(reqPath, JSON.stringify({ ...payload, lang: i18n.getLang(), result: resPath }), 'utf8');

  const nodeExe = process.execPath;
  const args = [scriptPath, reqPath];

  // ── 便携版的坑 ─────────────────────────────────────────────
  //
  // portable 版 exe 是个自解压器：双击后先把内容解到
  //   %TEMP%\<随机串>\AzurModManager.exe
  // 再从那里运行。所以 process.execPath 指向的是**临时目录里的副本**，
  // 不是用户双击的那个文件。
  //
  // 而我们用它当提权宿主时：Start-Process 拉起的还是那个临时目录的路径。
  // 问题是那个目录的生命周期跟着便携版包装器走 —— 一旦主进程结束或
  // 包装器回收，目录就没了，提权子进程直接起不来，
  // 表现为「UAC 点了没反应」。
  //
  // 对策：提权宿主不能依赖临时目录。优先用系统里的独立 node（如果装了），
  // 否则把当前 exe 复制到一个持久目录再用。
  if (!fs.existsSync(scriptPath)) {
    try { fs.unlinkSync(reqPath); } catch { /* ignore */ }
    const err = new Error(
      t('启动失败：内部脚本不在预期位置（{0}）。\n' +
        '这是打包配置的问题，不是你的操作。请把这个路径反馈给作者。', scriptPath)
    );
    err.code = 'worker-missing';
    return Promise.reject(err);
  }

  // process.execPath 在 Electron 里是 electron.exe。
  // Electron 会把 `electron.exe xxx.js` 当成「加载一个 app」而不是「跑一个 Node 脚本」，
  // 所以必须让子进程以 ELECTRON_RUN_AS_NODE=1 运行。
  //
  // 未提权时这一条靠 cmd 包装传递（见下面 PowerShell 部分），
  // 已提权时靠 spawn 的 env 传。
  const childEnv = { ...process.env, ELECTRON_RUN_AS_NODE: '1' };

  const hostExe = nodeExe;
  const hostArgs = [scriptPath, reqPath];

  // 诊断日志：出问题时这几行能直接定位到是哪一环断的
  onProgress(t('[提权] 宿主 = {0}', hostExe));
  onProgress(t('[提权] 脚本 = {0}', scriptPath));
  onProgress(t('[提权] 当前已提权 = {0}', w32.isElevated()));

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
      child = spawn(hostExe, hostArgs, {
        windowsHide: true,
        env: childEnv,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      child.stdout.on('data', d => onProgress(d.toString().trimEnd()));
      child.stderr.on('data', d => onProgress(d.toString().trimEnd()));
      timer = setTimeout(() => {
        try { child.kill(); } catch { /* ignore */ }
        const err = new Error(t('注入进程超时未返回'));
        err.code = 'timeout';
        finish(reject, err);
      }, timeoutMs);
      child.on('close', () => readResult(resPath, finish, resolve, reject));
      child.on('error', e => finish(reject, new Error(t('无法启动注入进程: {0}', e.message))));
      return;
    }

    // 未提权：用 PowerShell 的 Start-Process -Verb RunAs
    // 注意：必须用 spawn（异步），不能用 spawnSync——
    // spawnSync 会阻塞 Electron 主进程，界面整个卡死，Windows 判为「未响应」。
    //
    // 这段逻辑踩过很多坑，改之前务必看完注释：
    //
    // 【核心坑】Start-Process -Verb RunAs 走的是 ShellExecute 的 runas 动词，
    //   **不继承调用方的环境变量**。所以 `$env:ELECTRON_RUN_AS_NODE='1'` 只对
    //   PowerShell 自己有效，提权后的子进程拿不到。
    //   结果：AzurModManager.exe 当成 GUI 程序启动，开个窗口就退，
    //   根本不执行传进去的 .js —— 表现为「UAC 点了没反应」。
    //   修法：用 cmd.exe /c "set VAR=1&& exe ..." 当提权目标，
    //   由 cmd 设置环境变量后再拉起 exe。实测 2.7 秒完成。
    //
    // 坑 2：$p.WaitForExit(毫秒) 在 UAC 场景下会失效（设 3 秒等了 16 秒），不用。
    //
    // 坑 3：不能靠 $p.HasExited / $p.ExitCode 判断成败。宿主进程退出 ≠ 结果写好，
    //   而且提权进程的 ExitCode 跟 worker 内部结果无关。
    //
    // 结论：**判据只能是结果文件本身**。
    const cmd = [
      `$ErrorActionPreference='Stop'`,
      `$res = '${esc(resPath)}'`,
      // 用 cmd 包装：环境变量必须在提权后、启动 exe 之前设置
      `$inner = 'set ELECTRON_RUN_AS_NODE=1&& "' + '${esc(hostExe)}' + '" "' + '${esc(scriptPath)}' + '" "' + '${esc(reqPath)}' + '"'`,
      `$p = Start-Process -FilePath "$env:SystemRoot\\System32\\cmd.exe" ` +
      `-ArgumentList '/c', $inner ` +
      `-Verb RunAs -WindowStyle Hidden -PassThru`,
      // 等结果文件出现 / 或 25 秒到，取先到的
      `$deadline = [DateTime]::UtcNow.AddSeconds(25)`,
      `while ([DateTime]::UtcNow -lt $deadline) {`,
      `  if (Test-Path -LiteralPath $res) { Write-Output 'AMM_RESULT_READY'; exit 0 }`,
      `  Start-Sleep -Milliseconds 150`,
      `}`,
      // 到点了还没结果，区分「UAC 没人点」和「worker 起来了但卡住」
      `$alive = $false`,
      `try { $p.Refresh(); $alive = -not $p.HasExited } catch {}`,
      `if ($alive) { Write-Output 'AMM_WORKER_STALLED'; exit 78 }`,
      `Write-Output 'AMM_UAC_TIMEOUT'; exit 77`,
    ].join('; ');

    timer = setTimeout(() => {
      // 兜底超时。PowerShell 侧 25 秒就会自己报 77，
      // 走到这里说明连 PowerShell 都没起来或被挂起了。
      let gameUp = false;
      try {
        const w = require('./win32');
        const names = require('./regions').GAME_PROCESS_NAMES;
        gameUp = names.some(n => w.findProcesses(n).length > 0);
      } catch { /* ignore */ }

      const detail = gameUp
        ? t('注入流程超时，但游戏进程已经在运行。Mod 可能已经加载成功，先看游戏里有没有效果；如果无效，重启一次。')
        : t('提权流程没有响应，游戏没有启动。\n' +
          '请重试一次；如果一直这样，可能是安全软件拦截了 PowerShell。');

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
    let stdout = '';
    ps.stdout.on('data', (d) => {
      const s = d.toString();
      stdout += s;
      onProgress(s.trimEnd());
    });

    ps.on('error', (e) => {
      finish(reject, new Error(t('提权失败: {0}', e.message)));
    });

    ps.on('close', (code) => {
      // 78 = 25 秒到了，结果文件没出现，但提权进程还活着 → worker 卡住了
      if (code === 78 || /AMM_WORKER_STALLED/.test(stdout)) {
        finish(reject, Object.assign(
          new Error(
            t('提权已通过，但注入进程没有在 25 秒内完成。\n' +
              '游戏可能已经启动但 Mod 没生效，请先看游戏里有没有效果。\n' +
              '如果游戏起来了但没 Mod：关掉游戏重试一次；还是不行就是加载器和游戏版本对不上。')
          ),
          { code: 'worker-stalled' },
        ));
        return;
      }

      // 77 = 25 秒到了，提权进程已经退出、结果文件还是没有 → UAC 没点，或 worker 启动即崩
      if (code === 77 || /AMM_UAC_TIMEOUT/.test(stdout)) {
        finish(reject, Object.assign(
          new Error(
            t('没有拿到管理员权限，游戏没有启动。\n' +
              '· 如果 UAC 弹窗出现了但你没点「是」，重来一次点「是」\n' +
              '· 如果点了「是」还是这条：说明提权后的程序启动失败了。\n' +
              '  到「诊断」页看「管理员权限」那一行，把结果反馈给作者')
          ),
          { code: 'uac-timeout' },
        ));
        return;
      }

      if (code !== 0) {
        const err = stderr.trim();
        // 用户点了「否」：PowerShell 抛 NativeErrorCode 1223
        if (/1223/.test(err) || code === 1223) {
          finish(reject, Object.assign(new Error(t('已取消管理员权限确认，游戏没有启动')), { code: 'cancelled' }));
          return;
        }
        // code 1 + stderr 为空 = PowerShell 自己挂了，通常是安全软件拦了
        if (code === 1 && !err) {
          finish(reject, Object.assign(
            new Error(t('提权进程被中断，没有拿到任何错误信息。通常是安全软件拦截了，试着加白名单。')),
            { code: 'ps-blocked' },
          ));
          return;
        }
        finish(reject, Object.assign(
          new Error(t('提权执行失败（退出码 {0}）：{1}', code, err || t('无输出'))),
          { code: 'ps-failed', exitCode: code },
        ));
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
    finish(reject, new Error(t('注入进程没有返回结果（可能被 UAC 拒绝或中途崩溃）')));
    return;
  }
  finish(resolve, out);
}

function esc(s) {
  return String(s).replace(/'/g, "''");
}

module.exports = { runElevated };
