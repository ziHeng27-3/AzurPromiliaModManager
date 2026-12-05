# Azur Mod Manager

《蓝色星原：旅谣》(Azur Promilia) 的 Mod 管理器。

把 Mod 拖进来就能用，不用管它是什么格式、套了几层文件夹（7z自己解压去）。

纯 Electron（JavaScript / HTML / CSS）。

---

## 功能

- **拖拽导入** —— 文件夹、`.zip`、`.rar`、`.7z` 直接拖进窗口
- **自动识别** —— 自动找 Mod 根目录（最多 12 层），自动判断类型
- **一键启动** —— 启动游戏并注入加载器，自动请求管理员权限
- **开关切换** —— 游戏运行中也能启用/禁用，自动热重载
- **设置面板** —— 读取 Mod 自带的 `config.ui.json` 生成界面
- **冲突检测** —— 标识重复 / 快捷键重复 / 改同一对象 / 替换同一模型
- **双主题** —— 暖色（默认）和赛博

---

## 下载

到 **[Releases](../../releases/latest)** 页面下载最新的 `AzurModManager-0.1.0.zip`，解压即用，**绿色版，不用安装**。

解压后得到：

```
AzurModManager-0.1.0\
├── AzurModManager.exe      ← 双击这个
├── resources\              程序本体和引擎
├── 3DMigoto-LICENSE\       第三方组件许可证
├── THIRD-PARTY-NOTICES.md  第三方许可声明
├── LICENSE.txt             本项目许可证（GPL-3.0）
└── *.dll                   运行库
```

第一次导入 Mod 后，程序会在 exe 同级自动创建 `mods\` 作为 Mod 仓库。
整个文件夹可以放到任意位置，`mods\` 会跟着走。

---

## 快速开始

### 1. 打开程序

双击 `AzurModManager.exe`。

### 2. 确认游戏路径

窗口顶部应该显示你的游戏路径，类似：

```
D:\AzurPromilia\AzurPromilia_Game
```

**没显示或者显示错了**，点顶部的文件夹图标，手动选到 `AzurPromilia_Game` 这个文件夹（注意是里面那层，不是 `AzurPromilia`）。

### 3. 装 Mod

把 Mod 文件夹或者压缩包**直接拖进窗口**。

窗口会变暗显示「松手即可导入」，松手后等两秒，Mod 出现在「Mod 库」里就算成功。

**不用提前解压，也不用整理文件夹结构。**

### 4. 启动游戏

点「启动游戏」。

**会弹 UAC 窗口，必须点「是」**，点「否」游戏能开但 Mod 不生效。

### 5. 进游戏

Mod 生效。

---

## 装 Mod 的细节

### 能拖什么

| 形式                         | 支持          |
| -------------------------- | ----------- |
| 文件夹（里面有 `mod.ini` 或任意 ini） | ✅           |
| 套了好几层文件夹                   | ✅（最多找 12 层） |
| `.zip` / `.rar` / `.7z`    | ✅           |
| 一次拖好几个                     | ✅           |
| 混着不相关的文件                   | ✅（会自动跳过）    |

### 压缩包怎么解

程序自动找系统里的工具：

- `.zip` → 系统自带 `tar.exe`（Windows 10 1803+ 都有）
- `.rar` → WinRAR 的 `UnRAR.exe` 或 7-Zip
- `.7z` → 7-Zip

没装的话，`.rar` / `.7z` 会提示你去装 7-Zip。

### 装完之后

Mod 出现在列表里，默认是**启用**状态。

但**还没进游戏目录**——真正部署发生在点「启动游戏」的时候。

### 删 Mod

卡片右下角「⋯」→ 删除。仓库和引擎里的副本会一起清掉。

---

## 启动游戏的三个选项

| 选项           | 干什么              | 什么时候用      |
| ------------ | ---------------- | ---------- |
| **只启动游戏**    | 直接拉起游戏并注入        | 官方启动器已经开着了 |
| **启动器 + 注入** | 先开官方启动器，等它拉游戏再注入 | 需要启动器做更新检查 |
| **纯原版**      | 不注入              | 排查问题       |

启动前会自动检查：游戏路径、官方启动器是否在跑、游戏目录有没有外来 DLL。

---

## 启用 / 禁用

点卡片上的开关就行。

**游戏运行中也能切**：

- 游戏没开 → 只改文件
- 游戏在跑 → 改完自动发 `Ctrl+Alt+F10` 让 3DMigoto 重载

不同 Mod 类型的热重载能力不同：

| 类型                | 热重载      |
| ----------------- | -------- |
| 3DMigoto（模型 / 贴图） | ✅ 有效     |
| AzurLua（脚本）       | ❌ 必须重启游戏 |

**注意**：3DMigoto 的重载会清除 Mod 的保存设置（某些 Mod 的开关状态会回到默认）。

---

## 冲突检测

每次打开、每次切换开关、每次导入删除后自动检查。

| 类型         | 说明                             |
| ---------- | ------------------------------ |
| **标识重复**   | 两个 AzurLua Mod 用了同一个 id，只会加载一个 |
| **快捷键重复**  | 两个 Mod 抢同一个键                   |
| **改同一对象**  | 两个 AzurLua Mod 写同一个游戏类         |
| **替换同一模型** | 两个 3DMigoto Mod 覆盖同一批 hash     |

只检查**已启用**的 Mod。没有冲突时导航栏不显示红点。

---

## 常见问题

### 游戏启动后闪一下就没了

先用「纯原版」模式试试，确认游戏本身能跑。

能跑 → 是注入的问题，看 `bundle\engine\AzurLua\logs\` 最新日志。

### 弹窗说「检测到非法劫持模块」

游戏反作弊检测到 `d3d11.dll` 了。这是正常的——它就是 3DMigoto 的注入器。

### Mod 装了但没变化

按顺序试：

1. 点「热重载」
2. 切场景或重进角色
3. 重启游戏
4. 还是不行 → 可能 Mod 和游戏版本不匹配

**版本不匹配怎么判断**：Mod 靠 hash 认模型，游戏更新后 hash 变了就静默失效。把 `d3dx.ini` 的 `hunting = 0` 改成 `1`，进游戏按小键盘 `0` 抓当前 hash 对比。

### 拖进去没反应

确认拖的是文件夹或压缩包，不是单个文件。

### 「打开仓库」没反应

v0.1.0 已修复。仓库现在在 `exe 同级目录\mods\`。

---

## 从源码运行

需要 Node.js 18+。

```bash
npm install
npm start
```

## 构建

```bash
# 文件夹版（推荐）
npx electron-builder --win --dir

