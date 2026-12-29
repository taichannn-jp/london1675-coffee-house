/**
 * 1675 London — Story data: areas, 15 time slots, characters, endings.
 * SPEC.md §5-§7 is the source of truth for people, events and outcomes.
 */

export const AREAS = {
  modern: { id: 'modern', name: '現代の街', center: { x: 0, z: -170 }, radius: 26 },
  coffee: { id: 'coffee', name: 'コーヒーハウスと広場', center: { x: 0, z: 6 }, radius: 26 },
  print: { id: 'print', name: '印刷所と新聞売りの路地', center: { x: -62, z: 6 }, radius: 26 },
  wharf: { id: 'wharf', name: 'テムズ川波止場と市場', center: { x: 0, z: 86 }, radius: 30 },
  palace: { id: 'palace', name: 'ホワイトホール宮殿', center: { x: 64, z: -6 }, radius: 28 },
  tavern: { id: 'tavern', name: '酒場と長屋', center: { x: -58, z: -58 }, radius: 28 },
};

export const PHASE_LABELS = ['朝', '昼', '夜'];

// 15 slots: 5 days x morning/afternoon/night (SPEC §6).
// objective always connects: what happened -> why go next -> who is in trouble.
export const SLOTS = [
  {
    day: 1, phase: 0, area: 'wharf', title: '波止場の騒ぎ',
    objective: '偽の噂で荷役夫たちが騒いでいる。積荷と船の記録を自分の目で確かめ、食い違いを見つけよう。',
  },
  {
    day: 1, phase: 1, area: 'coffee', title: '噂の出所',
    objective: '王から5日間の調査を任された。今朝の「船が沈んだ」という嘘は、情報が集まるコーヒーハウスから流れたらしい。店に入り、隣の席で商人と新聞発行者の話を聞こう。',
  },
  {
    day: 1, phase: 2, area: null, title: '閉鎖を迫る声',
    objective: '店の外では、閉鎖を訴える声も強い。宮殿で治安責任者の言い分を聞くか、酒場で家庭が壊れたという女性の訴えを聞くか。どちらか一方しか今夜は回れない。',
  },
  {
    day: 2, phase: 0, area: 'print', title: '号外の印刷所',
    objective: '昨日の騒ぎが、もう号外になっている。印刷所の路地で、発行者が何を刷り、誰と会っているのか確かめよう。',
  },
  {
    day: 2, phase: 1, area: 'wharf', title: '破産した小商人',
    objective: '嘘の噂で茶葉の値段が崩れ、小さな商人が破産した。崩れた値段で買い叩いた者がいるはずだ。波止場の帳簿（取引の記録）と船員の証言で、誰が得をしたか確かめよう。',
  },
  {
    day: 2, phase: 2, area: 'coffee', title: '夜の店内',
    objective: '妻は「夫がコーヒーハウスに入り浸って家庭が壊れた」と訴えた。だが店は仕事の紹介所でもある。夫が本当に店で何をしているか、夜の店内で確かめよう。',
  },
  {
    day: 3, phase: 0, area: 'tavern', title: '嘆願書の裏側',
    objective: '夫は遊んでいたのではなく、仕事と借金の相談先を探していた。酒場で妻にその事実を突きつけ、訴えの裏側を聞き出そう。',
  },
  {
    day: 3, phase: 1, area: 'coffee', title: '商人への追及',
    objective: '帳簿から、値崩れで得をしたのは商人の仲間だと分かった。コーヒーハウスで商人に証拠を突きつけ、なぜ仲間をかばうのか聞き出そう。',
  },
  {
    day: 3, phase: 2, area: 'palace', title: '執務室の書類',
    objective: '治安責任者は「集会は内戦の火種だ」と閉鎖を迫る。26年前の内戦の記憶がその根拠だ。宮殿の執務室まわりを調べ、主張の裏の狙いを確かめよう。',
  },
  {
    day: 4, phase: 0, area: 'print', title: '発行者への追及',
    objective: '資金の受け渡しと逮捕リスト。2つの手がかりを結び、印刷所で発行者を追及しよう。',
  },
  {
    day: 4, phase: 1, area: 'palace', title: '王との中間報告',
    objective: '進言の前日。宮殿で王と二人きりで話し、王が本当に恐れているものを聞こう。',
  },
  {
    day: 4, phase: 2, area: null, title: '干渉者との決着',
    objective: '干渉者の潜伏先の目星がついた。踏み込んで工作を断ち切るか、残った証拠を回収するか、衝突寸前の市民と衛兵の間に入るか。今夜できるのは一つだけだ。',
  },
  {
    day: 5, phase: 0, area: null, title: '最終日の朝',
    objective: '進言の朝。街を巡り、5日間で変わった空気を自分の目で確かめてから宮殿へ向かおう（2か所まわると進言の時間になる）。',
  },
  {
    day: 5, phase: 1, area: 'palace', title: '最終進言',
    objective: '宮殿の謁見の間。王の背後には治安責任者、商人、市民が並んでいる。誰かの生活を潰して誰かを救う進言を、手帳の因果を根拠に突きつけよう。',
  },
  {
    day: 5, phase: 2, area: 'coffee', title: 'その後の街',
    objective: '数年後のロンドン。自分の選択が街に何をもたらしたか、歩いて確かめよう。',
  },
];

