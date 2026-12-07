'use strict';

/**
 * Mod 配置面板：读 / 写 config.ui.json 描述的设置项。
 *
 * 数据流：
 *   mod 目录\config.ui.json     ← mod 作者声明的字段（类型、范围、默认值）
 *   AzurLua\config\<id>.ini     ← 运行时实际读写的位置（[options] 段）
 *
 * 只支持 AzurLua 类型：3DMigoto mod 的设置写在它自己的 ini 里，格式各不相同，
 * 这里不碰。
 */

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

/** 解析 ini 的 [options] 段 */
function readOptions(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  try {
    const txt = fs.readFileSync(file, 'utf8');
    let inOpt = false;
    for (const raw of txt.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith(';') || line.startsWith('#')) continue;
      const sec = /^\[(.+)\]$/.exec(line);
      if (sec) { inOpt = sec[1].trim().toLowerCase() === 'options'; continue; }
      if (!inOpt) continue;
      const kv = /^([^=]+)=(.*)$/.exec(line);
      if (kv) out[kv[1].trim()] = kv[2].trim();
    }
  } catch { /* ignore */ }
  return out;
}

/** 写回 [options] 段，保留文件里其他内容 */
async function writeOptions(file, values) {
  await fsp.mkdir(path.dirname(file), { recursive: true });

  let lines = [];
  if (fs.existsSync(file)) {
    lines = (await fsp.readFile(file, 'utf8')).split(/\r?\n/);
  }

  // 找 [options] 段范围
  let start = -1, end = lines.length;
  for (let i = 0; i < lines.length; i++) {
    const sec = /^\[(.+)\]$/.exec(lines[i].trim());
    if (!sec) continue;
    if (start < 0 && sec[1].trim().toLowerCase() === 'options') { start = i; continue; }
    if (start >= 0) { end = i; break; }
  }

  const body = ['[options]'];
  for (const [k, v] of Object.entries(values)) body.push(`${k}=${v}`);

  if (start >= 0) {
    lines.splice(start, end - start, ...body, '');
  } else {
    if (lines.length && lines[lines.length - 1].trim()) lines.push('');
    lines.push(...body, '');
  }

  await fsp.writeFile(file, lines.join('\r\n'), 'utf8');
}

/**
 * 把 config.ui.json 的字段转成「可编辑项」列表。
 * 只保留能在界面里表达的：number / checkbox / text / select / hotkey
 */
function normalizeFields(schema) {
  const fields = [];
  for (const f of (schema && schema.fields) || []) {
    if (!f || !f.key) continue;
    const type = f.type || 'text';

    if (type === 'number') {
      fields.push({
        key: f.key, type, label: f.label || f.key, group: f.group || '',
        min: f.min, max: f.max, step: f.step, default: f.default,
      });
    } else if (type === 'checkbox') {
      fields.push({
        key: f.key, type, label: f.label || f.key, group: f.group || '',
        default: f.default === true,
      });
    } else if (type === 'select' || (Array.isArray(f.options) && f.options.length)) {
      fields.push({
        key: f.key, type: 'select', label: f.label || f.key, group: f.group || '',
        options: f.options || [], default: f.default,
      });
    } else if (type === 'hotkey') {
      // 热键只展示，不接受在管理器里改（要输入按键捕获，太容易出错）
      fields.push({
        key: f.key, type: 'hotkey', label: f.label || f.key, group: f.group || '',
        default: f.default, readonly: true,
      });
    } else {
      fields.push({
        key: f.key, type: 'text', label: f.label || f.key, group: f.group || '',
        default: f.default,
      });
    }
  }
  return fields;
}

/**
 * 读某个 mod 的可配置项 + 当前值。
 *
 * @returns {object|null} 没有 config.ui.json 时返回 null
 */
async function getModConfig(mod, engineDir) {
  if (!mod || !mod.path) return null;

  // 配置表不锁文件名：先看 mod.ini 引用，再按内容识别
  const metafiles = require('./metafiles');
  const modIniPath = metafiles.findModIni(mod.path);
  const iniText = modIniPath && fs.existsSync(modIniPath)
    ? await fsp.readFile(modIniPath, 'utf8').catch(() => '')
    : '';

  const found = metafiles.findConfigSchema(mod.path, iniText);
  if (!found.schema) return null;

  const schema = found.schema;
  const fields = normalizeFields(schema);
  if (!fields.length) return null;

  const iniPath = path.join(engineDir, 'AzurLua', 'config', `${mod.id}.ini`);
  const saved = readOptions(iniPath);

  // 合并默认值与已保存值
  for (const f of fields) {
    if (f.type === 'hotkey') {
      f.value = f.default;
      continue;
    }
    const raw = saved[f.key];
    if (raw === undefined) {
      f.value = f.default;
    } else if (f.type === 'checkbox') {
      f.value = raw === 'true' || raw === '1';
    } else if (f.type === 'number') {
      const n = Number(raw);
      f.value = Number.isFinite(n) ? n : f.default;
    } else {
      f.value = raw;
    }
  }

  return {
    id: mod.id,
    title: schema.title || mod.name,
    description: schema.description || '',
    fields,
    iniPath,
    exists: fs.existsSync(iniPath),
  };
}

/**
 * 保存一组配置值。
 *
 * @param {string} modId
 * @param {object} values  { key: value }
 */
async function saveModConfig(modId, values, engineDir) {
  const iniPath = path.join(engineDir, 'AzurLua', 'config', `${modId}.ini`);

  // 读现有值，合并
  const cur = readOptions(iniPath);
  for (const [k, v] of Object.entries(values || {})) {
    cur[k] = typeof v === 'boolean' ? (v ? 'true' : 'false') : String(v);
  }

  await writeOptions(iniPath, cur);
  return { iniPath, values: cur };
}

/** 重置为默认：删掉该 mod 的配置文件 */
async function resetModConfig(modId, engineDir) {
  const iniPath = path.join(engineDir, 'AzurLua', 'config', `${modId}.ini`);
  try { await fsp.rm(iniPath, { force: true }); } catch { /* ignore */ }
  return true;
}

module.exports = { getModConfig, saveModConfig, resetModConfig, readOptions, writeOptions, normalizeFields };
