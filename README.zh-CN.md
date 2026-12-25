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

下面列出的全部由 conformance 的 `engines/` 套件搭配本适配层原样运行(版本固定;场景绘制已知颜色并读回像素、回放点击与拖拽、从游戏包加载资源、播放声音)。各引擎跑过的宿主不同,表中已注明;没有写出的宿主,这里不作任何声明。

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

在 iPhone 上,Phaser 的 Canvas 渲染器有三项检查是已知失败(WebGL 渲染器不受影响)。Egret 的引擎文件不在 npm 上,套件按 commit 与 sha256 固定(`engines/vendor/egret.pin`)。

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

套件的 `games/` 目录还经本适配层运行完整的构建产物,以标题画面判定:其中有 Godot、Defold、GDevelop 的 web 导出,以及基于 CesiumJS、MapLibre GL JS 的页面。这些是在 Linux player 上验证的。

Cocos Creator **没有**经本适配层验证:它的工程以小游戏导出的形式经 [`migo-wx-adapter`](https://github.com/minigame-labs/migo-wx-adapter) 运行;LayaAir 的工程也是如此,上表中的只是它的引擎库。

## 安装

这个适配层是纯 ESM 源码——不需要构建步骤。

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

## `globalThis` 上暴露了什么

| 类别 | 名称 |
|---|---|
| BOM 标量 | `innerWidth`、`innerHeight`、`outerWidth`、`outerHeight`、`screenWidth`、`screenHeight`、`devicePixelRatio` |
| BOM 对象 | `screen`、`navigator`、`location`、`document`、`localStorage`。`document`、`navigator`、`screen`、`history` 的成员和浏览器一样位于 `Document`、`Navigator`、`Screen`、`History` 的原型上：页面在原型上重定义的成员对对象生效，浏览器里只读的成员页面不能赋值 |
| Window 自引用 | `window`、`self`、`parent`、`top`；全局对象是一个 `Window`（`window instanceof Window` 为真；它是接口，构造函数会抛错），`focus()` / `blur()` 不做任何事：游戏窗口始终是聚焦的那个 |
| 文档与窗口成员 | `document.cookie`：脚本设什么就读回什么（`name=value` 对）——同名再设即替换，`expires` 已过或 `max-age` 不大于 0 即删除，拒绝 `HttpOnly`，不发往任何地方、运行结束即消失。文档标记的属性（`doctype`、`compatMode`、`characterSet`、`contentType`、`referrer`、`domain`、`lastModified`、`dir`、`designMode`）；`scripts`、`forms`、`images`、`links`、`anchors`、`embeds` 为实时集合；`scrollingElement`；全屏 API（`requestFullscreen`、`fullscreenElement`、`fullscreenEnabled`、在元素与 document 上的 `fullscreenchange`、`exitFullscreen` 及 `webkit` 前缀名）；窗口内某点的 `elementFromPoint` 与 `elementsFromPoint`；`execCommand` 及其查询（都不支持任何命令）；document 的 `on<event>` 属性（设置前为 null）。`history`（`pushState`、`replaceState`、`back`、`forward`、`go`、`state`、`length`）改变 `location` 读到的地址而不加载任何东西，触发 `popstate`，只有片段不同时再触发 `hashchange`；设置 `location.hash` 是片段导航，去别的文档的导航不执行。`requestIdleCallback`（带 deadline、在之后的任务里运行）与 `cancelIdleCallback`；`CSS.supports` 与 `CSS.escape`；`visualViewport`（缩放为 1 时窗口的尺寸，随窗口收到 `resize`）；以及窗口的 `name`、`status`、`closed`、`opener`、`frameElement`、`length`、`screenX`/`screenY`，和不能开窗、移窗的页面所有的 `open`、`close`、`print`、`stop`、`moveTo`、`resizeTo` 等。 |
| 构造函数 / 类 | `Image`、`Audio`、`XMLHttpRequest`、`WebSocket`、`EventSource`、`FileReader`、`HTMLElement`、`Element`、`Node`、`Document`、`HTMLDocument`（document 是一个 `HTMLDocument`；`hidden` 与 `visibilityState` 是 `Document.prototype` 上的 getter，Ebitengine 就这样读取它们）、`EventTarget`、`Event`、`TouchEvent`、`MouseEvent`、`WheelEvent`、`KeyboardEvent`、`CompositionEvent`、`DeviceMotionEvent`、`GamepadEvent`、`HTMLImageElement`、`HTMLCanvasElement`、`HTMLAudioElement`、`HTMLMediaElement`、`HTMLVideoElement` |
| 屏上画布 | `globalThis.canvas`(也可通过 `document.getElementById("GameCanvas")` 获取) |
| Audio 元素 | `new Audio(src)`;`canPlayType` 按运行时能解码的格式作答(PCM WAV、MP3、Ogg Vorbis、AAC:`"probably"` / `"maybe"` / `""`),`play()` 返回 promise |
| 资源加载 | `XMLHttpRequest`(同步请求可读包内文件、`data:` 与 `blob:` URL,对网络则是 `NetworkError`;`responseType: "document"` 可解析 XML 与 `text/html` 响应)与 `fetch` / `Headers` / `Request` / `Response`,支持三类 URL:网络(`migo.request`)、`data:` 与 `blob:`,以及**游戏包**——相对路径(`assets/a.json`、`./a.png?v=3`)或源相对路径(`/assets/a.json`)都读取包内文件,文件不存在是一次已完成的请求,状态 404。`Blob` / `File`、`URL.createObjectURL`(`Image` 可以加载它)、`createImageBitmap(blob)`、`FileReader`、`TextEncoder` / `TextDecoder`(UTF-8、UTF-16LE、windows-1252、GBK)、`AbortController` / `AbortSignal`;`EventTarget` 支持 `once`、`signal` 与 `handleEvent` 对象。网络响应边到达边交付:`fetch` 在收到响应头时即完成,`body` 是 `ReadableStream`(见下) |
| DOM 指针 | `PointerEvent`(`pointerId`、`pointerType`、`isPrimary`、`pressure`、`width/height` 等);`setPointerCapture` / `releasePointerCapture` / `hasPointerCapture` |
| DOM 触摸 | `Touch`(`identifier`、`target`、`clientX/Y`、`pageX/Y`、`screenX/Y`、`radiusX/Y`、`rotationAngle`、`force`);`TouchEvent` 的 `touches` / `targetTouches` / `changedTouches` 带 `item(i)` |
| 事件派发 | 在节点上 `dispatchEvent` 时事件沿其路径传递——元素的各级祖先，然后 `<body>`、`<html>`、document 与 window（屏幕画布未被页面放进文档时，从 `<body>` 开始）——先自上而下经过捕获监听器，`bubbles` 时再自下而上经过其余监听器，目标自己的在中间、捕获的在先。事件说明自己在哪：`eventPhase`、`currentTarget`、`composedPath()`、`srcElement`。`stopPropagation()`（及 `cancelBubble = true`）在调用它的节点之后结束传递，`stopImmediatePropagation()` 在该监听器之后；`passive` 监听器的 `preventDefault()` 不生效；`returnValue = false` 取消可取消的事件。同一函数与 `capture` 标志只算一个监听器，`once`、`signal` 照常可用。document 上的 `load` 不再传到 window。window 与 document 的 `on<event>` 属性在非捕获阶段与监听器一同运行；抛出异常的监听器会被报告，其余照常运行；对正在派发的事件再次派发是 `InvalidStateError`。运行时由用户操作产生的事件 `isTrusted` 为 true，脚本创建的为 false。 |
| DOM 实现 | `document.implementation`(`DOMImplementation`):`createHTMLDocument(title)` 造一个不属于任何窗口的文档——`<html>` 含 `<head>` 与 `<body>`、`defaultView` 为 null、自己的节点树、`createElement`、`createDocumentFragment`、`innerHTML`、`adoptNode`、`importNode`——正是 jQuery 3 加载时和每次解析字符串时造的那种;还有 `createDocumentType`、`hasFeature`。`createDocument` 由脚本造 XML 文档 |
| XML 与 HTML 文档 | `DOMParser` 与 `XMLSerializer`。XML(`text/xml`、`application/xml`、`application/xhtml+xml`、`image/svg+xml`):文档、带属性与命名空间的元素、文本、CDATA、注释与处理指令;格式不合法的文档返回 `<parsererror>` 根节点,与浏览器一致。`text/html` 解析成一个不属于任何窗口的文档,不含 HTML 标准的错误恢复(Cesium 里的 DOMPurify 就这样解析要净化的内容)。Egret 在加载时创建解析器并用它读取全部 XML 资源;Cocos 与 Laya 用同一对接口读取 `.fnt`、`.tmx` 与 `.plist` |
| 范围与选区 | `Range`（`document.createRange()`；边界随树的变化移动，有 `extractContents`、`cloneContents`、`insertNode`、`surroundContents`、`createContextualFragment`，矩形按整个盒子而不是按文字行给出）、`StaticRange`，以及 `getSelection()` 的 `Selection` 和 `selectionchange`。选区不会画出来 |
| 弹出层 | `showPopover()`、`hidePopover()`、`togglePopover()`、`popover` 属性、`beforetoggle` 与 `toggle`（`ToggleEvent`）、`:popover-open`、`:open`、`:modal`；没有显示的弹出层和关闭的 `<dialog>` 不占位置。不支持 `popovertarget`，点击别处也不会关闭 |
| 广播频道 | `BroadcastChannel`：发出的消息在下一个任务里送到页面和它的 worker 中同名的其他频道 |
| navigator 的其余成员 | `sendBeacon`（同时在途最多 64 KiB）、`permissions.query()`、`storage`（`estimate()` 取自 `migo.getStorageInfoSync()`）、`wakeLock`（经 `migo.setKeepScreenOn`）、空的 `plugins` 与 `mimeTypes` |
| 属性别名 | 样式中的 `webkitTransform`、`-webkit-transform` 以及 Chromium 为属性保留的其他第二个名字（如 `word-wrap`）就是那个属性本身 |
| CSS `zoom` | 按 Chromium 的规则参与布局：元素及其内部的长度按累计倍数放大，`offsetWidth`、`clientWidth` 和计算样式仍是未缩放的值；`currentCSSZoom` |
| CSS 背景 | 页面画在画布下面的图片：`url()`、线性、径向和锥形渐变(含 repeating 与 `-webkit-` 写法)，可多层，按 `background-size`、`-position`、`-repeat`、`-origin`、`-clip` 和 `-attachment: fixed` 摆放，对根元素、body 和所显示画布所在的各级元素生效。简写会重置它的各个分项；样式表文件里的 `url()` 相对该文件解析 |
| 鼠标事件的坐标 | `clientX` 等为整数（指针事件保留小数）；`offsetX`、`offsetY` 是元素自己的坐标，已除去 `transform` 和 `zoom` |
| 网页字体 | `new FontFace(family, source, descriptors)`——`source` 是 CSS 的 `src` 列表(`url(...) format(...)`,按顺序尝试;`local(...)` 和 `format()` 不是 TrueType、OpenType、WOFF、WOFF2 的源跳过)或字体字节——以及 `load()`、`loaded`、`status`;`document.fonts`(`FontFaceSet`:`add`、`delete`、`has`、`clear`、迭代、`load(font)`、`check(font)`、`ready`、`status`,`loading` / `loadingdone` / `loadingerror` 事件)。字体在加载时以其 family 经 `migo.loadFont` 注册(TTF、OTF、WOFF、WOFF2):包内 URL 直接按路径,网络、`data:`、`blob:` URL 或字节经临时文件。已加载的字体不论是否在 `document.fonts` 里都能用于绘制,`delete` 也不会注销它。生效样式表里的 `@font-face` 规则(媒体条件和外层 `@media` 成立、未 disabled)是 `document.fonts` 里的一个字体,URL 相对样式表自身解析,并立即加载——浏览器是在文字第一次用到时才加载,运行时看不到这一点——所以 `document.fonts.ready` 会等它;和浏览器一样它是 CSS 关联的(`delete`、`clear` 不动它),规则不再生效时离开集合 |
| 样式表 | `<style>` 的文本和 `<link rel="stylesheet">` 从包内读到的文件(链接进入文档时读取,所以其后的脚本运行前规则已生效;随后触发 `load` 或 `error`),各带 `media`,按文档顺序,在文档中时生效。顶层、相互嵌套的,以及条件成立的 `@media`、`@supports`、`@layer` 块里的样式规则生效,`@import` 引入的样式表也一样;层叠顺序:`!important`、style 属性、层叠层、选择器优先级、出现顺序;body 的 `bgcolor` 是低于所有规则的提示。`margin`、`padding`、`inset` 展开到四边,`background` 取其颜色;解析 `var()`、`inherit`、`initial`、`unset`。选择器同 `querySelector`;带伪元素(`::before`)的规则不作用于任何元素,适配层无法回答的选择器(`:focus-visible`、`:valid`)不选中任何元素,列表其余部分照常;`:hover` 与 `:active` 跟随指针。`@font-face` 加载字体(见上),`@keyframes` 作为动画运行,`@property` 给出自定义属性的初始值;`@container` 块不生效。读层叠结果的:画布的盒子和是否显示、合成背后的页面背景、`getComputedStyle`。CSSOM:在文档中的 `<style>`、样式表 `<link>` 的 `sheet`,`document.styleSheets`,`cssRules`(`CSSStyleRule` 的 `style` 和 `selectorText` 可改且即时生效,`CSSMediaRule` 有自己的 `cssRules`,`CSSFontFaceRule`;其他已知 at 规则保留文本和 `type`,未知的丢弃),`insertRule` / `deleteRule`(抛 CSSOM 规定的 `IndexSizeError`、`SyntaxError`、`HierarchyRequestError`)和旧的 `addRule` / `removeRule`,`disabled`,`media`;`new CSSStyleSheet()`、`replace` / `replaceSync` 和 `document.adoptedStyleSheets`(排在文档样式表之后)。样式表只在创建时读一次元素文本:插入的规则不改文本,新文本生成新的样式表。`getComputedStyle` 给出计算后的字体:`font` 展开成各子属性并继承,`em` / `%` / `rem` / `pt` / 关键字字号换成 px,字重是数字,根上取浏览器默认值(16px、400、normal、`"Times New Roman"`);不做文字排版 |
| HTML 元素 | 每个标签生成 HTML 给它的接口——`<div>` 是 `HTMLDivElement`，`<a>` 是 `HTMLAnchorElement`，HTML 不认识的标签是 `HTMLUnknownElement`，自定义元素名是 `HTMLElement`——带类字符串（`Object.prototype.toString.call(div)` 为 `"[object HTMLDivElement]"`），其属性是读写对应内容属性的 property（字符串、布尔、限定取值的关键字、数字、按文档解析的 URL，以及 `relList`、`sandbox`、`<output>` 的 `htmlFor` 这类 `DOMTokenList`）；标记、`cloneNode` 与 `createElement` 生成的接口一致。`<a>` 与 `<area>` 有地址各部分（`protocol`、`host`、`hostname`、`port`、`pathname`、`search`、`hash`、`origin`，写入时回写 `href`）。`<select>` 有 `options`（`HTMLOptionsCollection`）、`selectedIndex`、`value`、`selectedOptions`、`add`、`remove`、`length`，以及 `<option>`、`<optgroup>` 与 `new Option()`；`<label>` 有 `control`；`<button>`、`<select>`、`<fieldset>`、`<output>`、`<input>`、`<textarea>` 有 `form`（控件进入文档后，`form` 属性所指的表单才算数）。表单的 `elements` 是它拥有的控件的实时 `HTMLFormControlsCollection`——在其所在树的任何位置、不含图片按钮——多个控件共用的名字（单选组）是 `RadioNodeList`，其 `value` 是选中那个的值。约束校验：`willValidate`、`validity`（`valueMissing`、`typeMismatch`、`patternMismatch`、`rangeUnderflow`、`rangeOverflow`、`customError`）、`validationMessage`、`checkValidity()` 与 `reportValidity()`（无效控件上触发 `invalid`）、`setCustomValidity()`；提示信息不会显示。`<table>` 有 `rows`、`tBodies`、`caption`、`tHead`、`tFoot`、`insertRow`、`deleteRow` 及各 `create`/`delete` 方法，行有 `cells`、`rowIndex`、`insertCell`，单元格有 `cellIndex`、`colSpan`、`rowSpan`；表格标记按 HTML 解析器补上 `<tbody>` 与行，下一个单元格、行或分段会关闭前一个。`<dialog>`（`open`、`show`、`showModal`、带 `returnValue` 的 `close` 及排队的 `close` 事件）、`<details>`、`<progress>`、`<meter>`、`<iframe>` 各有其成员；没有可加载内容的 `<iframe>`（无 `src`、`about:blank`、`javascript:` URL）有 `contentWindow` 和实时的空白 `contentDocument`，带 `src` 或 `srcdoc` 的不加载任何东西，`contentWindow` 为 null。这里的一切都不绘制。 |
| 脚本与页面地址 | 包内的 `<script src>` 按 HTML 脚本元素的规则执行：读不到的触发 `error` 且不执行；执行时抛出的异常会上报，`load` 照常触发；处理函数或监听器抛出的异常也会上报。适配层里任何监听器抛出的异常都经运行时的 `reportError` 上报（游戏的 `onError` 能收到，相当于页面的 `window.onerror`），其后的监听器照常执行。`location.href` 与 `document.URL` 为绝对地址 `https://game/game.js` |
| IndexedDB | `indexedDB`（带版本的 `open`、`upgradeneeded` 与 `blocked`、`deleteDatabase`、`databases`、`cmp`）以及 `IDBDatabase`、`IDBTransaction`、`IDBObjectStore`、`IDBIndex`（unique、multiEntry）、`IDBCursor` / `IDBCursorWithValue`（各方向、`continue`、`continuePrimaryKey`、`advance`、`update`、`delete`）、`IDBKeyRange`、`IDBRequest`、`IDBVersionChangeEvent`：值按结构化序列化保存（每次读取都是新副本），键按规范排序，支持键生成器，错误未被取消时中止事务并撤销其修改。每个数据库的事务按顺序逐个执行；事务在创建它的任务及其请求的事件中处于活动状态。数据库保存在游戏的用户数据目录（`<USER_DATA_PATH>/.indexeddb/`），每个修改过它的事务提交后写入并改名覆盖旧文件。Unity 构建把持久数据路径挂在它上面（emscripten 的 IDBFS），没有它会直接 abort |
| 尺寸观察 | `ResizeObserver`（`observe` 可带 `box`、`unobserve`、`disconnect`）和 `ResizeObserverEntry`（`contentRect`、`contentBoxSize`、`borderBoxSize`、`devicePixelContentBoxSize`）：在一帧的动画回调之后、绘制之前投递，尺寸取元素的布局盒（画布取 CSS 盒——`style.width` / `height`，未设置时取画布自身尺寸——其他元素取 `getBoundingClientRect()`）；元素被观察时若有尺寸即上报，之后每次尺寸变化再上报；窗口 resize 会触发一次检查。Kaplay 和 Excalibur 靠它确定视图尺寸 |
| 交叉观察 | `IntersectionObserver`（`root`、以 px 或 % 表示的 `rootMargin`、`threshold`；`observe`、`unobserve`、`disconnect`、`takeRecords`）和 `IntersectionObserverEntry`：在一帧的渲染步骤里、尺寸观察之后计算，用元素的布局盒对视口求交；不在文档里或不显示的元素不算相交；`observe()` 之后的第一个步骤一定上报，记录在任务里投递。winit（Bevy 的窗口层）用它监视画布 |
| 矩形 | `getBoundingClientRect()` 返回 `DOMRect`，`getClientRects()` 返回 `DOMRectList`（`length`、`item()`、下标访问、可迭代，不是数组）；`IntersectionObserverEntry` 的 `boundingClientRect`、`intersectionRect`、`rootBounds` 与 `ResizeObserverEntry` 的 `contentRect` 是 `DOMRectReadOnly`。`DOMRect` 和 `DOMRectReadOnly` 用运行时的（Geometry Interfaces），bundle 像持有 `Map` 一样持有它们；运行时没有时返回带同样八个成员和 `toJSON` 的普通对象。 |
| 图片即元素 | `new Image()` 是带属性的元素（`setAttribute` / `getAttribute` / `removeAttribute` / `hasAttribute` / `getAttributeNames`；`src`、`id`、`class`、`crossorigin`、`data-*` 与属性同步），`instanceof HTMLImageElement` 为真。Excalibur 把图片的过滤与环绕方式存为属性 |
| 元素属性 | `element.attributes`:实时的 `NamedNodeMap`(`length`、`item(i)`、`[i]`、`getNamedItem`、`setNamedItem`、`removeNamedItem`、迭代),元素每个属性名一个 `Attr` 节点(`name`、`value`、`ownerElement`),以属性方式设置的 `id`、`class` 也在其中;`getAttributeNode` / `setAttributeNode` / `removeAttributeNode`、`hasAttributes`、`document.createAttribute`。Phaser 4 的 dev 构建经 Spector.js 带入的 Ace 在加载时遍历每个 script 的属性 |
| 节点与元素 | `Node` 常量（`ELEMENT_NODE`、`DOCUMENT_POSITION_FOLLOWING` 等）在接口与实例上都有；`isSameNode`、`isEqualNode`、`compareDocumentPosition`（树序、包含、分属两棵树）、`normalize` 与 `baseURI`。元素的 `namespaceURI`、`prefix`、`localName`（SVG 元素保留大小写）与 `outerHTML`（可读，写入则替换该元素）；`click()` 派发一个冒泡的非受信 `click`，禁用的控件上什么也不做。`title`、`lang`、`dir`、`hidden`、`inert`、`draggable`、`spellcheck`、`translate`、`accessKey`、`autocapitalize`、`autofocus`、`nonce`、`inputMode`、`enterKeyHint` 与各自的属性双向反映；`contentEditable` 与 `isContentEditable` 取自该属性及最近设置了它的祖先；`hidden` 属性按用户代理样式表的方式隐藏元素，作者的 `display` 优先。`offsetParent`（渲染出来的元素为 `<body>`；`<body>`、脱离文档的元素与 `display: none` 的为 null）、`offsetTop`、`offsetLeft`、`scrollWidth`、`scrollHeight`；`scrollIntoView` 与各滚动方法存在但不做事。文本节点有 `before`、`after`、`replaceWith`。 |
| 导航计时 | `performance.timing`(Navigation Timing Level 1,`PerformanceTiming`):`navigationStart` 即 `performance.timeOrigin`(整毫秒);包是本地的,没有卸载、重定向(为 0),也没有查询、连接(等于取回开始);`domLoading` 是适配层创建文档的时刻,`domInteractive`、DOMContentLoaded 与 load 的开始和结束、`domComplete` 随文档 readyState 推进记录(之前为 0)。`performance.navigation`(`PerformanceNavigation`):`type` 为 0(navigate),`redirectCount` 为 0。Phaser 4 dev 构建里的 Spector.js 用 `navigationStart` 做时钟 |
| 屏幕方向 | `screen.orientation` 是 `ScreenOrientation`：一个 `EventTarget`，`type` 跟随窗口，`angle` 相对设备的自然方向（手机和平板为竖屏、桌面为横屏），窗口转向时触发 `change`，`lock()` 为 `NotSupportedError`（锁定方向由平台负责，不由页面负责），`unlock()` 不做任何事 |
| 流 | `ReadableStream`(默认 reader、底层源的 start / pull / cancel、`tee`、异步迭代)以及基于它的 `Response.body` / `Request.body`:边到达边读取的 body,和由流构成的 body(Godot 的 web 加载器、three.js 的 FileLoader);克隆流式 body 时做 tee。`ProgressEvent`。`isSecureContext` 为 true(页面源是 `https://game`),`crossOriginIsolated` 为 false |
| Migo 的 V8 没有的标准全局 | `atob`、`btoa`(HTML 标准 base64,输入非法时抛 `InvalidCharacterError`)、`DOMException`(name、message、旧式 `code`)。宿主自带时不覆盖 |

## 与 `migo.*` 的映射关系

| 浏览器 API | migo 运行时调用 |
|---|---|
| `window.innerWidth` / `screen.width` / `devicePixelRatio` | `migo.getWindowInfo()`(适配层加载时的一次性快照;赋值会保留，宿主 resize 不会覆盖它——详见下方"BOM 语义"） |
| `navigator.userAgent` / `navigator.platform` | 由 `migo.getSystemInfoSync()` 派生 |
| `document.createElement('canvas')` / `new Canvas()` | `migo.createCanvas()` |
| `document.createElement('img')` / `new Image()` | `migo.createImage()` |
| `new Audio(src)` | `migo.createInnerAudioContext()` |
| `localStorage.{getItem, setItem, removeItem, clear}` | `migo.{get, set, remove, clear}Storage`：像浏览器一样延后写入，存储可能拒绝的值除外，它立即写入，`setItem` 才能抛错 |
| `new XMLHttpRequest()` | `migo.request()` |
| `new WebSocket(url)` | `migo.connectSocket()` |
| `new FontFace(...).load()` / `document.fonts.load(font)` | `migo.loadFont()` |
| 在 `window`、`document`、`canvas` 上 `addEventListener('touchstart' …)` | `migo.onTouchStart` / `onTouchMove` / `onTouchEnd` / `onTouchCancel` |
| 在 `window`、`document`、`canvas` 上 `addEventListener('mousedown' / 'mousemove' / 'mouseup' / 'click')` | `migo.onMouseDown` / `onMouseMove` / `onMouseUp`，合成为 W3C 触摸兼容鼠标事件（若配对的触摸调用了 `preventDefault()` 则会被抑制） |
| 在 `window`、`document`、`canvas` 上 `addEventListener('wheel')` | `migo.onWheel` |
| 在 `window`、`document` 上 `addEventListener('keydown' / 'keyup')` | `migo.onKeyDown` / `migo.onKeyUp` |
| 在 `window`、`document` 上 `addEventListener('compositionstart' / 'compositionupdate' / 'compositionend')` | `migo.onCompositionStart` / `onCompositionUpdate` / `onCompositionEnd`（IME） |
| `document.hidden` / `addEventListener('visibilitychange')` | `migo.onShow` / `migo.onHide` |
| `navigator.getGamepads()` | `migo.getGamepads()`——直接转发，因此返回的手柄对象在帧与帧之间保持同一身份 |
| 在 `window` 上 `addEventListener('gamepadconnected' / 'gamepaddisconnected')` | `migo.onGamepadConnected` / `migo.onGamepadDisconnected` |

## 哪个画布会被显示

Migo 只呈现一个画布:`globalThis.canvas`(也可用 `document.getElementById("GameCanvas")` 取到),即运行时创建的第一个画布。画在别的画布上的内容只是一块没人看见的离屏缓冲;浏览器教程里的 `document.body.appendChild(canvas)` 并不会告诉引擎这一点。

- **文档就绪之后才运行的代码**(DOMContentLoaded 及以后:Phaser 在这时启动,`load` 回调里的代码也是):引擎用 `document.createElement('canvas')` 创建的第一个画布,只要屏幕画布还没被占用,*就是*屏幕画布。默认配置的 Phaser 游戏直接可用。
- **脚本加载期间运行的代码**(顶层):此时创建的画布被当作特性探测画布,是离屏的。请把 Migo 显示的那块画布传给引擎,每个引擎一行,[conformance 的 `engines/` 套件](https://github.com/minigame-labs/migo-conformance/tree/master/engines)跑的正是这些写法:

```js
const canvas = globalThis.canvas;                                  // 被呈现的那块
new Phaser.Game({ type: Phaser.WEBGL, canvas, width: canvas.width, height: canvas.height, scene });
new PIXI.Application({ view: canvas, width: canvas.width, height: canvas.height });
new THREE.WebGLRenderer({ canvas });
new BABYLON.Engine(canvas, true);
new pc.Application(canvas, { graphicsDeviceOptions: { deviceTypes: ['webgl2'] } });
```

屏幕画布在页面文档里、页面又用 CSS 在它上面叠了别的画布时(游戏场景画在屏幕上,标题或界面画在定位到它上方的第二块画布上),这些画布由运行时在呈现那一帧时作为图层叠在屏幕的帧上:各自铺满 CSS 盒子,按 `opacity` 透明,平滑缩放,或在 `image-rendering: pixelated` / `crisp-edges` 时按最近像素缩放,按层叠顺序,与浏览器合成器的显示方式一致。运行时无论屏幕的 CSS 盒子是什么都把它铺满整个窗口,所以图层按它与屏幕的相对位置摆放:页面用 CSS 给屏幕设了尺寸时相对屏幕的 CSS 盒子(两块画布给同一个 16:9 盒子就能对齐),没设时相对窗口。不往屏幕里画任何东西,屏幕的像素仍归页面;隐藏、移除或不再位于屏幕之上的画布会撤下;叠在屏幕下面的画布呈现在屏幕的帧之下,从屏幕像素不透明度不足处可见。有图层时,定时器任务之后同样会安排一次渲染更新。屏幕画布不在文档中时(例如 PixiJS v8 在脚本加载期间创建、再放进文档的画布),文档里显示的画布同样作为图层叠在屏幕上,屏幕只铺页面背景色(根元素的背景色,没有时取 body 的;没有背景或背景不透明度不足时,底下是浏览器在页面背后显示的颜色:白色,根元素的 `color-scheme`(或页面的 `<meta name="color-scheme">`)只有 dark 时为 `#121212`),以及画布所在的各级元素(例如信箱式留边的容器)和画布自己的背景色,各自铺满边框盒;某个背景盖住了排在它下面的画布时,改为按顺序画进屏幕:没有画任何画布的帧不再重新呈现;未要求 `preserveDrawingBuffer` 的 WebGL 画布被呈现后会被清空,与浏览器一致。运行时不支持图层时,改为在每帧结束时把它们画进屏幕,并遵循 `image-rendering`。

触摸会以 DOM `TouchEvent` 的形式送达画布、`document` 和 `window`,其中 `Touch` 对象带有 `target`(画布)、`screenX/Y` 和接触椭圆;Phaser 场景级的 `input.on('pointerdown')` 依赖这个 `target`。

**Pointer Events。** `PointerEvent` 存在,每个触摸和鼠标事件之前都会先收到它的指针事件,顺序按规范:`pointerover`、`pointerenter`、`pointerdown`,然后才是 `touchstart`/`mousedown`;`pointermove`;`pointerup`、`pointerout`、`pointerleave`;`pointercancel`。触摸的 `pointerType` 是 `"touch"`,id 为宿主的 identifier + 2,最先按下的接触是 primary;鼠标是指针 1。取消 `pointerdown` 会阻止该接触的兼容鼠标事件(不影响 `click`),与浏览器一致。所有元素都有 `setPointerCapture` / `releasePointerCapture` / `hasPointerCapture`(接触结束时捕获自动释放)。Babylon.js 和 three.js 的 OrbitControls 只监听指针事件;Pixi 在 `PointerEvent` 存在时切换到指针事件。画布还拥有浏览器画布一定有的元素成员(`focus`、`blur`、`tagName`、`ownerDocument`、`isConnected` 等),因为 Babylon 的 pointer-down 处理函数以 `canvas.focus()` 结尾。`requestFullscreen` 会得到应答(游戏窗口本来就是整个屏幕),`requestPointerLock` 只在宿主能锁定指针时存在,让特性检测保持诚实。

## BOM 语义

`window.innerWidth`、`innerHeight`、`screen`、`devicePixelRatio` 等，是适配层加载时对宿主窗口指标的**一次性快照**，作为普通的可写数据属性暴露在 `globalThis` 上。这与规范的小游戏适配层行为一致，但和真实浏览器不同:

- 可以 `window.innerWidth = X`，赋值会生效并保留。
- 这些值在游戏启动所在的屏幕上是正确的。
- 适配层**不会**订阅宿主的 resize 事件——如果窗口尺寸发生变化（旋转、可折叠屏幕展开、输入法弹出），`window.innerWidth` **不会**自动更新。

需要实时指标的游戏应该直接调用 `migo.getWindowInfo()`（例如在自己的 resize 监听器里，或者每帧调用一次）。适配层刻意不介入这部分，避免引擎内部的布局缓存与适配层的写入互相竞争。

## 这个适配层不是什么

- **不是完整的 DOM**。我们提供一棵基础的 `Node`/`Element`/`HTMLElement` 树，够引擎及其页面使用：`appendChild`、`parentNode` / `parentElement`、`firstChild` / `nextSibling` 及只看元素的同类成员、`setAttribute`，按标签、类、id、name 和选择器查找（静态页面所能回答的 Selectors Level 4：全部组合符，结构与逻辑伪类，含 `:has()` 与 `:nth-child(An+B of S)`，`:scope`、`:checked` / `:disabled` / `:enabled` / `:focus` / `:hover` / `:active`，属性标志；需要适配层不跟踪的状态的伪类，如 `:focus-visible`、`:valid`、`:lang()`，抛出说明原因的 SyntaxError），经 `insertAdjacentHTML` 解析 HTML 片段、经 `DOMParser` 解析整个文档，但没有 HTML 标准的错误恢复。其布局（`src/layout.js`）是为了摆放画布：把画布排在它的各级祖先里（块级流、flex、grid 的单个子项、定位、变换），并按样式给出元素的尺寸，宽度随文字的盒子则按其文字给出。它不排页面的文字，也不排块里画布旁边的内容；除画布外的元素都不绘制。
- **不是完整的浏览器网络栈**。`XMLHttpRequest`、`fetch`、`WebSocket` 和 `EventSource` 覆盖了引擎常见的代码路径。没有 CORS 检查，请求也不携带 cookie：`document.cookie` 只读回页面脚本自己设置的内容。
- **不是完整的 WebAudio**。`new Audio(src)` 会桥接到 `migo.createInnerAudioContext`。`AudioContext` 图（振荡器、滤波器等）由 migo 运行时直接在 `globalThis.AudioContext` 下提供，不是由这个适配层提供的。
- **`FileReader` 不流式读取 `Blob`**。`Blob` 的字节在内存里，所以一次读取是一个任务，只有一次 `progress`；和浏览器一样，读取的必须是 `Blob` 或 `File`。

如果你需要以上任何一项，欢迎扩展这个适配层——源码是 ESM，且没有依赖。

## 目录结构

以下是主要文件；`src/` 与 `tests/` 里还有很多，各文件开头的注释说明其用途。

```
src/
  index.js          入口 — 把所有东西挂到 globalThis 上
  bom.js            innerWidth / innerHeight / screen / devicePixelRatio
  gamepad.js        基于 migo 手柄传输层实现的 W3C Gamepad API
  navigator.js      navigator 桩实现
  location.js       页面地址（绝对地址，位于游戏的源上）
  report.js         HTML 的报告异常，经运行时的 reportError
  screen-orientation.js  screen.orientation
  idb/              IndexedDB：keys.js（键、键路径、键范围）、clone.js（结构化序列化）、api.js
  document.js       document 对象(createElement、getElementById 等)
  element.js        Node / Element / HTMLElement 及各标签对应的子类
  event-target.js   EventTarget 基类
  events.js         Event / TouchEvent / MouseEvent / WheelEvent / KeyboardEvent / CompositionEvent / DeviceMotionEvent
  image.js          Image() 构造函数 → migo.createImage
  canvas.js         Canvas() 构造函数 → migo.createCanvas
  audio.js          Audio() 构造函数 → migo.createInnerAudioContext
  local-storage.js  基于 migo.*StorageSync 实现的 localStorage
  xhr.js            基于 migo.request 实现的 XMLHttpRequest
  websocket.js      基于 migo.connectSocket 实现的 WebSocket
  event-source.js   基于 resource.js 实现的 EventSource
  file-reader.js    FileReader，读取 Blob 的字节
  dom-parser.js     DOMParser / XMLSerializer：XML（检查格式是否合法，失败时给出 parsererror 文档），text/html 经 html-fragment.js
  html-fragment.js  innerHTML、insertAdjacentHTML 与 text/html 文档背后的 HTML 解析器
  query.js          选择器：querySelector(All)、matches、closest，以及样式表的匹配
  layout.js         画布在窗口中的布局，以及其他元素的尺寸
  intl.js           最小化的 Intl polyfill（仅在 globalThis.Intl 缺失时发布）
scripts/
  build-bundle.mjs  esbuild → dist/migo-web-adapter.bundle.js (IIFE;用于前置脚本注入)
tests/
  adapter.test.mjs             针对一个伪造 migo 运行时的 Node 模拟测试
  gamepad.test.mjs             针对真实运行时传输层的 W3C Gamepad API 测试(测试时读取引擎源码)
  bundle.test.mjs              在 vm.Context 中对 IIFE 打包产物做冒烟测试
  pointer-compat.test.mjs      触摸 + W3C 兼容鼠标事件转发
  keyboard-events.test.mjs     物理键盘 → DOM keydown/keyup 转发
  composition-events.test.mjs  IME 组合输入 → DOM compositionstart/update/end 转发
  visibility-events.test.mjs   应用生命周期 → DOM Page Visibility(document.hidden、visibilitychange)
  document-interface.test.mjs  Document / HTMLDocument：document 的接口，Document.prototype 上的可见性 getter
  dom-implementation.test.mjs  document.implementation：createHTMLDocument 的惰性文档（jQuery 3 的探测与 parseHTML）、adoptNode、importNode
  client-rects.test.mjs        Element.getClientRects：生成盒子的元素一个，脱离文档或 display: none 的没有（jQuery 的 :visible）
  display-layers.test.mjs      叠在屏幕上方的画布作为运行时图层呈现(盒子、不透明度、image-rendering、顺序),隐藏即撤下;屏幕下方的在其帧之下
  dom-rect.test.mjs            getBoundingClientRect 给 DOMRect、getClientRects 给 DOMRectList、观察器条目给 DOMRectReadOnly；运行时没有时给普通对象
```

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
