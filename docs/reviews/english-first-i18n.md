# Hemisphere 英語標準化の検証記録

## 開始条件と範囲

2027-01-01、grampus の `takikomirice/feat-streamline-360-tour` で開始。開始時の HEAD と `git ls-remote` で得た origin の同ブランチはともに `4203ebd7d4522484f73b0029d1e7760d4a24753e`。このコミットで[前計画](../superpowers/plans/2027-01-01-hemisphere-members-classroom.md)の工程Zのプッシュ完了を記録している。[前計画の検証記録](members-classroom.md)の二者最終監査対象 `667eed9` からの変更は文書4本のみ。英語化計画は全項目未着手で、履歴、作業ツリー、Orca の担当状況に重複なし。予約 run 62 の開始後に対象予約だけを無効化して再取得し、`enabled = false` を確認した。

前計画のA・C・H・Tの実環境項目は引き続き未確認。同一の学校デプロイでの本人判定、実アカウントでの停止と保存の競合、Classroom の承認とクラスの範囲、旧デプロイ停止と旧URL・旧トークン双方での保存拒否をローカル試験からは判定しない。学校の回線・同時利用、スマホ実機とカメラでのQR読取も未確認。学校導入、実移行、本番切替を承認する記録ではない。

## 工程0

主担当は Orca の Codex セッション（起動設定 `gpt-6.3-astra`、`xhigh`）。[表示・保存の一覧](../localization/coverage.md)に権限ごとの出力、代表ID、変数、担当原本と除外範囲を記載。生成物と原本の一致、一覧の関数94件、代表ID 115件、拒否コード9件、空文字だけの CSS content 6箇所を照合。言語変更を理由に、データ形式や既存のテストが保証する動作を変更しない。

### 変更前の回帰試験

`npm ci` 後、`node --test "tests/*.test.js"` は638件成功。音声の `npm run vendor:check` と生成物照合も成功。`npm run test:browser` は4400番で671件成功（17.7分）。通常除外の撮影10件も4402番で `UI_CAPTURE_PHASE` を before と after に分けて実行し、各5件成功した。既存試験の失敗なし。npm の依存関係検査では中・高各1件の警告があった。英語化に伴う依存更新は行っていない。

### 操作可能になるまでの測定条件

Windows、Node.js 24.22.1、Playwright の Chromium 149.0.7827.55 を使用。ローカルの `tests/browser/harness-server.js` をポート4401で起動。1つのブラウザで毎回新しいコンテキストを使い、1280 × 800、ja-JP、保存値なし、同じ架空のツアーを5回開いた。画像・ビューアの遅延は各20ミリ秒。学校回線や実デプロイの速度を表すものではない。

```text
/?mode=public&sceneType=360&storageMode=folder&delivery=direct&imageDelay=20&viewerDelay=20
```

- 初期HTMLはメイン応答の本文バイト数。モックを含み、別取得する音声ベンダーを含まない。ファイルを合計した値と区別する。
- 初期化前に MutationObserver を設置し、`#loading.hidden` になり `#scene-list-toggle` が有効でレイアウト上に現れた最初の `performance.now()` を採用。`body.dataset.harnessReady` が true になった後、写真取得、GAS 呼出、ビューア生成と例外の記録を取得した。
- 開始版の5回は 223.6、214.7、188.0、182.7、189.3 ミリ秒。中央値 **189.3 ミリ秒**。全回とも **685,338 バイト**、写真1件、RPC 2件（getConfig、loadHotspots）、ビューア生成1回、例外0件。通常の回帰試験を同時に実行中の参考値。性能の判定には工程Kで条件をそろえて開始版も測り直す。

## 辞書生成と配布検査

工程0の de76453 から別々の子で並列実行。Orca の起動設定と実行時モデルはともに Codex GPT-6.3 Astra。

- C（high、9e369e2）は仮パックと合成コピーで、英語版への残置、日本語版での欠落・不一致、7本の欠落、誤った引数を検査。変更前は4件を見逃し、許可リストでも1件失敗した。変更後の Node 643件と主担当の関連16件が成功。
- A（high、5211310）は日英各14件の初期辞書、公式辞書と任意パックで共有する検査、生成手順を実装。新設の辞書25件・既存組立の変更2件で失敗を確認後、担当の Node 663件、主担当の辞書・組立28件が成功。
- 主担当が再生成して A・C の統合で npm run check の668件成功。2回の生成が一致し、音声・配信コードの差分なし。clasp status は8本のみ。新しいコピーで7本と8本の照合に成功。Windows で npm.ps1 が区切りを取り除いた際は --pack=none が渡らず Ja.js 欠落と判定された。npm.cmd run verify:gas -- <dir> --pack=none と --pack=ja で各引数が届くことを確認した。
