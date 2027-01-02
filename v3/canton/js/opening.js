// はじまりの流れ。背景の映像 → 今の喫茶店 → 写真が変わる → 広州に着く → 町の人の紹介。
import * as THREE from 'three';
import { V } from '../../eras/js/story.js';
import { SKIP } from './show.js';
import { triangle } from './book.js';
import { cardOf } from './people.js';
import { TimeStop } from './timestop.js';
import { storyboard, sides } from './storyboard.js';
import { chain, DEST } from './why.js';

const $ = (s) => document.querySelector(s);
const tall = () => innerWidth < innerHeight;

/** 背景の説明。章ごとにも、全部でも、とばせる。押すまで次へ進まない */
export async function pv(C) {
  const { show, globe } = C;
  const say = (text) => show.caption(text);
  const side = (on) => Object.assign(globe.want, on ? (tall() ? { x: 0, y: .1 } : { x: -.17, y: 0 }) : { x: 0, y: 0 });
  const st = storyboard(show);
  const chapters = [
    ['問い', async () => {
      globe.look(70, 20, 7); Object.assign(globe.want, { x: 0, y: .24, dist: 8.5 });   // 地球儀は写真の下に置く
      show.photo('night', '香港の夜景');
      await say('これは、香港の夜景。');
      await say('この町は、ある戦争のあと、イギリスの町になった。');
      await say('どうして、戦争になったのか。');
      await say('知るには、200年近く前までさかのぼる。');
      show.photo(null);
    }],
    ['世界', async () => {
      globe.look(-20, 25, 4.4); side(false);
      await say('時は、1830年代。');
      globe.label('qing', '清', [103, 35]); globe.look(105, 30, 3.9);
      await say('ユーラシアの東に、清という大きな国。');
      globe.label('britain', 'イギリス', [-2, 54]); globe.look(-5, 45, 3.9);
      await say('反対の端の島に、イギリス。');
      globe.label('india', 'インド', [79, 22]); globe.look(55, 22, 5);
      await say('二つの国は、帆船で何か月もかかるほど遠い。');
    }],
    ['清', async () => {
      st.film('court');
      st.boxes('清（しん）という国', ['今の中国を中心にあった大きな国', '満州の人が建てた王朝。都は北京', '人口は、およそ4億人']);
      await st.say('清は、今の中国を中心にあった大きな国。19世紀の初めで、人口はおよそ4億人。');
      st.boxes('国を動かす順', ['皇帝　道光帝（いちばん上）', '大臣と長官', '役人と兵', '町と村の人']);
      await st.say('いちばん上に立つのは皇帝。今は道光帝。皇帝の命令が、役人を通って町と村に届く。');
      st.boxes('外国との付き合い方', ['自分の国が世界の中心、と考える', '1793年　イギリスの使いが「もっと貿易を」と頼む', '当時の乾隆帝は「わが国には何でもある」と断る']);
      await st.say('清は、自分の国を世界の中心だと考えていた。貿易を広げたいという頼みも、断った。');
      st.boxes('欧米の船が商売できる道', ['欧米の船', '南の港、広州だけに入れる', '皇帝が許した商人の組合（公行）とだけ取引できる']);
      await st.say('欧米の船が商売できる港は、広州だけ。相手も、皇帝が許した商人の組合だけだった。');
      st.boxes('村の税', ['村の人は米を売って、銅の銭を受け取る', '銅の銭を、銀に替える', '税は銀で納める']);
      await st.say('村の人がふだん使うのは銅の銭。でも、税は銀で納める決まりだった。あとで、これが効いてくる。');
    }],
    ['イギリス', async () => {
      st.film('parliament');
      st.boxes('イギリスを動かす順', ['女王　ヴィクトリア', '首相と内閣', '議会（議員の投票で決める）']);
      await st.say('イギリスの政治を動かしていたのは、首相と議会。大事なことは、議員の投票で決まる。');
      await st.say('女王は、1837年に18歳で即位したヴィクトリア。');
      st.film('factory');
      st.boxes('工場の時代（産業革命）', ['機械と蒸気で、物を大量に作る', '作った物を、たくさん売りたい', '商人は「もっと自由に売らせろ」と求める']);
      await st.say('イギリスでは、工場で物を大量に作る時代が始まっていた。これを産業革命という。');
      await st.say('作れば作るほど、売る先が要る。商人は、もっと自由に商売させろと求めた。');
      st.boxes('お茶', ['人々に、お茶を飲む習慣が広まる', 'お茶は清から買う', '清へ行く船が増える']);
      await st.say('そして人々は、毎日お茶を飲むようになった。そのお茶は、清から買っていた。');
      await st.say('1833年には、清との商売を一社に任せる決まりも、やめると決まった。');
    }],
    ['貿易', async () => {
      st.film('voyage');
      st.figure('お金と物の流れ', triangle(1));
      await st.say('イギリスは清からお茶を買い、代金を銀で払った。');
      await st.say('ところが、イギリスの品は清であまり売れない。銀が出ていくばかりになった。');
      st.figure('お金と物の流れ', triangle(2));
      await st.say('そこでイギリス側は、インドへ綿の布を売り、インドで作ったアヘンを清へ運んだ。');
      st.film('smuggle');
      st.boxes('アヘン', ['ケシの実から作る薬', '吸うと、やめられなくなる', '清では禁じられている', '夜の小舟で、こっそり運びこむ']);
      await st.say('アヘンは、吸うとやめられなくなる。清では禁じられていたので、夜の小舟でこっそり運びこまれた。');
      st.boxes('清で起きたこと', ['アヘンの代金で、銀が外国へ出る', '清の中で、銀が足りなくなる', '銀の値が上がる'], { last: '村の税が、実際には重くなる', tone: 'changed' });
      await st.say('すると今度は、清の銀が外へ流れ出した。銀の値が上がり、同じ税でも、払う米が増えた。');
      await st.say('お茶、銀、アヘンがぐるぐる回る。これが、三角貿易と呼ばれる流れ。');
    }],
    ['それぞれの言い分', async () => {
      const STOP = 'アヘンを止めたい', SELL = 'アヘンを運びたい・商いを守りたい', MID = 'あいだで迷う';
      const groups = { [STOP]: [], [SELL]: [], [MID]: [] };
      const speak = async (side, p) => {
        groups[side].push([p.who, p.name]);
        st.figure('誰が、何を望むか', sides(Object.entries(groups).filter(([, list]) => list.length)));
        await st.person(p);
      };
      await speak(STOP, { who: 'emperor', name: '道光帝', note: '清の皇帝', to: '役人たち', line: 'アヘンは民を弱らせ、銀を奪う。厳しく禁じる。' });
      await speak(STOP, { who: 'lin', name: '林則徐', note: '皇帝が広州へ送る大臣', to: '外国の商人', line: 'アヘンは一箱も入れさせない。持っている分は、すべて差し出しなさい。' });
      await speak(SELL, { who: 'smuggler', name: '清の密売商人', note: '清の人にも、アヘンを入れたい人がいた。この人物は創作', to: '仲間の舟乗り', line: '禁じられているから高く売れる。夜のうちに運ぶんだ。' });
      await speak(STOP, { who: 'farmer', name: '村の人', note: '税を銀で納める農民。創作', to: 'ひとりごと', line: '銀が高くなった。税を納めると、米が手元に残らない。' });
      await speak(SELL, { who: 'merchant', name: 'イギリスの商人', note: 'お茶とアヘンを扱う。創作', to: 'イギリスの政府', line: 'アヘンを止められたら、お茶の代金が払えない。私たちの商いを守ってくれ。' });
      await speak(MID, { who: 'elliot', name: 'エリオット', note: '英国の貿易監督官', to: '清の役所', line: 'あの商いは好きではない。だが、ここにいる英国の人は、私が守る。' });
      await speak(MID, { who: 'mp', name: 'イギリスの議員', note: '兵を出すかを投票する。創作', to: 'ほかの議員', line: '商人の損は取り返すべきか。それとも、アヘンのために兵を出すのは恥なのか。' });
      await st.say('同じアヘンでも、立場で望むことが違う。あなたは、この人たちの間に入っていく。（台詞は創作）');
    }],
    ['1839年', async () => {
      st.film('canton');
      st.boxes('清の中で意見が割れる', ['アヘンを吸う人が増え、銀が流れ出る', '案1　認めて税を取る', '案2　厳しく禁じる']);
      await st.say('清の中で、意見が割れた。認めて税を取るか、厳しく禁じるか。');
      st.boxes('1839年までの道', ['道光帝は「禁じる」を選ぶ', '林則徐を広州へ送る', '広州には、英国の監督官エリオットがいる'], { last: '1839年3月　二つの国がぶつかる', tone: 'changed' });
      await st.say('道光帝は、禁じる方を選んだ。そして大臣の林則徐を、広州へ送った。');
      await st.say('1839年3月。二つの国は、広州でぶつかる。');
    }],
  ];

  await show.scene(true, async () => {
    C.globeOn = true; globe.clear();
    Object.assign(globe.now, { lon: -60, lat: 15, dist: 8, x: 0, y: 0 });
    const head = $('#chaptag'), skipOne = $('#nextch');
    skipOne.classList.add('on'); skipOne.onclick = (ev) => { ev.stopPropagation(); C.wantNext = true; show.skip(); };
    try {
      for (let i = 0; i < chapters.length; i++) {
        const [title, run] = chapters[i];
        head.textContent = `${i + 1}/${chapters.length}　${title}`; head.classList.add('on');
        try { await run(); } catch (err) {
          if (err !== SKIP || !C.wantNext) throw err;
          C.wantNext = false; show.skipped = false;
        }
        show.photo(null); show.hideCaption(); st.close(); show.typing = null;
      }
      head.classList.remove('on'); skipOne.classList.remove('on');
      // 町を見せて締める
      C.globeOn = false; C.townView();
      show.pan([[-24, 9, 24], [-8, 2, -4]], [[-6, 3.2, 17], [2, 2, -2]], 14);
      await say('これから行くのは、その広州の町。');
      await say('そこには、戦争が来ることを知らない人たちが暮らしている。');
      show.hideCaption(); await show.chapter('時をわたる', '広州 1839', 2.4);
    } finally {
      C.globeOn = false; C.wantNext = false; st.close(); head.classList.remove('on'); skipOne.classList.remove('on');
    }
  });
}

