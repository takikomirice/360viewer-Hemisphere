# Hemisphere の表示文言と保存データ

基準は `4203ebd7d4522484f73b0029d1e7760d4a24753e`。この表で表示箇所と担当を探し、各 ID の正確な文面と変数は `src/i18n/<区分>.{en,ja}.json` で照合する。表の ID は各機能の代表と接頭辞。独立した状態やエラーには同じ区分で別の ID を付ける。作者の作品や個人データから ID を組み立てない。

## 配布先と権限

| 入口 | サーバーが決定する権限 | HTML に入れる辞書 | 切替で維持する状態 |
|---|---|---|---|
| 通常・公開・内部・共有・埋込・QR | 本人照会なし | `common` と `view` | 向き、ズーム、2D範囲、一覧順、解説、回答、再生位置 |
| 無効な旧編集入口、登録なし・停止・本人不明 | 編集不可 | 同上 | 閲覧専用の案内。切替では再認可しない |
| 有効な編集者の編集・プレビュー | `canEdit` | 上記と `edit` の一般部分 | フォーム、対象ID、入力、選択、添付、位置、音声範囲、保存中の要求 |
| 設置者の編集・プレビュー | `canEdit && canManage` | 上記と `edit.manage.*` | 写真、名簿、班、選択済み候補と確認対象 |
| スプレッドシート | 既存の設置者確認を維持 | GAS 内で `server` と共通文言を使用 | 他の利用者の言語、共有セル、移行・取込状態 |
| 配信診断 | 編集不可 | 診断用の別テンプレート。翻訳の対象外 | 名簿・設定の追加読取なし |

