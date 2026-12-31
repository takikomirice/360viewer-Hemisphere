# メンバー管理と Classroom の検証記録

## 実行条件

2027-01-01、Orca grampus、`takikomirice/feat-streamline-360-tour`。主担当は予約 run 8 の Codex（起動設定 GPT-6.3 Astra xhigh）。先行計画は全項目済み、完了記録 `e5f02fd5bfa5d8abe5afa6f7ebbce659911e0c35` と origin の先頭が一致した。既存の担当・実装はなく、今回の予約だけ停止を再確認した。

**学校導入は未承認。** 実在の名簿を扱わず、本番と旧デプロイには手を加えない。複数アカウントを識別できること、移行先で旧経路が停止したことは隔離環境で別途確認する。

## 0　分割前の入口

基準は上記コミットの配布7本。控えをローカルに作成し `node scripts/verify-gas-source.js <控え>` で7本一致。同じ控えは基準コミットの `Code.js`、`app.html`、`appsscript.json`、`delivery-lab.html`、`index.html`、`progressive-client.html`、`styles.html` から復元できる。

以下は基準版の外部関数と、移行時に守る操作の区分。行番号は基準版 `app.html` の呼出位置。引数の payload と data はオブジェクトで、旧編集 RPC は第1引数に `__editToken` を含める。旧キーの発行・更新は廃止対象。共有キャッシュは Script Cache。明記のない関数では利用者別の認証結果を共有しない。

| 区分 | 基準版の関数と引数 | 呼出行または経路 | 主なデータと副作用 |
|---|---|---|---|
| 公開読取 | `doGet(e)` | HTTP | テンプレート。旧編集入口は例外でキー照合、トークンを共有キャッシュに発行。旧版は全画面で埋込可 |
| 公開読取 | `include(filename)` | テンプレート | HTML 部品を返す。app は音声ライブラリを除く |
| 公開読取 | `getConfig(mode, forceRefresh)` | 2143, 3182 | config 読取。Drive 一覧を scenes に同期、フォルダ別共有キャッシュを読書き |
| 公開読取 | `navigateToFolder(folderId, forceRefresh)` | 3070 | ルート配下で同じ同期とキャッシュ更新 |
| 公開読取 | `getSceneThumbnail(fileId)` | 2786 | 対象確認後に既存縮小画像または Drive から取得。永続生成なし |
| 公開読取 | `getSceneProgressiveImage(fileId, kind)`、`getSceneTileBatch(request)` | 配信診断 | Drive の画像・タイル。ルート、ファイル、版別にメタデータのみ共有キャッシュ。request は fileId、checksum、tiles |
| 公開読取 | `getImageDeliveryProfile(fileId, nativeEncoding)`、`getImageDataUri(fileId, mode, quality)` | 診断、4563 と診断 | 対象の Drive 読出しと変換 |
| 公開読取 | `getHotspotPhotoDataUri(request)`、`getHotspotAudioData(request)` | 7401、7324, 9246 | fileId、hotspotId、photoId または audioId で info と管理対象添付を照合し読出し |
| 公開読取 | `loadHotspots(request)` | 4755 | ID または fileId、hotspotFileId。info 読取と対象 JPEG の方位を scenes に記録、一覧キャッシュ無効化あり |
| 編集 | `refreshEditToken(payload)` | 1352 | mode と editKey による共有キャッシュへの再発行。廃止 |
| 編集 | `getAudioVendorBundle(payload)` | 9265 | 編集用音声コードの遅延読込 |
| 編集 | `saveHotspot(data)`、`updateHotspot(data, hotspotId)`、`deleteHotspot(payload)` | 8440、6702, 8401、3805 | info の行追加・更新・削除。添付作成、フォルダ設定同期、差替え・削除時に未参照媒体を整理 |
| 管理者 | `getSceneSettings(payload)`、`getImageFileProperties(payload)` | 4061、4240 | fileId からシーンと Drive メタデータを読取。後者は方位キャッシュも更新し得る |
| 管理者 | `updateSceneSettings(payload)`、`setHomeScene(payload)`、`reorderScenes(payload)` | 4180、4219、2708 | ファイル名と scenes の設定・初期位置・順序を書込み、一覧キャッシュ無効化 |
| 管理者 | `prepareSceneThumbnail(payload)` | 2785 | fileId の縮小画像を版ごとに Drive へ保存し得る |
| 管理者 | `getHotspotFolderUrlForEdit(payload)`、`getHotspotPhotoFolderUrlForEdit(payload)`、`getHotspotAudioFolderUrlForEdit(payload)` | 9846、後二者は旧互換 | Drive フォルダ作成・移行、プロパティと config の同期、URL 返却 |
| 管理者 | `uploadImageToDrive(payload, fileName, mimeType, is2D)`、`deleteImageFile(payload)` | 10012、3870 | 原画像の追加・共有設定、ゴミ箱移動。scenes、info、添付整理と一覧キャッシュ更新。現行送信はオブジェクト |
| 管理者 | `updateStudentSheetDropdowns(payload)`、`updateStudentSheetDropdownsFromMenu()` | 10216、親メニュー | 一括入力シートの入力規則等を更新 |
| 管理者 | `createStudentSheetFromMenu()` | 親メニュー | 一括入力シートの作成、参照 ID と URL の保存 |
| 管理者 | `bulkImportStudentSheet(payload)`、`bulkImportStudentSheetFromMenu()`、`importDataFromStudentSheet(payload)` | 10242、親メニュー、旧互換 | 一括入力から info と取込状態を書込み |
| 設置時専用 | `onOpen()`、`onEdit(e)` | 親シートのトリガー | メニュー生成、設定変更時に旧編集 URL を消去 |
| 設置時専用 | `setupSheets()` | 親メニュー | シート初期化・修復、設定と素材フォルダ・既存データの移行 |
| 設置時専用 | `generateOrUpdateEditUrlFromMenu()`、`regenerateEditKey()` | 親メニュー | config とプロパティの旧キー・URL 更新。廃止 |

