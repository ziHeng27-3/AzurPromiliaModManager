# 第三方组件许可声明

Azur Mod Manager 分发包内包含以下第三方组件。各组件版权归原作者所有，遵循各自的许可协议。

本文件必须在分发时随附，不得删除。

---

## 1. 3DMigoto

| 项目 | 内容 |
|---|---|
| **文件** | `bundle/engine/d3d11.dll`、`bundle/engine/d3dx.ini`、`bundle/engine/ShaderFixes/` |
| **作用** | DirectX 11 wrapper，拦截 Draw Call 替换模型与贴图 |
| **许可** | GNU General Public License v3.0 |
| **来源** | https://github.com/bo3b/3Dmigoto |
| **许可证全文** | `3DMigoto-LICENSE/LICENSE.GPL.txt`、`bundle/engine/3DMigoto/LICENSE.GPL.txt` |

### 版权声明（摘自 3DMigoto 的 COPYING.txt）

```
The source code of 3Dmigoto is released under the GPLv3 license - refer to
LICENSE.GPL.txt for details.

Any shaders distributed along with 3Dmigoto as part of game fixes are not
covered by the license of 3Dmigoto, and are owned by their respective copyright
holders - these are modified and distributed in good faith for the sole purpose
of fixing problems in the original games.

3Dmigoto makes use of the Deviare-InProcess library from Nektra, which is
licensed under the General Public License version 3 - refer to LICENSE.GPL.txt
for details.
```

### 对本项目的影响

因为分发包包含 3DMigoto（GPL-3.0），**本项目整体也以 GPL-3.0 发布**。

详见项目根目录的 `LICENSE`（GPL-3.0 全文）。

### ShaderFixes 例外

`bundle/engine/ShaderFixes/` 下的 shader 修复文件**不受 GPL 覆盖**，版权归各自的 Mod 作者所有，仅用于修复原游戏的问题。

---

## 2. AzurLua

| 项目 | 内容 |
|---|---|
| **文件** | `bundle/engine/AzurLua/AzurLuaBootstrap.dll`、`bundle/engine/AzurLua/AzurLuaHost.dll`、`bundle/engine/AzurLua/runtime/bootstrap.lua` |
| **作用** | 游戏 Mod 的 Lua 脚本运行时 |
| **许可** | MIT License |
| **版权** | Copyright (c) 2026 horizon8964 |
| **许可证全文** | `bundle/engine/AzurLua/LICENSE` |

### MIT 许可要求

MIT 许可要求在**软件的所有副本**中保留版权声明和许可通知。

本项目的履行方式：

1. `bundle/engine/AzurLua/LICENSE` 随分发包一起分发
2. 本文件（`THIRD-PARTY-NOTICES.md`）在分发包根目录随附
3. 程序内「关于」页面提供打开本文件的入口

### 许可全文

```
MIT License

Copyright (c) 2026 horizon8964

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 3. Electron

| 项目 | 内容 |
|---|---|
| **文件** | `AzurModManager.exe`、`*.dll`、`*.pak`、`resources.pak`、`snapshot_blob.bin` |
| **作用** | 应用运行时框架 |
| **许可** | MIT License |
| **版权** | Copyright (c) Electron contributors；Copyright (c) 2013-2020 GitHub Inc. |
| **许可证全文** | `LICENSE.electron.txt` |

---

## 4. Chromium

| 项目 | 内容 |
|---|---|
| **文件** | `AzurModManager.exe`（内嵌）、`icudtl.dat`、`v8_context_snapshot.bin` |
| **作用** | Electron 的渲染引擎 |
| **许可** | BSD 3-Clause 及多个其他开源许可 |
| **版权** | Copyright (c) The Chromium Authors |
| **许可证全文** | `LICENSES.chromium.html` |

---

## 5. koffi

| 项目 | 内容 |
|---|---|
| **文件** | `resources/app.asar.unpacked/node_modules/koffi/` |
| **作用** | Node.js 的 FFI 库，用于调用 Win32 API |
| **许可** | MIT License |
| **版权** | Copyright (C) 2026 Niels Martignène |
| **来源** | https://koffi.dev |

### 许可全文

```
MIT License

Copyright (C) 2026 Niels Martignène <niels.martignene@protonmail.com>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 6. Node.js

| 项目 | 内容 |
|---|---|
| **文件** | 内嵌于 `AzurModManager.exe` |
| **作用** | Electron 主进程的 JavaScript 运行时 |
| **许可** | MIT License |
| **版权** | Copyright (c) Node.js contributors；Copyright (c) Joyent, Inc. |
| **来源** | https://nodejs.org |

### 许可全文

```
Copyright Node.js contributors. All rights reserved.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to
deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or
sell copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS
IN THE SOFTWARE.
```

---

## APMI 目录说明

`bundle/engine/APMI/main.ini` 是**本项目自行编写**的 3DMigoto 规则文件，用于让只有 `[TextureOverride]` 的 Mod（xymm / XXMI 格式）能正确挂勾蒙皮着色器。

它不包含任何第三方代码，随本项目以 GPL-3.0 分发。

### 与本目录名相关的澄清

**本项目不包含 XXMI 官方发布的 APMI 模块。**

- `APMI` 是 XXMI 家族（GIMI / SRMI / ZZMI / WWMI / APMI）对
  「Azur Promilia Model Importer」的命名，归属 [SpectrumQT/XXMI-Launcher](https://github.com/SpectrumQT/XXMI-Launcher)
- 本项目的 `bundle/engine/APMI/` 目录**只包含一个 13 行的自写 ini**，
  没有官方 APMI 的任何模型、贴图、着色器、配置或二进制文件
- 目录名与 section 前缀沿用 `APMI` 只是为了与 `d3dx.ini` 的
  `include = APMI\main.ini` 对应，**不表示与官方 APMI 存在代码、授权或从属关系**
- 需要官方 APMI 的完整功能，请使用 XXMI Launcher

---

## 汇总表

| 组件 | 许可 | 是否要求随附许可全文 | 履行状态 |
|---|---|---|---|
| 3DMigoto | GPL-3.0 | ✅ 是 | ✅ `LICENSE.txt` + `3DMigoto-LICENSE/` |
| AzurLua | MIT | ✅ 是 | ✅ `bundle/engine/AzurLua/LICENSE` + 本文件 |
| Electron | MIT | ✅ 是 | ✅ `LICENSE.electron.txt` |
| Chromium | BSD-3-Clause 等 | ✅ 是 | ✅ `LICENSES.chromium.html` |
| koffi | MIT | ✅ 是 | ✅ 本文件 |
| Node.js | MIT | ✅ 是 | ✅ 声明见本文件第 6 节（内嵌于 exe，无独立文件） |
| APMI | GPL-3.0（本项目） | — | ✅ |

---

## 更新记录

- **2026-12**：初版。补全 3DMigoto 的 GPL-3.0 全文与 COPYING，修正项目整体许可从 MIT 到 GPL-3.0。
- **2026-12-06**：新增「APMI 目录说明」澄清段，明确本项目不含 XXMI 官方 APMI 模块，`bundle/engine/APMI/main.ini` 为本项目自写并以 GPL-3.0 分发。

---

如有许可相关问题，请在项目仓库提 issue。
