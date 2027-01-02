// 広州1839の町の規則。画面には触らないので、node で何千回でも遊ばせて確かめられる。
// 持つ記録は5種類: 生死(gone) 信頼(trust) 噂(rumors) 物と銀(silver, flags) 日付(day, slot)
// 出来事は events.js、人がいなくなった時の町の反応は world.js にある
import { alive, lose, head, headName, britainHere, confiscated, closed, mourning, react, helloIf, sceneIf } from './world.js';
import { makeEvents, EFFECTS, britishIn } from './events.js';
export { alive, head, headName, britainHere, confiscated, closed, react, britishIn };

export const DAYS = ['1839年3月', '1839年6月', '1839年7月'];
export const SLOTS = ['朝', '昼', '夜'];
export const PLACES = {
  factory: '商館の広場', office: '行商の会所', clinic: '医院', studio: '画室', teahouse: '茶館', exchange: '両替屋',
  yamen: '役所', market: '市場', den: '煙館', house: '陳の家', wharf: '波止場', boat: '舟着き場', humen: '虎門の浜',
};
export const ACTIONS = 2;

// sched: 日ごとの [朝, 昼, 夜] の居場所。null は町にいない
const same = (a) => [a, a, a];
export const PEOPLE = {
  lin: { name: '林則徐', role: '皇帝の特命の大臣', model: 'c_lin', real: true, sched: [['yamen', 'factory', 'yamen'], ['humen', 'humen', 'yamen'], ['yamen', 'yamen', 'yamen']] },
  deng: { name: '鄧廷楨', role: '広東と広西の長官', model: 'c_deng', real: true, sched: [['yamen', 'yamen', 'teahouse'], ['yamen', 'humen', 'yamen'], ['yamen', 'teahouse', 'yamen']] },
  guan: { name: '関天培', role: '水軍の提督', model: 'c_guan', real: true, sched: [['boat', 'factory', 'boat'], ['humen', 'humen', 'boat'], ['boat', 'wharf', 'boat']] },
  howqua: { name: '伍秉鑑', role: '商人組合の筆頭', model: 'c_howqua', real: true, sched: same(['office', 'office', 'teahouse']) },
  elliot: { name: 'エリオット', role: '英国の貿易監督官', model: 'w_elliot', real: true, sched: [['factory', 'factory', 'factory'], null, null] },
  dent: { name: 'デント', role: '英国の商人', model: 'w_dent', real: true, sched: [['factory', 'factory', 'office'], null, null] },
  parker: { name: 'パーカー', role: '米国の医師で宣教師', model: 'w_parker', real: true, sched: same(['clinic', 'clinic', 'clinic']) },
  lam: { name: '林官', role: '画家', model: 'c_lam', real: true, sched: [['studio', 'studio', 'teahouse'], ['studio', 'humen', 'studio'], ['studio', 'studio', 'teahouse']] },
  chen: { name: '陳さん', role: '農民', model: 'c_chen', sched: same(['house', 'exchange', 'house']) },
  alan: { name: '阿蘭', role: '陳さんの妻', model: 'c_wife', sched: same(['house', 'house', 'house']) },
  mei: { name: '小梅', role: '陳さんの娘', model: 'c_mei', sched: same(['market', 'market', 'wharf']) },
  cheng: { name: '阿成', role: '小梅の兄', model: 'c_cheng', sched: same(['house', 'wharf', 'den']) },
  he: { name: '老何', role: '通訳', model: 'c_he', sched: [['office', 'exchange', 'teahouse'], ['office', 'yamen', 'teahouse'], ['office', 'exchange', 'teahouse']] },
  wu: { name: '呉', role: '役人', model: 'c_wu', sched: same(['market', 'yamen', 'den']) },
  zheng: { name: '鄭', role: '煙館の女主人', model: 'c_madam', sched: same(['market', 'den', 'den']) },
  hai: { name: '阿海', role: '舟で暮らす船頭', model: 'c_hai', sched: same(['boat', 'boat', 'wharf']) },
  thomas: { name: 'トーマス', role: '英国の商人', model: 'w_thomas', sched: [['factory', 'factory', 'boat'], null, null] },
  john: { name: 'ジョン', role: '英国の船員', model: 'w_john', sched: [['boat', 'wharf', 'teahouse'], null, ['boat', 'boat', 'boat']] },
};
export const ORDER = Object.keys(PEOPLE);

export function newGame() {
  return { v: 2, day: 0, slot: 0, ap: ACTIONS, silver: 1, fear: 0, trust: {}, gone: {}, met: {}, done: {}, flags: {}, rumors: [], events: {}, notes: [], news: [], decisions: 0, over: false };
}
export const trust = (S, id) => S.trust[id] || 0;
const warm = (S, id, n = 1) => { S.trust[id] = trust(S, id) + n; };
// 行き先が閉まっている時に向かう場所。なければ家にこもる
const FALLBACK = { deng: 'yamen', howqua: 'office', lam: 'studio', he: 'market', john: 'boat', wu: 'market', cheng: 'house', lin: 'yamen', guan: 'boat' };
export const castOf = (S, ev) => EVENTS[ev].cast(S).filter((id) => id && alive(S, id));
export function where(S, id) {
  if (S.gone[id]) return null;
  for (const ev of eventsNow(S)) if (castOf(S, ev).includes(id)) return EVENTS[ev].place;   // 当事者はその場に集まる
  const d = PEOPLE[id].sched[S.day];
  let place = d ? d[S.slot] : null;
  if (!place) return null;
  if (mourning(S) && ['chen', 'alan', 'mei', 'cheng'].includes(id)) return 'house';
  const c = closed(S);
  if (place === 'humen' && id === 'lam' && !(confiscated(S) && head(S))) place = 'studio';
  if (c[place]) place = FALLBACK[id] && !c[FALLBACK[id]] ? FALLBACK[id] : null;
  return place;
}
export const here = (S, place) => ORDER.filter((id) => where(S, id) === place);
export function note(S, id, title, text, kind = '史実') {
  if (!S.notes.some((n) => n.id === id)) { S.notes.push({ id, title, text, kind }); return true; }
  return false;
}
export const officialName = (S) => (S.gone.wu ? '代わりの役人' : '呉');

