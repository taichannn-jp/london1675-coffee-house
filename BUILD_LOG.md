# BUILD_LOG — 世界史因果体験3D 第1話 1675年ロンドン フェーズ1

2026-12-11。アンチグラビティ生成（Blender 4.2 ポータブル版 tools/blender/）＋Muse仕上げ（QA・修正・記録）。

## 実装範囲
コーヒーハウス店内＋店前広場1区画。三人称歩行（WASD/矢印＋ドラッグ視点、スマホ仮想スティック）、張り紙覗き込み、隣席立ち聞き、カウンター脇の聞き取り、整理用ノート（自動記録・発光ガイド・2項目手動接続）、NPC視界バブル半径40m（生成/回収/書き戻し、距離別間引き）、マクロ統計5指標（SPEC 3章の式・初期値V55/R25/P35/D30/A40・クランプ）、統計帯による張り紙・噂話・市民回避の切替（?debug=1 のQAパネルからのみ操作、通常画面に数値・開発用語なし）。

## Blenderアセット実測（assets/asset_manifest.json）
| アセット | LOD0 tris | LOD1 tris | LOD2 tris | GLB bytes |
|---|---:|---:|---:|---:|
| coffee_house | 1144 | 368 | 212 | 3,237,684 |
| townhouse_row | 348 | 92 | 56 | 1,950,800 |
| cobble_plaza | 1736 | 48 | 12 | 1,369,348 |
| table | 396 | 120 | 84 | 1,242,428 |
| chair | 356 | 72 | 36 | 1,233,128 |
| counter | 624 | 92 | 24 | 1,253,372 |
| fireplace | 352 | 96 | 24 | 583,460 |
| notice_board | 464 | 80 | 24 | 1,455,220 |
| street_lamp | 184 | 60 | 24 | 22,596 |
| window_frame | 248 | 84 | 24 | 575,240 |
| chimney | 308 | 64 | 12 | 1,578,948 |
| crate | 316 | 56 | 12 | 1,228,260 |
| barrel | 420 | 108 | 20 | 1,231,556 |
| carriage | 940 | 216 | 128 | 93,272 |
| character_protagonist | 672 | 332 | 76 | 91,036 |
| character_merchant | 672 | 332 | 76 | 90,928 |
| character_publisher | 708 | 336 | 76 | 93,128 |
| character_citizen | 664 | 312 | 76 | 88,988 |

LOD切替距離: 0-25m LOD0 / 25-80m LOD1 / 80m以遠 LOD2。全アセットでLOD1はLOD0の約半分以下、LOD2は約2割以下。
GLB容量が大きい理由は512x512テクスチャ（albedo/normal/roughness）を各GLBへ埋め込んでいるため。公開一式合計 19,828,261 bytes（約19.8MB）。

### テクスチャ（assets/textures/、Cyclesベイク）
| 種別 | 解像度 | bytes |
|---|---|---:|
| brick albedo | 512x512 | 248,007 |
| brick normal | 512x512 | 581,536 |
| brick roughness | 512x512 | 179,557 |
| wood albedo | 512x512 | 325,194 |
| wood normal | 512x512 | 613,653 |
| wood roughness | 512x512 | 260,171 |
| cobble_wet albedo | 512x512 | 190,257 |
| cobble_wet normal | 512x512 | 365,159 |
| cobble_wet roughness | 512x512 | 142,483 |
| plaster albedo | 512x512 | 224,453 |
| plaster normal | 512x512 | 350,971 |
| plaster roughness | 512x512 | 115,155 |
| slate albedo | 512x512 | 77,376 |
| slate normal | 512x512 | 127,160 |
| slate roughness | 512x512 | 4,581 |
| stone albedo | 512x512 | 169,714 |
| stone normal | 512x512 | 367,919 |
| stone roughness | 512x512 | 4,582 |
合計 4,347,928 bytes。実行時はGLB埋め込み版を使うため、公開一式にテクスチャ単体は含めない。

## Blender再生成検証
`tools/blender/blender --background --python blender/build_assets.py` を実行し57秒で完了（exit 0）。再生成後のGLB 18点すべて再生成前とMD5一致。.blend 18点も再生成された。

