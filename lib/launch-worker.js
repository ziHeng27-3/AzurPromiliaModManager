'use strict';

/**
 * 提权子进程：真正执行「启动 + 注入」。
 *
 * 由 lib/elevate.js 以管理员身份拉起，参数是请求 JSON 的路径。
 * 请求：{ gameDir, dll, extraDlls, args, verifyMs, result }
 * 输出：把结果 JSON 写到 request.result
 *
 * 单独成文件，是因为它要在「管理员」身份的独立进程里跑，
 * 不能污染 Electron 主进程。
 */

const fs = require('fs');
const path = require('path');
const i18n = require('./i18n');
const { t } = i18n;

function main() {
  const reqPath = process.argv[2];
  let result = { ok: false, code: 'init', detail: t('未开始') };

  const save = () => {
    try {
      const req = JSON.parse(fs.readFileSync(reqPath, 'utf8'));
      fs.writeFileSync(req.result, JSON.stringify(result), 'utf8');
    } catch (e) {
      // 连结果都写不回去就只能退出
    }
  };

  (async () => {
    let req;
    try {
      req = JSON.parse(fs.readFileSync(reqPath, 'utf8'));
    } catch (e) {
      result = { ok: false, code: 'req', detail: t('读不到请求: {0}', e.message) };
      return;
    }
    i18n.setLang(req.lang);

    const say = (m) => { try { process.stdout.write(m + '\n'); } catch { /* ignore */ } };

    try {
      const w32 = require('./win32');
      const { launchWithInject } = require('./inject');

      if (!w32.isElevated()) {
        result = { ok: false, code: 'not-elevated', detail: t('子进程没有拿到管理员权限') };
        return;
      }

      say(t('已提权，开始启动'));

      const r = await launchWithInject(req.gameDir, {
        dll: req.dll,
        extraDlls: req.extraDlls || [],
        args: req.args,
        verifyMs: req.verifyMs == null ? 8000 : req.verifyMs,
        skipPreflight: true,           // 体检在父进程已做过
        onProgress: say,
      });

      result = {
        ok: true,
        pid: r.pid,
        alive: r.alive,
        injection: r.injection,
        logFile: r.logFile,
        steps: r.steps,
        detail: r.detail || null,
      };
    } catch (e) {
      result = { ok: false, code: e.code || 'error', detail: e.message };
    } finally {
      save();
    }
  })().catch((e) => {
    result = { ok: false, code: 'fatal', detail: e && e.message };
    save();
  });
}

main();