// ---- 噂。同じ場所にいた人へ、次の時間に移る ----
function haiRuns(S) {
  if (!alive(S, 'hai')) return null;
  lose(S, 'hai', 'fled', '役人に追われて川下へ移った');
  return '舟の話が役人の耳に入り、阿海は川下へ逃げた';
}
const RUMORS = {
  informer: { text: 'よそ者が、役所に人の名を告げた', on: { mei: (S) => { S.trust.mei = -9; return '小梅が、知らせたのが誰かを聞いた'; } } },
  feed: { text: 'よそ者が、囲まれた商館に食べ物を運んだ', on: { wu: (S) => { S.fear++; return '呉が、商館に食べ物を運んだよそ者を探している'; } } },
  boat: { text: '阿海の舟が、夜に外国人を運んだ', on: { lin: (S) => haiRuns(S), guan: (S) => haiRuns(S), wu: (S) => haiRuns(S) } },
  heTalk: { text: '老何は、両方に話を売っている', on: { lin: (S) => { if (alive(S, 'he')) { lose(S, 'he', 'expelled', '両方に話を売ったとして町を追われた'); return '老何が町を追われた'; } return null; }, wu: (S) => { if (alive(S, 'he')) { lose(S, 'he', 'expelled', '両方に話を売ったとして町を追われた'); return '呉が老何を町から追い出した'; } return null; } } },
  violence: { text: 'よそ者が、力ずくで人を倒した', on: { he: (S) => { warm(S, 'he', -3); return '老何は、もう口をきいてくれない'; }, mei: (S) => { warm(S, 'mei', -3); return '小梅が、あなたを怖がっている'; } } },
  cargo: { text: '荷が海に捨てられた。誰がやった', on: { wu: () => '荷を捨てた噂が、呉の耳に入った' } },
  stolen: { text: '処分の浜から、箱が1つ消えた', on: { lin: (S) => { S.fear += 2; return '林則徐が、消えた箱を探させている'; } } },
  kind: { text: 'あのよそ者は、よく手を貸してくれる', on: { alan: (S) => { warm(S, 'alan'); return null; }, howqua: (S) => { warm(S, 'howqua'); return null; } } },
};
export function rumor(S, key, place) {
  const knows = here(S, place);
  let r = S.rumors.find((x) => x.key === key);
  if (!r) S.rumors.push((r = { key, knows: [], told: [] }));
  for (const id of knows) if (!r.knows.includes(id)) r.knows.push(id);
  tell(S, r);
}
function tell(S, r) {
  for (const id of r.knows) {
    if (r.told.includes(id)) continue;
    r.told.push(id);
    const msg = RUMORS[r.key].on[id]?.(S);
    if (msg) S.news.push(msg);
  }
}
function spread(S) {
  for (const r of S.rumors) {
    const add = [];
    for (const place of Object.keys(PLACES)) {
      const ids = here(S, place);
      if (ids.some((id) => r.knows.includes(id))) add.push(...ids.filter((id) => !r.knows.includes(id)));
    }
    r.knows.push(...add);
    tell(S, r);
  }
}
export const rumorList = (S) => S.rumors.map((r) => ({ text: RUMORS[r.key].text, knows: r.knows.map((id) => PEOPLE[id].name) }));

// 話しかけた相手が、いまどんな状況にいるか。[3月, 6月, 7月]
export const SCENE = {
  lin: ['皇帝に任され、広州にアヘンを絶ちに来た大臣。商人にアヘンを差し出させようとしている', '取り上げたアヘン約2万箱を、虎門の浜で処分している', '英国の軍艦が沖に集まる中、女王へ手紙を書いている'],
  deng: ['広東と広西を治める長官。皇帝の大臣と一緒に、アヘンを取り締まる立場', '没収したアヘンの処分に立ち会う、地元の長官', '取り締まりの結果に、自分の地位がかかっている長官'],
  guan: ['清の水軍の大将。川と港の守りを任されている', '虎門の砲台の近くで、アヘンの処分を見張っている', '沖に英国の船が増え、戦いに備えている'],
  howqua: ['外国と商いができる商人組合の筆頭。外国商人の不始末は、この人が責任を負う', '英国人がマカオへ去り、貸した金が返らなくなった大商人', '貿易が止まりかけ、町の仕事がなくなるのを心配している大商人'],
  elliot: ['英国政府が置いた貿易の監督役。商館に閉じ込められた英国人を守ろうとしている', '', ''],
  dent: ['清で禁じられたアヘンを大量に売る英国の商人。役所から呼び出しを受けている', '', ''],
  parker: ['広州で眼科の病院を開く、米国の医師', 'アヘンをやめたい人も診る、米国の医師', '戦の噂の中でも病院を開き続ける、米国の医師'],
  lam: ['西洋の描き方で肖像画を描く、広州の画家', 'アヘンの処分を絵に残そうとする画家', '戦の噂で仕事が減った画家'],
  chen: ['米を作る農民。米は銅の銭で売れるが、税は銀で決まっている', '銀の値上がりで、税が実質重くなっている農民', '戦になれば田んぼを失うかもしれない農民'],
  alan: ['農民の陳さんの妻。家の切り盛りをしている', '息子の阿成の帰りを待つ母親', '物の値上がりに困る、陳さんの妻'],
  mei: ['市場で野菜を売る、陳さんの娘。兄の阿成を心配している', '家族の暮らしを市場の稼ぎで支えている', '戦を前に、家族の行く末を考えている'],
  cheng: ['港の荷運びをする青年。アヘンを吸い始めている', 'アヘンがやめられなくなった港の荷運び', '舟の仕事が減り、アヘンを買う金に困っている'],
  he: ['清の言葉と英語をつなぐ通訳。役所にも商人にも出入りする', '取り締まりで役所の仕事が増えた通訳', '両方の言い分を聞いて回る通訳'],
  wu: ['町の取り締まりをする下っ端の役人。見逃す代わりに金を受け取る', 'アヘンの取り締まりを急かされている下っ端の役人', '取り締まりの陰で、母の病に悩む役人'],
  zheng: ['客にアヘンを吸わせる煙館の女主人', '取り締まりの中でも煙館を開け続ける女主人', '役人への支払いに追われる、煙館の女主人'],
  hai: ['舟で寝起きする船頭。沖の船との荷運びも請け負う', '陸の人から見下されながら、舟で暮らす船頭', '夜の荷運びで稼ぐ船頭'],
  thomas: ['アヘンなどの荷を清へ運んできた、若い英国の商人', '', ''],
  john: ['英国の帆船で働く船員', '', '村人が殴り殺された夜、その村にいた英国の船員'],
};
export const sceneLine = (S, id) => sceneIf(S, id) || SCENE[id]?.[S.day] || SCENE[id]?.[0] || '';

// ---- 力を使う ----
export const OUTFITS = {
  work: { name: '青い仕事着', model: 'c_hero' },
  town: { name: '町の人の長着', model: 'c_town' },
  boat: { name: '船頭の服', model: 'c_hai' },
};
export const outfit = (S) => (OUTFITS[S.flags.outfit] ? S.flags.outfit : 'work');
export const recognized = (S) => S.flags.wanted === outfit(S);
export function setOutfit(S, id) { if (OUTFITS[id]) S.flags.outfit = id; }
/** 役人にいまの服を覚えられた */
export const seen = (S) => { S.flags.wanted = outfit(S); };
export function arrest(S) { seen(S); S.flags.arrests = (S.flags.arrests || 0) + 1; S.fear += 1; }
/** 名前のない兵や町の人を倒した数 */
export function harm(S, n, place) {
  if (!n) return;
  S.flags.harmed = (S.flags.harmed || 0) + n; S.fear += 1; S.decisions++; rumor(S, 'violence', place);
}
// いなくなった人の台詞は、代わりの人が言う
const SUBS = { lin: '役所の役人', deng: '役所の役人', guan: '水軍の兵', howqua: '商人の番頭', elliot: '英国の役人', dent: '別の英国商人', thomas: '別の英国商人', parker: '別の医師', lam: '別の画家', chen: '村の人', alan: '村の人', mei: '市場の人', cheng: '港の荷運び', he: '別の通訳', wu: '代わりの役人', zheng: '店の者', hai: '舟の者', john: '別の船員' };
export function speaker(S, who) {
  const id = ORDER.find((k) => PEOPLE[k].name === who);
  if (!id || !S.gone[id] || S.gone[id].type === 'leaving') return who;
  return id === 'lin' && alive(S, 'deng') ? '鄧廷楨' : SUBS[id];
}

