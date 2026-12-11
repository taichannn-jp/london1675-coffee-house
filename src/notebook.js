/**
 * 1675 London — Investigation Notebook (Facts, Glowing Causal Pairs, Manual Connection)
 */

export const FACT_CATALOG = {
  fact_proclamation: {
    id: 'fact_proclamation',
    title: '王室布告の張り紙',
    source: '広場の掲示板',
    summary: '王宮は「根拠なき風聞と騒擾」を理由に、コーヒーハウスの規制・閉鎖を審議している。',
    pos: { x: 18, y: 20 },
  },
  fact_broadsheet: {
    id: 'fact_broadsheet',
    title: '街角の匿名ビラ',
    source: '広場の掲示板',
    summary: '今朝波止場を荒らした「偽相場」の黒幕と、煽情的な号外を刷る発行者の思惑が街で囁かれている。',
    pos: { x: 64, y: 20 },
  },
  fact_merchant_fear: {
    id: 'fact_merchant_fear',
    title: '商人の焦りと本音',
    source: '店内・隣席の立ち聞き',
    summary: '商人は「閉鎖されればオランダとの貿易競争に負ける」と語る一方、今朝の偽相場に仲間が絡む話題になると口を濁した。',
    pos: { x: 18, y: 60 },
  },
  fact_publisher_rumor: {
    id: 'fact_publisher_rumor',
    title: '偽相場の出所と号外',
    source: '店内・隣席の立ち聞き',
    summary: '発行者は言論の自由を掲げつつ、「今朝の偽相場は昨晩この店の奥から流れた」と囁き、さらに部数稼ぎの号外を狙っている。',
    pos: { x: 64, y: 60 },
  },
  fact_counter_bankrupt: {
    id: 'fact_counter_bankrupt',
    title: '波止場の破産と裏の勝者',
    source: 'カウンター客の立ち聞き',
    summary: '偽相場のせいで小さな仲買商が破産に追い込まれる一方、競争相手を蹴落として得をした有力商人がいるらしい。',
    pos: { x: 41, y: 82 },
  },
};

export const CAUSAL_LINKS = [
  {
    id: 'link_coffeehouse_double_face',
    pair: ['fact_merchant_fear', 'fact_publisher_rumor'],
    title: '貿易網の陰で流れた偽相場',
    insight:
      '商人が「自由な貿易の情報網」として守りたいコーヒーハウスは、同時に昨晩の偽相場が流れた現場でもあった。表向きの大義の陰で、仲間内の不正がかばわれている。',
  },
  {
    id: 'link_proclamation_vs_rumor',
    pair: ['fact_proclamation', 'fact_broadsheet'],
    title: '閉鎖の口実と扇動の連鎖',
    insight:
      '王室は街の混乱を理由に閉鎖を迫るが、その混乱自体が偽相場の操作と発行者の煽動によって増幅されている。単純な「自由か秩序か」ではない構図が見えてきた。',
  },
  {
    id: 'link_merchant_bankruptcy',
    pair: ['fact_merchant_fear', 'fact_counter_bankrupt'],
    title: '競争相手を潰した偽相場',
    insight:
      '小商人が破産し大商人が得をしたという波止場の証言と、商人の歯切れの悪さが一致する。自由な商議の場の裏で、情報の独占による蹴落としが起きていた。',
  },
];

export class NotebookSystem {
  constructor({ sound, statsEngine, onStateChange }) {
    this.sound = sound;
    this.statsEngine = statsEngine;
    this.onStateChange = onStateChange;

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
      if (summary.phase1Complete) {
        this.goalBannerEl.textContent =
          '十分な手がかりと因果がつながった（1675年ロンドンの調査をこのまま続けることもできる）';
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

          card.style.left = `${fact.pos.x}%`;
          card.style.top = `${fact.pos.y}%`;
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

    // Draw SVG lines between connected cards
    if (this.svgEl) {
      this.svgEl.innerHTML = '';
      for (const linkId of this.connectedIds) {
        const link = CAUSAL_LINKS.find((l) => l.id === linkId);
        if (!link) continue;
        const a = FACT_CATALOG[link.pair[0]];
        const b = FACT_CATALOG[link.pair[1]];
        if (!a || !b) continue;
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', `${a.pos.x + 11}%`);
        line.setAttribute('y1', `${a.pos.y + 8}%`);
        line.setAttribute('x2', `${b.pos.x + 11}%`);
        line.setAttribute('y2', `${b.pos.y + 8}%`);
        line.setAttribute('stroke', '#8c2d19');
        line.setAttribute('stroke-width', '3');
        line.setAttribute('stroke-dasharray', '6 3');
        this.svgEl.appendChild(line);
      }
    }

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
