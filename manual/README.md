# SETOLIA ユーザーマニュアル

`manual.md` から PDF(A4)を作ります。CI の Windows ビルドで作られ、配布用の `SETOLIA-x.y.z.zip` に `SETOLIA-manual-x.y.z.pdf` として同梱されます。

| ファイル | 内容 |
| --- | --- |
| `manual.md` | 原稿(Markdown)。`{{version}}` は `buildspec.json` のバージョンに置き換わる |
| `style.css` | PDF のデザイン |
| `images/` | 画像。`capture/capture.py` で撮影したものだけを置く |
| `build.mjs` | 原稿から PDF を作る |
| `capture/` | 画像を撮影するスクリプト |

## 文章を直す

`manual.md` を編集します。Windows 専用の画面(インストーラー、エクスプローラー、Stream Deck のアプリなど)は、画像を使わず文章で説明します。

PDF を確認する場合(Chrome が必要):

```bash
cd manual && npm ci && node build.mjs
```

`dist/` に PDF とプレビュー用の HTML ができます。

## 画像を撮り直す

UI を変更したときは、Linux(WSL)で撮影スクリプトを実行します。仮想ディスプレイで OBS を起動し、ビルドしたプラグインを読み込んで操作・撮影・切り抜き・赤枠付けまで行い、`images/` を上書きします。普段の OBS の設定には触れません。

必要なもの:`obs-studio`、`xvfb`、`xdotool`、`imagemagick`、`ffmpeg`、`fonts-noto-cjk`、Google Chrome、Node.js、`ubuntu-x86_64` プリセットでビルドしたプラグイン。

```bash
cd manual && npm ci && cd ..
```

```bash
python3 manual/capture/capture.py
```

座標は OBS 32.1 の日本語 UI(1920×1080)に合わせています。撮影結果がずれたときは `--keep` を付けて実行し、作業フォルダの画面全体のスクリーンショットを見て、`capture.py` 冒頭の座標を調整してください。
