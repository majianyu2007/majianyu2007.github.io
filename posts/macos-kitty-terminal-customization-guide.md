# macOS Kitty 0.51 从零配置指北：暖色自适应主题、左侧竖栏与高效工作流（macOS · Kitty）

- Canonical URL: https://mjy.js.org/posts/macos-kitty-terminal-customization-guide/
- Site: TranquilYu's Blog (https://mjy.js.org/)
- Author: MaJianyu
- Published: 2026-12-26
- Category: 教程
- Tags: macOS, Kitty, 终端, 最佳实践, 排错, 教程
- Summary: 本文介绍在 Apple Silicon macOS 上安装并配置 Kitty 0.51.1 的完整流程，内容包括：随系统外观切换的暖米白 / 暖炭灰配色、JetBrainsMono Nerd Font Mono 与霞鹜文楷等宽的中英文混排、92% 不透明度的毛玻璃背景、隐藏标题栏的窗口样式、左侧垂直标签栏、原生会话管理、Quick Access Terminal 下拉终端、open-actions.conf 链接打开规则、基于 bat 的回滚分页，以及面向交互式 CLI harness 的四通道任务完成通知，并附常用快捷键速查表。

---

Kitty 在默认配置下仅提供黑色背景和少量基础快捷键，许多实用功能需要手动启用，包括 `cursor_trail` 光标拖影、随系统外观自动切换配色、左侧垂直标签栏、原生会话、macOS 下拉终端、Dock 停靠面板、`open-actions.conf` 链接打开规则，以及面向交互式 CLI agent 的任务完成通知。

本文以全新安装为起点，在 Apple Silicon macOS（`kitty 0.51.1`）上逐步搭建一套完整配置。若仅需配置字体、暖色调深浅主题和毛玻璃效果，阅读至第二步即可；若希望以 Kitty 原生功能替代部分 tmux 用法，或经常在终端中同时运行多个 CLI harness，可继续完成后续的会话、下拉终端、四通道通知与 Shell 工具配置。

下图为最终配置在 macOS 浅色模式下的效果。为准确呈现暖米白底色 `#FAF9F5` 与暖陶土橙 `#D97757`，截图时在独立的展示窗口中临时关闭了背景透明。左侧为 20 字符宽的垂直标签栏，列有三个标签；右侧上方与左下方的非激活分屏自动降低亮度，焦点位于右下角运行 `bat` 的窗格：

![暖米白浅色主工作区实拍：紧凑左侧垂直标签栏展示 1 zsh、2 agy · astro-paper 与激活的 3 AGY · Run swarm，右侧三分屏同时运行 fastfetch、eza 与 bat，中英文字体混排清晰](../images/macos-kitty-terminal-customization-guide/light-workspace.webp)

`~/.config/kitty/` 目录中各文件的分工及深浅色联动关系如下：

```mermaid
flowchart LR
    SYS["macOS 深浅色外观"] --> AUTO["dark / light / no-preference-theme.auto.conf"]
    AUTO --> KITTY["kitty.conf"]
    KITTY --> UI["左侧紧凑竖栏 + 毛玻璃 + cursor_trail"]
    KITTY --> SESS["sessions/ (default / dev)"]
    KITTY --> QAT["quick-access-terminal.conf"]
    KITTY --> OPEN["open-actions.conf"]
    KITTY --> PAGER["pager.sh (bat + less)"]
    KITTY --> NOTIFY["harness_watcher.py + on-bell.py"]
    AUTO -.->|"ANSI 16 色映射"| SHELL["shell.zsh"]
    SHELL --> TOOLS["starship.toml / fastfetch.jsonc / fzf / bat / eza"]
```

## 准备：安装 Kitty、字体与配套 CLI

使用 Homebrew 安装 Kitty、中英文字体及常用命令行工具：

```bash
brew install --cask kitty font-jetbrains-mono-nerd-font font-lxgw-wenkai
brew install starship fzf bat eza fastfetch
mkdir -p ~/.config/kitty/sessions
```

本文配置遵循以下三项原则：

- **不启用 `custom_shaders`**：Kitty 0.50 及以上版本支持 GLSL 粒子拖影等着色器特效，但日常使用以阅读代码和日志为主，内置的 `cursor_trail` 已足以帮助追踪光标位置。
- **不强制安装 TUI 工具**：`nvim`、`tmux`、`yazi`、`lazygit`、`btop` 均为可选项。`shell.zsh` 仅提供一层轻量包装：已安装时直接启动，未安装时输出对应的 `brew install` 命令并返回 `127`。
- **暖色调随系统外观自动切换**：浅色模式采用暖米白底色 `#FAF9F5`，深色模式采用暖炭灰 `#21201E`，两者均使用低饱和度的暖色 ANSI 16 色，并以暖陶土橙 `#D97757` 作为强调色。与冷蓝灰底色相比，长时间阅读时视觉更为柔和。

## 第一步：字体与暖色调自适应深浅主题

### 注意：`JetBrainsMono Nerd Font` 会回退到 `Menlo`

配置主字体时，容易将其写作 `font_family JetBrainsMono Nerd Font`。通过 `kitty +runpy` 调用 `set_font_family` 进行验证可以发现，该字体族不带 `monospace=True` 标记，Kitty 会拒绝使用，并在没有任何提示的情况下回退到系统字体 `Menlo`。

正确的写法是带 `Mono` 后缀的 **`JetBrainsMono Nerd Font Mono`**，四种字重均可直接匹配：

- `medium`：`JetBrainsMonoNerdFontMono-Regular.ttf`
- `bold`：`JetBrainsMonoNerdFontMono-SemiBold.ttf`
- `italic`：`JetBrainsMonoNerdFontMono-Italic.ttf`
- `bi`：`JetBrainsMonoNerdFontMono-SemiBoldItalic.ttf`

中文字体方面，仅通过 `symbol_map` 将 8 个 CJK 及全角标点区段映射到 **霞鹜文楷等宽（`LXGW WenKai Mono`）**，并有意避开 Box Drawing、Braille 和 Nerd Font PUA 区段，以免图标和制表字符错位：

```ini file="~/.config/kitty/kitty.conf"
font_family               JetBrainsMono Nerd Font Mono # [!code highlight]
bold_font                 auto
italic_font               auto
bold_italic_font          auto
font_size                 14.0
modify_font               cell_height 110%
disable_ligatures         cursor
undercurl_style           thick-sparse
text_composition_strategy platform

# 中文与全角标点映射到霞鹜文楷等宽（不覆盖 Box Drawing / Braille / Nerd Font PUA）
symbol_map U+2E80-U+2EFF,U+3000-U+303F,U+31C0-U+31EF,U+3400-U+4DBF,U+4E00-U+9FFF,U+F900-U+FAFF,U+FE30-U+FE4F,U+FF00-U+FFEF LXGW WenKai Mono # [!code highlight]
```

> [!tip] `macos_thicken_font` 已弃用
> 部分旧教程仍推荐使用 `macos_thicken_font`，但 Kitty 0.51.1 文档已将其标记为 **obsolete**。保留 `text_composition_strategy platform` 即可获得接近 macOS 原生的字体渲染效果。

### 配置自动明暗主题文件

`kitty.conf` 中无需通过 `include` 指定主题。只需在 `~/.config/kitty/` 根目录下放置 `light-theme.auto.conf`、`dark-theme.auto.conf` 和 `no-preference-theme.auto.conf` 三个约定名称的文件，Kitty 即会随 macOS 外观实时切换配色。`cursor_trail_color` 与 `macos_titlebar_color system` 应写在主题文件中，以便在深浅模式切换时同步生效。

