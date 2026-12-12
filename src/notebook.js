/**
 * 1675 London — Investigation Notebook (Facts, Glowing Causal Pairs, Manual Connection)
 */

export const FACT_CATALOG = {
  fact_modern_missing: { id:'fact_modern_missing', title:'消えた日常', source:'現代の街', summary:'現代の街にはカフェも、自由にニュースを語り合う場所もない。人々は集まって考える場所を失っている。' },
  fact_false_rumor: { id:'fact_false_rumor', title:'波止場の偽相場', source:'テムズ川波止場', summary:'「東インド船が沈んだ」という噂で荷役夫が暴徒化しかけた。噂の出所は誰も知らない。' },
  fact_cargo_intact: { id:'fact_cargo_intact', title:'無事な積荷と船の記録', source:'波止場の積荷と記録板', summary:'茶葉の木箱は無傷で、船の記録にも沈没の知らせはない。噂と実態が食い違っている。' },
  fact_king_mission: { id:'fact_king_mission', title:'王からの特別調査', source:'チャールズ2世', summary:'閉鎖令の判断まで5日間。利害の絡む者たちを調べ、最終日に王へ直接進言する役目を任された。' },
  fact_proclamation: { id:'fact_proclamation', title:'王室布告の張り紙', source:'広場の掲示板', summary:'王宮は「根拠なき風聞と騒擾」を理由に、コーヒーハウスの規制・閉鎖を審議している。' },
  fact_broadsheet: { id:'fact_broadsheet', title:'街角の匿名ビラ', source:'広場の掲示板', summary:'今朝波止場を荒らした「偽相場」の黒幕と、煽情的な号外を刷る発行者の思惑が街で囁かれている。' },
  fact_merchant_fear: { id:'fact_merchant_fear', title:'商人の焦りと本音', source:'店内・隣席の立ち聞き', summary:'商人は「閉鎖されればオランダとの貿易競争に負ける」と語る一方、今朝の偽相場に仲間が絡む話題になると口を濁した。' },
  fact_publisher_rumor: { id:'fact_publisher_rumor', title:'偽相場の出所と号外', source:'店内・隣席の立ち聞き', summary:'発行者は言論の自由を掲げつつ、「今朝の偽相場は昨晩この店の奥から流れた」と囁き、さらに部数稼ぎの号外を狙っている。' },
  fact_counter_bankrupt: { id:'fact_counter_bankrupt', title:'波止場の破産と裏の勝者', source:'カウンター客の立ち聞き', summary:'偽相場のせいで小さな仲買商が破産に追い込まれる一方、競争相手を蹴落として得をした有力商人がいるらしい。' },
  fact_security_claim: { id:'fact_security_claim', title:'治安責任者の閉鎖論', source:'ホワイトホール宮殿', summary:'治安責任者は「集会が内戦の火種になる。父王の時代の過ちを繰り返すな」と即刻閉鎖を迫る。' },
  fact_wife_claim: { id:'fact_wife_claim', title:'妻の訴え', source:'酒場と長屋', summary:'妻は「夫がコーヒーハウスに入り浸り、家庭が壊れた。店を潰してほしい」と訴える。' },
  fact_publisher_funding: { id:'fact_publisher_funding', title:'路地裏の資金の受け渡し', source:'印刷所の路地裏', summary:'発行者は路地裏で、正体の知れない相手から多額の資金を受け取っていた。' },
  fact_ledger: { id:'fact_ledger', title:'帳簿と船員の証言', source:'波止場の帳簿', summary:'偽相場で値崩れした積荷を買い叩いたのは、有力商人の仲間だった。ライバル潰しの証拠が揃った。' },
  fact_husband_job: { id:'fact_husband_job', title:'夫の本当の来店理由', source:'夜のコーヒーハウス', summary:'夫は店で日雇いの仕事と借金の相談先を探していた。入り浸りではなく、生活を維持するための来店だった。' },
  fact_wife_bargain: { id:'fact_wife_bargain', title:'嘆願書の裏取引', source:'酒場での追及', summary:'妻は生活費の援助と引き換えに、閉鎖を求める嘆願書への署名を持ちかけられていた。' },
  fact_merchant_confession: { id:'fact_merchant_confession', title:'商人の告白', source:'商人への追及', summary:'商人は仲間の不正の隠蔽を認めた。店が消えればオランダに貿易で負けるという本音も漏らした。' },
  fact_arrest_list: { id:'fact_arrest_list', title:'逮捕リスト', source:'宮殿・執務室まわり', summary:'治安責任者は議会派有力者の逮捕リストを作っていた。閉鎖論の裏に権力拡大の狙いがある。' },
  fact_publisher_confront: { id:'fact_publisher_confront', title:'発行者の本音', source:'発行者への追及', summary:'発行者は部数と資金のため、根拠なきスキャンダルと陰謀論を煽っていたことを認めた。' },
  fact_king_fear: { id:'fact_king_fear', title:'王の恐れと財政', source:'王との中間報告', summary:'王は父王処刑の記憶から集会を恐れる一方、商人の税なしに財政が回らない現実も理解している。' },
  fact_strange_man: { id:'fact_strange_man', title:'見慣れない男', source:'波止場の荷役夫', summary:'偽相場を店で叫んでいたのは、誰も見たことのない男だった。荷役夫の怒りを、意図して暴動へ向けた者がいる。' },
  fact_false_letter: { id:'fact_false_letter', title:'偽の反乱密告書', source:'宮殿・執務室まわり', summary:'治安責任者のもとに届いた「議会派が店で反乱を企んでいる」という密告書。出所が不自然で、逮捕リストを正当化する材料になっていた。' },
  fact_interferer_route: { id:'fact_interferer_route', title:'扇動の資金ルート', source:'発行者への追及', summary:'発行者へ資金を渡した相手と、偽相場を叫んだ男と、偽密告書の送り主。手口が一致し、同一人物の工作とみられる。' },
  fact_hideout: { id:'fact_hideout', title:'干渉者の潜伏先', source:'最後の夜', summary:'印刷所の裏手の空き家から、扇動の原稿と資金の残り、時代に合わない道具が押収された。工作の強制力は断ち切られた。' },
  fact_crisis: { id:'fact_crisis', title:'街の衝突', source:'最後の夜', summary:'市民と衛兵が衝突寸前だった。噂と取り締まりが互いを煽り、街の空気は限界に近い。' },
};