// ---- 住人と話す ----
// lines は [話す人, 台詞]。台詞は創作。手帳に残る史実には note の kind を付ける。
const HELLO = {
  lin: ['アヘンは商いの品ではない。人の体と暮らしを壊す毒だ。', '商人から取り上げたアヘンは、この虎門の浜で残らず処分する。', 'イギリスの女王も、アヘンの害を知れば分かってくれるはずだ。'],
  deng: ['アヘンの取り締まりには、私なりの考えもあります。ですが、命じられた仕事は仕事です。', '皇帝に命じられた以上、没収したアヘンの処分はきちんとやります。', 'アヘンの取り締まりにしくじれば、次に罰を受けるのは私です。'],
  guan: ['外国の軍艦から広州の川を守るのが、私の役目だ。', '外国の軍人にも、礼儀をわきまえた者はいる。', 'だが相手がどんな人間でも、軍艦が川を上ってくれば撃たねばならん。'],
  howqua: ['清と英国のどちらが勝っても、商いの後始末で金を出すのは私なのですよ。', '英国の方々は川下へ移られました。残ったのは、私への借金だけです。', '外国の船が来なくなれば、茶を作る人も運ぶ人も、何万と食べていけなくなります。'],
  elliot: ['私はアヘンの商売が嫌いだ。だが、ここに閉じ込められている英国人は守らなければならない。', '', ''],
  dent: ['清の役人は私を捕まえたいらしい。だが私一人を捕まえても、アヘンの商いは終わらないぞ。', '', ''],
  parker: ['目の病を診るのに、どこの国の人かは関係ありません。', '眠れないという人が増えました。アヘンを吸う人も、取り締まる役人もです。', '患者さんたちが、川下に集まった英国の軍艦をこわがっています。'],
  lam: ['私は西洋の描き方で、見たままの顔を描きます。だから嫌がる人もいるんですよ。', 'アヘンの煙の中にいる人の顔も、絵に残しておきたいんです。', '戦の噂で、肖像画を頼むお客さんがぱったり来なくなりました。'],
  chen: ['うちの税は、銅の銭じゃなく銀で納める決まりになってるんだ。', '銀が高くなって、今年は米をどれだけ売れば税に足りるんだろうな。', '戦になるのか。田んぼは担いで逃げられないからな。'],
  alan: ['税が重くても、せめてこの家と田んぼだけは手放したくないんです。', '息子の阿成が、ゆうべも家に帰ってこないんです。', '町は外国の船の噂ばかり。お米まで値上がりして、困ります。'],
  mei: ['うちの兄の阿成を見なかった？　ゆうべも帰ってこなかったの。', '市の立つ日は、家族の分まで野菜を売って稼がなきゃ。', '戦になっても、家族みんながそろっていれば、どこでだって暮らせるよ。'],
  cheng: ['アヘンをやめろって話なら、放っといてくれよ。', 'アヘンを吸わないと、手が震えて荷も担げないんだ。', '舟の荷運びが減ってな。アヘンを買う金もない。'],
  he: ['清の役人と英国の商人の、両方から疑われないように立ち回る。それが通訳の仕事です。', '役所と商館の間の使い走りが増えて、もう足が棒ですよ。', '清の言葉と英語は訳せても、双方の本音までは訳せませんからね。'],
  wu: ['役人に用があるなら、それなりの包みを持ってこい。手ぶらの者はどいた、どいた。', '近ごろはアヘンの取り締まりで、上の役人がうるさくてな。', '母の具合が、よくなくてな。'],
  zheng: ['アヘンを吸わせる店だって言われるけどね、うちで働く子たちを食べさせなきゃならないんだよ。', '見逃してもらうお包みを、役人は来るたびに値上げしてくる。', '取り締まりが厳しくても、客は減らないよ。アヘンはやめられないのさ。'],
  hai: ['俺は舟で生まれて、今も舟で寝てる。人も荷も運ぶ船頭だ。', '舟暮らしは馬鹿にされる。陸に家を持つのが夢でな。', '夜に沖の船から荷を運ぶと、いい稼ぎになるんだ。'],
  thomas: ['英国は清のお茶を山ほど買うのに、清の人はうちの布をさっぱり買ってくれないんだ。', '', ''],
  john: ['船の上ばかりの毎日だ。早くイギリスに帰りたいよ。', '', '俺はあの夜、村にいた。村の人を誰が殴ったかは……。'],
};

