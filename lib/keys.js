'use strict';

const fs = require('fs');
const path = require('path');

/**
 * 虚拟键解析：把 mod 里各种写法统一成可读的按键名。
 *
 * 支持的写法：
 *   VK_OEM_MINUS  VK_OEM_5  0x5A  90  F1  A  Space  PageUp ...
 *   以及带修饰键的前缀：ctrl alt shift no_ctrl no_alt no_shift no_modifiers
 */

// 常用虚拟键码 → 显示名
const VK_NAMES = {
  0x08: 'Backspace', 0x09: 'Tab', 0x0D: 'Enter', 0x13: 'Pause', 0x14: 'CapsLock',
  0x1B: 'Esc', 0x20: 'Space', 0x21: 'PageUp', 0x22: 'PageDown', 0x23: 'End',
  0x24: 'Home', 0x25: '←', 0x26: '↑', 0x27: '→', 0x28: '↓',
  0x2C: 'PrintScreen', 0x2D: 'Insert', 0x2E: 'Delete',
  0x30: '0', 0x31: '1', 0x32: '2', 0x33: '3', 0x34: '4',
  0x35: '5', 0x36: '6', 0x37: '7', 0x38: '8', 0x39: '9',
  // 字母 A-Z = 0x41-0x5A
  0x60: 'Num0', 0x61: 'Num1', 0x62: 'Num2', 0x63: 'Num3', 0x64: 'Num4',
  0x65: 'Num5', 0x66: 'Num6', 0x67: 'Num7', 0x68: 'Num8', 0x69: 'Num9',
  0x6A: 'Num*', 0x6B: 'Num+', 0x6D: 'Num-', 0x6E: 'Num.', 0x6F: 'Num/',
  0x70: 'F1', 0x71: 'F2', 0x72: 'F3', 0x73: 'F4', 0x74: 'F5', 0x75: 'F6',
  0x76: 'F7', 0x77: 'F8', 0x78: 'F9', 0x79: 'F10', 0x7A: 'F11', 0x7B: 'F12',
  0x90: 'NumLock', 0x91: 'ScrollLock',
  0xA0: 'LShift', 0xA1: 'RShift', 0xA2: 'LCtrl', 0xA3: 'RCtrl',
  0xA4: 'LAlt', 0xA5: 'RAlt',
  0xBA: ';', 0xBB: '=', 0xBC: ',', 0xBD: '-', 0xBE: '.', 0xBF: '/',
  0xC0: '`', 0xDB: '[', 0xDC: '\\', 0xDD: ']', 0xDE: "'",
};

// 3DMigoto 的 VK_OEM_* 名字 → 显示名
const OEM_NAMES = {
  VK_OEM_1: ';',
  VK_OEM_PLUS: '=',
  VK_OEM_COMMA: ',',
  VK_OEM_MINUS: '-',
  VK_OEM_PERIOD: '.',
  VK_OEM_2: '/',
  VK_OEM_3: '`',
  VK_OEM_4: '[',
  VK_OEM_5: '\\',
  VK_OEM_6: ']',
  VK_OEM_7: "'",
  VK_OEM_8: 'OEM8',
  VK_OEM_AX: 'AX',
  VK_OEM_102: '\\',
};

const MODIFIER_WORDS = new Set([
  'ctrl', 'control', 'alt', 'shift', 'win',
  'no_ctrl', 'no_alt', 'no_shift', 'no_modifiers',
]);