export const CHARACTERS = {
  king: { id: 'king', name: 'チャールズ2世', asset: 'character_king', tint: null },
  merchant: { id: 'merchant', name: '商人', asset: 'character_merchant', tint: null },
  publisher: { id: 'publisher', name: '新聞発行者', asset: 'character_publisher', tint: null },
  security: { id: 'security', name: '治安責任者', asset: 'character_security', tint: null },
  wife: { id: 'wife', name: '恨む市民の妻', asset: 'character_wife', tint: null },
  interferer: { id: 'interferer', name: 'フードの人物', asset: 'character_citizen_gent', tint: 0x181820 },
  husband: { id: 'husband', name: '日雇いを探す夫', asset: 'character_citizen_dock', tint: 0x3d4a3a },
};

// Where each main character stands in each slot (null = not present).
// Positions are world coordinates near their district's focal point.
export const CHARACTER_PLACEMENT = [
  { king: [2.5, 82], merchant: null, publisher: null, security: null, wife: null, husband: null },
  { king: null, merchant: 'seat', publisher: 'seat', security: null, wife: null, husband: null },
  { king: null, merchant: null, publisher: null, security: [60, -2], wife: [-56, -52], husband: null },
  { king: null, merchant: null, publisher: [-62, 2], security: null, wife: null, husband: null, interferer: [-67, 19] },
  { king: null, merchant: null, publisher: null, security: null, wife: null, husband: null },
  { king: null, merchant: null, publisher: null, security: null, wife: null, husband: [1.8, -4.2] },
  { king: null, merchant: null, publisher: null, security: null, wife: [-56, -52], husband: null },
  { king: null, merchant: [-2.6, -3.4], publisher: null, security: null, wife: null, husband: null },
  { king: null, merchant: null, publisher: null, security: [66, -12], wife: null, husband: null },
  { king: null, merchant: null, publisher: [-62, 2], security: null, wife: null, husband: null },
  { king: [64, -10], merchant: null, publisher: null, security: null, wife: null, husband: null },
  { king: null, merchant: null, publisher: null, security: [60, -2], wife: [-56, -52], husband: null, interferer: [-70, 20] },
  { king: null, merchant: [4, 4], publisher: [-60, 8], security: [60, -2], wife: [-56, -52], husband: null },
  { king: [64, -10], merchant: [61.5, -7], publisher: null, security: [66.5, -7], wife: [64, -5.2], husband: null },
  { king: null, merchant: null, publisher: null, security: null, wife: null, husband: null },
];

