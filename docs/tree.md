# 工程目录

下列树列出工程源码、输入素材、测试、构建模板与交付物。Creator 的同名 .meta 文件随资源保存。安装产生的依赖、虚拟环境与编辑器缓存已省略。

```text
fight/
├── client/
│   ├── assets/
│   │   ├── resources/
│   │   │   ├── audio/
│   │   │   │   ├── bell.mp3
│   │   │   │   ├── board.mp3
│   │   │   │   ├── bubble.mp3
│   │   │   │   ├── burp.mp3
│   │   │   │   ├── correct.mp3
│   │   │   │   ├── cover.mp3
│   │   │   │   ├── crunch.mp3
│   │   │   │   ├── foggy.mp3
│   │   │   │   ├── gaze.mp3
│   │   │   │   ├── lecture.mp3
│   │   │   │   ├── quiz.mp3
│   │   │   │   ├── rainy.mp3
│   │   │   │   ├── scan.mp3
│   │   │   │   ├── shout.mp3
│   │   │   │   ├── slurp.mp3
│   │   │   │   ├── soda_open.mp3
│   │   │   │   ├── spicy.mp3
│   │   │   │   ├── sunny.mp3
│   │   │   │   ├── timi.mp3
│   │   │   │   ├── tofu.mp3
│   │   │   │   ├── warn.mp3
│   │   │   │   ├── water_open.mp3
│   │   │   │   └── wrong.mp3
│   │   │   ├── classroom/
│   │   │   │   ├── actors.webp
│   │   │   │   ├── room.webp
│   │   │   │   ├── lectern.png
│   │   │   │   ├── empty-desk.png
│   │   │   │   ├── stand-1.png
│   │   │   │   ├── stand-2.png
│   │   │   │   ├── stand-3.png
│   │   │   │   └── stand-4.png
│   │   │   └── spine/
│   │   │       ├── student/
│   │   │       └── teacher/
│   │   ├── scenes/
│   │   │   └── Classroom.scene
│   │   └── scripts/
│   │       ├── actors/
│   │       │   ├── ClassroomArt.ts
│   │       │   ├── InkRig.ts
│   │       │   ├── InkWeatherStage.ts
│   │       │   ├── ProceduralInkMock.ts
│   │       │   ├── StudentActor.ts
│   │       │   └── TeacherActor.ts
│   │       ├── core/
│   │       │   ├── AudioManager.ts
│   │       │   ├── Media.ts
│   │       │   ├── MiniAudio.ts
│   │       │   ├── NetClient.ts
│   │       │   └── PlatformAdapter.ts
│   │       ├── ui/
│   │       │   ├── ClassroomHUD.ts
│   │       │   ├── InkUI.ts
│   │       │   ├── LobbyPanel.ts
│   │       │   ├── QuizModal.ts
│   │       │   └── SettlementView.ts
│   │       ├── GameRoot.ts
│   │       └── protocol.ts
│   ├── settings/
│   │   └── v2/
│   │       └── packages/
│   │           └── project.json
│   ├── .gitignore
│   ├── package-lock.json
│   ├── package.json
│   ├── sync-protocol.cjs
│   ├── tsconfig.check.json
│   └── tsconfig.json
├── docs/
│   ├── acceptance.md
│   ├── assets.md
│   ├── platforms.md
│   └── tree.md
├── output/
│   ├── debug/
│   │   ├── classroom-standing.png
│   │   ├── frame_1.png
│   │   ├── frame_2.png
│   │   └── frame_3.png
│   ├── classroom_demo.gif
│   ├── classroom_demo.mp4
│   └── playable_demo.html
├── platform/
│   ├── android/
│   │   ├── AndroidManifest.fragment.xml
│   │   └── ClassroomHaptics.java
│   ├── ios/
│   │   ├── ClassroomBridge.cmake
│   │   ├── ClassroomFeedback.hpp
│   │   └── ClassroomIOSBridge.mm
│   └── wechat/
│       └── game.merge.json
├── promt/
│   ├── photo/
│   │   ├── student/
│   │   │   ├── s1.jpeg
│   │   │   ├── s2.jpeg
│   │   │   ├── s3.jpeg
│   │   │   └── s4.jpeg
│   │   ├── teacher/
│   │   │   ├── t1-face.jpeg
│   │   │   ├── t1.jpeg
│   │   │   ├── t2-face.jpeg
│   │   │   ├── t2.jpeg
│   │   │   ├── t3-face.jpeg
│   │   │   └── t3.jpeg
│   │   ├── angry.jpeg
│   │   ├── calm.jpeg
│   │   └── generate.md
│   ├── CHECK_LIST.md
│   ├── GAME_FRAME.md
│   └── GAME_KNOWLEDGE_BASE.md
├── scripts/
│   ├── build_audio.py
│   ├── build_native_classroom_art.py
│   ├── build_playable.py
│   ├── bundle-playable.mjs
│   ├── check_browser_room.mjs
│   ├── check_playable.mjs
│   ├── check_playable_match.mjs
│   ├── check_wechat_size.py
│   ├── classroom-stage.ts
│   ├── configure_ios.py
│   ├── playable-audio.js
│   ├── playable-game.ts
│   ├── playable.js
│   ├── playable.template.html
│   ├── render_demo.py
│   ├── requirements.txt
│   └── serve-playable.ts
├── server/
│   ├── src/
│   │   ├── BotController.ts
│   │   ├── ClassroomRoom.ts
│   │   └── index.ts
│   ├── package.json
│   └── tsconfig.json
├── shared/
│   ├── contentBank.ts
│   └── protocol.ts
├── tests/
│   ├── ios/
│   │   ├── BridgeCheck.mm
│   │   └── check.sh
│   ├── shims/
│   │   ├── cc-env-mock.ts
│   │   ├── client-smoke.ts
│   │   ├── tsconfig.check.json
│   │   └── tsconfig.json
│   └── e2e-self-check.ts
├── .gitignore
├── package-lock.json
├── package.json
├── README.md
└── tsconfig.json
```
