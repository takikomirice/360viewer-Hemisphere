# Hemisphere の開発と試験

リポジトリの直下で作業する。動作確認に使った環境は Node.js 24 と Playwright の Chromium。初回は `npm ci` を実行する。Chromium がなければ `npx playwright install chromium` で用意する。

## 編集するファイル

| 変更箇所 | 編集する原本 | GAS へ渡すファイル |
|---|---|---|
| サーバー本体・編集権限・初期設定・スポット保存 | `src/server/main.js`、`access.js`、`setup.js`、`hotspots.js` | `Code.js` |
| ツアー表示・編集の状態と操作 | `src/client/app.html`、`src/client/edit.js` | `app.html` |
| ページ構造とスタイル | `index.html`、`styles.html` | 左記と同じ |
| マニフェストと配信診断 | `appsscript.json`、`delivery-lab.html`、`progressive-client.html` | 左記と同じ |

`npm run build:app` は `scripts/build-app.js` の順序に従い、原本の `// @include` と `// @section` を展開する。音声コードは `scripts/sync-audio-vendor.js` が固定バージョンの依存から生成する。直下の `Code.js` と `app.html` は生成物なので、必ず原本を直し、再生成した差分も同じ変更に含める。配布対象は表の7本だけ。ローカルでの検証は GAS に送信しない。

## 変更時の確認

```sh
npm run build:app
npm run check
npm run validate
git diff --check
```

`check` は生成物の一致、音声ライブラリとライセンス、サーバーと HTML 内の JavaScript の構文、Node 試験を順に調べる。`validate` は同じ確認に続けてブラウザ試験を実行する。クリーンなチェックアウトでの再現確認は、生成漏れを隠さないように `npm ci` の直後に `npm run validate` を実行する。

1ファイルだけを調べるときは対象を直接指定する。

```sh
node --test tests/build-app.test.js
npx playwright test tests/browser/harness-port.spec.js
```

## 別の作業ツリーと並行する場合

各ターミナルに異なる空きポートを割り当てる。既定は4173。テストがサーバーを起動・終了するため、同じポートで `npm run preview:ui` を起動しない。PowerShell の例では、別のターミナルでは4392を使う。

```powershell
$env:UI_HARNESS_PORT = '4391'
npx playwright test tests/browser/harness-port.spec.js tests/browser/google-progressive.spec.js
Remove-Item Env:UI_HARNESS_PORT
```

既定以外のポートの試験結果と HTML レポートは `output/playwright/<ポート番号>/` に出力する。診断画像の撮影は既存の固定ディレクトリを使うので、作業ツリーを分ける。通常はスキップする撮影用の試験は `UI_CAPTURE_PHASE=before` で `--grep "before diagnostics"`、`UI_CAPTURE_PHASE=after` で `--grep "after screenshots"` を指定し、`tests/browser/responsive-layout.spec.js` を個別に実行する。

実画像の試験では Pannellum 2.5.6 の JS と CSS を照合する。手元にファイルがなければ試験中に CDN から取得する。オフラインで試す場合は、接続できる間に `scripts/progressive-images/prepare-browser-test.ps1` を実行しておく。