/** 知っていることを増やす話題。once の話題は一度だけ出る */
const TOPICS = {
  thomas: [{ id: 'tea', label: '茶を何に使うのか聞く', lines: [['トーマス', 'イギリスじゃ、貧しい家でも毎朝紅茶を飲むんだ。茶の税が下がってからは、帰りの船はお茶で満杯さ。'], ['あなた', 'お茶の代金は、何で払うんですか。'], ['トーマス', '銀だよ。清の人は、うちの布を欲しがらないからな。']], run: (S) => note(S, 'tea', '茶と銀', '英国は清から大量の茶を買い、代金を銀で払っていた。1784年に茶の税が下がり、輸入が増えた。') },
    { id: 'opium', label: '銀をどう取り戻すのか聞く', need: (S) => S.notes.some((n) => n.id === 'tea'), lines: [['トーマス', 'インドで作ったアヘンを、商人が清へ運ぶのさ。そうすれば、お茶に払った銀がそっくり戻ってくる。'], ['あなた', 'アヘンは、清では禁止されていますよね。'], ['トーマス', '……だから、夜のうちに運ぶんだよ。']], run: (S) => { note(S, 'opium', 'アヘン', '英国はインドのアヘンを清へ密輸させ、茶で払った銀を取り戻した。清はアヘンを禁じていた。'); S.flags.cargoKnown = true; } },
    { id: 'dentplan', label: 'デントのことを聞く', who: 'dent', lines: [['トーマス', 'デントは、役所に出たら二度と帰れないと思ってる。舟で逃げるつもりらしい。']], need: (S) => trust(S, 'thomas') >= 1 && !!head(S), run: (S) => { S.flags.dentPlan = true; note(S, 'dentplan', 'デントの段取り', 'デントは舟で逃げる道を探している。', '創作'); } }],
  howqua: [{ id: 'silver', label: 'なぜ広州だけで商うのか聞く', lines: [['伍秉鑑', '外国の方が取引できるのは、この広州だけ。それも、皇帝に任された私ども商人とだけです。お代は銀でいただきます。']], run: (S) => note(S, 'silver', '広州の一口通商', '清は外国との商いを広州に限り、許した商人の組合に任せた。') }],
  he: [{ id: 'drain', label: '銀の値を聞く', lines: [['老何', '銀がどんどん海の向こうへ出ていくでしょう。少なくなれば、値が上がる。銅の銭で暮らす人は、たまったもんじゃありませんよ。']], run: (S) => note(S, 'drain', '銀が出ていく', 'アヘンの代金で銀が清から流れ出し、銅銭に対する銀の値が上がった。') },
    { id: 'dentplan', label: '商館の噂を聞く', who: 'dent', need: (S) => S.day === 0 && trust(S, 'he') >= 1 && !!head(S), lines: [['老何', 'ここだけの話ですよ。デントは舟を探しています。……私が言ったとは、言わないでください。']], run: (S) => { S.flags.dentPlan = true; note(S, 'dentplan', 'デントの段取り', 'デントは舟で逃げる道を探している。老何から聞いた。', '創作'); } },
    { id: 'pilfer', label: '処分の噂を聞く', need: (S) => S.day === 1 && trust(S, 'he') >= 1 && confiscated(S) && !!head(S), lines: [['老何', '箱を数える役人の手下が、「一箱こっそり回せば買う」と触れ回っていますよ。']], run: (S) => { S.flags.pilferKnown = true; note(S, 'pilfer', '抜き取りの噂', '処分の箱を抜き取ろうとする者がいる。', '創作'); } }],
  chen: [{ id: 'tax', label: '税のことを聞く', lines: [['陳さん', '税は銀1両。去年と同じだよ。'], ['陳さん', 'だが、その銀1両を手に入れるのに、親父の頃は銅銭1000枚。今は2000枚いる。'], ['陳さん', '税は増えてないことになってる。……なってるんだよ。']], run: (S) => { note(S, 'tax', '銀貴銭賎', '税は銀で納める。銀が高くなると、額が同じでも中身は増税になった。'); S.flags.taxKnown = true; } }],
  parker: [{ id: 'cheng', label: '阿成のことを聞く', who: 'cheng', need: (S) => !!S.met.cheng, lines: [['パーカー', '……患者さんのことは、本当は話さないのですが。一度だけ「やめたい」と言って、ここに来たことがあります。']], run: (S) => { S.flags.chengQuit = true; note(S, 'chengquit', '阿成の相談', '阿成は、一度だけ医師にやめたいと相談した。', '創作'); } },
    { id: 'hosp', label: '病院のことを聞く', lines: [['パーカー', '目の病気の人を、お金を取らずに診ています。清の人も、商館の外国人も来ますよ。']], run: (S) => note(S, 'parker', 'パーカーの病院', '米国の医師パーカーは広州で眼科の病院を開いた。') }],
  lin: [{ id: 'law', label: 'なぜそこまで禁じるのか聞く', lines: [['林則徐', '禁じるより、認めて税を取れと言う者もいる。だが税を数えている間に、民はやせ、兵は戦えなくなる。']], run: (S) => note(S, 'law', '清の禁令', '清ではアヘンを認めて税を取る案も出たが、道光帝は厳禁を選び、林則徐を広州へ送った。') }],
  deng: [{ id: 'view', label: '本当の考えを聞く', need: (S) => trust(S, 'deng') >= 1, lines: [['鄧廷楨', '実は一度、罪にするより税を取るほうがましだと考えました。今はもう、口にしません。']], run: (S) => note(S, 'deng', '鄧廷楨の立場', '鄧廷楨は個人としては罪にしない案に賛成だったとされるが、取り締まりを進めた。') }],
  elliot: [{ id: 'duty', label: '何を守るのか聞く', lines: [['エリオット', '私は、あの商売をいいと思ったことは一度もない。それでも、ここにいる自国民の命は私の責任なんだ。']], run: (S) => note(S, 'elliot', 'エリオットの立場', 'エリオットはアヘン貿易を嫌いながら、商人の安全と補償を引き受けた。') }],
  wu: [{ id: 'mother', label: '母親の具合を聞く', need: (S) => S.day === 2 || trust(S, 'wu') >= 1, lines: [['呉', '……母の目が、見えなくなってきてな。薬代がいる。受け取った金は、そこに消えるんだ。']], run: (S) => { S.flags.wuMother = true; note(S, 'wumother', '呉の母', '呉が受け取る金は、母の薬代になっている。', '創作'); } }],
  zheng: [{ id: 'ledger', label: '帳面のことを聞く', need: (S) => trust(S, 'zheng') >= 1, lines: [['鄭', '誰にいくら渡したか、全部帳面に書いてある。これがあるうちは、あたしの店はつぶせないよ。']], run: (S) => { S.flags.ledger = true; note(S, 'ledger', '鄭の帳面', '鄭は役人の名と金額を帳面に書いている。', '創作'); } }],
  mei: [{ id: 'secret', label: '兄の仕事のことを聞く', who: 'cheng', need: (S) => trust(S, 'mei') >= 2, lines: [['小梅', '……一度だけ、兄さんの代わりに荷物を運んだことがあるの。中身は聞かなかった。']], run: (S) => { S.flags.meiSecret = true; note(S, 'meisecret', '小梅の秘密', '小梅は一度だけ、兄の代わりに荷を運んだ。', '創作'); } }],
  alan: [{ id: 'debt', label: '困りごとを聞く', who: 'cheng', need: (S) => trust(S, 'alan') >= 1, lines: [['阿蘭', '夫には黙っていてください。阿成の借金を返すために、私もお金を借りたんです。']], run: (S) => { S.flags.debtKnown = true; note(S, 'debt', '阿蘭の借金', '阿蘭は夫に内緒で借金をしている。', '創作'); } }],
  lam: [{ id: 'paint', label: '絵を見せてもらう', who: 'parker', lines: [['林官', 'これは、パーカー先生の患者さんです。治る前の顔を、描き残しているんです。']], run: (S) => note(S, 'lam', '画家の林官', '林官は西洋風の肖像画を描き、パーカーの患者の絵も残した。') }],
  guan: [{ id: 'war', label: '戦になるのか聞く', lines: [['関天培', '向こうの船と大砲が強いことは、分かっている。それでも、この川は渡さん。']], run: (S) => note(S, 'guan', '関天培', '水軍の提督の関天培は、後に1841年の虎門の戦いで戦死する。') }],
  john: [{ id: 'home', label: '国の話を聞く', lines: [['ジョン', '妹が手紙をくれるんだ。紅茶が安くなったって、喜んでたよ。']], run: (S) => note(S, 'john', '水兵ジョン', '船員のジョンは、国の妹に仕送りをしている。', '創作') }],
  cheng: [{ id: 'why', label: 'なぜ吸うのか聞く', lines: [['阿成', '港の荷は重くてな。吸うと、その晩だけは背中が楽になるんだ。']], run: (S) => note(S, 'whysmoke', '吸う理由', '重い仕事の疲れを忘れるために吸い始め、やめられなくなった。', '創作') }],
  dent: [], hai: [{ id: 'night', label: '夜の仕事を聞く', need: (S) => trust(S, 'hai') >= 1, lines: [['阿海', '沖の大きな船から、木の箱を運ぶのさ。中身を聞かないのが、長生きのこつだ。']], run: (S) => { S.flags.cargoKnown = true; note(S, 'night', '夜の舟', '大きな船の荷は、小舟で夜のうちに岸へ運ばれた。', '創作'); } }],
};

/** 一緒に働く。行動を1つ使う */
const WORK = {
  mei: { label: '市場で野菜を売るのを手伝う', thanks: '助かった！　また手伝ってね。', silver: 1, friends: ['mei'] },
  cheng: { label: '港の荷運びを一緒にする', thanks: 'おまえ、意外と力があるな。また頼むよ。', silver: 1, friends: ['cheng', 'hai'] },
  he: { label: '通訳の使い走りをする', thanks: '助かりましたよ。また声をかけます。', silver: 1, friends: ['he', 'howqua'] },
  thomas: { label: '商館の帳簿を手伝う', thanks: '助かったよ。また来てくれ。', silver: 1, friends: ['thomas', 'elliot'] },
  chen: { label: '田んぼ仕事を手伝う', thanks: '助かったよ。一人じゃ日が暮れるところだった。', silver: 0, friends: ['chen', 'alan'] },
  hai: { label: '舟をこぐのを手伝う', thanks: '筋がいいな。また乗れよ。', silver: 1, friends: ['hai', 'john'] },
  parker: { label: '患者さんの順番待ちを手伝う', thanks: 'ありがとう。本当に助かりました。', silver: 0, friends: ['parker', 'lam'] },
  zheng: { label: '店の水くみをする', thanks: 'よく働くね。また来な。', silver: 1, friends: ['zheng', 'wu'] },
  lin: { label: '役所の書面を運ぶ', thanks: 'ご苦労。また頼む。', silver: 0, friends: ['lin', 'deng'] },
  deng: { label: '役所の書面を運ぶ', thanks: '助かります。また、お願いできますか。', silver: 0, friends: ['deng', 'lin'] },
};

