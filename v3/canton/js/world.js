// 町の状態と、人がいなくなった時の町の反応。画面にも sim.js にも頼らない。
// 出来事や台詞の形は、ここの「状態」で決まる。

export const BRITISH = ['elliot', 'dent', 'thomas', 'john'];
export const OFFICIALS = ['lin', 'deng', 'guan', 'wu'];
export const FAMILY = ['chen', 'alan', 'mei', 'cheng'];
const NAMES = { lin: '林則徐', deng: '鄧廷楨' };

export const alive = (S, id) => !S.gone[id];
export const lose = (S, id, type, why) => { if (!S.gone[id]) S.gone[id] = { type, why }; };
/** 取り締まりを指図する人。大臣がいなければ長官、どちらもいなければ null */
export const head = (S) => (alive(S, 'lin') ? 'lin' : alive(S, 'deng') ? 'deng' : null);
export const headName = (S) => NAMES[head(S)] || null;
export const britainHere = (S) => !S.flags.britainLeft;
/** 尖沙咀の浜で、村人が死なずにすんだか */
export const calmShore = (S) => !!S.events.shore && S.events.shore.out !== 'killed';
/** 水兵の事件が起きた(起きる)か */
export const incidentDue = (S) => britainHere(S) && alive(S, 'john') && !calmShore(S);
/** 商館を囲んで、アヘンを取り上げたか */
export const confiscated = (S) => ['surrender', 'calm', 'dentTaken', 'dentFled', 'broke'].includes(S.events.siege?.out);
/** 家族の誰かが力で倒れた家は、喪に服す */
export const mourning = (S) => FAMILY.some((id) => S.gone[id]?.type === 'fell');

/** 閉まっている場所と、その理由 */
export function closed(S) {
  const c = {}, night = S.slot === 2;
  if (!britainHere(S)) c.factory = '英国の人は船へ引き上げた';
  if (!head(S)) c.yamen = '指図する人がいない';
  if (S.day === 1 && !confiscated(S) && !head(S)) c.humen = '処分が行われていない';
  if (!alive(S, 'parker')) c.clinic = '医師がいない';
  if (!alive(S, 'lam')) c.studio = '画家がいない';
  if (!alive(S, 'howqua')) c.office = '組合の筆頭がいない';
  if (!alive(S, 'zheng')) c.den = '主がいない';
  else if (S.flags.curfew && night) c.den = '夜の外出が禁じられている';
  if (S.flags.curfew && night) c.teahouse = '夜の外出が禁じられている';
  return c;
}

// ---- 力で人が倒れた後、町がどう動くか。誰が倒れたか × 犯人が捕まったか ----
const RESIDENT = {
  parker: '医院は戸を閉めた。目を病んだ人たちは、行き場を失った。',
  lam: '画室は閉まった。描きかけの顔が、そのまま残っている。',
  howqua: '商人組合は会所を閉じた。外国との取引の窓口が止まった。',
  he: '清と英国の言葉をつなぐ人がいなくなった。双方は、紙と身ぶりでしか話せない。',
  zheng: '煙館は戸を閉めた。客は、路地の別の店へ流れた。',
  hai: '阿海の舟は、川につながれたままになった。',
};
/**
 * ids: 倒れた名前のある人。soldiers/crowd: 倒れた兵と町の人の数。caught: 犯人(あなた)が捕まったか。
 * 町の記録を書き換え、画面に出す文を返す
 */
