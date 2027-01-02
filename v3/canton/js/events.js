// 出来事。大きな時間枠は「町の状態」でちょうど1つが起きる。当事者がいない出来事は起きず、別の火種に置き換わる。
// 台詞は創作。kind の「史実を下敷き」は、事件は史実で、起き方がこのゲームの仮定。
//   枠A 3月昼: siege / emptyFactory / noOrder
//   枠C 6月昼: humen / depot / offshore / openSale
//   枠V 7月昼: shore(水兵の事件を、起きる前に止める。英国の人とジョンがいる時だけ)
//   枠D 7月夜: incident / bond / smugglers / fleet
//   脇の話: cargo(3月夜) raid(6月昼) letter(7月夜)。条件がなければ起きず、理由を残す
import { alive, lose, head, headName, britainHere, confiscated, calmShore, incidentDue } from './world.js';

/** 条件のうち、まだ満たしていないものだけを理由にする */
const need = (...pairs) => (S) => pairs.filter(([cond]) => !cond(S)).map(([, why]) => (typeof why === 'function' ? why(S) : why)).join('。また、') || null;
// 台詞は [話す人, 台詞, 誰に対して]。宛先があると、画面で名前の横に出る
const L = (S, id, who, text, to) => (alive(S, id) ? [who, text, to] : null);
const lines = (...a) => a.filter(Boolean);
const n = (text) => ['', text];
export const britishIn = (S) => britainHere(S) && ['elliot', 'dent', 'thomas'].some((id) => alive(S, id));
export const revenge = (S) => S.gone.cheng?.type === 'arrested' && alive(S, 'hai') && alive(S, 'lin');