# 便携版（单文件）
npm run dist
```

国内网络建议先设镜像：

```powershell
$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
$env:ELECTRON_BUILDER_BINARIES_MIRROR = "https://npmmirror.com/mirrors/electron-builder-binaries/"
```

---

## 已知限制

- 只支持 Windows + DX11
- AzurLua 脚本的热重载只对 `main.lua` 生效
- 热键只能读不能改
- Mod 效果依赖游戏版本，游戏更新后可能失效
- 游戏反作弊可能拦截注入

---

## 免责声明

**本项目仅供学习和研究使用。**

- 使用本工具修改游戏可能违反游戏用户协议
- **因使用本工具导致的账号封禁、数据丢失等一切后果，由使用者自行承担**
- 作者不对任何直接或间接损失负责
- 请勿将本工具用于商业用途
- 请在下载后 24 小时内删除，支持正版游戏

**如果你不接受以上条款，请不要使用本工具。**

---

## 鸣谢

**DeepSeek**

第三方组件：

- [3DMigoto](https://github.com/bo3b/3Dmigoto) —— DirectX 11 wrapper
- AzurLua —— 游戏 Mod 的 Lua 运行时（MIT，作者 horizon8964）
- APMI —— 3DMigoto 的 Mod 管理扩展

---

## 许可

**本项目整体采用 [GPL-3.0](LICENSE)。**

原因是分发包里包含 3DMigoto 的 `d3d11.dll`，它本身是 GPL-3.0 授权。既然要分发它，整个分发物就必须遵守 GPL-3.0。

### 分发包内的第三方组件

| 组件               | 文件                                      | 许可      | 许可证位置                                    |
| ---------------- | --------------------------------------- | ------- | ---------------------------------------- |
| **3DMigoto**     | `bundle/engine/d3d11.dll`               | GPL-3.0 | `bundle/engine/3DMigoto/LICENSE.GPL.txt` |
| **3DMigoto**（配置） | `bundle/engine/d3dx.ini`                | GPL-3.0 | 同上                                       |
| **AzurLua**      | `bundle/engine/AzurLua/AzurLuaHost.dll` | MIT     | `bundle/engine/AzurLua/LICENSE`          |
| **APMI**         | `bundle/engine/APMI/main.ini`           | 见其原项目   | —                                        |

### 你的权利

- 可以自由使用、修改、再分发本项目
- 再分发时必须**保留所有许可证文件**，包括 `bundle/engine/3DMigoto/` 下的两份
- 修改后的版本也必须以 GPL-3.0 发布

### 注意事项

3DMigoto 的 `COPYING.txt` 里有说明：随它一起分发的 shader 修复文件（`ShaderFixes\`）**不**受 GPL 覆盖，版权归各自作者所有。

详见 [bundle/engine/3DMigoto/COPYING.txt](bundle/engine/3DMigoto/COPYING.txt)。