設置時専用の区分には、設置後も親シート内からだけ動作するトリガーを含めた。従来の共有キーで許可されていた管理者操作を D・H で分離し、E で作成者と添付を照合する。公開のフォルダ同期・方位記録を通じて名簿や所有者記録を書き換えない。

### 基準試験と計測

主担当が `npm ci`、Node 464/464、`npm run vendor:check`、`npm run test:browser` を実行。通常602件成功、条件付き撮影10件は `UI_CAPTURE_PHASE` を切り替えて別途5件ずつ成功。PowerShell で npm の引数が落ちた撮影用の試行だけを打ち切り、Playwright CLI に直接指定した。インストール時に既存依存の脆弱性警告2件（中1、高1）。この時点で依存バージョンは変更していない。

[先行計測](../tour-editor-results.md)と同じ Windows、Ryzen 7 5825U、Node 24.22.1、Chromium 149.0.7827.55、模擬 GAS、ローカル WebP、4281番。ブラウザ試験終了後に実行。1360×810、初回 A → 初移動 B → 再訪 A の各5組中央値。転送量はブラウザの推定ヘッダー込み。

| 基準版 | 初回 / 移動 / 再訪の時間（ms） | 起動込み初回（ms） | 原画像 HTTP | 縮小画像 HTTP | 模擬 GAS | 画像転送量（バイト） |
|---|---|---:|---|---|---|---|
| 模擬 | 62.9 / 30.5 / 24.6 | 107.0 | 1 / 1 / 0 | 0 / 0 / 0 | 3 / 0 / 0 | 374748 / 435328 / 0 |
| Pannellum 2.5.6 | 199.6 / 165.2 / 151.5 | 210.6 | 1 / 1 / 0 | 0 / 0 / 0 | 3 / 0 / 0 | 374748 / 435328 / 0 |

100枚の公開初期表示は390×844で閉じた一覧の縮小画像0件、1360×810でカード挿入100件。いずれも原画像1件、模擬 GAS 4件。通信節約・ジャンプ20件の原画像 HTTP 0件、模擬 GAS 3件。2枚の編集→プレビュー→編集で画像再取得と追加 RPC はともに0件。基準版の Git 上のサイズは Code.js 294705、app.html 839286、音声領域除外後の app.html 452485 バイト。app.html・index.html・styles.html の順に連結して1017243バイト、gzip 289326バイト。

## 構成整理

- **P1**　Orca `hem-class-p1`（Codex GPT-6.3 Astra high、実行設定確認、`ctx_40fb7c6dd93b`）。開始 `bd7ac12`、提出 `6a534b5`。分割前464件、分割後467件の Node 試験が成功。2回再生成、空の出力先からの再構築、生成一致の読取専用検査、音声、構文、差分検査が成功。主担当が先行版からの差分を確認し、同じコミットを取り込んだ上で新規3件、`node scripts/build-app.js --check`、工程0の控え7本の一致を再確認した。