export const CAUSAL_LINKS = [
  { id:'link_rumor_made', pair:['fact_false_rumor','fact_cargo_intact'], title:'作られた噂', insight:'船は沈んでいない。偽相場は事故ではなく、誰かが意図して流した噂だった。' },
  { id:'link_coffeehouse_double_face', pair:['fact_merchant_fear','fact_publisher_rumor'], title:'貿易網の陰で流れた偽相場', insight:'商人が守りたい情報網は、同時に昨晩の偽相場が流れた現場でもあった。大義の陰で仲間内の不正がかばわれている。' },
  { id:'link_proclamation_vs_rumor', pair:['fact_proclamation','fact_broadsheet'], title:'閉鎖の口実と扇動の連鎖', insight:'王室は混乱を理由に閉鎖を迫るが、その混乱自体が偽相場の操作と煽動で増幅されている。' },
  { id:'link_merchant_bankruptcy', pair:['fact_merchant_fear','fact_counter_bankrupt'], title:'競争相手を潰した偽相場', insight:'小商人が破産し大商人が得をしたという証言と、商人の歯切れの悪さが一致する。' },
  { id:'link_ledger_proof', pair:['fact_ledger','fact_counter_bankrupt'], title:'ライバル潰しの証拠', insight:'帳簿と証言が、破産の裏で得をした者の正体を裏付けた。商人を追及できる。' },
  { id:'link_funding_broadsheet', pair:['fact_publisher_funding','fact_broadsheet'], title:'煽動への資金', insight:'匿名ビラと号外の煽動には、裏で資金が流れていた。発行者を追及できる。' },
  { id:'link_funding_arrest', pair:['fact_publisher_funding','fact_arrest_list'], title:'資金と逮捕リスト', insight:'発行者への資金と、治安責任者の逮捕リスト。混乱を煽る側と取り締まる側が、互いの口実を作り合っている。' },
  { id:'link_husband_truth', pair:['fact_husband_job','fact_wife_claim'], title:'訴えと実態の食い違い', insight:'「入り浸って家庭が壊れた」という訴えと、仕事を探す夫の実態が食い違う。妻を追及できる。' },
  { id:'link_petition_plot', pair:['fact_wife_bargain','fact_security_claim'], title:'嘆願書の仕掛け', insight:'生活費と引き換えの嘆願書は、閉鎖論を後押しするために仕掛けられたものだった。' },
  { id:'link_security_ambition', pair:['fact_security_claim','fact_arrest_list'], title:'治安の名を借りた権力', insight:'「内戦防止」の主張の裏で、政敵の逮捕リストが用意されていた。' },
  { id:'link_strange_man_rumor', pair:['fact_strange_man','fact_false_rumor'], title:'暴動へ向けられた怒り', insight:'偽相場は偶然広がったのではない。見慣れない男が荷役夫の怒りを、王のいる波止場へ向けていた。' },
  { id:'link_funding_strange', pair:['fact_publisher_funding','fact_strange_man'], title:'同じ手口の工作', insight:'資金の受け渡しと偽相場の扇動。どちらも「街の対立に油を注ぐ」同じ手口だった。' },
  { id:'link_letter_arrest', pair:['fact_false_letter','fact_arrest_list'], title:'偽密告と逮捕の口実', insight:'偽の密告書が、逮捕リストを「内戦防止」の名で正当化していた。' },
  { id:'link_interferer_all', pair:['fact_interferer_route','fact_false_letter'], title:'干渉者の全体像', insight:'偽相場、資金、偽密告書。3つの工作は一人の干渉者によるものだった。だが止めても、人々の恐怖と欲は消えない。' },
  { id:'link_king_balance', pair:['fact_king_fear','fact_merchant_fear'], title:'王の板挟み', insight:'集会への恐怖と、商人の税への依存。王の判断は、恐怖と財政の板挟みの中で揺れている。' },
];