// ---- 喫茶店の店先の小物 ----
function cafe(C) {
  const g = new THREE.Group(), mat = (color, rough = .8) => new THREE.MeshStandardMaterial({ color, roughness: rough });
  const wood = mat(0x7a5232), white = mat(0xf4efe4, .35), tea = mat(0x9a3d14, .2);
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  add(new THREE.CylinderGeometry(.42, .42, .05, 32), wood, -7.6, .72, 5.6); add(new THREE.CylinderGeometry(.05, .07, .7, 10), wood, -7.6, .36, 5.6); add(new THREE.CylinderGeometry(.26, .3, .04, 20), wood, -7.6, .02, 5.6);
  for (const [x, dir] of [[-8.35, -1], [-6.85, 1]]) {
    add(new THREE.BoxGeometry(.44, .05, .44), wood, x, .46, 5.6); add(new THREE.BoxGeometry(.05, .5, .44), wood, x + dir * .24, .73, 5.6);
    for (const dz of [-.18, .18]) for (const dx of [-.18, .18]) add(new THREE.BoxGeometry(.04, .46, .04), wood, x + dx, .23, 5.6 + dz);
  }
  for (const x of [-7.8, -7.4]) {
    add(new THREE.CylinderGeometry(.075, .075, .008, 24), white, x, .752, 5.66);
    if (x === -7.8) continue;   // ナオのカップは、落ちるので timestop.js が持つ
    add(new THREE.CylinderGeometry(.048, .034, .07, 20), white, x, .79, 5.66);
    add(new THREE.CylinderGeometry(.043, .043, .004, 20), tea, x, .826, 5.66); add(new THREE.TorusGeometry(.022, .006, 8, 16), white, x + .056, .79, 5.66);
  }
  add(new THREE.SphereGeometry(.09, 20, 14), white, -7.6, .83, 5.42); add(new THREE.CylinderGeometry(.045, .055, .02, 20), white, -7.6, .925, 5.42); add(new THREE.SphereGeometry(.018, 10, 8), white, -7.6, .947, 5.42);
  add(new THREE.CylinderGeometry(.01, .022, .11, 10), white, -7.5, .855, 5.42).rotation.z = -.85; add(new THREE.TorusGeometry(.04, .01, 8, 16), white, -7.69, .83, 5.42);
  C.engine.scene.add(g); C.props = g;
}

