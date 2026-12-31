# Hemisphere 開発環境の整理・編集権限・Classroom連携の実装計画

> **実行担当へ**　`superpowers:executing-plans` と Orca の `orchestration` を使う。構成整理は Ponytail の手順で、機能変更と別コミットにする。主担当が各項目の検証直後にこの原本を更新する。2027-01-01 時点では全工程未着手。

**目標**　設置直後に編集できるのは管理者本人だけ。管理者は担当する Google Classroom から生徒を選択して編集者にできる。登録した編集権限と編集入口のURLに有効期限を設けず、停止後は開いたままのタブからも保存を拒否する。公開ツアーは匿名のまま閲覧できる。

**構成**　開発時は機能別の原本を編集し、GASへ渡すファイルは既存の7本を維持する。本人確認、名簿、スポットの所有者、Classroom取込を分離する。編集可否はサーバーがGoogleアカウントと最新の登録内容から判定する。

**技術**　Apps Script、Sheets、Drive、任意の Classroom 高度なサービス、既存の Pannellum、Node.js と Playwright。現在の画面、画像配信、音声編集、スプレッドシート構造を活用する。

**実施順**　[全面ツアーと編集パネル](2026-12-31-hemisphere-tour-editor.md)の統合結果を起点に、開発環境の整理 → 権限とClassroom → [英語化・日本語パックとREADME](2026-12-31-hemisphere-english-first-i18n.md)の順で進める。今回は設計と実装手順を定める。実在の名簿取込や本番の切替は含めない。

## 仕様と参照先

