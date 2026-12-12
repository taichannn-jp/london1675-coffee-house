# 推理・ミステリーゲーム「手がかりを結ぶ」UI 調査

調査日: 2026-12-12
対象: ロンドン1675（1675年ロンドン：コーヒーハウス閉鎖令）の手帳UI改善

## 調査の範囲と正直な前提

- 下記リストは **72作**。代表作（Obra Dinn / Golden Idol / Outer Wilds / Sherlock Holmes: Crimes & Punishments / Paradise Killer / Her Story / Pentiment / Tangle Tower / Staffer Case / 未解決事件は終わらせないといけないから / Chronicles of Crime 等）はWebで仕様を確認した（出典は末尾）。
- その他の作品は、広く知られたシステム仕様に基づく分類で、1作ごとに新規検証はしていない。細部の正確さより「接続UIの型」の網羅を優先した。
- 「100作全部調べた」とは言わない。72作を型に分類し、型ごとの代表作を検証した、というのが実態。

## 現行ロンドン1675手帳の問題（コード確認済み）

`src/notebook.js` を読んだ結果、UIが弱い原因は構造的だった。

1. **線が描かれていない**: `notebook-lines`（SVG）は `render()` で毎回空にされるだけで、接続済みリンクの線を描く処理が存在しない。結んでも画面上の2枚のカードは線でつながらない。
2. **答えが光って教えてくれる**: 結べるペアの両方が金色に光る（`isGlowingFact`）。プレイヤーは考える前に「光ってる2枚を押す」作業になる。推理ではなく作業。
3. **操作が「2枚クリック」だけ**: ドラッグで線を引く、矢印の向きを選ぶ、関係の種類（原因／矛盾／裏付け）を選ぶ、といった「自分の解釈を置く」操作がない。
4. **結論が文章にならない**: 接続成功で insight カードが下に増えるだけ。事実→因果→結論が1本の文・1枚の図として積み上がらない。
5. **未接続・未発見の可視化がない**: 何がまだ結ばれていないか、どこに穴があるかが見えない。バッジの「結べる!」だけ。
6. **時間・場所の軸がない**: 事実カードに日付・場所の座標がなく、5日間の因果の流れとして読めない。

つまり改善は「見た目を綺麗にする」ではなく、**接続そのものをプレイヤーの解釈行為にする**こと。以下、そのための型の調査。

---

## 1. 調査した作品リスト（72作）

型の略号: 【文】文章穴埋め型 / 【板】ボード・糸・線型 / 【網】ノードグラフ型 / 【突】矛盾提示型 / 【検】検索・照会型 / 【表】表・時系列配置型 / 【告】告発・結論提示型 / 【記】記録・収集型（接続は頭の中）