/** 選ぶ余地のない一手でも、自分で押して進める */
function act(C, who, text, label) {
  const { show, game } = C;
  return show.job((dt, end) => {
    if ($('#talk-choices').childElementCount) return;
    $('#talk').classList.add('on'); $('#talk').classList.remove('narration'); $('#talk-who').textContent = who; $('#talk-text').textContent = text; $('#talk-next').style.display = 'none';
    const btn = document.createElement('button'), t = document.createElement('b'); t.textContent = `1. ${label}`; btn.append(t);
    const go = () => { game.pick = null; $('#talk-choices').innerHTML = ''; show.typing = null; end(); };
    btn.onclick = (ev) => { ev.stopPropagation(); go(); }; $('#talk-choices').append(btn); game.pick = (k) => k === 0 && go();
  });
}

/** 今の喫茶店から、時が止まり、写真が変わって、広州へ旅立つまで */
export async function prologue(C) {
  const { show, engine } = C;
  const line = (who, text) => show.line(who, text);
  const year = new Date().getFullYear();
  const sit = (a, x, yaw) => { a.pos.set(x, -.02, 5.6); a.yaw = yaw; a.play('sit'); };
  const far = () => (tall() ? 1.35 : 1);
  /** 縦長の画面では、同じ見る先から少し下がって撮る */
  const shot = (pos, look) => [pos.map((v, i) => look[i] + (v - look[i]) * far()), look];
  const cut = (pos, look) => show.cut(...shot(pos, look));
  const wide = () => cut([-7.6, 1.75, 8.9], [-7.6, .8, 5.4]);
  const quiet = () => { $('#talk').classList.remove('on'); };

  await show.scene(true, async () => {
    let ts = null;
    try {
      // 1. いつもの朝。町は動いている(鳩、車、時計、湯気、落ち葉、通る人)
      C.clear(); engine.use('modern', 'modern'); C.signs(false); cafe(C);
      const you = engine.actor('m_clerk', -6.85, 5.6), nao = engine.actor('m_woman', -8.35, 5.6);
      sit(you, -6.85, -Math.PI / 2); sit(nao, -8.35, Math.PI / 2); C.tint(nao, 0xff9ab0);
      const boss = engine.actor('m_man', -3.6, 7.2, -Math.PI / 2), granny = engine.actor('m_elder', -12.4, 4.2, Math.PI / 2);
      C.tint(boss, 0xc9a06a); C.tint(granny, 0xb79ae0);
      for (const [model, color, x, z, to] of [['m_man', 0x5a7a52, -15, -5.3, 6], ['m_woman', 0x6a5a9a, -2, -5.0, -18], ['m_elder', 0x87603c, -11, -3.1, 3]]) {
        const w = engine.actor(model, x, z); C.tint(w, color); w.follow([[to, z], [x, z]], 1.25, { loop: true });
      }
      ts = new TimeStop(C); you.freeMove = true; ts.prepare([you]); show.warm();
      const pan = shot([-10.4, 1.7, 8.0], [-9.2, 1.3, 4.3]);
      show.cut(...pan); $('#fade').classList.remove('on');
      show.pan(pan, shot([-7.6, 1.75, 8.9], [-7.6, .8, 5.4]), 6);
      await show.chapter('今日の朝', 'いつもの喫茶店の店先', 2.6);
      wide();
      await line('', 'いつもの朝。');
      quiet(); await show.walk(boss, -6.3, 6.3, { yaw: -2.4 });
      boss.play('interact'); show.card({ name: '柏木さん', role: '喫茶店の人', line: '毎朝、同じ紅茶を出してくれる。' });
      cut([-5.3, 1.7, 8.4], [-6.5, 1.0, 6.0]); await line('柏木さん', 'お待たせ。'); await line('柏木さん', 'いつもの紅茶です。'); show.hideCard();
      quiet(); boss.play('idle');
      show.walk(boss, -4.7, 4.7, { speed: 1.1, yaw: -1.9 }).catch(() => {});
      show.walk(granny, -4.6, 3.8, { speed: .8 }).catch(() => {});
      cut([-7.4, 1.8, 8.4], [granny.pos.x + 2.6, 1.0, 4.0]);
      await line('隣のおばあさん', 'おはよう。'); await line('隣のおばあさん', '今日は冷えるねえ。');
      wide(); quiet();
      await act(C, 'あなた', '湯気の立つ紅茶がある。', '紅茶を飲む');
      engine.sound.tone(740, .5, .08, 'sine'); engine.sound.tone(988, .7, .05, 'sine', .12);
      show.close(you, nao, { dist: 1.8 }); await line('あなた', '……ほっとする。');

      // 2. 写真
      show.card({ name: 'ナオ', role: '友達', line: '先週、香港へ旅行に行ってきた。' });
      show.close(nao, you, { dist: 1.9 }); await line('ナオ', 'ねえ、これ見て。'); await line('ナオ', '先週行った、香港の写真。'); show.hideCard();
      wide(); show.photo('night', '先週の香港');
      await line('ナオ', 'ビルの明かりが海に映って、きれいでしょ。'); quiet(); show.photo(null);

      // 3. 違和感 → 前ぶれ → 減速 → 停止。台詞は入れず、目と耳だけで見せる
      const clockShot = shot([-9.2, 2.16, 6.0], [-9.55, 2.26, 4.55]);
      ts.lens(.62); show.cut(...clockShot); await show.wait(1.9);          // 秒針が時を刻んでいる
      await ts.hiccup(); await show.wait(1.1);                              // 一瞬だけ止まって、一つ戻る
      ts.lens(1); cut([-6.7, 1.25, 7.9], [-9.1, 1.05, 4.2]); ts.omen(); await show.wait(.6);   // 鳩が飛び立つ
      const nx = tall() ? -.11 : 0;   // 縦長では、ナオが切れないように寄せる
      const near = shot([-7.55, 1.06, 6.95], [-7.9 + nx, .8, 5.95]), hit = shot([-7.74, .93, 6.8], [-7.99 + nx, .8, 6.06]);
      ts.lens(.62); show.cut(...near); nao.play('sittalk'); await show.wait(.35);
      show.pan(near, hit, 1.9); ts.knock(); await ts.slowDown(1.9, .3);      // 肘が当たり、紅茶が遅くなる
      const center = ts.cup.position.clone().add(new THREE.Vector3(0, .07, 0));
      await ts.stop(center, .62);
      await show.wait(1.1);                                                   // 何も動かない。音もしない
      ts.lens(.62); show.cut(...clockShot); await show.wait(1.7);             // 秒針が止まっている
      // 止まった世界で、動くのはカメラだけ
      await show.tween(3.6, (k) => { const a = .75 - k * 1.5, r = (.66 + k * .2) * far(); show.cut([center.x + Math.sin(a) * r, center.y + .1 + k * .22, center.z + Math.cos(a) * r], [center.x, center.y - .02, center.z]); });
      ts.lens(1); await show.pan(shot([-11.0, 1.15, 7.7], tall() ? [-8.2, 1.05, 4.8] : [-8.7, 1.05, 4.4]), shot([-6.0, 2.2, 10.0], [-8.4, .95, 4.6]), 2.4);

      // 4. 自分は動ける。手を伸ばして確かめる
      await act(C, 'あなた', '……全部、止まってる。', '宙の紅茶に手を伸ばす');
      quiet(); you.play('idle'); you.pos.set(-7.15, 0, 6.5); you.face(center, 9);
      cut([-6.5, 1.35, 7.85], [-7.8, .8, 6.0]); await show.wait(.5);
      you.play('interact'); await show.wait(.55); ts.touch(); await show.wait(1.3); you.play('idle');
      await line('あなた', '揺れるだけで、落ちない。'); await line('あなた', '動けるのは……自分だけ？'); quiet();

      // 5. 音のない町に、足音が近づく
      const man = engine.actor('stranger', -13.0, 6.9, Math.PI / 2); man.freeMove = true; ts.free(man);
      man.hidden = true; man.root.visible = false;
      show.close(you, { pos: center }, { dist: 1.7, turn: .5 });
      for (let i = 0; i < 4; i++) { await show.wait(.62); ts.footstep(.16 + i * .12); }
      you.face(man.pos, 9); await show.wait(.5);
      man.hidden = false; man.root.visible = true;
      cut([-6.4, .7, 8.3], [-10.4, 1.25, 6.5]);
      const steps = (async () => { for (let i = 0; i < 7; i++) { await show.wait(.55); ts.footstep(.6); } })(); steps.catch(() => {});
      await show.walk(man, -8.85, 6.75, { speed: 1.0, anim: 'stroll', yaw: Math.PI * .72 });
      man.play('interact'); cut([-7.3, 1.25, 8.4], [-8.5, .95, 6.3]); await show.wait(.5); ts.touch(); await show.wait(1.0); man.play('idle');
      man.face(you.pos, 9);
      show.card({ name: '黒い外套の男', role: '正体は分からない', line: '止まった時間の中を、歩いてくる。' });
      show.close(man, you, { dist: 1.9 }); man.play('talk'); await line('黒い外套の男', 'いい写真だったな。'); show.hideCard();
      quiet(); man.play('interact'); wide(); show.photo('night', '先週の香港');
      await show.morphPhoto('……同じ写真', 3.0, 'night', 'village');
      await line('', 'ビルの明かりが、ひとつずつ消えた。'); await line('', '残ったのは、漁の舟の明かりだけ。'); quiet(); show.photo(null); man.play('idle');

      show.close(you, man); await line('あなた', '……何をした。');
      show.close(man, you); man.play('talk'); await line('黒い外套の男', '昔へ行って、何人かの考えを変えてきた。'); await line('黒い外套の男', 'だから、あの戦争は起きなかった。');
      show.close(you, man); man.play('idle'); await line('あなた', '戦争がなくなったなら、いいことじゃないのか。');
      show.close(man, you); man.play('talk'); await line('黒い外套の男', 'そのかわり、君の知る街はない。'); await line('黒い外套の男', '気に入らないなら、向こうへ行って変えればいい。'); await line('黒い外套の男', '君の手でな。');
      quiet(); man.play('idle'); cut([-6.5, 1.75, 10.3], [-9.3, 1.0, 6.8]);
      await show.walk(man, -10.2, 7.6, { speed: .9, anim: 'stroll' });
      cut([-8.2, 1.5, 9.8], [-10.2, 1.0, 7.6]);
      await show.vanish(man);

      // 6. 時が戻る。宙の紅茶が落ちる
      ts.lens(.84); cut([-7.45, .95, 7.6], [-8.03, .3, 6.33]); await show.wait(.7);
      await ts.resume(1.4);
      await show.wait(1.2);
      ts.lens(1); nao.play('sittalk'); cut([-7.3, 1.4, 7.9], [-8.2, .72, 6.05]); await line('ナオ', 'わっ、ごめん！　こぼしちゃった。');
      show.close(you, nao); await line('あなた', 'ナオ、さっきの写真、もう一回見せて。');
      show.close(nao, you); await line('ナオ', 'これ？'); wide(); show.photo('village', '先週の香港');
      await line('ナオ', '静かで、いい村だったよ。'); await line('ナオ', '香港って、昔からずっと漁村だもんね。'); quiet(); show.photo(null);
      show.close(you, nao); await line('あなた', '……違う。'); await line('あなた', 'さっきまで、大きな街だったのに。');

      // 7. ハル。先に「何を見たか」を言い当ててから、名乗る
      const hal = engine.actor('m_patrol', -3.4, 6.4, -Math.PI / 2); C.tint(hal, 0x40507a);
      quiet(); cut([-8.4, 1.7, 9.2], [-5.8, 1.0, 6.5]);
      await line('声', '今の、あなたにも見えていたんですね。');
      quiet(); await show.walk(hal, -5.6, 6.7, { speed: 1.2 }); hal.face(you.pos, 9); you.face(hal.pos, 9);
      show.card({ name: 'ハル', role: '歴史の見張り役', line: '書き換えられた歴史を直す人。あなたの案内役。' });
      const H = async (text) => { show.close(hal, you); hal.play('talk'); await line('ハル', text); hal.play('idle'); };
      const Y = async (text) => { show.close(you, hal); await line('あなた', text); };
      await H('驚かせて、ごめんなさい。'); await H('わたしはハルといいます。'); show.hideCard();
      await H('歴史が勝手に書き換えられないように、見張る仕事をしています。');
      await Y('書き換える……さっきの男が？');
      await H('はい。200年近く前の出来事を、変えていきました。');
      // 世界史を知らなくても分かるように、写真が変わる理由を順に見せる
      await H('なぜそれで写真が変わるのか、順に並べます。');
      await show.cause('なぜ、写真が変わったのか', [
        ['元の歴史', chain(['清がアヘンを取り締まる', '清とイギリスが戦争になる', 'イギリスが勝つ', '香港はイギリスの町になる', '大きな港に育つ'], { last: '今の夜景' })],
        ['書き換えられた歴史', chain(['男が、何人かの考えを変える', '戦争が起きない', 'イギリスが香港に関わらない', '大きな港が作られない', '香港は漁の村のまま'], { last: '夜景がない', tone: 'changed' })],
      ], '大きな流れだけを並べた図。右は、このゲームの仮定');
      await H('戦争は、人がたくさん死ぬ出来事です。いいことだった、とは言いません。'); await H('ただ、今の町がその後ろにできたのも本当です。'); await H('ふつうの人は、変わったことに気づきません。'); await H('覚えているのは、止まった時間の中にいた、あなただけです。');
      await Y('どうすればいいんですか。');
      await H('1839年の、広州へ行ってください。'); await H('紅茶を船に積んでいた、清の港町です。'); await H('あなたが向こうに立つと、歴史はそこから決まり直します。');
      await H('何もしなければ、ほぼ元の道を通って、夜景に戻ります。');
      await H('でも、あなたの動き方しだいで、香港の行き先は変わります。'); await H('夜景でも、漁村でもない香港もありえます。');
      await H('ただ、向こうで失った人は、戻りません。'); await H('町も、あなたを待ってはくれません。');
      quiet();
      await show.chapter('この旅の問い', 'あなたは、どんな今を持って帰りますか。', 3.2);
      await show.jump(year, 1839, async () => {}, { label: '清　広州へ' });
    } finally { ts?.dispose(); }
  });
  C.wantNext = false;
}