export function makeEvents({ trust, warm, rumor, officialName }) {
  const t = (id, v = 1) => (S) => trust(S, id) >= v;
  const out = (o, ...l) => ({ out: o, lines: lines(...l) });
  const boss = (S, text, to) => [headName(S), text, to];
  const headTrust = (S) => !!head(S) && trust(S, head(S)) >= 1;

  function cargoAlone(S) {
    if (!alive(S, 'cheng') || !alive(S, 'hai')) return out('stopped', n('今夜の舟は出なかった。'));
    if (S.flags.curfew) { lose(S, 'cheng', 'arrested', '夜の見回りの兵に捕らえられた'); return out('arrested', n('舟が岸を離れる前に、見回りの兵の松明が川べりを囲んだ。')); }
    if (S.flags.wuClean || !alive(S, 'wu')) {
      const w = alive(S, 'wu');
      lose(S, 'cheng', 'arrested', '包みを受け取らない役人に捕らえられた');
      return out('arrested', n(w ? '呉は、もう包みを受け取らなかった。' : '川べりに立っていたのは、新しく来た役人だった。包みは突き返された。'));
    }
    return out('went', n('呉は包みを受け取り、背を向けた。阿成は夜明けに戻った。'));
  }
  const denRaid = (S) => { if (alive(S, 'cheng') && !S.flags.chengClinic) lose(S, 'cheng', 'arrested', '煙館の手入れで引き立てられた'); };
  function raidAlone(S) {
    if (!alive(S, 'zheng')) return out('closed');
    if (S.flags.wuClean || !alive(S, 'wu') || S.flags.strict) { lose(S, 'zheng', 'arrested', '煙館の手入れで捕らえられた'); denRaid(S); return out('closed', n('包みは突き返され、客は引き立てられた。')); }
    return out('bribe', n('役人は包みを袖に入れて、帰っていった。'));
  }

  const E = {
    // ================= 枠A 3月昼 =================
    siege: {
      day: 0, slot: 1, group: 'A', place: 'factory', title: '商館が囲まれる',
      kind: (S) => (head(S) === 'lin' ? '史実' : '仮定'),
      when: (S) => !!head(S) && britishIn(S),
      cast: (S) => [head(S), 'elliot', 'dent', 'thomas'],
      ctx: (S) => `商館の前。${headName(S)}の命令で、兵が外国人の建物を囲んだ。`,
      intro: (S) => {
        const lin = head(S) === 'lin';
        const merchant = alive(S, 'thomas') ? 'トーマス' : alive(S, 'dent') ? 'デント' : 'エリオット';
        return [n('兵が商館を囲み、清の使用人は一人残らず引き揚げた。'),
          boss(S, lin ? '持っているアヘンを、すべて差し出しなさい。出すまでは、船を一そうも動かさせない。' : '林大臣に代わって申し渡します。持っているアヘンを、すべて差し出してください。', '商館の英国商人たち'),
          [merchant, 'ふざけるな。あれは金を払って仕入れた品だぞ！', headName(S)],
          boss(S, 'あなたの国では、あれを自分の子どもに吸わせるのですか。', merchant)];
      },
      ask: (S) => `${alive(S, 'dent') ? 'デントは役所に呼び出されている。' : ''}${alive(S, 'elliot') ? 'エリオットは、川下から駆けつけたばかりだ。' : '監督官のいない商人たちは、まとまらない。'}`,
      ways: [
        { id: 'talk', label: 'エリオットに、荷を出すよう話す', show: (S) => alive(S, 'elliot'), need: need([t('elliot'), '商館の帳簿を手伝って、顔を覚えてもらう']), run: () => out('calm', ['エリオット', '……分かった。損をした分は国が払うと、私が約束する。商人たちに荷を出させよう。', 'あなた']) },
        { id: 'talkMerchant', label: 'トーマスに、荷を出すようまとめ役を頼む', show: (S) => !alive(S, 'elliot') && alive(S, 'thomas'), need: need([t('thomas'), '商館の帳簿を手伝って、顔を覚えてもらう']), run: () => out('calm', ['トーマス', '……監督官がいないんじゃ、俺が皆を回るしかないか。分かったよ。', 'あなた']) },
        { id: 'work', label: '使用人の代わりに、水と食べ物を運び込む', run: (S) => {
          for (const id of ['thomas', 'elliot', 'dent']) if (alive(S, id)) warm(S, id);
          rumor(S, 'feed', 'factory');
          const who = alive(S, 'thomas') ? 'トーマス' : alive(S, 'elliot') ? 'エリオット' : 'デント';
          return out('surrender', [who, 'ありがとう、助かった。君のことは忘れないよ。', 'あなた'], n('兵の一人が、あなたの顔をじっと見ていた。'));
        } },
        { id: 'inform', label: 'デントが逃げる段取りを、役所に知らせる', show: (S) => alive(S, 'dent'), need: need([(S) => S.flags.dentPlan, '逃げる段取りを、通訳の老何か商人のトーマスから聞く']),
          ask: (S) => (alive(S, 'he') ? ['役人が聞いてくる。「その話は、どこで聞いた」', [['老何から聞いたと答える', '信用される。老何はどうなるか'], ['黙っている', 'あなたが疑われる']]] : null),
          run: (S, a) => {
            const named = a === 0 && alive(S, 'he'), who = headName(S);
            lose(S, 'dent', 'arrested', '役所に連れて行かれた');
            if (named) { rumor(S, 'heTalk', 'yamen'); lose(S, 'he', 'expelled', '商館の話を漏らしたとして町を追われた'); } else S.fear++;
            warm(S, head(S));
            return out('dentTaken', ['デント', '誰が密告したんだ！', 'まわりの人'], n(`デントは${who}の役所へ連れて行かれ、商人たちは荷を出すと言い出した。`));
          } },
        { id: 'sneak', label: '阿海の舟で、デントを逃がす', show: (S) => alive(S, 'dent') && alive(S, 'hai'), need: need([(S) => S.flags.dentPlan, '逃げる段取りを、老何かトーマスから聞く'], [t('hai'), '舟をこぐのを手伝って、阿海に信用してもらう']),
          run: (S) => { lose(S, 'dent', 'fled', '舟で町を抜けた'); rumor(S, 'boat', 'wharf'); return out('dentFled', ['阿海', '顔を伏せてろ。……行くぞ。', 'デント'], n('デントは闇の川へ消えた。封鎖はさらに厳しくなった。')); } },
        { id: 'force', label: '見張りを倒して、商館の戸を開ける', danger: true, fight: { foes: ['guard:gun', 'guard', 'guard'], goal: '見張りの兵を倒して、商館の戸を開ける' }, run: (S, res) => {
          S.fear += 2; rumor(S, 'violence', 'factory');
          return res === 'won' ? out('broke', n('戸が開き、閉じ込められていた商人が何人か、夜の町へ抜け出した。'), n('清の役所は、すぐに見張りを倍にした。')) : out('surrender', n('あなたが取り押さえられている間に、封鎖は続き、荷は引き渡されることになった。'));
        } },
        { id: 'watch', label: '何もせず、見届ける', run: (S) => out('surrender', alive(S, 'elliot') ? ['エリオット', '荷は引き渡させる。代金は国が払うと約束しよう。', '商人たち'] : [alive(S, 'thomas') ? 'トーマス' : 'デント', '……分かった、荷は渡す。命のほうが惜しい。', headName(S)]) },
      ],
      ignore: () => 'surrender',
      outcomes: {
        broke: ['見張りが倒れた', '商人の何人かが抜け出した。清の役所は怒り、封鎖はさらに固くなった。', '仮定'],
        surrender: ['荷は引き渡された', (S) => (alive(S, 'elliot') ? 'エリオットが補償を約束し、約2万箱が清に渡った。' : '監督官を欠いたまま、商人たちは荷を手放した。補償の約束はない。'), (S) => (head(S) === 'lin' && alive(S, 'elliot') ? '史実' : '仮定')],
        calm: ['早く封鎖が解けた', 'あなたの言葉を受けて、荷の引き渡しは早く決まった。', '仮定'],
        dentTaken: ['デントが連れて行かれた', '商人たちはおびえて荷を出した。英国では、人を捕らえた清への怒りが大きくなる。', '仮定'],
        dentFled: ['デントが逃げた', '封鎖は長引き、それでも最後に荷は引き渡された。', '仮定'],
      },
    },
    emptyFactory: {
      day: 0, slot: 1, group: 'A', place: 'factory', title: '空の商館', kind: '仮定', instead: '史実では、ここで商館が兵に囲まれ、約2万箱のアヘンが差し出された。',
      when: (S) => !!head(S) && !britishIn(S),
      cast: (S) => [head(S), 'howqua', 'he'],
      ctx: (S) => `商館の前。${britainHere(S) ? '中にいた英国の商人が、一人もいなくなった。' : '英国の人は、荷を持って船へ引き上げた。'}`,
      intro: (S) => lines(n('兵が商館を囲んだ。だが、中には誰もいない。'), boss(S, 'アヘンはどこにあるのですか。', alive(S, 'howqua') ? '伍秉鑑' : alive(S, 'he') ? '老何' : '町の人'),
        alive(S, 'howqua') ? ['伍秉鑑', '荷は沖の船の上です。私どもの手は、届きません。', headName(S)] : alive(S, 'he') ? ['老何', '沖の船ですよ。荷ごと、行ってしまいました。', headName(S)] : n('答える者は、誰もいない。')),
      ask: () => '荷は、沖の船に積まれたままだ。',
      ways: [
        { id: 'work', label: '舟をこいで、沖の船へ役所の書状を届ける', need: need([(S) => alive(S, 'hai') && trust(S, 'hai') >= 1 || S.silver >= 1, '阿海に信用してもらうか、舟を雇う銀1枚を持つ']), run: (S) => { if (!(alive(S, 'hai') && trust(S, 'hai') >= 1)) S.silver -= 1; warm(S, head(S)); return out('parley', n('書状は船の上で読まれ、数日後に返事が来た。話し合いの約束だった。')); } },
        { id: 'inform', label: '沖の船がいる場所を、役所に知らせる', need: need([(S) => S.flags.cargoKnown, '夜の荷運びの話を聞いて、沖の船を知る']), run: (S) => { warm(S, head(S)); return out('watchShips', boss(S, '水軍を向かわせます。小舟を一そうも岸に着けさせてはならない。', '役所の部下')); } },
        { id: 'sneak', label: '倉に忍び込み、残っていた箱を燃やす', run: () => out('burned', n('倉の隅に残った箱に火をつけた。甘い煙が、路地に流れた。')) },
        { id: 'force', label: '番兵を倒して、倉の戸を町の人に開ける', danger: true, fight: { foes: ['guard:gun', 'guard'], goal: '倉の番兵を倒して、戸を開ける' }, run: (S, res) => {
          S.fear += 2; rumor(S, 'violence', 'factory');
          return res === 'won' ? out('looted', n('町の人がなだれ込み、残っていた品を運び出した。英国の側は、後で償いを求めてくる。')) : out('offshore', n('取り押さえられた。倉は閉じたまま、荷は沖に残った。'));
        } },
        { id: 'watch', label: '何もせず、見届ける', run: (S) => out('offshore', boss(S, '沖の荷を、どうやって絶てばよいのか。', 'ひとりごと')) },
      ],
      ignore: () => 'offshore',
      outcomes: {
        offshore: ['荷は沖に残った', 'アヘンは取り上げられなかった。夜ごと、小舟が岸へ運ぶ。', '仮定'],
        parley: ['話し合いの使いが立った', '荷を取り上げる前に、清と英国が言葉を交わすことになった。', '仮定'],
        watchShips: ['水軍が沖を見張った', '岸へ着く小舟が減った。沖では、にらみ合いが続く。', '仮定'],
        burned: ['残った箱が燃えた', '町に出回る分は減った。沖の荷は無傷のままだ。', '仮定'],
        looted: ['商館の倉が荒らされた', '英国の側に、償いを求める理由ができた。', '仮定'],
      },
    },
    noOrder: {
      day: 0, slot: 1, group: 'A', place: 'factory', title: '指図のない朝', kind: '仮定', instead: '史実では、ここで商館が兵に囲まれ、約2万箱のアヘンが差し出された。',
      when: (S) => !head(S),
      cast: () => ['elliot', 'dent', 'thomas', 'howqua'],
      ctx: () => '商館の前。取り締まりを指図する大臣も長官も、もういない。',
      intro: (S) => lines(n('役所の門は閉じたままだ。兵は、誰の命令で動けばいいのか分からない。'),
        britishIn(S) ? [alive(S, 'thomas') ? 'トーマス' : alive(S, 'dent') ? 'デント' : 'エリオット', '兵が来ないぞ。今のうちに、荷をさばける。', 'ほかの商人たち'] : n('商館も戸を閉めている。荷を扱うのは、岸の顔役たちだ。'),
        L(S, 'howqua', '伍秉鑑', '取り締まる方がいない商いは、いずれ誰も守ってくれなくなります。', 'あなた')),
      ask: () => 'アヘンは、誰にも取り上げられないまま残っている。',
      ways: [
        { id: 'talk', label: '伍秉鑑に、商人どうしで荷を止めるよう頼む', show: (S) => alive(S, 'howqua'), need: need([t('howqua'), '通訳の使い走りをして、伍秉鑑に顔を覚えてもらう']), run: () => out('selfban', ['伍秉鑑', '……役所の代わりに、組合の扉で止めましょう。長くは、もちませんが。', 'あなた']) },
        { id: 'talkElliot', label: 'エリオットに、荷を積んで帰るよう話す', show: (S) => alive(S, 'elliot') && britainHere(S), need: need([t('elliot'), '商館の帳簿を手伝って、顔を覚えてもらう']), run: () => out('shipped', ['エリオット', '捕らえる者がいないうちに、売らずに帰れと言うのか。……面白いことを言うね。', 'あなた']) },
        { id: 'work', label: '荷を町へ運ぶ仕事を引き受ける（銀3枚）', run: (S) => { S.silver += 3; rumor(S, 'cargo', 'wharf'); return out('spread', n('箱は、町の奥の店へ次々に運ばれた。')); } },
        { id: 'force', label: '荷を運び出す男たちを、力ずくで止める', danger: true, fight: { foes: ['thug', 'thug', 'thug'], goal: '荷を運び出す男たちを止める' }, run: (S, res) => { S.fear += 1; rumor(S, 'violence', 'factory'); return res === 'won' ? out('stoppedBoxes', n('男たちは箱を置いて逃げた。箱は川に沈んだ。')) : out('spread', n('殴り倒されている間に、箱は町の奥へ消えた。')); } },
        { id: 'watch', label: '何もせず、見ている', run: () => out('spread', n('箱は、昼のうちに堂々と運び出された。')) },
      ],
      ignore: () => 'spread',
      outcomes: {
        spread: ['アヘンが町にあふれた', '取り締まる人のいない町で、荷は自由に売られた。', '仮定'],
        selfban: ['商人が自分で荷を止めた', '役所の代わりに、商人の組合が扉を閉めた。', '仮定'],
        shipped: ['荷が船で帰った', '売られないまま、箱の一部が海の向こうへ戻った。', '仮定'],
        stoppedBoxes: ['荷が川に沈んだ', '力で止めた分は減った。次の荷を止める人はいない。', '仮定'],
      },
    },

    // ================= 3月夜 =================
    cargo: {
      day: 0, slot: 2, place: 'wharf', title: '阿成の荷運びの夜', kind: '創作',
      when: (S) => alive(S, 'cheng') && alive(S, 'hai'),
      missing: (S) => (!alive(S, 'cheng') ? '阿成がいないので、今夜の荷運びはなかった。' : '舟を出す阿海がいないので、阿成は夜をつぶして帰った。'),
      cast: () => ['cheng', 'hai', 'mei'],
      ctx: (S) => `夜の舟着き場。沖の大きな船に、アヘンの箱が積まれている。${S.flags.curfew ? '今夜は見回りの兵が多い。' : ''}`,
      intro: (S) => lines(['阿海', '沖の船まで行って、箱を積んで戻るだけだ。一晩で銀2枚になる。', '阿成'], ['阿成', '行くに決まってるだろ。', '阿海'],
        alive(S, 'mei') ? ['小梅', '兄さん、やめて。見つかったら死刑なんだよ。', '阿成'] : L(S, 'alan', '阿蘭', '阿成、行かないで。あなたまで失いたくないの。', '阿成'),
        S.flags.curfew ? n('遠くで、見回りの兵の太鼓が鳴った。') : null),
      ask: () => '清では、アヘンを吸う人も売る人も死刑にすると決められていた。阿成は、もう舟に片足をかけている。',
      ways: [
        { id: 'talk', label: '話して止める', need: need([(S) => trust(S, 'cheng') >= 2 || (S.flags.chengQuit && trust(S, 'cheng') >= 1), '港の荷運びを一緒にして、阿成との付き合いを深める']), run: (S) => {
          if (alive(S, 'mei')) warm(S, 'mei', 2); warm(S, 'cheng');
          return out('stopped', ['あなた', S.flags.chengQuit ? '先生の所へ相談に行った日のこと、覚えてるか。' : alive(S, 'mei') ? '妹さんが、ずっと帰りを待ってるぞ。' : '生きて帰れなきゃ、元も子もないぞ。', '阿成'], ['阿成', '……分かった。今夜はやめとく。', 'あなた']);
        } },
        { id: 'work', label: '銀を3枚渡して、今夜は行かせない', need: need([(S) => S.silver >= 3, '銀を3枚にする']), run: (S) => { S.silver -= 3; if (alive(S, 'mei')) warm(S, 'mei', 2); return out('stopped', ['阿成', '……借りは作りたくないんだけどな。', 'あなた'], n('阿成は銀を握って、舟を降りた。')); } },
        { id: 'inform', label: '役人に知らせる', show: (S) => !!head(S), run: (S) => { lose(S, 'cheng', 'arrested', '捕らえられ、町に戻らなかった'); rumor(S, 'informer', 'wharf'); return out('arrested', n('松明が川べりを囲んだ。阿成は振り返り、あなたを見た。')); } },
        { id: 'sneak', label: '先に舟へ忍び込み、荷を海に捨てる', run: (S) => {
          rumor(S, 'cargo', 'wharf');
          if (trust(S, 'hai') >= 2) { lose(S, 'hai', 'fled', '荷の主から逃れて川下へ移った'); return out('diverted', ['阿海', '誰がやったかは聞かないでおく。だが、俺はもうここにはいられん。', 'あなた']); }
          lose(S, 'hai', 'arrested', '荷を盗んだと疑われ、捕らえられた'); return out('diverted', n('阿成は手ぶらで帰った。翌日、阿海が荷の主に突き出された。'));
        } },
        { id: 'force', label: '力ずくで阿成を押さえる', danger: true, fight: { foes: ['cheng'], goal: '阿成を押さえて、舟に乗せない' }, run: (S, res) => {
          S.fear++; rumor(S, 'violence', 'wharf');
          if (res !== 'won') return cargoAlone(S);
          if (trust(S, 'hai') >= 2) return out('stopped', ['阿海', '代わりの者を出せと言ってくる奴がいたが、断った。今夜は舟を出さん。', 'あなた']);
          if (alive(S, 'mei')) { lose(S, 'mei', 'arrested', '兄の代わりに荷を運び、捕らえられた'); return out('diverted', n('阿成は動けない。荷の主の使いは、妹の前で足を止めた。'), ['小梅', '……私が行きます。前にも一度、運んだことがあります。', '荷の主の使い'], n('小梅はその夜、帰らなかった。')); }
          lose(S, 'hai', 'arrested', '荷を運び切れず、荷の主に突き出された'); return out('diverted', n('阿成は動けない。翌日、荷の主に突き出されたのは阿海だった。'));
        } },
        { id: 'watch', label: '放っておく', run: (S) => cargoAlone(S) },
      ],
      ignore: (S) => cargoAlone(S).out,
      outcomes: {
        went: ['阿成は行って、戻った', '役人は包みを受け取り、舟を見なかった。阿成の吸う金は続く。', '創作'],
        stopped: ['阿成は行かなかった', '舟は阿成を置いて出た。', '創作'],
        arrested: ['阿成は捕まった', '阿成は町に戻らなかった。', '創作'],
        diverted: ['矛先が、ほかの人に向いた', '阿成の代わりに、ほかの誰かが代償を払った。', '創作'],
      },
    },

    // ================= 枠C 6月昼 =================
    humen: {
      day: 1, slot: 1, group: 'C', place: 'humen', title: '虎門のアヘン処分', kind: (S) => (head(S) === 'lin' ? '史実' : '仮定'),
      when: (S) => confiscated(S) && !!head(S),
      cast: (S) => [head(S), 'guan', 'lam'],
      ctx: () => '虎門の浜。商人から取り上げたアヘンを、池で処分している。',
      intro: (S) => lines(n('浜に大きな池が掘られ、塩水と石灰が注がれる。取り上げたアヘンは、20日あまりかけて処分された。'),
        head(S) === 'deng' ? boss(S, '林大臣の代わりに、私が立ち会います。最後まで見届けねばなりません。', '役人と兵') : null,
        alive(S, 'guan') ? ['関天培', '一箱たりとも残すな。', '浜の兵'] : n('大将のいない浜で、兵は手持ちぶさたに立っている。'),
        L(S, 'lam', '林官', 'この白い煙は……絵に描くのが難しい。', 'ひとりごと')),
      ask: (S) => `${headName(S)}は高い台から見ている。箱を数える声が続く。`,
      plot: {
        when: revenge,
        intro: [['阿海', '阿成が連れて行かれたのは、あの男の命令のせいだ。今なら台のすぐ下まで行ける。', 'あなた']],
        ways: [['一緒に襲う', '取り返しがつかない'], ['阿海を止める', '信頼がなければ聞かない'], ['役人に知らせる', '阿海は捕まる'], ['見ないふりをする', '阿海は一人で行く']],
        fight: { foes: ['lin', 'guard:gun', 'guard'], goal: '阿海と一緒に、台の上の林則徐を襲う' },
        run: (S, k, res) => {
          if (k === 0) {
            S.fear += 3; rumor(S, 'violence', 'humen');
            if (res !== 'won') { lose(S, 'hai', 'arrested', '処分の浜で取り押さえられた'); return out('destroyed', n('阿海は台の下で取り押さえられた。')); }
            lose(S, 'lin', 'fell', '処分の浜で襲われて倒れた'); lose(S, 'hai', 'fled', '追われて川下へ消えた'); return out('linFallen', n('林則徐が倒れた。浜じゅうの兵が、こちらを向いた。'));
          }
          if (k === 1) { if (trust(S, 'hai') >= 1) return { lines: [['阿海', '……お前がそう言うなら、今日はやめる。', 'あなた']] }; lose(S, 'hai', 'arrested', '処分の浜で取り押さえられた'); return { lines: [n('阿海はあなたを振り払って走り、兵に取り押さえられた。')] }; }
          if (k === 2) { lose(S, 'hai', 'arrested', '襲う前に取り押さえられた'); warm(S, 'lin', 3); rumor(S, 'informer', 'humen'); return { lines: [['林則徐', 'おかげで命拾いした。そなた、私の書類の係をせぬか。', 'あなた']] }; }
          lose(S, 'hai', 'arrested', '一人で襲いかかり、取り押さえられた'); return { lines: [n('阿海は台の下で取り押さえられた。')] };
        },
      },
      ways: [
        { id: 'talk', label: (S) => `${headName(S)}に、村の税の話をする`, show: (S) => !!S.flags.taxKnown || alive(S, 'chen'), need: need([(S) => S.flags.taxKnown, '陳さんから税の話を聞く'], [headTrust, '役所の書面を運んで、顔を覚えてもらう']), run: (S) => { S.flags.linKnowsTax = true; warm(S, head(S)); return out('linListens', ['あなた', '税の額は同じなのに、払うお米が倍になった家があります。', headName(S)], boss(S, '税は、私の力では下げられぬ。だが戦になれば、その費えもまた村から取ることになる。', 'あなた'), boss(S, '撃ち合う前に話す道を残すよう、都へ書き送ろう。……その家の名を、聞いておきたい。', 'あなた')); } },
        { id: 'work', label: '処分の人足として働く', run: (S) => { for (const id of [head(S), 'guan', 'lam']) if (alive(S, id)) warm(S, id); return out('destroyed', n(`池をかき混ぜ続けた。日が暮れる頃、${headName(S)}があなたに水を渡した。`)); } },
        { id: 'inform', label: '箱を抜き取ろうとする者を知らせる', show: (S) => S.flags.pilferKnown || alive(S, 'he'), need: need([(S) => S.flags.pilferKnown, '通訳の老何を手伝ってから、処分の噂を聞く']), run: (S) => { warm(S, head(S), 2); S.flags.strict = true; return out('destroyed', boss(S, 'その手下を捕らえよ。役所の中も、もう一度調べる。', 'そばの役人')); } },
        { id: 'sneak', label: '1箱を抜き取る', run: (S) => { S.silver += 4; rumor(S, 'stolen', 'humen'); return out('pilfered', n('箱を舟の底に隠した。銀4枚で、買い手がついた。')); } },
        { id: 'force', label: (S) => `兵を倒して、${headName(S)}に詰め寄る`, danger: true, fight: (S) => ({ foes: ['guard:gun', 'guard', 'guard'], goal: `槍の兵を倒して、${headName(S)}の前に立つ` }), run: (S, res) => {
          S.fear += 2; rumor(S, 'violence', 'humen');
          if (res === 'won') { S.flags.stormed = true; return out('destroyed', boss(S, '兵を倒して迫られても、私の答えは変わらん。アヘンは処分する。', 'あなた')); }
          return out('destroyed', n('何本もの槍が突きつけられた。処分は予定どおり続いた。'));
        } },
        { id: 'watch', label: '何もせず、見届ける', run: (S) => out('destroyed', boss(S, '一箱でも残れば、また町に出回る。', '処分の役人たち')) },
      ],
      ignore: (S) => { if (revenge(S)) lose(S, 'hai', 'arrested', '一人で林則徐を襲い、取り押さえられた'); return 'destroyed'; },
      outcomes: {
        destroyed: ['アヘンは処分された', '取り上げられたアヘンは、塩水と石灰で処分された。', (S) => (head(S) === 'lin' ? '史実' : '仮定')],
        linListens: ['役所が村の話を聞いた', '取り締まる側が、税に苦しむ家の名を知った。', '仮定'],
        pilfered: ['1箱が消えた', '消えた箱は、また誰かが吸う。', '仮定'],
        linFallen: ['林則徐が倒れた', '後任が取り締まりを続ける。銀とアヘンの流れは残った。', '仮定'],
      },
    },
    depot: {
      day: 1, slot: 1, group: 'C', place: 'humen', title: '倉に残ったアヘン', kind: '仮定', instead: '史実では、ここで虎門のアヘン処分があった。',
      when: (S) => confiscated(S) && !head(S),
      cast: () => ['guan', 'lam'],
      ctx: () => '虎門の浜。取り上げた箱が、倉に積まれたままになっている。',
      intro: (S) => lines(n('処分を命じる人がいない。倉の番兵は、日ごとに減っていく。'),
        L(S, 'guan', '関天培', '北京の指図がなければ、私の一存では燃やせん。', '倉の兵'), L(S, 'lam', '林官', '描くはずの処分が、始まりません。', alive(S, 'guan') ? '関天培' : 'ひとりごと')),
      ask: () => '夜になれば、箱は少しずつ町へ戻っていくだろう。',
      ways: [
        { id: 'talk', label: '関天培に、自分の責任で処分するよう話す', show: (S) => alive(S, 'guan'), need: need([(S) => S.done['t:guan:war'] || trust(S, 'guan') >= 1, '関天培と話して、戦の考えを聞いておく']), run: () => out('destroyedLate', ['関天培', '……罰を受けるのは私一人でいい。池を掘れ。', '兵']) },
        { id: 'work', label: '村の人を集めて、自分たちで池に沈める', show: (S) => alive(S, 'chen'), need: need([t('chen'), '田んぼ仕事を手伝って、陳さんに信用してもらう']), run: () => out('destroyedLate', ['陳さん', '役人がやらないなら、俺たちでやるさ。村の者に声をかける。', 'あなた']) },
        { id: 'inform', label: '北京へ知らせる早馬を出す（銀1枚）', need: need([(S) => S.silver >= 1, '馬を雇う銀1枚を持つ']), run: (S) => { S.silver -= 1; return out('sealed', n('早馬は北へ向かった。返事が来るまで、倉は紙で封じられた。')); } },
        { id: 'sneak', label: '1箱を抜き取る', run: (S) => { S.silver += 4; rumor(S, 'stolen', 'humen'); return out('leaked', n('番兵のいない倉から、箱を一つ運び出した。')); } },
        { id: 'force', label: '番兵を倒して、倉に火をつける', danger: true, fight: { foes: ['guard:gun', 'guard'], goal: '番兵を倒して、倉に火をつける' }, run: (S, res) => { S.fear += 2; rumor(S, 'violence', 'humen'); return res === 'won' ? out('burned', n('倉は三日燃え続けた。誰の命令でもない火だった。')) : out('leaked', n('取り押さえられた。倉の箱は、夜ごとに減っていった。')); } },
        { id: 'watch', label: '何もせず、見届ける', run: () => out('leaked', n('箱は、一つまた一つと倉から消えた。')) },
      ],
      ignore: () => 'leaked',
      outcomes: {
        destroyedLate: ['命令なしで処分された', '役所の指図がないまま、アヘンは池に沈んだ。', '仮定'],
        sealed: ['倉は封じられた', '北京の返事を待つあいだ、箱は動かなかった。', '仮定'],
        burned: ['倉が燃えた', 'アヘンは灰になった。力で決めたことは、次の力を呼ぶ。', '仮定'],
        leaked: ['倉の箱が町へ戻った', '取り上げたはずのアヘンは、また売られた。', '仮定'],
      },
    },
    offshore: {
      day: 1, slot: 1, group: 'C', place: 'humen', title: '沖のアヘン船', kind: '仮定', instead: '史実では、ここで虎門のアヘン処分があった。',
      when: (S) => !confiscated(S) && !!head(S),
      cast: (S) => [head(S), 'guan'],
      ctx: () => '虎門の浜。取り上げるはずの荷は、沖の船に積まれたままだ。',
      intro: (S) => lines(n('夜ごと、小舟が沖の船から岸へ箱を運んでいる。'), boss(S, 'このままでは、禁令は紙切れになる。', alive(S, 'guan') ? '関天培' : '役人'),
        L(S, 'guan', '関天培', '撃てと言うなら撃ちます。ですが、撃てば戦になります。', headName(S))),
      ask: (S) => `${headName(S)}は、沖の船をにらんでいる。`,
      ways: [
        { id: 'talk', label: (S) => `撃たずに使いを出すよう、${headName(S)}に頼む`, need: need([headTrust, '役所の書面を運んで、顔を覚えてもらう']), run: (S) => out('envoy', boss(S, '撃つのは、言葉が尽きてからでよい。使いを出そう。', 'あなた')) },
        { id: 'work', label: '小舟の荷揚げを、浜で見張る', run: (S) => { warm(S, head(S)); if (alive(S, 'guan')) warm(S, 'guan'); return out('patrol', n('夜通し浜を歩いた。あなたのいた岸には、舟は着かなかった。')); } },
        { id: 'inform', label: '荷を受け取る岸の店を、役所に知らせる', need: need([(S) => S.flags.cargoKnown, '夜の荷運びの話を聞いておく']), run: (S) => { const z = alive(S, 'zheng'); lose(S, 'zheng', 'arrested', '沖の荷を受け取ったとして捕らえられた'); return out('raidShore', n(z ? '兵が岸の店を調べた。煙館の鄭の名が、帳簿にあった。' : '兵が岸の店を調べ、箱を押さえた。')); } },
        { id: 'sneak', label: '夜の小舟の荷を、川に沈める', show: (S) => alive(S, 'hai'), need: need([t('hai'), '舟をこぐのを手伝って、阿海に信用してもらう']), run: (S) => { rumor(S, 'cargo', 'wharf'); return out('sunk', ['阿海', '沈めた箱の持ち主は、黙っちゃいないぞ。', 'あなた']); } },
        { id: 'force', label: '砲台の番兵を倒して、沖の船へ撃つ', danger: true, fight: { foes: ['guard:gun', 'guard', 'guard'], goal: '番兵を倒して、大砲に火を入れる' }, run: (S, res) => { S.fear += 2; rumor(S, 'violence', 'humen'); return res === 'won' ? out('fired', n('大砲の音が川に響いた。沖の船の帆が裂けた。'), n('この一発は、あなたの知る歴史にはない。')) : out('patrol', n('火をつける前に取り押さえられた。浜の見張りは倍になった。')); } },
        { id: 'watch', label: '何もせず、見届ける', run: () => out('flow', n('小舟は、月のない夜を選んで行き来した。')) },
      ],
      ignore: () => 'flow',
      outcomes: {
        envoy: ['使いが沖へ向かった', '撃つ前に、言葉を交わすことになった。', '仮定'],
        patrol: ['浜の見張りが増えた', '岸に着く箱は減った。沖の船は動かない。', '仮定'],
        raidShore: ['岸の受け取り手が捕まった', '沖の荷は、行き先を失った。', '仮定'],
        sunk: ['荷が川に沈んだ', '持ち主を怒らせ、舟の人が疑われる。', '仮定'],
        fired: ['清の側から撃った', '英国に、戦う理由を渡してしまった。', '仮定'],
        flow: ['アヘンは岸へ着き続けた', '禁令は残り、荷も残った。', '仮定'],
      },
    },
    openSale: {
      day: 1, slot: 1, group: 'C', place: 'market', title: '市場で売られるアヘン', kind: '仮定', instead: '史実では、ここで虎門のアヘン処分があった。',
      when: (S) => !confiscated(S) && !head(S),
      cast: () => ['zheng', 'wu', 'chen'],
      ctx: () => '市場。取り締まる頭がいない町で、アヘンの箱が開けられている。',
      intro: (S) => lines(n('野菜の隣に、黒い塊が並んでいる。'), L(S, 'zheng', '鄭', '隠れて売る手間がなくなったよ。安くなった分、客は倍だね。', '市場の人たち'),
        L(S, 'wu', '呉', '上がいないんだ。俺は俺の取り分をもらうだけさ。', 'あなた'), L(S, 'chen', '陳さん', '息子たちが通る道で、こんなものを売るのか。', alive(S, 'zheng') ? '鄭' : 'アヘンの売り手')),
      ask: () => '止める役所はない。',
      ways: [
        { id: 'talk', label: '陳さんと一緒に、村で売らせないと声を上げる', show: (S) => alive(S, 'chen'), need: need([t('chen'), '田んぼ仕事を手伝って、陳さんに信用してもらう']), run: () => out('village', ['陳さん', '役所がなくても、村の掟はある。ここでは売らせん。', 'アヘンの売り手']) },
        { id: 'work', label: '箱運びを手伝って稼ぐ（銀3枚）', run: (S) => { S.silver += 3; return out('spreadSale', n('箱は飛ぶように売れた。')); } },
        { id: 'sneak', label: '売り物の箱に、川の水をかけて回る', run: (S) => { rumor(S, 'cargo', 'market'); return out('spoiled', n('人の目を盗んで、桶の水を注いだ。黒い塊は、泥になった。')); } },
        { id: 'force', label: '売り手を力ずくで追い払う', danger: true, fight: { foes: ['thug', 'thug', 'thug'], goal: 'アヘンの売り手を追い払う' }, run: (S, res) => { S.fear += 1; rumor(S, 'violence', 'market'); return res === 'won' ? out('spoiled', n('売り手は逃げ、箱は踏みつぶされた。')) : out('spreadSale', n('殴り倒された。商いは、何事もなかったように続いた。')); } },
        { id: 'watch', label: '何もせず、見ている', run: () => out('spreadSale', n('日が暮れるころには、箱は空になった。')) },
      ],
      ignore: () => 'spreadSale',
      outcomes: {
        village: ['村が売るのを締め出した', '役所の代わりに、村の人が決まりを作った。', '仮定'],
        spoiled: ['売り物が台無しになった', 'この日の箱は減った。次の舟は来る。', '仮定'],
        spreadSale: ['アヘンは市場で売られた', '町のどこでも買えるようになった。', '仮定'],
      },
    },

    // ================= 6月昼の脇の話 =================
    raid: {
      day: 1, slot: 1, place: 'den', title: '煙館の手入れ', kind: '創作',
      when: (S) => alive(S, 'zheng') && !!head(S),
      missing: (S) => (!alive(S, 'zheng') ? '煙館は閉まったままで、手入れはなかった。' : '指図する人がいないので、手入れはなかった。煙館は客であふれた。'),
      cast: () => ['zheng', 'wu', 'cheng'],
      ctx: () => '煙館。アヘンを吸わせる店に、役人が踏み込んできた。',
      intro: (S) => [[officialName(S), '開けろ。吸っている者は、そのまま動くな。', '店の中の人'], ['鄭', alive(S, 'wu') ? 'まあまあ。いつものお包みは、用意してありますよ。' : '見ない顔だね。……お包みは、受け取ってもらえるんでしょうね。', officialName(S)]],
      ask: (S) => `奥の寝台には、まだ起き上がれない客がいる。${alive(S, 'cheng') ? '阿成の顔も見える。' : ''}`,
      ways: [
        { id: 'talk', label: '今日は見逃すよう、呉に頼む', show: (S) => alive(S, 'wu'), need: need([(S) => !S.flags.wuClean, '呉は、もう包みも頼みも受け付けない'], [t('wu'), '呉に包みを渡すか、店の水くみをして顔を覚えてもらう']), run: () => out('bribe', ['呉', '……お前に免じて、今日のところは帰ってやる。', 'あなた']) },
        { id: 'work', label: '客を背負って、医院へ運ぶ', show: (S) => alive(S, 'parker'), need: need([t('parker'), '病院の手伝いをして、受け入れを頼めるようにする']), run: (S) => {
          S.flags.chengClinic = true; if (alive(S, 'mei')) warm(S, 'mei', 2); warm(S, 'zheng');
          return out('hospital', ['パーカー', 'ベッドが足りません。床に寝てもらいましょう。', 'あなた'], alive(S, 'cheng') ? ['阿成', '……ここなら、やめられるかな。', 'ひとりごと'] : n('客の一人が、ここならやめられるかとつぶやいた。'));
        } },
        { id: 'inform', label: '鄭の帳面のありかを、役所の上へ伝える', need: need([(S) => S.flags.ledger, '鄭と付き合って、帳面の話を聞く']), run: (S) => {
          lose(S, 'zheng', 'arrested', '帳面とともに捕らえられた'); const w = alive(S, 'wu'); lose(S, 'wu', 'arrested', '帳面に名があり、役を解かれた'); denRaid(S);
          return out('ledger', n(w ? '帳面には呉の名もあった。その日のうちに、煙館は空になった。' : '帳面には役人の名が並んでいた。その日のうちに、煙館は空になった。'));
        } },
        { id: 'sneak', label: '帳面を持ち出して隠す', show: (S) => alive(S, 'wu'), need: need([(S) => S.flags.ledger, '鄭と付き合って、帳面の話を聞く']), run: (S) => { warm(S, 'zheng', 2); warm(S, 'wu'); return out('bribe', ['呉', '帳面がないんじゃ、今日あわてて踏み込むこともないか。', '鄭']); } },
        { id: 'force', label: '役人の手下を力ずくで追い払う', danger: true, fight: (S) => ({ foes: [alive(S, 'wu') ? 'wu' : 'guard:gun', 'guard', 'guard'], goal: '手入れに来た役人たちを追い払う' }), run: (S, res) => {
          S.fear += 2; rumor(S, 'violence', 'den');
          if (res === 'won') return out('driven', n('役人は、捨てぜりふを残して逃げていった。'), ['鄭', 'やってくれたね。次はもっと大勢で来るよ。', 'あなた']);
          denRaid(S); return out('closed', n('あなたは取り押さえられ、煙館の客は引き立てられた。'));
        } },
        { id: 'watch', label: '何もせず、見ている', run: (S) => raidAlone(S) },
      ],
      ignore: (S) => raidAlone(S).out,
      outcomes: {
        driven: ['役人が追い返された', '煙館は開き続けた。面目をつぶされた役所は、次の手入れを厳しくする。', '創作'],
        bribe: ['役人は帰った', '包みが渡り、煙館は次の日も開いた。', '創作'],
        closed: ['煙館はつぶされた', '店にいた者は引き立てられた。', '創作'],
        hospital: ['客は医院へ運ばれた', 'やめたいと思う人の行き先ができた。', '創作'],
        ledger: ['帳面が表に出た', '役人と店の両方が消えた。吸う人は、別の店を探す。', '創作'],
      },
    },

    // ================= 7月昼: 事件が起きる前の浜 =================
    shore: {
      day: 2, slot: 1, group: 'V', place: 'boat', title: '尖沙咀の浜', where: '舟で川を下った先の尖沙咀の村', kind: '事件は史実、止め方はこのゲームの仮定',
      when: (S) => britainHere(S) && alive(S, 'john'),
      cast: () => ['john', 'hai'],
      ctx: () => '舟で川を下った先の、尖沙咀の村の浜。沖の船から水兵たちが上がってきた。',
      intro: (S) => lines(n('水兵たちは村で米の酒を買い、浜で回し飲みしている。'),
        ['水兵', 'もう一杯だ。金なら、あとで払う。', '酒売り'],
        ['林維喜', '酒がないなら帰ってくれ。戸を壊さないでくれ。', '水兵たち'],
        ['ジョン', 'おい、そのくらいにしておけ。', '仲間の水兵'],
        n('水兵の一人が、棒を拾い上げた。')),
      ask: () => '止めるなら、今しかない。',
      ways: [
        { id: 'sake', label: '酒売りに合図して、甕を下げてもらう', need: need([(S) => S.flags.shoreLiquor, (S) => (alive(S, 'hai') ? '事前に阿海を通して、酒売りと話をつけておく' : '村に話を通せる船頭が、もう町にいない')]), run: (S) => out('dry', L(S, 'hai', '阿海', '今日は店じまいだ。ほら、甕はもうないぞ。', '水兵たち') || n('酒売りが、甕を家へ運び込んだ。'), ['水兵', '酒がないんじゃ、こんな村に用はないな。', '仲間の水兵'], n('水兵たちは文句を言いながら、艀を押し出した。棒は砂の上に残った。')) },
        { id: 'mate', label: 'ジョンに、仲間を艀へ戻させる', need: need([(S) => S.flags.shoreJohn, '事前にジョンと知り合い、早く戻るよう頼んでおく']), run: () => out('recalled', ['ジョン', '約束したからな。おい、戻るぞ。艦長に知れたら、陸に上がれなくなる。', '仲間の水兵'], n('ジョンは仲間の肩をつかんで、艀へ引っぱっていった。')) },
        { id: 'warn', label: '村の人に、戸を閉めて中へ入ってもらう', need: need([(S) => S.flags.shoreWarn, (S) => (alive(S, 'hai') ? '事前に阿海を通して、村へ知らせておく' : '村に話を通せる船頭が、もう町にいない')]), run: () => out('escaped', ['林維喜', '聞いていた通りだ。戸を閉めろ。子どもは中へ。', '村の人たち'], n('浜から村の人が消えた。水兵たちは戸を蹴り、網を引き倒して舟へ戻った。死んだ人はいない。')) },
        { id: 'guard', label: '頼んでおいた兵を、浜に出す', show: (S) => !!head(S), need: need([(S) => S.flags.shoreGuard, '事前に役所で、浜に兵を立てるよう頼んでおく']), run: () => out('held', ['兵', 'そこまでだ。棒を置け。', '水兵たち'], ['ジョン', 'まずい、清の兵だ。戻るぞ。', '仲間の水兵'], n('水兵たちは艀へ下がった。英国の監督は、兵を向けられたと抗議の書面を送った。')) },
        { id: 'force', label: '水兵を力ずくで止める', danger: true, fight: { foes: ['sailor', 'sailor', 'sailor'], goal: '棒を持った水兵を止める' }, run: (S, res) => { S.fear += 1; rumor(S, 'violence', 'boat'); return res === 'won' ? out('forced', n('立っている水兵はいなくなった。林維喜は、戸口に座りこんでいる。'), ['林維喜', '助かった。……だが、あの船の連中は黙っていないだろう。', 'あなた']) : out('killed', n('あなたは砂に押し倒された。立ち上がった時には、林維喜が倒れて動かなかった。')); } },
        { id: 'watch', label: 'まだ動かず、様子を見る',
          ask: () => ['水兵が、林維喜に向かって棒を振り上げた。', [['林維喜の手を引いて、家へ逃がす', '村の人が、あなたを信じてくれれば間に合う'], ['二人の間に体を入れる', 'あなたは打たれる。止めてくれる水兵がいるかは分からない'], ['大声で人を呼ぶ', '人は来る。棒のほうが速いかもしれない']], 'あなた'],
          run: (S, a) => {
            if (a === 0) return alive(S, 'hai') && trust(S, 'hai') >= 1
              ? out('saved', ['阿海', 'この人は俺の舟の客だ。走れ！', '林維喜'], n('林維喜はうなずいて走った。棒は空を切った。'))
              : out('killed', n('知らないよそ者の手を、林維喜は振り払った。次の瞬間、棒が振り下ろされた。'));
            if (a === 1) return trust(S, 'john') >= 1
              ? out('saved', ['ジョン', 'やめろ！　その人は丸腰だぞ。', '仲間の水兵'], n('あなたの目の前で、ジョンが仲間の腕をつかんだ。'))
              : out('hurt', n('棒はあなたの肩に当たった。それでも止まらず、次の一打が林維喜の腕を折った。水兵たちは血を見て逃げた。'));
            return alive(S, 'hai')
              ? out('hurt', ['阿海', 'みんな出てこい！　浜だ！', '村の人たち'], n('人が集まり、水兵は逃げた。林維喜は頭を打たれ、起き上がれない。'))
              : out('killed', n('声を聞いて人が出てきた時には、林維喜は倒れていた。'));
          } },
      ],
      ignore: () => 'killed',
      outcomes: {
        dry: ['酒を下げて、事件は起きなかった', '水兵は舟へ戻り、死んだ人はいない。', '仮定'],
        recalled: ['ジョンが仲間を連れ帰った', '水兵は舟へ戻り、死んだ人はいない。', '仮定'],
        escaped: ['村の人が家に入った', '戸と網は壊されたが、死んだ人はいない。', '仮定'],
        held: ['兵が立ち、水兵が下がった', '死んだ人はいない。英国は兵を向けられたと抗議した。', '仮定'],
        saved: ['あと一歩で、止めた', '林維喜は生きている。', '仮定'],
        hurt: ['林維喜は大けがをした', '命は助かった。村は船の者を許していない。', '仮定'],
        forced: ['水兵を力で止めた', '林維喜は助かった。だが水兵が倒れ、船の側は黙っていない。', '仮定'],
        killed: ['林維喜が打たれ、翌日に亡くなった', '元の歴史と同じことが起きた。', '史実'],
      },
    },

    // ================= 枠D 7月夜 =================
    incident: {
      day: 2, slot: 2, group: 'D', place: 'boat', title: '水兵が村人を死なせる', kind: '事件は史実、ジョンは創作',
      when: (S) => incidentDue(S),
      cast: () => ['john', 'hai'],
      ctx: () => '舟着き場。村人が水兵に殺された知らせが届いた。',
      intro: (S) => lines(n(S.events.shore?.there ? '尖沙咀で打たれた林維喜が亡くなった。知らせは町にも広まっている。' : '川下の尖沙咀の村で、酔った水兵たちが村人の林維喜を死なせた。知らせが川を上ってくる。'), ['ジョン', '俺はあの場にいた。清に引き渡されたら、首を切られる。', 'あなた'], L(S, 'hai', '阿海', '舟の底にかくまってる。だが、いつまでもは無理だ。', 'あなた')),
      ask: (S) => (head(S) ? '清の役所は犯人を出せと言う。英国の監督は、自分で裁くと言う。' : '裁くと言う清の役人は、もういない。村の人は、自分たちで裁くと言っている。'),
      ways: [
        { id: 'talk', label: (S) => (head(S) ? 'ジョンに、役所へ名乗り出るよう話す' : 'ジョンに、村へ詫びに行くよう話す'), need: need([t('john'), '舟をこぐのを手伝って、ジョンと知り合う']), run: (S) => { const h = !!head(S); lose(S, 'john', 'arrested', h ? '名乗り出て、清の役所に渡った' : '詫びに行き、村の人に引き留められた'); if (h) warm(S, head(S)); return out('seized', ['ジョン', '……妹に、手紙を書いてやってくれ。', 'あなた']); } },
        { id: 'work', label: '銀2枚を添えて、遺族への詫びを取り次ぐ', need: need([(S) => S.silver >= 2, '銀を2枚にする']), run: (S) => { S.silver -= 2; rumor(S, 'kind', 'boat'); return out('paid', n('遺族は銀を受け取り、何も言わずに戸を閉めた。')); } },
        { id: 'inform', label: '隠れ場所を役所に知らせる', show: (S) => !!head(S), run: (S) => { const h = alive(S, 'hai'); lose(S, 'john', 'arrested', '隠れているところを捕らえられた'); lose(S, 'hai', 'arrested', '水兵を匿ったとして捕らえられた'); return out('seized', n(h ? '兵は、ジョンと一緒に阿海も連れて行った。' : '兵は、ジョンを連れて行った。')); } },
        { id: 'sneak', label: 'ジョンを英国の船へ逃がす', show: (S) => alive(S, 'hai'), need: need([t('hai'), '舟をこぐのを手伝って、阿海に信用してもらう']), run: (S) => { lose(S, 'john', 'fled', '船へ逃げ帰った'); rumor(S, 'boat', 'boat'); return out('fled', ['阿海', '二度目は、ごめんだぞ。', 'あなた']); } },
        { id: 'force', label: (S) => (head(S) ? 'ジョンを力ずくで役所へ引き立てる' : 'ジョンを力ずくで村へ引き立てる'), danger: true, fight: (S) => ({ foes: alive(S, 'hai') ? ['john', 'hai'] : ['john'], goal: 'かくまわれているジョンを取り押さえる' }), run: (S, res) => {
          S.fear++; rumor(S, 'violence', 'boat');
          if (res !== 'won') return out('court', n('ジョンは英国の船へ移され、船の上で裁判が開かれた。'));
          lose(S, 'john', 'arrested', '力ずくで引き立てられた'); return out('seized', alive(S, 'hai') ? ['阿海', 'おい、なんてことをするんだ……。', 'あなた'] : n('ジョンは、うなだれて歩いた。'));
        } },
        { id: 'watch', label: '何もせず、見届ける', run: () => out('court', n('英国側は引き渡しを断り、船の上で裁判を開いた。')) },
      ],
      ignore: () => 'court',
      outcomes: {
        court: ['英国が船の上で裁いた', '清は犯人を引き渡されず、両国の溝は深くなった。', '史実'],
        seized: ['水兵が清の側に渡った', '清の決まりで裁かれることになった。英国では怒りの声が上がる。', '仮定'],
        paid: ['詫びは取り次がれた', '銀は渡ったが、裁く権利の争いは残った。', '創作'],
        fled: ['ジョンは船に逃げた', '裁かれる者のないまま、争いだけが残った。', '仮定'],
      },
    },
    bond: {
      day: 2, slot: 2, group: 'D', place: 'boat', title: '誓約書の船', kind: '史実を下敷き（実際は11月の川鼻の戦い）',
      instead: (S) => (calmShore(S) ? '元の歴史で起きた水兵の事件は、起きませんでした。それでも、火種はほかにもあります。' : ''),
      when: (S) => britainHere(S) && !incidentDue(S) && !!head(S),
      cast: (S) => ['elliot', 'guan', 'hai'],
      ctx: () => '舟着き場。一そうの英国商船が、清の誓約書に署名して川を上ろうとしている。',
      intro: (S) => lines(n('清は英国の船に「アヘンを持ち込めば死罪を受ける」という誓約書を求めた。英国の監督は、署名を禁じている。'),
        n('署名した商船を、英国の軍艦が止めようとしている。清の兵船が、沖に出た。'),
        alive(S, 'elliot') ? ['エリオット', 'あの署名を認めれば、我が国の者が清の法で首を切られることになる。', 'あなた'] : n('英国の側では、監督のいないまま、軍艦の艦長が指図している。'),
        L(S, 'guan', '関天培', '署名した船は、わが港の客だ。手出しはさせん。', '清の兵船の兵')),
      ask: () => '二つの国の船が、大砲を向け合っている。',
      ways: [
        { id: 'talk', label: 'エリオットに、軍艦を下げるよう話す', show: (S) => alive(S, 'elliot'), need: need([t('elliot'), '商館の帳簿を手伝って、顔を覚えてもらう']), run: () => out('backed', ['エリオット', '……一そうのために、戦を始めるわけにはいかないか。', 'あなた']) },
        { id: 'talkGuan', label: '関天培に、撃たずに待つよう話す', show: (S) => alive(S, 'guan'), need: need([(S) => S.done['t:guan:war'] || trust(S, 'guan') >= 1, '関天培と話して、戦の考えを聞いておく']), run: () => out('held', ['関天培', '……先には撃たん。だが、客は守る。', 'あなた']) },
        { id: 'work', label: '間に入る通訳の舟をこぐ', show: (S) => alive(S, 'he'), need: need([(S) => trust(S, 'he') >= 1 || (alive(S, 'hai') && trust(S, 'hai') >= 1), (S) => (alive(S, 'hai') ? '老何の使い走りか、阿海の舟を手伝っておく' : '老何の使い走りを手伝っておく')]), run: (S) => { warm(S, 'he'); return out('held', ['老何', '両方の言い分を、今度は一言も丸めずに訳しますよ。', 'あなた']); } },
        { id: 'sneak', label: '阿海の舟から、商船に引き返せと合図する', show: (S) => alive(S, 'hai'), need: need([t('hai'), '舟をこぐのを手伝って、阿海に信用してもらう']), run: () => out('turned', n('松明を横に振った。商船は帆を返し、川下へ戻った。')) },
        { id: 'force', label: '清の見張りを倒して、合図の火を上げる', danger: true, fight: { foes: ['guard:gun', 'guard'], goal: '番兵を倒して、合図の火を上げる' }, run: (S, res) => { S.fear += 2; rumor(S, 'violence', 'boat'); return res === 'won' ? out('rushed', n('偽の合図で、清の兵船が一斉に撃った。')) : out('battle', n('取り押さえられた。沖で、砲声が始まった。')); } },
        { id: 'watch', label: '何もせず、見届ける', run: () => out('battle', n('先に撃ったのは、英国の軍艦だった。清の兵船が何そうも沈んだ。')) },
      ],
      ignore: () => 'battle',
      outcomes: {
        battle: ['川鼻で撃ち合いになった', '署名した一そうをめぐって、清と英国の船が戦った。', (S) => '史実を下敷き'],
        backed: ['軍艦が下がった', '商船は川を上り、この日は一発も撃たれなかった。', '仮定'],
        held: ['撃たずに別れた', '大砲を向け合ったまま、双方が引いた。', '仮定'],
        turned: ['商船が引き返した', '争いの種の船がいなくなり、にらみ合いは解けた。', '仮定'],
        rushed: ['清の兵船が先に撃った', '英国に、戦う理由を渡してしまった。', '仮定'],
      },
    },
    smugglers: {
      day: 2, slot: 2, group: 'D', place: 'boat', title: '密輸の舟と村の衝突', kind: '仮定', instead: (S) => (calmShore(S) ? '元の歴史で起きた水兵の事件は、起きませんでした。それでも、火種はほかにもあります。' : '史実では、このころ水兵が村人を死なせる事件が起きた。'),
      when: (S) => britainHere(S) && !incidentDue(S) && !head(S),
      cast: () => ['hai', 'chen'],
      ctx: () => '舟着き場。取り締まる頭のいない岸に、密輸の小舟が堂々と着いている。',
      intro: (S) => lines(n('怒った村の人が、舟を囲んだ。舟の上の英国の船員が、鉄砲を構えた。'),
        L(S, 'chen', '陳さん', '村の岸を、荷揚げ場にされてたまるか。', '舟の船員'), L(S, 'hai', '阿海', '撃たせたら終わりだぞ。どっちも引けなくなる。', alive(S, 'chen') ? '陳さん' : '村の人')),
      ask: () => '止める役人はいない。',
      ways: [
        { id: 'talk', label: '間に入って、両方をなだめる', show: (S) => alive(S, 'hai') || alive(S, 'chen'), need: need([(S) => (alive(S, 'hai') && trust(S, 'hai') >= 1) || (alive(S, 'chen') && trust(S, 'chen') >= 1), (S) => `${[alive(S, 'hai') && '阿海', alive(S, 'chen') && '陳さん'].filter(Boolean).join('か')}の手伝いをして、信用してもらう`]), run: () => out('calmed', n('舟は荷を降ろさずに離れた。鉄砲は、一度も鳴らなかった。')) },
        { id: 'work', label: '銀3枚を払って、舟に荷を持ち帰らせる', need: need([(S) => S.silver >= 3, '銀を3枚にする']), run: (S) => { S.silver -= 3; return out('bought', n('船員は銀を数えて、舟を出した。また来るだろう。')); } },
        { id: 'force', label: '鉄砲を持った船員を、力ずくで押さえる', danger: true, fight: { foes: ['sailor:gun', 'thug'], goal: '鉄砲の船員を押さえる' }, run: (S, res) => { S.fear += 1; rumor(S, 'violence', 'boat'); return res === 'won' ? out('captured', n('船員は縄をかけられ、村の蔵に入れられた。英国の船が、引き渡しを求めてきた。')) : out('shot', n('銃声が二つ響き、村の人が倒れた。')); } },
        { id: 'watch', label: '何もせず、見ている', run: () => out('shot', n('銃声が二つ響き、村の人が倒れた。')) },
      ],
      ignore: () => 'shot',
      outcomes: {
        calmed: ['舟は荷を降ろさず去った', '役人のいない岸で、話し合いで収まった。', '仮定'],
        bought: ['銀で引き取らせた', 'この日は収まった。舟は、また来る。', '仮定'],
        captured: ['英国の船員を捕らえた', '裁く役所のないまま、人を閉じ込めた。英国は怒る。', '仮定'],
        shot: ['村の人が撃たれた', '裁く人のいない町で、争いが残った。', '仮定'],
      },
    },
    fleet: {
      day: 2, slot: 2, group: 'D', place: 'boat', title: '川口の艦隊', kind: '仮定', instead: '史実では、このころ水兵が村人を死なせる事件が起きた。',
      when: (S) => !britainHere(S),
      cast: (S) => [head(S), 'guan', 'hai'].filter(Boolean),
      ctx: () => '舟着き場。引き上げた英国の船が、軍艦を連れて川口に戻ってきた。',
      intro: (S) => lines(n('使いの舟が、紙を一枚置いていった。「倒された者の償いをせよ。応じなければ、港を封じる」'),
        head(S) ? boss(S, '誰の仕業か分からぬことに、どう償えというのか。', '英国の使い') : n('受け取る役人がいない。紙は、舟着き場に打ち捨てられた。'),
        L(S, 'guan', '関天培', '川へ入ってくるなら、撃つほかない。', head(S) ? headName(S) : '兵'), L(S, 'hai', '阿海', 'あんな大きい船、見たことがないぞ。', 'あなた')),
      ask: (S) => (S.flags.unknownKill ? '倒したのが誰か、あなたは知っている。' : '港が封じられれば、町は干上がる。'),
      ways: [
        { id: 'confess', label: '自分がやったと名乗り出る', show: (S) => !!S.flags.unknownKill && !!head(S), run: (S) => { S.flags.confessed = true; S.flags.unknownKill = false; return out('confessed', ['あなた', 'やったのは、わたしです。町の人は関わっていません。', headName(S)], boss(S, '……では、清の法で裁く。これで、艦隊に返す言葉ができた。', 'あなた')); } },
        { id: 'talk', label: '調べて返事をすると伝えるよう、役人に勧める', show: (S) => !!head(S), need: need([headTrust, '役所の書面を運んで、顔を覚えてもらう']), run: (S) => out('probe', boss(S, '返事を急がず、かつ黙らず、か。使いを出そう。', 'あなた')) },
        { id: 'work', label: '銀4枚を添えて、詫びの舟を出す', need: need([(S) => S.silver >= 4, '銀を4枚にする']), run: (S) => { S.silver -= 4; return out('paidFleet', n('銀は受け取られた。艦隊は、一度だけ沖へ下がった。')); } },
        { id: 'sneak', label: '夜の舟で、艦隊の船に火をつける', show: (S) => alive(S, 'hai'), need: need([t('hai'), '舟をこぐのを手伝って、阿海に信用してもらう']), run: (S) => { S.fear += 2; lose(S, 'hai', 'arrested', '艦隊の船に火をつけて捕らえられた'); return out('burnedShip', n('帆が一枚燃えた。夜明けに、艦隊の大砲が町へ向いた。')); } },
        { id: 'force', label: '使いの舟の船員を捕らえる', danger: true, fight: { foes: ['sailor:gun', 'sailor'], goal: '使いの舟の船員を捕らえる' }, run: (S, res) => { S.fear += 1; rumor(S, 'violence', 'boat'); return res === 'won' ? out('hostage', n('使いを捕らえた。艦隊は、言葉を送るのをやめた。')) : out('blockade', n('使いの舟は逃げた。翌朝、港は封じられた。')); } },
        { id: 'watch', label: '何もせず、見届ける', run: () => out('blockade', n('翌朝、港は封じられた。米も舟も、動かなくなった。')) },
      ],
      ignore: () => 'blockade',
      outcomes: {
        confessed: ['犯人が名乗り出た', '償う相手がはっきりし、艦隊は大砲を使う理由を失った。', '仮定'],
        probe: ['返事を待つことになった', '艦隊は川口で止まり、使いが行き来した。', '仮定'],
        paidFleet: ['詫びの銀が渡った', '艦隊はいったん下がった。疑いは残ったままだ。', '仮定'],
        burnedShip: ['艦隊に火をつけた', '償いを求める話は、戦の話に変わった。', '仮定'],
        hostage: ['使いを捕らえた', '言葉の道が閉じ、大砲の道が残った。', '仮定'],
        blockade: ['港が封じられた', '英国は川口を押さえ、町の暮らしが止まった。', '仮定'],
      },
    },

    // ================= 7月夜の脇の話 =================
    letter: {
      day: 2, slot: 2, place: 'yamen', title: '女王への手紙', kind: (S) => (head(S) === 'lin' ? '手紙は史実' : '仮定'),
      when: (S) => !!head(S),
      missing: () => '手紙を書く大臣も長官もいない。女王への言葉は、書かれなかった。',
      cast: (S) => [head(S)],
      ctx: (S) => (head(S) === 'lin' ? '役所の奥。林則徐が手紙を書き終えたところ。' : '役所の奥。書きかけの手紙が机にある。'),
      intro: (S) => (head(S) === 'lin'
        ? [['林則徐', 'イギリスの女王へ手紙を書いた。聞いてくれ。', 'あなた'], ['林則徐', '「あなた方の良心は、いったいどこへ行ったのか」', '手紙の中でイギリスの女王'], ['林則徐', '「自分の国で害を防いでいるのなら、その害をよその国へ移すべきではない」', '手紙の中でイギリスの女王'], n('林則徐は、書き上げた手紙をあなたに差し出した。')]
        : [['鄧廷楨', '二人で書き始めた手紙です。私一人では、まだ最後まで書けていません。', 'あなた'], n('鄧廷楨は、書きかけの手紙をあなたに差し出した。')]),
      ask: () => '宛先は、海の向こうのイギリスの女王だ。',
      ways: [
        { id: 'talk', label: '村の税の話を、書き足してもらう', show: (S) => !!S.flags.taxKnown || alive(S, 'chen'), need: need([(S) => S.flags.taxKnown, '陳さんから税の話を聞く'], [(S) => S.flags.linKnowsTax || headTrust(S), '役所の書面を運んで、顔を覚えてもらう']), run: (S) => out('added', boss(S, '女王にも、民の暮らしの苦しさなら伝わるかもしれん。', 'あなた')) },
        { id: 'work', label: '清書して、商人の船に預ける', run: () => out('ship', n('手紙は船に乗った。女王の手には、届かなかったとされる。')) },
        { id: 'inform', label: '伍秉鑑に頼み、商人の筋で送る', show: (S) => alive(S, 'howqua'), need: need([t('howqua'), '通訳の使い走りをして、伍秉鑑に顔を覚えてもらう']), run: (S) => { warm(S, 'howqua'); return out('ship', ['伍秉鑑', 'お預かりします。届く保証は、いたしかねます。', 'あなた']); } },
        { id: 'sneak', label: '懐にしまい、手元に残す', run: () => out('kept', n('紙の重さを確かめて、懐に入れた。')) },
        { id: 'force', label: '自分でロンドンへ運び、新聞に持ち込む', need: need([(S) => S.silver >= 4 || (britainHere(S) && ((alive(S, 'thomas') && trust(S, 'thomas') >= 1) || (alive(S, 'elliot') && trust(S, 'elliot') >= 1))), '船に乗せてくれる英国の知り合いか、船賃の銀4枚を持つ']), run: (S) => {
          if (!(britainHere(S) && ((alive(S, 'thomas') && trust(S, 'thomas') >= 1) || (alive(S, 'elliot') && trust(S, 'elliot') >= 1)))) S.silver -= 4;
          return out('press', n('何か月もの船旅の後、手紙はロンドンの朝の台所で読まれた。'));
        } },
        { id: 'watch', label: '受け取らない', run: () => out('ship', n('手紙は別の者が運んでいった。')) },
      ],
      ignore: () => 'ship',
      outcomes: {
        ship: ['手紙は商人の船へ', '女王には届かなかったとされる。', (S) => (head(S) === 'lin' ? '史実' : '仮定')],
        added: ['村の話が書き足された', '手紙に、税に苦しむ農民の一行が増えた。', '創作'],
        kept: ['手紙は手元に残った', '現代で、もう一度読むことになる。', '創作'],
        press: ['手紙が新聞に載った', '戦争を前にした英国で、清の言い分が読まれた。', '仮定'],
      },
    },
  };
  return E;
}