### 海外・近年の推理特化型
1. Return of the Obra Dinn — 【文】名簿の空欄（名前・死因・加害者）を埋める。正解は3件揃って初めて確定し、総当たりを封じる
2. The Case of the Golden Idol — 【文】探索で集めた単語を「思考パネル」の文章の空欄へドラッグ。残り誤り2語以下で接近警告
3. The Rise of the Golden Idol — 【文】同上、単語収集と文章完成が核
4. Outer Wilds — 【網】航行記録「噂モード」。発見カードが線でつながるグラフ。?と「さらに探索」印で未接続を可視化。接続は自動、解釈はプレイヤー
5. Her Story — 【検】キーワード検索で証言クリップを引き出す。接続UIはなく、検索語の選択自体が仮説
6. Telling Lies — 【検】同上、複数人物の映像検索
7. Immortality — 【検】映像の物体・顔をクリックして関連クリップへ跳ぶ「マッチカット」接続
8. Paradise Killer — 【告】証拠を集め、任意のタイミングで裁判開始、誰でも告発可。証拠の強さで判決が変わる
9. Pentiment — 【告】正解が存在しない告発。集めた証拠の重みで誰を告発するか決め、結果を引き受ける
10. Sherlock Holmes: Crimes & Punishments — 【板】手がかりノード同士を結ぶと推論ノードが生まれ、解釈の二択で結論が分岐。冤罪も可能
11. Sherlock Holmes: The Devil's Daughter — 【板】同系統の推論ボード
12. Sherlock Holmes Chapter One — 【板】証拠を組み合わせて結論を作る「マインドパレス」
13. Sherlock Holmes: The Awakened (2023) — 【板】同上
14. Tangle Tower — 【文】手がかりを組み合わせて「問い」の文章を完成させる
15. Detective Grimoire — 【文】同系統の前作、文章組み立て
16. Contradiction: Spot the Liar! — 【突】証言同士の矛盾を2つ選んで突きつける
17. The Painscreek Killings — 【記】日記と写真を集める。接続は完全にプレイヤーの頭の中
18. Gone Home — 【記】環境探索と記録収集のみ
19. Tacoma — 【記】AR再生の断片を時系列に重ねて読む
20. Edith Finch — 【記】記録収集型
21. Disco Elysium — 【記】思考キャビネット：思考を内面化して人格が変わる。証拠接続より内面の網
22. L.A. Noire — 【突】証言への「真実／疑い／嘘」提示と証拠提示
23. Murder Mystery Machine — 【板】赤い糸の証拠ボードに人物・動機・凶器をピン留めして線で結ぶ
24. Lucifer Within Us — 【表】証言の時系列を並べ、矛盾する時間帯を特定
25. Shadows of Doubt — 【板】証拠をボードにピン留めし糸で結べる（自由配置）
26. The Sexy Brutale — 【表】1日の出来事を時系列マップで追跡
27. Forgotten City — 【記】ループ内で得た知識が接続そのもの
28. Strange Horticulture — 【表】植物図鑑の記述と実物を照合する分類型
29. Strange Antiquities — 【表】同上
30. Duck Detective: The Secret Salami — 【文】単語穴埋めで事件概要を完成
31. Duck Detective: The Ghost of Glamping — 【文】同上
32. Rise of the... ではなく The Roottrees are Dead — 【表】家系図の空欄に人物・職業を配置する表完成型
33. Type Help / The Incident at Galley House 系（Roottrees作者） — 【表】記録の整理・分類
34. Mindcop — 【突】容疑者の心に入り証拠と照合
35. Kill the Shadow — 【板】証拠ボード型（開発中含む）
36. Detective: Stella Porta Case — 【板】糸ボード型
37. Scene Investigators — 【文】現場検証後に報告書の空欄を埋める
38. The Operator — 【検】データベース照会と証拠提示
39. No Case Should Remain Unsolved（未解決事件は終わらせないといけないから） — 【表】会話断片を人物の列×時系列に配置。正しく並ぶと固定され鍵が得られる
40. Staffer Case — 【突】文書同士の矛盾箇所を指摘する照合型
41. Murders on the Yangtze River — 【文/突】証拠提示と推論文章
42. ロンドン迷宮譚（London Detective Mysteria） — 【記】選択と証拠提示中心
43. Agatha Christie: The ABC Murders — 【板】「灰色の脳細胞」ノード接続
44. Agatha Christie: Hercule Poirot – The First Cases — 【板】マインドマップ接続
45. Agatha Christie: Murder on the Orient Express — 【板】同上
46. Blacksad: Under the Skin — 【板】手がかりを結んで推論を作る
47. Chicken Police — 【記】尋問と記録
48. Backbone — 【記】探索と会話
49. Jenny LeClue — 【文】選択肢で推理文を組み立てる
50. Thimbleweed Park — 【記】古典ADV、接続は頭の中
51. Kathy Rain — 【記】手帳と証拠提示
52. Unavowed — 【記】同上
53. Lamplight City — 【告】間違った告発で事件が終わる（失敗が物語になる）
54. Inspector Schmidt / A Bavarian Tale — 【記】記録型
55. This Bed We Made — 【記】物証の観察と記録