- **P2**　Orca `hem-class-p2`（Codex GPT-6.3 Astra high、実行設定確認、`ctx_d723cd118c59`）。開始 `bd7ac12`、提出 `a6e7320`、統合 `cb01864`。固定ポートへの誤接続を再現後、4391・4392番で各8件を並行実行して成功。応答元・URL・レポートを分離し、失敗後の再起動と他のサーバーが残ることを確認。合成の利用者・時計・名簿・Classroom を追加。単独試験は P1 の生成時検査を仮置きしたため、主担当が実際の生成処理で `node scripts/validate.js --check` を実行し、470件成功。P2 の作業ツリーには自動承認で再帰削除を拒否された Git 管理外の試験用一時ファイルが残る。
- **P3**　主担当。導入前の npm スクリプト3件の欠落を確認。配布フィルター変更後に旧 `!*.html` を直接要求する試験が1件失敗した。許可するファイル名7本すべての一致を検査するよう更新し、関連11件と全470件が成功。実際の `clasp -P .clasp.json.example status` も同じ7本。配布や認証操作は行っていない。
- **構成整理の完了**　`93a97ea` のクリーンな grampus で主担当が `npm ci` → `npm run validate` を4393番で実行。生成一致・音声・構文、Node 470/470、ブラウザ通常603件が成功（15.3分）。条件付き撮影は4390番で前後5件ずつ別途成功。基準版からの増分は Node 6件とブラウザ1件。工程0の控えと7本一致、`git diff --check e5f02fd..HEAD` も成功。

## 本人・名簿・Classroom

- **C**　Orca `hem-class-c`（Codex GPT-6.3 Astra high、実行設定確認、`ctx_adc34a4aacf6`）。開始 `e686b87`、提出 `577b15a`。担当クラス限定、全ページ、担当替え・生徒の所属やメール変更、未設定と応答失敗を確認。後続ページのエラーを空一覧と区別して拒否するよう修正。単独25件、`npm run check` で495件成功。主担当は差分、構文と単独25件を確認し、失敗時の名簿書込・ログ出力が0件であることを確認。本人判定とメール正規化はテスト用の代替関数で、管理者の実際の判定と登録処理の結合は I で検証する。サービス未設定と要求スコープの静的確認を実施。実際の同意画面と API は未確認。自動審査で削除が拒否された子の一時記録は Git 管理外。
- **A**　Orca `hem-class-a`（Codex GPT-6.3 Astra xhigh、実行設定確認、`ctx_84dc235e35ac`）。開始 `e686b87`、提出 `8ca0a9d`。旧契約53件、初回失敗を確認した新規12件を含む14件、生成後の484件が成功。主担当でも14件と再生成後509件が成功。空の訪問者、コピー、途中停止、実行者変更、親の追加共有は拒否。親権限・Session・名簿の合成試験で、実デプロイと実アカウントは未確認。
- **B**　Orca `hem-class-b`（Codex GPT-6.3 Astra xhigh、実行設定確認、`ctx_62e654eb2a57`）。開始 `e686b87`、提出 `fee6b6c`。単独19件、Node 489件成功。主担当も単独19件成功。ロック後の再認可、古い画面の競合、個人・班停止の併用、転班、氏名に頼らない選択、取込の新規分のみの一括書込、中断時再読込を確認。本人判定と Classroom 読取は I で実装同士をつなぐ。自動審査で一括削除が拒否された子の一時ログは Git 管理外。

### I　共通の権限判定

主担当が `2011bad` を起点に access → members → classroom の順で組み立てた。実際の配布版を読み、外部サービスのみ合成した `tests/member-access.test.js` で新規10件が失敗することから確認。親シートを直接取得できない Web 実行では、設置時に記録した親を照合して開く。設置者のアドレスが名簿にも存在する場合は編集を拒否。既存スポット試験は切り出して読む依存関数に親取得を追加し、期待値を維持した。

新規10件、既存のスポット試験を含む18件、`npm run build:app` と `npm run check`（全538件）が成功。担当・メール・訪問者・実行者の変更、サービス停止の各ケースでロック待ち後の書込0件。匿名で設定を取得しても名簿読取0件。Bの管理者制約とCのAPI呼出前の本人確認を実装同士で検証した。基準版と同じ39個の外部関数を維持しており、現段階の新機能は非公開。編集入口、既存保存処理、旧経路廃止は D・E・H との統合が必要。