/** 兵がいつも立っている場所 */
export const GUARDED = ['yamen', 'factory', 'humen'];
const STRIKE_OPTION = { id: 'strike', label: '力を使う', note: '相手も抵抗する。倒れた人は戻らない', danger: true };

export function talk(S, id) {
  const p = PEOPLE[id];
  S.met[id] = true;
  if (id === 'mei' && trust(S, 'mei') <= -5) return { lines: [['小梅', '……兄さんを役人に突き出した人と、話すことなんてない。']], options: [STRIKE_OPTION] };
  if (trust(S, id) <= -3) return { lines: [[p.name, '……（顔を背けて、答えない）']], options: [STRIKE_OPTION] };
  const lines = [[p.name, helloIf(S, id) || HELLO[id][S.day] || HELLO[id][0]]];
  const key = `${S.day}${S.slot}`, options = [];
  for (const t of TOPICS[id] || []) if (!S.done[`t:${id}:${t.id}`] && (!t.who || alive(S, t.who)) && (!t.need || t.need(S))) options.push({ id: `t:${t.id}`, label: t.label });
  const w = WORK[id];
  if (w && S.done[`w:${id}`] !== key) options.push({ id: 'work', label: w.label, note: `行動を1つ使う。${w.silver ? '銀を1枚もらえる。' : ''}相手との距離が縮まる`, off: S.ap < 1 ? 'この時間はもう動けない' : null });
  if (id === 'chen' && !S.flags.landKept) options.push({ id: 'give', label: '税の足しに銀を2枚渡す', note: '行動を1つ使う', off: S.silver < 2 ? '銀が足りない' : S.ap < 1 ? 'この時間はもう動けない' : null });
  if (id === 'alan' && S.flags.debtKnown && !S.flags.debtDone) {
    options.push({ id: 'payDebt', label: '借金を銀3枚で返す', note: '夫には知られない', off: S.silver < 3 ? '銀が足りない' : null });
    if (alive(S, 'chen')) options.push({ id: 'tellDebt', label: '陳さんに借金のことを話す', note: '家の中が荒れるかもしれない' });
  }
  if (id === 'parker' && S.flags.wuMother && !S.flags.wuClean && alive(S, 'wu')) options.push({ id: 'cure', label: '呉の母を診てくれるよう頼む', note: '呉は、包みを受け取る理由をなくす', off: trust(S, 'parker') < 1 ? '先に病院を手伝うと、頼みを聞いてもらえる' : S.ap < 1 ? 'この時間はもう動けない' : null });
  if (id === 'wu' && S.flags.meiSecret && !S.gone.mei && head(S)) options.push({ id: 'denounce', label: '荷を運んだ娘がいると告げる', note: '呉は喜ぶ。言った言葉は戻らない' });
  if (id === 'wu' && !S.flags.wuGift) options.push({ id: 'bribe', label: '銀を1枚、包んで渡す', off: S.silver < 1 ? '銀が足りない' : null });
  options.push(...shorePlans(S, id));
  if (id === 'mei' && S.day === 2 && !S.flags.leave) options.push({ id: 'leave', label: '戦になる前に、家族で町を出るよう勧める', off: trust(S, 'mei') < 2 ? 'まだ、そこまでの話を聞いてもらえる仲ではない' : null });
  options.push(STRIKE_OPTION);
  return { lines, options };
}

// 尖沙咀の浜への備え。事件の前(7月の朝と昼)にだけできる
const SHORE_PLANS = [
  { id: 'shoreWarn', who: () => 'hai', label: '尖沙咀の村に、水兵に気をつけるよう知らせてもらう', silver: 0, hint: '舟をこぐのを手伝って、阿海に信用してもらう', say: '分かった。村の網元に言っておく。水兵を見たら、戸を閉めろってな。' },
  { id: 'shoreLiquor', who: () => 'hai', label: '村の酒売りに、合図したら甕を下げるよう頼んでもらう', silver: 2, hint: '舟をこぐのを手伝って、阿海に信用してもらう', say: '銀2枚か。酒売りのばあさんには、それで話が通る。合図したら甕を下げるってよ。' },
  { id: 'shoreJohn', who: () => 'john', label: '村へ行くなら、早く仲間と舟へ戻ってほしいと頼む', silver: 0, hint: '舟をこぐのを手伝って、ジョンと知り合う', say: '酒を飲んで騒ぐのは、うちの連中の悪い癖だ。分かった、俺が連れて帰る。' },
  { id: 'shoreGuard', who: (S) => head(S), label: '尖沙咀の浜に、兵を立ててもらう', silver: 0, hint: '役所の書面を運んで、顔を覚えてもらう', say: '村の民を守るのは役所の務めだ。兵を数人出そう。' },
];
export function shorePlans(S, id) {
  if (!S.flags.shoreKnown || S.day !== 2 || S.events.shore || !britainHere(S) || !alive(S, 'john')) return [];
  return SHORE_PLANS.filter((p) => p.who(S) === id && !S.flags[p.id]).map((p) => ({
    id: p.id, label: p.label, note: `行動を1つ使う。${p.silver ? `銀を${p.silver}枚払う。` : ''}浜への備えになる`,
    off: trust(S, id) < 1 ? p.hint : S.silver < p.silver ? '銀が足りない' : S.ap < 1 ? 'この時間はもう動けない' : null,
  }));
}

