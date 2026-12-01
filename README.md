# 上课偷吃大作战

双击 [游戏课堂](output/playable_demo.html)，点「单人练习」即可和三名 AI 上一节完整的课。真人匹配使用下方的房间服务。「五秒演示」保留了原画动效、带声音的 WebM 导出和 D 键坐标拾取。

[有声 MP4](output/classroom_demo.mp4) · [微信 GIF](output/classroom_demo.gif) · [1.0 秒](output/debug/frame_1.png) · [2.6 秒](output/debug/frame_2.png) · [4.0 秒](output/debug/frame_3.png)

## 和朋友一起玩

用 Node.js 22 或更高版本在工程根目录启动网页和 WebSocket 房间服务。

```sh
npm ci
npm run play
```

电脑打开 `http://localhost:8787/`。同一局域网内的手机打开服务端电脑的局域网 IP 和同一端口。网页默认使用当前站点作为房间服务。已有客户端也可以继续通过 `npm start` 单独启动 WebSocket 服务。服务端支持用 `HOST` 和 `PORT` 调整监听地址。

- **真人匹配**可选双人、三人或四人。选择相同人数、食物数量和候选池的玩家进入同一队列，人齐自动开课。四个座位分别为 2 真人 + 2 AI、3 真人 + 1 AI 或 4 真人。好友也可以建房，凭四位房号加入，由房主开始。
- **每人的食单**由服务端独立洗牌，仅发给本人。默认 3 份，可设置 1–5 份并选择候选食物。吃完当前这份才解锁下一份，个人提前完成全部目标后进入安全完赛状态。
- **每人的操作**只控制自己的座位。按住「偷吃」或空格进食，松手只停嘴，当前食物仍露在桌上。点击「举书遮挡」或按 B 才会把它盖住。老师正在盯你时，也可以点「盯人转移视线」并选择另一位同学。
- **老师的反应**随全班的动静变化。老师先慢下笔、侧眼看向教室。板书时怀疑度升到 40% 会出现感叹号并响起提示音，全班有完整 1 秒可以松手、举书或转移视线，之后老师才开始转身。高位回落时不会单独引发一轮预警。
- **天气**在开局时随机抽到晴天或雨天。之后每隔 25–40 秒，全班同步换成另一种天气，课中也可能起雾。雨声能掩护进食声，雾气让老师更难发现脸红。
- **声音**首次交互后开启。晴天鸟鸣、雨声或雾中低风声可以随天气切换。环境声、板书和各个学生的进食声音可以同时播放，预警、扫视、举书、盯人、抽题和下课各有自己的音轨。
- **随堂提问**时全班暂停，一次只问一人。被点名者有 5 秒作答，其他人看到等待提示。作答或超时后全班继续，重新按住才会进食。每节课有 120 秒游戏时间，答题等待单独计时。断线可在 30 秒内重新入座。单人模式下真人完赛或罚站后可以立即结算。

## Cocos 客户端

用 Cocos Creator **3.8.6** 打开 `client/`，双击 `assets/scenes/Classroom.scene` 预览。它与浏览器课堂共用协议和房间服务。发布版小游戏使用已在宿主后台登记的 WSS 域名。

服务端每 100 毫秒推进一次课堂。食物序列和正在作答的考题通过各自的 WebSocket 连接单播。房间和凭证保存在当前进程中，重启服务会结束现有课堂。

## 检查与重建

```sh
npm run check
npm test
npm --prefix client ci
npm --prefix client run check
```

更改 `shared/protocol.ts` 后运行 `npm --prefix client run sync`，再打开 Creator。客户端校验也会检查其协议副本是否同步。

浏览器课堂将同一份服务端模拟和网络客户端打包进 HTML。先执行 npm ci，再使用项目 Python 虚拟环境处理课堂原画、角色图集和音频。

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r scripts/requirements.txt
.venv/bin/python scripts/build_audio.py
.venv/bin/python scripts/render_demo.py
.venv/bin/python scripts/build_audio.py --check
.venv/bin/python scripts/build_playable.py
node scripts/check_playable.mjs
node scripts/check_browser_room.mjs
node scripts/check_playable_match.mjs
```

Windows 可使用 `.venv\Scripts\python.exe`。浏览器自检使用本机 Chrome，需要时用 `CHROME_BIN` 指定可执行文件路径。检查会验证离线加载、长按与松开、答题、坐标换算和实际 WebM 输出。第二个浏览器检查用两份独立的 Chrome 配置运行游戏客户端的网络模块，验证双人联网和逐帧食物保密。第三个检查使用最终网页实际加入双人、三人和四人匹配，并核对玩家的独立操作、关注对象和天气音轨。

## iOS 原生工程

Creator 首次导出 iOS 工程后，运行 `python3 scripts/configure_ios.py`，再重新构建以生成带有原生桥的 Xcode target。iPhone 和 iPad 客户端使用同一套房间协议，原生桥处理触感、音频合成和系统分享。在 Mac 上运行 `tests/ios/check.sh` 可复查苹果框架、Objective-C 方法签名及音效解码。完整 IPA 打包与真机验收需要 Xcode 和相应设备。[iOS 构建与设备联调](docs/platforms.md)

## 工程资料

### 一次操作怎样变成游戏状态

浏览器入口在 [PlaySession](scripts/playable-game.ts)，Cocos 场景入口在 [GameRoot](client/assets/scripts/GameRoot.ts)。联机时，两端通过 [NetClient](client/assets/scripts/core/NetClient.ts) 发送玩家操作。例如玩家按住「偷吃」时，客户端发送进食意图，[RoomManager](server/src/index.ts) 根据当前 WebSocket 会话找到该玩家的座位，再交给 [ClassroomRoom](server/src/ClassroomRoom.ts) 更新进食、老师反应和结算状态。浏览器单人练习直接在本地创建同一个 ClassroomRoom，离线也能运行同一套规则。

RoomManager 每 100 毫秒推进房间。每个在线玩家都收到全班公共状态，并单独收到自己的食单、进度和考题。消息结构定义在 [共享协议](shared/protocol.ts) 中，Cocos 工程通过同步脚本维护副本。房间、匹配队列和重连凭证都保存在服务进程内，服务重启会中断当前对局。

[网页服务入口](scripts/serve-playable.ts) 在同一端口提供可玩 HTML 和 WebSocket 房间服务。直接打开 HTML 可以单人练习，联机需要一个双方都能访问的房间服务。

### 参考文档

- [项目架构图、当前进展与后续工作](docs/architecture.md)
- [工程目录](docs/tree.md)
- [微信小游戏、TapTap 小游戏、Android 与 iOS 原生构建](docs/platforms.md)
- [Spine 动画、插槽、帧事件和音频替换表](docs/assets.md)
- [验收记录](docs/acceptance.md)
