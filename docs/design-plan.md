# RMK GUI 设计优化方案

> 基于 `main@f2fdcb9` 的 UI/UX 设计与信息架构优化规范；Keymap 键帽视觉保持 `main` 原貌不变。

## 设计原则

- **克制、让布局自解释**：遵循 `AGENTS.md`，避免冗余副标题、辅助说明和装饰性视觉元素；未连接硬件前不展示占位假键盘。
- **保留键帽工艺质感**：Keymap 键帽及 `.key-surface` 的瓷白 / 石墨材质、动态边光（`aimKey`）与按压反馈作为全站核心材质语言保持不变。
- **不强调 Undo**：全站不强化撤销提示或额外撤销文案。
- **同类页面逻辑一致**：所有带行为参数的规则页统一采用胶囊分段页头，不混用多种设置入口形态。

---

## 一、信息架构与 Behavior 拆解

- **移除独立 `Behavior` 页面**：同时移除纯静态无交互的 `Keyboard limits` 折叠项，左侧导航收敛为：
  - `Keymap`、`Combos`、`Macros`、`Morse`、`Fork`
  - `Key test`、`Keyboard`（原 `Device` 改名）
  - 底部：`Settings`、键盘切换器
- **规则页参数就近归位（胶囊分段页头）**：
  - `Combos`：页头嵌入 `[Combos | Timing]` 胶囊分段；`Combo term` 移入 `Timing` 标签页并改为直接可编辑（移除底部只读 `.combo-term` 脚注）。
  - `Morse`：页头嵌入 `[Morse | Timing]` 胶囊分段；`Morse Profiles` 与 `Flow tap window` 归入 `Timing` 标签页（只要设备存在 `behavior` 配置即展示，支持无 Morse 槽位键盘配置 Tap-Hold 参数）。
- **其余全局时序与备份归入 `Keyboard`**：`Tap interval`、`Caps Lock tap interval`、`One-shot timeout` 以及 `Backup`（Import / Export）统一归入 `Keyboard` 页。

---

## 二、Keymap 工具栏

- **键帽视觉**：100% 保持 `main` 原貌（不加语义填色、不改虚线、不加幽灵下层字）。
- **Layer 切换器**：保留 `Layer` 前缀，为层号列表增加与胶囊分段同源的浅凹胶囊轨道，收紧选中态与轨道边界；不加入本地层命名或 Locate 按钮。

---

## 三、规则页精修（Combos / Macros / Morse / Fork）

- **`Combos` 与 `Fork`**：保持 `main` 行布局、对齐与视觉不变（不加缺键虚线框、不加右侧小键盘）。
- **`Macros`**：移除每张 Macro 卡片内部重复的 `Step / Action / Value` 表头。
- **`Morse Profiles` 分组**：侧边栏调整为 `Default` → 缩进 `Morse 0 / 1 …` → `1px` 细横线分隔 → 只读 `Profile 0 …`，清晰区分可继承/可编辑项与固件只读项。
- **`KeyChip` 删除热区**：保持右上角 `×` 视觉尺寸不变，将其隐形点击热区扩大至 `24×24px`。

---

## 四、`Keyboard`（原 Device）与 `Settings`

- **`Keyboard` 单栏垂直排版（`708px` 居中）**：
  1. 紧凑设备身份条：左侧键盘轮廓、名称与形态；右侧在有值时展示 `Output`（`USB` / `BLE`），Demo 或无数据时自动隐藏。
  2. `Battery`：仅在存在电量数据时展示（无电量时整节隐藏，不再显示 `Unavailable`），进度条限宽更紧凑。
  3. `Bluetooth profiles`：仅 `ble_enabled` 时展示，保留全部配对/切换/清除交互、多连接状态与确认弹层。
  4. `Timing`：`Tap interval`、`Caps Lock tap interval`、`One-shot timeout`。
  5. `Backup`：`Import` / `Export`（含原恢复确认弹层）。
  6. `Firmware`：版本信息、重启与重置存储。
- **`Settings` 精简（`708px` 居中）**：仅保留应用级偏好 `Appearance`、`Startup`、`About`（`Backup` 已迁至 `Keyboard`）。

---

## 五、Connect 页与键盘切换器

- **布局**：
  - 顶部居中展示透明光学水晶 3D RMK Logo（复用 `src/assets/img/logo.svg` 单一数据源，内镂空 Mask 保持原色，悬停与指针随光微倾并遵循 reduced-motion / reduced-transparency / high-contrast / forced-colors）。
  - 下方 `524px` 工作区：左侧简洁名词 `Keyboards`，右侧紧凑 `[USB | Bluetooth]` 胶囊与 `30px` 圆形刷新按钮。
  - 发现的键盘列表采用 `.key-surface` 按键条：全条可点击，带 `aimKey` 动态边光与按压深度反馈，完整保留连接中 / 等待确认（含 Cancel）/ 失败 / 已连接状态；空列表为上下 `1px` 细线包裹的纯净空态。
  - 底部动作区：左 `Try a demo keyboard`；浏览器端右侧空态为 `→ Connect keyboard`（主按钮），已有设备时为 `+ Connect new keyboard`（描边按钮），取代原有的 `Choose another keyboard…`。
- **侧边栏 `Switch keyboard` 弹层**：同步沿用紧凑胶囊、`.key-surface` 按键条与 `Connect keyboard` / `+ Connect new keyboard` 文案。

---

## 六、表单页宽统一与延后项

- **表单页宽统一**：`Keyboard`、`Settings` 采用 `708px` 居中宽栏；`Combos / Morse` 的 `Timing` 标签页在 `796px` 页宽内将内容区限宽至 `708px`，与规则标签页共用页头基准而不产生水平跳动。
- **延后处理（独立 TODO）**：
  - `Tester.svelte` 传入当前选中 `variant`（与 `Workspace` 的 `Keymap` 布局变体保持一致）。