export function act(S, id, choice) {
  const p = PEOPLE[id], place = where(S, id), key = `${S.day}${S.slot}`;
  const out = { lines: [] };
  if (choice.startsWith('t:')) {
    const t = TOPICS[id].find((x) => x.id === choice.slice(2));
    S.done[`t:${id}:${t.id}`] = true; t.run?.(S); out.lines = t.lines; return out;
  }
  S.decisions++;
  if (choice === 'work') {
    const w = WORK[id]; S.ap--; S.done[`w:${id}`] = key; S.silver += w.silver;
    for (const f of w.friends) if (alive(S, f)) warm(S, f);
    rumor(S, 'kind', place);
    out.lines = [['あなた', `${w.label.replace(/する$/, 'した').replace(/手伝う$/, '手伝った').replace(/運ぶ$/, '運んだ')}。`], [p.name, w.thanks]];
    out.toast = w.silver ? `銀が${S.silver}枚になった` : `${p.name}との距離が縮まった`;
  } else if (SHORE_PLANS.some((p) => p.id === choice)) {
    const plan = SHORE_PLANS.find((p) => p.id === choice);
    S.ap--; S.silver -= plan.silver; S.flags[plan.id] = true;
    out.lines = [[p.name, plan.say]]; out.toast = '浜への備えをした';
  } else if (choice === 'give') {
    S.ap--; S.silver -= 2; S.flags.landKept = true; warm(S, 'chen', 2); warm(S, 'mei'); warm(S, 'alan'); rumor(S, 'kind', place);
    out.lines = [['陳さん', '……実は、田んぼを半分手放す約束をしていたんだ。これで断れる。本当にありがとう。']];
  } else if (choice === 'payDebt') {
    S.silver -= 3; S.flags.debtDone = true; warm(S, 'alan', 2); warm(S, 'mei');
    out.lines = [['阿蘭', 'ありがとうございます。今夜は眠れそうです。']];
  } else if (choice === 'tellDebt') {
    S.flags.debtDone = true; S.flags.familyBroken = true; warm(S, 'alan', -4);
    out.lines = [['陳さん', 'なぜ黙っていた。……勝手にしろ。出ていきたければ出ていけ。'], ['阿蘭', 'あなたが、田んぼのことばかりだからでしょう。'], ['', '阿蘭は実家へ帰る支度を始めた。']];
  } else if (choice === 'cure') {
    S.ap--; S.flags.wuClean = true; warm(S, 'wu', 2);
    out.lines = [['パーカー', '連れてきてください。どなたのお母さんでも診ますよ。'], ['呉', '……母が、また自分で針に糸を通したんだ。もう、よけいな金はいらん。']];
  } else if (choice === 'denounce') {
    lose(S, 'mei', 'arrested', '役所に引かれ、町に戻らなかった'); warm(S, 'wu', 1); rumor(S, 'informer', place);
    out.lines = [['呉', 'よく知らせた。'], ['', 'その日のうちに、小梅は役所へ引かれていった。']];
  } else if (choice === 'bribe') {
    S.silver--; S.flags.wuGift = true; warm(S, 'wu', 1);
    out.lines = [['呉', '話の分かるよそ者じゃないか。']];
  } else if (choice === 'leave') {
    S.flags.leave = true;
    const family = [alive(S, 'chen') && '父さん', alive(S, 'alan') && '母さん'].filter(Boolean).join('と');
    out.lines = [['小梅', `${family ? `${family}に話してみる。` : '一人で決めるのは怖いけど、町を出るわ。'}${alive(S, 'cheng') ? '兄さんも、一緒に連れていく。' : ''}`]];
  } else if (choice === 'strike') {
    // ここに来るのは、戦って相手を倒したあと
    lose(S, id, 'fell', 'あなたの力で倒れ、戻らなかった'); S.fear += 2;
    rumor(S, 'violence', place);
    out.lines = [['', `${p.name}は倒れ、起き上がらなかった。`], ['あなた', '……もう、戻せない。']];
  }
  return out;
}

// ---- 出来事 ----
export const EVENTS = makeEvents({ trust, warm, rumor, officialName });
const val = (x, S) => (typeof x === 'function' ? x(S) : x);
/** いまこの時間の出来事。大きな枠(group)は、1つ起きたらその枠は終わり */
export function eventsNow(S) {
  const done = new Set(Object.keys(S.events).map((id) => EVENTS[id]?.group).filter(Boolean));
  return Object.entries(EVENTS).filter(([id, e]) => e.day === S.day && e.slot === S.slot && !S.events[id] && !done.has(e.group) && e.when(S)).map(([id]) => id);
}
export const eventCtx = (S, id) => EVENTS[id].ctx(S);
export const eventAsk = (S, id) => val(EVENTS[id].ask, S);
export const eventKind = (S, id) => val(EVENTS[id].kind, S);
/** いない人に関わるやり方は出さない。出ているのに選べない時は、足りないものだけを理由にする */
export function eventWays(S, id) {
  return EVENTS[id].ways.filter((w) => !w.show || w.show(S)).map((w) => ({ id: w.id, label: val(w.label, S), danger: w.danger, fight: val(w.fight, S), ask: val(w.ask, S) || null, off: w.need ? w.need(S) : null }));
}
export function plotFor(S, id) { const p = EVENTS[id].plot; return p && p.when(S) ? p : null; }
/** 出来事に立ち会って決める。answer は途中の問いの答え、plotPick は襲撃の問いの答え */
export function decide(S, id, wayId, answer = null, plotPick = null) {
  const e = EVENTS[id];
  S.decisions++;
  // 結末の言葉は、立ち会う前に町にいた人をもとに選ぶ
  const before = { ...S, gone: { ...S.gone } };
  let lines = [], pulled = false, out = null;
  if (plotPick !== null) {
    const r = e.plot.run(S, plotPick, answer); S.decisions++;
    lines = r.lines; out = r.out || null;
  }
  if (!out) {
    const w = e.ways.find((x) => x.id === wayId);
    if ((w.show && !w.show(S)) || (w.need && w.need(S))) throw new Error(`選べないやり方: ${id}/${wayId}`);
    const r = w.run(S, answer);
    lines = [...lines, ...r.lines]; pulled = pulled || !!r.pulled; out = r.out;
  }
  const o = e.outcomes[out];
  S.events[id] = { out, way: wayId, there: true, head: o[0], text: val(o[1], before), kind: val(o[2], before) };
  // 立ち会うと、この時間の残りは使い切る
  S.ap = 0;
  return { lines, pulled, out };
}

/** 時間を1つ進める。立ち会わなかった出来事は住人だけで進む */
export function advance(S) {
  S.news = [];
  for (const id of eventsNow(S)) {
    const before = { ...S, gone: { ...S.gone } }, e = EVENTS[id], out = e.ignore(S), o = e.outcomes[out];
    S.events[id] = { out, way: null, there: false, head: o[0], text: val(o[1], before), kind: val(o[2], before) };
    S.news.push(`${e.title}：${o[0]}`);
  }
  // 当事者がいなくて起きなかった脇の話は、理由を残す
  for (const [id, e] of Object.entries(EVENTS)) {
    if (e.group || e.day !== S.day || e.slot !== S.slot || S.events[id]) continue;
    const why = e.missing(S);
    S.events[id] = { out: null, way: null, there: false, head: '起きなかった', text: why, kind: '仮定' };
    S.news.push(why);
  }
  S.slot++;
  if (S.slot > 2) {
    S.slot = 0; S.day++; S.fear = Math.max(0, S.fear - 1);
    if (S.day === 1) {
      if (!britainHere(S)) S.news.push('3か月が過ぎた。英国の人たちは沖の船に残ったまま、町へは上がってこない。');
      else if (!confiscated(S)) S.news.push('3か月が過ぎた。英国の商人は、荷を抱えたまま沖の船へ移った。');
      else { S.news.push('3か月が過ぎた。英国の商人と監督官は、5月に広州を出てマカオへ移った。'); note(S, 'leave', '英国人の退去', '1839年5月、英国の商人と監督官は広州を出てマカオへ移った。'); }
    }
    if (S.day === 2) S.news.push(britainHere(S) ? '1か月が過ぎた。英国の船は、川下の香港の沖に集まっている。' : '1か月が過ぎた。川下の沖に、英国の軍艦の帆が増えた。');
    if (S.day === 2 && britainHere(S) && alive(S, 'john')) {
      S.flags.shoreKnown = true;
      note(S, 'linweixi', '尖沙咀の事件', '1839年7月7日、尖沙咀の村で英国などの水兵が村人の林維喜を打ち、翌日亡くなった。英国の監督官は犯人を清に渡さず、船の上で裁いた。');
    }
    if (S.flags.postsDown && S.day <= 2) { delete S.flags.postsDown; S.news.push('倒れた兵の代わりに、よその町から見知らぬ兵が送られてきた。'); }
  }
  S.ap = ACTIONS;
  if (S.day > 2) { S.over = true; S.day = 2; S.slot = 2; return S.news; }
  if (S.fear >= 3) { S.ap = 1; S.news.push('町があなたを怖がっている。人目を避けるので、この時間は1つしか動けない。'); }
  spread(S);
  return S.news;
}
/** 現代へ引き戻される。翌日の朝まで町だけが進む */
export function pullBack(S) {
  const news = [], day = S.day;
  while (!S.over && S.day === day) news.push(...advance(S));
  return news;
}