`src/server/main.js` の `doGet` が既存の判定結果から範囲を絞る。英日で同じ権限を使う。画面の非表示と保存時の権限は[別々に検証する](../DEVELOPMENT.md#権限表)。認可、`getConfig`、写真・共有キャッシュは言語に依存させない。スコープ外の文言は日本語パックからも初期 HTML に渡さない。

## Web の表示箇所

`index.html` が骨組み、`src/client/app.html` が以下の既定の関数の原本。`app.html` は生成物。次の表の出力はすべて表示専用で保存しない。変数は受け取った値を一度だけ文字列として埋め込む。表示を更新しても `value`、フォーカス、イベント、再生や非同期処理を作り直さない。

| 場所 | ID・変数 | 出力先 | 担当関数・担当 |
|---|---|---|---|
| ページとその他の操作 | `common.title`, `common.more`, `common.language` | title、html の lang、#bulk-input-trigger の title と aria-label、#bulk-input-dropdown | I の `I18n.init`、`setLanguage`、`toggleBulkInputDropdown` |
| 共通操作と通知 | `common.cancel`, `common.close`, `common.save`, `common.saving`, `common.loading`, `common.retry`, `common.error` | ボタンのラベルと読み上げ名、#toast-msg | I の `showToast`、各呼出元 |
| 閲覧状態、閲覧専用 | `view.viewing`, `view.readOnly` | #mode-label、#mode-badge、#view-only-notice | D、E の `updateAccessNotice`、`toggleMode` |
| テーマ・操作ヒント | `view.themeLight`, `view.themeDark`, `view.mobileHint`, `view.expand`, `view.collapse` | title、aria-label、トースト | D の `syncThemeToggleButton`、`maybeShowMobilePublicHint`、`toggleToolbar` |
| 写真の移動・一覧 | `view.previous`, `view.next`, `view.home`, `view.sceneList`, `view.chooseScene`, `view.sceneCount`（count） | #scene-place、#scene-sidebar、移動ボタン・一覧の読み上げ名 | D の `syncSceneNavigation`、`getSceneDisplayName`、`buildSceneSidebar`、`openSubfolder`、`refreshSceneList` |
| 360°・2D の読み込み、空一覧、再試行 | `view.loading`, `view.empty`, `view.timeout`, `view.loadError`, `view.compatibleRetry` | #loading の本文とボタン、Pannellum の strings | D の `onConfigLoaded`、`loadSingleImageScene`、`loadScene`、`showSceneLoading`、`showSceneEmptyState`、`showLoadError`、`createPannellumViewerConfig`、`show2DView` |
| 画質・ジャイロ・全画面 | `view.qualityHigh`, `view.qualityFast`, `view.gyroOn`, `view.gyroOff`, `view.fullscreen` | 状態ラベル、title、aria-label、許可失敗通知 | D の `updateQualityToggleBtn`、`updateGyroBtn`、`startGyro`、`updateFullscreenIcon_` |
| マーカー・解説・ジャンプ | `common.hotspot`, `view.openHotspot`（name）、`view.jumpTo`（name） | マーカー読み上げ、#active-info-popup、ヒント | D の `bindHotspotInteractions`、`onMarkerClick`、`showJumpTooltip` |
| 写真・拡大・音声 | `common.photo`, `view.expandPhoto`, `view.photoOf`（name）、`view.audioError` | alt、title、aria-label、読込失敗 | D の `renderPhotoInPopup`、`openPhotoLightbox`、`loadHotspotAudioForPopup` |
| クイズ | `common.quiz`, `view.showAnswer`, `view.backToQuestion` | #quiz-card、#quiz-flip-button、添付表示 | D の `setQuizAnswerVisible`、`renderQuizAttachments` |
| URL・埋め込み・QR | `view.share`, `view.copy`, `view.copied`, `view.qr`, `view.qrTooLong` | #embed-btn、共有モーダル、SVG 読み上げ、コピー結果 | D の `openShareModal`、`updateShareOutput`、`renderShareQrCode`、`copyShareOutput`、`fallbackCopy_` |
| プレビュー・編集中 | `edit.preview`, `edit.return`, `edit.editing` | #mode-toggle、状態ラベル、失敗通知 | E の `src/client/edit.js` の `toggleMode` |
| 編集の終了と一時的な拒否 | `edit.accessLost`, `edit.manage.uploaded`（count）、`edit.draftKept`, `edit.draftDiscarded`, `edit.checkResult` | #edit-access-warning、フォーム警告、トースト | E の `endEditAccess`、`runEditRequest`、`getHotspotEditFailureMessage` |
| 写真の設定・並べ替え・プロパティ | `edit.manage.sceneActions`（name）、`edit.manage.reorder`, `edit.manage.north`（degrees）、`edit.manage.shotDate` | ドラッグハンドル、メニュー、設定ダイアログ、プロパティの表、日付 | E の `saveSceneOrder`、`openSceneContextMenu`、`syncSceneSettingsControls`、`saveSceneSettings`、`requestSetHomeScene`、`renderSceneProperties`、D の `formatDateTime` と `common.unknownValue` |
| 削除の確認 | `edit.deleteTitle`, `edit.deleteSpot`（name）、`edit.manage.deleteScene`（name）、`edit.manage.deletedSpots`（count） | 確認ダイアログと結果通知 | E の `openDeleteConfirmation`、`onHotspotDeleteClick`、`requestSceneDelete`。ID は確認開始時の対象を保持 |
| 入力・リンク・クイズ作成 | `edit.add`, `edit.label`, `edit.description`, `edit.question`, `edit.answer`, `edit.jump`, `edit.busy` | #hotspot-popup のラベル、placeholder、選択肢、保存状態 | E の `openPopup`、`setPopupMode`、`selectHotspotType`、`buildJumpSceneSelect`、`onSaveClick` |
| マーカーと位置 | `edit.shape`, `edit.color`, `edit.icon`, `edit.legacyIcon`（name）、`edit.move`, `edit.position` | 見本・選択肢の本文、読み上げ名、移動結果 | E の `setMarkerIconSelectValue`、`updateMarkerStyleSummary`、`finishHotspotDraftReposition`、`commitHotspotMove` |
| 添付写真 | `edit.photo`, `edit.photoSize`（original, size）、`edit.photoError` | ファイル選択肢、処理中、容量、プレビュー、エラー | E の `buildPhotoSelect`、`processHotspotPhotoFile`、`renderHotspotPhotoUploadState` |
| 音声編集・添付 | `edit.audio`, `edit.play`, `edit.stop`, `edit.paused`, `edit.resultDetails`（channels）, `edit.selection`（start, end）、`edit.audioError` | #hotspot-audio-editor-dialog、ヘルプ、再生・変換状態、時間、音量、音声形式 | E の `loadFile`、`renderPlayback`、`renderLoudnessControls`、`render`、`updateSliderAria`、`renderHotspotAudioAttachmentState`、`openHotspotAudioEditor` |
| Drive、複数写真、一括入力 | `edit.manage.folder`, `edit.manage.upload`（current, total）、`edit.manage.imported` と `edit.manage.skipped`（count） | #drive-folder-actions、アップロード画面、処理中のメニュー、結果 | E の `openHotspotFolderInDrive`、`onUploadConfirm`、`onBulkInputDropdownClick` |
| メンバー・班 | `edit.manage.members`, `edit.manage.editorCount`（count）、`edit.manage.group`, `edit.manage.stop`, `edit.manage.resume`, `edit.manage.scope` | #members-panel、班の placeholder、範囲・所属の選択肢、読み上げ名と結果 | E の `src/client/members.js` の `openMembersPanel`、`overview`、`groupNameError`、`settings` |
| Classroom・メール貼付 | `edit.manage.courses`, `edit.manage.selected`（count）、`edit.manage.email`, `edit.manage.register`（count）と除外理由ごとの件数（count） | #members-content、#members-actions、確認と除外内訳、再読込案内 | E の `courses`、`students`、`paste`、`confirmImport`、`request` |

## GAS とスプレッドシート

`Code.js` の原本は `src/server/`。メニュー言語は利用者別。翻訳済みの文字列を RPC 判定、移行前後の同一性判定やロック内の再確認に使わない。

| 場所 | ID・変数 | 出力・保存 | 担当関数 |
|---|---|---|---|
| メニュー・設置 | `server.setup`, `server.language`（language）、 `server.setupComplete` | Hemisphere 配下の項目とダイアログ。言語コードだけを User Properties に保存 | F の setup.js の `onOpen`、`setupSheets` |
| 旧版の点検・移行 | `server.inspect`, `server.migrate`, `server.migrationSummary`（scenes, hotspots, configKeys, propertyKeys） | 件数、問題、旧経路停止とバックアップの確認、完了。文面は保存しない | F の migration.js の `migrationMessage_`、`inspectMemberMigration_`、`migrateMembers_` |
| 一括入力 | `server.createSheet`, `server.updateLists`, `server.import`, `server.imported`, `server.skipped`（各 count） | 確認、参照先、再試行と取込結果。文面は保存しない | F の main.js の `createStudentSheetFromMenu`、`updateStudentSheetDropdownsFromMenu`、`bulkImportStudentSheetFromMenu` |
| 共有列と説明 | 辞書対象外。CONFIG_HEADERS、INFO_HEADERS、STUDENT_SHEET_HEADERS | 新設時は英語。既存の列順・言語・値を保持。未知の並びで書込禁止 | B の `writeConfigRows_`、`repairConfigSheet_`、`hasReadableInfoSheetSchema_`、`migrateSheetIfNeeded_`、`ensureStudentSheetHeaders_`、`createStudentSheet_` |
| 一括入力 H 列 | 辞書対象外。`済` と `done` | 両方とも処理済み。新規完了はシートの形式に従う。既存の完了セルは再記入しない | B の `importDataFromStudentSheet_` |

### 失敗の判定と表示

RPC は既存の `success` と `error` を維持。F が必要な応答に `errorCode` を加える。D・E は既存の例外コード、`code`、`errorCode` から既知のコードだけを扱い、未知の例外は操作別の安全な案内か `common.error` にする。生の `message`、`error`、`warning`、ファイルパスをそのまま表示しない。表示の変更で再送しない。

| 固定コード | 表示先・ID | 動作 |
|---|---|---|
| IDENTITY_UNAVAILABLE、ACCOUNT_CHANGED、EDIT_FORBIDDEN、OWNER_ONLY | `edit.accessLost` と状況別の案内。入口は `view.readOnly` | 編集を終了。下書き破棄と送信済み結果の確認を区別 |
| ACCESS_CHECK_FAILED、HOTSPOT_UNAVAILABLE | `edit.accessCheckFailed`、`edit.hotspotUnavailable` | 入力を保持して再操作、対象が無効ならその移動だけ中断 |
| CLASSROOM_UNAVAILABLE、ROSTER_CHANGED | `edit.manage.classroomUnavailable`、`edit.manage.rosterChanged` | メール貼付または候補の再確認 |
| MIGRATION_REQUIRED | `server.migrationRequired` | 設置を続けず点検を案内 |
| 読取・保存失敗、部分成功 | `view.loadError`、`edit.saveFailed`、`edit.cleanupWarning` など | 成否不明と保存後の後処理失敗を分ける。自動再送なし |

## 取りこぼしやすい箇所と除外理由

- 基準版の `src/server/main.js` の4753〜4770行と5704行は旧見出しと完了状態の日本語比較。列の互換性として残す。`シート1`、`scenes` の既存列、ID、設定キー、保存日時、範囲値 self / group / all は個人設定と独立。`src/client/edit.js` の95行と `src/client/app.html` の9154行の「編集権限」の正規表現は固定コードで置き換える。
- `styles.html` の `content` は読み込み表示などの装飾用の空文字だけ。CSS に訳文を置かない。英語直書きの Drive URL、AUTO、mono / stereo、N/A、ページタイトル、Pannellum の既定メッセージも確認する。Hemisphere、Google Drive、Wi-Fi、形式名 MP3 / M4A / WAV、単位 dB / KB、URL / QR は製品名・規格・単位として扱う。
- `data-i18n` は本文専用の子に設定。属性は title、aria-label、placeholder、alt に限定。時間スライダーの aria-valuetext は音声側の時間表示処理で更新する。装飾画像の空 alt はそのまま。日本語を含むことだけでは不合格にしない。
- ツアー名、写真・場所・ファイル名、解説、外部リンク、問題・答え・選択肢、録音素材、氏名、メール、班名、クラス名、セクション、貼付・除外内容は原文のまま。音声は基準版のファイル選択・波形編集・再生・出力・添付を確認する。基準版にマイク収録の画面はない。
- `tests/browser/harness-server.js` の `browserHarnessBootstrap` と `fixtureScenes` は架空データ、`browserHarnessReady` は試験信号。`renderPage` は実際の初期辞書と権限を再現する。テスト専用の指定を本番 URL に加えない。外部ベンダー、配信診断、モック本文は翻訳しない。

## 実装時の受け渡し

- A の英語は GAS 内の `getEnglishMessages_()` が返す `[id, text]` の配列。日本語も `hemisphereLanguagePack_().messages` に同じ形式で格納する。ID はドット区切り（例 `edit.manage.members`）。変数は `{name}`、件数は `{count}` と `one` / `other` の組で指定する。公式辞書は全件対応。独自パックの欠落だけは対象 ID を英語で補う。
- I の `getMessages_(scope, language)` と `getI18nJson_(scope)` は `view`、`edit`、`manage`、`server` を区別する。公開部分は編集・管理の場合も使える。Web の初期値は `{en, pack}`。en は ID から文面への対応表。pack は null または language、label、messages（同じ形の対応表）。サーバー専用の文面は初期値に含めない。
- `I18n.init(bundle)` は最初の描画前に保存言語を選ぶ。初回は英語。両言語があるときだけ「その他」に地球アイコンと English / 日本語を置く。変更は `I18n.setLanguage('ja')` または `I18n.setLanguage('en')`。Web は `hemisphere.language`、シートは利用者別のプロパティに保存し、両者を同期しない。Web の保存失敗時はページ内だけで保持する。
- `I18n.t(id, params)` は文字列を返す。`I18n.apply(root)` は本文と許可属性を反映する。動的な表示は `I18n.bind(element, render, prop)` で更新関数を登録する。既定は textContent。同じ要素の同じ出力先は上書きする。切替で保存・通信・写真再取得・ビューア生成を行わない。
- ブラウザ試験はローカルの `renderPage` で `pack=none` と `pack=ja` を区別する。端末言語とは独立して保存値を設定し、別途、保存値なしの初回も調べる。権限は従来の mode、role とサーバーが決めた編集情報を使う。試験用パラメーターは共有 URL に含めない。

| 工程 | 専有する原本・試験 | 統合時に照合するもの |
|---|---|---|
| A | src/i18n の8本、辞書の検査・生成、build-app、package、.gitattributes、i18n-catalog | 正常・異常の両方、再生成一致、任意の Ja.js |
| B | server/main・setup の共有セル処理、権限コードの受渡し、edit-token、hotspot-edit-session、sheet-foundation、i18n-sheets | 既知の列順と旧列数、再取込、権限剥奪・通信断で再送なし |
| C | verify-gas-source と同試験、.claspignore と配布対象のテスト | 7本と8本が混在しないこと。実プロジェクトへの送信なし |
| I・J | 主担当が共通処理、common 辞書、テンプレート、メニューと CSS、harness-server、生成物、競合を統合 | アクセス情報から初期辞書までの接続、範囲別検査と再生成 |
| D | view 辞書と閲覧画面。app 原本の表示・移動・共有・解説・クイズ、対応する index と styles、i18n-view | 写真順と表示状態、URL・QR、ユーザー入力の保持 |
| E | edit 辞書と編集画面。app 原本の編集・写真管理・入力・メディア・取込、edit.js、members.js、対応する index と styles、i18n-edit | 対象 ID、編集権限、入力、選択、再生、送信回数 |
| F | server 辞書、server のメニュー・移行・案内・RPC 出力、i18n-menu | 利用者ごとのメニュー、新規・既存シートが言語変更で変化しないこと |
| G | i18n-coverage、i18n-switch、既存試験と言語指定補助 | 未登録 ID、変数と属性の漏れ、両言語で操作後の表示と読み上げ |
| K・L1・L2 | K は試験と比較記録、L1 は日英手順と該当するテスト、L2 は README 用画像6枚 | J の同じ SHA で測定・執筆・撮影。主担当が L3 で実物を照合 |
| R1・R2・Z | 同一 SHA の独立監査、主担当が再現と統合、元担当が修正 | [実装計画](../superpowers/plans/2026-12-31-hemisphere-english-first-i18n.md)の合格条件と未確認の区別 |

D・E の共同箇所では `buildSceneSidebar` の表示名と移動を D、管理者の並べ替えと操作ボタンを E が担当する。メニューの開閉と言語選択は主担当、取込操作は E。既存テストの期待する権限・副作用・保存値・画面操作を変えない。

### 工程Iで接続した呼び出し方

- `window.__I18N__` は GAS で検査と絞り込みを済ませた初期値。`I18n.language` は現在のコード、`I18n.hasPack` は有効なパックの有無。GAS は `getI18nBundle_('server')` でメニュー用の英語と任意パックを一度に取得できる。共通の `formatI18nMessage_(text, params)` が件数と名前付き変数を展開する。
- 本文に `data-i18n="common.cancel"`、属性に `data-i18n-title`、`data-i18n-aria-label`、`data-i18n-placeholder`、`data-i18n-alt` を指定する。編集専用の親には `data-i18n-scope="edit"`、管理専用の親には `data-i18n-scope="manage"` を設定し、対応する辞書がない画面での更新を除外する。本文の反映先は子要素を持たないラベルを使う。動的な更新は `I18n.bind(node, () => I18n.t('common.close'), 'title')` の形で渡す。バインドは初回も評価される。通知は `showToast(() => I18n.t('common.error'), 'error')` で表示中も言語に追従する。
- 閲覧中はヘッダー左の地球アイコン（`#language-trigger`）、管理者は編集時の「その他の操作」（`#bulk-input-trigger`）からも同じ `#language-select` を開く。管理者では読み上げ名を区別する。パックがないときは地球の絵だけが残る。
- `tests/browser/harness-server.js` は指定なし、または `pack=none` で7本、`pack=ja` で8本を再現する。実際の `doGet` を使うテストは GAS 側に Ja.js を読み込んでテンプレートを渡す。日本語で開始する試験では最初のナビゲーションより前に `localStorage` の `hemisphere.language` を `ja` に設定する。初回英語、設定復元、保存拒否の試験では一律に設定しない。
- 画面が受け取る固定コードは上の表に従う。認証以外の失敗は `CONFIG_UNAVAILABLE`、`IMAGE_UNAVAILABLE`、`ATTACHMENT_UNAVAILABLE`、`SCENE_UNAVAILABLE`、`SAVE_FAILED`、`IMPORT_FAILED` を操作ごとの辞書に対応させる。部分成功は警告と区別する。読み取り専用の案内は `view.readOnly`、編集終了は `edit.accessLost` を入口にする。新しいコードに対応していない場合も既知の操作の案内か一般的なエラーを表示する。
