# ChatGPT & Codex Powertools

适用于 Windows 版 Codex 和 ChatGPT，以及 ChatGPT 网页版的非官方外观与效率插件。使用原生 Node.js，无需安装 npm 依赖。

## 核心特性

1. **毛玻璃主题**
   - 支持 **黑曜深色 Obsidian Dark**、**晶透浅色 Crystal Light** 与 **暖石 Warm** 调色盘；
   - 可切换 **Prism / 钴蓝 / 虹紫 / 琥珀 / 极简** 点缀色与毛玻璃模糊强度；
   - **本地壁纸引擎**：在「背景壁纸」里选择本地 PNG/JPG/WebP 图片，或在 Codex 桌面端选择 MP4/WebM 视频静音循环播放。图片和视频都可调节透明度、模糊度、暗化遮罩与填充方式。
   - **3D 棱镜画框** 随壁纸默认开启。鼠标移动时，背景轻微倾斜，边缘高光和星光随之变化。聊天文字和输入框保持原位。可在 `Alt+P` →「背景壁纸」→「显示」关闭画框。开启系统的「减少动态效果」后，画框保持静止。
2. **右侧对话大纲**
   - 自动抽取当前会话的提问、回复中的 H1–H3 和已编辑文件。
   - 通过大纲搜索和跳转，实时高亮阅读位置，也可一键定位最新文件改动。
3. **代码块与 Diff 增强**
   - 突破默认窄栏限制（主栏宽度 `50%–96%` 自由滑块调节）；
   - 长代码块自动显示语言/行数徽章与一键展开/折叠；强化增删 Diff 行边线与透光着色。
4. **侧边栏与输入框增强**
   - 桌面侧栏、标题栏、标签和内置浏览器地址栏使用当前主题。可在「大纲与效率」里开启导轨上的「会话快速筛选」。
   - Codex 侧边栏用圆角框分组显示项目，项目名用粗体，项目聊天用较小字号和缩进。当前聊天所属的项目会显示主题色边框。
   - 雪夜输入栏空闲时也会飘雪，新聊天随机生成一层有起伏的薄雪。运行任务时，雪花从各自的落点附近堆成细碎、高低不齐的小雪包，边框亮起流光。每个聊天按任务实际运行时间累计积雪，满 1 小时堆到上限，雪沿在堆满时仍有细小起伏。任务结束后雪堆停在当前高度。在输入框键入或粘贴内容时，后来堆积的雪会融化并重新计时，最初的薄雪和飘落的雪花会保留。把「降雪量」调到 0% 可停止飘雪并暂停堆积，点「清理积雪」可清空雪面。宠物脚下的雪会被压低。宠物可快甩、回弹、叠放或用左右方向键移动，「重新排队」会恢复队形。
   - 来自 Dot 图库的栖栖、啪嗒、墨墨、磁宝和星耳可以在「外观与毛玻璃」里为三个位置任选。宠物会偶尔眨眼，轻点会笑，长按出现爱心，拖动时会吃惊，撞墙后会露出晕眩表情；
   - 宠物列表也提供 Antigravity 的紫色 Gemini Cat 和橙色 Clawd。[RMvdesi / Obsidian Prism](https://github.com/RMvdesi/obsidian-prism) · [素材归属与 GPL-3.0 许可](src/injected/pets/powertools-cat-NOTICE.md)
   - Codex 输入栏显示上下文占用与最近一段助手正文的输出速度。悬停或点击用量区可查看最近请求的输入、输出、缓存和可用的计时明细。速度按首字到输出结束计时，未观察到首字时采用 Codex 的消息计时。
   - Codex 聊天工具栏的「任务总结」可在右侧展开，查看本轮文件改动、Diff 和验证结果。
   - 在 Codex 输入 `/prism` 可选择并插入快捷提示词。也可在「大纲与效率」切换 `Ctrl+Enter` 发送。
   - 点按设置伙伴（默认为机器人磁宝）或按 `Alt+P` 打开设置。当前页面没有输入栏时，设置伙伴位于窗口右下角。设置修改即时生效并同步保存到 `~/.chatgpt-codex-powertools/settings.json`。

## 安装 Windows 桌面版

安装 Node.js 22 或以上版本，从 [GitHub Releases](https://github.com/wlnwl/chatgpt-codex-powertools/releases) 下载 **Source code (zip)** 并解压，在项目目录打开终端。

```bash
# 1. 启动带 CDP 调试端口的 ChatGPT/Codex 并挂接自动注入守护进程
node bin/cli.mjs launch

# 若已打开的 ChatGPT/Codex 未启用调试端口，可先退出客户端再重试
# 保存正在进行的工作后，也可用下列命令重新启动客户端
node bin/cli.mjs launch --relaunch

# 2. 创建桌面一键快捷方式「ChatGPT Codex (Powertools).lnk」
node bin/cli.mjs shortcut

# 3. 查看运行状态与注入目标
node bin/cli.mjs status

# 4. 仅运行后台 CDP 监听守护进程（适合配合自行启动的 --remote-debugging-port=0）
node bin/cli.mjs daemon
```

## 安装 Edge 或 Chrome 扩展

从 [GitHub Releases](https://github.com/wlnwl/chatgpt-codex-powertools/releases) 下载名称以 `-chromium.zip` 结尾的扩展包并解压。打开 `edge://extensions` 或 `chrome://extensions`，启用开发者模式，选择「加载解压缩的扩展程序」，选中包含 `manifest.json` 的目录。扩展适用于 `chatgpt.com`。

也可以在源码目录运行下面的命令自行构建，再加载 `dist/extension`。

```bash
node bin/cli.mjs build-extension
```

## 本地数据和许可

浏览器发行包使用项目默认设置。壁纸和用户设置在运行时由使用者自行选择或保存。Windows 版的用量指标在本机读取 Codex 会话记录来计算，发布材料仅包含项目源码、测试和发行文件。

项目采用 GPL-3.0-only。第三方素材的来源、修改说明和原有许可见 [LICENSE](LICENSE)、[NOTICE.md](NOTICE.md) 和 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