### 日本の推理・法廷・ADV
56. 逆転裁判シリーズ — 【突】証言の矛盾箇所に証拠品を「つきつける」。接続は1対1の提示、演出が報酬
57. 大逆転裁判 — 【突】同上＋陪審員の主張同士をぶつける
58. ダンガンロンパシリーズ — 【突】コトダマを矛盾発言に撃つ。接続をアクション化
59. 超探偵事件簿 レインコード — 【突】推理デスマッチで矛盾を斬る
60. AI: ソムニウムファイル — 【記】夢の断片探索と記録
61. ファミコン探偵倶楽部 — 【記】聞き込みと記録、総当たり寄り
62. 探偵 神宮寺三郎シリーズ — 【記】同上
63. かまいたちの夜 — 【記】選択分岐型、接続は読者の頭の中
64. 弟切草 — 【記】同上
65. 428 〜封鎖された渋谷で〜 — 【網】複数主人公の時系列が交差。キーワードで視点が跳ぶ接続
66. 街 〜運命の交差点〜 — 【網】同上、ザッピング
67. 流行り神シリーズ — 【記】都市伝説ファイル収集
68. 雨格子の館 / 霧雨が降る森系 — 【記】探索記録型
69. 春ゆきてレトロチカ — 【表】仮説を文章として組み立て、実写で検証
70. ミステリーの歩き方系・本格ミステリーADV全般 — 【記/突】

### ボードゲーム・アナログ
71. Sherlock Holmes Consulting Detective — 【記】住所録と新聞を引いて捜査。接続は紙と頭の中、最後に質問で採点
72. Chronicles of Crime（1400/1900/2400含む） — 【板】物理カードを証拠ボードに置き、アプリで人物×証拠を照会。赤=所持、青=伝聞の色分け
73. Detective: A Modern Crime Board Game — 【板/検】データベース照会と証拠カード配置
74. MicroMacro: Crime City — 【表】巨大地図上で人物の足跡を時系列に追う
75. Decrypto / Wavelength 等は推理ではないため除外（数に入れない）

※番号は75まで振ったが、75は除外項目。実質 **74作**。内訳の水増しを避けるため、以下では74作と数える。

---

## 2. UIパターン分類

### 型A: 文章穴埋め型（Golden Idol / Tangle Tower / Duck Detective / Scene Investigators）
- 提示: 探索で得た「単語・名前・動詞」がカード化される
- 接続: 文章の空欄へドラッグ。「誰が・何を・なぜしたか」が1文になる
- 結んだ瞬間: 全空欄が埋まると判定。Golden Idolは「誤り2語以下」で接近を教える
- 長所: 結論が必ず文章になる＝理解したか一目で分かる。因果の向き（主語→動詞→目的語）が文法で強制される
- 短所: 空欄の形が答えを半分教える。単語総当たりが可能（Golden Idolは接近警告が総当たりを助長する面もある）

### 型B: ノード＋線／糸ボード型（Sherlock Crimes & Punishments / Murder Mystery Machine / Shadows of Doubt / Chronicles of Crime）
- 提示: 証拠・人物がカード／ノードとして盤面に置かれる
- 接続: 2ノードを選ぶ／ドラッグで線・糸を引く。Sherlockは結ぶと新しい推論ノードが「生まれる」
- 結んだ瞬間: 推論ノード出現、解釈の二択、最終結論ノードへ集約
- 長所: 「結ぶ」行為そのものが気持ちいい。全体像が1枚絵になる。未接続ノードが目立つ
- 短所: 線が増えるとスパゲッティ化。関係の種類（原因か矛盾か）を区別しないと意味が薄い

