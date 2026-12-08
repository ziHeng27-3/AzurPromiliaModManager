# UI 冒烟测试（截图）

给界面改动做的一键回归：加载真实的 `ui/index.html` + `ui/app.js`，
用假数据和假 `window.api` 把页面渲染出来，切到「冲突」页截图，
同时把 DOM 结构（条目数、三档 class、侧栏红点）打成 JSON 打出来。

看不到图也能看出坏没坏：条目数、`warn/info` 分档、摘要文案都会打印。

## 怎么跑

```powershell
# 1) 用当前真实的 Mod 仓库重新生成假数据（可选，想测新数据就重新生成）
node scripts/uismoke/gen-fixtures.js

# 2) 截图
node_modules\electron\dist\electron.exe scripts\uismoke\main-shot.js
```

产物在 `scripts/uismoke/out/`：

| 文件 | 内容 |
| --- | --- |
| `window.png` | 暖色主题下的冲突页（整窗） |
| `window-cool.png` | 赛博主题下的冲突页（整窗） |

## 注意

- 这是**测试工具**，不参与打包，`electron-builder` 的 `files` 里没它。
- `preload-mock.js` 是假 API，只保证 `app.js` 初始化能走完，不代表真实后端行为。
- 窗口是 `show: false` 建出来的，隐藏状态下 `capturePage()` 可能拿到上一帧；
  看 `window.png` / `window-cool.png`，那两个是在 `show()` 之后截的。