## 編集入口・所有者・メンバー画面・移行

D・E・F・H はいずれも Orca Codex GPT-6.3 Astra、同じ `85f2221147ca3ae7920e3dd0ce2ffa4bb9feaa71` から独立した子作業ツリーを使用。以下の強度は実行時設定も照合。

- **E**　`hem-class-e` xhigh、`ctx_c051e58c58fd`、`5bf1db4`。既存19件と新規26件の初回失敗から確認。D相当の仮接続で所有33件、整合性8件、音声11件が成功。ロック中の最新権限、作者と班、14列、共有添付、重複IDの削除、部分失敗、数式扱いの抑止を検証。画像削除前にも重複記録を無効化し、削除後に孤立記録を整理する必要がある。
- **F**　`hem-class-f` high、`ctx_a99c6c9d8220`、`f3ab40e`。仮配線で Chromium 4402番の新規15件、関連17件、Node 538件成功。合成サービスとブラウザで35人の登録を320×568、1200×760で確認。偶然ランダムな識別値に短いIDと同じ部分文字列が含まれた際の試験失敗も報告。主担当が応答のキーと値の型・内容を検査しつつ、IDと範囲は値全体で比較するよう修正。
- **H**　`hem-class-h` xhigh、`ctx_18c88d01e9e0`、`3153d4c`。基盤179件、新規移行21件の初回失敗を確認後、移行23件と基盤181件が成功。仮接続で全563件のうち旧認可に依存する23件が未合格。旧デプロイの停止は設置者が隔離先で検証して明示する設計。GASの無効化や実際の旧タブからの保存拒否は未確認。
- 主担当のD統合前の確認では、移行・保存・設置で所有者シートの3列と検査を一本化。組立、本人・名簿、移行、所有者・添付の計88件中86件成功。画像削除と一括取込の2件および別途の基盤試験はDの旧経路廃止後に再検証する。
- **D**　`hem-class-d` xhigh、`ctx_989c2b9789c0`、`042dfaa`。旧認証の削除、シーン・素材・メニューの制限、画面と日英READMEの旧手順を更新。基準63件、独立343件、仮配線で指定67件、互換176件、ブラウザ158件が成功。未分類の公開関数を検出する試験も確認。単独の全試験ではE・H・新RPCの接続前で474/542。自動承認審査で削除が拒否された子の一時ログは Git 管理外に残した。

### 主担当の統合試験

- 旧版の39入口から旧設定・更新に使った4入口を廃止。権限付きの `listMembers`、`previewMemberImport`、`commitMemberImport`、`updateMember`、`updateGroup`、`listClassroomCourses`、`listClassroomStudents` を公開。実装の認可処理を直接通すため中継だけの関数は増やしていない。合計42入口の分類は `tests/member-actions.test.js` で検査。既存の公開読取での画像生成・キャッシュ等は対象の設定済み素材に限定。管理用のサムネイル準備・フォルダ取得は設置者のみ。
- 最初の結合では600件中596件成功。権限確認が先に拒否した3件について、親記録が読めないときのメニュー拒否とフォルダ取得拒否のエラーコードを厳密に照合した。残る1件はDの重複ID削除拒否とEの管理者削除の違い。重複IDが対象にあれば同じロックで先に曖昧な所有者記録を無効化し、失敗時にDrive・infoを書き換えない試験を追加。削除後の孤立整理と共有添付の維持も検証した。
- `npm run build:app` → `npm run check` で生成・vendor・構文・Node 600件成功。指定コマンドでD 67件、E 52件、H 204件を個別に再確認。編集入口・名簿管理のChromium 31件成功（4390番）。実際の配布版 `Code.js` に合成の親・本人・Classroomをつなぐ試験は公開前に `listMembers` で失敗し、接続後に成功。確認後のメール変更は登録0件、再確認で1人登録、停止後は元の識別値でも保存拒否。候補は画面を閉じる・編集終了・権限喪失・ページ離脱時に破棄。実機・実GAS・実名簿の確認には含めない。

### B の追加修正