export function react(S, { ids = [], soldiers = 0, crowd = 0, sailors = 0, caught = false, place = null }) {
  const lines = [], say = (t) => lines.push(['', t]);
  if (!ids.length && !soldiers && !crowd && !sailors) return lines;
  const british = ids.filter((id) => BRITISH.includes(id)), officials = ids.filter((id) => OFFICIALS.includes(id));
  say(caught ? '役所は、町の若者が犯人だと触れを出した。' : '誰がやったのか、分からない。');

  if ((british.length || sailors) && britainHere(S)) {
    if (!caught) {
      S.flags.britainLeft = true; S.flags.unknownKill = true;
      for (const id of BRITISH) lose(S, id, 'left', '仲間が誰かに倒され、船へ引き上げた');
      say('英国の人たちは、清の側の仕業を疑った。');
      say('荷も人も船へ戻し、商館は戸を閉めた。');
    } else {
      S.flags.gunboat = true;
      say('英国の側は、犯人の引き渡しと償いを求めた。');
      say('沖から軍艦が呼び寄せられ、商館の前に番兵が立った。');
    }
  }
  if (officials.includes('lin')) say(alive(S, 'deng') ? '役所は鄧廷楨が引き継いだ。北京へ早馬を出し、指図を待っている。' : '取り締まりを指図する人がいなくなった。役所は門を閉じた。');
  if (officials.includes('deng')) say(alive(S, 'lin') ? '林則徐は、土地をよく知る長官を失ったまま取り締まることになった。' : '長官も倒れた。役所は門を閉じ、誰も指図をしない。');
  if (officials.includes('guan')) say('大将を失った水軍は、まとまらない。夜の川に、小舟が増えた。');
  if (officials.includes('wu')) say('呉の席には、よその町から来た役人が座る。包みは受け取らないという。');
  if (officials.length || soldiers) {
    S.flags.curfew = true;
    say('夜の外出が禁じられた。煙館と茶館は、日が落ちると戸を閉める。');
    if (!caught && britainHere(S) && !S.flags.suspectForeign) { S.flags.suspectForeign = true; say('役所では「外国人の仕業ではないか」という声が出ている。'); }
  }
  for (const id of ids) if (RESIDENT[id]) say(RESIDENT[id]);
  if (ids.some((id) => FAMILY.includes(id))) say('陳の家は戸を閉じ、喪に服している。家の者は外へ出てこない。');
  if (soldiers && place) { S.flags.postsDown ||= {}; S.flags.postsDown[place] = (S.flags.postsDown[place] || 0) + soldiers; }
  if (crowd) { S.flags.crowdDown = (S.flags.crowdDown || 0) + crowd; say('通りを歩く人が減った。'); }
  return lines;
}

