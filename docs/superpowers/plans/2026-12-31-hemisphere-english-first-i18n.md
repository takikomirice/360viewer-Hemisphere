# Hemisphere 英語標準化と日本語パックの実装計画

> **実行担当へ**　`superpowers:executing-plans` と Orca の `orchestration` を使用する。独立作業は下表の開始条件がそろい次第、並列で実装する。主担当がこの計画書のチェックを検証の都度更新し、根拠を記録する。2026-12-31 作成時点では全工程未着手。

**目標**　英語だけでツアーを設置・閲覧・編集でき、`Ja.js` を1本加えれば日本語も選べるようにする。写真の説明、音声、クイズなど作者の作品は入力したまま残す。GitHub の About と `README.md` は英語で案内し、`README.ja.md` からも同じ手順をたどれるようにする。

**構成**　英語を本体に組み込み、任意の日本語パックをGAS側で検証する。初期HTMLに必要な辞書だけを同梱し、以後は画面の文言だけを切り替える。Webとスプレッドシートの言語設定は別々に保存する。

**技術**　Google Apps Script、HTML Service、既存のJavaScriptとCSS、Pannellum、Node.js、Playwright。外部翻訳API、追加ライブラリ、辞書取得用の通信は不要。

**参考にした Drop the Pin の資料**