> [!example]- 展开查看：`light-theme.auto.conf`、`dark-theme.auto.conf` 与 `no-preference-theme.auto.conf`
>
> ```ini file="~/.config/kitty/light-theme.auto.conf"
> # 浅色模式自动加载：暖米白纸底 (#FAF9F5) + 暖陶土橙 (#D97757)
> foreground              #2B2A27
> background              #FAF9F5
> selection_foreground    #1F1E1D
> selection_background    #E8DFD1
>
> cursor                  #D97757
> cursor_text_color       #FAF9F5
> cursor_trail_color      #D97757
> url_color               #B5583B
>
> scrollbar_handle_color  #A8A296
> scrollbar_track_color   #EAE6DA
> macos_titlebar_color    system # [!code highlight]
>
> active_border_color     #D97757
> inactive_border_color   #DDD8CC
> bell_border_color       #C15F3C
>
> tab_bar_background      #F0EEE6
> tab_bar_margin_color    #F0EEE6
> active_tab_foreground   #1F1E1D
> active_tab_background   #E6E2D6
> inactive_tab_foreground #73726C
> inactive_tab_background #F0EEE6
>
> mark1_foreground #FAF9F5
> mark1_background #D97757
> mark2_foreground #FAF9F5
> mark2_background #7D567E
> mark3_foreground #FAF9F5
> mark3_background #476B84
>
> color0  #2B2A27
> color8  #78756C
> color1  #B84A39
> color9  #C95642
> color2  #4A7856
> color10 #588B65
> color3  #A66D24
> color11 #BC7D2B
> color4  #476B84
> color12 #567E9A
> color5  #7D567E
> color13 #916692
> color6  #3D7570
> color14 #4B8A84
> color7  #EAE6DA
> color15 #FAF9F5
> ```
>
> ```ini file="~/.config/kitty/dark-theme.auto.conf"
> # 深色模式及无偏好时自动加载：暖深炭灰 (#21201E) + 暖陶土橙 (#D97757)
> foreground              #ECEAE3
> background              #21201E
> selection_foreground    #FAF9F5
> selection_background    #3E3A34
>
> cursor                  #D97757
> cursor_text_color       #21201E
> cursor_trail_color      #D97757
> url_color               #E0896B
>
> scrollbar_handle_color  #6F6B62
> scrollbar_track_color   #2E2C28
> macos_titlebar_color    system # [!code highlight]
>
> active_border_color     #D97757
> inactive_border_color   #34322E
> bell_border_color       #E0896B
>
> tab_bar_background      #1A1917
> tab_bar_margin_color    #1A1917
> active_tab_foreground   #FAF9F5
> active_tab_background   #2E2C28
> inactive_tab_foreground #8D8A81
> inactive_tab_background #1A1917
>
> mark1_foreground #21201E
> mark1_background #D97757
> mark2_foreground #21201E
> mark2_background #B892BC
> mark3_foreground #21201E
> mark3_background #7FA3BE
>
> color0  #2C2A27
> color8  #8C887E
> color1  #E07A5F
> color9  #EB8C73
> color2  #82B38C
> color10 #95C49E
> color3  #DFB16B
> color11 #EAC180
> color4  #7FA3BE
> color12 #93B5CE
> color5  #B892BC
> color13 #C8A5CC
> color6  #73ADA5
> color14 #87BFB7
> color7  #D9D5CB
> color15 #FAF9F5
> ```
>
> ```ini file="~/.config/kitty/no-preference-theme.auto.conf"
> # 系统未报告偏好时采用深色；只维护一份深色定义。
> include dark-theme.auto.conf
> ```

系统切换到深色模式后，同一三分屏布局会自动改用暖深炭灰背景 `#21201E` 与 `#D97757` 边框。下图在系统保持浅色模式的前提下，通过独立的 `KITTY_CONFIG_DIRECTORY` 加载 `dark-theme.auto.conf` 拍摄：