- Drop the Pin の[利用手順](https://github.com/takikomirice/Drop_the_Pin/blob/dd0417e49394afe3af71b21f38e816c6514cde5f/docs/guide.ja.md#メンバー方式)、[開発・移行手順](https://github.com/takikomirice/Drop_the_Pin/blob/dd0417e49394afe3af71b21f38e816c6514cde5f/docs/DEVELOPMENT.md)、[本人判定](https://github.com/takikomirice/Drop_the_Pin/blob/dd0417e49394afe3af71b21f38e816c6514cde5f/src/server/access.js)、[名簿とClassroom](https://github.com/takikomirice/Drop_the_Pin/blob/dd0417e49394afe3af71b21f38e816c6514cde5f/src/server/members.js)、[所有者判定](https://github.com/takikomirice/Drop_the_Pin/blob/dd0417e49394afe3af71b21f38e816c6514cde5f/src/server/pin-access.js)を参考にする。原本の組み立ては[ビルド処理](https://github.com/takikomirice/Drop_the_Pin/blob/dd0417e49394afe3af71b21f38e816c6514cde5f/scripts/build-app.js)の必要部分だけを採用する。
- [Apps Script の Session](https://developers.google.com/apps-script/reference/base/session) では、デプロイ者として実行すると訪問者のメールアドレスが空になる場合がある。同じ学校ドメインでも実際の配布条件で識別を確認する。Drop the Pin でも学校の複数アカウント運用は検証中。
- [Google の名簿取込ガイド](https://developers.google.com/workspace/classroom/tutorials/import-rosters)、[担当クラス一覧](https://developers.google.com/workspace/classroom/reference/rest/v1/courses/list)、[生徒一覧](https://developers.google.com/workspace/classroom/reference/rest/v1/courses.students/list)に沿って必要な項目だけを読む。

### 利用者にとっての変更

| 操作 | 管理者（初版は設置者1人） | 登録済み編集者 | 未登録・停止中・本人不明 |
|---|---|---|---|
| 公開ツアー、埋め込み、QRから閲覧 | 可 | 可 | 可 |
| 通常の編集入口から編集・プレビュー | 可 | 可 | 閲覧のみ |
| スポット、解説、写真・音声添付、クイズの作成 | 可 | 可 | 不可 |
| スポットの移動・更新・削除 | 全件 | 自分のみが初期値。班または全員へ変更可能 | 不可 |
| 360°原画像・2D案内図の管理、並び順、初期位置、共有設定、一括取込 | 可 | 不可 | 不可 |
| Classroom取込、名簿、班、停止・再開、範囲変更 | 可 | 不可 | 不可 |

- 管理者は「その他 → メンバー管理 → Classroomから追加」で担当クラスを選び、氏名を確認し、個別選択または全選択で登録する。クラス全体への自動付与はしない。連携なしでもメールアドレスを貼り付けて追加できる。編集者に元のスプレッドシートを共有しない。
- **6時間制限は廃止する。** 同じデプロイの `/exec?mode=edit` を翌日も使える。再発行、定期更新、操作中のカウントダウンは不要。Google側のログイン期限や学校のアカウント制限は引き続き適用される。再ログイン後も登録は残る。旧 `editKey` や `__editToken` は新方式では一切権限を与えない。
- 授業後は個人・班単位で停止できる。再開するまで閲覧専用。Classroom取込は手動の追加だけで、退会や転校を自動同期しないことを確認画面に明記する。
- 初版の管理者は設置者のみ。複数管理者への委任や設置者変更は今回の範囲外。Classroomは設置者自身が担当するクラスに限る。

### 重点的に確認する5ケース

| 条件 | 期待する動作 | 検証工程 |
|---|---|---|
| 匿名、本人情報が空、実行者だけが管理者、別アカウントに切替 | 閲覧のみ、または再読込を案内。名簿・管理操作は不可 | A・D・T |
| 6時間超、翌日、30日後、キャッシュ削除 | 同じ本人なら再発行なしで編集可能。停止後の古いタブは保存不可 | B・D・T |
| 班変更、作者不明、複数スポットが同じ添付を参照 | 権限や所有者が勝手に変わらず、他人の媒体を失わない | E |
| 名簿が複数ページ、一部取得失敗、再取込、確認中に対象変更 | 取得不完全時は登録0件。既存の停止・班・範囲を維持 | C・F |
| 旧デプロイ・共有キーが残存、移行中断・コピー先の誤設定 | 編集を開放せず、復旧時も既存データを保つ | A・H |

## 担当と並列実行

主担当は Codex GPT-6.3 Astra `xhigh`。表の実装・試験ワーカーも同モデルを使用し、`--agent codex --model gpt-6.3-astra` と各行の強度を指定する。独立した工程は開始条件を満たし次第、最大4ワーカーまで並列実行する。

| 工程 | 開始条件 | 担当・推論強度 | 範囲・完了条件 |
|---|---|---|---|
| 0 | UI統合後 | 主担当 `xhigh` | 基準SHA、全入口、試験結果と配布7本を固定 |
| P1・P2 | 0 後、並列 | Orca 各 `high` | P1 は原本分割と再生成一致、P2 はテスト環境の独立実行 |
| P3 | P1・P2 後 | 主担当 `xhigh` | 構成整理だけの差分で全回帰と生成一致を確認 |
| A・B・C | P3 後、並列 | Orca A・B `xhigh`、C `high` | A は本人と設置者、B は名簿・班、C は担当クラス読取を個別検証 |
| I | A・B・C 後 | 主担当 `xhigh` | 役割と権限判定の共通処理を統合 |
| D・E・F・H | I 後、並列 | Orca D・E・H `xhigh`、F `high` | D は全入口と画面、E は所有者と保存、F は名簿UI、H は移行と復旧 |
| T・U | D・E・F・H 統合後、並列 | Orca T `xhigh`、U `high` | T は全回帰・本人識別、U は導入手順・英語化への引継ぎ |
| R1・R2 | T・U 後、同じSHAで並列 | Gemini 4 Neon `xhigh`、Claude Code Opus 5.6 `xhigh` | 操作と権限・データを独立監査 |
| Z | 両監査後 | 主担当 `xhigh` | 指摘の修正、再監査、結果の記録 |

- Orca の `--worktree new-child --base-branch <統合済みブランチ>` で開始SHAを合わせる。各担当は専有する原本・試験のコミットと結果を返す。主担当が統合、共有ファイルの更新、生成物のコミット、チェック更新、プッシュを行う。各ワーカーの生成物はローカル検証用に限る。単独試験に必要な組み立て定義の追加は統合前の作業ツリーだけで行い、主担当に差分を渡す。
- R1 は `--agent antigravity --model gemini-4-neon`、R2 は `--agent claude` で Opus 5.6 の実効モデルと強度を確認する。いずれも読み取り専用。利用不能時は未実施として記録し、別モデルの結果を二者監査の完了扱いにしない。
- 各工程で最初に期待動作を試験にし、現状の失敗または互換性の基準を確認してから実装する。工程別試験が通ったらコミットする。`docs/reviews/members-classroom.md` に担当、モデル、強度、SHA、検証結果、担当変更理由を記録する。

## 第1段階　開発しやすい構成に整える

### 0　現状を固定する

- [x] `npm ci` 後に `node --test "tests/*.test.js"`、`npm run vendor:check`、`npm run test:browser` を実行する。`docs/tour-editor-results.md` の条件で公開初期表示・写真移動・編集への往復を記録する。
- [x] `scripts/verify-gas-source.js` が比較する7本の控えを作る。`Code.js` の外部から呼べる関数と `app.html` の呼出先を一覧にし、公開読取・編集・管理者・設置時専用に分類する。引数形式、共有キャッシュ、Driveとシートの副作用を記録する。
- [x] P1 はビルド処理と原本、P2 はテスト起動とポート設定を担当。`package.json` と `.claspignore` の統合は P3 に集約する。

### P1　原本を分け、配布ファイルを維持する

- [x] 新規 `tests/build-app.test.js` で出力の欠落・二重挿入・順序違い・生成漏れを検出する。`node --test tests/build-app.test.js` で確認する。
- [x] `Code.js` と `app.html` から、編集認証、スポット保存、設置・移行、編集画面制御のまとまりを `src/server/{access,hotspots,setup}.js` と `src/client/edit.js` に順序を維持して切り出す。残りは `src/server/main.js` と `src/client/app.html` に置き、必要な位置に挿入目印を置く。無関係な処理の書換えや全関数の細分化はしない。
- [x] `scripts/build-app.js` を Node 標準機能で作り、明示した順序で原本を組み立てて直下の `Code.js` と `app.html` を再生成する。`--check` は書込なしで不一致を検出する。`scripts/sync-audio-vendor.js` は音声領域の生成元を一つに保ち、生成済みコードの二重管理を避ける。`index.html` と `styles.html` は直接編集を継続する。
- [x] 同じ原本から2回生成して差分0。分割前の7本との比較も改行正規化後に一致させる。スクリプト順、GAS公開関数名、音声の遅延読込、画像配信の生成処理は変更しない。

### P2　テストを個別・並列で実行できるようにする

- [x] `tests/browser/harness-server.js` と `tests/browser/google-progressive.spec.js` の固定URLを実際の `UI_HARNESS_PORT` に合わせる。`playwright.config.js` の既存 `baseURL` を活用する。異なる2ポートで同じ試験を並行実行し、他の作業ツリーに接続しないと確認する。
- [x] `scripts/validate.js` を用意し、生成一致、構文、Node、ブラウザ試験を順に実行する。既存の起動処理と重複させず、自分で起動したサーバーだけを失敗時にも終了する。`tests/helpers/access-fixtures.js` に合成のGoogle利用者、時計、名簿、Classroomのページ応答を用意する。
- [x] 新規試験は公開関数の入出力と書込結果を検証する。既存の結合試験は従来どおり配布ファイルに対して実行し、原本分割のために期待値を緩めない。

### P3　機能追加前に比較する

- [x] `package.json` に `npm run build:app`、`npm run check`（生成一致・構文・Node）、`npm run validate`（全試験）を追加。`.claspignore` は原本・試験・スクリプトを配布対象から除外する。`docs/DEVELOPMENT.md` に編集対象、生成方法、1ファイルだけの試験例、並列時のポート指定を書く。
- [x] クリーンな作業ツリーで `npm ci` → `npm run validate` を再現し、分割前の配布内容と回帰結果を照合。`git diff --check` を実行する。ここまでを構成整理だけのコミットとして切り離す。

## 第2段階　本人と編集できる範囲を決める

### A　設置者と本人を確定する

- [x] `tests/member-identity.test.js` に設置者・生徒・未登録・匿名・別スクリプト・別シート・設置途中の例を追加し、`node --test tests/member-identity.test.js` を実行する。実行者が設置者でも訪問者が空なら閲覧専用とする。
- [x] `src/server/access.js` の `bindInstaller_()` は非公開の親シートから設置者本人が初回だけ実行する。訪問者と実行者が一致することを確認し、親シートID・スクリプトID・設置者を Script Properties と親側の記録に紐付ける。既存環境は H へ誘導。最初の訪問者、再デプロイ担当者、コピー先への自動付与を禁止する。
- [x] `resolveActor_()` は `Session.getActiveUser()` の本人と最新の名簿を照合する。`getEffectiveUser()` は実行環境の整合確認に限る。不一致・空欄・重複・取得失敗は編集不可。ブラウザが送ったメールや役割は本人の証明に使わない。
- [ ] 現行の `USER_DEPLOYING` と `ANYONE_ANONYMOUS` を出発点に、試験用の同じデプロイで設置者と別アカウントを識別できるか早期確認する。識別できない環境では公開閲覧を維持し、編集は有効化しない。実アカウント試験ができなくても合成データで独立作業を続ける。

### B　名簿・班・停止を管理する

- [x] `tests/member-roster.test.js` で自己昇格不可、個人停止と班停止の重なり、再開、重複登録、転班、同時更新を試験する。`node --test tests/member-roster.test.js` を使う。
- [x] 新規 `src/server/members.js` に非公開の `members` シート（`memberId, email, groupId, scope, disabled`）と `groups` シート（`groupId, name, disabled`）の読書きを集約する。行番号と表示名を識別子に使わない。閲覧者や生徒に元シートの閲覧権限を渡さない。共有状況を設置時に確認する。
- [x] `listMembers`、`previewMemberImport`、`commitMemberImport`、`updateMember`、`updateGroup` は管理者本人だけに許可。メール貼付とClassroomの両方で新規・既存・重複・無効を区別する。登録対象は編集者だけ。既存行は取込で上書きせず、班・範囲変更と停止は別操作とする。
- [x] `acquireLock_()` の取得後に再度権限と変更対象を照合する。取込は確認済みの新規行をまとめて書き、途中で応答が途切れたら再読込で結果を照合する。班を再開しても個人停止は残す。名簿や班が読めない間は編集を許可しない。シートに保存する値は種類と長さを検証し、数式として扱われないようにする。

### C　Classroomから担当クラスを読む

- [x] `tests/classroom-import.test.js` に2ページ以上のクラスと生徒、担当外、空名簿、メール欠落、権限不足、途中失敗、同じページの反復、確認後の担当変更を用意。`node --test tests/classroom-import.test.js` で失敗時に登録0件を確認する。
- [x] 新規 `src/server/classroom.js` の `listClassroomCourses` と `listClassroomStudents` は設置者本人と実行者の一致を確認してからAPIを呼ぶ。`Classroom.Courses.list({teacherId:'me', courseStates:['ACTIVE']})` で担当を限定し、選択先が担当内か再確認して `Classroom.Courses.Students.list` を使う。両方とも `nextPageToken` がなくなるまで同じ条件で取得する。
- [x] 氏名は候補確認中だけ使用し、メールは個別に表示できるようにする。確定時に担当と選択した生徒の所属・メールを再照合する。候補が変化した場合は再確認を求める。名簿全体、氏名、クラスIDをログ・ブラウザ永続領域・共有キャッシュに残さない。Classroom側への書込や招待メール送信は行わない。
- [ ] `docs/classroom-setup.md` に任意の高度なサービス Classroom v1 と `classroom.courses.readonly`、`classroom.rosters.readonly`、`classroom.profile.emails` の設定手順を記す。`appsscript.json` の既存Drive設定を維持し、連携しない環境でClassroomの承認を要求しないことを検証する。連携未設定ならメール貼付を案内する。

### I　共通の権限判定を統合する

- [x] 主担当が `scripts/build-app.js` の組み立て順と `src/server/access.js` の `requireAction_(action, target)` を確定する。`resolveActor_()` から `{role, memberId, groupId, scope}` を内部用に得る。許可する操作を明示列挙し、不明な操作は拒否する。新しい原本の試験は統合前も個別に読み込めるようにする。
- [x] 編集入口では `canEdit` と `canManage`、本人の切替検知に必要な不透明な識別値だけを返す。識別値自体には権限を持たせない。保存時は最新の本人・対象・範囲を照合し、表示時と別人なら書込を止める。クライアントに渡す可否は表示用に限定する。
- [x] `IDENTITY_UNAVAILABLE`、`ACCOUNT_CHANGED`、`EDIT_FORBIDDEN`、`OWNER_ONLY`、`CLASSROOM_UNAVAILABLE`、`ROSTER_CHANGED` のエラーコードを統一する。旧文面で再認証しない。`npm run build:app` と `npm run check` を実行する。本人確認・名簿操作の関数はこの時点では非公開に保ち、全入口と保存側を統合してから公開する。

## 第3段階　画面、保存処理、旧版からの移行

### D　期限付きトークンを廃止し、全入口を確認する

- [x] `tests/edit-token.test.js` と `tests/hotspot-edit-session.test.js` の旧契約を置き換える。時刻を6時間超・翌日・30日後へ進め、キャッシュを空にしても編集できることを確認する。同じタブで停止、本人変更、ログアウト後の保存要求は書込0件、再送0回とする。
- [x] `src/server/access.js`、`src/server/main.js`、`src/client/edit.js`、`index.html` の `doGet`、`assertEditToken_`、`refreshEditToken`、`window.__EDIT_TOKEN__`、`refreshHotspotEditToken`、`runHotspotEditRequest` を棚卸しし、共有キー照合・期限・再発行・再送の処理を除去する。旧キー付きリクエストは閲覧扱いとし、キーのない編集入口へ案内する。
- [x] 公開・埋め込み・QR・診断画面は閲覧専用で名簿取得を行わない。通常の編集入口だけが本人確認を行う。編集・管理画面への外部埋め込みを許可せず、`ALLOWALL` は公開閲覧用だけに限定する。`getConfig`、共有URL、HTML、履歴、先読みキャッシュに個人情報を混ぜない。
- [x] 0 で列挙した全関数を `tests/member-actions.test.js` で権限表と照合する。設定、写真の追加・削除、順番、初期シーン、素材フォルダ取得、一括入力、シート側メニューも管理者限定。公開読取に含まれる既存のサムネイル生成などの副作用は対象範囲を確認する。新しい公開関数に分類漏れがあれば試験を失敗させる。D は全体の検査と `src/server/main.js`、E は `src/server/hotspots.js`、H は `src/server/setup.js` 内の権限確認を担当する。
- [x] `node --test tests/edit-token.test.js tests/hotspot-edit-session.test.js tests/member-actions.test.js tests/share-url.test.js tests/qr-code.test.js` を実行。旧トークンを前提とするREADMEの該当箇所と試験は D のコミットで一緒に更新し、U で設置手順全体を照合する。権限を失ったら編集操作を閉じ、未保存の状態と保存失敗を明示する。別人に切り替わった場合は前の利用者の下書きや名簿を表示しない。

### E　作成者と添付ファイルを保護する

- [x] `tests/hotspot-ownership.test.js` で本人・同じ班・別班・所属なし・転班・旧スポット・一括入力・同じ添付の共用・失敗途中を検証する。`node --test tests/hotspot-ownership.test.js tests/hotspot-data-integrity.test.js tests/audio-editor-integration.test.js` を使う。
- [x] `src/server/hotspots.js` と新規 `src/server/ownership.js` で `info` の14列を維持する。非公開の `hotspotOwners` シートに `hotspotId, memberId, groupIdAtCreation` を記録する。`saveHotspot` でサーバーが発行したIDと本人を紐付け、移動・更新で作者を変更しない。旧データ・一括取込・所有者不明・重複IDは管理者のみ扱えるようにする。
- [x] `canEditHotspot_(actor, owner)` で `self` は本人、`group` は本人または同じ有効な班、`all` は作者を特定できる生徒の作品を対象にする。班判定では空の班を除外し、作成時の班と作者・操作者の現所属を照合する。管理者作成分は管理者に限定する。
- [x] `saveHotspot`、`updateHotspot`、`deleteHotspot` はロック内で最新の権限を再確認してからDrive・シートに書く。名簿停止と同じロックを使い、二重取得しない。所有記録と本体の片方だけが失敗した場合の回復を試験する。権限や所有者を推測して補完しない。
- [x] `deleteImageFile` と一括入力の連携箇所を D と照合し、所有記録を孤立させない。添付の差替え・削除は他の参照があれば元ファイルを保つ。公開 `loadHotspots` の返却形式に名簿を追加しない。編集時は現在のシーンに限り操作可能なIDを一括で返す。スポットごとの追加RPCは0件。

### F　管理者が迷わず登録できる画面

- [x] 新規 `tests/browser/members.spec.js` と `tests/browser/harness-server.js` に管理者・編集者・閲覧者の模擬応答を追加。`npx playwright test tests/browser/members.spec.js` で35人の選択、取消、同姓同名、再取込、班停止・再開、権限変更、狭い画面を確認する。
- [x] 新規 `src/client/members.js` と `index.html`、`styles.html` のメンバー管理部分を担当。既存の端のパネルとスマホの下部シートを再利用する。編集者と閲覧者には管理項目を出さない。氏名や班名は文字列として描画する。
- [x] クラスとセクション → 生徒選択 → 班と範囲 → 追加予定人数と除外理由 → 確定の順に進める。同姓同名や氏名欠落は個別確認できるようにする。取消と未確定の画面離脱は登録0件、確定ボタンの連打は1回、結果不明なら名簿の再確認に誘導する。
- [x] `src/client/edit.js` の編集入口と `index.html` の初期設定は D、管理パネルは F が担当。D・E・F・H の追加原本の組み立て設定、共通の要素とイベント配線は主担当が統合する。管理パネルを閉じたら候補を破棄し、元のツアー位置に戻す。

### H　既存ツアーを安全に移す

- [x] `tests/member-migration.test.js` と新規 `src/server/migration.js` に、未移行、移行中断、旧キー残存、古いタブ、コピー先、再実行の試験を作る。`node --test tests/member-migration.test.js tests/sheet-foundation.test.js` で、準備中は編集不可、既存ID・写真・音声・取込状態が不変と確認する。
- [x] `src/server/setup.js` と `docs/member-migration.md` に新規設置と既存移行を分けて記載。既存は設置者が親シート・配布版・旧デプロイ一覧・共有範囲を点検し、非公開のバックアップを取る。読み取り専用の事前確認で対象件数と問題だけを返す。
- [ ] 試験コピーで旧版の書込を停止し、旧デプロイを無効化または更新する。`config` と Script Properties の旧キー・編集URL、旧発行メニューを無効にし、旧URL・旧トークンの両方で実際に保存できないことを確認する。時間経過だけを失効の証拠にしない。
- [x] `migrating` から `members` への切替は、設置者と親の一致、名簿・所有者記録、旧経路停止がすべて確認できた場合に限る。中断時は進捗を非公開で照合して再開する。復旧時に旧共有キーを自動復活させない。未移行の既存ツアーへ新コードを一括配布しない。

## 第4段階　検証・監査・引継ぎ

### T　通し試験と実際の本人識別

- [x] 統合済みの原本から `npm run build:app` → `npm run validate` を実行する。`tests/browser/member-access.spec.js` で公開・埋め込み・通常編集・プレビューを360°と2D、PCとスマホで確認する。6時間を跨いだ下書き、翌日の再訪、停止直後の保存、別人での再読込を再現する。
- [x] `docs/tour-editor-results.md` の同じ条件で比較する。公開閲覧の追加認証RPC・名簿読取・Classroom呼出は各0件。編集時も定期的な更新通信なし。初回とシーン移動の通信数、時間、生成サイズの変化を記録する。
- [ ] 学校の許可を得た隔離用デプロイとテストアカウントで、設置者・登録者・未登録者・停止中・匿名を別ブラウザで確認する。本人識別、設置者の担当クラス限定、停止と保存の競合、再読込後の権限を記録する。開発用プレビューや設置者単独での成功を学校運用の合格にしない。環境がなければこの項目は未確認のまま残す。

### U　設置手順と英語化へ引き継ぐ

- [x] `README.md`、`README.en.md`、`docs/codex-gas-workflow.md`、`docs/hotspot-edit-session-recovery.md` を更新する。設置者の登録、編集入口、Classroomの任意設定、メール貼付、停止・再開、Google再ログイン、移行・復旧を説明する。旧キーを通常の導入手順に残さない。
- [x] `docs/DEVELOPMENT.md` に権限表、エラーコード、原本と生成物、合成データでの試験手順を記載。メンバー管理とClassroomの表示箇所を後続の翻訳一覧に渡す。氏名・メール・班名は翻訳対象から除外する。`npm run check` でREADMEに依存する既存試験も照合する。主担当は T と U の統合後に全試験を再確認する。

### R1・R2　独立監査

- [x] **R1 / Gemini 4 Neon**　新しい作業ツリーでのビルドと試験、先生がクラスを選んで登録・停止する流れ、編集者の操作、モバイル、公開閲覧、性能と導入手順を検証する。
- [x] **R2 / Claude Code Opus 5.6**　本人と実行者の区別、管理者限定処理、全保存経路の権限表、停止の即時反映、所有者・添付保護、旧経路の廃止、名簿の扱いを差分と合成試験で監査する。両担当は該当箇所、再現条件、影響、未確認事項を返す。

### Z　完了判定

- [x] 主担当が指摘を再現する試験を追加し、独立修正を元の担当に並列で戻す。新しい同一SHAに対して `npm run validate`、`git diff --check` と影響範囲の再監査を実施する。
- [x] `docs/reviews/members-classroom.md` に監査結果と未確認事項を残す。本人識別が未確認の環境は学校導入不可と明示する。旧経路が有効なまま、または停止後に保存できる状態で移行を完了扱いにしない。
- [x] 主担当が検証済みのチェックと今回の変更だけをコミットし、作業ブランチへ通常プッシュする。SHA、試験、実機確認の範囲、監査、README変更、次の英語化で参照する原本を報告する。

## 実行記録

詳細は[担当・試験・監査記録](../../reviews/members-classroom.md)を参照。上の着手状況は起案時のもの。

- 2027-01-01　主担当は grampus の Orca 予約 run 8（Codex GPT-6.3 Astra xhigh 指定）。先行の統合検証・最終監査・プッシュを含む `e5f02fd` が origin と一致。別の担当が不在であることと、自分の予約の停止を確認。工程0で配布7本、外部39関数、アプリの呼出箇所26件を照合。
- 工程0　Node 464件、vendor、ブラウザ通常602件と別途撮影10件が成功。実画像5組の中央値は初回199.6 ms、移動165.2 ms、再訪151.5 ms。編集とプレビュー間で画像再取得・追加RPCなし。
- P1　Orca `hem-class-p1`、GPT-6.3 Astra high、`bd7ac12` → `6a534b5`。分割後 Node 467件成功。主担当が統合し、新規3件、生成物と基準7本の一致を再確認。
- P2　Orca `hem-class-p2`、GPT-6.3 Astra high、`bd7ac12` → `a6e7320`、統合 `cb01864`。4391・4392番で同一8件ずつ並列成功。主担当が統合後の生成一致と Node 470件を確認。
- P3　主担当が起動コマンドと開発手順を追加。`clasp -P .clasp.json.example status` で原本や試験を除く配布7本と照合。配布フィルターの試験も7本の明示指定に合わせた。
- P3　構成整理版 `93a97ea` をクリーンな状態で確認。主担当の `npm ci` → `npm run validate` は Node 470件、ブラウザ通常603件成功。撮影用も別途10件成功、配布7本一致、差分検査成功。
- C　Orca `hem-class-c`、GPT-6.3 Astra high、`e686b87` → `577b15a`。単独25件と Node 495件が成功。主担当も単独25件を再確認。実際の本人・実行者判定との結合は I、名簿登録と画面の確認は B・F 統合後。標準マニフェストには Classroom の指定なし。GAS の承認画面は未確認。
- A　Orca `hem-class-a`、GPT-6.3 Astra xhigh、`e686b87` → `8ca0a9d`。本人・親・設置者の照合14件、生成後484件成功。主担当も単独14件とCを含む509件を確認。許可済みの隔離先と複数テストアカウントが確認できず実環境は保留。
- B　Orca `hem-class-b`、GPT-6.3 Astra xhigh、`e686b87` → `fee6b6c`。名簿・班・停止と再開・取込19件、Node 489件成功。主担当も単独19件を確認。実際の管理者判定とCの接続は I で確認。
- I　主担当が `2011bad` にA・B・Cの組立と共通判定を実装。生成物で結合10件と全538件成功。氏名や名簿の返却を増やさず、編集入口用の表示情報・切替識別値、6種の拒否、ロック中の変更と書込0件を検証。公開関数は従来の39件のまま。Iの入口・保存と旧再認証廃止の判定は D・E の実経路との結合時に再確認する。
- E・F・H　Orca GPT-6.3 Astra、起点 `85f2221`。E xhigh `5bf1db4` は所有権・添付等52件、F high `f3ab40e` はメンバー画面15件と関連17件、H xhigh `3153d4c` は移行・基盤204件を各作業ツリーで確認。主担当が組立を統合し、移行と保存で所有者シートの定義・検査を共通化。画像削除・一括入力、旧認可経路、画面配線はD統合後に再確認する。隔離先での旧版停止・実保存拒否は未確認。
- D　Orca `hem-class-d`、GPT-6.3 Astra xhigh、`85f2221` → `042dfaa`。旧認可廃止と日英READMEの該当箇所を更新、仮接続の指定67件とブラウザ158件が成功。
- D・E・F・H 統合　主担当が管理者専用7関数と画面を接続し、外部42関数を照合。重複IDは写真削除前に曖昧な記録を除き、失敗時は写真を保持。配布用GASと合成サービスを接続した画面試験を追加。D 67件、E 52件、H 204件、全Node 600件、編集・名簿のブラウザ31件が成功。実環境項目は保留。
- B 追加確認　主担当の自己レビューで、停止と権限変更を同時に送ると画面とは異なりサーバーが受け付けることを再現。該当チェックを一度外し、同じ担当（Orca GPT-6.3 Astra xhigh、`8cd1244` → `172fa93`）に修正を戻した。主担当も名簿20件、全Node 601件の成功と書込0件を再確認して更新。
- U　Orca `hem-class-u`、GPT-6.3 Astra high、`8cd1244` → `ccd7179`。日英README、GASの作業手順、復旧、開発ガイドの5本を更新。担当はNode 600件・ブラウザ31件とリンクを照合、主担当はB追加修正を含むNode 601件を確認。Tとの統合後の全試験確認を残す。
- T　Orca `hem-class-t`、GPT-6.3 Astra xhigh、`8cd1244` → `ecd5c2a`。配布GASと合成サービスで通し9件を追加。Node 600件、通常ブラウザ643件、別撮影10件成功。公開の追加認証・名簿・Classroomと編集の定期通信は各0件。5組の実画像中央値（初回・移動・再訪）は205.5・166.1・162.0 ms。学校の隔離環境とスマホ実機は未確認。
- T・U 統合　主担当が `a3f47a4` で再生成し、`npm run validate` のNode 601件・通常ブラウザ643件と別撮影10件、開始点からの差分検査が成功。未確認の学校アカウント、Googleの承認、旧デプロイに依存する項目は保留。
- R1　Orca `hem-class-r1`、Gemini 4 Neon xhigh 設定、`881d554`。独立監査でNode 601件、ブラウザ172件、独自操作・性能・手順を確認。中2件・低3件の指摘で条件付き要修正。主担当が修正前にブラウザ9件の失敗と日英の説明差を再現。R1のチェックは監査の実施を示す。修正と再判定はZ。
- R2　Orca `hem-class-r2`、Claude Code Opus 5.6 xhigh（実行時照合）、`881d554`。Node 601件、通常ブラウザ643件、差分・合成試験。権限迂回・名簿漏えいは見つからず。下書きの消失2件と結果の案内・確定順・試験等に指摘。条件付き合格。実環境は未承認。
- Z 修正中　監査起点 `881d554` から元のOrca担当で修正。F high `9731c7e` は班名と警告幅、A xhigh `df3185c` は一時照合エラーの区別とアドレスの内部記号。主担当がブラウザ19件と本人・名簿28件を再確認。
- Z 修正中　監査起点 `881d554`。Orca GPT-6.3 Astra のE xhigh `f2cdf57` は対象単位の拒否、U high `d232192` は日英の削除・復旧・結果照合、C high `6747821` は選択対象外アドレスの除外を修正。主担当は該当候補の個別表示と全選択・確定、名簿の読取障害とデータ不整合の区別を結合。本人・名簿・移行・所有等136件と対象ブラウザ3件を確認。
- Z 修正中　Orca `hem-class-d`、GPT-6.3 Astra xhigh、`881d554` → `38d2300`。編集不可のマーカー操作、権限喪失・一時障害・成否不明の案内、シート更新の確定と後処理を修正。主担当の結合でNode 619件とブラウザ54件成功。
- Z 再監査　`dac4819` で主担当の `npm run validate` はNode 619件と通常ブラウザ657件成功。撮影10件と差分検査も成功。同一SHAの新しい子でGemini 4 Neon xhigh 設定（R1Z）とClaude Code Opus 5.6 xhigh（R2Z）がそれぞれNode 619件、ブラウザ54件と独自試験を実施。両者とも条件付き合格。主担当は親シートの一時障害等の指摘を再現し追加修正へ。
- Z 追加修正　`dac4819` 起点でOrca GPT-6.3 Astra のA xhigh `bb54a4d`（親シートの例外とアドレス末尾）、E xhigh `e56ac28`（所有記録の確定順）、F high `c32c4ae`（警告幅）を統合。主担当がNode 624件とブラウザ34件を確認。
- Z 追加修正　同じ起点でOrca GPT-6.3 Astra のU high `49f2beb`（日英手順と復旧）、D xhigh `7dd4491`（シーン更新の確定、権限喪失時などの画面）を統合。主担当の再生成とNode 630件、ブラウザ32件成功。
- Z 再確認　`184a7f4` でGemini 4 Neon xhigh 設定（R1Y、Node 630件・画面66件）はローカル合格。Claude Code Opus 5.6 xhigh（R2Y、Node 630件・画面44件と幅2件）は条件付き合格。主担当は認可後だけの親の読取失敗を再現し、写真完了後の警告も試験に追加。音声先読みの試験は `ee02f9b` で仮想時計に切り替え、5回連続成功。
- Z 再修正　Orca GPT-6.3 Astra のA xhigh `ee02f9b` → `cc6f65a`。認可後に起きた親シートの一時例外でも入力を保持。主担当が配布物を再生成し、Node 638件、写真追加と読取障害の画面7件で確認。
- Z 最終確認　`667eed9f873dcce61b0dd956310b098fcb3bfbf7` に対する主担当の全体検証はNode 638件、通常ブラウザ671件と別撮影10件、差分検査と配布7本の照合すべて成功。別々の新規の子でGemini 4 Neon xhigh（R1X、設定と本人の表示報告）とClaude Code Opus 5.6 xhigh（R2X、設定と実行時）が各Node 638件、画面64件と独自検査でローカル合格。R2Xの文書指摘を開発・復旧手順に反映し、Node 638件を再確認。実学校環境が必要なA・C・H・Tは未確認のまま。学校導入・本番切替・実移行は未承認。