export const ENDINGS = {
  closure: {
    id: 'closure',
    title: '強硬閉鎖',
    choiceLabel: 'コーヒーハウスを即刻閉鎖する',
    choiceHint: '暴動と内戦の芽を摘み、治安と王の威厳を守る。ただし情報網は途絶える。',
    londonTitle: '数年後のロンドン — 静まり返った広場',
    londonLines: [
      'コーヒーハウスの扉には板が打ち付けられ、広場から人の声が消えた。',
      '暴動は起きなかった。だが船便の知らせも、保険の取り決めも、届くのが何日も遅れるようになった。',
      '商人たちは路地の隅で小声で話す。議論の場は消えたのではなく、見えない場所へ潜っただけだった。',
    ],
    modernTitle: '現代 — 戻らなかった日常',
    modernLines: [
      '帰ってきた現代の街には、やはりカフェがなかった。',
      'ニュースは当局の発表だけ。誰もが静かで、誰もが何も知らない。',
      '秩序は守られた。その代わりに、人々が集まって考える場所が、この街から消えたままになった。',
    ],
    benefit: '治安と王の威厳は守られ、流血の衝突は避けられた。',
    sacrifice: '情報網が途絶えて経済は停滞し、現代のカフェと自由なニュースは消えたままになった。',
  },
  conditional: {
    id: 'conditional',
    title: '監視付きの条件存続',
    choiceLabel: '監視と通報の義務付きで存続させる',
    choiceHint: '経済と議論の場を残す。ただし店は常に見張られ、王の権威には傷が残る。',
    londonTitle: '数年後のロンドン — 見張られた店、続く議論',
    londonLines: [
      'コーヒーハウスは残った。扉の脇には営業許可の札と課税の証文、そして衛兵の姿がある。',
      '船便の知らせは今日も店から広がり、のちのロイズ保険につながる取引もここで結ばれている。コーヒーへの課税は王室と政府の収入にもなった。',
      'だが店主は毎週、客の名簿を宮殿へ届ける。自由な議論は、見張られながら続いている。',
    ],
    modernTitle: '現代 — 戻ってきた日常',
    modernLines: [
      '帰ってきた現代の街角に、カフェの明かりがあった。',
      '新聞売り場には何紙もの新聞が並び、人々が記事を巡って言い合っている。',
      'あの店から育ったジャーナリズムと郵便・金融の仕組みが、数百年かけてこの日常を支えていた。',
    ],
    benefit: '経済と議論の場が残り、現代のカフェ・ニュース・保険金融の土台が回復した（史実でも課税と条件付きで存続）。',
    sacrifice: '監視は形骸化してデマも残り、王の権威が傷ついて議会との対立は深まった。',
  },
  free: {
    id: 'free',
    title: '完全自由化',
    choiceLabel: '規制を撤廃し、完全に自由にする',
    choiceHint: '言論と経済は史実以上に広がる。ただし煽動を止める手立てはなくなる。',
    londonTitle: '数年後のロンドン — 沸き立つ街、血の代償',
    londonLines: [
      'コーヒーハウスは増え続け、印刷所は夜通し号外を刷っている。商いも議論も、かつてないほど盛んだ。',
      'だが陰謀論のビラが街を覆い、煽られた群衆と衛兵の衝突で、多くの命が失われた。',
      '自由は本物だった。その自由が人を殺すことも、本当だった。',
    ],
    modernTitle: '現代 — 活気と騒乱の街',
    modernLines: [
      '帰ってきた現代の街は活気に満ちていた。カフェもニュースも、どこにでもある。',
      '同時に、根拠のない噂が一瞬で街を駆け巡り、人々が言い争う声も絶えない。',
      '誰もが自由に語れる街。その自由とどう付き合うかは、今もこの街の宿題のままだった。',
    ],
    benefit: '言論と経済が史実以上に拡大し、現代の街にも活気が戻った。',
    sacrifice: '陰謀論と過激な煽動が制御不能になり、流血の衝突で多数の犠牲が出た。',
  },
};

export function slotLabel(slot) {
  return `${slot.day}日目 ${PHASE_LABELS[slot.phase]}`;
}

