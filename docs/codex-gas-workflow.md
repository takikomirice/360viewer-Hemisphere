# Hemisphere の原本から GAS の試験版を更新する

この手順の対象は、許可を得た隔離環境と合成データです。学校での本人識別、Google の承認画面、旧デプロイの停止、旧経路・停止後の保存拒否は未検証です。本人識別が未確認なら学校導入不可、移行が未確認なら本番切替不可です。実在の名簿は使いません。

## 送信先と原本を確認する

1. `git status --short` と `git branch --show-current` で作業状態を確認します。[開発手順](DEVELOPMENT.md)に従い、`src/server/`、`src/client/`、`src/i18n/` などの原本を編集します。直下の `Code.js`、`app.html`、`Ja.js` は生成物です。初回は `npm ci`、原本変更後は `npm run build:app` → `npm run validate` → `git diff --check` を実行します。
2. 設置者本人だけが所有・利用する親スプレッドシートから Apps Script を開き、親とスクリプトの ID、実行者、デプロイ一覧、公開範囲を照合します。共有ドライブや共有・公開された親には設置しません。既存ツアーは**反映前に**[移行手順](member-migration.md)に沿って書き込みを止め、全タブ、スクリプトとプロパティ、素材、一括入力先を非公開でバックアップし、復元できることを確認します。未移行のツアーへ一括反映しません。
3. `clasp login` の接続先を確認します。`.clasp.json.example` を元にローカルの `.clasp.json` を用意し、`scriptId` を試験用の親に紐付いたスクリプトの ID と照合します。認証情報、接続設定、実際の配布URL、名簿は Git や報告に含めません。

## 配布構成を選ぶ

- **英語のみ（7本）**　`Code.js`、`app.html`、`index.html`、`styles.html`、`delivery-lab.html`、`progressive-client.html`、`appsscript.json` を新しい送信用フォルダへコピーします。
- **日本語対応（8本）**　同じ版の `Ja.js` を1本加えます。Apps Script エディタでは `Code.gs` と `Ja.gs` です。日本語を外す場合は送信対象から `Ja.js` を除き、反映後のプロジェクトに `Ja.gs` が残っていないことを確認します。手作業で外す場合も削除するのは `Ja.gs` だけです。

## ソースを反映し、読み戻す

送信用フォルダに確認済みの `.clasp.json` と `.claspignore` をコピーし、そのフォルダで `clasp status` を実行します。許可リストは `Ja.js` も含むため、リポジトリ直下では通常8本が対象です。選んだ構成のファイルだけが対象か、大文字小文字も含めて確認します。既存のリモート変更、特に環境固有のマニフェストを照合してから、承認された試験先だけに `clasp push` します。差分が説明できない場合や送信がスキップされた場合は、強制上書きせずに対象と設定を再確認します。ソース反映だけでは公開中の版は変わりません。

標準の高度なサービスは Drive v3 です。Classroom を使う場合は[連携設定](classroom-setup.md)に従い、既存の権限を残して Classroom v1 と指定の3スコープを追加します。環境固有の設定を配布版で上書きしないように、送信用の控えで設定を合わせ、照合にも同じ控えを使います。標準版への Classroom 設定の混入を避けます。

照合はリポジトリ直下に戻って行います。リポジトリ直下での `clasp pull` は原本と生成物を上書きするおそれがあります。以下は新しい読戻し先を作る PowerShell の例です。送信前の控えを取る場合も別のフォルダを使います。

```powershell
$dir = "output/quality-audit/verified-$([guid]::NewGuid())"
New-Item -ItemType Directory -Path $dir -ErrorAction Stop
Copy-Item -LiteralPath .clasp.json -Destination $dir -ErrorAction Stop
Push-Location $dir -ErrorAction Stop
try {
  clasp -P .clasp.json pull
  if ($LASTEXITCODE -ne 0) { throw '読み戻しに失敗しました' }
} finally {
  Pop-Location
}
# 構成に合う一方だけを実行。例は英語のみ
npm.cmd run verify:gas -- $dir --pack=none
# 日本語対応なら代わりに次を実行
# npm.cmd run verify:gas -- $dir --pack=ja
```

