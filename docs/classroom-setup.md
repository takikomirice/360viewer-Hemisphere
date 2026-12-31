# Google Classroom から編集者を追加する（任意）

Classroom を使わない場合は、配布版の `appsscript.json` をそのまま使います。「その他 → メンバー管理」でメールアドレスを貼り付けてください。標準構成の高度なサービスは Drive v3 だけです。Apps Script の「概要 → プロジェクトの OAuth スコープ」で `classroom.` を含む項目がないことを確認できます。

## 設置者が連携を有効にする

学校の利用条件を確認し、まず隔離した試験環境とテスト用のクラスを使います。設置者本人がデプロイの実行者で、編集入口でも本人と識別できることが前提です。生徒に親スプレッドシートを共有する必要はありません。

1. 対象の Apps Script プロジェクトで、サービス追加前の「概要 → プロジェクトの OAuth スコープ」にある URL をすべて控えます。既存の `appsscript.json` も保存しておきます。
2. 「エディタ → サービス」の ＋ から **Google Classroom API** を選び、バージョン `v1`、識別子 `Classroom` で追加します。既存の Drive v3 は残します。Apps Script が作成したデフォルトの Cloud プロジェクトでは API も自動で有効になります。標準の Google Cloud プロジェクトに切り替えている場合は、紐付いたプロジェクトの Google Cloud コンソールでも Google Classroom API を有効にします。[Google の高度なサービス設定手順](https://developers.google.com/apps-script/guides/services/advanced)
3. 「プロジェクトの設定」でマニフェストをエディタに表示し、「エディタ → appsscript.json」を開きます。トップレベルの `oauthScopes` 配列に、既存の必要な URL をすべて残した上で、下表の3件を追加します。配列がない場合は、手順1の URL と下表の3件を合わせて新設します。明示した配列でプロジェクト全体の権限が決まるため、3件だけにすると Drive やシートなどにアクセスできなくなります。[Google のスコープ確認・設定手順](https://developers.google.com/apps-script/concepts/scopes)
4. 保存し、「概要」で追加されたスコープを確認します。設置者のアカウントで再承認し、変更を反映した試験用の編集入口で動作を確かめます。配布版の再適用時には、この環境固有のサービスとスコープを上書きしないよう確認してください。

| 追加するスコープ | 用途 |
|---|---|
| `https://www.googleapis.com/auth/classroom.courses.readonly` | 担当するクラスの一覧 |
| `https://www.googleapis.com/auth/classroom.rosters.readonly` | 選択したクラスの生徒一覧 |
| `https://www.googleapis.com/auth/classroom.profile.emails` | 生徒のメールアドレス |

[Google の名簿取込ガイド](https://developers.google.com/workspace/classroom/tutorials/import-rosters)に沿った読取専用の設定です。サービスの追加だけでは[メールアドレスの取得](https://developers.google.com/workspace/classroom/reference/rest/v1/userProfiles)に必要なスコープを確認できません。

## 選択と確認

「その他 → メンバー管理 → Classroomから追加」で、[自分が担当する有効なクラス](https://developers.google.com/workspace/classroom/reference/rest/v1/courses/list)を選びます。[生徒一覧](https://developers.google.com/workspace/classroom/reference/rest/v1/courses.students/list)で氏名とメールを照合し、追加対象、班、編集範囲、追加予定人数を確認して確定します。氏名が空欄の場合や同姓同名の場合は個別にメールを確認してください。

- **候補が変わった場合**（`ROSTER_CHANGED`）は、担当クラスと生徒を選び直します。登録の確認時と確定時に、担当、選択した生徒の所属とメールを再取得します。
- **メールアドレスの形式**が理由で選べない生徒は全選択からも除外されます。先頭が `-`、`+`、`'` のアドレスはメール貼り付けでも登録できません。ほかの生徒は個別に選択できます。
- **取得できない場合**（`CLASSROOM_UNAVAILABLE`）は登録を中止します。未設定、承認不足、メール欠落、ページ取得の失敗などが考えられます。設定と学校のアクセス制限を確認するか、確認済みのアドレスをメール貼り付けで追加してください。
- **登録は手動です。** Classroom への書き込みや招待メール送信はありません。退会や転校は自動反映されないため、メンバー管理で停止してください。候補の氏名やクラス ID はメンバー名簿に保存しません。