// ---- いなくなった人や町の変化で、あいさつと状況の1行が変わる ----
// 上から順に、最初に当てはまるものを使う。何もなければ sim.js のふだんの文
const gone = (id) => (S) => !S.gone[id] ? false : true;
const day = (d) => (S) => S.day === d;
const all = (...fs) => (S) => fs.every((f) => f(S));
const left = (S) => !britainHere(S);
const curfew = (S) => !!S.flags.curfew;
const noSeizure = (S) => S.day >= 1 && !confiscated(S);
const noHead = (S) => !head(S);
const noBritish = (S) => !britainHere(S) || ['elliot', 'dent', 'thomas'].every((id) => S.gone[id]);
const HELLO_IF = {
  john: [
    [(S) => S.day === 2 && !S.events.shore, '久しぶりに陸へ上がれる。今日の昼は、仲間と尖沙咀の村へ行くつもりさ。'],
    [(S) => S.day === 2 && calmShore(S), 'あの日は、早く舟に戻ってよかった。陸で何かあったら、国へ帰れなくなってた。'],
    [(S) => S.day === 2 && S.events.shore?.out === 'killed', '……俺はあの浜にいた。誰が棒を振ったかは、言えない。'],
  ],
  elliot: [
    [noHead, '役所が静かすぎる。これでは、誰と話をつければいいのか分からない。'],
  ],
  dent: [
    [noHead, '役人が来ないなら、荷は私のものだ。誰にも渡さんよ。'],
  ],
  zheng: [
    [noHead, '役所が空っぽだって？　今日は客が途切れないよ。'],
    [curfew, '兵を倒した騒ぎのせいで、日が落ちたら店を閉めろってさ。'],
  ],
  lin: [
    [all(day(1), noSeizure), '英国の者は、アヘンを渡さなかった。沖の船を、夜通し見張らせている。'],
  ],
  deng: [
    [gone('lin'), '林大臣が倒れ、私が後を任されました。ですが北京の指図がなければ、大きくは動けません。'],
    [all(day(1), noSeizure), 'アヘンは、取り上げられませんでした。北京へ何と書けばよいのか。'],
  ],
  guan: [
    [all(day(1), noSeizure), '沖の船は、荷を積んだままだ。全部の舟は見張りきれん。'],
  ],
  howqua: [
    [noHead, '取り締まる方がいない商いは荒れます。私は、それが一番こわいのです。'],
    [left, '英国の方々が急に船へ戻られました。お貸しした金は、どうなるのでしょう。'],
  ],
  he: [
    [noHead, '訳す相手の役人がいなくなって、仕事が宙に浮きました。'],
    [left, '訳す相手が、急にいなくなりましたよ。役所は、事情を私に聞いてきます。'],
    [curfew, '兵が倒れてから、誰もが私を疑いの目で見るんです。'],
  ],
  parker: [
    [curfew, '夜の外出が禁じられて、急な患者さんが来られません。'],
  ],
  lam: [
    [all(day(1), noSeizure), '処分を描くはずでしたが、浜の池は空のままだそうです。'],
    [curfew, '町に兵が立つようになって、絵を頼む人がいなくなりました。'],
  ],
  chen: [
    [gone('cheng'), '阿成は、もう戻らん。……それでも税の銀は、待ってくれない。'],
    [(S) => S.gone.mei?.type === 'fell' || S.gone.alan?.type === 'fell', '……すまない。今は、誰とも話したくないんだ。'],
    [curfew, '兵が増えた。夜は戸を閉めて、じっとしてるよ。'],
  ],
  alan: [
    [gone('cheng'), 'もう帰らない阿成の分のお碗を、まだ片づけられないんです。'],
    [(S) => S.gone.mei?.type === 'fell' || S.gone.chen?.type === 'fell', '……家の中が、急に広くなってしまいました。'],
    [curfew, '夜は出歩くなと触れが出ました。子どもたちが心配です。'],
  ],
  mei: [
    [gone('cheng'), '兄さんは、もう帰ってこないの。……それでも野菜は売らなきゃ。'],
    [(S) => S.gone.chen?.type === 'fell' || S.gone.alan?.type === 'fell', '……今は、そっとしておいて。'],
    [curfew, '町じゅうに兵がいるの。早く店をしまわないと。'],
  ],
  cheng: [
    [curfew, '兵がうろついてて、夜の仕事に出られやしない。'],
  ],
  wu: [
    [noHead, '上がいなくなってな。今は誰も俺を急かさん。だが、給金も来ない。'],
    [curfew, '夜歩きは禁止だ。兵を倒した奴を知らんか。知っていたら言え。'],
  ],
  hai: [
    [left, '沖の旦那方が急に引いちまった。荷運びの口も、それきりだ。'],
    [curfew, '夜の川に舟を出すと、すぐ兵に呼び止められる。'],
  ],
};
const SCENE_IF = {
  john: [[(S) => S.day === 2 && !S.events.shore, '仲間と村へ上がろうとしている、英国の船員'], [(S) => S.day === 2 && calmShore(S), '何ごともなく舟へ戻った、英国の船員']],
  howqua: [[noHead, '指図する役所を失った町で、商いの行き先を案じている']],
  lin: [[(S) => S.day === 0 && noBritish(S), '皇帝に任され、空になった商館を前にしている大臣'], [noSeizure, 'アヘンを取り上げられないまま、沖の英国船を見張らせている大臣']],
  deng: [[gone('lin'), '倒れた大臣のあとを任され、北京の指図を待つ長官'], [noSeizure, 'アヘンを取り上げられず、北京への報告に悩む長官']],
  guan: [[noSeizure, '沖に残ったアヘンの船を、川の砲台から見張っている']],
  lam: [[noSeizure, '描くはずの処分がなくなった画家']],
  mei: [[all(gone('cheng'), gone('chen')), '父と兄を失い、市場の稼ぎで暮らしを支えている'], [gone('cheng'), '兄を失い、市場の稼ぎで家を支えている'], [gone('chen'), '父を失い、兄の阿成を気にかけながら野菜を売っている']],
  alan: [[all(gone('cheng'), gone('chen')), '夫と息子を失い、ひとりで家を守る阿蘭'], [gone('cheng'), '息子を失った、陳さんの妻'], [gone('chen'), '夫を失い、家の切り盛りを一人で背負っている']],
  chen: [[gone('cheng'), '息子を失っても、税を納めなければならない農民']],
  cheng: [[curfew, '兵が増えて、夜の仕事に出られない荷運び']],
};
const pickIf = (table, S, id) => (table[id] || []).find(([when]) => when(S))?.[1] || null;
export const helloIf = (S, id) => pickIf(HELLO_IF, S, id);
export const sceneIf = (S, id) => pickIf(SCENE_IF, S, id);