## QA結果
- `node tests/qa_unit.mjs`: ok。統計初期値 V55/R25/P35/D30/A40、5ステップ後 V57.98/R55.91/P48.29/D49.20/A59.82、low/mid/high帯チェック済み。
- `node tests/qa_e2e.mjs`（ローカルサーバ127.0.0.1:8941＋ヘッドレスChrome/SwiftShader 1280x720）: ok。コンソールエラー0、ページエラー0、失敗リクエスト0。
  - 張り紙調査で事実2件、立ち聞きで合計4件、発光ペア1、ノート手動接続1、フェーズ1完了判定 true。
  - 壁衝突で壁を越えないこと、開いた出入口から店内へ入れることを実キー入力で確認。
  - 距離帯の内訳（視界外含む）: LOD0帯44 / LOD1帯27 / LOD2帯11。
  - NPC: 総レコード24、実体化21、生成27、回収6、書き戻し6（最終実行値）。
  - 高緊張（?debug=1&V=75&R=76&P=68&D=78&A=82）: tensionBand=high、回避NPC 4。
  - 描画: drawCalls 627、triangles 53,316（広場初期視点）。
  - フレーム時間はSwiftShader実測でp50約5.1秒。実GPU性能の指標にはならない。
- スクリーンショット recordings/01_plaza.png 〜 06_high_tension_debug.png を目視確認。店内カメラが前壁の外に出て壁で塞がる問題を修正（室内カメラz上限を-1.6へ）し撮り直した。

## 仕上げで直した点
- favicon未指定による404（コンソールエラー）を data: アイコンで解消。
- 低FPS端末で歩行がスローモーションになる問題: 移動だけ実時間dt（上限0.25秒）を使うよう変更。
- 室内カメラが前壁を越えて壁裏から撮る問題を修正。
- InstancedLODGroupの集計に距離帯内訳（bandLOD0/1/2、視界外含む）を追加し、LOD2帯の検証を可能にした。
- E2Eの歩行量をSwiftShaderの実速度に合わせて調整（実キー移動の検証は維持、位置決めはQAフック併用）。

## 未検証
- 実機（スマホ/実GPU）でのFPS・操作感・音の聴感。
- 公開版での描画確認（公開pushはメイン側）。
- フェーズ2（残り4エリア、15枠、最終進言3結末）は未着手。SPEC未確定4点も未確定のまま。

## 公開用ファイル一式（31点、合計 19,828,261 bytes）
- index.html
- src/audio.js
- src/macroStats.js
- src/main.js
- src/notebook.js
- src/npcBubble.js
- src/worldBuilder.js
- assets/coffee_house.glb
- assets/townhouse_row.glb
- assets/cobble_plaza.glb
- assets/table.glb
- assets/chair.glb
- assets/counter.glb
- assets/fireplace.glb
- assets/notice_board.glb
- assets/street_lamp.glb
- assets/window_frame.glb
- assets/chimney.glb
- assets/crate.glb
- assets/barrel.glb
- assets/carriage.glb
- assets/character_protagonist.glb
- assets/character_merchant.glb
- assets/character_publisher.glb
- assets/character_citizen.glb
- vendor/three/build/three.module.js
- vendor/three/build/three.core.js
- vendor/three/examples/jsm/loaders/GLTFLoader.js
- vendor/three/examples/jsm/utils/BufferGeometryUtils.js
- vendor/three/examples/jsm/utils/SkeletonUtils.js
- vendor/three/examples/jsm/environments/RoomEnvironment.js

## 2026-12-11 夜 テクスチャ共有化＋WebP化（公開済み）
- GLB埋め込みテクスチャの重複（18種が60コピー）を解消。`tools/optimize_assets.py` がBlender再生成後に実行する手順: ユニーク画像を抽出し `assets/textures/<name>.webp`（albedo q88 / normal q92 / roughness q90）＋ `.webp.b64` を書き、GLBは外部URI参照に書き換え、`.glb.b64` を再生成する。冪等。
- ローダーはテクスチャ `.webp.b64` をblob URLとして先読みし、LoadingManagerのURLModifierで `textures/<name>.webp` を差し替える（ローカルでは素の.webpにフォールバック）。
- アセットpayload: 約23.2MB → 2.40MB。公開一式49ファイル合計4.81MB（vendor含む）。
- 検証: b64のみのローカル一式で qa_e2e / qa_unit 合格（コンソール・ページ・リクエストエラー0、スクリーンショット目視で煉瓦・石畳・木材テクスチャ正常）。gh-pages fab3e9c / main a7f93ea へpush後、公開一式をダウンロードして再描画・エラー0を目視確認。
- 未検証: 実機スマホでの初回ロード体感・FPS・音。

