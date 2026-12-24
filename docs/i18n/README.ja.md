<div align="center">

<img src="../img/logo.png" width="96" alt="bugpatch のてんとう虫、Patch">

# bugpatch

**コーディングエージェントが作業している数分間や、トークンが切れた数時間に遊べる、小さなエンドレス飛行ゲーム。**

[English](../../README.md) · [Español](README.es.md) · [简体中文](README.zh-CN.md) · [हिन्दी](README.hi.md) · **日本語**

</div>

> これは翻訳した概要です。完全で最新の内容は[英語の README](../../README.md) を見てください。

エージェント（Claude Code、Codex、Antigravity、Aider、OpenCode など）の実際の作業が、ピクセルの庭を育てます。プロンプトは種をまき、編集は水をやり、テストが通ると日が差し、コミットで花が咲きます。待っている間は、トンボ・ハチドリ・コウモリでその庭の上を飛びましょう。エージェントが作業を終えたり、あなたの入力が必要になったりすると、ゲームは一時停止して知らせます。利用上限に達すると夜になり、夜明け（トークンが戻る時刻）までのカウントダウンが始まります。

ターミナル（どのターミナルでも、SSH や tmux でも）またはブラウザで動きます。依存関係なし、ネットワーク通信は 1 日 1 回の新バージョン確認だけ（`bugpatch config updateCheck off` で無効化）、エージェントのログは*読むだけ*です。

## インストール

Node.js 18 以降が必要です。

```sh
npx bugpatch          # インストールせずに試す
npm i -g bugpatch     # インストール
bugpatch setup        # すべてのエージェントに推奨（初回起動時に bugpatch が提案）：フック、ステータスライン、キー
```

## 使い方

```sh
bugpatch              # 庭
bugpatch play         # すぐにプレイ（--daily：今日のデイリーラン）
bugpatch web          # ブラウザで遊ぶ
bugpatch pane         # エージェントの隣のペインで開く（tmux / Zellij）
bugpatch help         # すべてのコマンド
```

**キー：** 矢印 / WASD / hjkl で飛ぶ · スペース：アビリティ · `p` 一時停止 · `m` 効果音 · `M` 音楽 · `q` 終了。

フックを外す：`bugpatch hooks remove`（ファイルを元どおりに戻します）。

ライセンス：Apache-2.0。
