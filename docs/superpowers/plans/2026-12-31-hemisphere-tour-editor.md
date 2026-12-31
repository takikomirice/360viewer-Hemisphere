# Hemisphere 全面ツアーと編集パネルの実装計画

> **実行担当へ**　`superpowers:executing-plans` と Orca の `orchestration` を使用する。工程番号は参照用。下の依存関係に沿い、開始条件を満たした独立作業は並列で実装・検証する。

**Goal**　写真を全面に保ち、作成者がスポットを編集した視点のまま、閲覧者からの見え方を確認できるようにする。

**Architecture**　閲覧と編集でビューア、写真一覧、移動処理を共有する。既存のフォームを画面端に重ね、権限、保存、添付の処理を引き継ぐ。一覧の開閉で画像領域を再計算する処理と、全件の画像先読みを取り除く。

**Tech Stack**　Google Apps Script、HTML/CSS、既存のJavaScript、Pannellum（本体2.5.6、モック2.5.7）、Node.js、Playwright。

**Spec**　[画面と操作の仕様案](#画面と操作の仕様案)と、`18b9dc1` の[小型化済み閲覧モック](../../mockups/tour/preview.htm)。2026-12-31 時点の計画で、進捗は実行記録と各工程のチェック欄に記す。

## 画面と操作の仕様案

**PCでは右端に寄せる。** 左には編集ツールだけを置き、中央を見回す操作と分ける。クリック位置に合わせて入力欄が毎回動く問題も解消できる。左右切り替え設定は初版では作らず、端の余白や幅はCSSで調整する。

```text
［Hemisphere］［編集中］                   ［プレビュー］［…］
  ＋ 追加                                   ┌ 解説を編集   × ┐
  写真管理                                 │ タイトル       │
  その他          写真は全面のまま          │ 説明           │
                       ◎                   │ 写真・音声     │
                                           │ リンク・外観   │
                                           │ 位置を調整     │
                                           └ 取消     保存 ┘
```

- 通常時はモックの下部バー「前・場所名と番号・次・一覧」を共用。編集フォームを開くと一覧を閉じ、下部バーと左ツールを隠す。保存・取消後は元の操作に戻る。音声編集は既存の専用画面を保つ。
- 提案値は幅701px以上で右から12px、幅340px。700px以下では下部シート。見出しと保存・取消は固定し、本文だけスクロールする。右端の対象が隠れたら「位置を調整」でパネルを畳み、対象を動かせる。画面幅が変わっても入力し直しは不要。
- 左上の「編集中」と編集ツールの選択色だけを橙にする。閲覧は青。追加指定のリキッドガラス調を、解説・編集パネル、クイズ、名前・移動先の吹き出し、ホットスポットの操作メニューや位置調整の操作列にも適用する。背面の写真が透けるぼかし、細い縁と控えめな光沢を既存のガラスとそろえる。入力欄は単色のまま、通常文字は明暗両テーマでコントラスト比4.5以上を保つ。ぼかし非対応時も読める背景を用意し、全画面のフィルターや常時アニメーションは使わない。ライト・ダークに対応。PCの上部40px、下部46px、移動マーカー外径32px（追加要望で38pxから縮小）、ガラス背景はライト `#f5faff70`、ダーク `#0c192b88`。解説・クイズもモックでは32px、本体では従来の小さなマーカーを拡大しない。マーカーのタッチ領域は44px以上を目安にし、隣の操作を妨げない。
- 「プレビュー」は保存済みの状態を確認する。切替そのもので写真、向き、ズームを変えない。プレビュー中に移動した場合は、戻った時点で見ている場所を編集する。フォーム表示中は保存か取消を先に行う。未保存の内容を暗黙に捨てない。
- 戻す・やり直すの初版は未保存の位置調整に限定し、文字入力はブラウザ標準を使う。添付削除や保存済み変更を巻き戻す履歴は別途設計する。ロゴ制作、現在地連動ミニマップは保留。既存の2D案内図とジャンプは維持する。

### 閲覧時のホットスポット表示（確定）

**名前はスポットのそばに、詳細は画面端のパネルに表示する。** 公開閲覧、内部閲覧、編集者のプレビューで同じ操作にする。編集時はスポットを選ぶと編集フォームが開く。

| 操作・種類 | 表示と挙動 |
|---|---|
| ホバー・キーボードフォーカス | マーカーの近くに小さなガラス調の吹き出しで名前だけを表示。画面端では内側へ寄せ、離れたら消す。 |
| 解説の選択 | クリック、タップ、Enter、Spaceで選択し、そのマーカーだけを強調する。タッチでは最初のタップで詳細を開く。短い説明だけのスポットも同じ扱い。 |
| 詳細パネル | 幅701px以上では右端、700px以下では下から開くシート。タイトルと閉じるボタンを固定し、写真、音声プレイヤー、説明、リンクをあるものだけ順に並べる。 |
| 見回し・別のスポットの選択 | パネルを開いたまま背景をドラッグできる。別のスポットを選ぶと同じ位置で内容と強調を切り替える。パネルは常に1枚。視点やズームは自動で変えない。 |
| 写真・音声 | 写真を選ぶと拡大し、閉じると同じ解説に戻る。音声は手動再生。選択変更、パネルを閉じる操作、シーン移動で前の音声を止める。 |
| クイズ・シーン移動 | クイズは中央のフリップカードで開く。移動は矢印のそばに行き先を示し、選ぶと直接移動する。いずれも開いていた解説は閉じる。 |

「×」またはEscで解説を閉じ、選択の強調を解除する。写真拡大中のEscは拡大表示だけを閉じる。スマホでのシートの高さ調整は追加候補とし、初版は本文のスクロールで長文を読めるようにする。

## 共通制約

- `canEdit` は権限、`isEditMode` は現在の操作状態。`public`、`internal`、編集キー不正・未指定では編集を許可しない。共有URL、QR、埋め込みに編集キーやトークンを含めない。
- 既存のシート列、Drive構成、画像ID、保存API、配信経路、編集URLの初期モードを維持する。モック写真・ライブラリを本体へ同梱しない。新しい依存やGASファイルは追加しない。
- 360°・2D、単一画像・フォルダの各対応範囲を維持する。編集に必要な添付、共有、一括入力、Drive、写真管理、画質、ジャイロ、全画面、エラー復旧を消さない。新しいボタンは名前、フォーカス表示、キーボード操作を備える。
- 2026-12-31 の追加指定により、当初の単独実装から Orca ワーカーによる並列実装と別モデルの独立監査に変更。主担当が統合、計画書の更新、作業ブランチへの通常プッシュを行う。本番反映は含めない。

## 担当モデルと推論強度

主担当は **Codex GPT-6.3 Astra（`xhigh`）**。各工程の実装・試験・指摘修正を下表の Codex ワーカーに割り当て、監査は各工程で別の読み取り専用ワーカーに依頼する。表の強度を `--effort` に指定する。

| 工程 | 開始条件 | 実装担当・強度 | 監査担当・強度 | 監査で確認する完了条件 |
|---|---|---|---|---|
| 1 基準計測・編集モック | 開始時。計測と試作は別担当 | GPT-6.3 Astra 計測 `medium`、試作 `high` | Gemini 4 Neon `high` | 比較条件が再現でき、PC・スマホで画角が変わらず保存と取消に手が届く |
| 2 フォルダ移動 | 1と同時に開始 | GPT-6.3 Astra `high` | Gemini 4 Neon `high` | 連打・遅延・失敗時に履歴が崩れずホームに戻れる |
| 3 共通UI | 1・2の統合後 | GPT-6.3 Astra `xhigh` | Gemini 4 Neon `xhigh` | 画角とタッチ操作を維持し、写真管理と公開表示の権限が混ざらない |
| 4 軽量化 | 3の統合後、5と並列 | GPT-6.3 Astra `xhigh` | Gemini 4 Neon `xhigh` | 取得件数の目標を満たし、古い応答の排除と取得失敗時の代替経路が機能する |
| 5 編集・閲覧パネル | 3の統合後、4と並列 | GPT-6.3 Astra `xhigh` | Claude Code Opus 5.6 `xhigh` | 閲覧時の見回し・選択切替で表示と音声が混ざらず、編集中の端末回転・保存失敗・再認証で入力と添付が失われない |
| 6 位置調整 | 5の統合後、7と並列 | GPT-6.3 Astra `high` | Gemini 4 Neon `high` | 360°・2Dで座標が正しく、取消時0回、保存時1回の書き込みになる |
| 7 プレビュー | 5の統合後、6と並列 | GPT-6.3 Astra `xhigh` | Claude Code Opus 5.6 `xhigh` | 編集権限、未保存状態、共有URL、視点が保護される |
| 8 統合検証・記録 | 4・6・7の統合後 | GPT-6.3 Astra 検証 `high`、記録 `medium` | Gemini 4 Neon `xhigh` と Claude Code Opus 5.6 `xhigh` を並列 | Gemini は表示・性能・操作、Claude は保存・権限・回帰を最終差分で確認する |

### 起動時の選択

- Codex は `--agent codex --model gpt-6.3-astra`、Gemini は `--agent antigravity --model gemini-4-neon`。この環境の Orca で両モデルと表の強度を確認済み。
- Claude Code は `--agent claude`。計画作成時はモデル一覧を取得できなかった。実行時に `orca agent models --environment local --agent claude --json` 等で **Opus 5.6** の正確なIDと強度を確認して指定する。確認・起動できなければ、その監査を **Gemini 4 Neon `xhigh`** に割り当てる。工程8でも観点ごとに独立した2人で監査する。
- Gemini が使えなければ確認済みの Claude Code Opus 5.6 で同じ強度を使う。どちらも使えない場合、該当監査は未完了のまま独立作業を続ける。別バージョンや実装者の自己レビューで監査済みにはしない。

## 並列実行と合流

```text
1 基準計測 ──┐
1 編集モック ├─→ 3 共通UI ┬─→ 4 軽量化 ────────────────────┐
2 移動修正 ──┘            └─→ 5 編集パネル ┬─→ 6 位置調整 ─┼─→ 8 統合検証
                                           └─→ 7 プレビュー ┘
```

1. **着手**　同時に最大4ワーカーを目安に起動する。工程1の計測は `18b9dc1` に固定し、工程2の変更を取り込まない。工程5が先に完了したら4の終了を待たずに6・7を開始する。独立した監査も空き次第並行する。
2. **作業場所**　書き込み担当ごとに Orca の `--worktree new-child` と `--base-branch` で合流済みの起点を明示し、開始SHAを照合する。実装担当にはこの計画、担当工程、変更範囲、試験、完了条件を渡す。ワーカーは担当差分だけをローカルコミットし、計画書の編集とプッシュは主担当に集約する。
3. **変更範囲**　1の計測担当は結果文書、試作担当はモックとその試験、2はフォルダ処理を担当。3で一覧開閉とフォーム保護の呼び出し方を確定する。4は一覧・取得処理、5はフォーム・解説だけを変更する。6は座標・履歴、7はモード切替・テスト用ビューアを担当。`responsive-layout.spec.js` には別々の試験を追加し、共通ヘルパーなど同じ箇所の変更は主担当が一度だけ統合する。
4. **試験の分離**　依存未導入の各作業ツリーで `npm ci`。ブラウザ試験はワーカーごとに異なる `UI_HARNESS_PORT` を設定する。4173固定のURLを使う `scene-sidebar-media.spec.js`、`google-progressive.spec.js` と全件試験は4173の担当を一度に1人に絞る。工程8では同じ統合SHAでNode・ベンダー確認、ブラウザ回帰、文書の下書きを並行し、速度の比較計測は負荷の高い試験と時間を分ける。
5. **監査と修正**　各工程の「コミット」はワーカー側の提出点。主担当は差分と試験結果を確認し、監査担当に起点・提出SHA、対象範囲、上表の観点を渡す。監査担当はコードを変更せず、判定・根拠・問題箇所・再現手順を返す。要修正なら元のCodex担当が修正・再試験し、修正後のSHAで再監査する。
6. **合流**　担当の試験成功と監査の指摘解消を主担当が確認してから作業ブランチへ統合する。競合解消で挙動が変わる場合は関連する工程の試験・監査を再実施する。工程8の最終監査は全変更と計測記録を含むローカルコミットを対象にし、両観点の合格後にプッシュする。
7. **記録**　主担当は検証できたチェック欄をその都度更新する。下表には実際の担当、モデル・強度、提出SHA、検証結果と監査判定を記録する。分担やモデルを変えた場合は理由も残す。

| 工程 | 実行記録 | 監査・合流の確認 |
|---|---|---|
| 1 | Astra medium 計測 `18b9dc1`→`ed04692`（照合8件）、Astra high 試作 `391110f`→`6d1cadc`→`9783434`→`3e126f0`→`5d3ebf6`（15件成功） | 計測と試作を別々の Gemini 4 Neon high が監査。軽微な3点修正とガラス調の追加も再監査合格、統合済み |
| 2 | Astra high `391110f`→`ed0d2f6`→`80c5fb8`。指摘を再現した9件を含むブラウザ21件、Node 103件成功 | Gemini 4 Neon high の3点を修正し再監査合格。`1479d84` 統合後も21件成功 |
| 3 | Astra xhigh `0d01fc8`→`ab59446`→`05cb66c`→`6bf887e`。対象357件成功、撮影用10件除外。修正後107件、Node 460件、vendor 成功 | Gemini 4 Neon xhigh の5点を修正。公開カードは幅390で94×86.1、1360で122.4×105px。編集時は操作域確保のため高さ最低88px。再監査合格、`2523baa` 統合後のブラウザ375件成功、撮影専用10件除外 |
| 4 | Astra xhigh `a22e0ed`→`ea1b2df`→`1d500a0`。ブラウザ31件、Node 34件成功。再訪時の直リンク失敗5件すべてGASへ切替 | Gemini 4 Neon xhigh 再監査合格。`38ea002` 統合後もブラウザ31件、指定Node 28件成功 |
| 5 | Astra xhigh `a22e0ed`→`8aa1b6b`。ブラウザ294件＋追加14件、撮影用10件除外、Node 460件、vendor成功。全モードの下部案内を撤去 | Claude Code Opus 5.6 xhigh に監査依頼 |
| 6 | 未着手 | 未確認 |
| 7 | 未着手 | 未確認 |
| 8 | 未着手 | 未確認 |

実行時の指定により英語化・日本語翻訳は別計画で扱う。開始時の Node 試験は460件成功。Orca の Claude 一覧は初回取得できなかったが、工程3の提出後に `claude-opus-5-6` と `xhigh` の対応を確認した。

## レビューの重点

| 入力・状況 | 保証する挙動 | 試験 |
|---|---|---|
| 右端で追加し、入力中に端末を回転 | 座標と入力・添付が残り、保存が押せる | 5、6 |
| フォルダ連打、応答遅延、別階層からホーム | 履歴と表示が一致する | 2 |
| 幅650pxで開閉を連打、読込失敗 | 写真と読込表示に空白が生じず再試行可能 | 3 |
| 100枚の一覧、通信節約、古い応答 | 画面外の一括取得と別フォルダへの誤表示を防ぐ | 4 |
| 保存失敗、権限不足、プレビュー往復 | 下書き保護、編集操作の非表示、視点の維持 | 5、7 |
| 解説を開いて見回し、添付の読込中に別のスポットを選択 | パネルの位置を保ち、選択、本文、写真、音声が最新のスポットに揃う | 1、5、7 |

## 変更先と進め方

| 対象 | 責務 |
|---|---|
| `docs/mockups/tour/preview.htm`、`pack.cjs` | 先に操作を試す独立モックと既存の配布用HTML生成 |
| `index.html`、`styles.html` | 既存の操作要素・フォームを移設。共通の配色、端への配置、画面幅への対応 |
| `app.html` | 移動と一覧、先読み、フォーム、位置調整、モード切替。音声ベンダー領域は変更しない |
| `tests/browser/`、`tests/*.test.js` | 実際のクリックと状態変化、通信回数、データ保護。旧配置の検査は新しい挙動の検査へ置換 |
| `README.md`、`README.en.md`、新規 `docs/tour-editor-results.md` | 操作手順、比較条件、計測結果、未確認事項 |

以下の工程は[並列実行と合流](#並列実行と合流)に従う。各工程内では失敗を再現してから修正と検証を行う。

### Task 1　比較元を記録し、編集画面をモックで試す

**対象**　`docs/mockups/tour/preview.htm`。既存の `panels(open)`、`go(i)`、`viewer` を利用。新規試験 `tests/browser/tour-mock.spec.js` は `output/playwright/Hemisphere.html` をファイルURLで開く。

- [x] **基準値を記録**　計測専用の作業ツリーで工程8の比較条件を使い、`18b9dc1` での通信数、カード挿入数、待ち時間を `docs/tour-editor-results.md` に残す。幅390pxで一覧を閉じて画像100件、幅1360pxで公開用カード100件の追加を `MutationObserver` で数える。添付のないジャンプ20件は `saveData=true`、`delivery=base64`、`hotspotPrefetch=0` で前景以外の画像要求を数える。計測担当は結果文書だけをコミットし、試作担当とは別に報告する。
- [x] **試験を追加**　`編集パネルを開閉しても画角が変わらない`。モックで「編集」→「＋」→写真を選択。幅1360で `expect(Math.round(panel.x + panel.width)).toBe(1348)`、幅390で下端が表示領域に収まる。開閉前後で `expect(after.pano).toEqual(before.pano)`。閲覧状態で従来の6地点移動も確認する。
- [x] **失敗を確認**　`node docs/mockups/tour/pack.cjs` 後に `npx playwright test tour-mock`。編集入口が未実装で失敗する。
- [x] **試作**　右端・下部で同じフォームを使い、解説、写真、音声、移動、クイズの配置と位置調整時の折り畳みを試す。「モック・保存はこの画面のみ」と明示。メモリ内のサンプルで編集とプレビューを往復し、GASは呼ばない。
- [x] **閲覧操作の試作**　同じ写真に短い説明だけのスポットと添付付きのスポットを置く。名前の吹き出し、選択の強調、開いたままの見回し、別のスポットへの切り替えをPCとタッチの両方で確認する。
- [x] **確認**　再生成と同じ試験で成功。1360×810、390×844、横向き844×390で、上部・保存欄・選択点の重なりを確認する。新規試験は `beforeAll` で `pack.cjs` を呼び、単独でも動くようにする。
- [x] **コミット**　`git commit -m "Prototype edge-mounted hotspot editing"`。

- [x] **追加要望**　モックのホットスポットを一回り縮小し、選択時の視認性とタッチ操作を再検証する。

- [x] **追加の監査所見**　工程3と並行して試作担当がリンクの入力エラー表示、上部での吹き出し位置、ドラッグ判定境界を調整し再試験・再監査する。

- [x] **ガラス調のモック**　追加指定を反映し、試作担当が工程3と並行して透過・可読性・操作を再検証し、独立監査を通す。

### Task 2　移動とフォルダ履歴を安定させる

**対象**　`app.html`、`tests/browser/folder-cache.spec.js`。既存の `folderStack`、`homeImageId`、`getRootSceneImageById(images, sceneId)` を使う。

- [x] **試験を追加**　`子フォルダを二度押しても履歴は一段` で `navigateToFolder` を遅延し、`expect([calls, depth]).toEqual([1, 1])`。失敗時は深さ0で再試行可。ルート画像を含まない子を2階層用意し、ホーム後に `expect([currentFileId, depth]).toEqual([rootHomeId, 0])`。戻る・更新と競合しても古い一覧が復活しない。
- [x] **失敗を確認**　`npx playwright test folder-cache`。現状の二重登録とホームの無反応を再現する。
- [x] **修正**　`openSubfolder(folderItem)` の履歴追加は取得成功時だけにする。取得中は一覧の再移動・更新・並べ替えを抑止し、失敗時も解除。ホーム操作で進行中の子取得を無効化し、`goHome()` は最上位の保存済み一覧からホームを探して復元する。フォーム保護を先に通す。
- [x] **確認**　同試験で新旧ケースが成功し、手動更新後の再同期とキャッシュ再利用の区別を維持する。
- [x] **コミット**　`git commit -m "Keep folder history and home navigation consistent"`

- [x] **監査指摘の修正・再試験**　一覧更新中にフォームを開いた場合の下書きと更新ボタン、取得中のメニュー、ホーム拒否時の処理順を検証する。
- [x] **再監査**　上記3点の解消を確認する。

### Task 3　閲覧・編集共通の全面ビューアと写真一覧

**対象**　`index.html`、`styles.html`、`app.html`。主試験は `tests/browser/responsive-layout.spec.js`、`scene-sidebar-media.spec.js`、`scene-controls-loading.spec.js`。旧幅と常時表示を前提とする `tests/mobile-public-ui.test.js`、`tests/scene-sidebar-media.test.js`、`tests/responsive-layout.test.js` と、写真一覧を直接操作するブラウザ試験も同じ工程で移行する。

- [x] **試験を追加**　`一覧の開閉は写真の矩形に影響しない`。320、600、601、650、700、701、1360pxで360°と2Dを開き、3回連打後に `expect(after).toEqual(before)`。読込中の `#loading` と `#scene-transition-overlay` は左端0、幅は画面幅。失敗後も再試行可。単一画像では移動バーなし、空フォルダでは一覧・戻る・アップロードに到達できる。
- [x] **失敗を確認**　`npx playwright test responsive-layout scene-sidebar-media scene-controls-loading` で幅ずれと新操作の不足を確認する。
- [x] **共通化**　`#scene-list` は1つの横スクロール一覧に移し、`setSceneListOpen(open: boolean): void` で開閉、選択中カード、Esc、フォーカス復帰を扱う。左右の幅保存・リサイズ、開閉タイマー、`with-sidebar`、各読込処理の左位置指定を削除。上部操作、下部バー、編集中バッジを写真に重ねる。安全領域を考慮し、動きを減らす設定では開閉アニメーションを省く。
- [x] **マーカーの小型化**　360°と2Dで表示サイズとタップ領域を分け、拡大せずに小さく見せる。解説・クイズ・移動の選択とフォーカスを確認する。
- [x] **移動を接続**　`stepScene(delta: -1 | 1): void` は表示順にフォルダを除外して循環。表示画像が一覧外なら前後を無効にし、一覧とホームは残す。写真選択と同じ `loadScene` へ渡し、ジャンプ時だけ既存の振り返りを使う。新操作も `guardHotspotFormOperation`、読込・保存中の制御、背景クリック除外に追加する。
- [x] **写真管理**　編集時の「⋯」から追加・設定・ホーム・プロパティ・確認付き削除を維持。横方向の並べ替えと狭い画面用の前後移動を既存の `saveSceneOrder` に接続し、失敗時は元の順に戻す。現在のフォルダのDriveと添付用Driveを区別する。`reorderScenes` 失敗時は `expect(afterIds).toEqual(beforeIds)` で表示順と内部順の両方を検査する。
- [x] **確認**　上記に加え `node --test tests/mobile-public-ui.test.js tests/scene-sidebar-media.test.js tests/responsive-layout.test.js tests/scene-foundation-ui.test.js` が成功。順序保存失敗、公開画面の管理操作不可、共有・QR、画質、ジャイロ、全画面、テーマも回帰試験に残す。既存の一覧操作テストは先に一覧を開く形に直し、`npx playwright test folder-cache thumbnail-delivery metadata-prefetch` も通す。
- [x] **コミット**　`git commit -m "Overlay shared tour navigation and scene tools"`。

- [x] **監査指摘の修正・再試験**　2Dの操作部クリックによる誤保存、空の操作枠、初期バッジ、ホバー、開閉時の同期を修正する。
- [x] **再監査**　5点の解消を確認する。

- [x] **サムネイルの実寸**　追加指摘を受け、幅390px・1360pxでモックと比較。カード幅を `clamp(94px,9vw,124px)` とし、写真比率・名前・間隔に合わせる。公開時は更新だけの上段を省き、更新操作は維持する。

### Task 4　表示する写真を優先し、不要な取得を減らす

**対象**　`app.html` の `buildSceneSidebar(images)`、`startSceneThumbnailQueue()`、`preloadJumpScenes(hotspots)`。試験は `tests/scene-sidebar-media.test.js`、`tests/browser/thumbnail-delivery.spec.js`、`tests/browser/metadata-prefetch.spec.js`、`tests/browser/hotspot-prefetch.spec.js`。

- [x] **試験を追加**　`100枚を閉じた一覧で一括取得しない`。公開閲覧で初回の一覧を閉じ、`expect(thumbnailRequests).toHaveLength(0)`。開いたら可視カードと左右各1枚以内、同時2件以下。末尾までスクロールして最後の画像が表示される。通信節約・2G・先読み無効でジャンプ20件を与え、前景以外は `expect(jumpImageRequests).toHaveLength(0)`。
- [x] **失敗を確認**　`npx playwright test thumbnail-delivery metadata-prefetch hotspot-prefetch`。表示前の先読みと全件取得を確認し、サムネイル、原画像、マーカー情報の要求を別々に数える。
- [x] **一覧を整理**　一度だけ整列してカードを作り、初期描画の再挿入・仮SVG生成を削る。`arrangeSceneItemsInDom` の利用は実際の並べ替え・復旧に絞る。`IntersectionObserver` で一覧を基準に対象を絞り、閉じると新規取得を止める。再表示・フォルダ変更で監視をリセットし、古い応答の排除、キャッシュ、編集時の縮小画像生成、直リンク失敗時のGAS取得は維持。空・未表示時にはタイマーを回し続けない。
- [x] **先読みを整理**　ジャンプ全件への `new Image()` と専用の既読集合を削る。ジャンプ先の情報優先は既存の最大4件を維持し、原画像はホバー・フォーカス後180msの `scheduleSceneImagePrefetch(fileId)` に集約。通信節約・低速・高画質・編集中の抑止、指定した配信方式、添付の遅延取得を保つ。
- [x] **確認**　同じブラウザ試験と `node --test tests/scene-sidebar-media.test.js tests/metadata-prefetch.test.js tests/hotspot-prefetch.test.js` が成功。切替前の応答が別のカードに出ず、サムネイル失敗時も名前で選べる。比較時の画像要求は初回の350ms待機を過ぎてから数え、一覧を開くと実際に取得が始まることも確認する。
- [x] **コミット**　`git commit -m "Limit tour image requests to visible cards and navigation intent"`

- [x] **監査指摘の修正・再試験**　メタデータの先読み再開を確認し、通信節約設定単独の試験を分け、不要なログを除く。
- [x] **再監査**　修正後の動作と試験を確認する。

### Task 5　端に固定した編集パネルと閲覧用の解説

**対象**　`index.html`、`styles.html`、`app.html`。既存の `openPopup(clientX, clientY, editArgs)`、`onSaveClick()`、`onMarkerClick(evt, args)`、`closePopup(options)` を引き継ぐ。試験は `tests/browser/responsive-layout.spec.js`、`tests/responsive-hotspot-form.test.js`、`tests/browser/audio-hotspot.spec.js`。

- [x] **試験を追加**　`入力位置はクリック位置によらない`。左右両端から開き、既存の `readPopupGeometry(page)` で `expect(Math.round(viewport.right - popup.right)).toBe(12)`、`expect(popup.width).toBe(340)`。700px以下への変更とキーボード表示相当の高さ縮小で、入力、選択写真、音声、座標を保持して保存・取消に到達可能。別の場所へ移動しようとしてもフォームが残る。両テーマで `expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5)` を検査する。
- [x] **閲覧試験を追加**　`解説パネルを開いたまま見回して選択を切り替える`。幅701pxと700pxで右端・下部の切替を検査する。ホバー・フォーカスだけでは詳細を開かず、タップは1回で開く。背景ドラッグで視点だけが変わり、AからBに切り替えても `await expect(page.locator('#active-info-popup')).toHaveCount(1)`。Bだけが強調され、Aの再生は停止し、遅れて届いたAの添付がBに入らない。
- [x] **失敗を確認**　`npx playwright test responsive-layout -g "入力位置|解説パネル|hotspot draft|hotspot form guard"`。現在はPCのクリック位置で解説と編集フォームの座標が変わる。
- [x] **レイアウト**　`#hotspot-popup` と閲覧時の `#active-info-popup` に共通の端配置を適用する。既存の `visualViewport` 監視を使い、クリック座標によるパネル位置の計算を廃止。入力中にDOMを作り直さない。右上の操作と重ならないよう上端を確保し、位置調整時だけ小さな操作列に畳む。
- [x] **リキッドガラス調**　スポット関連のウインドウと吹き出しを既存の操作部に合わせ、明暗両テーマ・明暗の写真・ぼかし非対応時の可読性と操作性を確認する。
- [x] **選択と解除**　360°・2Dとも既存の `showLabelTooltip`、`showJumpTooltip` と `onMarkerClick` を利用する。選択中のマーカーとパネルを対応付け、`closeActiveInfoPopup` で強調解除・再生停止・フォーカス復帰を扱う。切替時には旧マーカーへフォーカスを戻さず、`isCurrentInfoPopupRequest` による古い応答の除外を維持する。
- [x] **種類別の確認**　写真拡大から解説に戻る操作とEscの順序、クイズの中央表示、矢印からの直接移動を確認する。閉じた解説や古い強調が残らないことを検査する。
- [x] **操作とデータ**　左の「＋」または従来の背景クリックで新規追加、既存マーカーを選択して編集。右クリック・タッチ・キーボードからも編集、移動、削除に到達可能にする。新規の「解説／移動／クイズ」は既存の `info`、`jump`、`info + markerIcon=quiz` に対応。既存編集の種類は保持し、単一画像で移動先を要求しない。写真・音声・リンク・外観は展開式。クイズの問題と答え、既存の添付IDを保持する。
- [x] **保全試験**　`解説と写真と音声を同じスポットで開ける` で `await expect(popup).toContainText('チャペルの解説')` と写真・音声の表示、自動再生なしを検査。保存失敗とトークン失効時の既存試験も通す。閉じた後の遅延応答で別の解説を上書きしない。
- [x] **確認**　`npx playwright test responsive-layout audio-hotspot hotspot-prefetch` と `node --test tests/responsive-hotspot-form.test.js tests/hotspot-edit-session.test.js tests/hotspot-data-integrity.test.js` で失敗0件。
- [x] **コミット**　`git commit -m "Dock hotspot forms and preserve media and draft state"`

- [x] **閲覧案内の撤去**　追加指定により「ドラッグで視点変更｜マーカーをクリックで詳細表示」の案内バーを全モードから取り除く。見回しと選択操作は維持する。

### Task 6　マーカーの位置調整と取り消し

**対象**　`app.html`、`index.html`、`styles.html`、`tests/marker-style-move.test.js`、`tests/browser/responsive-layout.spec.js`。新規は `hotspotDraftState.coordinates`、既存のフォームは `pendingPitch` と `pendingYaw` を保存元にする。

- [ ] **試験を追加**　`位置調整中だけマーカーをドラッグできる`。360°・2Dで変更→戻す→やり直す→取消を行い、`expect(restored).toEqual(original)`、`expect(writeCalls).toHaveLength(0)`。保存時のみ1回書き込む。背景ドラッグ、Esc、指の離脱、2D画像の余白で誤保存しない。
- [ ] **失敗を確認**　`npx playwright test responsive-layout -g "位置調整中"`。現行の移動処理ではドラッグ終了時に位置が変わらない。
- [ ] **実装**　「位置を調整」中に限りマーカーからのドラッグを捕捉し、背景は見回しに使う。従来のクリックによる位置指定も残す。360°は `viewer.mouseEventToCoords`、2Dは画像内の百分率。ドラッグ完了ごとに座標ペアだけを記録し、変更後のやり直し履歴、保存・取消後の全履歴を消す。編集フォーム内から即時保存の `commitHotspotMove` を呼ばない。
- [ ] **確認**　同ブラウザ試験と `node --test tests/marker-style-move.test.js` で成功。既存のメニューからの移動も含め、保存失敗時に元マーカーと添付を保持する。
- [ ] **コミット**　`git commit -m "Adjust hotspot positions and undo unsaved moves"`

### Task 7　視点を維持するプレビュー

**対象**　`app.html`、`index.html`、`styles.html`、`tests/browser/harness-server.js`、`tests/browser/viewer-v2-features.spec.js`、`tests/browser/responsive-layout.spec.js`。

- [ ] **試験を追加**　`編集とプレビューの往復で再読込しない`。テスト用ビューアに画角の取得・変更と自動回転の呼出記録を加える。`expect([id, yaw, pitch, hfov, loads]).toEqual(before)`、`expect(autoRotateStarts).toBe(0)`。プレビューの編集専用メニューは隠し「編集に戻る」のみ残す。2Dと単一画像、プレビューで別の写真へ移動して戻る場合も試す。
- [ ] **失敗を確認**　`npx playwright test viewer-v2-features -g "プレビュー"`。現状は編集終了時に `startAutoRotate(-1.5)` を呼ぶ。
- [ ] **実装**　`toggleMode(options)` を入口にする。切替に伴う強制回転を外し、画像の再読込やビューア再生成を行わない。表示は `isEditMode`、権限は `canEdit` に従い、プレビューでも公開URLの権限やキャッシュ条件を書き換えない。保存中・移動処理中の切替は止め、全画面終了待ちと強制終了時の後始末を維持する。
- [ ] **閲覧と編集の切替**　同じスポットがプレビューでは閲覧用の解説、編集時には編集フォームを開くことを確認する。編集に戻ると解説と強調が消え、再生中の音声が止まる。
- [ ] **確認**　`npx playwright test viewer-v2-features responsive-layout scene-controls-loading` と `node --test tests/edit-token.test.js tests/share-url.test.js tests/qr-code.test.js tests/gyro-state.test.js` が成功。公開・内部・権限なしで編集を開けず、全画面・ジャイロ・共有に回帰がない。
- [ ] **コミット**　`git commit -m "Preview published interactions without resetting the viewpoint"`

### Task 8　回帰・速度比較・引き渡し

**対象**　`docs/tour-editor-results.md`、`README.md`、`README.en.md`。工程1の計測担当が `18b9dc1` で記録した基準値を使い、既存の作業ツリーは巻き戻さない。

- [ ] **比較**　同じ端末・画像・配信方式で初回、初移動、再訪を各5回。既存の `perf=1`、`window.__SCENE_PERF_RECORDS__`、ブラウザ通信記録から操作可能までの時間の中央値、原画像・縮小画像・GAS要求数、転送量を記録する。ローカルの模擬値、実画像の描画、実GASの結果を分ける。計測できない欄には未確認と書く。
- [ ] **判定**　閉じた一覧でのサムネイル要求100→0、節約時のジャンプ画像要求20→0、100カード初期挿入200→100、プレビュー切替の画像再取得0を実測で確認する。最初の3指標は公開閲覧の初回、未操作、キャッシュなしで比較し、プレビューは編集権限を持つ画面で比較する。所要時間が悪化した場合は前景通信と背景処理を切り分けて再計測する。シーン間のPannellum再利用は生成が遅延の主因と分かった場合の別検証にする。
- [ ] **回帰**　`node --test "tests/*.test.js"`、`npm run vendor:check`、`npm run test:browser`、`git diff --check` を実行。失敗0件、スキップ理由と未検証範囲を明記。シミュレーターで実機確認を代用した扱いにしない。
- [ ] **記録**　README両言語から旧サイドバー幅・操作説明を更新し、編集、移動、プレビュー、添付、実測条件と制限を記載。変更差分を自己レビューし、保存データや配信先に変更がないことを確認する。
- [ ] **最終監査**　記録担当が `git commit -m "Document tour editing and measured navigation costs"` で提出。主担当は統合版の同じSHAを2人の監査担当に渡し、表示・性能と保存・権限の両方で合格を確認する。
- [ ] **プッシュ**　主担当が計画の実行記録を更新し、検証済みの変更を現在の作業ブランチへ通常プッシュする。SHA、検証結果、監査結果、実際の担当と未確認事項を報告する。