## 状態の正確な呼び方（2026-12-11 23:45 本人指摘）
- 現状は「フェーズ1試作（1区画）」であり、ゲーム本編は未完成。残り4エリア・5日×3枠・主要人物5人の本編・最終勧告3択と帰結は未実装。
- 報告で「残りはQAと公開だけ」と書いたのはフェーズ1範囲の話で、本編完成のように読める書き方だった。以後、進捗報告では「本編全体に対して何が未実装か」を先に明示する。

## 2026-12-11 深夜 フェーズ2（本編）実装・公開
- プロローグ追加（本人指示）: 現代の街（閉まった喫茶店・新聞のない売店・静かな広場を調べる）→記念碑→1675年波止場へ。積荷と船の記録を確かめ、群衆に食い違いを指摘する選択で収拾し、王から特別調査と手帳が解放される。
- 残り4エリアをプロシージャル形状＋共有WebPテクスチャ＋既存Blender小物で追加: 印刷所と新聞売りの路地（印刷機・号外・路地裏）、テムズ川波止場と市場（東インド船・屋台・クレーン・積荷）、ホワイトホール宮殿（列柱・テラス・執務机）、酒場と長屋（酒場・長屋・井戸・洗濯物）。街道で歩行接続＋広場に道標。
- 主要人物5人＋夫を名前ラベル付きで配置し、枠ごとに移動。手帳は事実20件・因果リンク11件に拡張、接続が追及と最終進言の説得力に効く。
- 15枠進行: 目的表示は「前の結果→なぜ次へ→誰が困っているか」を明示。1日目夜と4日目夜は二択で片方を見逃す（見逃しは結末画面に記録）。自由調査（張り紙・立ち聞き・各エリアの調べ物・自由会話）は枠を進めない。朝昼夜で照明が変わる。
- 危機イベント: R>=60で印刷所前に群衆・投石、A>=75で宮殿厳戒（立ち聞きに衛兵巡回が入る）、D>=85で酒場一帯に暴動（火・倒れた荷車）。数値ゲージ表示なし。
- 最終進言3択と結末3種: 数年後のロンドン（板張り閉鎖／許可札と衛兵付き存続／ビラと群衆と焼けた荷車）と現代帰還（カフェ不在／カフェと新聞回復／活気と抗議）を歩いて目撃する。手帳未完成（因果2件未満）でも進言でき、王の裁量で条件が厳しくなる差分あり。
- QA: qa_unit（統計＋15枠/3結末データ整合）合格。qa_e2eを本編通しに拡張し合格: 現代→波止場収拾→15枠（見逃し2件記録）→条件存続の進言→ロンドン/現代エピローグ→結末画面、加えて強硬閉鎖・完全自由化の結末到達。コンソール/ページ/リクエストエラー0。進言前手帳は事実19/20・因果4件。スクリーンショット recordings/01〜13 を目視確認。
- 未検証: 実機スマホの操作感・FPS・音。SwiftShader実測は実GPU性能の指標にならない。