- [元の実装計画](https://github.com/takikomirice/Drop_the_Pin/blob/78953e3e8e1c9c6029fa84f67216080a1cef516d/docs/superpowers/plans/2026-12-28-english-first-i18n.md)から、辞書・保存値・配布の並列準備と、統合後の独立監査を採用する。
- [配布と翻訳の手引き](https://github.com/takikomirice/Drop_the_Pin/blob/dd0417e49394afe3af71b21f38e816c6514cde5f/docs/localization/README.md)、[サーバー](https://github.com/takikomirice/Drop_the_Pin/blob/dd0417e49394afe3af71b21f38e816c6514cde5f/src/server/i18n.js)、[クライアント](https://github.com/takikomirice/Drop_the_Pin/blob/dd0417e49394afe3af71b21f38e816c6514cde5f/src/client/i18n.js)に合わせ、英語既定、任意の追加言語、表示単位の辞書、変数・件数表現を採用する。
- [検証記録](https://github.com/takikomirice/Drop_the_Pin/blob/dd0417e49394afe3af71b21f38e816c6514cde5f/docs/reviews/english-first-i18n.md)を参考に、確認ダイアログの対象取り違えと翻訳漏れを回帰試験に含める。

## 利用時の仕様案

| 場所 | 初期状態と操作 | 保持するもの |
|---|---|---|
| 閲覧・共有・埋め込み | 初回は端末言語にかかわらず英語。有効なパックがあれば「その他」に地球アイコンと `English / 日本語` を表示。英語だけのときは切替項目を出さない | 位置・向き・ズーム、2Dの表示領域、写真順、開いた解説、クイズ回答、再生位置 |
| 編集・プレビュー | 閲覧と同じ切替を使う。狭い画面でも常設バーの幅を増やさない。開いているフォームとメニューを翻訳 | 編集対象ID、入力・選択、フォーカス、添付、位置調整、録音・トリミング範囲、保存中の状態 |
| スプレッドシート | `onOpen` で個人設定を読み、設定メニュー、確認、警告、取込結果を表示。言語変更時はメニューを再構築 | 他のユーザーの言語、共有シート上の既存データ、名簿と編集範囲、取込済み状態 |

Webは `hemisphere.language` に `en` または `ja` だけを保存。埋め込みで `localStorage` の読み書きに失敗してもそのページ内では切り替える。GASメニューは `PropertiesService.getUserProperties()` を使う。保存値が未知、パックが未設置・不正なら英語で起動する。URL、QR、共有設定、写真キャッシュに言語を混ぜない。

**翻訳の範囲**　操作名、ヒント、初期表示、読み上げ名、日付や件数、動的な進捗・エラー、GASの設置案内まで対象。作者のツアー名、場所名、ラベル、解説、問題・選択肢・正解、外部リンク、写真・録音・ファイル名は自動翻訳しない。内部検証用 `delivery-lab.html`、モック、外部ライブラリのソースは対象外。利用者に見えるライブラリ文言は既存の設定口から渡す。

**シート互換性**　新規の `config`、`info`、一括入力用シートには英語見出しと英語の標準説明を使う。既存の日本語見出し、列順、設定キー、シート名（`シート1` を含む）は維持する。既存データの一括英訳・自動移行は行わない。共有の見出しやセル内容は個人の言語変更に連動させない。既存の日本語セットアップを再実行しても英語版へ置き換わらないことを試験する。

## 並列実行と担当

[全面ツアーと編集パネルの計画](2026-12-31-hemisphere-tour-editor.md) → [開発環境の整理・編集権限・Classroom連携](2027-01-01-hemisphere-members-classroom.md) → 本計画の順に統合する。以降の `Code.js` と `app.html` は配布先を示す。実際の変更は `docs/DEVELOPMENT.md` に沿って `src/server/` と `src/client/` の対応する原本に入れ、`npm run build:app` で生成する。

主担当は **Codex GPT-6.3 Astra `xhigh`**。表の実装・試験担当はすべて Codex GPT-6.3 Astra。各行に担当の種類、推論強度と完了条件を示す。独立した監査は読み取り専用の Orca ワーカーに任せる。

| 工程 | 開始条件 | 担当・強度 | 範囲と完了条件 |
|---|---|---|---|
| 0 | 開始時 | 主担当 `xhigh` | 文言・保存契約・基準値・担当境界を固定 |
| A | 0 後、B・C と並列 | Orca `high` | 辞書生成・静的検査が正常例と異常例で合格 |
| B | 0 後、A・C と並列 | Orca `xhigh` | 認証とシート処理が表示言語に依存しない |
| C | 0 後、A・B と並列 | Orca `high` | 7本と8本の配布をオフラインで区別 |
| I | A・B・C 後 | 主担当 `xhigh` | GAS注入・Web切替・ブラウザ試験環境が接続 |
| D | I 後、E・F・G と並列 | Orca `high` | 閲覧、共有、写真一覧、解説、クイズを両言語で操作可能 |
| E | I 後、D・F・G と並列 | Orca `xhigh` | 編集、プレビュー、メディアで入力・再生・保存を維持 |
| F | I 後、D・E・G と並列 | Orca `high` | GASメニュー、設置、取込、エラーの訳と個人設定を検証 |
| G | I 後、D・E・F と並列 | Orca `high` | 未登録文言と未翻訳属性の検出、両言語の共通試験を用意 |
| J | D・E・F・G 後 | 主担当 `xhigh` | 最終辞書を再生成し、画面横断の不整合を解消 |
| K | J 後、L1・L2 と並列 | Orca `high` | 全回帰と性能比較。README変更後の再検証は L3 で実施 |
| L1 | J 後、K・L2 と並列 | Orca `high` | 日英READMEの再構成、関連テスト・導入手順の更新、About 英文案を担当 |
| L2 | J 後、K・L1 と並列 | Orca `medium` | 同一のツアーで日英の実画面を撮影し、画像と撮影条件を提出 |
| L3 | K・L1・L2 後 | 主担当 `high` | 両言語の画像・リンク・手順を統合検証し、監査対象を確定 |
| R1・R2 | L3 後、同じ確定SHAで並列 | Gemini 4 Neon `xhigh`、Claude Code Opus 5.6 `xhigh` | R1 は操作・表示・負荷、R2 は権限・データ・配布を独立監査 |
| Z | R1・R2 後 | 主担当 `xhigh`、再監査は各監査担当と同強度 | 指摘の修正・再検証、GitHub About への反映と確認 |

- 各並列組は同じ開始SHAを指すブランチを `--worktree new-child --base-branch <branch>` に明示し、別の作業ツリーで進める。最大4ワーカー。空き枠があれば待ち合わせ不要の作業から開始。担当者は自分の範囲の差分、試験結果、コミットを返し、主担当だけが統合、計画更新、プッシュを行う。
- 実装は `gpt-6.3-astra`、R1 は `antigravity` の `gemini-4-neon`。R2 は `claude` で Opus 5.6 の選択可否と実効強度を開始時に確認。選べない場合は別の Gemini 4 Neon `xhigh` ワーカーに割り当てる。両方とも使えない場合は監査未完了と記録する。担当変更時は理由・実際のモデル・強度を残す。
- `src/server/` と `src/client/` は原本単位、`index.html` と `styles.html` は画面単位に所有範囲を決める。共通部品・競合の解消は主担当。D〜G は自分の辞書原本だけを変更し、試験用の生成結果をコミットしない。J で一度だけ統合生成する。I で共通操作名、エラーID、試験用の言語指定方法を確定し、D〜G が互いの未統合コードに依存しないようにする。G の全画面検査は J で合否を判定する。並列試験では `UI_HARNESS_PORT` を作業ツリーごとに変える。

## 実装手順

各工程で、先に失敗を確認する試験を追加し、必要な変更だけを入れて再実行する。既存機能を固定する試験は変更前にも通す。工程ごとに差分を確認してコミットし、主担当は合格を確認したチェックだけを埋める。以下の新規コマンドとファイルは実装時に追加する。

### 0　基準と契約を固定

- [x] `Code.js`、`index.html`、`app.html`、`styles.html` と `tests/browser/harness-server.js` を棚卸しする。`docs/localization/coverage.md` に表示箇所、辞書ID、変数、出力先、保存値かどうか、担当関数を記録する。日本語比較、英語直書き、CSSの `content`、動的な属性も拾う。
- [x] `npm ci` 後に `node --test "tests/*.test.js"`、`npm run vendor:check`、`npm run test:browser` を実行。既存の失敗と環境依存を記録する。固定の架空ツアーで変更前のHTMLサイズ、起動時間、写真取得数、GAS呼出数を記録する。
- [x] 基準SHA、閲覧と編集の権限表、ID一覧、言語切替の入口、各担当の編集範囲を共有する。翻訳を理由に既存データやテストの期待動作を変えない。

### A　英語原本と任意パックの生成

- [x] `tests/i18n-catalog.test.js` を新設。`node --test tests/i18n-catalog.test.js` で重複ID、未知ID、空訳、閉じ忘れ、変数名・出現回数の不一致、片方だけの複数形、公式日本語の欠落を拒否する試験を先に作る。
- [x] `src/i18n/{common,view,edit,server}.{en,ja}.json` を機能別の `[id, text]` の配列にする。例は次のとおり。`server` はシート側だけで使う。Webに返すエラーの表示名は利用可能な画面側に置く。

```json
[
  ["common.cancel", "Cancel"],
  ["view.sceneCount", {"one":"{count} scene","other":"{count} scenes"}]
]
```

```json
[
  ["common.cancel", "キャンセル"],
  ["view.sceneCount", {"one":"{count}件","other":"{count}件"}]
]
```

- [x] `scripts/sync-i18n.js` と `package.json` に `npm run i18n:sync` と `npm run i18n:check`（`--check`）を追加。`scripts/build-app.js` から英語辞書を `Code.js` へ組み込み、直下の `Ja.js` に非公開関数 `hemisphereLanguagePack_()` を生成する。戻り値は `{language:'ja', label:'日本語', messages:[[id,text], ...]}`。`.gitattributes` で生成対象をLFに固定する。
- [x] A の作業ツリーで連続生成して差分ゼロ、手編集した生成物は検査失敗、`node --check Ja.js` は成功と確認する。音声ベンダーと画像配信コードの生成領域には触れない。

### B　表示から独立した認証とシート処理

- [x] `tests/edit-token.test.js` と `tests/hotspot-edit-session.test.js` で、言語切替・翌日の再訪でも登録は有効、本人変更・停止・通信断・書込後の失敗で自動再送0回を確認する。
- [x] `src/server/access.js` の `IDENTITY_UNAVAILABLE`、`ACCOUNT_CHANGED`、`EDIT_FORBIDDEN`、`OWNER_ONLY`、`CLASSROOM_UNAVAILABLE`、`ROSTER_CHANGED` を対応する表示箇所で翻訳する。言語切替で権限判定や選択中の名簿を変更しない。共有キー・6時間の期限・再発行処理は導入しない。
- [x] `tests/sheet-foundation.test.js` と新規 `tests/i18n-sheets.test.js` で旧日本語、英語新規、旧列数、未知の列順、取込済みと未処理の混在を用意する。`node --test tests/edit-token.test.js tests/hotspot-edit-session.test.js tests/sheet-foundation.test.js tests/i18n-sheets.test.js` を実行する。
- [x] `Code.js` の `CONFIG_HEADERS`、`INFO_HEADERS`、`STUDENT_SHEET_HEADERS` に対応する英日列定義を用意する。`hasReadableInfoSheetSchema_`、`migrateSheetIfNeeded_`、`ensureStudentSheetHeaders_` と各再出力箇所で既知の形式と列数を判定し、既存形式を保持。未知の並びで上書きしない。従来の列追加処理と翻訳を切り離す。
- [x] `importDataFromStudentSheet_` ではH列の `済` と `done` を同じ完了状態として読む。新規英語シートは `done`、従来のシートは `済` を書く。2回目の取込で追加0件、既存ID・添付・完了セルに差分なしを確認する。

### C　配布ファイルを検証

- [x] 新規 `tests/verify-gas-source.test.js` で一時ディレクトリを使い、`node --test tests/verify-gas-source.test.js` を実行する。英語版に残った日本語パック、日本語版の欠落・内容違い、既存7本のいずれかの欠落を失敗にする。
- [x] `scripts/verify-gas-source.js` に `--pack=none` と `--pack=ja` を追加。対象は `Code.js`、`index.html`、`styles.html`、`app.html`、`appsscript.json`、`delivery-lab.html`、`progressive-client.html` と、指定時の `Ja.js`。引数省略時は参照側のパック有無を基準にし、旧7本の参照元も試験する。
- [x] `.claspignore` の実際の配布対象をローカルで確認。辞書原本、生成スクリプト、試験、モックが混入する場合だけ除外規則を直す。実プロジェクトに送信せず、7本・8本の両方を照合する。C では仮のパックを使い、L で生成された実物を検証する。UI刷新単独での7本構成は変えない。

### I　共通処理を接続

- [x] 新規 `tests/i18n-server.test.js` と `tests/i18n-client.test.js` に、パックなし・一部欠落・重複・例外、保存拒否、無効な編集URL、`</script>` と `$&` を含む訳、同一変数の反復を用意。`node --test tests/i18n-server.test.js tests/i18n-client.test.js` で失敗を確認する。
- [x] `Code.js` に `getMessages_(scope, language)` と `getI18nJson_(scope)` を追加。英語原本のIDで絞り、`typeof hemisphereLanguagePack_ === 'function'` のときだけ読む。独自パックの欠落はそのIDだけ英語。不正な構造・重複・変数不一致・実行例外はパック全体を無効化する。構文エラーは配布前の検査で止める。
- [x] `doGet(e)` ではサーバーが判定した `canEdit` と `canManage` に従って辞書を選ぶ。公開・内部・編集不可の画面は `common + view`、編集可能な場合は `edit` を加える。管理専用IDは `canManage` の場合だけ含める。`server` の文言は含めない。権限判定、`getConfig`、共有キャッシュに言語分岐や追加のシート読み出しを入れない。
- [x] `index.html` の `lang` 初期値を `en` にし、`{en, pack}` を初期HTMLへ埋め込む。JSON化後に `< > &` と U+2028、U+2029 をUnicodeエスケープする。`tests/browser/harness-server.js` は同じ構造をテスト用テンプレートに関数置換で渡し、認証済み・未認証、7本・8本の両構成を再現する。
- [x] `app.html` のベンダー領域外で `I18n.init(bundle)`、`t(id, params)`、`apply(root)`、`bind(element, render, prop)`、`setLanguage(code)` を実装する。初期描画前に保存言語を解決。英語の件数は1だけ `one`、0・2は `other`。名前付き変数を1回の置換で展開し、値に含まれる波括弧やドル記号を再解釈しない。
- [x] 静的ラベルは `data-i18n` と専用の子要素へ `textContent` で反映。属性は `title`、`aria-label`、`placeholder`、`alt` に限定。動的表示は `WeakMap` で要素と更新関数を対応付け、切替時に生存する対象だけを再評価。`document.documentElement.lang` とページタイトルも更新し、同言語の再選択は何もしない。設定項目の共通DOMとCSSはこの工程で接続する。
- [x] 7本で初回英語・切替項目なし、8本で日本語選択後に再読込して復元、パック撤去後に英語起動を確認する。変更イベント1回でハンドラー増加、画面再読込、追加RPC、写真再読込がいずれも0件。

### D　閲覧・共有

- [x] 新規 `tests/browser/i18n-view.spec.js` で単一画像・フォルダ、360°・2D、共有・埋め込みの代表例を開き、英語→日本語→英語を試す。`npx playwright test tests/browser/i18n-view.spec.js` で既存の直書き箇所を特定する。
- [x] `src/i18n/view.*.json` と `index.html`、`app.html`、`styles.html` の閲覧部を担当。前後移動、場所名の代替表示、写真一覧、解説、写真拡大、音声、クイズ、共有ダイアログ、読み込み失敗を接続する。ユーザー入力を辞書IDとして扱わない。閲覧画面に編集用DOMが同梱される場合、編集専用の非表示領域を翻訳走査から除外する。
- [x] `formatDateTime` は選択言語で表示し、`compareSceneListItems` の整列基準は保持。言語変更で写真順・選択・視点が変わらず、`tests/share-url.test.js` と `tests/qr-code.test.js` でURLとQRの内容が同じことを確認する。

### E　編集・メディア

- [x] 新規 `tests/browser/i18n-edit.spec.js` に解説AとBを用意。Bの削除確認中に言語を切り替え、取消で0件、再確認でBだけ1件の削除要求を検証。モーダルで切替操作ができない場合は共通の `setLanguage` をテストから呼び、フォーカス制御を維持する。
- [x] `src/i18n/edit.*.json` と `index.html`、`app.html`、`styles.html` の編集部を担当。写真管理、ホットスポット、位置、リンク、音声編集・録音、クイズ作成、プレビュー、権限変更、保存、メンバー・班管理、Classroomの選択と確認、停止・再開を翻訳する。氏名・メール・班名・クラス名を翻訳したり、言語変更で選択した人を変えたりしない。フォームや波形を作り直さず、確認対象はIDで保持する。非同期完了時にはその時点の選択言語で通知する。
- [ ] `npx playwright test tests/browser/i18n-edit.spec.js tests/browser/audio-hotspot.spec.js` と `node --test tests/audio-editor-integration.test.js tests/hotspot-edit-session.test.js` を実行。IME変換中の入力・カーソル、未保存の添付と範囲、録音、保存失敗後の再編集、二重送信なしを確認。実機IMEを自動化できない分は手動試験に残す。

### F　GASとシートの操作案内

- [x] 新規 `tests/i18n-menu.test.js` で利用者2名の設定を分ける。`node --test tests/i18n-menu.test.js tests/i18n-sheets.test.js` で、片方の言語変更による共有セルへの書込・名簿変更・一括取込が各0回と確認する。
- [x] `src/i18n/server.*.json` と `Code.js` の `onOpen`、`setupSheets`、設置者向けのメンバー方式の案内、`createStudentSheetFromMenu`、`updateStudentSheetDropdownsFromMenu`、`bulkImportStudentSheetFromMenu` を接続する。英日メニューの行き来で二重に残らないよう同じトップレベル名 `Hemisphere` を使用。パックなしでも全操作を英語で提供する。
- [x] RPCの既存 `success` と `error` を維持し、必要な失敗に安定した `errorCode` と安全な引数を加える。画面側との対応は 0 の一覧で照合し、未知の失敗は一般的な案内を表示する。サーバーの生の例外、編集キー、トークン、個人のファイルパスを辞書・画面に出さない。B の自動再送禁止を維持する。

### G　翻訳漏れと試験環境

- [x] 新規 `tests/i18n-coverage.test.js` と `tests/browser/i18n-switch.spec.js` で未登録ID、変数不足、翻訳対象の属性漏れを意図的に作り、検出できることを示す。`node --test tests/i18n-coverage.test.js` と `npx playwright test tests/browser/i18n-switch.spec.js` を使う。
- [x] `docs/localization/coverage.md` の一覧をもとに、辞書参照の静的検査と、操作後の表示・アクセシブル名の検査を組み合わせる。ユーザーの日本語、製品名、保存互換値、生成済みベンダーは出所を限定して除外する。言語判定の正規表現だけで合格にしない。
- [x] `tests/browser/` の共通補助に言語とパック有無を指定できるようにする。既存テストの日本語依存は明示的な日本語起動、役割、安定IDで整理し、表示文言自体を検証する箇所は両言語の期待値を残す。既存テストファイルの変更は G が担当し、D・E は新規テストのみ編集する。

### J　統合

- [x] D〜G の差分を統合し、`src/i18n/common.*.json` に共通文言を集約する。同じ単語でも訳し分けが必要な用途は別IDを維持。`npm run i18n:sync`、`npm run i18n:check`、`node --test tests/i18n-coverage.test.js` を実行し、再生成しても差分が増えないことを確認する。
- [x] `node --check Code.js`、`node --check Ja.js`、`npm run vendor:check`、`git diff --check` を実行。閲覧・編集の辞書内容を比較し、閲覧HTMLに編集専用ID、サーバー辞書、編集情報が混在しないことを確認する。

### K　回帰試験と性能比較

- [x] `node --test "tests/*.test.js"` と `npm run test:browser` を実行。PC・スマホ縦横、明暗テーマ、長い英語と日本語で、一覧・端の編集パネル・下部シートの重なり、文字切れ、キーボード操作、音声操作を確認する。
- [x] 同じ端末・架空データ・キャッシュ条件で変更前、英語のみ、日英併用の各構成を5回ずつ測る。初期HTMLバイト数、操作可能になるまでの中央値、写真リクエスト・RPC件数と切替所要時間を `docs/reviews/english-first-i18n.md` に比較記録。起動時の追加通信0件、切替20往復で追加の画像・辞書通信、保存、ビューア再生成、イベント多重実行が各0件。初期表示に継続的な悪化があれば原因と再測定結果を残す。
- [ ] 実際のGASでのみ確認できるメニュー再構築、権限別表示、埋め込み保存拒否、端末IMEは隔離した試験用コピーで確認する。試験環境がない項目は未確認と記録し、ローカル合格と区別する。実データ、本番デプロイ、実際の共有URLは使わない。

### L1　英語を表紙にして日本語版を整備する

- [x] 現在の日本語 `README.md` と英語 `README.en.md` の章・画像・リンクを照合し、片方だけにある注意事項を洗い出す。`git grep -n -i 'readme.*md' -- tests docs` で参照元を確認。先に `tests/marker-style-move.test.js` の英語参照先を `README.md`、日本語を `README.ja.md` に変え、移行前に失敗することを確認する。
- [x] 現行の日本語版を `README.ja.md` に移し、既存の英語版を `README.md` に統合する。旧 `README.en.md` は旧リンクから英語版へ案内する短いリンクだけにする。両版の冒頭に `[English](README.md) | [日本語](README.ja.md)` を置く。目次、ファイル構成、現行ドキュメント内のリンクを修正する。
- [x] 冒頭を「何ができるかを示す短い紹介 → 閲覧画面の写真 → 最短の導入手順」の順にする。続けて写真の切替、解説・写真・音声・クイズの追加、プレビュー、共有と埋め込みを実際のボタン名で案内する。詳細なシート仕様、トラブル対応、ライセンスは後半にまとめ、重複説明を削る。共有手順に公開閲覧と編集入口の違いを示す。設置者によるClassroom取込、個別追加・停止、登録に期限がないこととGoogle再ログインの違いを両言語で説明する。
- [x] 「UIは日本語のみ」「自分でソースを翻訳」の旧案内を削除する。両README、`docs/codex-gas-workflow.md`、新規 `docs/localization/README.md` で英語7本・日本語対応8本、`Ja.js` と GAS 上の `Ja.gs`、初回の英語表示、Webとシートの個別設定、既存日本語シートの扱いを統一する。翻訳追加の詳細は手引きへのリンクに集約する。
- [x] `tests/{audio-editor-integration,edit-token,marker-style-move,mobile-public-ui,performance-cache}.test.js` の参照先と文言を言語別に更新する。既存の権限・互換性・ライセンス等の検査を保ち、両版の相互リンクと導入手順を確認する。L2 と先に画像パスを共有し、本文に画像を組み込む。画像ファイルは L2 だけが変更する。
- [x] GitHub リポジトリの About にある Description の現在値を控え、README冒頭と整合する短い英文を監査に出す。文案は “Create and share interactive 360° tours and 2D maps with photos, audio, and quizzes. Built with Google Apps Script and Pannellum.” とする。反映は Z で主担当が行う。
- [x] 新しい一時ディレクトリで `npm run verify:gas -- <dir> --pack=none` と `npm run verify:gas -- <dir> --pack=ja` をそれぞれ再現する。パックだけを外して再配布する復旧手順、保存済み日本語指定の英語への復帰を確認する。旧コードへ戻す場合は英語見出し・`done` を読める版か事前確認し、非対応版を新形式のシートに直接接続しない。

### L2　実際の操作が分かるスクリーンショットを用意する

- [x] J の同じSHAからローカルのブラウザ試験環境を起動し、K と別の `UI_HARNESS_PORT` を使う。実装済みのUIを Playwright で撮影する。公開利用できる架空のツアーを使い、編集キー・実URL・QR・個人や学校を識別できる情報を写さない。
- [x] `docs/images/readme/en/` と `docs/images/readme/ja/` に、同じ構図で `viewer.webp`（PCの全面表示と写真一覧）、`editor.webp`（解説と添付を編集するパネル）、`mobile.webp`（スマホで解説を開いた様子）を保存する。文字が読める画質で圧縮し、元の大画像や撮影途中のファイルは含めない。
- [x] 撮影条件、言語、操作順を L3 に渡す。各READMEでは該当する手順の直近に同じ言語の画像を相対パスで表示し、操作内容が分かる代替テキストと短い説明を添える。画像が読み込めなくても手順をたどれる本文にする。

### L3　日英の表示と導入手順を検証する

- [x] 両READMEを GitHub 形式でプレビューし、PC幅とスマホ幅で冒頭・目次・言語切替・画像6枚・各章のリンク先を確認する。画像の言語、説明とボタン名、リンク先の大文字小文字を照合する。英語のみの導入と日本語追加をそれぞれ本文どおりに再現する。
- [x] 統合後の `node --test "tests/*.test.js"` と `git diff --check` を通し、K の結果と比較する。画像を含む `docs/` が GAS 配布に混入せず、7本・8本の両構成で照合できることを確認する。

### R1・R2　同一SHAの独立監査

- [x] **R1 / Gemini 4 Neon**　初めて使う人の手順で英語設置、日本語切替、閲覧、共有、録音・編集、狭い画面での操作を確認。両READMEと実画面の一致、画像の読みやすさ、About の英文、未翻訳ラベルとKの性能比較を検証し、再現手順と該当箇所を返す。
- [x] **R2 / Claude Code Opus 5.6**　無効編集リンク、辞書の安全な埋め込み、停止後の書込拒否、言語切替時の登録対象と権限、確認中の対象、英日混在シートの重複取込、パック撤去を確認。READMEの例と画像に秘密情報や個人情報が含まれないことも確認する。重大度、再現手順、データへの影響を返す。両監査とも合成データと対象差分だけを使う。

### Z　指摘対応と完了判定

- [ ] 主担当が指摘を再現し、問題を固定する試験を追加して修正する。独立した修正は元の担当に並列で戻す。画面変更時は該当画像も撮り直し、J・K・L3 と影響範囲の監査を新しい同一SHAで再実行する。
- [ ] `docs/reviews/english-first-i18n.md` に開始・検証SHA、工程別の実担当と推論強度、変更理由、試験結果、サイズ差、残る未確認事項をまとめる。データ破損、権限漏れ、二重保存、英語のみで起動不能、公式辞書漏れがあれば未完了とする。
- [ ] 監査後、主担当が `takikomirice/360viewer-Hemisphere` の GitHub About の Description を L1 の英文に更新する。直前に控えた値から変更がないか照合し、Website・Topics は維持する。更新後に再取得して表示を確認する。権限不足や他の変更との競合で反映できない場合は未完了のまま、理由と反映予定の英文を報告する。
- [ ] この計画書の検証済み項目だけにチェックを付け、今回の変更だけを作業ブランチにコミット・プッシュする。ブランチ、SHA、試験、監査、日英READMEと画像の変更、About の反映結果、未確認事項を報告する。本番配布はこの計画に含めない。

## 実行記録

- 2027-01-01　主担当は grampus の Orca 予約 run 62（Codex GPT-6.3 Astra、xhigh 指定）。前計画の工程Zのプッシュ完了を含む `4203ebd` が origin と一致。前計画の実装・検証・二者監査記録、別担当の不在、指定予約の無効化を確認。学校の本人識別、Classroom の実承認、旧デプロイ停止、旧経路・停止後の保存拒否、実機・学校回線などは未確認のまま引き継いだ。
- 工程0　[棚卸しと担当範囲](../../localization/coverage.md)に基準 SHA、権限、辞書と保存の境界、担当関数と切替入口を記載。[検証記録](../../reviews/english-first-i18n.md)に架空ツアーの測定条件と5回の実測値を記録。基準版には音声ファイルを読み込んで編集・添付する機能がある。マイクから直接録音する機能は見つからず、実機録音は未確認とする。
- 工程0　npm ci 後に Node 638件、音声ベンダーと生成物、通常ブラウザ671件、別枠の撮影10件が成功。変更前の初期HTMLは685,338バイト、5回の起動中央値189.3ミリ秒、写真1件、RPC 2件。依存関係検査の警告は中・高各1件。
- C　Orca hem-lang-c（GPT-6.3 Astra high、実行時一致）、de76453 → 9e369e2。変更前に配布の異常を見逃す4件と許可リスト1件、仮 Ja.js が対象外となることを確認。修正後は合成コピーで clasp status の7本・8本を照合、Node 643件成功。主担当が差分と統合後の配布・音声16件を確認。実物での復旧を含む検証は L で再実施する。
- A　Orca hem-lang-a（GPT-6.3 Astra high、実行時一致）、de76453 → 5211310。辞書の新規25件と組立2件で変更前失敗。担当の全Node 663件成功。主担当が原本から再生成し、組立・辞書28件、連続生成一致、構文、A・C統合後のNode 668件と生成した Ja.js で7本・8本の照合に成功。音声・画像配信コードは差分なし。PowerShellの npm.ps1 が区切りを除去する環境では npm.cmd で --pack を渡す。L1 で案内する。
- B　Orca hem-lang-b（GPT-6.3 Astra xhigh、実行時一致）、de76453 → 9c656fb。認証9件とシート13件の失敗を再現。新規英語と既存日本語の互換性、再取込と自動再送なし、固定コードによる判定を修正。担当は関連257件・全Node 669件・ブラウザ70件、主担当は統合後の関連257件と全Node 699件が成功。B の2項目目は実画面の訳と名簿選択を I・E 結合後に確認する。
- I　主担当が bcb7401 に共通の辞書抽出、初期HTML、Web切替、GASとWebで共有する変数展開、試験用のパック指定を接続。追加のNode 10件・画面3件で変更前の失敗を確認後、全Node 709件、関連画面41件が成功。管理者の読み上げ名の重複を追加で再現して解消し、切替3件を2回、全Node 709件を再確認。B の2項目目と D〜G の翻訳範囲は結合待ち。
- D〜G は全員 f37664d から同時に開始し、Orca の実効設定と指定が一致。D（high、dad56cd）の閲覧・共有15件、URLとQR 13件と F（high、33895ff）の個人設定・シート38件を主担当も別のコピーで再現。E（xhigh、5426e2a）は最初の13件失敗から新規18件成功。削除取消時0件、再確認時Bだけ1件、音声編集と合成IME、名簿選択を検査した。
- G（high、eeb3d2f）は検出器5件・画面6件が主担当の再検証でも成功。統合前の全原本検査では479件を検出。日本語パックありの右上操作の折り返しを主担当が430px・390pxで再現し、狭幅の編集入口で地球とモード表示を縦に配置。起動4件、画面幅・全画面8件、工程Iの全Node 709件が成功。Dの編集領域除外、Eの既存試験、Fの画面対応、Gの全原本と既存試験の合否はJで判定する。
- J　主担当が共通の4項目を集約。空の写真一覧、移動取消、音声の出力形式とシートのメニュー名を照合し、翻訳漏れ検査の初回3件を解消。再生成の前後一致、辞書・構文・音声・差分、翻訳関連Node 79件、音声と切替のブラウザ61件（うち編集18件）、編集と音声のNode 38件を確認した。初期辞書は閲覧140、一般編集425、管理590項目。閲覧用に渡す日英辞書に編集用とシート用は各0件で、編集情報は null。Eの3項目目は合成IMEと録音ファイルの編集・再生・生成の範囲で確認。マイク録音機能は基準版になく、実機IMEと直接録音は未確認。
- J　既存Nodeの初回結果は703/739。固定文面、部分実行、異常時の検査36件はGが統合結果で再確認する。Gの3項目目と全回帰は調整後に判定する。
- J　メンバーと権限のブラウザ36件成功。Classroomの利用不可、名簿変更と権限喪失4種、同姓同名の選択・停止・再開を照合しBを完了。表示・保存一覧の代表120項目を実辞書と照合した。編集不可の狭幅で地球が中央から8.5pxずれたためモード表示のない場合を除外し、修正後の10件が成功した。
- G・J　G（GPT-6.3 Astra high、実行時一致）が同じ作業ツリーを 30f5347 に進め、既存試験と補助13本を調整（ebb79d8）。全Node 739件、ブラウザ223件成功。主担当も引き継いだ差分を確認し、統合後に全Node 739件と権限別の表示・部分成功のブラウザ10件を再検証した。
- L2　Orca hem-lang-l2（GPT-6.3 Astra medium、実行時一致）、963e53f → b801870。4433番のPlaywright Chromiumで実画面を撮影。ローカルのPannellum 2.5.7と既存のPoly Haven CC0素材を使用。日英別に作成した架空の回廊ツアーで、PCは1260×920・倍率1.5、向き19°・仰角6°で一覧を開く。編集では水色の解説の「写真・音声」を展開。スマホは410×840・倍率2で同じ解説を開いた。主担当もWebP 6枚を復号し、PC 1890×1380、スマホ820×1680、合計1,525,218バイト、EXIF・XMPなしを確認。全画面を目視し言語・構図・写り込みを点検した。両READMEの説明と代替テキストはL3で照合する。
- Kの途中経過　主担当が移動マーカーの読み上げ名の回帰4件を再現。作者ラベルを優先し、なければ行き先の写真名を使用する従来の「を開く」を復元した。吹き出しには現在の写真名と「へ」を使用する。特殊文字を含む作者ラベルとラベルなしの両方を日英で検査し、閲覧15件と既存の移動4件、全Node 739件、辞書検査と配布物の再生成一致を確認した。Kの最終判定は修正後の全回帰と性能測定を待つ。
- L1　Orca hem-lang-l1（GPT-6.3 Astra high、実行時一致）、963e53f → 23cdae8。参照先の変更で README.ja.md がない失敗を確認後、更新した5試験の91件、全Node 740件、切替の画面44件、メニュー・シート・配布43件が成功。主担当も5試験、日英の本文のリンクから選んだ7本→8本→7本のローカル照合、保存済み日本語から英語への復帰、画像と手順を確認。読み上げ名と吹き出しの違いを追記し、編集画像の説明を実際の音声選択ボタンに合わせた。
- L1　GitHub About の元の説明は “Embeddable 360° panorama viewer for Google Sites, built with Google Apps Script and Pannellum.”。監査用の案は “Create and share interactive 360° tours and 2D maps with photos, audio, and quizzes. Built with Google Apps Script and Pannellum.”。主担当が再取得して元の説明、Website 空欄、Topics 7件を確認。About はZまで変更しない。
- Kの途中経過　シーン設定の保存失敗時に、従来の日本語「保存に失敗」が見つからない5件目の失敗を再現。入力保持の案内を残し、辞書と Ja.js を更新した。既存の検査を変更せず、上の4件を含む関連ブラウザ7件、README統合後の全Node 740件、構文・音声・辞書・差分が成功。
- K　Orca hem-lang-k（GPT-6.3 Astra high、実行時一致）、963e53f → 8eb96d7。全Node 739件、通常ブラウザ714件と別枠の撮影10件が成功。上記の5件が失敗した。画面16条件・仮想キーボード12条件を確認。初期HTMLは基準比で英語のみ+14,685バイト・日英+22,241バイト。起動中央値は基準・英語・日英の順に209.9・240.1・199.4ms、再測定219.5・198.0・235.0ms。初期の追加通信なし。20往復の切替は同期処理の中央値1.1msで、通信追加・保存RPC・ビューア再生成・多重実行が各0件。原因の切り分けを検証記録に記載。修正後の統合版で全回帰と比較を再実施する。
- K　同じ担当（GPT-6.3 Astra high、実行時一致）が修正後の0441844で再検証し、0eda8ccに記録。全Node 740件、通常ブラウザ719件、別枠の撮影10件、画面・音声16条件、キー12条件がすべて成功。20往復は中央値1.1ms、追加通信・保存RPC・再生成・多重実行は各0件。事前生成後の起動は基準比で約8ms遅い。実GAS・学校環境・実機は未確認で3項目目は空欄のまま。
- L3　主担当が統合版ea368d9で日英READMEをローカルのGitHub Flavored Markdownで表示。幅1440px・390pxで各34見出し、英語45・日本語46の内部リンク、画像6枚、実画面と辞書の操作名、言語切替、旧英語版の移動先を照合した。両手順とも英語7本→日英8本→英語7本を再現し、claspの配布対象にdocsなし。再生成差分なし、全Node 740件がKと一致。主担当の推論強度は同一セッションで工程単位の切替を確認できないため、L3のhigh指定に対し主担当の起動設定xhighを継続した。
- R2　Orca hem-lang-r2（Claude Code Opus 5.6 xhigh、Orca実行時一致）が40d87b5を読み取り専用で監査。無効リンク、辞書の埋め込み、停止後の書込拒否、言語切替時の対象・権限、パック撤去、画像の写り込みを確認。標準の日英12組は再取込0件。既存のメモ列で添付・設置更新・取込が止まる問題（中）と、完了印のDone・DONEが再取込される問題（低）を主担当も合成データで再現した。監査のチェックは報告の受領を示し、修正と再監査はZで実施する。
- R1　Orca hem-lang-r1（Gemini 4 Neon xhigh、起動設定・担当報告が一致）が40d87b5を読み取り専用で監査。全Node 740件、ブラウザ163件、配布5件、日英READMEと画像6枚、About案、Kとの比較を確認。指摘はキーボードでのメニュー残留、狭幅の折り返し、英語の案内と実名の違い、無題写真の操作ボタン名の4件。主担当がすべて再現。R1・R2の初回報告を受け、同一SHAからB・E・Fに並列で修正を依頼した。
- Z　主担当が工程Iのキーボード操作と狭幅表示を修正。追加試験3件が修正前に失敗。修正後はブラウザ14件と全Node 740件が成功し、幅409pxの閲覧と375pxの編集でも操作ボタンを縮小せず1段を維持。Zの判定は全件の統合検証と再監査後に行う。
- Z　E（GPT-6.3 Astra xhigh、実行時一致、c46604d）が無題写真の読み上げ名、F（同 high、実行時一致、d2ed757）が設置・移行時の案内を修正。変更前にEの1件、Fの3件で失敗し、修正後はEのブラウザ52件・全Node 740件、Fの関連62件・全Node 741件が成功。主担当が統合後に辞書・生成物・全Node 741件、画面の起動と切替8件・写真管理2件を再確認した。
- Z　B（GPT-6.3 Astra xhigh、実行時一致、0eafaa3）がシート処理の2件を修正。変更前に11件の失敗を確認後、関連267件、全Node 749件が成功。主担当も統合後に関連267件、全Node 750件を確認。初回の再現条件でメモ付きの写真・音声保存と更新、設置更新、取込が成功し、Done・DONEの再取込は0件。管理列の順序が不明な場合は上書きを拒否する。
- Z　L1・L2は画面修正後の12107afで並列に再実施。L1（GPT-6.3 Astra high、実行時一致、c9e87af）が日英の更新前確認とH列の説明を修正。主担当がBの挙動と比較し、関連135件と両版の表示を確認。L2（同 medium、実行時一致）が同じ条件で6枚を再撮影。主担当も6枚すべてが既存画像のバイト列と一致することを確認し、画像の差し替えは不要と判断。
- Z　08e8b896a5e2dbd43fd1a8b15403a9fe852cd22c でJ・K・L3を再検証。主担当の辞書・権限別の検査など37件と全Node 750件、生成物・構文・音声・差分の検査が成功。同じK担当（GPT-6.3 Astra high、実行時一致）が全Node 750件・通常ブラウザ723件・撮影10件、追加の画面・音声16条件とキー12条件、狭幅の40表示を検証し、a394f83に記録。言語切替20往復で同期中央値1.0ms、追加通信・保存RPC・再生成・重複実行は各0件。L3で主担当が全Node 750件、日英手順の7本→8本→7本、文書と画像の配布対象外、両言語のPC・スマホ幅と画像6枚を再確認。R1・R2は同じ版で再監査を開始した。
