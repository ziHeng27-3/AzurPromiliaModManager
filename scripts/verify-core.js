// 综合验证：区服表、诊断、syncLoaderTarget、游戏目录体检
'use strict';

const fs = require('fs');
const path = require('path');
const core = require('../lib/core.js');
const regions = require('../lib/regions.js');

const INI = path.join(__dirname, '..', 'bundle', 'engine', 'd3dx.ini');

function targetOf(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const s = lines.findIndex(l => /^[ \t]*\[Loader\][ \t]*$/i.test(l));
  if (s === -1) return '<无[Loader]段>';
  let e = lines.length;
  for (let i = s + 1; i < lines.length; i++) {
    if (/^[ \t]*\[[^\]]+\][ \t]*$/.test(lines[i])) { e = i; break; }
  }
  for (let i = s + 1; i < e; i++) {
    if (/^[ \t]*target[ \t]*=/i.test(lines[i])) return lines[i].split('=').slice(1).join('=').trim();
  }
  return '<段内无target>';
}

(async () => {
  let fail = 0;
  const ok = (cond, label, extra = '') => {
    if (!cond) fail++;
    console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra ? ' | ' + extra : ''));
  };

  console.log('=== 区服表 ===');
  ok(regions.GAME_PROCESS_NAMES.includes('AzurPromiliaJP'), '进程名含日服', regions.GAME_PROCESS_NAMES.join(','));
  ok(regions.GAME_PROCESS_NAMES.includes('AzurPromiliaTC'), '进程名含台服候选', '');
  ok(regions.LAUNCHER_PROCESS_NAMES.includes('AZUPRO_JP_Gamelauncher'), '启动器名含日服', '');
  ok(regions.launchArgsFor('D:\\AZUPRO_JP') === '-dx11 -start=azurpromilia_launcher', '日服启动参数', '');

  console.log('=== syncLoaderTarget ===');
  const backup = fs.readFileSync(INI, 'utf8');
  try {
    const cases = [
      { dir: 'AzurPromilia_Game', exe: 'AzurPromilia.exe' },
      { dir: 'AZUPRO_JP', exe: 'AzurPromiliaJP.exe' },
      { dir: 'AzurPromilia_TC_game', exe: 'AzurPromiliaTC.exe' },
    ];
    for (const c of cases) {
      const gd = path.join(__dirname, '..', '_t', c.dir);
      fs.mkdirSync(gd, { recursive: true });
      fs.writeFileSync(path.join(gd, c.exe), '');
      const got = await core.syncLoaderTarget(gd);
      const ini = targetOf(fs.readFileSync(INI, 'utf8'));
      ok(got === c.exe && ini === c.exe, `target → ${c.exe}`, `返回=${got} ini=${ini}`);
    }
  } finally {
    fs.writeFileSync(INI, backup, 'utf8');
    fs.rmSync(path.join(__dirname, '..', '_t'), { recursive: true, force: true });
  }
  ok(targetOf(fs.readFileSync(INI, 'utf8')) === targetOf(backup), 'after restore', targetOf(backup));

  console.log('=== 游戏目录体检 ===');
  const h1 = await core.inspectGameDir('D:\\Azure\\AzurPromilia_Game');
  ok(h1.state === 'missing', '不存在的目录 → missing', h1.details[0] || '');
  const h2 = await core.inspectGameDir('D:\\AZUPRO_JP');
  ok(h2.state === 'clean', '日服目录 → clean', h2.state);

  console.log('=== 诊断 ===');
  for (const d of ['D:\\AZUPRO_JP', 'D:\\AzurPromilia\\AzurPromilia_Game']) {
    const r = await core.diagnose(d);
    const main = r.find(x => x.name === '游戏主程序');
    const dir = r.find(x => x.name === '游戏目录');
    const tgt = r.find(x => x.name === 'd3dx.ini target');
    ok(main.ok, d + ' 主程序', main.detail);
    ok(dir.ok, d + ' 目录', dir.detail);
    ok(!!tgt && tgt.ok, d + ' target', tgt ? tgt.detail : '缺');
  }

  console.log(fail === 0 ? '\n全部通过' : `\n失败 ${fail} 项`);
  process.exitCode = fail ? 1 : 0;
})();