## 2026-12-12 完全指示書v2対応（タイムパトロール・干渉者・映像台本）
- シネマティック基盤追加: レターボックス＋カメラショット＋字幕＋タイトル、全てスキップ可（ボタン/Esc、スペースで次ショット）。スキップしても世界の変化（変質・記録）は適用される。
- プロローグ映像台本シーン1〜5: 現代の日常（カフェ・客の雑談・街頭ニュース）→一息の瞬間に音が途切れカフェが「地域公式広報窓口」へ変質、会社員の「カフェ？聞いたことがない」→タイムパトロール本部緊急通信（指令官セリフ指示書通り）→承認操作1回で転送→1675年波止場暴動（「見慣れない男」証言、蹴り飛ばされた木箱から香辛料袋と荷札が足元へ、指示テキストなし、20秒迷うと男のセリフで救済）→背後の帆船を指差して収拾→衛兵が膝をつき王と判明、父王処刑の恐怖と財政の板挟み、特別調査証と白紙の革手帳、タイトルロゴ→1日目昼コーヒーハウスで商人が紙を隠すカット、隣席ベンチへ視線を落として操作権解放。
- 干渉者: フードの人物として2日目朝の資金受け渡し現場と4日目夜の潜伏先に登場。工作3つ（偽相場デマ・発行者への資金と原稿・偽の反乱密告書）を手帳の事実4件・因果4件追加（事実24・因果15）。4日目夜は潜伏先踏み込み／証拠回収／衝突仲裁の三択（2つ見逃し記録）。止めても恐怖・欲・生活苦は消えない旨を王・発行者のセリフで明示、最終決断は苦い3択のまま。
- 行間ムービー: 枠切り替えごとに鐘楼＋鐘の音＋「今一番悪化している統計」の象徴カット（匿名ビラ／パン屋の値札／衛兵増員／酒場の口論／薄い人だかり）。ノート接続時にフラッシュ＋因果名表示。5日目昼謁見は商人・市民・治安責任者が王の背後に並ぶ構図カット。結末は数年後ロンドンのタイムラプス風カット→現代交差点へ引き戻す帰還カット（条件存続/自由化では現代のカフェとニュースが戻る）。
- 15枠進行表へ準拠: 介入補正を指示書目安へ（2日目昼 IR-14/IP-10、3日目朝 ID-10、4日目朝 IR-12、仲裁 ID-12/IA-10）。危機ライン発火（R>=60は3日目朝以降、A>=75は3日目夜以降、D>=85は全枠）。
- QA: qa_unit合格（事実24・因果15の整合追加）。qa_e2e本編通し合格: プロローグ映像→承認転送→波止場収拾→15枠（干渉者潜伏先踏み込み含む、見逃し2件）→条件存続進言→エピローグ→結末画面、強硬閉鎖・完全自由化も到達。コンソール/ページ/リクエストエラー0。進言前手帳22/24・因果4件。スクリーンショット recordings/01,01b,02,09等を目視確認。
- 未検証: 実機スマホの操作感・FPS・音。SwiftShaderは約0.5fpsのためQAの待機を延長した（実GPU性能の指標ではない）。

## 2026-12-12 動画生成プロローグ
- ユーザー指示: プロローグ/クエストムービーは設定・風景・世界を作り込み、動画生成で、登場人物を出し、暗転・点滅の世界変化演出入りでリアリスティックに。
- 生成2本（各10秒、960px圧縮後約1.0/1.2MB）:
  1. assets/video/london-prologue-1.mp4 — 現代ロンドンのカフェ日常（主人公・新聞読む客）→点滅・暗転→灰色の公式広報窓口。プロンプト要旨: photorealistic modern London cafe, protagonist buys takeaway coffee, violent flicker/blackout, colors drain, cafe becomes grey government information office, silent pedestrians.
  2. assets/video/london-prologue-2.mp4 — 腕時計端末からタイムパトロール司令官（女性）のホログラム通信→承認→点滅・暗転→1675年波止場で荷役夫に囲まれるチャールズ2世。プロンプト要旨: holographic Time Patrol commander, strobing flicker transfer, foggy 1675 Thames wharf, dockworkers cornering incognito Charles II, period costumes.
- 組み込み: src/videoMovie.js（全画面再生＋レターボックス＋字幕＋Space/Esc/タップ/ボタンでスキップ）。startPrologue冒頭で2本再生→転送承認ダイアログ→既存の波止場シーンへ接続。字幕は既存台本を圧縮して使用。
- 公開方法: push-filesはテキストのみのため、動画は .mp4.b64（base64、約1.4/1.6MB）としてpushし、videoMovie.jsがfetch→Blob URL化して再生。ローカルでは.mp4へフォールバック。push対象: src/main.js, src/videoMovie.js, assets/video/london-prologue-1.mp4.b64, assets/video/london-prologue-2.mp4.b64, STATUS_CHECKLIST.md, BUILD_LOG.md（.mp4本体はpush不可のため対象外）。
- QA（2026-12-12）: ヘッドレスでプロローグ動画表示・字幕表示・Spaceスキップ→転送承認へ接続、コンソール/ページ/リクエストエラー0。スクショ recordings/video-prologue-qa.png 目視（カフェ日常・主人公・新聞読む客）。ヘッドレスSwiftShaderでは動画currentTimeが進まなかったため、字幕とクリップ進行は壁時計フォールバック併用。実機での再生滑らかさは未確認。