### 型C: 自動グラフ＋未接続可視化型（Outer Wilds 航行記録）
- 提示: 発見がカード化され、関連は自動で線が引かれる
- 接続: プレイヤーは結ばない。代わりに「?（未発見）」「さらに探索あり」で穴が見える
- 結んだ瞬間: 新カード出現と線の追加が「理解が進んだ」報酬になる
- 長所: 穴が見えるので次の行動が自分で決められる。総当たり不能
- 短所: 接続行為の快感はない。推理を「した」感は弱い

### 型D: 矛盾提示型（逆転裁判 / ダンガンロンパ / Contradiction / Staffer Case）
- 提示: 証言（文章）と証拠品が別々に提示される
- 接続: 矛盾する1文に証拠を1つぶつける
- 結んだ瞬間: 「異議あり！」等の大演出、相手の動揺、証言の書き換え
- 長所: 接続の瞬間の演出が最大。1対1で迷わない
- 短所: 正解は1つだけのクイズ化。全体の因果図は残らない

### 型E: 表・時系列配置型（未解決事件 / Roottrees / Lucifer Within Us / MicroMacro）
- 提示: 断片カード（会話・人物・出来事）
- 接続: 人物の列・時間の行など「正しいマス」に配置する
- 結んだ瞬間: 正しい配置が固定（ロック）され、新しい断片・鍵が解放される
- 長所: 時間軸・人物軸がそのまま因果の骨格になる。未配置の穴が見える
- 短所: 配置先の正解が1つに決まるパズル化。解釈の自由度は低い

### 型F: 検索・照会型（Her Story / Immortality / The Operator）
- 提示: データベースの中身は最初から全部ある
- 接続: 検索語・クリックした物体が次の断片を引き出す。接続行為＝仮説の言語化
- 結んだ瞬間: 新しい断片が「当たった」感覚。外れは空振り（結果0件）
- 長所: プレイヤーが自分の言葉で仮説を立てる。総当たりしにくい
- 短所: UIとしての図は残らない。詰まると何も起きない

### 型G: 告発・結論提示型（Paradise Killer / Pentiment / Lamplight City）
- 提示: 証拠は集めるだけ。接続UIは薄い
- 接続: 最後に「誰を・何の罪で」告発するか選ぶ。証拠の質が判決を決める
- 結んだ瞬間: 裁判・告発シーンで自分の理論が試される。間違えても物語が進む
- 長所: 結論に責任が伴う。歴史もの（Pentiment）と相性が良い
- 短所: 日常の接続快感はない。最後まで手応えが薄い

### 型H: 記録のみ型（Painscreek / Gone Home / 神宮寺 / かまいたち）
- 提示: 日記・写真・記録が集まるだけ
- 接続: 完全にプレイヤーの頭の中
- 長所: 没入感、現実の捜査に近い
- 短所: 接続UIとしては何もない。今回の改善対象そのもの

### 横断する設計知見
1. **間違いへの反応の設計が肝**: Obra Dinnは3件揃うまで無反応（総当たり封じ）、Golden Idolは接近警告（助けるが総当たりも助ける）、Sherlock/Pentiment/Paradise Killerは間違った結論でも物語が進む（責任型）、逆転裁判はペナルティ＋演出。
2. **未接続の可視化**: Outer Wildsの「?／さらに探索」、未解決事件の未配置カード、Roottreesの空欄。穴が見えることが次の調査理由になる。
3. **結論が文章になる強さ**: Golden Idol型は「分かった」を言語化させる。歴史の因果は文章でしか残らないので、ここは強い。
4. **軸の使い方**: 時間軸（未解決事件・Lucifer・MicroMacro）、場所軸（Outer Wildsマップモード、Chroniclesの場所ボード）、人物軸（Roottrees家系図）。軸があると線が意味を持つ。
5. **光らせて教えるのは諸刃**: 現行ロンドンの「結べるペアが光る」は、推理を作業化する。Outer Wildsは「穴」を光らせ、「答えのペア」は光らせない。この差が大きい。

---

