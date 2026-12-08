// 读 PE 导入表：列出 dll 依赖了哪些外部 DLL。
//
// 用途：3DMigoto 是注入进游戏进程的代理 DLL，它依赖的 DLL 缺一个，
// DllMain 就会返回 FALSE（错误 1114），表现是「注入成功但什么都没发生」。
// 换了新版本之后必须先看这个。
'use strict';

const fs = require('fs');
const path = require('path');

function readImports(file) {
  const buf = fs.readFileSync(file);
  const peOff = buf.readUInt32LE(0x3C);
  const numSections = buf.readUInt16LE(peOff + 6);
  const optSize = buf.readUInt16LE(peOff + 20);
  const optOff = peOff + 24;
  const magic = buf.readUInt16LE(optOff);
  const is64 = magic === 0x20B;
  const numDirs = buf.readUInt32LE(optOff + (is64 ? 108 : 92));
  const dataDirOff = optOff + (is64 ? 112 : 96);

  const secOff = optOff + optSize;
  const sections = [];
  for (let i = 0; i < numSections; i++) {
    const s = secOff + i * 40;
    sections.push({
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

  const out = [];
  if (numDirs < 2) return out;
  const impRva = buf.readUInt32LE(dataDirOff + 8);
  if (!impRva) return out;

  let off = rva2off(impRva);
  while (off > 0 && off + 20 <= buf.length) {
    const nameRva = buf.readUInt32LE(off + 12);
    if (!nameRva) break;
    const no = rva2off(nameRva);
    if (no < 0) break;
    let end = no;
    while (end < buf.length && buf[end] !== 0) end++;
    out.push(buf.toString('ascii', no, end));
    off += 20;
  }
  return out;
}

for (const f of process.argv.slice(2)) {
  const p = path.resolve(f);
  console.log(`\n=== ${path.basename(p)} ===`);
  try {
    const imps = readImports(p);
    imps.forEach(d => console.log('  ' + d));
    const risk = imps.filter(d => /^(VCRUNTIME|MSVCP|MSVCR|api-ms-win-crt)/i.test(d));
    if (risk.length) {
      console.log('  ⚠ 依赖 VC++ 运行库: ' + risk.join(', '));
    }
  } catch (e) {
    console.log('  解析失败: ' + e.message);
  }
}