// Epilogue tour: years later, every district shows what the choice did there.
// Each scene is a place, what the player sees, and one resident's voice.
export const EPILOGUE_SCENES = {
  closure: [
    { area: 'coffee', x: 0, z: 3, label: '板の打ち付けられた店先を見る',
      text: 'コーヒーハウスの扉には板が打ち付けられ、広場から人の声が消えた。商人たちは路地の隅で小声で話す。議論の場は、見えない場所へ潜っただけだった。',
      voice: ['衛兵', '「集会は禁止だ。……だが、噂は前より見えにくくなったな」'] },
    { area: 'print', x: -62, z: 8, label: '静まり返った印刷所の路地を見る',
      text: '印刷所の路地は静かだ。号外もビラも消えたが、王宮の発表以外の知らせも、もう届かない。',
      voice: ['元・新聞売り', '「刷るものがなくなってね。今は宮殿の通達を配るだけさ」'] },
    { area: 'wharf', x: 0, z: 86, label: '波止場の取引を見る',
      text: '波止場では船便の知らせが何日も遅れて届く。保険の取り決めも進まず、荷は積まれたまま滞っている。',
      voice: ['荷役夫', '「船は来てるのに、知らせが来ねえ。仕事が回らんよ」'] },
    { area: 'palace', x: 64, z: -2, label: '宮殿前の静けさを見る',
      text: '宮殿前は秩序正しく静かだ。暴動は起きなかった。王の威厳は保たれている。',
      voice: ['宮殿の書記', '「街は静かです。……税の入りは、年々細っておりますが」'] },
    { area: 'tavern', x: -58, z: -54, label: '酒場と長屋の夜を見る',
      text: '酒場では誰もが小声だ。仕事の口も借金の相談も、店がなくなって行き場を失った。',
      voice: ['長屋の女性', '「夫は家にいるようになったよ。仕事の口まで、なくなったけどね」'] },
  ],
  conditional: [
    { area: 'coffee', x: 0, z: 3, label: '営業許可の札と衛兵を見る',
      text: 'コーヒーハウスは残った。扉の脇には営業許可の札と衛兵の姿。店主は毎週、客の名簿を宮殿へ届ける。自由な議論は、見張られながら続いている。',
      voice: ['常連客', '「見張られてても、ここでしか聞けない話があるんだ」'] },
    { area: 'print', x: -62, z: 8, label: '印刷所の路地を見る',
      text: '印刷所は号外を刷り続けている。検閲の目をかいくぐり、真実も噂も同じ印刷機から出てくる。',
      voice: ['新聞売り', '「号外だよ！ 宮殿の悪口も、船の到着も、全部載ってるよ！」'] },
    { area: 'wharf', x: 0, z: 86, label: '波止場の取引を見る',
      text: '船便の知らせは今日も店から広がり、保険の取り決めもここで結ばれている。交易の血流は止まらなかった。',
      voice: ['船員', '「入港の知らせは店で聞くのが一番早い。昔も今もな」'] },
    { area: 'palace', x: 64, z: -2, label: '宮殿前の様子を見る',
      text: '宮殿の衛兵は店の名簿を受け取る。だが監視は形骸化し、王の権威には傷が残った。議会との対立は深まっている。',
      voice: ['宮殿の書記', '「名簿は届きます。中身が本当かどうかは、誰も確かめませんが」'] },
    { area: 'tavern', x: -58, z: -54, label: '酒場と長屋の夜を見る',
      text: '酒場では店帰りの男たちが仕事の口を分け合う。生活は苦しいままだが、相談できる場所は残った。',
      voice: ['長屋の女性', '「店で仕事を見つけてきたよ。あたしも、たまに新聞を読んでもらうんだ」'] },
  ],
  free: [
    { area: 'coffee', x: 0, z: 3, label: 'ビラの貼られた店先を見る',
      text: 'コーヒーハウスは増え続け、議論も商いもかつてないほど盛んだ。だが陰謀論のビラが店先を覆い、煽られた群衆と衛兵の衝突で多くの命が失われた。',
      voice: ['常連客', '「自由だよ。自由すぎて、昨日の噂で人が死んだ」'] },
    { area: 'print', x: -62, z: 8, label: '夜通し刷る印刷所を見る',
      text: '印刷所は夜通し号外を刷る。真実の告発も、根拠のない陰謀論も、同じ速さで街を駆け巡る。',
      voice: ['新聞売り', '「号外！ 号外！ どっちが本当かは、買って確かめてくれ！」'] },
    { area: 'wharf', x: 0, z: 86, label: '沸き立つ波止場を見る',
      text: '交易は史実以上に拡大し、波止場は活気に満ちている。だが偽の噂ひとつで、値段も人の怒りも一瞬で跳ね上がる。',
      voice: ['荷役夫', '「景気はいい。だが噂が走ると、みんな一斉に狂うんだ」'] },
    { area: 'palace', x: 64, z: -2, label: '宮殿前の群衆を見る',
      text: '宮殿前では抗議の群衆が絶えない。煽動を止める手立てはなく、王権は世論の波に翻弄されている。',
      voice: ['衛兵', '「集会は自由だ。……その自由を、俺たちが血で受け止めてる」'] },
    { area: 'tavern', x: -58, z: -54, label: '酒場と長屋の夜を見る',
      text: '酒場では誰もが自由に語る。仕事の口も噂も溢れているが、怒りの矛先を探す声もまた、毎晩響いている。',
      voice: ['長屋の女性', '「言いたいことは言えるようになったよ。その分、喧嘩も増えたけどね」'] },
  ],
};