// 出来事の結末が、行き先に与える重み。[戦の火, 密輸, 話し合い, 何が起きたか]
export const EFFECTS = {
  shore: { dry: [-2, 0, 1, '酒が下げられ、村人は死なずにすんだ'], recalled: [-2, 0, 1, '水兵が仲間に連れ戻され、村人は死なずにすんだ'], escaped: [-1, 0, 0, '村人が家に入り、死者は出なかった'], held: [-1, 0, 0, '清の兵が浜に立ち、水兵が引き下がった'], saved: [-1, 0, 1, '間に人が入り、村人は死なずにすんだ'], hurt: [0, 0, -1, '村人が大けがをして、村の怒りが残った'], forced: [0, 0, -1, '水兵が力で追い払われ、英国が抗議した'] },
  siege: { broke: [1, 0, -1, '商館の見張りが倒され、清の役所が固くなった'], calm: [-1, 0, 1, '商館の封鎖が早く解けた'], dentTaken: [2, 0, 0, 'デントが捕らえられ、イギリスが怒った'], dentFled: [1, 0, 0, 'デントが逃げて、封鎖が長引いた'] },
  emptyFactory: { offshore: [0, 1, 0, 'アヘンは取り上げられず、沖に残った'], parley: [-1, 0, 2, '清と英国が、荷の前に言葉を交わした'], watchShips: [0, -1, 0, '水軍が沖の船を見張った'], burned: [0, -1, 0, '残った箱が燃やされた'], looted: [1, 0, -1, '商館の倉が荒らされ、英国が償いを求めた'] },
  noOrder: { spread: [-1, 2, 0, '取り締まる人がいないまま、アヘンが売られた'], selfban: [-1, -1, 1, '商人の組合が、自分で荷を止めた'], shipped: [-1, -2, 0, '荷が売られずに船で帰った'], stoppedBoxes: [-1, -1, 0, '運び出される箱が、力で止められた'] },
  cargo: { went: [0, 1, 0, 'アヘンを積んだ舟が、岸に着いた'], stopped: [0, -1, 0, '阿成は舟に乗らなかった'], arrested: [0, -1, 0, 'アヘンの運び手が捕まった'] },
  humen: { linListens: [0, 0, 2, '役所が、村の暮らしの話を聞いた'], pilfered: [0, 2, 0, '処分するはずの箱が、町に出回った'], linFallen: [2, 1, 0, '林則徐が倒れた'] },
  depot: { destroyedLate: [0, -1, 0, '命令のないまま、アヘンが処分された'], sealed: [-1, 0, 0, '倉が封じられ、北京の返事を待った'], burned: [1, -1, 0, '倉が力ずくで燃やされた'], leaked: [-1, 2, 0, '取り上げたアヘンが、町へ戻った'] },
  offshore: { envoy: [-1, 0, 2, '撃つ前に、使いが沖へ向かった'], patrol: [0, -1, 0, '浜の見張りが増えた'], raidShore: [0, -2, 0, '岸で荷を受け取る店が押さえられた'], sunk: [1, -1, 0, '沖から来た荷が川に沈められた'], fired: [3, 0, -1, '清の側から、沖の船へ撃った'], flow: [0, 2, 0, '沖の荷が、岸へ着き続けた'] },
  openSale: { village: [-1, -1, 1, '村が、アヘンを締め出した'], spoiled: [-1, -1, 0, '市場の売り物が台無しになった'], spreadSale: [-1, 2, 0, 'アヘンが市場で堂々と売られた'] },
  raid: { driven: [0, 1, -1, '役人が力で追い返され、煙館が開き続けた'], bribe: [0, 1, 0, '煙館が開き続けた'], closed: [0, -1, 0, '煙館がつぶされた'], hospital: [0, -1, 1, 'アヘンを吸う人が、医院へ運ばれた'], ledger: [0, -2, 0, '帳面が表に出て、売る側が捕まった'] },
  incident: { seized: [2, 0, 0, '水兵が清の側に渡り、イギリスが怒った'], paid: [-1, 0, 1, '死んだ村人の家族へ、詫びが届いた'], fled: [1, 0, 0, '水兵が、裁かれないまま逃げた'] },
  bond: { battle: [0, 0, -1, '署名した船をめぐって、川鼻で撃ち合いになった'], backed: [-2, 0, 1, '英国の軍艦が下がった'], held: [-2, 0, 1, '撃たずに双方が引いた'], turned: [-1, 0, 0, '争いの種の商船が引き返した'], rushed: [2, 0, -1, '清の兵船が先に撃ち、英国に理由ができた'] },
  smugglers: { calmed: [-1, 0, 1, '村と密輸の舟の争いが、話で収まった'], bought: [-1, 1, 0, '銀で舟を帰らせた'], captured: [2, 0, -1, '英国の船員が村に捕らえられた'], shot: [1, 1, -1, '村の人が撃たれ、恨みが残った'] },
  fleet: { confessed: [-3, 0, 1, '犯人が名乗り出て、艦隊が大砲を使う理由を失った'], probe: [-1, 0, 1, '返事を待つことになり、艦隊が止まった'], paidFleet: [-1, 0, 0, '詫びの銀で、艦隊がいったん下がった'], burnedShip: [3, 0, -2, '艦隊の船に火がつけられた'], hostage: [2, 0, -2, '使いの船員が捕らえられた'], blockade: [1, 0, -1, '港が封じられた'] },
  letter: { added: [0, 0, 1, '女王への手紙に、村の話が加わった'], press: [-2, 0, 1, '清の手紙が、ロンドンの新聞に載った'] },
};
