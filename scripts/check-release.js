'use strict';

// 对一个**已经解压/安装好的**分发包做静态体检。
// 用来验收 exe 版本：不启动游戏，只确认文件齐全、版本对、结构对。
//
// 用法：
//   node scripts/check-release.js "C:\path\to\AzurModManager"
//   node scripts/check-release.js dist\win-unpacked

const fs = require('fs');
const path = require('path');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist', 'win-unpacked'));

let pass = 0;
let fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log(`  [OK]   ${label}${extra ? '  ' + extra : ''}`); }
  else { fail++; console.log(`  [FAIL] ${label}${extra ? '  ' + extra : ''}`); }
};

console.log(`检查目录: ${root}\n`);

console.log('--- 1. 主程序 ---');
const mainExe = path.join(root, 'AzurModManager.exe');
ok(fs.existsSync(mainExe), 'AzurModManager.exe 存在');
if (fs.existsSync(mainExe)) {
  const st = fs.statSync(mainExe);
  ok(st.size > 100 * 1024 * 1024, '主程序体积正常', `${(st.size / 1024 / 1024).toFixed(1)} MB`);
}

console.log('\n--- 2. 加载器引擎 ---');
const eng = path.join(root, 'resources', 'bundle', 'engine');
ok(fs.existsSync(eng), 'engine 目录存在');

const d3d11 = path.join(eng, 'd3d11.dll');
ok(fs.existsSync(d3d11), 'd3d11.dll 存在');
if (fs.existsSync(d3d11)) {
  const v = require('child_process')
    .execSync(`powershell -NoProfile -Command "(Get-Item '${d3d11}').VersionInfo.FileVersion"`)
    .toString().trim();
  ok(v === '1.4.5.0', 'd3d11.dll 版本 = 1.4.5', `实际 ${v}`);
}

ok(fs.existsSync(path.join(eng, '3dmloader.dll')), '3dmloader.dll 存在');
ok(fs.existsSync(path.join(eng, 'd3dx.ini')), 'd3dx.ini 存在');
ok(!fs.existsSync(path.join(eng, 'd3dcompiler_47.dll')), 'd3dcompiler_47.dll 已移除（由系统提供）');

console.log('\n--- 3. 不应存在的文件 ---');
const mustNot = ['Mods', 'ShaderCache', 'ShaderFromGame'];
for (const d of mustNot) {
  ok(!fs.existsSync(path.join(eng, d)), `engine/${d} 不应打包`);
}
const baks = fs.existsSync(eng) ? fs.readdirSync(eng).filter(f => f.endsWith('.bak')) : [];
ok(baks.length === 0, 'engine 里没有 .bak 备份', baks.length ? `残留: ${baks.join(', ')}` : '');

console.log('\n--- 4. asar 解包（提权关键）---');
const unpacked = path.join(root, 'resources', 'app.asar.unpacked', 'lib');
ok(fs.existsSync(unpacked), 'app.asar.unpacked/lib 存在');
if (fs.existsSync(unpacked)) {
  const files = fs.readdirSync(unpacked);
  ok(files.includes('launch-worker.js'), 'launch-worker.js 已解包');
  ok(files.includes('win32.js'), 'win32.js 已解包（worker 依赖它）');
  ok(files.includes('inject.js'), 'inject.js 已解包');
  ok(files.length >= 15, 'lib 全部解包', `${files.length} 个文件`);
}

console.log('\n--- 5. 许可与文档 ---');
ok(fs.existsSync(path.join(root, 'THIRD-PARTY-NOTICES.md')), 'THIRD-PARTY-NOTICES.md 在根目录');
ok(fs.existsSync(path.join(root, 'LICENSE.txt')), 'LICENSE.txt 在根目录');
ok(fs.existsSync(path.join(root, '3DMigoto-LICENSE')), '3DMigoto-LICENSE 目录存在');

const tpn = path.join(root, 'THIRD-PARTY-NOTICES.md');
if (fs.existsSync(tpn)) {
  const t = fs.readFileSync(tpn, 'utf8');
  ok(t.includes('d3dcompiler_47'), '声明里提到 d3dcompiler_47');
  ok(t.includes('不随包分发') || t.includes('系统提供'), '说明该组件由系统提供');
}

console.log('\n--- 6. 版本号 ---');
const asarPath = path.join(root, 'resources', 'app.asar');
if (fs.existsSync(asarPath)) {
  // 从 asar 的 package.json 里读版本
  const buf = fs.readFileSync(asarPath);
  try {
    const headerSize = buf.readUInt32LE(12);
    const header = JSON.parse(buf.toString('utf8', 16, 16 + headerSize));
    const base = Math.ceil((16 + headerSize) / 4) * 4;
    let pk = null;
    for (const [k, v] of Object.entries(header.files || {})) {
      if (k === 'package.json' && !v.files) pk = v;
    }
    if (pk) {
      const data = buf.subarray(base + Number(pk.offset), base + Number(pk.offset) + pk.size);
      const pkg = JSON.parse(data.toString('utf8'));
      ok(/^0\.1\.\d+$/.test(pkg.version), '版本号格式正确', `v${pkg.version}`);
    } else {
      ok(false, 'asar 里找不到 package.json');
    }
  } catch (e) {
    ok(false, '读 asar 头失败', e.message);
  }
}

console.log(`\n${'='.repeat(50)}`);
console.log(`  通过 ${pass} / 失败 ${fail}`);
console.log(`${'='.repeat(50)}`);
process.exitCode = fail ? 1 : 0;