/** 单个 token → 可读键名，认不出就返回 null */
function tokenToKeyName(token) {
  if (!token) return null;
  const t = String(token).trim();
  if (!t) return null;

  // VK_OEM_*
  const up = t.toUpperCase();
  if (OEM_NAMES[up]) return OEM_NAMES[up];

  // 0x5A / 0X5A
  if (/^0x[0-9a-f]+$/i.test(t)) {
    const code = parseInt(t, 16);
    return codeToKeyName(code);
  }

  // 单个数字字符 = 数字键本身（如 key = no_modifiers 0 表示数字 0 键）
  if (/^\d$/.test(t)) return t;

  // 多位纯数字：AzurLua 用 VK 码（如 90 = Z）
  if (/^\d+$/.test(t)) {
    const code = parseInt(t, 10);
    if (code >= 8 && code <= 0xFF) return codeToKeyName(code);
    return null;
  }

  // VK_F9 / VK_SPACE / VK_RETURN 这类标准名：去掉前缀再查
  if (/^VK_/i.test(t)) {
    const bare = t.slice(3).toUpperCase();
    // VK_F1..VK_F24
    if (/^F\d{1,2}$/.test(bare)) return bare;
    const alias = {
      SPACE: 'Space', RETURN: 'Enter', ESCAPE: 'Esc', ESC: 'Esc',
      TAB: 'Tab', BACK: 'Backspace', DELETE: 'Delete', INSERT: 'Insert',
      HOME: 'Home', END: 'End', PRIOR: 'PageUp', NEXT: 'PageDown',
      LEFT: '←', RIGHT: '→', UP: '↑', DOWN: '↓',
      ADD: 'Num+', SUBTRACT: 'Num-', MULTIPLY: 'Num*', DIVIDE: 'Num/',
      DECIMAL: 'Num.', NUMPAD0: 'Num0', NUMPAD1: 'Num1', NUMPAD2: 'Num2',
      NUMPAD3: 'Num3', NUMPAD4: 'Num4', NUMPAD5: 'Num5', NUMPAD6: 'Num6',
      NUMPAD7: 'Num7', NUMPAD8: 'Num8', NUMPAD9: 'Num9',
      SNAPSHOT: 'PrintScreen', CONTROL: 'Ctrl', MENU: 'Alt',
    };
    if (alias[bare]) return alias[bare];
    // VK_A..VK_Z / VK_0..VK_9
    if (/^[A-Z]$/.test(bare)) return bare;
    if (/^\d$/.test(bare)) return bare;
    return null;
  }

  // 已经是可读名（F1、Space、PageUp…）
  for (const v of Object.values(VK_NAMES)) {
    if (v.toLowerCase() === t.toLowerCase()) return v;
  }

  // 单个字母
  if (/^[a-zA-Z]$/.test(t)) return t.toUpperCase();

  return null;
}

function codeToKeyName(code) {
  if (VK_NAMES[code]) return VK_NAMES[code];
  if (code >= 0x41 && code <= 0x5A) return String.fromCharCode(code);
  if (code >= 0x30 && code <= 0x39) return String.fromCharCode(code);
  return null;
}

/**
 * 解析 3DMigoto 的 key = 行。
 *   例：no_modifiers VK_OEM_MINUS   →  "-"
 *       ctrl alt VK_F9             →  "Ctrl+Alt+F9"
 *   只返回按键部分，不判断做了什么。
 */
function parseD3DKeyLine(value) {
  if (!value) return null;
  const tokens = String(value).trim().split(/\s+/);
  const mods = [];
  let keyName = null;

  for (const tk of tokens) {
    const low = tk.toLowerCase();
    if (MODIFIER_WORDS.has(low)) {
      if (low === 'ctrl' || low === 'control') mods.push('Ctrl');
      else if (low === 'alt') mods.push('Alt');
      else if (low === 'shift') mods.push('Shift');
      else if (low === 'win') mods.push('Win');
      continue;
    }
    const name = tokenToKeyName(tk);
    if (name && !keyName) keyName = name;
  }

  if (!keyName) return null;
  return mods.length ? `${mods.join('+')}+${keyName}` : keyName;
}

/** 解析 AzurLua config.ui.json 里的 hotkey 对象 */
function parseAzurLuaHotkey(obj) {
  if (!obj || typeof obj !== 'object') return null;
  const code = obj.key;
  if (typeof code !== 'number') return null;
  const name = codeToKeyName(code);
  if (!name) return null;

  const mods = [];
  if (obj.control) mods.push('Ctrl');
  if (obj.alt) mods.push('Alt');
  if (obj.shift) mods.push('Shift');
  return mods.length ? `${mods.join('+')}+${name}` : name;
}