export class NotebookSystem {
  constructor({ sound, statsEngine, onStateChange, onConnect }) {
    this.sound = sound;
    this.statsEngine = statsEngine;
    this.onStateChange = onStateChange;
    this.onConnect = onConnect;

    this.collectedIds = [];
    this.connectedIds = [];
    this.selectedId = null;
    this.isOpen = false;

    this.panelEl = document.getElementById('notebook-panel');
    this.cardsEl = document.getElementById('notebook-cards');
    this.svgEl = document.getElementById('notebook-lines');
    this.insightsEl = document.getElementById('notebook-insights');
    this.marginEl = document.getElementById('notebook-margin');
    this.hintEl = document.getElementById('notebook-hint');
    this.badgeEl = document.getElementById('notebook-badge');
    this.goalBannerEl = document.getElementById('notebook-goal-banner');

    this._bindEvents();
    this.render();
  }

  _bindEvents() {
    const closeBtn = document.getElementById('notebook-close-btn');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => this.close());
    }
    const openBtn = document.getElementById('notebook-toggle-btn');
    if (openBtn) {
      openBtn.addEventListener('click', () => this.toggle());
    }
  }

  collectFact(factId) {
    if (!FACT_CATALOG[factId]) return false;
    if (this.collectedIds.includes(factId)) return false;
    this.collectedIds.push(factId);
    this.sound?.playRecord();
    this.render();
    this.onStateChange?.(this.getSummary());
    return true;
  }

  hasFact(factId) {
    return this.collectedIds.includes(factId);
  }

  getAvailableGlowPairs() {
    const pairs = [];
    for (const link of CAUSAL_LINKS) {
      if (this.connectedIds.includes(link.id)) continue;
      const [a, b] = link.pair;
      if (this.hasFact(a) && this.hasFact(b)) {
        pairs.push(link);
      }
    }
    return pairs;
  }

  isGlowingFact(factId) {
    return this.getAvailableGlowPairs().some((l) => l.pair.includes(factId));
  }

  selectFact(factId) {
    if (!this.hasFact(factId)) return { status: 'missing' };

    if (this.selectedId === null) {
      this.selectedId = factId;
      this.sound?.playPaper();
      this.render();
      return { status: 'selected', factId };
    }

    if (this.selectedId === factId) {
      this.selectedId = null;
      this.render();
      return { status: 'deselected' };
    }

    const firstId = this.selectedId;
    this.selectedId = null;

    const match = CAUSAL_LINKS.find(
      (l) =>
        !this.connectedIds.includes(l.id) &&
        ((l.pair[0] === firstId && l.pair[1] === factId) ||
          (l.pair[1] === firstId && l.pair[0] === factId))
    );

    if (match) {
      this.connectedIds.push(match.id);
      this.sound?.playConnect();
      this.render();
      this.onStateChange?.(this.getSummary());
      this.onConnect?.(match);
      return { status: 'connected', link: match };
    }

    // Wrong or already connected pair — gentle feedback, no penalty
    if (this.hintEl) {
      this.hintEl.textContent = 'この2つは直接のつながりが薄いようだ。金色に光る項目同士を結んでみよう。';
    }
    this.render();
    return { status: 'no_link' };
  }

  open() {
    this.isOpen = true;
    this.selectedId = null;
    this.sound?.playPaper();
    this.render();
    if (this.panelEl) this.panelEl.classList.add('open');
  }

  close() {
    this.isOpen = false;
    this.selectedId = null;
    if (this.panelEl) this.panelEl.classList.remove('open');
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  getSummary() {
    return {
      factCount: this.collectedIds.length,
      totalFacts: Object.keys(FACT_CATALOG).length,
      connectionCount: this.connectedIds.length,
      glowPairCount: this.getAvailableGlowPairs().length,
      phase1Complete: this.collectedIds.length >= 4 && this.connectedIds.length >= 1,
      persuasion: this.connectedIds.length >= 4 ? 'strong' : (this.connectedIds.length >= 2 ? 'medium' : 'weak'),
    };
  }

  render() {
    const summary = this.getSummary();
    if (this.badgeEl) {
      const glow = summary.glowPairCount > 0 ? '!' : '';
      this.badgeEl.textContent = `${summary.factCount}/${summary.totalFacts}${glow ? '・結べる!' : ''}`;
      this.badgeEl.classList.toggle('has-glow', summary.glowPairCount > 0);
    }

    if (this.marginEl && this.statsEngine) {
      this.marginEl.textContent = this.statsEngine.getNotebookMarginProse();
    }

    if (this.hintEl) {
      if (this.selectedId) {
        const title = FACT_CATALOG[this.selectedId]?.title ?? '';
        this.hintEl.textContent = `「${title}」を選択中 — 結びたいもう1枚の記録を選ぼう。`;
      } else if (summary.glowPairCount > 0) {
        this.hintEl.textContent = '金色に光る2つの記録を順に選ぶと、背後にあるつながりが浮かび上がる。';
      } else if (summary.factCount === 0) {
        this.hintEl.textContent = 'まだ記録はない。広場の張り紙や店内の会話に近づいて耳を傾けよう。';
      } else {
        this.hintEl.textContent = '集めた事実が増えると、関連し合う記録が金色に光り始める。';
      }
    }

    if (this.goalBannerEl) {
      if (summary.connectionCount >= 1) {
        this.goalBannerEl.textContent =
          '因果がつながってきた。結んだ線が多いほど、最終日の進言に説得力が増す。';
        this.goalBannerEl.style.display = 'block';
      } else {
        this.goalBannerEl.style.display = 'none';
      }
    }

    if (this.cardsEl) {
      this.cardsEl.innerHTML = '';
      if (this.collectedIds.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'notebook-empty';
        empty.textContent = '広場の張り紙を覗き込み、コーヒーハウス店内で隣席に座って話を聞くと、ここに記録が書き留められます。';
        this.cardsEl.appendChild(empty);
      } else {
        for (const id of this.collectedIds) {
          const fact = FACT_CATALOG[id];
          const card = document.createElement('button');
          card.type = 'button';
          card.className = 'fact-card';
          card.dataset.factId = id;
          if (this.selectedId === id) card.classList.add('selected');
          if (this.isGlowingFact(id)) card.classList.add('glowing');

          const isConnected = this.connectedIds.some((cid) =>
            CAUSAL_LINKS.find((l) => l.id === cid)?.pair.includes(id)
          );
          if (isConnected) card.classList.add('connected');

          card.innerHTML = `
            <div class="fact-source">${fact.source}</div>
            <div class="fact-title">${fact.title}</div>
            <div class="fact-body">${fact.summary}</div>
          `;
          card.addEventListener('click', () => this.selectFact(id));
          this.cardsEl.appendChild(card);
        }
      }
    }

    if (this.svgEl) this.svgEl.innerHTML = '';

    if (this.insightsEl) {
      this.insightsEl.innerHTML = '';
      for (const linkId of this.connectedIds) {
        const link = CAUSAL_LINKS.find((l) => l.id === linkId);
        if (!link) continue;
        const box = document.createElement('div');
        box.className = 'insight-card';
        box.innerHTML = `
          <div class="insight-title">因果の発見：${link.title}</div>
          <div class="insight-body">${link.insight}</div>
        `;
        this.insightsEl.appendChild(box);
      }
    }
  }
}
