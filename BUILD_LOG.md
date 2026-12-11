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
