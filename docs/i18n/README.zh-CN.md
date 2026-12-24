<div align="center">

<img src="../img/logo.png" width="96" alt="Patch，bugpatch 的瓢虫吉祥物">

# bugpatch

**一个小小的无尽飞行游戏：在编程智能体忙碌的几分钟里玩，或在 token 用完的几小时里玩。**

[English](../../README.md) · [Español](README.es.md) · **简体中文** · [हिन्दी](README.hi.md) · [日本語](README.ja.md)

</div>

> 这是翻译摘要。完整且最新的内容请看[英文 README](../../README.md)。

你的智能体（Claude Code、Codex、Antigravity、Aider、OpenCode……）的真实工作会让一座像素花园生长：每个提示种下一颗种子，编辑为它浇水，测试通过带来阳光，提交让它开花。等待时，你可以操控蜻蜓、蜂鸟或蝙蝠飞过这座花园。智能体完成任务或需要你时，游戏会暂停并提醒你。达到用量上限时，夜幕降临，并倒计时到黎明（token 恢复的时刻）。

它可以在终端里运行（任何终端，包括 SSH 和 tmux），也可以在浏览器里运行。零依赖、只有一次小小的联网（每天最多一次检查是否有新版本，可用 `bugpatch config updateCheck off` 关闭），并且只会*读取*智能体的日志。

## 安装

需要 Node.js 18 或更高版本。

```sh
npx bugpatch          # 直接试玩，不安装
npm i -g bugpatch     # 安装
bugpatch setup        # 建议所有智能体都运行（bugpatch 首次运行时会询问）：hooks、状态栏和快捷键
```

## 使用

```sh
bugpatch              # 花园
bugpatch play         # 直接开始一局（--daily：每日挑战）
bugpatch web          # 在浏览器中玩
bugpatch pane         # 在智能体旁边的分屏中打开（tmux / Zellij）
bugpatch help         # 所有命令
```

**按键：** 方向键 / WASD / hjkl 飞行 · 空格：技能 · `p` 暂停 · `m` 音效 · `M` 音乐 · `q` 退出。

移除 hooks：`bugpatch hooks remove`（按原样恢复你的文件）。

许可证：Apache-2.0。
