'use strict';

/**
 * Mod 冲突检测。
 *
 * 三层信号，从确定到推测：
 *   1. id 相同           → 确定冲突
 *   2. 热键重叠          → 确定冲突
 *   3. 改同一个游戏类    → 高风险
 *
 * 关于第 3 层的精度选择：
 *   只抓「会改写」的操作（g.set / g.invoke / bridge.execute 里的赋值），
 *   g.get 单纯读取不算。宁可漏也不误报——满屏警告等于没有警告。
 */

const fs = require('fs');
const path = require('path');

// ─────────────────────────────────────────────────────────────
// 噪音过滤
// ─────────────────────────────────────────────────────────────

/**
 * 这些不是「游戏对象」，是工具类/方法，参与冲突判断只会造成误报。
 * 例：System.Object.ReferenceEquals 是通过 find 取方法名，不是碰了一个类。
 */
const NOISE_PATTERNS = [
  /^System\.Object\.(ReferenceEquals|Equals|GetHashCode|ToString)$/,
  /^System\.Array\.CreateInstance$/,
  /^System\.String$/,
  /^System\.Type$/,
  /^UnityEngine\.Application$/,
  /^UnityEngine\.Time$/,
  /^UnityEngine\.Debug$/,
  /^UnityEngine\.Screen$/,
  /^UnityEngine\.Input$/,
  /^UnityEngine\.LayerMask$/,
  /^UnityEngine\.Mathf$/,
  /^UnityEngine\.Vector[234]$/,
  /^UnityEngine\.Quaternion$/,
  /^UnityEngine\.GameObject$/,
  /^UnityEngine\.Transform$/,
  /^UnityEngine\.Object$/,
  /^UnityEngine\.Component$/,
  /^UnityEngine\.EventSystems\.EventSystem$/,
  /^UnityEngine\.EventSystems\./,
  /^UnityEngine\.InputSystem\./,
  /^Lens\.Gameplay\.Managers\.LuaShitManager$/,
];

function isNoise(cls) {
  return NOISE_PATTERNS.some(re => re.test(cls));
}

// ─────────────────────────────────────────────────────────────
// Lua 源码分析
// ─────────────────────────────────────────────────────────────

/**
 * 从 lua 源码里提取碰过的游戏类。
 *
 * 匹配这些形态：
 *   g.find('命名空间', '类名')
 *   ctx.game.find("命名空间", "类名")
 *   CS.命名空间.类名
 *
 * 关于「是否改写」的判定：
 *   静态分析追不到 `record.object` 这种变量传来的对象，所以按 mod 层面判断——
 *   同一个文件里只要有 g.set / 写操作，且 find 过某个类，就认为可能改写它。
 *   这比逐语句匹配宽，但不会漏掉真冲突（写入目标常常是变量）。
 *
 * @returns {Map<string, {read:boolean, write:boolean}>}
 */