// ---- 香港の行き先 ----
// 最後の二択で決めるのではなく、3日間に町で起きたことの積み重ねで決まる。
// 持つ物差しは3つ: war 戦の火 / smuggle アヘンの密輸 / talk 話し合いの道。何もしなければ史実の道を通る。
export const FUTURES = {
  night: { name: '夜景の香港', kind: '史実', line: '戦争のあと、香港はイギリスの町になり、大きな港の街に育った。' },
  lease: { name: '借りた港町', kind: '仮定', line: '戦争は起きた。けれど島は奪われず、期限を決めて貸す約束になった。' },
  fort: { name: '軍の島', kind: '仮定', line: '戦いは大きく長くなり、香港は大砲と軍艦の並ぶ島になった。' },
  village: { name: '静かな漁村', kind: '仮定', line: '戦争は起きなかった。香港は、舟の明かりがともる村のままだ。' },
  smuggle: { name: '密輸の港', kind: '仮定', line: '戦争は起きなかった。かわりにアヘンの密輸が続き、香港は闇の商いで栄える町になった。' },
  qingport: { name: '清が開いた港', kind: '仮定', line: '清は話し合いで港を開いた。香港は、清の町のまま大きくなった。' },
};
// 最後に一つだけ、見てきたことをロンドンへ届けられる。町で知ったものしか選べない(仮定)
export const EVIDENCE = [
  { id: 'tax', label: '村の税が重くなった話', note: '戦争に反対する理由が、一つ増える', need: (S) => S.notes.some((n) => n.id === 'tax'), effect: [-1, 0, 1, '村の税の話が、ロンドンに届いた'] },
  { id: 'trade', label: 'お茶と銀とアヘンの流れ', note: 'アヘンで代金を取り戻していることが、議員に知られる', need: (S) => ['tea', 'opium'].every((id) => S.notes.some((n) => n.id === id)), effect: [-1, -1, 0, 'お金の流れが、ロンドンで知られた'] },
  { id: 'letter', label: '手元に残した清の手紙', note: '清の側の言い分が、議員に伝わる', need: (S) => S.events.letter?.out === 'kept', effect: [-1, 0, 1, '清の手紙が、ロンドンで読まれた'] },
  { id: 'loss', label: '囲まれた商館で見たこと', note: '商人の損を知った議員が、戦争に傾く', need: (S) => !!S.events.siege?.there, effect: [1, 0, 0, '商人が損をした様子が、ロンドンに伝わった'] },
  { id: 'none', label: '何も知らせない', note: '町で起きたことだけで決まる', need: () => true, effect: null },
];
export const evidenceList = (S) => EVIDENCE.filter((e) => e.need(S));
export function future(S) {
  const reasons = [];
  const add = (key, [war, smuggle, talk, text], there, more) => reasons.push({ key, war, smuggle, talk, text, there, ...more });
  for (const id of Object.keys(EVENTS)) { const r = S.events[id], e = r?.out && EFFECTS[id]?.[r.out]; if (e) add(id, e, r.there, { out: r.out }); }
  const fell = (id) => S.gone[id]?.type === 'fell';
  for (const id of ['dent', 'thomas', 'john', 'elliot']) if (fell(id)) add(`fell-${id}`, [2, 0, 0, `${PEOPLE[id].name}が倒れ、イギリスが兵を出す理由ができた`], true);
  if (fell('lin') && S.events.humen?.out !== 'linFallen') add('fell-lin', [1, 1, 0, '林則徐が倒れ、アヘンの取り締まりがゆるんだ'], true);
  for (const id of ['deng', 'guan', 'wu']) if (fell(id)) add(`fell-${id}`, [0, 0, -1, `${PEOPLE[id].name}が倒れ、清の役所が身構えた`], true);
  if (S.flags.britainLeft) add('britainLeft', [0, 0, -1, '誰がやったか分からないまま、英国の人が引き上げた'], true);
  if (S.flags.gunboat) add('gunboat', [1, 0, -1, '犯人の引き渡しを求めて、軍艦が呼ばれた'], true);
  if (!head(S)) add('noHead', [0, 1, 0, '取り締まりを指図する人がいなくなった'], true);
  if (S.flags.stormed) add('stormed', [0, 0, -1, '処分の浜で兵が倒され、話し合いの空気が消えた'], true);
  const harmed = (S.flags.harmed || 0) + ORDER.filter((id) => S.gone[id]?.why === 'あなたの力で倒れ、戻らなかった').length;
  if (harmed >= 3) add('harmed', [1, 0, -1, '町で力を振るう者が出て、清も英国も身構えた'], true);
  if (S.flags.wuClean) add('wuClean', [0, 0, 1, '呉が、よけいな金を受け取らなくなった'], true);
  const ev = EVIDENCE.find((e) => e.id === S.flags.evidence);
  if (ev?.effect) add('evidence', ev.effect, true, { ev: ev.id });
  const sum = (k) => reasons.reduce((n, r) => n + r[k], 0);
  const war = 3 + sum('war'), smuggle = sum('smuggle'), talk = sum('talk');
  const id = war >= 5 ? 'fort' : war >= 2 ? (talk >= 2 ? 'lease' : 'night') : smuggle >= 3 ? 'smuggle' : talk >= 3 ? 'qingport' : 'village';
  return { id, war, smuggle, talk, reasons };
}
/** 物差しを言葉にする */
export const gauges = ({ war, smuggle, talk }) => [
  ['戦の火', war >= 5 ? '大きく燃えている' : war >= 2 ? '戦争になりそう' : '戦争は避けられそう'],
  ['アヘンの密輸', smuggle >= 3 ? '町にあふれている' : smuggle >= 1 ? '続いている' : 'おさえられている'],
  ['話し合いの道', talk >= 3 ? '開いている' : talk >= 2 ? '開きかけている' : 'ほとんど閉じている'],
];
export const effectWords = (r) => [r.war > 0 ? '戦の火が強まった' : r.war < 0 ? '戦の火が弱まった' : '', r.smuggle > 0 ? 'アヘンが広がった' : r.smuggle < 0 ? 'アヘンの流れが細くなった' : '', r.talk > 0 ? '話し合いの道が開いた' : r.talk < 0 ? '話し合いの道が閉じた' : ''].filter(Boolean).join('。');

