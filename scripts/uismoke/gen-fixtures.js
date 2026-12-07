// 重新生成 fixtures.json（渲染冒烟测试用的假数据）。
// 用的是真实的 Mod 仓库和真实的冲突检测结果，所以截出来的图能反映现状。
//
// 用法：node scripts/uismoke/gen-fixtures.js
'use strict';

const fs = require('fs');
const path = require('path');
const core = require('../../lib/core.js');

(async () => {
  const [conflicts, mods] = await Promise.all([core.getConflicts(), core.scanMods()]);

  const slim = mods.map(m => ({
    id: m.id,
    name: m.name,
    version: m.version,
    type: m.type,
    enabled: m.enabled,
    description: m.description,
    api: m.api,
    compatible: m.compatible,
  }));

  const out = path.join(__dirname, 'fixtures.json');
  fs.writeFileSync(out, JSON.stringify({ conflicts, mods: slim }, null, 2), 'utf8');
  console.log(`已写入 ${out}（冲突 ${conflicts.items.length} 条，Mod ${slim.length} 个）`);
})();
