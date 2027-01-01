# Hemisphere の開発と試験

リポジトリの直下で作業する。動作確認に使った環境は Node.js 24 と Playwright の Chromium。初回は `npm ci` を実行する。Chromium がなければ `npx playwright install chromium` で用意する。

## 編集するファイル

| 変更箇所 | 編集する原本 | GAS へ渡すファイル |
|---|---|---|
| サーバー本体、本人・名簿・Classroom | `src/server/` の `main.js`、`access.js`、`members.js`、`classroom.js` | `Code.js` |
| 設置・移行・所有者・スポット保存 | `src/server/` の `setup.js`、`migration.js`、`ownership.js`、`hotspots.js` | 同じ `Code.js` |
| ツアー表示・編集・メンバー管理 | `src/client/app.html`、`src/client/edit.js`、`src/client/members.js` | `App.html` |
| 英語・日本語の画面とメニュー | [辞書原本](localization/README.md) `src/i18n/`、`src/server/i18n.js`、`src/client/i18n.js` | `Code.js`、`App.html`、任意の `Ja.js` |
| ページ構造とスタイル | `Index.html`、`Styles.html` | 左記と同じ |
| 配信診断 | `src/diagnostics/delivery-lab.html`、`src/diagnostics/progressive-client.js` | `Code.js` に組み込み |
| マニフェスト | `appsscript.json` | 左記と同じ |

`npm run build:app` は `scripts/build-app.js` の順序に従い、原本の `// @include` と `// @section` を展開する。音声コードは `scripts/sync-audio-vendor.js` が固定バージョンの依存から生成する。直下の `Code.js` と `App.html` は生成物なので、必ず原本を直し、再生成した差分も同じ変更に含める。英語のみは基本の5本、日本語対応は `Ja.js`（GAS 上は `Ja.gs`）を加えた6本。生成時には両構成に必要なファイルが揃うので、英語のみの配布には5本を別のフォルダへコピーする。ローカルでの検証は GAS に送信しない。

## 権限表

| 操作 | 管理者（設置者1人） | 登録済みの有効な編集者 | 未登録・停止中・本人不明 |
|---|---|---|---|
| 公開ツアー・埋め込み・QRの閲覧 | 可 | 可 | 可 |
| `/exec?mode=edit` での編集・プレビュー | 可 | 可 | 閲覧のみ |
| スポット・解説・添付写真・音声・クイズの作成 | 可 | 可 | 不可 |
| スポットの移動・変更・削除 | 全件 | 本人のみが初期値。班・全員に変更可 | 不可 |
| 原画像・2D案内図・並び順・初期位置・共有設定・素材フォルダ・一括入力 | 可 | 不可 | 不可 |
| 担当クラス読取・名簿・班・停止・再開・範囲変更 | 可 | 不可 | 不可 |

- 新規設置は非公開の親シートの「Hemisphere → Set up or update」（日本語は「初期設定・更新」）で本人・実行者・所有者を照合し、設置者、親、スクリプトを紐付ける。既存は[移行手順](member-migration.md)を使う。訪問やコピーでは管理者にならない。
- `doGet` は通常の編集入口だけで本人を確認する。公開・埋め込み・QR・診断画面に名簿や Classroom の読取を加えない。`resolveActor_()` は `Session.getActiveUser()` と最新の名簿を照合し、`getEffectiveUser()` は設置者との整合確認に使う。`canEdit`・`canManage` は表示用、`actorKey` は本人切替検知用。保存時はロック内で `requireAction_` と対象の権限を再確認する。個人・班のどちらかが停止中なら既存タブでも保存不可。
- `hotspotOwners` と `members` を照合し、`self` は本人の作品、`all` は作者を特定できる編集者の作品を許可する。`group` は本人の作品に加え、作成時の班と作者・操作者の現所属が同じ有効な班の作品を許可する。管理者作成・移行前・一括取込・作者不明・ID重複は管理者のみ。作者は移動・更新で変えない。`info` の14列に名簿や所有者情報を足さない。