// ---- 終わり ----
export const ANCESTORS = {
  mei: {
    who: 'ナオ', model: 'm_woman',
    same: ['ナオは、いつもどおり写真を見せに来た。', 'いつもどおり'],
    changed: ['ナオに似た人がいる。名前も、育った町も違う。あなたの顔を知らない。', '違う形でいる'],
    gone: ['喫茶店の席が1つ空いている。誰も、それを不思議に思わない。', 'いない'],
  },
  he: {
    who: '喫茶店の柏木さん', model: 'm_man',
    same: ['柏木さんが、いつもの席に紅茶を置いた。', 'いつもどおり'],
    changed: ['柏木さんの店は、知らない町の角にあった。', '違う形でいる'],
    gone: ['店の場所には、駐車場がある。', 'いない'],
  },
  hai: {
    who: '隣のおばあさん', model: 'm_elder',
    same: ['隣のおばあさんが「おかえり」と言った。', 'いつもどおり'],
    changed: ['隣には、引っ越してきたばかりだという知らない人がいる。', '違う形でいる'],
    gone: ['隣の家は、ずっと空き家だったことになっている。', 'いない'],
  },
};
export function fates(S) {
  const g = S.gone;
  return {
    mei: g.mei ? 'gone' : (g.cheng || S.flags.familyBroken) && !S.flags.leave ? 'changed' : 'same',
    he: !g.he ? 'same' : g.he.type === 'fell' ? 'gone' : 'changed',
    hai: !g.hai ? 'same' : g.hai.type === 'fled' ? 'changed' : 'gone',
  };
}
/** 最初の問いへの答え。聞いた事柄だけがつながる */
export const CHAIN = [
  ['tea', '紅茶が毎朝の飲み物になる', 'トーマス'],
  ['silver', '清は広州でしか売らず、代金は銀', '伍秉鑑'],
  ['opium', '銀を取り戻すため、アヘンが運ばれる', 'トーマス'],
  ['drain', '銀が清から出ていく', '老何'],
  ['tax', '税の額は同じでも、払う米が倍になる', '陳さん'],
];
export function summary(S) {
  return {
    // 起きた順に。起きなかった脇の話は、理由を添える
    events: Object.entries(S.events).map(([id, r]) => {
      const e = EVENTS[id];
      return { id, title: e.title, day: DAYS[e.day].slice(5), order: e.day * 10 + e.slot, there: !!r.there, out: r.out || null, head: r.head, text: r.text, kind: r.kind, instead: e.instead || null };
    }).sort((a, b) => a.order - b.order),
    fates: fates(S),
    lost: ORDER.filter((id) => S.gone[id]).map((id) => ({ name: PEOPLE[id].name, why: S.gone[id].why })),
    chain: CHAIN.map(([id, text, from]) => ({ text, from, got: S.notes.some((n) => n.id === id) })),
  };
}

// ---- そのあとの世界。香港 → 清 → 英国 → 両国の関係 → 日本 → 自分の朝 の順に見せる ----
// 根拠と読み方は Vault の「時をわたる_アヘン戦争がなかった世界の見立て」。史実でない道は、ほとんどが憶測。
export const WORLD_KEYS = [['qing', '清はどうなったか'], ['britain', 'イギリスはどうなったか'], ['rel', '清とイギリスの関係'], ['japan', '日本はどうなったか'], ['life', 'あなたの朝']];
export const WORLD = {
  night: { sign: '香港 夜景の旅',
    qing: ['史実', '清はこのあとも戦争に敗れ、1912年に倒れた。', '今の中国は、1840年から苦難が始まったと語っている。'],
    britain: ['史実', '戦争で香港を手に入れ、アジアの商いの足場にした。', 'それから150年あまり、香港を治めた。'],
    rel: ['史実', '1997年、香港は中国へ返された。', '香港の自由をめぐる対立は、今も続く。'],
    japan: ['史実', '清が負けたと知った幕府は、1842年に外国船の打ち払いをやめた。', '1854年、戦争ではなく話し合いで国を開いた。'],
    life: ['史実', 'いつもの喫茶店。ナオの写真には、香港の夜景が写っている。', '横浜の中華街には、香港や広東から来た人の味が残っている。'],
    gain: '大きな港の街が生まれた。日本は清を見て備えた。', loss: '清は土地を失い、アヘンに苦しむ人は残った。' },
  lease: { sign: '香港 返還記念の展示',
    qing: ['有力', '戦争に敗れ、港を貸した。弱っていく流れは変わらない。', 'ただし「島を奪われた」という記憶は残らなかった。'],
    britain: ['憶測', '香港を、期限を決めて借りた。', '返す日は、初めから決まっていた。'],
    rel: ['憶測', '返還は、約束どおりの手続きになった。', 'もめごとの形は、史実とは違う。'],
    japan: ['有力', '清の敗北は日本にも届いた。', '打ち払いをやめて国を開く流れは、史実に近い。'],
    life: ['憶測', 'ナオの写真の町並みは、少しだけ違う。', '紅茶も中華街も、今とあまり変わらない。'],
    gain: '島は奪われなかった。', loss: 'それでも戦争は起き、人が死んだ。' },
  fort: { sign: '香港 立入制限区域あり',
    qing: ['憶測', '長い戦争の費用と賠償で、清はさらに苦しくなった。', '内側の大きな反乱が、早まったかもしれない。'],
    britain: ['憶測', '香港を軍艦の基地にした。', '商いの街より、にらみ合いの島になった。'],
    rel: ['憶測', '二つの国は長く、武力で向き合った。', '今も香港の沖には軍艦がいる。'],
    japan: ['憶測', '隣の大きな戦争に、幕府は強く身構えた。', '海の守りを急ぎ、話し合いで国を開くのは難しくなった。'],
    life: ['憶測', 'ナオは「軍の島で、写真はほとんど撮れなかった」と言う。', '歴史の授業の戦争の章が、一つ長い。'],
    gain: '日本は早くから海の守りを固めた。', loss: '失われた命と、自由に行けた街。' },
  village: { sign: '香港 漁村めぐりの旅',
    qing: ['有力', '戦争はなかった。それでも人口、税、役人の腐敗の悩みは残った。', '次の衝突の種は残り、清はやはり弱っていった。'],
    britain: ['有力', 'インドの政府は、アヘンの税に頼ったままだった。', '香港は手に入れず、別の足場を探した。'],
    rel: ['憶測', '「奪われた島」はない。', 'けれど密輸と貿易の不満は、片づかなかった。'],
    japan: ['憶測', '清が負けた知らせがなく、打ち払いをやめるのが遅れた。', 'それでもペリーは来た。備える時間は少なかった。'],
    life: ['憶測', '紅茶はいつもの味。インドの茶は、1839年にはもう英国へ出ていた。', '香港は小さな港町で、中華街の顔ぶれも少し違う。'],
    gain: '島の村の暮らしは続いた。', loss: '次の衝突は防げていない。日本は備える時間を失った。' },
  smuggle: { sign: '香港 渡航注意',
    qing: ['有力', 'アヘンが広がり、銀が流れ出る日々が長引いた。', '吸う人が増え、役人の腐敗も深くなった。'],
    britain: ['憶測', '戦わずに、密輸でお茶の代金を取り戻し続けた。', '香港は闇の商いの中継ぎになった。'],
    rel: ['憶測', '取り締まりと密輸の争いが続いた。', 'いつ戦争になってもおかしくない。'],
    japan: ['憶測', '清の惨状を聞き、幕府はアヘンを強く警戒した。', '外国との約束で、アヘンの持ち込みを固く禁じた。'],
    life: ['憶測', 'ナオは「香港では夜に出歩くなと言われた」と話す。', '紅茶の代金の裏にアヘンがあったことを、授業で習う。'],
    gain: '大きな戦争は避けられた。', loss: 'アヘンに体と暮らしを壊される人が増えた。' },
  qingport: { sign: '清の港町 香港フェア',
    qing: ['憶測', '自分で条件を決めて港を開き、立て直す余地が一番大きかった。', 'それでも、清が今まで続いたとは考えにくい。'],
    britain: ['憶測', '戦わずに、広州のほかでも商いができるようになった。', '土地は手に入れず、商人の町ができた。'],
    rel: ['憶測', '約束で始まる付き合いになった。', 'それでも不平等な決まりは、一部に残った。'],
    japan: ['憶測', '清のやり方を手本に、幕府は話し合いで国を開いた。', '「負けたから開く」という恐れは、生まれにくかった。'],
    life: ['憶測', '香港は、中国の古い港町として人気の旅先だ。', '中華街には、清の港町の文化が色濃く残る。'],
    gain: '戦わずに港を開く道ができた。', loss: '今のような自由な港の街、香港は生まれなかった。' },
};
