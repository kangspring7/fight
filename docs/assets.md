# 角色骨架与音频替换清单

本地素材根目录为 `client/assets/resources/`。下表中的所有文件名均相对于该目录，区分大小写。美术与音效文件可以逐项导入，同一角色的骨架、图集和纹理需要一起导入。脚本按资源类型和无扩展名路径加载。使用远程包时保留目录内部结构，部署方式见[各平台构建说明](platforms.md)。

## 两套 Spine 骨架

| 角色 | 二进制骨架 | 图集描述 | 纹理 |
| --- | --- | --- | --- |
| 老师 | `spine/teacher/teacher.skel` | `spine/teacher/teacher.atlas` | `spine/teacher/teacher.png` |
| 学生 | `spine/student/student.skel` | `spine/student/student.atlas` | `spine/student/student.png` |

在 Spine 导出二进制和带透明通道的 PNG 合图，确保 atlas 中纹理页名与同目录文件名完全一致。两套角色使用同一 Spine 导出版本。在 Creator 3.8.6 的「项目设置 → 功能裁剪」中选择对应的 Spine 3.8 或 4.2 运行时。3.8.75 导出的文件存在原生端兼容性限制。导入后，在 Creator 属性检查器预览每款皮肤和动画，再进入场景检查实时双轨和帧事件。[Creator 3.8 骨骼导入说明](https://docs.cocos.com/creator/3.8/manual/en/asset/spine.html) · [Creator 版本说明与 Spine 4.2 开关](https://www.cocos.com/en/creator-download)

| 对象 | 皮肤及轨道 | 需要导出的名称 |
| --- | --- | --- |
| 老师 | 英语、数学、语文皮肤 | `skin_english`、`skin_math`、`skin_chinese` |
| 老师 | Track 0 | `idle_write_board`、`warn_exclamation`、`turn_to_front`、`scan_angry`、`turn_to_back`、`end_mock_walk` |
| 学生 | 刺头、双马尾、锅盖头、小胖墩 | `skin_student_1`、`skin_student_2`、`skin_student_3`、`skin_student_4` |
| 学生 | Track 0，日常、进食、防御 | `idle_back`、`eat_slurp`、`eat_crunch`、`drink_open_and_chug`、`pretend_read`、`peek_left`、`peek_right`、`raise_hand` |
| 学生 | Track 0，投掷、喊话、罚站 | `play_and_throw_phone`、`shout_countdown`、`punish_stand_back` |
| 学生 | Track 1，叠加效果 | `fx_gum_bubble`、`fx_burp_hiccup`、`fx_stink_wave`、`fx_sweat_panic` |

学生脸部的 `slot_face_blush` 放白色、带透明边缘的双颊贴图，客户端逐帧赋色为 `#E63946`，透明度随 `faceRedness / 100` 变化。背影与半侧脸的位置由皮肤和主动作控制。食物插槽名为 `slot_food_item`，每个学生皮肤在该槽下提供以下附件。

| 附件 | 道具 |
| --- | --- |
| `noodles` | 火鸡面、酸菜牛肉面共用的面碗 |
| `crispy` | 干脆面 |
| `spicy` | 辣条 |
| `water` | 矿泉水与应急矿泉水 |
| `soda` | 汽水 |
| `tofu` | 臭豆腐 |
| `gum` | 口香糖 |

## 动作与音画事件

使用 Spine Event 关键帧，将动作发声或转身完成的一帧命名如下。角色驱动读取事件名。音频回调和画面反馈共用客户端事件入口。房间服务独立计算开盖声音、打嗝淘汰、爆泡和手机归属等规则。

| 帧事件 | 对齐的画面与反馈 |
| --- | --- |
| `evt_teacher_warn` | 头顶感叹号出现，警觉音与两次短震 |
| `evt_teacher_turn_done` | 危险转身完成，镜头与震动反馈 |
| `evt_slurp_loop` | 一次吸面动作的吸气点 |
| `evt_bite_crunch` | 干脆面咬碎瞬间 |
| `evt_bottle_open`、`evt_soda_open` | 矿泉水拧开、汽水泄气；持续喝水用安静的 `evt_drink` 飘字 |
| `evt_bubble_pop`、`evt_burp` | 泡泡破裂、打嗝抽搐 |
| `evt_timi_sound` | 手机开机投出 |
| `evt_spicy`、`evt_stink_wave`、`evt_shout` | 辣条轻嚼、臭豆腐气味波纹、喊下课 |

## 音效文件

本工程已导入 23 条原创音轨。晴天的鸟鸣、雨滴落窗、粉笔摩擦、翻书、咀嚼及短旋律由本地脚本生成，每项拥有独立 MP3 与 Creator AudioClip 元数据。晴雨环境可以和多人动作同时播放。警觉、扫视、弹题和下课的提示音按对应的阶段切换播放。

运行 `.venv/bin/python scripts/build_audio.py` 可重新生成原版 MP3。替换单项声音时保留同名 .meta，随后运行 `.venv/bin/python scripts/render_demo.py` 和 `.venv/bin/python scripts/build_playable.py` 更新 MP4 和离线试玩。原版音轨的解码、音量、时长与影片提示音对齐可用 `.venv/bin/python scripts/build_audio.py --check` 复核。

| 精确路径 | 内容 | 播放方式 |
| --- | --- | --- |
| `audio/sunny.mp3` | 晴天鸟鸣与教室环境 | 环境循环 |
| `audio/rainy.mp3` | 雨声 | 环境循环 |
| `audio/foggy.mp3` | 雾天低风声 | 环境循环 |
| `audio/board.mp3` | 粉笔断续划过黑板 | 板书阶段 |
| `audio/scan.mp3` | 转身衣袖掠过、低沉敲桌 | 老师开始扫视 |
| `audio/quiz.mp3` | 短促上行三音 | 收到新考题 |
| `audio/bell.mp3` | 金属下课铃 | 进入结算 |
| `audio/cover.mp3` | 翻书及课本落到手中 | 主动举书 |
| `audio/gaze.mp3` | 两声轻快提示 | 转移视线 |
| `audio/lecture.mp3` | 讲课嘟囔 | 每句台词轻声播放 |
| `audio/slurp.mp3` | 吸面 | 动作 |
| `audio/crunch.mp3` | 咬碎干脆面 | 动作 |
| `audio/spicy.mp3` | 嚼辣条 | 动作 |
| `audio/water_open.mp3` | 拧开矿泉水盖 | 开盖 |
| `audio/soda_open.mp3` | 汽水泄气 | 开盖 |
| `audio/burp.mp3` | 打嗝 | 事件 |
| `audio/tofu.mp3` | 嚼臭豆腐 | 动作 |
| `audio/bubble.mp3` | 泡泡破裂 | 事件 |
| `audio/timi.mp3` | 手机开机双音 | 事件 |
| `audio/shout.mp3` | 喊下课 | 事件 |
| `audio/warn.mp3` | 老师警觉 | 预警 |
| `audio/correct.mp3` | 答对 | 答题反馈 |
| `audio/wrong.mp3` | 答错或罚站 | 答题、处罚反馈 |

互动课堂以 `promt/photo/calm.jpeg` 为镜头参考。共享资源在 `client/assets/resources/classroom/`，包含去人物的教室底图、讲台、空课桌及四名学生各自的全身站姿。Creator 还从 `actors.webp` 加载同源角色原画，图集中有四名学生各 8 个动作、三位老师各 12 个连续姿势。更换角色参考图后，可运行 `.venv/bin/python scripts/build_native_classroom_art.py` 重新生成图集。背景与角色分层绘制，罚站时可独立移动学生并露出原座位。五秒演示读取 `promt/photo/calm.jpeg`、`promt/photo/angry.jpeg`；替换这两张图后，重新运行 `scripts/render_demo.py` 与 `scripts/build_playable.py` 即可更新演示素材。HTML 课堂另使用 promt/photo/student 与 promt/photo/teacher 的各角色动作图集，每个座位根据自己的公开动作绘制。

## iOS 交付时的检查

iOS 原生、微信/TapTap 小游戏和浏览器共用上表中的两套 Spine 导出和 23 项音轨。Creator iOS target 使用与导出文件一致的 Spine 运行时，先用属性检查器预览皮肤，再在真机确认图集页名、大小写、脸部朱砂色和透明边缘。远程 CDN 使用受信任的 HTTPS 域名。

iOS 使用与桌面预览一致的 AudioClip 资源路径。缺少原版动作 MP3 时，原生桥可用 `platform/ios/ClassroomFeedback.hpp` 的合成参数生成短 PCM。真机联调时先试听环境声和板书，再并发触发吸面、开盖与 Timi，最后检查进入扫视、答题和结算时的提示与前后台恢复。[iOS target 接入、签名与真机步骤](platforms.md#ios-原生应用)
