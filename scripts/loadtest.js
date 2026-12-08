// 实测加载器能否被进程加载。
//
// 做法：用 LoadLibraryW 按完整路径加载 d3d11.dll。
// 当前进程是 node.exe，不匹配 d3dx.ini 的 target —— 3DMigoto 会在 DllMain 里
// 主动返回 FALSE。所以「返回 NULL + 错误码 1114」正是我们要的结果：
// 说明 PE 结构完整、依赖齐全、DllMain 进去了、target 校验也正常工作。
//
// 加载成功后立刻 FreeLibrary，不留痕。
'use strict';

const path = require('path');
const koffi = require('koffi');

const kernel32 = koffi.load('kernel32.dll');
const LoadLibraryW = kernel32.func('void* __stdcall LoadLibraryW(const wchar_t* lpLibFileName)');
const FreeLibrary = kernel32.func('int __stdcall FreeLibrary(void* hLibModule)');
const GetLastError = kernel32.func('uint32 __stdcall GetLastError()');

const target = path.resolve(process.argv[2] || path.join(__dirname, '..', 'bundle', 'engine', 'd3d11.dll'));
console.log('目标：' + target);

let h = null;
try {
  h = LoadLibraryW(target);
} catch (e) {
  console.log('LoadLibraryW 调用异常：' + e.message);
}

const err = GetLastError();

if (h && h !== koffi.NULL) {
  console.log('加载成功，句柄非空 —— DllMain 接受了这次加载');
  FreeLibrary(h);
  console.log('已 FreeLibrary');
  process.exitCode = 0;
} else {
  const meaning = {
    1114: 'DllMain 返回 FALSE（target 不匹配时的正常表现）',
    126: '找不到模块（依赖缺失或路径不对）',
    193: '不是有效的 Win32 程序（位数不对）',
    1260: '被系统策略拦截',
    5: '拒绝访问',
  }[err] || '未知错误';
  console.log(`加载返回 NULL，GetLastError = ${err} —— ${meaning}`);
  process.exitCode = err === 1114 ? 0 : 1;
}