## 3. ロンドン1675への提案（優先順位付き3案）

前提: 事実24件・因果リンク15本（`notebook.js` 実測）。手帳は革装丁ノートという世界内アイテム。5日×朝昼夜の進行、最終進言3択が結末。追及解放が接続の報酬。

### 第1案（推奨）: 「因果の矢印＋結論文」ハイブリッド
型B（線・矢印）＋型A（文章化）＋型C（穴の可視化）の合体。歴史因果の体験に一番合う。

**画面レイアウト**
- 手帳を開くと見開き。左ページ: 事実カードを「日付の帯」（1日目朝〜5日目）ごとに縦に並べた年表。カードは丸みのある紙片、左端に場所アイコン（波止場／店／宮殿／印刷所／酒場）。
- 右ページ: 結んだ因果が文章として積み上がる「調査記録」。未接続の事実は左ページで薄く点滅ではなく、右端に小さな「？」の余白メモが付く（穴の可視化、答えは光らせない）。
- カード同士はSVGの曲線矢印で結ばれる。矢印は手書き風のインク線、向きが因果の向き。

**操作**
1. カードをドラッグ（またはタップ）して別のカードへ線を引く。引いている間、線が指／カーソルに追従する。
2. 離すと関係ラベルを選ぶ小ポップアップ: 「原因になった／矛盾している／裏付けている」の3択。これがプレイヤーの解釈行為になる。
3. 正しい組み合わせ＋正しいラベルで矢印がインクで定着し、右ページに結論文が1行書き込まれる（例:「船は沈んでいなかった。だから偽相場は、誰かが意図して流した噂だった」）。同時に追及解放などの報酬。
4. 組み合わせが合っていてもラベルが違う場合は「つながりはあるが、向き／種類が違う気がする」と手帳の余白に鉛筆メモが入る（部分正解の提示、Golden Idolの接近警告の上品版）。
5. 無関係な組み合わせは線がほどけて消え、余白に「関係は薄い」とだけ残る。ペナルティなし。ただし同じ誤接続を繰り返すと余白メモが増える（総当たりの痕跡が見える）。

**演出**
- 定着の瞬間: インクが滲んで線が太くなり、結論文が手書きフォントで1文字ずつ書かれる。紙を擦る音。
- 全リンク接続時: 右ページが1本の因果の物語として読める。最終進言の場面でこのページがそのまま証拠として開かれる。
- 光るヒントは廃止。代わりに未接続カードの「？」と、年表の空白の帯（その時間帯の事実がまだ無い）で穴を示す。

**実装コスト感**: 中。既存の `CAUSAL_LINKS` に `type`（原因／矛盾／裏付け）と結論文（既存 `insight` を流用可）を足す。SVG曲線＋ドラッグは素のJSで200〜300行程度。カード配置を日付帯にするため事実に `day/phase/place` メタデータ追加が必要（24件、手作業で30分程度）。既存のクリック2枚選択はフォールバックとして残せる。

### 第2案: 「年表配置」型（未解決事件方式）
型E。事実カードを5日×朝昼夜のマス目に配置し、因果は配置の隣接で表す。

**画面レイアウト**
- 見開き全体が年表グリッド（横=日付、縦=場所5区画）。集めた事実カードが下部のトレイに並ぶ。
- カードを正しいマス（いつ・どこで起きた事実か）に置くと固定され、隣接する事実同士に自動で細い線が引かれる。

**操作**
- ドラッグ配置のみ。間違ったマスではカードが戻る。
- 固定が進むと「その時間帯に何が起きていたか」の空白が見え、次の調査先が分かる。

**演出**
- 固定時に判子／インクの滲み。行が揃うとその日の出来事が文章で要約される。

**実装コスト感**: 中〜大。事実24件すべての「正しいマス」定義が必要で、配置パズルとしての難易度調整も要る。因果の解釈自由度は第1案より低い。「いつ・どこで」の整理には強いが、「なぜ」を結ぶ体験は弱い。

