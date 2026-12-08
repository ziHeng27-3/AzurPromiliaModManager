// 检查 d3d11.dll 的 PE 结构：位数、导出表。
// 3DMigoto 是代理 DLL，必须导出 D3D11CreateDevice 等一整套函数，否则游戏加载时会失败。
'use strict';

const fs = require('fs');
const path = require('path');

function parsePE(file) {
  const buf = fs.readFileSync(file);
  if (buf.toString('ascii', 0, 2) !== 'MZ') return { error: '不是 PE 文件' };

  const peOff = buf.readUInt32LE(0x3C);
  if (buf.toString('ascii', peOff, peOff + 4) !== 'PE\0\0') return { error: 'PE 签名不对' };

  const machine = buf.readUInt16LE(peOff + 4);
  const numSections = buf.readUInt16LE(peOff + 6);
  const optSize = buf.readUInt16LE(peOff + 20);
  const optOff = peOff + 24;

  const magic = buf.readUInt16LE(optOff);
  const is64 = magic === 0x20B;
  const imageBase = is64 ? Number(buf.readBigUInt64LE(optOff + 24)) : buf.readUInt32LE(optOff + 28);
  const sizeOfImage = buf.readUInt32LE(optOff + 56);
  const numDirs = buf.readUInt32LE(optOff + (is64 ? 108 : 92));
  const dataDirOff = optOff + (is64 ? 112 : 96);

  const exportRva = numDirs > 0 ? buf.readUInt32LE(dataDirOff) : 0;
  const exportSize = numDirs > 0 ? buf.readUInt32LE(dataDirOff + 4) : 0;

  // 节表
  const secOff = optOff + optSize;
  const sections = [];
  for (let i = 0; i < numSections; i++) {
    const s = secOff + i * 40;
    sections.push({
      name: buf.toString('ascii', s, s + 8).replace(/\0+$/, ''),
      vaddr: buf.readUInt32LE(s + 12),
      vsize: buf.readUInt32LE(s + 8),
      rawOff: buf.readUInt32LE(s + 20),
      rawSize: buf.readUInt32LE(s + 16),
    });
  }

  const rva2off = (rva) => {
    for (const s of sections) {
      if (rva >= s.vaddr && rva < s.vaddr + Math.max(s.vsize, s.rawSize)) {
        return s.rawOff + (rva - s.vaddr);
      }
    }
    return -1;
  };

  let exports = [];
  if (exportRva) {
    const eo = rva2off(exportRva);
    if (eo > 0) {
      const numNames = buf.readUInt32LE(eo + 24);
      const namesRva = buf.readUInt32LE(eo + 32);
      const namesOff = rva2off(namesRva);
      for (let i = 0; i < numNames; i++) {
        const nameRva = buf.readUInt32LE(namesOff + i * 4);
        const no = rva2off(nameRva);
        if (no < 0) continue;
        let end = no;
        while (end < buf.length && buf[end] !== 0) end++;
        exports.push(buf.toString('ascii', no, end));
      }
    }
  }

  return {
    machine,
    arch: machine === 0x8664 ? 'x64' : machine === 0x14c ? 'x86' : 'unknown(0x' + machine.toString(16) + ')',
    sizeOfImage,
    exportSize,
    sections: sections.map(s => s.name),
    exports: exports.sort(),
  };
}

const files = process.argv.slice(2);
const results = {};
for (const f of files) {
  const r = parsePE(path.resolve(f));
  results[path.basename(f)] = r;
  console.log(`\n=== ${path.basename(f)} ===`);
  if (r.error) { console.log('  ' + r.error); continue; }
  console.log(`  架构: ${r.arch}   节: ${r.sections.join(',')}`);
  console.log(`  导出函数 ${r.exports.length} 个:`);
  console.log('    ' + r.exports.join('\n    '));
}

// 对比
if (files.length >= 2) {
  const keys = Object.keys(results);
  const a = results[keys[0]]?.exports || [];
  const b = results[keys[1]]?.exports || [];
  const onlyA = a.filter(x => !b.includes(x));
  const onlyB = b.filter(x => !a.includes(x));
  console.log(`\n=== ${keys[0]} vs ${keys[1]} ===`);
  console.log(`  ${keys[0]} 独有: ${onlyA.length ? onlyA.join(', ') : '（无）'}`);
  console.log(`  ${keys[1]} 独有: ${onlyB.length ? onlyB.join(', ') : '（无）'}`);
}
