# migo-web-adapter

[English](README.md) | [中文](README.zh-CN.md)

一个浏览器风格的 BOM/DOM 适配层，构建在 [migo](https://github.com/minigame-labs/migo-runtime) 小游戏运行时之上。让为浏览器式环境编写的游戏在 migo 上运行，方式是把 `window.*`、`document.*`、`Image`、`XMLHttpRequest` 等映射到对应的 `migo.*` API 上。

migo 运行时刻意**不内置 BOM/DOM**——它只提供 `migo.*` 加标准 JavaScript。浏览器风格的全局对象是这个适配层的职责。如果你的内容是 wx 形态的（直接调用 `wx.*`），请看 [`migo-wx-adapter`](https://github.com/minigame-labs/migo-wx-adapter)。两者发布的全局对象不同，但它还会移除 Web Audio 的全局对象（`AudioContext`、`AudioWorkletNode` 等）：小游戏平台没有这些，而浏览器内容会用到。

## 什么时候需要它

- 你的游戏使用浏览器全局对象（`document.createElement`、`new Image()`、`window.innerWidth`、`XMLHttpRequest`、`localStorage`、`WebSocket` 等）。
- 你的引擎是基于浏览器式环境构建的（Pixi / Phaser / three.js / Babylon.js / PlayCanvas / 自研 WebGL 技术栈:实际跑过哪些见下面的**已验证的引擎**）。
- 你想以最小改动把一个 wx 风格的游戏搬到 migo 上运行。

如果你的游戏只直接调用 `migo.*` API（不用 `window`，不用 `document`），你不需要这个适配层。

## 已验证的引擎

下面列出的全部由我们的引擎测试搭配本适配层原样运行(版本固定;场景绘制已知颜色并读回像素、回放点击与拖拽、从游戏包加载资源、播放声音)。各引擎跑过的宿主不同,表中已注明;没有写出的宿主,这里不作任何声明。

以下在 macOS 宿主与 iPhone 12(Performance+)上运行过(均为 2026-10-09),也在华为 Mate 30 Pro(Android,2026-11-19)上运行过。点击与拖拽只在 macOS 宿主与 Linux player 上回放。

| 引擎 | 版本 | 检查内容 |
|---|---|---|
| Pixi | 7.4.3 | 渲染(图形、精灵、文本、渲染纹理)、ticker、指针事件 |
| Phaser | 3.90.0 | 渲染、场景输入(`pointerdown` 落在点击的精确位置)、加载器(图片、精灵表、JSON、文本、音频、缺失文件)、声音播放到 `complete` 事件 |
| three.js | 0.186.1 | 渲染、阴影、MSAA 目标、PMREM 环境、实例化、蒙皮、深度纹理、多渲染目标、OrbitControls、FileLoader / TextureLoader / AudioLoader / GLTFLoader |
| Babylon.js | 9.29.0 | 渲染、光照场景、动态纹理、指针拾取 |
| PlayCanvas | 2.22.6 | 渲染、触摸输入 |
| Howler.js | 2.2.4 | 经 WebAudio 与 `<audio>` 元素两条路径加载、解码、播放并结束声音 |
| Egret | 5.4.1 | 渲染(图形、透明度与混合模式、变换、滚动矩形、canvas 纹理与文件纹理、文本)、经 `DOMParser` 读取的 XML 资源、帧时钟驱动的缓动 |
| EaselJS | 2.0.0-beta.4 | Canvas 2D 图形、变换、位图、缓存的 `ColorFilter`、文本、命中测试、ticker |
| p5.js | 1.11.3 | 图形、文本、包内图片、像素读写、`createGraphics`、混合模式、变换、滤镜 |

在 iPhone 上,Phaser 的 Canvas 渲染器有三项检查是已知失败(WebGL 渲染器不受影响)。Egret 的引擎文件不在 npm 上,测试按 commit 与 sha256 固定。

此后加入的引擎,每个一到几个场景,在所列宿主上运行过(Linux player 是无界面的参考宿主;Linux C 宿主嵌入的是 C ABI):

| 引擎或库 | 版本 | 运行过的宿主 |
|---|---|---|
| PixiJS 4、Phaser CE、regl、OGL、Planck.js | 4.8.9、2.22.0、2.1.1、1.0.11、1.4.2 | Linux player、Linux C 宿主、macOS 宿主 |
| CanvasKit、deck.gl、TensorFlow.js | 0.42.0、9.4.2、4.22.0 | Linux player、华为 Mate 30 5G |
| PixiJS 8、Kontra、LittleJS、Matter.js、Rapier | 8.23.0、10.0.2、1.31.0、0.20.0、0.21.0 | Linux C 宿主 |
| Hilo、cannon-es、Konva、Paper.js、Two.js | 2.0.2、0.20.0、10.11.0、0.17.0、0.8.24 | Linux C 宿主 |
| Phaser 4、Excalibur、Kaplay、melonJS、Galacean | 4.2.1、1.0.1、3001.0.19、20.17.0、1.6.14 | Linux player |
| LayaAir(引擎库,3.x 与 2.x) | 3.4.3、2.13.8 | Linux player |
| lottie-web、pdf.js | 5.13.0、6.5.438 | Linux player |

另外还经本适配层运行过完整的构建产物,运行到标题画面:其中有 Godot、Defold、GDevelop 的 web 导出,以及基于 CesiumJS、MapLibre GL JS 的页面。这些是在 Linux player 上验证的。

Cocos Creator **没有**经本适配层验证:它的工程以小游戏导出的形式经 [`migo-wx-adapter`](https://github.com/minigame-labs/migo-wx-adapter) 运行;LayaAir 的工程也是如此,上表中的只是它的引擎库。

## 安装

目前没有发布到 npm，请从 GitHub 安装。源码是纯 ESM，不需要构建。

```sh
npm install github:minigame-labs/migo-web-adapter
```

```js
// 游戏入口,在引擎启动之前
import "@minigame-labs/migo-web-adapter";
// 或者，使用 require/AMD 加载器:
require("./src/index.js");
```

适配层通过 `globalThis.__migoWebAdapterInjected` 检测重复引入，重复 import 两次是安全的。

### 通过运行时启动前置脚本实现零改动测试

如果你有一个第三方的浏览器风格游戏，它**没有**引入这个适配层，而你也不想（或不能）修改它的源码，migo 运行时可以把这个适配层作为*启动前置脚本（boot prelude script）*注入进去。先构建一次 IIFE 打包产物，再通过 `InitOptions::with_prelude_script` 喂给运行时。

构建打包产物:

```sh
npm run build
# → dist/migo-web-adapter.bundle.js
```

接入运行时（Rust 端，例如桌面启动器或 Android JNI 引导代码）:

```rust
let bundle = std::fs::read_to_string("path/to/migo-web-adapter.bundle.js")?;
let init = InitOptions::new()
    .with_prelude_script("<migo-web-adapter>", bundle)
    // ... other options
    ;
// then EvaluateModule the game's entry as usual
```

在 Android 上，通过 `RuntimeConfig.Builder` 配置:

```java
String bundle = readAssetAsString(context, "migo-web-adapter.bundle.js");
RuntimeConfig config = new RuntimeConfig.Builder(context)
        .addPreludeScript("<migo-web-adapter>", bundle)
        .build();
```

把 `migo-web-adapter.bundle.js` 放进你 App 的 `assets/` 目录，这样宿主 App 就能在启动时读取一次，并把源码传给 builder。

前置脚本会在每次 `EvaluateModule` 之前运行在全局作用域中，所以游戏能看到 `window.innerWidth`、`document.createElement`、`Image`、`XMLHttpRequest` 等已经就绪。多次调用 `with_prelude_script` 会按声明顺序累积并依次执行；同一个 `__migoWebAdapterInjected` 哨兵值，使得这个打包产物可以安全地与一个*同时也*引入了 ESM 入口的游戏组合使用。

## 参考

[REFERENCE.zh-CN.md](REFERENCE.zh-CN.md) 列出适配层提供的全部全局对象、它们与 `migo.*` 的对应关系、哪个画布显示在屏幕上、窗口属性的取值，以及源码目录。

## 这个适配层不是什么

- **不是完整的 DOM**。我们提供一棵基础的 `Node`/`Element`/`HTMLElement` 树，够引擎及其页面使用：`appendChild`、`parentNode` / `parentElement`、`firstChild` / `nextSibling` 及只看元素的同类成员、`setAttribute`，按标签、类、id、name 和选择器查找（静态页面所能回答的 Selectors Level 4：全部组合符，结构与逻辑伪类，含 `:has()` 与 `:nth-child(An+B of S)`，`:scope`、`:checked` / `:disabled` / `:enabled` / `:focus` / `:hover` / `:active`，属性标志；需要适配层不跟踪的状态的伪类，如 `:focus-visible`、`:valid`、`:lang()`，抛出说明原因的 SyntaxError），经 `insertAdjacentHTML` 解析 HTML 片段、经 `DOMParser` 解析整个文档，但没有 HTML 标准的错误恢复。其布局（`src/layout.js`）是为了摆放画布：把画布排在它的各级祖先里（块级流、flex、grid 的单个子项、定位、变换），并按样式给出元素的尺寸，宽度随文字的盒子则按其文字给出。它不排页面的文字，也不排块里画布旁边的内容；除画布外的元素都不绘制。
- **不是完整的浏览器网络栈**。`XMLHttpRequest`、`fetch`、`WebSocket` 和 `EventSource` 覆盖了引擎常见的代码路径。没有 CORS 检查，请求也不携带 cookie：`document.cookie` 只读回页面脚本自己设置的内容。
- **不是完整的 WebAudio**。`new Audio(src)` 会桥接到 `migo.createInnerAudioContext`。`AudioContext` 图（振荡器、滤波器等）由 migo 运行时直接在 `globalThis.AudioContext` 下提供，不是由这个适配层提供的。
- **`FileReader` 不流式读取 `Blob`**。`Blob` 的字节在内存里，所以一次读取是一个任务，只有一次 `progress`；和浏览器一样，读取的必须是 `Blob` 或 `File`。

如果你需要以上任何一项，欢迎扩展这个适配层——源码是 ESM，且没有依赖。

## 运行测试

```sh
node tests/adapter.test.mjs   # 其中一个
# 或者运行全部 tests/*.test.mjs，每个一个进程（scripts/run-tests.mjs）——
# `npm test` 还会先经 `pretest` 脚本重新构建 dist/migo-web-adapter.bundle.js
npm test
```

`adapter.test.mjs` 给 `globalThis.migo` 打桩为一个伪造的运行时，引入适配层，
并对 BOM/DOM/事件/网络行为做端到端断言;其余的 ESM 测试各自针对一个行为领域
(手柄、指针/鼠标兼容、键盘、选择器、布局、样式表等)做同样的事情。
`bundle.test.mjs` 会在 `vm.Context` 中针对 `dist/migo-web-adapter.bundle.js`
重跑一个精简子集，以确认这份 IIFE 注入的能力面与 ESM 版本一致。

## 许可证

MIT