PowerShell の `npm.ps1` が `--` を除去する場合に備え、例では `npm.cmd` を使います。他のシェルでは `npm run verify:gas -- <dir> --pack=none` または `npm run verify:gas -- <dir> --pack=ja` です。`<dir>` は新しい読戻し先です。[合成コピーでの練習](localization/README.md)もできます。

`verify:gas` はリポジトリ直下のファイルと比較し、欠落・不一致・英語のみでの `Ja.js` 残置を終了コード1で知らせます。引数省略時は照合元の `Ja.js` の有無で決まるため、必ず構成を指定します。BOM・改行・末尾の空白だけを正規化し、取得内容は実行しません。対象外ファイルは別に一覧で確認してください。環境固有のマニフェストがあれば不一致のまま進めず、送信前に承認した控えとその差分を照合します。

## 言語の追加と撤去

保存後に親シートを開き直します。Web は既存の試験用デプロイを新バージョンに更新して開き直します。初回は両方とも英語です。日本語対応版では Web 左上の地球アイコン → **Language → 日本語**、親シートは **Hemisphere → Switch to 日本語** で別々に切り替えます。Web はブラウザ別、シートは利用者別で、作品は翻訳されません。撤去後は保存済みの `ja` があっても英語で開き、切替項目がないことを確認します。

新規の `config`、`info`、一括入力の英語見出しと既存日本語見出しは共存できます。タブ名や列順を変更しません。`済` と `done` はどちらも取込済みです。旧コードへ戻す場合は、隔離コピーで英語見出し・`done`・メンバー権限への対応を先に確認し、非対応版を新形式のシートに接続しません。

## 試験版での設置・移行と確認

- **新規**は空の親を開き直し、設置者本人が「Hemisphere → Set up or update」（日本語は「初期設定・更新」）で唯一の管理者として登録します。GAS の Drive・Sheets・外部接続などの承認は clasp のログインと別です。Classroom なしでは関連の承認が要求されないこと、連携時は設置者が担当する有効な試験クラスだけを取得できることを確認します。
- **既存**は「Hemisphere → Inspect before migration (read only)」（日本語は「移行前の点検（読取のみ）」）で照合し、全旧デプロイを停止または更新します。旧URLと移行前から開いているタブの両方で保存が拒否され、シート・Drive・一括入力先が変わらないことを確認してから「Migrate an existing tour or resume migration」（日本語は「既存ツアーを移行・再開」）を実行します。中断時は同じ本人・親・スクリプトで再点検し、[復旧手順](member-migration.md)に従います。旧版を再公開しません。
- **配布条件**は設置者として実行し、試験を許可された範囲に限定します。試験版の `/exec` を `config` の `WEB_APP_URL` に設定し、公開閲覧・埋め込み・QRには `?mode=public` を使います。編集は登録した Google アカウントで `/exec?mode=edit` を直接開きます。Google のログインが切れたら同じアカウントで再ログインし、同じ入口を開き直します。
- **本人別の確認**では同じ試験版を別ブラウザで開き、設置者だけがペン →「その他の操作 → メンバー管理」を使えることを確認します。「メールで追加」で試験用アドレスを貼り付けるか、「Classroomから追加」で生徒を選び、班・範囲・人数を確認して登録します。未登録・本人不明・匿名は閲覧のみ、登録直後の初期範囲は本人の作品のみです。個人と班を停止し、開いたままのタブでも保存が拒否されること、両方を再開して開き直すと編集できることを確認します。[保存結果が不明な場合](hotspot-edit-session-recovery.md)は再送前に結果を照合します。

ソースの一致、開発用プレビュー、設置者単独の成功だけでは学校での本人識別や移行完了を判断できません。実環境の未確認項目を残し、本人を識別できない場合は公開閲覧に限ります。