function extractTouchedClasses(source) {
  const out = new Map();

  const add = (full, isWrite) => {
    const cur = out.get(full) || { read: false, write: false };
    if (isWrite) cur.write = true; else cur.read = true;
    out.set(full, cur);
  };

  // 1) g.find('Name.Space', 'TypeName')  → 合并成 Name.Space.TypeName
  const findRe = /\.find\s*\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]\s*\)/g;
  let m;
  while ((m = findRe.exec(source)) !== null) {
    add(`${m[1]}.${m[2]}`, false);
  }

  // 2) CS.Name.Space.Type —— 至少要三段，避免匹配到局部变量
  const csRe = /\bCS\.([A-Za-z_][\w.]*\.[A-Za-z_]\w*)/g;
  while ((m = csRe.exec(source)) !== null) {
    add(m[1], false);
  }

  // 3) 整个文件里是否有写操作
  const hasWrite = /\b\w+\s*\.\s*set\s*\(|\bg\.invoke\s*\(|\bbridge\.execute\s*\(|\bset\s*\(/.test(source);
  if (hasWrite) {
    for (const [cls, cur] of out) {
      cur.write = true;
      out.set(cls, cur);
    }
  }

  return out;
}

/** 读一个 mod 目录下所有 .lua，汇总碰过的类 */
function scanModLua(dir) {
  const result = new Map();
  const files = [];

  function walk(d, depth) {
    if (depth > 3) return;
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (e.isFile() && e.name.toLowerCase().endsWith('.lua')) files.push(p);
    }
  }
  walk(dir, 0);

  for (const f of files) {
    let src;
    try {
      if (fs.statSync(f).size > 1024 * 1024) continue;  // 超过 1MB 不扫
      src = fs.readFileSync(f, 'utf8');
    } catch { continue; }

    const touched = extractTouchedClasses(src);
    for (const [cls, info] of touched) {
      if (isNoise(cls)) continue;
      const cur = result.get(cls) || { read: false, write: false, files: new Set() };
      if (info.read) cur.read = true;
      if (info.write) cur.write = true;
      cur.files.add(path.basename(f));
      result.set(cls, cur);
    }
  }

  // Set 不能 JSON 序列化
  const out = {};
  for (const [cls, info] of result) {
    out[cls] = { read: info.read, write: info.write, files: [...info.files] };
  }
  return out;
}

// ─────────────────────────────────────────────────────────────
// 冲突判定
// ─────────────────────────────────────────────────────────────

const SEV = { ERROR: 'error', WARN: 'warn', INFO: 'info' };

/**
 * 检查一组 mod（只看已启用的）之间的冲突。
 *
 * @param {Array} mods  scanMods() 的结果，含 enabled / hotkeys / touches
 * @returns {{items:Array, byMod:Object}}
 */
/**
 * 扫描 3DMigoto mod 里所有 TextureOverride 的 hash。
 * 同一个 hash（含 match_first_index / match_index_count）被两个 Mod 覆盖，
 * 说明它们争抢同一个游戏对象，游戏里只会显示其中一个。
 *
 * 跳过 mod.ini —— 那是控制文件，不含替换规则。
 * @returns {Map<string, {hash:string, file:string}>}  sig -> 首个出现位置
 */
function scanModHashes(dir, maxDepth = 3) {
  const out = new Map();

  function scan(d, depth) {
    if (depth > maxDepth) return;
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }

    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { scan(p, depth + 1); continue; }
      if (!e.isFile()) continue;
      if (!e.name.toLowerCase().endsWith('.ini')) continue;
      if (e.name.toLowerCase() === 'mod.ini') continue;

      let text;
      try {
        if (fs.statSync(p).size > 4 * 1024 * 1024) continue;
        text = fs.readFileSync(p, 'utf8');
      } catch { continue; }

      // 按 [Section] 切开逐段看
      for (const sec of text.split(/^\[/m)) {
        if (!/^textureoverride/i.test(sec)) continue;
        const h = /^\s*hash\s*=\s*([0-9a-fA-F]+)/m.exec(sec);
        if (!h) continue;
        const ic = /^\s*match_index_count\s*=\s*(\d+)/m.exec(sec);
        const fi = /^\s*match_first_index\s*=\s*(\d+)/m.exec(sec);
        // 只按 hash 分组：同一个 hash 被两个 Mod 改就是冲突，
        // index_count 不同说明改的是同一模型的不同部位，仍会打架
        const sig = h[1].toLowerCase();
        if (!out.has(sig)) {
          out.set(sig, { hash: sig, file: e.name, indexCount: ic ? ic[1] : '', firstIndex: fi ? fi[1] : '' });
        }
      }
    }
  }

  scan(dir, 0);
  return out;
}

function detectConflicts(mods) {
  const items = [];
  const byMod = {};   // modId -> [itemIndex]

  const push = (item) => {
    const idx = items.length;
    items.push(item);
    for (const id of item.mods) {
      (byMod[id] = byMod[id] || []).push(idx);
    }
  };

  const active = (mods || []).filter(m => m && m.enabled !== false);

  // 1) id 相同
  const byId = new Map();
  for (const m of active) {
    const key = (m.id || m.name || '').toLowerCase();
    if (!key) continue;
    if (!byId.has(key)) byId.set(key, []);
    byId.get(key).push(m);
  }
  for (const [key, group] of byId) {
    if (group.length < 2) continue;
    push({
      severity: SEV.ERROR,
      kind: 'same-id',
      title: `功能标识重复：${key}`,
      detail: `${group.length} 个 Mod 用了同一个标识，AzurLua 只会加载其中一个，另一个会被忽略。`,
      advice: '删掉多余的，或者改掉其中一个 mod.ini 里的 id。',
      mods: group.map(m => m.id),
      data: { id: key, names: group.map(m => m.name) },
    });
  }

  // 2) 热键重叠
  const keyOwners = new Map();   // 键 -> [mod]
  for (const m of active) {
    for (const k of (m.hotkeys || [])) {
      const key = String(k).toUpperCase();
      if (!keyOwners.has(key)) keyOwners.set(key, []);
      keyOwners.get(key).push(m);
    }
  }
  for (const [key, group] of keyOwners) {
    // 去重（同一个 mod 多次声明同一个键不算冲突）
    const uniq = [...new Map(group.map(m => [m.id, m])).values()];
    if (uniq.length < 2) continue;
    push({
      severity: SEV.ERROR,
      kind: 'same-hotkey',
      title: `快捷键重复：${key}`,
      detail: `${uniq.map(m => m.name).join(' 和 ')} 都用了 ${key}，游戏里按下会同时触发。`,
      advice: '在游戏里把其中一个的快捷键改掉，或者停用其中一个 Mod。',
      mods: uniq.map(m => m.id),
      data: { key, names: uniq.map(m => m.name) },
    });
  }

  // 3) 改写同一个游戏类
  //
  // 只认游戏自己的业务对象（Lens.* / Azur.*）。
  // Unity 和 System 的类不算——两个 mod 都创建 Image、都写文件，
  // 这是正常共用 API，不是冲突。
  const isGameObject = (cls) => /^(Lens|Azur)\./.test(cls);

  const classOwners = new Map();  // 类名 -> [{mod, files}]
  for (const m of active) {
    const touches = m.touches || {};
    for (const [cls, info] of Object.entries(touches)) {
      if (!info || !info.write) continue;   // 只读的不算
      if (!isGameObject(cls)) continue;     // 非游戏对象的不算
      if (!classOwners.has(cls)) classOwners.set(cls, []);
      classOwners.get(cls).push({ mod: m, files: info.files || [] });
    }
  }
  for (const [cls, group] of classOwners) {
    const uniq = [...new Map(group.map(g => [g.mod.id, g])).values()];
    if (uniq.length < 2) continue;
    push({
      severity: SEV.WARN,
      kind: 'same-class',
      title: '同时修改同一个游戏对象',
      detail: `两个 Mod 都会改写这个对象，同时启用时可能互相覆盖。` +
              `表现为其中某个 Mod 时好时坏，或者两个都不生效。`,
      advice: '如果发现某个 Mod 不生效，先试着停用另一个。不确定就先都留着，坏了再关。',
      mods: uniq.map(g => g.mod.id),
      data: { cls, names: uniq.map(g => g.mod.name), files: uniq.map(g => ({ name: g.mod.name, files: g.files })) },
    });
  }

  // 4) 3DMigoto：同一个 hash 被多个 Mod 覆盖
  //    每个 mod 的 TextureOverride 靠 hash 认游戏里的模型/贴图，
  //    hash 撞了就是争抢同一个对象，游戏里只会显示其中一个。
  const hashOwners = new Map();   // hash -> [{mod, file}]
  for (const m of active) {
    const kind = String(m.type || m.api || '').toLowerCase();
    if (kind !== '3dmigoto') continue;
    if (!m.path) continue;
    let hashes;
    try { hashes = scanModHashes(m.path); } catch { continue; }
    for (const [hash, info] of hashes) {
      if (!hashOwners.has(hash)) hashOwners.set(hash, []);
      hashOwners.get(hash).push({ mod: m, file: info.file });
    }
  }
  // 按「Mod 对」聚合：同一组 Mod 之间重叠 N 个 hash 只报一条，
  // 否则同一个角色的两个变体会刷十几条一样的警告。
  const pairMap = new Map();   // "idA|idB" -> { mods:[a,b], hashes:[] }
  for (const [hash, group] of hashOwners) {
    const uniq = [...new Map(group.map(g => [g.mod.id, g])).values()];
    if (uniq.length < 2) continue;
    for (let i = 0; i < uniq.length; i++) {
      for (let j = i + 1; j < uniq.length; j++) {
        const a = uniq[i].mod, b = uniq[j].mod;
        const key = [a.id, b.id].sort().join('|');
        if (!pairMap.has(key)) pairMap.set(key, { mods: [a, b], hashes: [] });
        pairMap.get(key).hashes.push(hash);
      }
    }
  }
  for (const [, pair] of pairMap) {
    const n = pair.hashes.length;
    const sample = pair.hashes.slice(0, 3).join('、') + (n > 3 ? ' 等' : '');
    push({
      severity: SEV.WARN,
      kind: 'same-hash',
      title: `${pair.mods.map(m => m.name).join(' 和 ')} 改了同一批模型`,
      detail: `共 ${n} 处重叠（hash ${sample}）。游戏同一时刻只会应用其中一个，` +
              `表现为其中一个不生效，或者来回闪。`,
      advice: '同一角色的不同版本只留一个。如果改的是不同部位，可以先都留着看效果。',
      mods: pair.mods.map(m => m.id),
      data: { hashCount: n, hashes: pair.hashes, names: pair.mods.map(m => m.name) },
    });
  }

  return { items, byMod };
}

/** 给每个 mod 挂上冲突标记，供 UI 显示 */
function attachConflictFlags(mods) {
  const { items, byMod } = detectConflicts(mods);

  for (const m of mods || []) {
    const idxs = byMod[m.id];
    if (!idxs || !idxs.length) {
      m.conflicts = [];
      m.conflictLevel = null;
      continue;
    }
    const list = idxs.map(i => items[i]);
    m.conflicts = list.map(i => ({ severity: i.severity, kind: i.kind, title: i.title }));
    // 最高严重度
    if (list.some(i => i.severity === SEV.ERROR)) m.conflictLevel = 'error';
    else if (list.some(i => i.severity === SEV.WARN)) m.conflictLevel = 'warn';
    else m.conflictLevel = 'info';
  }

  return { items, byMod };
}

module.exports = {
  detectConflicts,
  attachConflictFlags,
  extractTouchedClasses,
  scanModLua,
  scanModHashes,
  SEV,
};
