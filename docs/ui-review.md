# RMK-GUI 界面修改与验收

2026-12-17 · Web 版 Ferris Sweep Demo 和 macOS 桌面版

## 工作区动效

| 操作 | 现在的表现 | 验收重点 |
| --- | --- | --- |
| [收放侧栏](../src/assets/css/desktop.css) | 图标留在原位，文字随侧栏收放淡出或淡入。键盘和选键区用 220 ms 一起移动。 | 在 1360 × 820 下，工作区左边界连续移动 100 px，键盘中心移动 50 px。中途反向时没有第二次跳动。 |
| [打开选键器](../src/components/ui/Overlay.svelte) | Combos、Macros、Morse 和 Fork 从触发键附近展开。选键器优先避开原键，空间不足时居中。展开 180 ms，收回 150 ms。 | 点选后直接更新。Esc 和关闭按钮保留原值。焦点回到原键，原键消失后回到相邻操作。 |
| [切换键盘](../src/pages/Connect.svelte) | 设备列表从侧栏底部展开，保留工作区。展开 250 ms，收回 200 ms。首次连接仍使用独立连接页。 | 只查看列表再返回时，页面、层、选中键、滚动位置和编辑历史不变。原工作区在列表打开时不接收按键。 |
| [开始新连接](../src/App.svelte) | 释放原连接后，设备列表从入口移到连接页。目标行显示进度。失败后可在原列表重试，连接成功后重建工作区。 | 取消系统选取器时保留原连接。实际开始换设备后不会把旧键盘的选中键或撤销历史带过去。 |
| [切换页面](../src/components/Workspace.svelte) | 侧栏选中态立即更新，内容从 62% 不透明度淡入，持续 120 ms。 | 连续切页时按最后一次选择显示内容，中间没有空白页。 |
| [管理配置](../src/components/MorseProfiles.svelte) | Tap & Hold 和 Morse 在当前编辑位置打开配置。与 Behavior 共用编辑器。 | 关闭后仍能继续原来的草稿。嵌套弹窗按 Esc 逐层返回。 |
| [通知](../src/lib/Toaster.svelte) | 进出和补位使用 150 ms 过渡。 | 关闭中间一条时，其他通知平滑补位。 |

普通改键、拖放、切层和自动前进即时响应。保留键帽跟随指针的高光、开关的 120 ms 过渡和宏排序的 150 ms 位移。开启系统“减少动态效果”时跳过位移和缩放，保留选中与焦点提示。

## 编辑反馈和文案

- [Keymap](../src/pages/Keymap.svelte) 只高亮上方正在编辑的键位，下方候选键不跟随选中。独立选键弹窗仍标出当前绑定。切层后直接点候选键，短暂描出可选键位，不写入。跨层撤销或重做会回到受影响的层并选中对应键。
- [规则删除](../src/stores/keyboard/keyboard.svelte.ts) 先移除对应行，写入成功才提示。失败时恢复原行并说明原因。Fork 的删除提示统一为 `Deleted fork 1`。
- [宏文本](../src/pages/Macros.svelte) 输入不支持的字符时，就地显示 `Not saved. Use English letters, numbers or basic punctuation.`。修正后提示消失，保存后的文字在切页后仍可见。
- [设备错误](../src/stores/keyboard/errors.ts) 用 `Keyboard busy. Try again.` 等提示代替协议错误码。设置页去掉重复的协议说明和只有一个选项的语言行。
- [蓝牙配置](../src/pages/Device.svelte) 在目标行显示进度，收到键盘状态后更新 Active。5 秒内未确认时提示重连核对。切换未配对的配置时提醒可能断连，删除和覆盖数据才使用红色确认按钮。
- [Key test](../src/pages/Tester.svelte) 导航和标题一致。Demo 响应鼠标和电脑键盘的按下、释放与多键操作，按不同键位计数。仅模拟能直接匹配的普通键，隐藏无法真实读取的速度和指示灯。

## 统一控件和布局

| 位置 | 规则 |
| --- | --- |
| [开关和菜单](../src/components/ui/Select.svelte) | 自动连接、自动前进和 Chainable 使用同款开关。可选值带箭头，单选值用勾表示，底色表示悬停或焦点。Add step 一类命令不打勾。 |
| [规则列表](../src/assets/css/pages.css) | 容量跟随新建按钮。宏在 Demo 显示槽位，在设备上显示字节。常规单行规则高 58 px，保留多行步骤和换行空间。相同用途的输出键统一字号和字重。 |
| [新建规则](../src/components/ui/NewRule.svelte) | 新建后把空草稿滚入视野，聚焦首个可编辑项。只有空草稿标 Draft，部分配置的规则保留位置并计入容量。取消 Morse 自定义节奏的选键后仍可继续编辑。 |
| [修饰键](../src/components/ModifierChips.svelte) 和 [Fork](../src/pages/Forks.svelte) | 左右修饰键共用名称和顺序。默认只展开常用和已启用的条件，排除与保留分组按需展开。 |
| [选键区](../src/components/KeycodeSelect.svelte) 和 [旋钮](../src/components/EncoderOverlay.svelte) | 分类超出窗口时显示滚动方向，选中项完整可见。图标键能按全称搜索。旋钮方向沿用 Tap / Hold 分段控件，保留方向图标。 |
| [窗口](../src/components/Sidebar.svelte) | macOS 原生窗口三键融入侧栏。收起侧栏时，三键位置不变，展开按钮移到下方。 |

## 深色主题

[工作区和浮层](../src/assets/css/main.css) 分别调整底色、边缘、阴影和字色。强调色在深色下单独调整明度。已检查默认蓝、橙和自定义黑色。

[键帽](../src/assets/css/keys.css) 保留浅色的轮廓和圆角比例，单独设计暗色高光、侧边和接触阴影。悬停高光随指针移动，选中键、匹配键、按下和拖放各有区别。

深色 Combos 的 `50 ms` 与面板底色对比度从约 1.42∶1 提高到 12.72∶1。表头和编号为 8.99∶1。数值按浏览器计算的文字和面板背景色测得。

## 验收范围

- [浏览器回归脚本](../scripts/check-workspace.mjs) 覆盖 1360 × 820 常规动效和 800 × 600 减少动态效果。使用本机 Chrome，可通过 `CHROME_PATH` 指定路径。
- [工作区性能测试](../scripts/bench-workspace.mjs) 记录打开键盘、连续缩放 60 帧和内存占用。缩放时不逐个改写键帽样式。切换上方按键只重置 Tap & Hold 草稿，复用候选键。清空搜索时恢复原来的基础键盘。
- 另检查了 1024 px 宽窗口的侧栏反向收放，以及 390 px 和 320 px 窄屏的部分规则和选键布局。
- 在 macOS Tauri 发布构建上通过 USB 连接 LM20A，依次选中三个不同键位，确认选键区没有跟随高亮。另用计时副本检查侧栏、选键弹窗、设备列表和页面切换。
- 使用临时虚拟设备检查旋钮、蓝牙配置确认与超时、USB 连接失败重试、写入失败回滚。未在真实蓝牙链路复测。

```sh
pnpm build:web
node scripts/check-workspace.mjs
node scripts/bench-workspace.mjs
```

## 已接受的行为

**切页后不能撤销，暂不改。** 在 Keymap 改键，进入 Key test 再返回，已写入的键位仍然生效，撤销和重做记录清空。只切层或打开设备列表不清空历史。