主担当が確認中に、停止・再開と班・範囲の変更を同時に受けた際に画面だけで別操作にしていた点を発見。再現試験は修正前に拒否されず失敗。工程Bの同じ担当に差し戻し、`hem-class-b` は `8cd1244` に早送り後、`172fa93` を提出（`ctx_5e1fd6abae70`、Orca Codex GPT-6.3 Astra xhigh 実行設定確認）。班名も含め、どちらの停止状態でも混在した指定は `ROSTER_CHANGED` で書込0件。主担当・B担当とも名簿20件、再生成と `npm run check` でNode 601件成功。通常の停止・再開、転班・範囲更新は維持。
主担当はブラウザでも、配布用GAS経由の候補変更と停止、35人登録、班作成・転班・範囲・個人と班の停止を対象に3件を再実行し成功。

## 通し試験と引継ぎ

- **U**　Orca Codex GPT-6.3 Astra high（実行設定確認、`hem-class-u`、`ctx_fc1cc5c1fe13`）、`8cd1244` → `ccd7179`。日英README、[GAS作業手順](../codex-gas-workflow.md)、[保存の復旧手順](../hotspot-edit-session-recovery.md)、[開発ガイド](../DEVELOPMENT.md)を更新。旧手順、README依存89件、全Node 600件、ブラウザ31件、内部リンク71件・外部3先・試験参照18件を照合。主担当もBの追加修正と合わせてNode 601件を確認し、停止・再開の要求を分ける制約を開発ガイドに追記。英語化には開発ガイドの表示箇所一覧を引き継ぎ、氏名・メール・班名など利用者のデータは翻訳対象から除外する。
- **T**　Orca Codex GPT-6.3 Astra xhigh（実行設定確認、`hem-class-t`、`ctx_9e5896557657`）、`8cd1244` → `ecd5c2a`。変更前はNode 54件・ブラウザ31件で基準確認。配布GASの `doGet`、`getConfig`、`loadHotspots`、`saveHotspot` を合成環境につないだ9件を追加。4405番で `npm ci`、再生成と `npm run validate` が成功（Node 600件、通常ブラウザ643件、16.3分）。条件付きの撮影を別に5件ずつ実施、提出後の9件も成功。
- PCとスマホ相当の画面で360°・2D、公開リンク・iframe・QR用URL、編集・プレビューを確認。公開の追加認証RPC・本人照会・名簿読取・Classroom呼出は各0件。同じ本人は7時間後の下書きを1回で保存し、翌日・30日後も編集可能。停止・別人・ログアウト・未登録では保存を1回拒否し、下書きを破棄。書込・再送・再発行・定期通信は各0件。スマホやQR読取の実機、実配信時間と学校のアカウントは未確認。

### 基準版との比較

工程0と同条件。主担当もTの計測原票の集計とGit上の差分を確認。時間は各5組の中央値、単位はms。

| 描画と版 | 初回 | 初移動 | 再訪 | 起動込み初回 |
|---|---:|---:|---:|---:|
| 模擬 e5f02fd | 62.9 | 30.5 | 24.6 | 107.0 |
| 模擬 8cd1244 | 66.5 | 29.3 | 24.2 | 83.3 |
| Pannellum 2.5.6 実画像 e5f02fd | 199.6 | 165.2 | 151.5 | 210.6 |
| Pannellum 2.5.6 実画像 8cd1244 | 205.5 | 166.1 | 162.0 | 217.5 |

実画像で初回が5.9 ms、移動が0.9 ms、再訪が10.5 ms増加。通信数はどちらの描画も初回・移動・再訪の順に原画像1/1/0、縮小0/0/0、模擬GAS 3/0/0。転送量374748/435328/0バイトも同じ。100枚は原画像1件、縮小0件、RPC 4件、一覧の挿入100件。ジャンプ20件では原画像0件、RPC 3件。編集初回は原画像1件、RPC 2件、プレビュー往復の再取得・追加RPCは0件。

Git上のバイト数は基準 → T起点で Code.js 294705 → 312817（B追加修正後313031）、app.html 839286 → 852335、3本連結1017243 → 1034844、gzip 289326 → 294442。音声領域除外後は従来の終了印込み452485 → 465534。実際の `include` は終了印23バイトを含まず452462 → 465511。どちらも増分は13049バイト。

### 主担当による全回帰

T・UとB追加修正を合わせた `a3f47a45760fcb3492e20905515cf9ed7e7ddd4b` で再生成の差分0件、`npm run validate`（4395番）は生成照合・vendor・構文とNode 601件、通常のChromium 643件が成功（16.4分）。既定外の撮影10件は4390番で before・after 各5件成功。開始点 `e5f02fd` からの `git diff --check` も成功。実際のGoogleアカウントや本番環境には接続していない。