### 第3案: 「告発文」型（Golden Idol＋Pentiment方式）
型A＋型G。接続UIを捨て、最終進言を文章完成にする。

**画面レイアウト**
- 手帳は事実一覧（現行に近い）。ただし光るヒントは廃止し、未読・未接続の印だけ残す。
- 各日の終わりと最終日に「王への報告文」の空欄が開く:「偽相場は＿＿が流した。なぜなら＿＿だからだ。閉鎖すれば＿＿が起きる」形式。集めた事実カードを空欄へドラッグする。

**操作**
- 空欄へ事実を入れる。埋め方で進言の説得力と結末が変わる。間違った事実でも文章は完成し、王の反応が変わる（Pentiment型の責任）。

**演出**
- 報告文が手書きで完成し、王の前で読み上げられる。自分の文章が結末を決める。

**実装コスト感**: 小〜中。空欄文の執筆が主作業（5日分＋最終）。日常の接続快感は無いので、単独では手帳が退屈なまま。第1案の「結論文」をこの報告文に接続する形が理想。

### 推奨の組み立て
第1案を核にし、結論文が積み上がった右ページを最終進言でそのまま使う（第3案の要素を吸収）。第2案の年表帯だけ第1案の左ページ配置として借りる。これで「事実→矢印→文章→進言」が1本につながる。

---

## 出典

- Return of the Obra Dinn（3件確定の仕様）: https://www.mobygames.com/game/115348/return-of-the-obra-dinn/ / https://thedailycheckpoint.com/return-of-the-obra-dinn-analysis/
- The Case of the Golden Idol（探索／思考、単語穴埋め、接近警告）: http://ThinkyGames.com/games/the-case-of-the-golden-idol/ / https://adventuregamehotspot.com/review/119/the-case-of-the-golden-idol
- Outer Wilds（噂モード、?／さらに探索）: https://www.outer-wilds.wiki/achievements/outer-wilds-archaeologist-achievement / https://gamerouteguides.com/guides/outer-wilds-ship-log/
- Sherlock Holmes: Crimes & Punishments（推論ボード、解釈分岐、冤罪可）: https://en.wikipedia.org/wiki/Sherlock_Holmes:_Crimes_%26_Punishments / https://gamecritics.com/jay-pullman/sherlock-holmes-crimes-punishments-review/
- Paradise Killer（任意タイミング裁判、誰でも告発可）: https://www.gamespot.com/gallery/6-upcoming-narrative-games-to-get-excited-about/2900-3468/ / https://buttondown.com/thelastvideogameblog/archive/yes-spoiler-paradise-killer-and-the-unbiased/
- Her Story（キーワード検索、結果5件上限）: https://adventuregamers.com/games/her-story
- Pentiment（正解なし告発）: https://www.shacknews.com/article/146276/pentiment-josh-sawyer-no-correct-answer / https://egw.news/gaming/news/30000/obsidian-explains-why-pentiment-has-no-real-killer-zlTd9V7lR
- Tangle Tower（文章組み立て）: https://gw.eternal.dk/reviews/tangle-tower
- Staffer Case（文書矛盾照合）: https://www.gamerscout.io/games/staffer-case-a-supernatural-mystery-adventure
- 未解決事件は終わらせないといけないから（人物列×時系列配置、固定と鍵）: https://gameline.jp/ncsru/story-walkthrough/
- Chronicles of Crime（証拠ボード、赤=所持／青=伝聞）: https://www.rulespal.com/chronicles-of-crime-millennium-1900/rulebook / https://shelfgamer.com/reviews/chronicles-of-crime/
- Murder Mystery Machine（赤い糸ボード）: https://freedomx.com/five-new-detective-games-you-might-have-missed
- 現行手帳の実装確認: `src/notebook.js`（事実24件・リンク15本、SVG線未描画、結べるペア発光）