![暖深炭灰深色主工作区实拍：相同三分屏布局自动配合 gruvbox-dark 配色，侧边栏 #1A1917、主背景 #21201E 与陶土橙 #D97757 激活边框层次分明](../images/macos-kitty-terminal-customization-guide/dark-workspace.webp)

## 第二步：毛玻璃、极简标题栏与紧凑左侧标签栏

### 半透明毛玻璃与 `titlebar-only`

若要同时实现毛玻璃效果和简洁的窗口顶部，可设置 `background_opacity 0.92`、`background_blur 30`、`hide_window_decorations titlebar-only` 和 `macos_show_window_title_in menubar`。`titlebar-only` 会隐藏顶部的红黄绿标题栏，同时保留 macOS 原生圆角，窗口标题则显示在系统菜单栏中。主题文件中不应使用 `macos_titlebar_color background`，该值与半透明背景冲突，建议保持为 `system`。

隐藏标题栏按钮后，可通过默认快捷键控制窗口：<kbd>Cmd</kbd>+<kbd>M</kbd> 调用 `minimize_macos_window` 最小化窗口（Kitty 0.51.1 在 `titlebar-only` 模式下仍然有效），<kbd>Cmd</kbd>+<kbd>W</kbd> 关闭当前分屏，<kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>W</kbd> 关闭整个 OS 窗口。修改 `hide_window_decorations` 后需要**重启 Kitty** 才能生效。如透明背景影响阅读，可按 <kbd>Cmd</kbd>+<kbd>Ctrl</kbd>+<kbd>1</kbd> 切换为不透明（`1.0`），按 <kbd>Cmd</kbd>+<kbd>Ctrl</kbd>+<kbd>0</kbd> 恢复为 `0.92`。实际使用中，92% 不透明度下的透明效果并不明显。

### 注意：`window_border_radius` 需要关闭 `draw_minimal_borders`

`window_border_radius` 仅在完整边框模式下生效。在 `draw_minimal_borders yes` 的情况下设置该项不会报错，但窗口不会显示圆角。需要将 `draw_minimal_borders` 设为 `no`，并配合 `window_border_width 1pt` 与 `window_border_radius 8pt`，分屏圆角才能正常绘制。

其他可选的视觉设置如下：`inactive_text_alpha 0.72` 使非激活分屏自动变暗；`collapse_window_margins yes` 与 `single_window_margin_width 0` 使单窗口时铺满、多分屏时保留间距；`padding_fill_strategy neighboring_cell` 用于填充边缘的像素缝隙；滚动条设置为 `scrolled-or-hovered`；超链接悬停预览通过 `show_hyperlink_targets always` 配合 `hyperlink_target_position tooltip` 实现。

### 光标拖影参数

在 Kitty 0.51.1 中，`cursor_trail` 的取值是**毫秒阈值**，表示光标在原位停留超过该时长后才触发拖影，从而避免高频刷新时持续闪烁。`cursor_trail_color` 已在前文的 `*-theme.auto.conf` 中设置为暖陶土橙 `#D97757`：

```ini file="~/.config/kitty/kitty.conf"
cursor_shape                 beam
cursor_beam_thickness        1.5
cursor_blink_interval        0.5 ease-in-out
cursor_stop_blinking_after   15.0
cursor_trail                 3 # [!code highlight]
cursor_trail_decay           0.08 0.25
cursor_trail_start_threshold 2
```

### 紧凑左侧垂直标签栏与 CLI Harness 标题精简

宽屏笔记本的横向空间比纵向空间充裕，因此将标签栏置于左侧（对应选项为 `tab_bar_edge left`，而非部分旧教程中的 `tab_bar_position`）。宽度方面设置 `tab_title_max_length 20`、`tab_bar_margin_width 3`、`tab_bar_margin_height 4 4`，并启用 `tab_title_max_lines 3` 与 `tab_title_wrap yes`。这样侧边栏不会过多占用主区域，同时能够容纳折行后的完整任务名。

标签模板统一使用自适应 ANSI 颜色索引（`fmt.fg.color1` 在浅、深两套主题中均对应暖陶土强调色，用于绘制当前标签的 `▎` 竖条和序号），并包含 `{tab.program_status}` 占位符。模板中的正则表达式仅使用 Kitty 沙箱内置的 `re` 与 `str`，用于整理常见 CLI harness 的标题：

- 对于 `agy --...`、`claude --...`、`codex --...`、`gemini --...` 等带参数的启动命令，自动去除参数并显示为 `<exe> · <cwd_basename>`，以区分在不同项目目录中运行的同一工具。
- 对于 `Antigravity CLI · <任务名>`、`Claude Code · <任务名>`、`Codex CLI · <任务名>`、`Gemini CLI · <任务名>`，将较长的前缀缩写为 `AGY ·`、`Claude ·`、`Codex ·`、`Gemini ·`，并保留开头的 spinner 字符。
- 如需手动修改标签名，按 <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> 调用 `set_tab_title`。

> [!example]- 展开查看：`kitty.conf` 核心视觉、左侧标签栏与行为配置
>
> ```ini file="~/.config/kitty/kitty.conf"
> # 毛玻璃与窗口层次
> background_opacity           0.92
> background_blur              30
> dynamic_background_opacity   yes
> hide_window_decorations      titlebar-only # [!code highlight]
> macos_colorspace             srgb
> inactive_text_alpha          0.72
>
> # 完整边框才能让 window_border_radius 生效
> draw_minimal_borders         no # [!code highlight]
> window_border_width          1pt
> window_border_radius         8pt
> window_margin_width          6
> single_window_margin_width   0
> collapse_window_margins      yes
> window_padding_width         8 12
> single_window_padding_width  10 14
> padding_fill_strategy        neighboring_cell
> placement_strategy           center
>
> # 滚动条与超链接预览
> scrollbar                    scrolled-or-hovered
> scrollbar_interactive        yes
> scrollbar_width              0.5
> scrollbar_radius             0.3
> scrollbar_gap                0.1
> scrollbar_handle_opacity     0.5
> scrollbar_track_opacity      0
> scrollbar_track_hover_opacity 0.12
> show_hyperlink_targets       always
> hyperlink_target_position    tooltip
>
> # 垂直左侧标签栏（紧凑侧边栏 + 自适应 ANSI 色 + harness 标题精简）
> tab_bar_edge                 left # [!code highlight]
> tab_bar_style                separator
> tab_separator                ""
> tab_bar_min_tabs             1
> tab_bar_show_new_tab_button  yes
> tab_bar_margin_width         3 # [!code highlight]
> tab_bar_margin_height        4 4
> tab_title_max_length         20 # [!code highlight]
> tab_title_max_lines          3
> tab_title_wrap               yes
> tab_switch_strategy          previous
> bell_on_tab                  "󰂞 "
> tab_activity_symbol          "● "
> active_tab_font_style        bold
> inactive_tab_font_style      normal
> tab_title_template           "{fmt.fg.color8}{index}{fmt.fg.tab} {fmt.fg.color1}{bell_symbol}{fmt.fg.color3}{activity_symbol}{fmt.fg.color4}{secure_input_symbol}{fmt.fg.tab}{tab.last_focused_progress_percent}{tab.program_status}{'󰊓 ' if layout_name == 'stack' and num_windows > 1 else ('⊞ ' if num_windows > 1 else '')}\n{(re.match(r'^(?:\S+/)?(agy|claude|codex|gemini)\s+-', title) and (re.sub(r'^(?:\S+/)?(agy|claude|codex|gemini)\s+.*$', r'\1', title) + ((' · ' + (re.sub(r'^.*/', '', tab.active_wd.rstrip('/')) or '/')) if tab.active_wd else ''))) or re.sub(r'^([\u2800-\u28ff✳✻✽]\s*)?Antigravity CLI\s*[·—-]\s*', r'\1AGY · ', re.sub(r'^([\u2800-\u28ff✳✻✽]\s*)?(Claude Code|Claude CLI)\s*[·—-]\s*', r'\1Claude · ', re.sub(r'^([\u2800-\u28ff✳✻✽]\s*)?(Codex CLI|OpenAI Codex)\s*[·—-]\s*', r'\1Codex · ', re.sub(r'^([\u2800-\u28ff✳✻✽]\s*)?Gemini CLI\s*[·—-]\s*', r'\1Gemini · ', title))))}"
> active_tab_title_template    "{fmt.fg.color1}▎{index}{fmt.fg.tab} {fmt.fg.color1}{bell_symbol}{fmt.fg.color3}{activity_symbol}{fmt.fg.color4}{secure_input_symbol}{fmt.fg.tab}{tab.last_focused_progress_percent}{tab.program_status}{'󰊓 ' if layout_name == 'stack' and num_windows > 1 else ('⊞ ' if num_windows > 1 else '')}\n{(re.match(r'^(?:\S+/)?(agy|claude|codex|gemini)\s+-', title) and (re.sub(r'^(?:\S+/)?(agy|claude|codex|gemini)\s+.*$', r'\1', title) + ((' · ' + (re.sub(r'^.*/', '', tab.active_wd.rstrip('/')) or '/')) if tab.active_wd else ''))) or re.sub(r'^([\u2800-\u28ff✳✻✽]\s*)?Antigravity CLI\s*[·—-]\s*', r'\1AGY · ', re.sub(r'^([\u2800-\u28ff✳✻✽]\s*)?(Claude Code|Claude CLI)\s*[·—-]\s*', r'\1Claude · ', re.sub(r'^([\u2800-\u28ff✳✻✽]\s*)?(Codex CLI|OpenAI Codex)\s*[·—-]\s*', r'\1Codex · ', re.sub(r'^([\u2800-\u28ff✳✻✽]\s*)?Gemini CLI\s*[·—-]\s*', r'\1Gemini · ', title))))}"
>
> # 行为与系统集成
> macos_option_as_alt          left
> macos_show_window_title_in   menubar # [!code highlight]
> copy_on_select               clipboard
> strip_trailing_spaces        smart
> # 禁止自动隐藏鼠标，避免 macOS 下进入窗口后指针无法恢复
> mouse_hide_wait              0
> pixel_scroll                 yes
> enable_audio_bell            no
> visual_bell_duration         0.0
> window_alert_on_bell         yes
> command_on_bell              /bin/sh -c 'exec /usr/bin/python3 "$HOME/.config/kitty/on-bell.py"' # [!code highlight]
> auto_reload_config           0.2 # [!code highlight]
> notify_on_cmd_finish         invisible 20.0
> watcher                      harness_watcher.py # [!code highlight]
> confirm_os_window_close      -1
> clipboard_control            write-clipboard write-primary read-clipboard-ask read-primary-ask
> shell_integration            enabled
> restore_session_after_logout yes
> ```

若通常只使用单个标签、不希望左侧常驻标签栏，可将 `tab_bar_min_tabs` 改为 `2`。另外建议保留 `mouse_hide_wait 0`：在 macOS 下允许 Kitty 自动隐藏鼠标指针时，指针偶尔无法恢复显示。

## 第三步：原生会话、下拉终端、四通道通知与 Kittens

在本地单机开发场景中，通常无需引入 tmux。多一层终端复用反而会影响 Kitty 原生图形协议和剪贴板功能的使用。如需在远程服务器上保持断线后的会话，在远端运行 tmux 即可。

### 原生 Sessions 与注销恢复

启用 `restore_session_after_logout yes` 后，注销或重启系统后再次启动 Kitty 时，会自动恢复上次的窗口与回滚历史。此外，在 `~/.config/kitty/sessions/` 中放置两个基础模板：`default.kitty-session`（单个 `Home` 标签）和 `dev.kitty-session`（`Code` 标签采用 `tall` 三分屏，另含一个 `Git` 标签），并通过前导键 <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> 保存或切换会话。

> [!example]- 展开查看：两个会话模板
>
> ```ini file="~/.config/kitty/sessions/default.kitty-session"
> new_tab Home
> layout splits
> cd ~
> launch --title "shell"
> ```
>
> ```ini file="~/.config/kitty/sessions/dev.kitty-session"
> new_tab Code
> layout tall
> cd ~
> launch --title "main"
> launch --title "runner"
> launch --title "logs"
>
> new_tab Git
> layout splits
> cd ~
> launch --title "git" /bin/zsh -ic "git status 2>/dev/null || echo 'Navigate to a git repo to begin.'; exec zsh"
> ```

### Quick Access Terminal 下拉终端

Kitty 自 0.41 起内置 `quick-access-terminal`。按下全局热键后，终端从屏幕顶部滑出，失去焦点时自动收起，适合在不切换窗口的情况下执行临时命令。

> [!warning] 注意：`hide_on_focus_loss yes` 会覆盖 `focus_policy exclusive`
> 官方文档说明，启用 `hide_on_focus_loss yes` 后，Kitty 会强制使用 `on-demand` 焦点策略。因此应直接写 `focus_policy on-demand`，而不是 `exclusive`。

> [!example]- 展开查看：`quick-access-terminal.conf`
>
> ```ini file="~/.config/kitty/quick-access-terminal.conf"
> # 下拉终端配置，自动跟随根目录 dark/light-theme.auto.conf
> edge               top
> layer              overlay
> lines              26
> columns            120
> margin_left        16
> margin_right       16
> margin_top         8
> margin_bottom      0
>
> background_opacity 0.92
> hide_on_focus_loss yes
> start_as_hidden    no
> # hide_on_focus_loss yes 会强制使用 on-demand 焦点策略
> focus_policy       on-demand # [!code highlight]
>
> kitty_override hide_window_decorations=titlebar-only
> kitty_override tab_bar_edge=bottom
> kitty_override tab_bar_min_tabs=2
> kitty_override window_padding_width=8 12
> kitty_override single_window_margin_width=0
> ```

保存配置后，按以下步骤在 macOS 中注册全局热键：

1. 在 Kitty 中运行 `kitten quick-access-terminal`，注册系统服务；
2. 再次运行该命令，或按 <kbd>Ctrl</kbd>+<kbd>D</kbd>，隐藏或关闭该窗口；
3. 打开 **系统设置 → 键盘 → 键盘快捷键 → 服务 → 通用**，找到 **`Quick access to kitty`** 并为其绑定全局热键（例如 <kbd>Ctrl</kbd>+<kbd>Opt</kbd>+<kbd>Space</kbd>）。

### 四通道 CLI Harness 任务完成通知

仅配置 `notify_on_cmd_finish` 时，普通构建命令执行完毕并退出后会触发通知；但 `agy`、`claude` 等交互式 CLI harness 在一轮对话结束后进程仍停留在前台，Kitty 无法仅凭 shell 退出判断任务已完成。参照 Kitty 0.51.1 的本机源码，可以同时启用以下四条互补的通知通道：

1. **`notify_on_cmd_finish invisible 20.0`**：常规 shell 命令在后台运行超过 20 秒并退出时发送通知。
2. **原生 OSC 9 / 99 / 777**：`filter_notification` 保持为空，不拦截程序自行发送的桌面通知。
3. **`watcher harness_watcher.py`**：仅使用 Kitty 0.51.1 中实际存在的三个 hook。`on_program_status_change` 接收 OSC 7501 发出的 `done` / `blocked` / `error` 状态；`on_title_change` 监听 `from_child` 的盲文 spinner 标题，在其持续 ≥5 秒后回落为空闲时触发；`on_close` 负责清理状态。通知通过 Kitty 原生的 `NotificationManager` 发送（`OnlyWhen.unfocused` + `Action.focus`，点击后切换回对应标签），状态类通知的冷却时间为 8 秒，空闲类为 15 秒。
4. **`window_alert_on_bell yes` + `command_on_bell` 调用 `on-bell.py`**：后台标签响铃时，脚本先通过 `kitten @ --to $KITTY_LISTEN_ON ls` 确认窗口是否确实失焦（当前窗口及其所属 OS 窗口均处于焦点时跳过），再经过 10 秒冷却检查并剥离命令行参数，最后通过 `osascript` 的 `on run argv` 安全传参并弹出通知。

```mermaid
flowchart TD
    A["常规命令退出 (&gt;20s 后台)"] --> NM["Kitty 原生 NotificationManager"]
    B["OSC 9 / 99 / 777 通知"] --> NM
    C1["OSC 7501 (done / blocked / error)"] --> HW["harness_watcher.py"]
    C2["from_child 盲文 spinner (持续 &gt;=5s 后空闲)"] --> HW
    HW -->|"OnlyWhen.unfocused + 冷却 8s / 15s"| NM
    D["终端响铃 BEL"] --> BELL["on-bell.py"]
    BELL -->|"kitten @ ls 查失焦 + 冷却 10s"| OSA["osascript (on run argv)"]
    NM --> MAC["macOS 系统通知 (点击切回对应标签)"]
    OSA --> MAC
```

> [!note] 适用范围与系统权限
> 如果某个 TUI 在运行期间既不退出 shell，也不发送 OSC 9/99/7501、BEL 或标题 spinner，终端层面无法判断其任务是否结束，只能依赖该工具自身提供的 hook。此外，`watcher` 和 `command_on_bell` 仅对**新打开的窗口**生效；还需在 **系统设置 → 通知** 中允许 `kitty` 发送通知（若使用 `on-bell.py`，可能还需要为脚本编辑器授权）。

> [!example]- 展开查看：`harness_watcher.py` 与 `on-bell.py`
>
> ```python file="~/.config/kitty/harness_watcher.py"
> from __future__ import annotations
>
> import os
> import re
> import time
> from typing import Any
>
> # Braille patterns U+2801..U+28FF (excluding blank U+2800) used as working spinners
> _SPINNER_RE = re.compile(r'^[\u2801-\u28ff]+(?:\s|$)')
> _COMPACT_RULES: tuple[tuple[re.Pattern[str], str], ...] = (
>     (re.compile(r'^([\u2800-\u28ff✳✻✽]\s*)?Antigravity CLI\s*[·—-]\s*'), r'\1AGY · '),
>     (re.compile(r'^([\u2800-\u28ff✳✻✽]\s*)?(Claude Code|Claude CLI)\s*[·—-]\s*'), r'\1Claude · '),
>     (re.compile(r'^([\u2800-\u28ff✳✻✽]\s*)?(Codex CLI|OpenAI Codex)\s*[·—-]\s*'), r'\1Codex · '),
>     (re.compile(r'^([\u2800-\u28ff✳✻✽]\s*)?Gemini CLI\s*[·—-]\s*'), r'\1Gemini · '),
> )
>
> MIN_WORKING_SECONDS = 5.0
> STATUS_COOLDOWN_SECONDS = 8.0
> IDLE_COOLDOWN_SECONDS = 15.0
>
> _spinner_started_at: dict[int, float] = {}
> _last_program_states: dict[int, dict[str, str]] = {}
> _last_notified_at: dict[tuple[int, str], float] = {}
>
> _STATE_LABELS = {
>     'done': '任务已完成',
>     'blocked': '等待你的输入',
>     'error': '执行出错',
> }
>
>
> def compact_title(title: str) -> str:
>     text = (title or '').strip()
>     for pat, repl in _COMPACT_RULES:
>         updated = pat.sub(repl, text)
>         if updated != text:
>             return updated
>     return text
>
>
> def _is_spinner(title: str) -> bool:
>     return bool(_SPINNER_RE.match((title or '').lstrip()))
>
>
> def _window_id(window: Any) -> int | None:
>     wid = getattr(window, 'id', None)
>     return int(wid) if isinstance(wid, int) else None
>
>
> def _cwd_basename(window: Any) -> str:
>     try:
>         getter = getattr(window, 'cwd_of_child', None)
>         cwd = getter() if callable(getter) else ''
>         if cwd:
>             return os.path.basename(str(cwd).rstrip('/')) or '/'
>     except Exception:
>         pass
>     return ''
>
>
> def _notify(
>     boss: Any,
>     window: Any,
>     title: str,
>     body: str,
>     *,
>     kind: str,
>     cooldown: float,
>     urgency_name: str = 'Normal',
>     now: float | None = None,
> ) -> bool:
>     wid = _window_id(window)
>     if wid is None:
>         return False
>
>     ts = time.monotonic() if now is None else now
>     key = (wid, kind)
>     last = _last_notified_at.get(key)
>     if last is not None and (ts - last) < cooldown:
>         return False
>
>     nm = getattr(boss, 'notification_manager', None)
>     if nm is None:
>         return False
>
>     try:
>         from kitty.notifications import Action, OnlyWhen, Urgency
>
>         cmd = nm.create_notification_cmd()
>         cmd.title = (title or 'Kitty')[:120]
>         cmd.body = (body or '')[:300]
>         cmd.only_when = OnlyWhen.unfocused
>         cmd.urgency = getattr(Urgency, urgency_name, Urgency.Normal)
>         cmd.application_name = 'kitty-harness'
>         cmd.actions = frozenset((Action.focus,))
>         cmd.identifier = f'harness-{kind}-{wid}'
>
>         if nm.is_notification_allowed(cmd, wid):
>             nm.notify_with_command(cmd, wid)
>             _last_notified_at[key] = ts
>             return True
>     except Exception:
>         return False
>     return False
>
>
> def on_program_status_change(boss: Any, window: Any, data: dict[str, Any]) -> None:
>     wid = _window_id(window)
>     if wid is None:
>         return
>
>     records = data.get('program_status') or []
>     prev = _last_program_states.get(wid, {})
>     curr: dict[str, str] = {}
>
>     for rec in records:
>         if not isinstance(rec, dict):
>             continue
>         rid = str(rec.get('id') or 'default')
>         state = str(rec.get('state') or '').lower()
>         curr[rid] = state
>
>         if state in _STATE_LABELS and prev.get(rid) != state:
>             app = str(rec.get('app') or rec.get('title') or '').strip()
>             if not app:
>                 app = compact_title(str(getattr(window, 'title', '') or '')) or 'Harness'
>             msg = str(rec.get('msg') or '').strip()
>             if not msg:
>                 cwd_name = _cwd_basename(window)
>                 msg = f'{_STATE_LABELS[state]} · {cwd_name}' if cwd_name else _STATE_LABELS[state]
>             urgency = 'Critical' if state == 'error' else ('Normal' if state == 'blocked' else 'Low')
>             _notify(
>                 boss,
>                 window,
>                 f'{app} · {_STATE_LABELS[state]}',
>                 msg,
>                 kind=f'status-{state}',
>                 cooldown=STATUS_COOLDOWN_SECONDS,
>                 urgency_name=urgency,
>             )
>
>     _last_program_states[wid] = curr
>
>
> def on_title_change(boss: Any, window: Any, data: dict[str, Any]) -> None:
>     if not data.get('from_child'):
>         return
>
>     wid = _window_id(window)
>     if wid is None:
>         return
>
>     title = str(data.get('title') or '')
>     now = time.monotonic()
>
>     if _is_spinner(title):
>         _spinner_started_at.setdefault(wid, now)
>         return
>
>     started = _spinner_started_at.pop(wid, None)
>     if started is None or (now - started) < MIN_WORKING_SECONDS:
>         return
>
>     display = compact_title(title) or '后台任务'
>     cwd_name = _cwd_basename(window)
>     body = f'任务可能已完成或等待输入（{cwd_name}）' if cwd_name else '任务可能已完成或等待输入'
>     _notify(
>         boss,
>         window,
>         display,
>         body,
>         kind='idle',
>         cooldown=IDLE_COOLDOWN_SECONDS,
>         urgency_name='Normal',
>         now=now,
>     )
>
>
> def on_close(boss: Any, window: Any, data: dict[str, Any]) -> None:
>     wid = _window_id(window)
>     if wid is None:
>         return
>     _spinner_started_at.pop(wid, None)
>     _last_program_states.pop(wid, None)
>     stale_keys = [k for k in _last_notified_at if k[0] == wid]
>     for k in stale_keys:
>         _last_notified_at.pop(k, None)
> ```
>
> ```python file="~/.config/kitty/on-bell.py"
> #!/usr/bin/env python3
> from __future__ import annotations
>
> import json
> import os
> import shlex
> import shutil
> import subprocess
> import tempfile
> import time
> from pathlib import Path
>
> COOLDOWN_SECONDS = 10.0
>
>
> def compact_program_name(cmdline: str) -> str:
>     raw = (cmdline or '').strip()
>     if not raw:
>         return 'Kitty'
>     try:
>         parts = shlex.split(raw)
>     except ValueError:
>         parts = raw.split()
>     if not parts:
>         return 'Kitty'
>     return os.path.basename(parts[0]) or 'Kitty'
>
>
> def _state_file() -> Path:
>     return Path(tempfile.gettempdir()) / f'kitty-bell-{os.getuid()}.json'
>
>
> def should_throttle(window_id: str, now: float | None = None, cooldown: float = COOLDOWN_SECONDS) -> bool:
>     ts = time.time() if now is None else now
>     path = _state_file()
>     data: dict[str, float] = {}
>     try:
>         if path.exists():
>             loaded = json.loads(path.read_text(encoding='utf-8'))
>             if isinstance(loaded, dict):
>                 data = {str(k): float(v) for k, v in loaded.items() if isinstance(v, (int, float))}
>     except Exception:
>         data = {}
>
>     last = data.get(window_id)
>     if last is not None and (ts - last) < cooldown:
>         return True
>
>     data = {k: v for k, v in data.items() if (ts - v) < 3600.0}
>     data[window_id] = ts
>     try:
>         tmp = path.with_suffix('.tmp')
>         tmp.write_text(json.dumps(data), encoding='utf-8')
>         os.replace(tmp, path)
>     except Exception:
>         pass
>     return False
>
>
> def is_window_focused(window_id: str, listen_on: str) -> bool:
>     if not window_id or not listen_on:
>         return False
>     kitten = shutil.which('kitten') or '/opt/homebrew/bin/kitten'
>     if not os.path.exists(kitten):
>         return False
>     try:
>         proc = subprocess.run(
>             [kitten, '@', '--to', listen_on, 'ls', '--match', f'id:{window_id}'],
>             stdin=subprocess.DEVNULL,
>             stdout=subprocess.PIPE,
>             stderr=subprocess.DEVNULL,
>             text=True,
>             timeout=1.5,
>             check=False,
>         )
>         if proc.returncode != 0 or not proc.stdout.strip():
>             return False
>         os_windows = json.loads(proc.stdout)
>         for osw in os_windows if isinstance(os_windows, list) else []:
>             if not osw.get('is_focused'):
>                 continue
>             for tab in osw.get('tabs') or []:
>                 for win in tab.get('windows') or []:
>                     if str(win.get('id')) == str(window_id) and win.get('is_focused'):
>                         return True
>     except Exception:
>         return False
>     return False
>
>
> def send_macos_notification(title: str, body: str) -> bool:
>     osascript = shutil.which('osascript') or '/usr/bin/osascript'
>     if not os.path.exists(osascript):
>         return False
>     script_lines = [
>         'on run argv',
>         'display notification (item 2 of argv) with title (item 1 of argv)',
>         'end run',
>     ]
>     cmd = [osascript]
>     for line in script_lines:
>         cmd.extend(['-e', line])
>     cmd.extend(['--', title[:120], body[:300]])
>     try:
>         proc = subprocess.run(
>             cmd,
>             stdin=subprocess.DEVNULL,
>             stdout=subprocess.DEVNULL,
>             stderr=subprocess.DEVNULL,
>             timeout=3.0,
>             check=False,
>         )
>         return proc.returncode == 0
>     except Exception:
>         return False
>
>
> def main() -> int:
>     wid = os.environ.get('KITTY_WINDOW_ID', 'global')
>     listen_on = os.environ.get('KITTY_LISTEN_ON', '')
>     cmdline = os.environ.get('KITTY_CHILD_CMDLINE', '')
>
>     if is_window_focused(wid, listen_on):
>         return 0
>     if should_throttle(wid):
>         return 0
>
>     prog = compact_program_name(cmdline)
>     cwd_name = os.path.basename(os.getcwd().rstrip('/')) or '/'
>     send_macos_notification(f'{prog} · 需要关注', f'后台标签响铃（{cwd_name}）' if cwd_name else '后台标签响铃提醒')
>     return 0
>
>
> if __name__ == '__main__':
>     raise SystemExit(main())
> ```

### `socket-only` 远程控制、Dock 面板与 `open-actions.conf`

截图（`kitten @ screenshot`）、`on-bell.py` 的焦点检测以及脚本联动均依赖远程控制功能。但直接设置 `allow_remote_control yes` 会暴露 TTY 转义序列注入的攻击面。较安全的做法是仅允许通过本机 socket 访问，并按 PID 隔离：

```ini file="~/.config/kitty/kitty.conf"
allow_remote_control socket-only # [!code highlight]
listen_on            unix:/tmp/kitty-{kitty_pid} # [!code highlight]
```

布局方面启用 `splits,stack,tall,fat,grid` 全部五种，并为三种停靠面板（`os-window-dock`、`tab-dock`、`window-dock`）绑定快捷键，以便在临时浏览目录或查看日志末尾时不打乱主视图的分屏比例。

超链接点击规则写在 `~/.config/kitty/open-actions.conf` 中，共 6 条，按照“具体规则在前、兜底规则在后”的顺序排列：图片通过 `kitten icat --hold` 以浮层预览；目录在新标签页中打开；常见代码与配置文件以及兜底的 `text/*` 类型使用自适应主题的 `bat` 浮层打开；`ssh://` 链接通过 `kitten ssh` 打开；`http/https` 链接交由系统默认浏览器处理。

> [!example]- 展开查看：`open-actions.conf`
>
> ```ini file="~/.config/kitty/open-actions.conf"
> # 1. Images -> preview inline over the current window with icat
> protocol file
> mime image/*
> action launch --type=overlay --cwd=current /opt/homebrew/bin/kitten icat --hold -- ${FILE_PATH}
>
> # 2. Directories -> open in a new tab at that directory
> protocol file
> mime inode/directory
> action launch --type=tab --cwd=${FILE_PATH}
>
> # 3. Common source / config / doc files -> syntax-highlighted bat overlay
> protocol file
> ext md,txt,log,conf,toml,yaml,yml,json,jsonc,py,js,ts,tsx,jsx,mjs,cjs,rs,go,sh,zsh,bash,c,cc,cpp,h,hpp,java,kt,swift,css,scss,html,sql,xml,ini,csv,tsv,diff,patch
> action launch --type=overlay --title ${FILE} /opt/homebrew/bin/bat --theme-dark="gruvbox-dark" --theme-light="gruvbox-light" --paging=always -- ${FILE_PATH}
>
> # 4. Fallback for other text files -> bat overlay
> protocol file
> mime text/*
> action launch --type=overlay --title ${FILE} /opt/homebrew/bin/bat --theme-dark="gruvbox-dark" --theme-light="gruvbox-light" --paging=always -- ${FILE_PATH}
>
> # 5. SSH URLs -> open with kitten ssh in a new tab
> protocol ssh
> action launch --type=tab --title ${NETLOC} /opt/homebrew/bin/kitten ssh -- ${URL}
>
> # 6. HTTP/HTTPS URLs -> macOS default browser
> protocol http,https
> action launch --type=background /usr/bin/open -- ${URL}
> ```

下图同时展示了 `kitten diff` 的并排差异对比与底部的 `os-window-dock` 停靠面板。面板中的目录列表以四列 `eza` 图标网格显示，不占用上方的主阅读区域：

![Kittens 与 Dock 停靠面板实拍：上方运行 kitten diff 并排展示配置差异，底部为 os-window-dock 停靠面板以 eza 四列图标网格列出配置目录](../images/macos-kitty-terminal-customization-guide/kittens-and-dock.webp)

### 注意：`scrollback_pager` 不展开 `~`，且 GUI 启动时可能缺失 `PATH`

使用 `bat` + `less` 作为回滚分页器（保留 ANSI 颜色码，并支持通过 `INPUT_LINE_NUMBER` 跳转到指定行）时，直接写 `~/.config/kitty/pager.sh` 无法生效，因为 Kitty 内部仅用 `os.path.isabs` 判断是否为绝对路径，不会执行 `expanduser`。此外，从 `.app` 或 Spotlight 启动时，环境变量中通常不包含 `/opt/homebrew/bin`，直接调用 `bat` 会提示找不到命令。

较稳妥的写法是通过 `/bin/sh -c` 显式补全 `PATH` 并展开 `$HOME`，脚本内部也再次设置 `PATH`，同时利用 `bat` 原生支持的 `--theme-dark` / `--theme-light` 参数跟随系统外观：

```ini file="~/.config/kitty/kitty.conf"
scrollback_pager /bin/sh -c 'PATH="/opt/homebrew/bin:$PATH" exec "$HOME/.config/kitty/pager.sh" "$1"' _ INPUT_LINE_NUMBER
```

> [!example]- 展开查看：`~/.config/kitty/pager.sh`（需通过 `chmod +x` 赋予可执行权限）
>
> ```bash file="~/.config/kitty/pager.sh"
> #!/bin/sh
> # 自适应深浅外观的回滚分页器（bat + less），保留 ANSI 色码与 INPUT_LINE_NUMBER
> PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
>
> raw="${1:-0}"
> line="${raw#+}"
> case "$line" in
>     ''|*[!0-9]*) line=0 ;;
> esac
>
> if [ "$line" -gt 0 ]; then
>     less_cmd="less --chop-long-lines --RAW-CONTROL-CHARS +${line}"
> else
>     less_cmd="less --chop-long-lines --RAW-CONTROL-CHARS"
> fi
>
> if command -v bat >/dev/null 2>&1; then
>     exec bat \
>         --no-config \
>         --theme-dark="gruvbox-dark" \
>         --theme-light="gruvbox-light" \
>         --language="Plain Text" \
>         --style=numbers \
>         --decorations=always \
>         --color=always \
>         --wrap=never \
>         --paging=always \
>         --pager="$less_cmd"
> else
>     exec $less_cmd
> fi
> ```

## 第四步：Shell 工具联动与配置细节

- **`auto_reload_config` 接受浮点秒数**：在 Kitty 0.51.1 中填写 `yes` 会直接报错。该选项需要一个延迟秒数（如 `0.2`），以避免编辑器分段写入文件时反复重载配置。
- **区分复制快捷键**：`cmd+shift+c` 绑定 `copy_last_command_output`（仅复制上一条命令的输出），复制整个回滚历史则单独绑定到 `cmd+shift+y`，避免两项操作共用同一键位。`cmd+shift+i` 抓取 `path:line` 后直接调用系统自带的 `/usr/bin/vim +{line} {path}`，不依赖 `nvim`。
- **仅在 Kitty 中加载 `shell.zsh`**：在 `~/.zshrc` 中以 `[[ "$TERM" == "xterm-kitty" ]]` 为条件执行 `source ~/.config/kitty/shell.zsh`，不影响其他终端。`shell.zsh` 通过 `unset BAT_THEME` 配合 `BAT_THEME_DARK="gruvbox-dark"` / `BAT_THEME_LIGHT="gruvbox-light"`，并让 `fzf`、`zsh-autosuggestions`、`starship.toml` 和 `fastfetch.jsonc` 统一使用 ANSI 颜色索引，从而随 Kitty 的明暗切换同步变色。`fastfetch.jsonc` 通过别名 `ff` 调用，不会覆盖 `~/.config/fastfetch/` 中的配置。

> [!example]- 展开查看：`shell.zsh` 完整内容
>
> ```zsh file="~/.config/kitty/shell.zsh"
> # 仅在 Kitty 内由 ~/.zshrc 加载，跟随系统明暗自动切换暖色调 ANSI 配色
> export STARSHIP_CONFIG="$HOME/.config/kitty/starship.toml"
>
> # ── bat / fzf / zsh-autosuggestions（自适应 ANSI 索引）──
> unset BAT_THEME
> export BAT_THEME_DARK="gruvbox-dark"
> export BAT_THEME_LIGHT="gruvbox-light"
> export FZF_DEFAULT_OPTS="\
> --height=45% --layout=reverse --border=rounded --info=inline-right \
> --color=bg:-1,bg+:-1,fg:-1,fg+:-1:bold,hl:1,hl+:1,info:8,prompt:1,pointer:1,marker:2,spinner:1,header:8,border:8,gutter:-1"
> ZSH_AUTOSUGGEST_HIGHLIGHT_STYLE='fg=8'
>
> # ── eza 现代文件列表 ───────────────────────────────────
> if command -v eza >/dev/null 2>&1; then
>   alias ls='eza --icons=auto --group-directories-first'
>   alias ll='eza -l --icons=auto --git --group-directories-first'
>   alias la='eza -la --icons=auto --git --group-directories-first'
>   alias lt='eza --tree --level=2 --icons=auto --group-directories-first'
> fi
>
> # ── bat 辅助命令 ───────────────────────────────────────
> if command -v bat >/dev/null 2>&1; then
>   alias catp='bat --paging=never --style=plain'
>   bathelp() {
>     "$@" --help 2>&1 | bat --plain --language=help
>   }
>   batdiff() {
>     git diff --name-only --relative --diff-filter=d "$@" | xargs bat --diff
>   }
> fi
>
> # ── fastfetch（使用 Kitty 目录内的自适应 ANSI 配置）──
> if command -v fastfetch >/dev/null 2>&1; then
>   alias ff='fastfetch -c "$HOME/.config/kitty/fastfetch.jsonc"'
> fi
>
> # ── Kitty 内置 Kittens 快捷入口 ────────────────────────
> alias kssh='kitten ssh'
> alias icat='kitten icat'
> alias kdiff='kitten diff'
> alias kbroadcast='kitten broadcast'
> alias kunicode='kitten unicode_input'
> alias kdnd='kitten dnd'
> alias ktransfer='kitten transfer'
> alias khints='kitten hints'
>
> kshot() {
>   local out="${1:-$HOME/Desktop/kitty-$(date +%Y%m%d-%H%M%S).png}"
>   mkdir -p "$(dirname "$out")" && kitten @ screenshot "$out" && print -r -- "Saved screenshot: $out"
> }
>
> # ── TUI 生态优雅包装（未安装时给出友好提示，不覆盖真实命令）──
> _kitty_tui_wrap() {
>   local bin="$1" pkg="$2"
>   shift 2
>   if command -v "$bin" >/dev/null 2>&1; then
>     command "$bin" "$@"
>   else
>     print -u2 -- "[kitty] '$bin' 未安装。需要时可执行：brew install $pkg"
>     return 127
>   fi
> }
>
> kyazi()    { _kitty_tui_wrap yazi yazi "$@"; }
> klazygit() { _kitty_tui_wrap lazygit lazygit "$@"; }
> kbtop()    { _kitty_tui_wrap btop btop "$@"; }
> knvim()    { _kitty_tui_wrap nvim neovim "$@"; }
> ```

> [!example]- 展开查看：`starship.toml` 与 `fastfetch.jsonc`
>
> ```toml file="~/.config/kitty/starship.toml"
> # Kitty 专用单行提示符（Pure 风格）
> # 全部使用 ANSI 色名，随 Kitty dark/light-theme.auto.conf 实时切换。
> add_newline = false
> command_timeout = 500
> scan_timeout = 30
> format = "$hostname$directory$git_branch$git_state$git_status$python$cmd_duration$jobs$status$character"
>
> [hostname]
> ssh_only = true
> format = "[$hostname]($style) "
> style = "bold cyan"
>
> [directory]
> style = "bold blue"
> truncation_length = 3
> truncate_to_repo = false
> truncation_symbol = "…/"
> read_only = " 󰌾"
> read_only_style = "red"
>
> [git_branch]
> symbol = "󰘬 "
> style = "bright-black"
> format = "[$symbol$branch]($style) "
> truncation_length = 24
>
> [git_state]
> style = "yellow"
> format = "[$state( $progress_current/$progress_total)]($style) "
>
> [git_status]
> style = "bright-black"
> format = "([$all_status$ahead_behind]($style) )"
> conflicted = "=${count}"
> ahead = "⇡${count}"
> behind = "⇣${count}"
> diverged = "⇡${ahead_count}⇣${behind_count}"
> untracked = "?${count}"
> modified = "!${count}"
> staged = "+${count}"
> renamed = "»${count}"
> deleted = "✘${count}"
> stashed = ""
>
> [python]
> format = "[($virtualenv )]($style)"
> style = "cyan"
> detect_extensions = []
> detect_files = []
> detect_folders = []
>
> [cmd_duration]
> min_time = 3000
> format = "[$duration]($style) "
> style = "yellow"
>
> [jobs]
> symbol = "✦"
> style = "blue"
> format = "[$symbol$number]($style) "
>
> [status]
> disabled = false
> format = "[$status]($style) "
> style = "red"
>
> [character]
> success_symbol = "[❯](red)"
> error_symbol = "[❯](bold red)"
> vimcmd_symbol = "[❮](green)"
> ```
>
> ```jsonc file="~/.config/kitty/fastfetch.jsonc"
> {
>   "$schema": "https://github.com/fastfetch-cli/fastfetch/raw/dev/doc/json_schema.json",
>   "logo": {
>     "type": "small",
>     "padding": { "top": 1, "left": 2, "right": 3 },
>     "color": { "1": "red", "2": "yellow" }
>   },
>   "display": {
>     "separator": "  ",
>     "color": { "keys": "red", "title": "yellow" }
>   },
>   "modules": [
>     { "type": "title", "format": "{user-name-colored}@{host-name-colored}" },
>     { "type": "custom", "format": "\u001b[90m──────────────────────────\u001b[0m" },
>     { "type": "os", "key": "󰀵 OS", "keyColor": "red" },
>     { "type": "host", "key": "󰌢 Host", "keyColor": "yellow" },
>     { "type": "kernel", "key": "󰒋 Kernel", "keyColor": "cyan" },
>     { "type": "uptime", "key": "󰅐 Uptime", "keyColor": "green" },
>     { "type": "packages", "key": "󰏖 Pkgs", "keyColor": "yellow" },
>     { "type": "shell", "key": "󰆍 Shell", "keyColor": "red" },
>     { "type": "terminal", "key": "󰞷 Term", "keyColor": "magenta" },
>     { "type": "cpu", "key": "󰻠 CPU", "keyColor": "red" },
>     { "type": "memory", "key": "󰍛 Memory", "keyColor": "blue" },
>     { "type": "disk", "key": "󰋊 Disk", "keyColor": "cyan" },
>     "break",
>     { "type": "colors", "symbol": "circle" }
>   ]
> }
> ```

## 常用快捷键

主配置共定义 61 条 `map`，无重复绑定，同时保留了系统默认的 <kbd>Cmd</kbd>+<kbd>M</kbd> 和 <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>W</kbd>。

> [!example]- 展开查看：`~/.config/kitty/kitty.conf` 快捷键映射（61 条 `map`）
>
> ```ini file="~/.config/kitty/kitty.conf"
> # ── 快捷键（零重复绑定）───────────────────────────────
> # 标签与 OS 窗口
> map cmd+t                launch --type=tab --cwd=current
> map cmd+n                launch --type=os-window --cwd=current
> map cmd+w                close_window_with_confirmation ignore-shell
> map cmd+shift+left       previous_tab
> map cmd+shift+right      next_tab
> map cmd+shift+up         move_tab_backward
> map cmd+shift+down       move_tab_forward
> map cmd+shift+r          set_tab_title
> map cmd+alt+1            goto_tab 1
> map cmd+alt+2            goto_tab 2
> map cmd+alt+3            goto_tab 3
> map cmd+alt+4            goto_tab 4
> map cmd+alt+5            goto_tab 5
> map cmd+alt+6            goto_tab 6
> map cmd+alt+7            goto_tab 7
> map cmd+alt+8            goto_tab 8
> map cmd+alt+9            goto_tab 9
>
> # 分屏与布局
> map cmd+d                launch --location=vsplit --cwd=current
> map cmd+shift+d          launch --location=hsplit --cwd=current
> map cmd+[                previous_window
> map cmd+]                next_window
> map cmd+alt+left         neighboring_window left
> map cmd+alt+right        neighboring_window right
> map cmd+alt+up           neighboring_window up
> map cmd+alt+down         neighboring_window down
> map cmd+shift+alt+left   move_window left
> map cmd+shift+alt+right  move_window right
> map cmd+shift+alt+up     move_window up
> map cmd+shift+alt+down   move_window down
> map cmd+alt+r            layout_action rotate
> map cmd+r                start_resizing_window
> map cmd+shift+enter      toggle_layout stack
> map cmd+shift+l          next_layout
>
> # 停靠面板 Dock（Kitty 0.50 / 0.51）
> map cmd+shift+b          launch --type=os-window-dock --dock-edge=bottom --dock-size=25% --cwd=current
> map ctrl+shift+alt+t     launch --type=tab-dock --dock-edge=right --dock-size=32% --cwd=current
> map ctrl+shift+alt+w     launch --type=window-dock --dock-edge=bottom --dock-size=10 --cwd=current
>
> # 动态透明度调节
> map cmd+ctrl+o           set_background_opacity +0.04
> map cmd+ctrl+shift+o     set_background_opacity -0.04
> map cmd+ctrl+0           set_background_opacity 0.92
> map cmd+ctrl+1           set_background_opacity 1.0
>
> # 命令导航、回滚与剪贴板（已修复旧版 cmd+shift+c 冲突）
> map cmd+up               scroll_to_prompt -1
> map cmd+down             scroll_to_prompt 1
> map cmd+f                search_scrollback
> map cmd+shift+g          show_last_command_output
> map cmd+shift+a          copy_selection_or_last_command_output
> map cmd+shift+c          copy_last_command_output
> map cmd+shift+y          launch --type=background --stdin-source=@screen_scrollback /usr/bin/pbcopy
>
> # Hints、Kittens 与命令面板
> map cmd+shift+u          kitten hints --type=url
> map cmd+shift+p          kitten hints --type=path --program -
> map cmd+shift+h          kitten hints --type=hash --program -
> map cmd+shift+i          kitten hints --type=linenum --linenum-action=tab /usr/bin/vim +{line} {path}
> map ctrl+shift+u         kitten unicode_input
> map cmd+shift+k          command_palette
> map cmd+shift+o          kitten broadcast --match-tab state:focused
> map cmd+alt+s            launch --type=background /bin/sh -c 'mkdir -p "$HOME/Desktop" && /opt/homebrew/bin/kitten @ screenshot "$HOME/Desktop/kitty-$(date +%Y%m%d-%H%M%S).png"'
>
> # 会话管理（Cmd+Shift+S 前导键）
> map cmd+shift+s>s        save_as_session --use-foreground-process --base-dir ~/.config/kitty/sessions
> map cmd+shift+s>g        goto_session ~/.config/kitty/sessions
> map cmd+shift+s>/        goto_session
> map cmd+shift+s>-        goto_session -1
> map cmd+shift+s>d        goto_session ~/.config/kitty/sessions/default.kitty-session
> map cmd+shift+s>w        goto_session ~/.config/kitty/sessions/dev.kitty-session
> ```

### 1. 窗口、系统与透明度控制

| 按键 | 作用 | 说明 |
| :--- | :--- | :--- |
| <kbd>Cmd</kbd>+<kbd>N</kbd> | 新建 OS 窗口 | 沿用当前工作目录 |
| <kbd>Cmd</kbd>+<kbd>W</kbd> | 关闭当前分屏 | 有前台任务时弹出确认 |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>W</kbd> | 关闭整个 OS 窗口 | Kitty 默认绑定 |
| <kbd>Cmd</kbd>+<kbd>M</kbd> | 最小化窗口 | Kitty 默认 `minimize_macos_window`，`titlebar-only` 下有效 |
| <kbd>Cmd</kbd>+<kbd>Ctrl</kbd>+<kbd>O</kbd> | 提高透明度 `+0.04` | 需开启 `dynamic_background_opacity yes` |
| <kbd>Cmd</kbd>+<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>O</kbd> | 降低透明度 `-0.04` | 实时调整毛玻璃透光程度 |
| <kbd>Cmd</kbd>+<kbd>Ctrl</kbd>+<kbd>0</kbd> | 恢复默认 `0.92` | 日常使用的默认值 |
| <kbd>Cmd</kbd>+<kbd>Ctrl</kbd>+<kbd>1</kbd> | 切换为不透明 `1.0` | 阅读长文档或校对颜色时使用 |
| <kbd>Ctrl</kbd>+<kbd>Cmd</kbd>+<kbd>,</kbd> | 手动重载配置 | 已默认启用 `auto_reload_config 0.2` |

### 2. 左侧垂直标签栏

| 按键 | 作用 | 说明 |
| :--- | :--- | :--- |
| <kbd>Cmd</kbd>+<kbd>T</kbd> | 新建标签 | 沿用当前工作目录 |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>←</kbd> / <kbd>→</kbd> | 上一个 / 下一个标签 | 在工作区之间切换 |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>↑</kbd> / <kbd>↓</kbd> | 上移 / 下移标签顺序 | 与左侧竖栏方向一致 |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> | 重命名当前标签 | 调用 `set_tab_title` 手动命名 |
| <kbd>Cmd</kbd>+<kbd>Opt</kbd>+<kbd>1</kbd> ~ <kbd>9</kbd> | 直达第 1~9 个标签 | 对应 `goto_tab 1..9` |

### 3. 分屏、布局与 Dock 停靠面板

| 按键 | 作用 | 说明 |
| :--- | :--- | :--- |
| <kbd>Cmd</kbd>+<kbd>D</kbd> | 左右垂直分屏 | `launch --location=vsplit --cwd=current` |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd> | 上下水平分屏 | `launch --location=hsplit --cwd=current` |
| <kbd>Cmd</kbd>+<kbd>[</kbd> / <kbd>]</kbd> | 上一个 / 下一个分屏 | 循环切换焦点 |
| <kbd>Cmd</kbd>+<kbd>Opt</kbd>+<kbd>←</kbd> / <kbd>→</kbd> / <kbd>↑</kbd> / <kbd>↓</kbd> | 按方向切换分屏 | `neighboring_window` |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>Opt</kbd>+<kbd>←</kbd> / <kbd>→</kbd> / <kbd>↑</kbd> / <kbd>↓</kbd> | 移动分屏位置 | `move_window` |
| <kbd>Cmd</kbd>+<kbd>Opt</kbd>+<kbd>R</kbd> | 旋转分屏布局 | `layout_action rotate` |
| <kbd>Cmd</kbd>+<kbd>R</kbd> | 调整分屏大小 | 进入 `start_resizing_window` 交互模式 |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>Enter</kbd> | 放大 / 还原当前分屏 | `toggle_layout stack`，标签图标显示 `󰊓` |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd> | 切换布局 | 循环 `splits` / `stack` / `tall` / `fat` / `grid` |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>B</kbd> | 全局底部 Dock 面板 | `os-window-dock`，`25%` 高度，跨标签可见 |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Opt</kbd>+<kbd>T</kbd> | 标签右侧 Dock 面板 | `tab-dock`，`32%` 宽度 |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Opt</kbd>+<kbd>W</kbd> | 当前分屏底部 Dock 面板 | `window-dock`，固定 `10` 行高 |

### 4. 命令导航、回滚搜索与剪贴板

| 按键 | 作用 | 说明 |
| :--- | :--- | :--- |
| <kbd>Cmd</kbd>+<kbd>↑</kbd> / <kbd>↓</kbd> | 上一条 / 下一条命令提示符 | 依赖 `shell_integration enabled` |
| <kbd>Cmd</kbd>+<kbd>F</kbd> | 搜索回滚历史 | `search_scrollback` |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>G</kbd> | 查看上一条命令输出 | 用 `pager.sh` 调 `bat` 与 `less` 打开 |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>A</kbd> | 复制选区或上一条输出 | 有选区时复制选区，否则复制上一条输出 |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>C</kbd> | 仅复制上一条命令输出 | `copy_last_command_output` |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>Y</kbd> | 复制全屏回滚历史 | 经 `@screen_scrollback` 管道送入 `pbcopy` |

### 5. Hints、Kittens、会话工作区与 `shell.zsh` 别名

| 按键 | 作用 | 说明 |
| :--- | :--- | :--- |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>U</kbd> | 抓取屏幕 URL 并打开 | `kitten hints --type=url` |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd> | 抓取文件路径回填命令行 | `kitten hints --type=path --program -` |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>H</kbd> | 抓取 Git hash 回填命令行 | `kitten hints --type=hash --program -` |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>I</kbd> | 抓取 `path:line` 打开 | 在新标签调用 `/usr/bin/vim +{line} {path}` |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>U</kbd> | Unicode 字符选择器 | `kitten unicode_input` |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>K</kbd> | 打开 Kitty 命令面板 | `command_palette` |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>O</kbd> | 广播输入到当前标签分屏 | `kitten broadcast --match-tab state:focused` |
| <kbd>Cmd</kbd>+<kbd>Opt</kbd>+<kbd>S</kbd> | 截图当前窗口到桌面 | `~/Desktop/kitty-YYYYMMDD-HHMMSS.png` |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> → <kbd>S</kbd> | 保存当前会话 | 写入 `~/.config/kitty/sessions/` |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> → <kbd>G</kbd> | 从目录列表选择会话 | `goto_session ~/.config/kitty/sessions` |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> → <kbd>/</kbd> | 在已知会话间切换 | `goto_session` |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> → <kbd>-</kbd> | 回到上一个会话 | `goto_session -1` |
| <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> → <kbd>D</kbd> / <kbd>W</kbd> | 打开预设模板 | `default.kitty-session` / `dev.kitty-session` |

`shell.zsh` 中定义的命令别名与可选 TUI 包装如下：

| 类别 | 命令 / 别名 | 作用 |
| :--- | :--- | :--- |
| 文件列表（`eza`） | `ls` / `ll` / `la` / `lt` | 带图标与 Git 状态的文件列表及 2 层目录树 |
| 查看与对比（`bat`） | `catp` / `bathelp <cmd>` / `batdiff` | 无分页纯文本、彩色 `--help`、Git 变更对比 |
| 系统信息 | `ff` | 用 `~/.config/kitty/fastfetch.jsonc` 运行 `fastfetch` |
| Kittens 快捷入口 | `kssh` / `icat` / `kdiff` / `kbroadcast` / `kunicode` / `kdnd` / `ktransfer` / `khints` / `kshot [路径]` | 直接调用对应内置 Kitten 与窗口截图 |
| 可选 TUI 包装 | `kyazi` / `klazygit` / `kbtop` / `knvim` | 已安装时直接启动，未安装时提示 `brew install` 并返回 `127` |