- `updateMember` と `updateGroup` の停止・再開は設定変更とは別に送る。`disabled` と所属・範囲や班名を同時に送ると、サーバーは書き込む前に `ROSTER_CHANGED` で拒否する。
- 転校・退会時は原則として個人を停止する。保持期限などにより[名簿から削除](guide.ja.md#転校時の停止と名簿からの削除)した場合、`members` に対応する行がない作品は管理者だけが変更できる。`hotspotOwners` の作者IDを付け替えない。同じメールの再登録でも `commitMemberImport` は新しい `memberId` を発行する。

## 拒否時の処理

| コード | 意味と対応 |
|---|---|
| `IDENTITY_UNAVAILABLE` | 訪問者を識別できない、実行者と設置者が異なる、スクリプト側の設置記録を読み取れない、親やスクリプトの設置記録が一致しない、親シートが追加共有・公開されている、名簿が欠落・破損している場合など。編集を終了し、未保存の入力を破棄する。設置者も管理画面を使えない場合は[親シートでの復旧手順](hotspot-edit-session-recovery.md#設置者もメンバー管理を開けないとき)を確認する。 |
| `ACCOUNT_CHANGED` | 表示時と本人が異なる。正しいアカウントで開き直す。 |
| `EDIT_FORBIDDEN` | 未登録、停止、不正な要求など。個人と所属班の状態を確認する。 |
| `OWNER_ONLY` | 設置者本人に限る操作。管理者と親の共有状態を確認する。 |
| `ACCESS_CHECK_FAILED` | 同じ本人と識別できたが、親シートを開く処理、親シート側の設置記録の読取、共有状態の照会、名簿の読取に一時的に失敗した。書き込みを拒否し、開いているフォームの入力を保つ。少し待ってから再操作する。 |
| `HOTSPOT_UNAVAILABLE` | 編集者は有効だが、対象が削除済み、または編集範囲外。書き込みを拒否し、移動操作だけを中止して通常の編集に戻す。フォームの入力は保つ。対象と範囲を確認する。 |
| `CLASSROOM_UNAVAILABLE` | 設定・承認不足、取得不完全など。登録を進めず[設定](classroom-setup.md)を確認するか「メールで追加」を使う。 |
| `ROSTER_CHANGED` | 名簿・候補が変化、または整合性を確認できない。名簿を再読込し、対象・所属・メールを再確認する。 |
| `MIGRATION_REQUIRED` | 初期設定で既存データを検出。親とバックアップを照合し、移行前の点検に戻る。 |

本人の変更・識別不能や停止などで編集権限を失った場合は `endEditAccess` で未保存の入力を破棄し、閲覧専用に戻す。`ACCESS_CHECK_FAILED` と `HOTSPOT_UNAVAILABLE` では編集を終了しない。別の要求で権限喪失が判明したとき、応答待ちの保存は[結果の照合](hotspot-edit-session-recovery.md)を案内し、別の未送信の下書きがあれば破棄も伝える。複数写真の追加中は完了件数を示す。登録結果が不明なら名簿を再読込する。自動再送しない。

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

## 合成データでの権限試験

`tests/helpers/access-fixtures.js` の `createSession`、`createClock`、`createRoster`、`createClassroom` で訪問者と実行者、時刻、名簿、ページ応答を切り替える。`tests/helpers/member-app.js` は生成した GAS と合成サービスを接続する。実在の名簿やアカウント情報を使わず、原本変更後は再生成してから実行する。

```sh
node --test tests/member-identity.test.js tests/member-access.test.js tests/member-actions.test.js tests/edit-token.test.js tests/hotspot-edit-session.test.js
node --test tests/member-roster.test.js tests/classroom-import.test.js tests/hotspot-ownership.test.js tests/member-migration.test.js
npx playwright test tests/browser/edit-access.spec.js tests/browser/members.spec.js tests/browser/member-access.spec.js
```

- 訪問者が空のときは実行者が設置者でも閲覧専用。同じ本人は翌日やキャッシュ削除後も再発行不要。停止・本人変更後の古いタブでの保存は書込・再送とも0件。
- 同じ本人で親シートを開けない場合、親シート側の設置記録・共有状態・名簿の読取が一時的に失敗した場合、対象が削除済み・範囲外の場合は、書込・再送とも0件で入力が残ることを確認する。対象だけが編集不可なら移動を終了する。権限喪失時は送信済みの保存結果の確認と別の下書きの破棄、複数写真の完了件数をそれぞれ確認する。
- 担当クラスの複数ページ取得、候補変更、途中失敗、再取込を試す。取得不完全なら登録0件、既存の停止・班・範囲は不変。転班、作者不明、共有添付、移行中断も照合する。
- ブラウザではペン → その他の操作 → メンバー管理で選択・取消・確定・停止・再開を試す。公開、プレビュー、管理権限のない画面から `listMembers` や `listClassroomCourses` を呼ばないことも確認する。

学校での本人識別、Google の承認、旧デプロイの停止、旧経路・停止後の保存拒否は未検証。[隔離環境の確認手順](codex-gas-workflow.md)に従い、本人識別が未確認なら学校導入不可、移行が未確認なら本番切替不可とする。

## 表示文言を変更する場合

[配布と翻訳の手引き](localization/README.md)と[表示・保存の一覧](localization/coverage.md)を確認する。メンバー管理を変更するときは次の原本の本文・属性・状態通知・件数表現を照合する。

| 原本と表示箇所 | 翻訳する固定文言・変数 |
|---|---|
| `Index.html` の `#bulk-input-trigger`、`#members-open`、`#members-panel` | その他の操作、メンバー管理、見出し、閉じるボタンの `aria-label`、`title` |
| `Index.html` の `#view-only-notice`、`#edit-access-warning` と `src/client/edit.js` の `endEditAccess`、`getHotspotEditFailureMessage`、`toggleMode` | 閲覧専用、再ログイン案内、確認の一時失敗、対象の確認、下書きの保持・破棄、保存結果の確認、トースト、編集・プレビューのラベル |
| `src/client/members.js` の `openMembersPanel` 内の `overview`、`groupName`、`settings` | `#members-content` の一覧、編集者数、班名入力のヒント・読み上げ、停止・再開、所属・範囲の選択肢、完了通知 |
| 同 `courses`、`students`、`paste` | Classroom のクラス・セクション選択、空一覧、氏名欠落、メール表示・非表示、全選択、選択人数、貼付方法と入力の読み上げ |
| 同 `step`、`confirmImport`、`request` | `#members-actions` の取消・確定、登録人数、除外理由と件数、手動取込の注意、読込中・保存中、連携不可、再読込・結果不明の案内 |
| `src/server/setup.js` の `onOpen`、`setupSheets` と `src/server/migration.js` の `migrationMessage_`、`inspectMemberMigration_`、`migrateMembers_` | 親の設定メニュー、設置結果、移行点検の件数・問題、停止確認と完了ダイアログ |

**翻訳しない値**は氏名、メールアドレス（貼付・除外一覧を含む）、班名、クラス名・セクション、作品の本文・写真・音声・クイズ。辞書には文言と変数だけを置き、個人データは例文・ログ・永続キャッシュに入れない。ID、URL、設定キー、シート名、保存済みの値、範囲値（`self`、`group`、`all`）、エラーコードもそのまま扱う。

## 別の作業ツリーと並行する場合

各ターミナルに異なる空きポートを割り当てる。既定は4173。テストがサーバーを起動・終了するため、同じポートで `npm run preview:ui` を起動しない。PowerShell の例では、別のターミナルでは4392を使う。

```powershell
$env:UI_HARNESS_PORT = '4391'
npx playwright test tests/browser/harness-port.spec.js tests/browser/google-progressive.spec.js
Remove-Item Env:UI_HARNESS_PORT
```

既定以外のポートの試験結果と HTML レポートは `output/playwright/<ポート番号>/` に出力する。診断画像の撮影は既存の固定ディレクトリを使うので、作業ツリーを分ける。通常はスキップする撮影用の試験は `UI_CAPTURE_PHASE=before` で `--grep "before diagnostics"`、`UI_CAPTURE_PHASE=after` で `--grep "after screenshots"` を指定し、`tests/browser/responsive-layout.spec.js` を個別に実行する。

実画像の試験では Pannellum 2.5.6 の JS と CSS を照合する。手元にファイルがなければ試験中に CDN から取得する。オフラインで試す場合は、接続できる間に `scripts/progressive-images/prepare-browser-test.ps1` を実行しておく。

## 過去の設計と検証記録

[v4.0.0 時点の資料](https://github.com/takikomirice/360viewer-Hemisphere/tree/v4.0.0/docs)に、旧版の実装計画、試作画面、監査記録、性能の測定値と比較手順を保存しています。[配信診断の使い方](https://github.com/takikomirice/360viewer-Hemisphere/blob/v4.0.0/docs/google-progressive-delivery.md)と[段階配信の実験手順](https://github.com/takikomirice/360viewer-Hemisphere/blob/v4.0.0/docs/progressive-images-experiment.md)も参照できます。
