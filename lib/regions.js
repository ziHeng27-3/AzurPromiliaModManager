'use strict';

const fs = require('fs');
const path = require('path');

/**
 * 各区服的游戏目录名与主程序名。
 *
 * - 国服 / B 服共用 AzurPromilia_Game（靠渠道号区分，磁盘目录相同）
 * - 台服：AzurPromilia_TC_game
 * - 日服：由 Yostar 发行，目录 AZUPRO_JP，exe 名可能不同
 *
 * 加新服：往这里加一行，扫描 / 校验 / 注入都会跟着走。
 */
const GAME_FOLDERS = [
  { dir: 'AzurPromilia_Game',    exes: ['AzurPromilia.exe'],                       label: '国服' },
  { dir: 'AzurPromilia_TC_game', exes: ['AzurPromilia.exe'],                       label: '台服' },
  { dir: 'AZUPRO_JP',            exes: ['AzurPromilia.exe', 'AzurPromiliaJP.exe'], label: '日服' },
];

/** 所有候选主程序名（去重） */
const GAME_EXE_NAMES = [...new Set(GAME_FOLDERS.flatMap(f => f.exes))];

/** 所有候选目录名 */
const GAME_DIR_NAMES = GAME_FOLDERS.map(f => f.dir);

/** 进程名（不带 .exe） */
const GAME_PROCESS_NAMES = ['AzurPromilia', 'AzurPromiliaJP'];

/** 在目录 dir 下找一个存在的主程序，返回完整路径或 null */
function findGameExe(dir) {
  if (!dir) return null;
  for (const name of GAME_EXE_NAMES) {
    const p = path.join(dir, name);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

/** 猜测目录属于哪个区服（按目录名匹配），失败返回 null */
function detectRegion(dir) {
  const base = path.basename(String(dir || '')).toLowerCase();
  return GAME_FOLDERS.find(f => f.dir.toLowerCase() === base) || null;
}

module.exports = {
  GAME_FOLDERS,
  GAME_EXE_NAMES,
  GAME_DIR_NAMES,
  GAME_PROCESS_NAMES,
  findGameExe,
  detectRegion,
};