/** 広州に着く。最初に町の人と出会い、そのあと顔ぶれを紹介する */
export async function arrival(C) {
  const { show, engine, game } = C;
  const line = (who, text, to) => show.line(who, text, to);
  const quiet = () => { $('#talk').classList.remove('on'); };
  const at = (place) => engine.map.anchors[place];

  await show.scene(true, async () => {
    C.clear(); engine.use('canton', 'winter'); C.signs(true);
    const sp = at('spawn'), you = engine.actor('c_hero', sp[0], sp[1], Math.PI / 2);
    game.player = you; game.crowd(['c_town', 'c_town2', 'c_townw'], 8);
    $('#fade').classList.remove('on');
    show.pan([[-14, 7, 20], [-2, 2, -4]], [[sp[0] + 3.4, 2.1, sp[1] + 4.2], [sp[0], 1.1, sp[1]]], 5);
    await show.chapter('1839年3月　朝', '清の港町　広州', 2.6);
    show.close(you, null, { dist: 2.3 });
    await line('あなた', '……服が、変わってる。');
    await line('ハル（声）', '町の若者に見えるように、服を合わせておきました。'); await line('ハル（声）', '言葉も、ちゃんと通じますよ。');
    quiet();
    const mei = engine.actor('c_mei', sp[0] + 7, sp[1] - .4, -Math.PI / 2);
    show.cut([sp[0] - 1.6, 1.9, sp[1] + 2.6], [sp[0] + 2.2, 1.0, sp[1]]);
    await show.walk(mei, sp[0] + 1.3, sp[1], { speed: 3.6, anim: 'run', yaw: -Math.PI / 2 });
    show.close(mei, you); you.face(mei.pos, 9); mei.play('talk');
    await line('小梅', 'ちょっと、そこ、どいて！', 'あなた');
    show.card(cardOf('mei'));
    await line('小梅', '……見ない顔ね。', 'あなた'); await line('小梅', 'ひまなら、市場を手伝ってくれない？', 'あなた');
    show.hideCard(); quiet();
    show.cut([sp[0] - 2.2, 2.2, sp[1] + 3.4], [sp[0] + 3, .9, sp[1]]);
    await show.walk(mei, sp[0] + 9, sp[1] + 2.4, { speed: 2.8, anim: 'run' });

    // 町の顔ぶれ
    await show.chapter('この町で出会う人たち', '立場によって、守りたいものが違う', 2.6);
    const tour = [
      ['清の役所　アヘンを止めたい', 'yamen', [['lin', 'この国から、アヘンをなくす。', '役所の前。皇帝の命令で、都から来たばかりの大臣。', '町の人たち']]],
      ['イギリス側　商いと国民を守りたい', 'factory', [['elliot', 'ここにいる英国の商人は、私が守る。', '外国人の商館の前。イギリス人を守る役目の監督官。', '商館の商人たち'], ['dent', 'アヘンを全部渡せだと？仕入れに払った金は、誰が返してくれるんだ。', '商館の前。倉庫にアヘンの箱を抱えた商人。', '清の役所']]],
      ['商いの人　取引を続けたい', 'office', [['howqua', '外国の方とのお取引は、私どもがお受けしております。', '商人組合の会所。外国との取引を任されている。', 'あなた'], ['he', '英語のことなら、私におまかせを。', '会所の前。商館と町をつなぐ通訳。', 'あなた']]],
      ['町の暮らし　今日を守りたい', 'house', [['chen', '今年の税を払う銀は、どうやって工面すればいいんだ。', '自分の家の前。もうすぐ税を納める時期。', 'ひとりごと'], ['hai', '川を舟で渡るなら、俺に言いな。', '川べり。小舟で人と荷を運ぶ船頭。', 'あなた']]],
    ];
    const tag = $('#chaptag');
    for (const [title, place, list] of tour) {
      C.clear(); engine.use('canton', 'clear'); C.signs(true);
      const p = at(place), z = p[1] + (C.arriveZ(place)), head = engine.actor('c_hero', p[0], z + 2.4, Math.PI);
      game.player = head; head.hidden = true; head.root.visible = false;
      tag.textContent = title; tag.classList.add('on');
      // 外国の人が出てくる前に、なぜ広州にいるのかを見せる
      if (place === 'factory') {
        show.cut([p[0] + 3, 3.2, p[1] + 11], [p[0], 1.6, p[1] - 4]);
        await show.cause('なぜ、イギリスの人が広州にいるのか', [['', chain(['イギリスの人は、清のお茶を買いに来た', '清は、欧米の船を広州にしか入れない', '商人は、川沿いの「商館」に泊まって商う', 'お茶の代金を取り戻すため、アヘンも持ちこむ'], { last: '清はアヘンを禁じた。ここでぶつかる', tone: 'changed' })]], '大きな流れだけを並べた図');
      }
      const made = list.map(([id], i) => engine.actor(C.people[id].model, p[0] + (i - (list.length - 1) / 2) * 1.9, z - 1.6, 0));
      for (let i = 0; i < list.length; i++) {
        const [id, words, about, to] = list[i], a = made[i];
        quiet(); show.cut([a.pos.x + .5, 1.75, a.pos.z + 3.6], [a.pos.x, 1.05, a.pos.z + .9]);
        await show.walk(a, a.pos.x, z, { speed: 1.5, yaw: 0 });
        show.close(a, head, { turn: .3 }); a.play('talk');
        show.card(cardOf(id)); C.ctx(about); await line(C.people[id].name, words, to); C.ctx('');
        show.hideCard(); a.play('idle');
      }
    }
    tag.classList.remove('on'); quiet(); C.ctx('');
    await show.chapter('顔と関係は、手帳で見られる', '人物図鑑、関係図、背景の図', 2.6);
  });
  $('#chaptag').classList.remove('on'); C.ctx('');
  C.wantNext = false;
}
