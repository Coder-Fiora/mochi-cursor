# Mochi Cursor · 麻薯猫

让喜欢的小动物跟着鼠标跑。点击时它会伸爪，滚动时会打滚，放着不动就会趴下睡觉。支持 **Windows 10/11 x64** 和 **macOS 13+**。

**[下载 Windows 免安装版](https://github.com/Coder-Fiora/mochi-cursor/releases/download/v1.3.1/Mochi-1.3.1-Windows-x64.zip)** · **[下载 Mac 通用版](https://github.com/Coder-Fiora/mochi-cursor/releases/download/v1.3.1/Mochi-1.3.1-Mac-Universal.zip)** · [离线游乐场](https://github.com/Coder-Fiora/mochi-cursor/releases/download/v1.3.1/Playground.html) · [MIT 许可证](LICENSE)

**1.3.1** 为柴犬、柯基、垂耳兔、仓鼠、小狐狸和小熊猫分别配上了叫声和轻晃回应，修复了小熊猫等宠物转向时尾巴色带闪烁的问题。点击 Mac 菜单栏猫头或右键 Windows 托盘猫头，打开「宠物与毛色」切换。跑步时四肢交替落地，步频随鼠标速度变化。猫咪仍可选择原有音色。

![麻薯猫的动作演示](Mochi.gif)

## Windows

下载并解压 `Mochi-1.3.1-Windows-x64.zip`，双击 **Mochi.exe**。支持 Windows 10 1703 及以上的 x64 系统和 Windows 11 x64。无需单独安装 JavaScript 运行时。此版本未做 Windows 代码签名，下载后可用 Releases 中的 SHA-256 校验文件核对。

- **左键点托盘猫头**暂停或继续。**右键**换装、调灵敏度、试听声音、播放动作、切换节能模式或退出。在隐藏图标中也可以找到猫头。
- 快捷键为 **Ctrl + Alt + Shift + M**。默认保留系统箭头。可在托盘菜单选择「普通箭头换成红点」，仅在本次运行生效。红点中心为点击位置，文本编辑和缩放等光标仍使用系统样式。
- 红点模式临时更换 Windows 普通箭头，会另启一个负责还原的 Mochi 进程。请用托盘菜单退出。若同时强制结束两个进程导致红点残留，请在鼠标属性的「指针」页重新应用原方案。
- 离线游乐场由默认浏览器打开。桌面和浏览器偏好分别保存。体验网页时可以先暂停桌面跟随。桌面互动依赖鼠标事件和默认输出设备，部分触控板手势、远程桌面、独占全屏应用和受保护界面可能不支持。

[Windows 安装、权限和卸载说明](Windows/README.txt)

### Windows 资源占用

下表是[同一台 Windows Server 2022 x64 虚拟机的短测](https://github.com/Coder-Fiora/mochi-cursor/actions/runs/52098713181)。每格依次为 **平均工作集（MiB） / 估算整机 CPU**，仅统计桌面小猫主进程。

| 场景 | 1.2.0 | 1.2.1 | 1.2.1 节能 |
| --- | ---: | ---: | ---: |
| 静止、清醒 | 13.27 / 0.45% | 11.96 / 0.32% | 11.98 / 0.17% |
| 持续移动 | 13.40 / 1.71% | 12.09 / 1.55% | 12.08 / 0.71% |
| 熟睡 | 13.66 / 0.25% | 12.71 / 0.02% | 12.54 / 0.02% |

[测试脚本](Windows/bench.ps1)用系统箭头，设为 8 秒入睡，分别采样静止 4.5 秒、椭圆轨迹移动 8 秒和熟睡 9 秒。工作集含共享页面。虚拟机的进程 CPU 时间读数分辨率不足，改用每秒进程周期数除以单线程满载校准值及 4 个逻辑处理器来估算。结果仅供比较，受电脑配置、缩放和输入频率影响。另开的浏览器和可选红点还原进程未计入。

## macOS

[Mac 安装说明](安装与使用.txt)

**1.3.1 保留了 1.2.2 的音频修复**。修复了部分音频驱动重复发送默认输出通知时，音量监听反复注册、CPU 占用升高和应用无响应的问题。更新前请先退出旧版，再替换原来的 Mochi.app。

从 Releases 下载名称以 `Mac-Universal.zip` 结尾的文件。解压，把 `Mochi.app` 拖到「应用程序」后打开。发布包使用本地临时签名，未经过 Apple 公证。

首次启动会显示游乐场。把鼠标移到窗口外，或按 ⌘W 关闭窗口，就能在其他应用中使用桌面小猫。菜单栏猫头可以随时打开游乐场、试播动作和修改偏好。在菜单栏区域会暂时恢复系统指针。

**红点中心是实际点击位置。** 小猫所在的窗口不接收鼠标点击。用 **Control + Option + Shift + M** 暂停或恢复跟随。如果快捷键已被别的程序占用，请直接使用菜单栏的猫头。选“退出麻薯猫”会结束进程，恢复指针。登录时启动默认关闭，可在偏好设置或菜单栏开启。若系统要求批准，请在 macOS 登录项设置中确认。

| 操作 | 小猫的反应 |
| --- | --- |
| 移动鼠标 | 朝移动方向转身，慢走或快跑 |
| 左键、右键 | 分别伸出左爪、右爪。按住保持，松开收回 |
| 中键或同时按下左右键 | 伸出双爪 |
| 按住左键拖动 | 伸懒腰、推毛线球，不改动正常的拖放操作 |
| 滚轮或触控板双指滚动 | 向对应方向打滚 |
| 连续小幅往返 | 转身并发出轻晃回应 |
| 快速大幅往返 | 转晕、摔倒、冒星星，再站起 |
| 调整默认输出设备音量 | 发出当前宠物的叫声。有独立的音效开关，系统静音时听不到声音 |
| 静止 | 先坐下，再趴下睡觉。默认 25 秒后睡着，移动会唤醒 |
| 游乐场中点击 meow.txt | 坐下并显示加载动画，不打开真实文件 |

游乐场右上角点衣服图标，可在黑芝麻、焦糖橘、奶油白、蓝莓灰、海盐布偶、焦糖三花、奶牛牛、银虎斑美短及六种新宠物中选择，也可单独搭配花纹、瞳色、项圈、蝴蝶结、星星发夹或三角巾。Mac 版内置游乐场会同步到桌面。提供 6 档大小、5 档入睡时间、3 种猫叫、呼噜声和 6 组其他动物的拟声音效。开启随机小动作后，在入睡前可能出现舔毛、挠耳朵、打哈欠或踩奶。入睡时间太短时会跳过这些动作。

动作灵敏度调整奔跑和晃动的判定，跟随距离只改变小猫与红点的相对位置。全屏暂停按前台应用可见窗口与显示器边界判断，默认开启。无边框应用可能触发，部分游戏或画中画可能无法识别。指针位置按显示器刷新能力最高调度至 120 Hz，节能模式限制为 45 Hz。小猫骨骼独立更新，移动时最高 60 帧，随机小动作通常每秒 16 帧。建议日常关闭游乐场窗口。

开启“保留系统箭头”后，系统箭头和小猫会同时出现。设置保存在本机。桌面版不记录鼠标轨迹，不发送鼠标或音量信息，不改变系统音量。

![小猫的毛色、花纹和配饰](Wardrobe.png)

## 动作图鉴

下载后双击 `Playground.html` 即可在浏览器体验，页面不依赖外部文件。独立网页只能感知页面内的操作，用 M 或点击“调音量”试听宠物叫声。触屏可长按模拟右键、三指模拟中键、双指滑动模拟滚轮。

用 S 切换游乐场和图鉴。选择 20 个动作中的任意一个，空格暂停或播放，左右方向键逐帧查看，B 显示骨骼。拖动模型连续旋转，点底座的方向点切换视角。可用 0.25、0.5、1 倍速度播放。图鉴合计 586 帧，所有帧都可以直接选取。导出当前帧得到透明背景的 1024 × 1024 PNG。导出精灵图时每格 320 × 320，按每行 8 格排布，保留所选视角、毛色和骨骼开关。

![逐帧预览和导出](Atlas.png)

## Mac 兼容性

随包的通用应用程序面向 Apple 芯片和 Intel Mac，最低系统版本为 macOS 13，在 M1、macOS 26 上构建和测试，Intel 版本使用 Rosetta 检查，使用本机临时签名，未经过 Apple 公证。在其他电脑上通过网络下载时，系统可能要求验证。桌面隐藏光标依赖 macOS 的非公开窗口服务能力，系统更新、受保护界面及部分应用可能让系统箭头重新出现。接口不可用时保留系统箭头。个别 HDMI、专业声卡或外置设备不提供可读的系统音量，无法触发自动喵叫。

卸载时在菜单栏退出，然后把 `~/Applications/Mochi.app` 移到废纸篓。可选用 `defaults delete local.mochi.catcursor` 清除本应用的偏好。

## Mac 资源占用

在 M1 MacBook Air 上将入睡时间设为 8 秒，固定鼠标位置，关闭音效、全屏暂停和游乐场。小猫睡着后测量 8 秒，应用进程平均物理内存占用约 16 MiB，CPU 约为单核的 1%。这不包括系统合成器和 GPU。打开游乐场会额外启动 WebKit，开发测试时合计约 97 至 211 MiB。移动鼠标、显示器刷新率和窗口可见性都会影响实际结果。

## 从源码构建

### Windows x64

准备 Visual Studio 2022 或更新版本的 C++ 桌面开发工具、Windows SDK、CMake 3.24+ 和 PowerShell。在项目根目录运行以下脚本。

```powershell
./Windows/build.ps1
```

首次构建下载并校验指定版本的 [QuickJS-ng](https://github.com/quickjs-ng/quickjs) 源码。程序静态链接 JS 引擎和运行库，内嵌动画脚本、离线网页和声音。打包脚本会解压并运行 `Mochi.exe --verify`，在 `.build/windows` 生成测试记录、20 个动作的预览图和 ZIP 包。自动测试使用模拟鼠标与音量数据，不修改音量或全局光标。

- `Windows/main.cpp` 管理浮窗、托盘、鼠标事件、暂停和刷新节奏。
- `Windows/system.h` 读取默认播放设备音量，处理显示缩放、全屏和可选红点模式。
- `Windows/engine.c` 只执行程序资源内的 `Web/engine.js`。GDI+ 渲染器在 `Windows/render.h` 中。
- `Windows/settings.h` 管理当前用户偏好和可选登录启动项。QuickJS-ng 的 MIT 声明随包提供。

### macOS

需要 macOS、Apple Command Line Tools 和 Python 3。在项目目录执行 `./build.sh`。该脚本同时编译 arm64 和 x86_64，生成单文件网页和带图标的本地签名应用。运行时不需要安装 Node、Python 或第三方库。

- `Web/engine.js` 负责动作、三维关节坐标、投影、绘制指令和输入状态。Windows、macOS 和网页共用此文件。
- `Native/` 使用 AppKit 绘制穿透窗口，Core Audio 读取音量，JavaScriptCore 执行动画，WebKit 打开图鉴。
- `Assets/*.wav` 由 Sound 生成，经单声道与采样率转换。
- `node Tests/engine.cjs` 覆盖 4,688 组姿势及 420 种装扮组合、1,200 帧连续桌面输入和动作切换。
- `swiftc Native/System.swift Tests/VolumeObserverTests.swift -o .build/volume-tests && .build/volume-tests` 模拟音频驱动注册即回调、重复通知、设备切换和停止监听。
- `Mochi.app/Contents/MacOS/Mochi --verify` 检查本机音频属性、解码和原生渲染。
- `Mochi.app/Contents/MacOS/Mochi --webtest` 打开独立的 WebKit 测试窗口，检查图鉴和骨骼并退出。
- `Mochi.app/Contents/MacOS/Mochi --smoke` 短暂显示桌面小猫和红点，检查暂停后浮层撤销。请先退出常驻版。
- 浏览器自动化测试需要 Node、Chrome，执行 `npm install --prefix .build playwright-core@1.55.0` 后运行 `node Tests/ui.cjs` 、`node Tests/wardrobe.cjs` 和 `node Tests/voices.cjs`。

只生成离线网页可执行 `python3 package_web.py`。修改 `Web/` 或音频后，请同时更新生成的 `Playground.html`。

可选性能采样需要先执行 `mkdir -p .build/v2 && clang -O2 Tests/meter.c -o .build/v2/meter`。应用运行时执行 `python3 Tests/profile.py "$(pgrep -x Mochi | head -1)" 8` 可采样 8 秒。

## 来源与许可

小猫造型、渲染与动作由本项目独立实现。前 16 个动作的名称、帧数和时长参考了 [Cat Cursor 的公开体验页](https://cat-cursor-xi.vercel.app/)，未使用其付费程序的源码或美术文件。本项目采用 [MIT 许可证](LICENSE)。

还想养一只会敲键盘的猫？试试 [Mochi Garden · 麻薯小院](https://github.com/Coder-Fiora/mochi-garden)。
