# 微信、TapTap、Android 与 iOS 构建

从 Cocos Dashboard 导入项目目录 `client/`，使用 Creator 3.8.6 打开 `assets/scenes/Classroom.scene`。在「项目 → 构建发布」中将其设为参与构建的首场景。共享协议更新后，在仓库根目录执行 `npm --prefix client run sync`。服务端独立运行，手机大厅需填写设备可访问的 WebSocket 地址。桌面预览默认使用 `ws://localhost:8787`。发布时由域名和 TLS 入口转发 WebSocket Upgrade 到房间服务。

## 微信小游戏

1. 在构建发布中选择「微信小游戏」，填写小游戏 AppID。选择横屏、发布模式与代码压缩，关闭调试及 Source Map。在引擎模块裁剪中保留 2D 渲染、UI、Graphics、Tween、Audio、Spine 和所需平台适配，剔除本项目用不到的 3D 与物理模块。微信构建支持分离引擎，可在微信构建任务启用相应引擎插件以减小主包。[Creator 微信小游戏构建说明](https://docs.cocos.com/creator/3.8/manual/zh/editor/publish/publish-wechatgame.html)
2. 首场景仅含程序化 UI 和角色加载代码。将正式媒体按下节放入远程包或微信分包。演示 MP4、GIF、独立 HTML 和两张原画位于 Cocos 项目外，不占用首包。
3. 构建完成后打开 `client/build/wechatgame/`（实际目录随任务名变化）。将仓库 `platform/wechat/game.merge.json` 的横屏和超时字段合并到生成的 `game.json`，保留引擎生成的 `subpackages`、`plugins`、适配器和入口配置。需要重复构建时，把同样的字段合并步骤加入本项目的构建后处理。
4. 在微信公众平台小游戏后台的开发设置中，将房间服务器列入 **socket 合法域名**（例如 `wss://class.example.com`），将媒体 CDN 列入 **downloadFile 合法域名**，若包索引通过请求读取，同域也加入 **request 合法域名**。用可信证书和实际部署的域名替换示例。真机在开启域名校验的状态下进入同一房间，检查另一个客户端同步的动作。
5. 用微信开发者工具导入包含 `project.config.json` 和 `game.js` 的构建目录。先执行下方原始字节预检，再查看开发者工具「代码依赖分析」和上传时的主包体积，确认首包小于 4 MB。预检脚本排除 `game.json` 已声明的分包目录，以 4 MiB 为原始文件上限。资源走 CDN 时，先将远程包移出上传目录再测量。

```sh
python3 scripts/check_wechat_size.py client/build/wechatgame
```

### 课堂美术、音频与 Spine 移出主包

| 交付方式 | 资源放置和启动配置 |
| --- | --- |
| 本地预览 | 将媒体放在 `client/assets/resources/`，内部路径见[资源清单](assets.md)。启动时无需配置远程地址。 |
| 远程 CDN | 将媒体移动到 `client/assets/classroom-media/`，保留 `classroom/`、`audio/` 和 `spine/` 的原有相对路径。在目录的属性检查器启用 Asset Bundle，Bundle 名称设为 `classroom-media`，在目标平台构建设置中设为远程包。构建后将包含配置索引、`import/`、`native/` 等依赖的完整 bundle 目录上传 HTTPS CDN。设置的是构建后的 bundle 目录地址。仅上传原始 MP3/SKEL 无法提供 Creator 读取的索引。 |
| 微信本地分包 | 将同一目录设为名叫 `classroom-media` 的 Bundle，压缩类型选「小游戏分包」，关闭远程包选项，构建后核对生成的 `game.json` 分包声明与实际目录。将媒体加载配置设为 bundle 名 `classroom-media`，交由 Creator 加载分包。 |

在平台启动脚本中、游戏入口首次执行之前设置下列全局变量。使用自定义构建模板可使每次构建都包含同一配置。微信分包方式将右侧值替换为 `"classroom-media"`。发布不同版本时，可使用带版本号的 CDN 路径。远程包和首场景使用同一次构建的配置。CDN 应允许浏览器预览域跨域读取。[Creator Asset Bundle](https://docs.cocos.com/creator/3.8/manual/zh/asset/bundle.html) · [小游戏分包](https://docs.cocos.com/creator/3.8/manual/zh/editor/publish/subpackage.html)

```js
globalThis.CLASSROOM_MEDIA_URL = "https://cdn.example.com/classroom/v1/classroom-media";
```

## TapTap 小游戏

从 TapTap 官方适配文档下载 `tap-minigame-ts.zip`，在 Creator「扩展 → 扩展管理器 → 导入本地扩展」导入，然后启用 **taptap-minigame-tools**。在微信小游戏构建任务中选中「转换为Tap小游戏」，填写自己的 Tap 小游戏 AppID。点击构建后，插件会转换微信小游戏产物，生成 `client/build/TapBuild/game/` 和可上传的 `client/build/TapBuild/game.zip`。若扩展管理器提示缺少依赖，使用其「安装依赖」或在扩展目录执行 `npm install`。查看 Creator 开发者工具中以 `[Tap小游戏]` 开头的日志。[TapTap 官方适配步骤](https://developer.taptap.cn/minigameapidoc/dev/engine/Cocos-Laya-Egret/)

用 TapTap 开发者工具和真机加载转换后的包，配置实际服务器与 CDN 域名。第一次点击大厅按钮后检查音频解锁，同时触发两名学生的进食声，确认环境音仍在播放。捕捉一次老师感叹号，观察两次短震；再触发危险转身或罚站，检查长震和镜头反馈。小游戏调用平台的短震、长震接口，实际持续时间由宿主决定。创建多人房后点击邀请，通过分享卡片或剪贴板的口令加入同一间教室。

## TapTap Android APK

1. 为 Creator 配置 JDK 17、Android SDK、NDK 和适配该编辑器版本的 Android Studio。在构建发布中选择「Android」，设置自己的包名和版本号，勾选目标 ABI（例如 arm64-v8a）和横屏方向。构建生成可供 Android Studio 打开的 `client/build/android/proj/`。[Creator 原生发布环境与示例](https://docs.cocos.com/creator/3.8/manual/en/editor/publish/android/build-example-android.html) · [3.8 Android 工程设置](https://docs.cocos.com/creator/3.8/manual/zh/release-notes/upgrade-3.8-android.html)
2. 将 `platform/android/AndroidManifest.fragment.xml` 中以下两个元素合并到 `client/native/engine/android/app/AndroidManifest.xml` 的 `<manifest>` 下，与 `<application>` 同级。已有相同权限时保留一份。[Android 震动 API](https://developer.android.com/develop/ui/views/haptics/haptics-apis)

   ```xml
   <uses-permission android:name="android.permission.INTERNET" />
   <uses-permission android:name="android.permission.VIBRATE" />
   ```

3. 将 `platform/android/ClassroomHaptics.java` 复制到应用的 Java 源码根目录下的 `com/cocos/game/`，即生成工程中 `AppActivity.java` 的同包位置。若自定义了 Activity 的包名，请保持桥接类的包名 `com.cocos.game` 并使用全限定类名。在 `AppActivity.onCreate` 调用 `super.onCreate(savedInstanceState)` 后加入如下初始化，保留该 Activity 原有逻辑。

   ```java
   com.cocos.game.ClassroomHaptics.init(this);
   ```

   `PlatformAdapter` 反射调用 `com/cocos/game/ClassroomHaptics.vibrate(I)V`，预警为两次 40 ms 脉冲、开始时间间隔 120 ms，危险为一次 400 ms 脉冲。原生环境缺少 WebAudio 时，`tone(Ljava/lang/String;)V` 接收音效名。发布构建若启用 R8 混淆，请在应用 ProGuard 文件内保留反射方法。

   ```proguard
   -keep class com.cocos.game.ClassroomHaptics {
       public static void vibrate(int);
       public static void tone(java.lang.String);
   }
   ```

4. 在 Android Studio 用 Debug 变体运行至手机，确认首次触屏解锁音效、断网后重连、震动和邀请口令。发布时选择「Generate Signed Bundle / APK → APK」，用该应用持有者的发布密钥选择 Release 变体生成签名 APK。通过 TapTap 开发者中心的 Android 游戏版本入口提交签名 APK；Tap 小游戏上传使用前一节的 ZIP。

## iOS 原生应用

1. 在装有完整 Xcode、iOS SDK 和 Creator 3.8.6 的 Mac 上，选择 Creator 的「iOS」构建目标。指定唯一的 Bundle Identifier、Developer Team 和 Target iOS Version。以 iOS 13 或更高版本作为本项目的真机验证起点。真机目标选择 **iPhone OS**，模拟器另建 **iOS Simulator** 任务。将设备方向设为游戏实际需要的 Portrait、Landscape Left、Landscape Right。Simulator 和 iPhone OS 分别生成对应平台的二进制。[Creator iOS 构建选项](https://docs.cocos.com/creator/3.8/manual/en/editor/publish/ios/build-options-ios.html)
2. 首次构建生成 `client/native/engine/ios/CMakeLists.txt` 后，从仓库根目录执行以下命令。脚本把桥接模块接入现有游戏 application target，可以重复运行。再运行一次 Creator 构建，让 CMake 重新生成 Xcode 工程，关闭该次构建的「跳过更新 Xcode 工程」选项。

   ```sh
   python3 scripts/configure_ios.py
   ```

3. 用 Xcode 打开 `client/build/ios/proj/` 中生成的 `.xcodeproj`。在游戏 target 的 **Build Phases → Compile Sources** 检查 `ClassroomIOSBridge.mm` 只有一项。它包含同目录的 `ClassroomFeedback.hpp`，按 Objective-C++ 和 ARC 编译。`platform/ios/ClassroomBridge.cmake` 已配置 Foundation、UIKit、AVFoundation、CoreGraphics 及弱链接的 CoreHaptics。普通 WSS 出站连接、前台播放、系统分享表单和触觉均可使用默认 app capabilities。启用麦克风、后台音频或推送会额外改变应用的系统权限，本游戏的前台流程无需这些能力。
4. 在 **Signing & Capabilities** 选择自己的 Team，启用自动签名。连接已配对的 iPhone，在支持 Developer Mode 的系统上开启开发者模式，选择真机为运行目标并执行 **Product → Run**。需要交付安装包时选择真机发布目标执行 **Product → Archive**，在 Organizer 按团队拥有的分发方式导出签名包，或通过 App Store Connect 上传 TestFlight 构建。[Apple 真机运行](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices) · [Apple 签名分发](https://developer.apple.com/documentation/xcode/distributing-your-app-to-registered-devices/)
5. 在大厅的服务器输入框填写发布 WSS 地址。真机使用局域网开发服务时，填写开发机在同一 WLAN 上可达的地址；为相应的开发 target 在 Info.plist 中设置 `NSLocalNetworkUsageDescription`（例如「连接同一 Wi‑Fi 上的课堂联调服务」）。本游戏直接连接指定地址；只有额外引入 Bonjour 服务发现时才需配置相应服务类型。公网部署使用有效 TLS 证书和 HTTPS 素材 CDN。[Apple 局域网访问说明](https://developer.apple.com/documentation/technotes/tn3179-understanding-local-network-privacy)

### iPhone 和 iPad 真机核对

- 分别在竖屏和左右两个横屏方向进入大厅、课堂和答题页。`GameRoot.ts` 按可见尺寸和 `sys.getSafeAreaRect(false)` 缩放并居中布局。转动屏幕后，检查刘海或灵动岛一侧的课表、另一侧的怀疑度、底部操作区以及 Home 指示条附近的触控命中。连入同一教室后在按住进食时旋转、切回前台并松手，观察自己的状态和另一台设备看到的姿态。[Creator 安全区说明](https://docs.cocos.com/creator/3.8/manual/en/ui-system/components/editor/safearea.html)
- 准备本地录音完整及留空两种资源配置，分别验证环境循环、讲课、两名学生同时进食和铃声类反馈。无录音时，原生桥 `tone:` 生成 PCM，由多个 `AVAudioPlayer` 播放。用耳机和扬声器检查实际输出，切后台再返回验证声音能继续播放。
- 在支持触觉的 iPhone 上捕捉预警、危险转身或罚站。预警请求两次 40 ms 脉冲、起点间隔 120 ms；危险请求一次 400 ms 脉冲。桥接的 `vibrate:` 在 iOS 13+ 检查 `supportsHaptics`，可用时通过 Core Haptics 生成连续事件；其余情况请求 UIKit 的中度或重度冲击反馈，强度与实际时长取决于硬件、系统设置。Simulator 适合检查状态切换、尺寸和网络，触感需要实体设备。[Apple 触觉硬件检测](https://developer.apple.com/documentation/corehaptics/preparing-your-app-to-play-haptics)
- 在邀请和战绩页面触发分享。`shareText:` 使用系统 `UIActivityViewController` 携带房间或成绩文字。iPad 检查弹出框能从当前前台窗口正常显示和取消。[Apple 系统分享表单](https://developer.apple.com/documentation/uikit/uiactivityviewcontroller/)
- macOS 上运行 `bash tests/ios/check.sh` 可验证 Catalyst 构建中的桥接接口与反馈数据。检测到 iPhoneOS / Simulator SDK 时，脚本还会分别编译相应目标的桥文件。设备签名、实际震感和 iOS 小游戏宿主行为需在各自目标环境验证。

### iOS 上不同入口的能力

| 入口 | 声音与触觉 | 分享与联机 |
| --- | --- | --- |
| Cocos iOS 应用 | 录制音频走 Cocos；缺少音源时走原生合成音。触觉由 Core Haptics 或 UIKit 提供。 | 系统分享表单。标准 WebSocket 连入相同的房间服务。 |
| iPhone 微信 / TapTap 小游戏 | 首次触摸后使用宿主的音频能力。短震和长震依赖宿主是否提供相应方法与设备支持，按平台提供的时长执行。微信和 TapTap 各自在其实际支持的 iOS 客户端版本验证；镜头、感叹号和颜色反馈独立呈现。 | 宿主提供分享时调起其接口，支持剪贴板时可复制口令。连接地址还需满足各宿主域名配置。 |
| iOS Safari 中的 Cocos Web 预览 | 首次按钮交互恢复标准或 WebKit AudioContext，网页仅在 `navigator.vibrate` 可用时请求震动。用画面和声音验证所有预警，宿主能力可随系统版本变化。 | 浏览器提供分享／剪贴板时使用相应接口；HTTPS 页应连接 WSS。 |
| 单文件 `output/playable_demo.html` | 单文件内嵌真人匹配大厅、独立学生图集、晴雨雾舞台、单人 AI 及 23 条 MP3。按住画布只让自己进食，松手停嘴，点击举书后才遮挡食物。 | 文件可通过支持脚本的浏览器或 WKWebView 打开；手机系统的文件预览器可能限制脚本，亦可将该单文件置于 HTTPS 页面。在支持 `captureStream` 和 WebM 编码的浏览器中，自动演示可录制 WebM。[WebKit 的 WebM 支持](https://webkit.org/blog/16574/webkit-features-in-safari-18-4/) |