## 2026-12-12 動画生成プロローグ作り直し（絵コンテ台本C-01〜C-12準拠）
- ユーザー指示: 前回版は詰め込みすぎ・英語的。日本語で、1クリップ1場面、自然な没入感。台本（~/workspace/user/files/1_1_muse.md）のシーン1→シーン2の落差に沿わせる。
- 生成2本（各10秒、960px圧縮・冒頭/末尾フェード付き）:
  1. assets/video/london-prologue-1.mp4（シーン1/C-01〜C-04）— 日本の交差点の角のガラス張りカフェ、湯気の紙カップを手に店を出る主人公、ガラス越しに笑い合う会社員と新聞の老人、朝の光。プロンプト要旨: 日本の都市の晴れた朝、ガラス張りカフェ、紙カップを一口飲んで息をつく、肩越しからゆっくり寄るワンショット、英語文字なし。
  2. assets/video/london-prologue-2.mp4（シーン2/C-06〜C-09）— 曇天・青灰色、灰色の建物と日本語プレート『地域公式広報窓口』（映像内で判読可）、曇りガラス、無言の通行人、湯気の途切れた紙カップ。プロンプト要旨: 主人公の背中越しに建物を見上げるワンショット、日本語プレート、英語文字なし。
- 字幕は台本セリフ: 店員「お待たせしました、ホットコーヒーです。いってらっしゃいませ！」／会社員「何だその黒い飲み物は。カフェ？ 聞いたことがない。ここは昔から広報窓口だ」。各クリップ3行のみ。
- C-10/C-11の端末警告『歴史改変波検知／タイムパトロール緊急通信』と指令官通信（1675年12月ロンドン、チャールズ2世の閉鎖、5日後）を、動画後の会話に台本通り追加。C-12転送承認はプレイヤー操作（選択肢）のまま。
- 音: 自動再生制約でミュート再生＋字幕（台本の「音の落差」は字幕で明示）。音を出す場合は「タップして開始」画面が必要で、要相談。
- QA（2026-12-12）: qa/verify_video_movies.mjs london — 再生・字幕表示・Spaceスキップ→指令官通信へ接続、コンソール/ページ/リクエストエラー0。スクショ recordings/video-prologue-qa.png 目視。ヘッドレスでは動画currentTimeが進まず壁時計フォールバックで字幕進行（実機未確認）。
- push対象: src/main.js, src/videoMovie.js, assets/video/london-prologue-1.mp4.b64, assets/video/london-prologue-2.mp4.b64, STATUS_CHECKLIST.md, BUILD_LOG.md。公開push未実施。

## 2026-12-13 Blender造形・質感強化（史実ディテール小物群）
- 出典: 世界史の窓「コーヒーハウス」https://www.y-history.net/appendix/wh1003-075.html （小林章夫『コーヒー・ハウス』、臼井隆一郎『コーヒーが廻り世界史が廻る』等）とユーザー提供 ~/workspace/user/files/1675.md。
- Blender新規アセット8点（blender/build_detail_assets.py、既存build_assets.pyのヘルパー・マテリアル再利用、LOD0/1/2）: long_table_set（長い共有テーブル＋ベンチ＋新聞・カップ・砂糖壺・パイプ・ろうそく）、candle_auction（ピン刺しろうそく競売台＋帳簿＋コイン＋砂糖塊）、mail_shelf（留め置き郵便棚・封筒と封蝋小包）、coffee_equipment（イブリック・豆挽き・豆麻袋・シュガーローフ・タバコ束・秤）、hanging_sign（吊り看板）、thames_ship（帆船14m）、cargo_stack（荷役の山）、mud_puddle（泥と水たまり）。
- 配置: 店内中央に長テーブル、入口前景に競売台、西壁に郵便棚、カウンター裏に器具、外壁に吊り看板、広場・街道に泥と水たまり6点、広場脇・波止場に荷役5点、波止場川側に帆船。衝突10件追加、導線BFS確認済み。
- payload: 新規b64合計約1.44MB、全体約3.84MB。既存アセット72ファイルmd5不変を確認。
- QA: ローカル配信ヘッドレスで店内・広場・波止場を撮影、コンソール/ページ/リクエストエラー0。アセット単体Cyclesレンダー8点を目視確認（recordings/detail-assets/）。
- 未検証: 実機スマホのFPS・ロード体感。既存プロシージャル船とBlender船が2隻並ぶ状態（置き換え判断待ち）。