/**
 * 从 mod.ini 文本里抓所有 [Key...] 段用到的按键。
 * @returns {string[]} 去重后的键名列表（如 ["0", "-", "=", "\\"]）
 */
function collectD3DKeys(iniText) {
  const keys = [];
  const seen = new Set();
  let inKeySection = false;

  for (const raw of String(iniText).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith(';') || line.startsWith('#')) continue;

    const sec = /^\[(.+)\]$/.exec(line);
    if (sec) {
      inKeySection = /^key/i.test(sec[1].trim());
      continue;
    }
    if (!inKeySection) continue;

    const kv = /^key\s*=\s*(.+)$/i.exec(line);
    if (!kv) continue;

    const name = parseD3DKeyLine(kv[1]);
    if (name && !seen.has(name)) { seen.add(name); keys.push(name); }
  }
  return keys;
}

/**
 * 从 config.ui.json 里抓所有 type=hotkey 的默认按键。
 * @returns {string[]}
 */
function collectUiHotkeys(json) {
  const keys = [];
  const seen = new Set();
  const fields = (json && Array.isArray(json.fields)) ? json.fields : [];
  for (const f of fields) {
    if (!f || f.type !== 'hotkey') continue;
    const name = parseAzurLuaHotkey(f.default);
    if (name && !seen.has(name)) { seen.add(name); keys.push(name); }
  }
  return keys;
}

// ─────────────────────────────────────────────────────────────
// Lua 源码里的按键
//
// 有些 mod 不写 config.ui.json，直接把键码硬编码在 lua 里：
//   local VK_F9 = 0x78
//   ctx.key_down(VK_F9)
//   if ctx.key_down(0x78) then ...
// 这种情况靠文件名/配置都识别不到，只能扫代码。
// ─────────────────────────────────────────────────────────────

/** 从一段 Lua 源码里提取按键 */
function collectLuaKeys(source) {
  const keys = [];
  const seen = new Set();

  const push = (code) => {
    const name = codeToKeyName(code);
    if (name && !seen.has(name)) { seen.add(name); keys.push(name); }
  };

  const parseNum = (s) => (/^0x/i.test(s) ? parseInt(s, 16) : parseInt(s, 10));

  // 1) VK_XXX = 0x78 / VK_XXX = 120
  const constRe = /\bVK_[A-Z0-9_]+\s*=\s*(0x[0-9a-fA-F]+|\d+)/g;
  let m;
  while ((m = constRe.exec(source)) !== null) {
    const n = parseNum(m[1]);
    if (Number.isFinite(n)) push(n);
  }

  // 2) key_down(0x78) / key_down(120)
  const callRe = /\bkey_down\s*\(\s*(0x[0-9a-fA-F]+|\d+)\s*\)/g;
  while ((m = callRe.exec(source)) !== null) {
    const n = parseNum(m[1]);
    if (Number.isFinite(n)) push(n);
  }

  return keys;
}

/**
 * 扫描一个 mod 目录下所有 .lua，收集里面用到的按键。
 * 只扫文本较小的文件，避免卡在大资源上。
 */
function readLuaKeys(dir) {
  const keys = [];
  const seen = new Set();

  function walk(d, depth) {
    if (depth > 3) return;
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { walk(p, depth + 1); continue; }
      if (!e.isFile()) continue;
      if (!e.name.toLowerCase().endsWith('.lua')) continue;
      try {
        if (fs.statSync(p).size > 512 * 1024) continue;
        const src = fs.readFileSync(p, 'utf8');
        for (const k of collectLuaKeys(src)) {
          if (!seen.has(k)) { seen.add(k); keys.push(k); }
        }
      } catch { /* ignore */ }
    }
  }

  walk(dir, 0);
  return keys;
}

module.exports = {
  tokenToKeyName,
  codeToKeyName,
  parseD3DKeyLine,
  parseAzurLuaHotkey,
  collectD3DKeys,
  collectUiHotkeys,
  collectLuaKeys,
  readLuaKeys,
};
