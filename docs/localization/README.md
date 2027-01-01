# Hemisphere language packs · 言語パックと翻訳

[English setup](../../README.md#quick-start) | [日本語の導入手順](../../README.ja.md#はじめに) | [文言と保存データの一覧](coverage.md)

## Install or remove Japanese

English is built in. Use **five files** from one release. Copy `Code.js` as `Code.gs` in Apps Script, the three HTML files below with matching names and `appsscript.json` as the manifest. For Japanese, add `Ja.js` as `Ja.gs` (**six files**). To remove Japanese, delete only `Ja.gs` in the target project. Keep the generated files in your checkout.

Save and reopen the spreadsheet. For the web app, update the existing deployment to a new version and reload the page. With no preference, both start in English. Without a valid pack, both use English even when `ja` was saved. Restoring the pack can restore that preference.

| Interface | Select Japanese | Select English | Saved for |
| --- | --- | --- | --- |
| Web | Press **文/A** at the top right | 右上の **文/A** をもう一度押す | Browser storage (`hemisphere.language`), or this page only if blocked |
| Sheets | Hemisphere → Switch to 日本語 | Hemisphere → English に切り替える | Current user in Apps Script User Properties |

Choices are independent. Neither one changes shared cells, tour content, access or links. New `config`, `info` and bulk input sheets use English headers. Keep existing Japanese sheets, column order and tab names, including `シート1`. Both `done` and `済` mark imported rows. Test older code against copies first. Never attach an incompatible version to new data.

## 配布と切替

[新規設置](../../README.ja.md#はじめに)では英語版の5本を用意します。同じ版の日本語パック `Ja.js` を追加すると計6本です。Apps Script でスクリプトは `Code.gs` と `Ja.gs` です。HTML 3本（Index、Styles、App）とマニフェストは配布ファイルと同名です。撤去は配布先の `Ja.gs` だけを削除します。リポジトリの生成物は残します。

追加・撤去後は保存して親シートを開き直し、Web は既存のデプロイを新バージョンに更新して開き直します。初回はどちらも英語です。上表のとおり Web はブラウザ別、シートは利用者別に設定します。埋め込みで保存が制限されても、ページ内では切り替えられます。パックがない場合や辞書検査で無効になった場合は、保存値が `ja` でも英語に戻り、切替項目は表示されません。再追加すると保存済みの選択が戻ることがあります。

作者が入力した名称、解説、リンク、クイズ、写真、音声やファイル名は翻訳しません。言語の切替で共有セルは変わりません。新規の `config`、`info`、一括入力用シートは英語見出しで、既存の日本語シートと共存できます。列順や `シート1` などのタブ名を維持してください。一括入力の H 列は `done` と `済` をどちらも取込済みとして扱い、既存値を上書きしません。

言語だけを戻す場合はパックを外します。旧コードへ戻す場合は、非公開バックアップと隔離コピーを使い、英語見出し・`done`・メンバー権限に対応することを先に確かめます。非対応版を新形式のシートに直接接続しません。[既存ツアーの移行・復旧](../member-migration.md)も確認してください。

## Local verification · ローカル照合

Run from the repository root after `npm ci`. This example uses only a fresh local copy. No Google account or deployment is involved.

次の PowerShell 例はリポジトリ直下で実行します。新しい合成コピーを作り、追加・撤去を順に試します。`npm.ps1` が `--` を取り除くことがあるため `npm.cmd` を使います。

```powershell
$dir = "output/quality-audit/pack-$([guid]::NewGuid())"
New-Item -ItemType Directory -Path $dir -ErrorAction Stop
$base = 'Code.js', 'Index.html', 'Styles.html', 'App.html', 'appsscript.json'
Copy-Item -LiteralPath $base -Destination $dir -ErrorAction Stop
npm.cmd run verify:gas -- $dir --pack=none
if ($LASTEXITCODE -ne 0) { throw 'English copy failed' }

Copy-Item -LiteralPath Ja.js -Destination $dir -ErrorAction Stop
npm.cmd run verify:gas -- $dir --pack=ja
if ($LASTEXITCODE -ne 0) { throw 'Japanese copy failed' }

Remove-Item -LiteralPath (Join-Path $dir 'Ja.js') -ErrorAction Stop
npm.cmd run verify:gas -- $dir --pack=none
if ($LASTEXITCODE -ne 0) { throw 'Removal failed' }
```

Expect 5, 6 and 5 `match` lines for English only, Japanese added and Japanese removed, respectively. In other shells use `npm run verify:gas -- <dir> --pack=none` or `npm run verify:gas -- <dir> --pack=ja` with the path of the copy. In PowerShell use `npm.cmd run verify:gas -- <dir> --pack=none` or `npm.cmd run verify:gas -- <dir> --pack=ja`.

`match` が英語版で5件、日本語パック追加後に6件、撤去後に5件出ることを確認します。照合元はリポジトリ直下です。読戻し先のスクリプトは `.js` で揃えます。`--pack=none` は `Ja.js` の残置、`--pack=ja` は欠落や差異があれば失敗します。指定を省くと照合元の `Ja.js` の有無で決まります。旧 `delivery-lab.html` と `progressive-client.html` の残置も検出します。それ以外の対象外ファイルは検査しないので、[GAS 更新時](../codex-gas-workflow.md)は対象一覧も確認します。

## Editing translations · 翻訳を変更する

Edit pairs of English and Japanese entries under [src/i18n](../../src/i18n). Preserve IDs, placeholders and both plural forms. The current loader supports one optional language (`ja`). Adding a third language would also require changes to the loader, language selectors, persistence and tests.

1. [文言の一覧](coverage.md)から対象を探します。`common` は共通、`view` は閲覧、`edit` は編集（`edit.manage.*` は設置者）、`server` はサーバーとシート用です。各区分の `.en.json` と `.ja.json` を対にして編集します。
2. `[id, text]` 形式を使い、名前付き変数（例 `{name}`）の名前と出現回数を揃えます。件数表現は `one` と `other` の両方に `{count}` が必要です。公式辞書は全 ID を揃えます。実行時に有効な部分辞書で欠落した ID は英語で補います。重複、未知の ID、空の訳文、変数の不一致は無効です。
3. `npm run i18n:sync` で `Code.js` と `Ja.js` を再生成し、`npm run i18n:check` で照合します。画面の原本も変更した場合は `npm run build:app` で `App.html` を含めて生成します。生成物を直接翻訳しません。
4. `npm run check` と `npx playwright test tests/browser/i18n-` で検証します。手動確認には `npm run preview:ui` のローカル環境で `?mode=public&pack=none` と `?mode=edit&pack=ja` を使えます。`pack` は試験用で、配布 URL や QR に付けません。
