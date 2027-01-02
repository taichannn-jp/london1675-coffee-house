// 人物の紹介と、人と人の関係。実在の人は史実、町の人は創作。
import * as G from './sim.js';

export const SIDES = {
  qing: { name: '清の役所', aim: 'アヘンを止めたい', color: '#d9642f' },
  trade: { name: '商いの人', aim: '取引を続けたい', color: '#c9a23a' },
  britain: { name: 'イギリス側', aim: '商いと国民を守りたい', color: '#4f86e0' },
  town: { name: '町の暮らし', aim: '今日の暮らしを守りたい', color: '#5fae72' },
};

export const BIO = {
  lin: { side: 'qing', line: '皇帝に任され、アヘンを絶ちに来た大臣。', want: '清の法と、民の暮らし' },
  deng: { side: 'qing', line: '広州の一帯を治める長官。', want: '任された務め' },
  guan: { side: 'qing', line: '川と海を守る、清の水軍の大将。', want: '港の守り' },
  wu: { side: 'qing', line: '町の取り締まりをする下っ端の役人。', want: '自分の役目と暮らし' },
  howqua: { side: 'trade', line: '外国と取引できる商人たちの筆頭。大富豪。', want: '店と、貿易が続くこと' },
  he: { side: 'trade', line: '清の言葉と英語をつなぐ通訳。', want: 'どちらからも必要とされること' },
  zheng: { side: 'trade', line: '煙館を開く女主人。客にアヘンを吸わせる。', want: '自分の店' },
  elliot: { side: 'britain', line: 'イギリス政府が置いた、貿易の監督役。', want: '英国人の命と財産' },
  dent: { side: 'britain', line: 'アヘンを大量に扱うイギリスの商人。', want: '自分の商い' },
  thomas: { side: 'britain', line: '荷を清へ運んできた、若いイギリス商人。', want: '荷の代金' },
  john: { side: 'britain', line: 'イギリスの帆船で働く船員。', want: '無事に国へ帰ること' },
  parker: { side: 'town', line: '目の病を無料で診る、米国の医師。', want: '患者を治し、教えを伝えること' },
  lam: { side: 'town', line: '西洋の描き方で肖像画を描く、広州の画家。', want: '見たままを描くこと' },
  chen: { side: 'town', line: '米を作る農民。税は銀で納める。', want: '田と家族' },
  alan: { side: 'town', line: '陳さんの妻。家の切り盛りをする。', want: 'この家' },
  mei: { side: 'town', line: '陳さんの娘。市場で野菜を売る。', want: '家族がそろって暮らすこと' },
  cheng: { side: 'town', line: '小梅の兄。港で荷を運ぶ。', want: '自分の力で稼ぐこと' },
  hai: { side: 'town', line: '舟で寝起きする船頭。人も荷も運ぶ。', want: '舟と、今日の稼ぎ' },
};
export const realTag = (id) => (G.PEOPLE[id].real ? '実在の人' : '創作の人');
export const cardOf = (id) => ({ name: G.PEOPLE[id].name, role: G.PEOPLE[id].role, line: BIO[id].line, tag: realTag(id) });
export const byName = (name) => G.ORDER.find((id) => G.PEOPLE[id].name === name) || null;

// 町にはいない、上に立つ人
export const ABOVE = {
  emperor: { name: '道光帝', role: '清の皇帝', line: '北京にいる清のいちばん上の人。アヘンを厳しく禁じると決めた。', side: 'qing' },
  crown: { name: '女王と政府', role: 'ロンドン', line: '18歳で即位したヴィクトリア女王の国。政治は首相と議会が動かす。', side: 'britain' },
};

// 図の中の置き場所。幅360、高さ620の紙に置く
export const AT = {
  emperor: [62, 46], crown: [298, 46],
  lin: [62, 138], deng: [30, 222], guan: [100, 230], wu: [46, 318],
  elliot: [298, 138], dent: [266, 224], thomas: [330, 250], john: [316, 342],
  howqua: [180, 170], he: [180, 268], zheng: [110, 372],
  parker: [236, 420], lam: [316, 448],
  cheng: [128, 462], chen: [44, 468], alan: [46, 556], mei: [128, 556], hai: [222, 540],
};

// [から, へ, 何をする, 町で知るまで伏せる(手帳の記録の id)]
export const LINKS = [
  ['emperor', 'lin', '広州へ送った'], ['emperor', 'deng', '長官に任じた'],
  ['lin', 'deng', '一緒に取り締まる'], ['lin', 'guan', '海の守りを任せる'],
  ['lin', 'howqua', '外国の商人を説き伏せよと迫る'], ['lin', 'elliot', 'アヘンを出せと迫る'], ['lin', 'dent', '役所へ出よと命じる'],
  ['crown', 'elliot', '監督役に置く'], ['elliot', 'dent', '守る'], ['elliot', 'thomas', '守る'], ['thomas', 'john', '荷を運ぶ船の仲間'],
  ['howqua', 'dent', '取引の窓口'], ['howqua', 'thomas', '取引の窓口'],
  ['he', 'howqua', '使い走り'], ['he', 'elliot', '通訳する'],
  ['wu', 'zheng', '店を取り締まる'], ['zheng', 'cheng', '店の客'],
  ['chen', 'alan', '夫婦'], ['chen', 'mei', '娘'], ['chen', 'cheng', '息子'], ['mei', 'cheng', '妹と兄'],
  ['hai', 'cheng', '荷運びに誘う'], ['parker', 'lam', '患者を絵に残す'],
  ['wu', 'zheng', '包みを受け取る', 'ledger'], ['parker', 'cheng', '阿成が一度相談した', 'chengquit'],
  ['mei', 'hai', '一度、荷を運んだ', 'meisecret'], ['alan', 'cheng', '内緒で借金を肩代わり', 'debt'],
  ['dent', 'hai', '舟で逃げる道を探す', 'dentplan'], ['dent', 'hai', '夜に荷を運ばせる', 'night'],
];
