/**
 * 1675 London — Macro Statistics Engine (SPEC.md Chapter 3)
 *
 * State variables (0..100):
 *   V: Information Velocity (初期値 55)
 *   R: Rumor/Disinformation Pollution (初期値 25)
 *   P: Living Prices (初期値 35)
 *   D: Royal Discontent (初期値 30)
 *   A: Palace Alert / Surveillance (初期値 40)
 */

export const INITIAL_STATS = Object.freeze({
  V: 55,
  R: 25,
  P: 35,
  D: 30,
  A: 40,
});

const K = 0.18;
const DAMP = 0.15;

export function clamp0100(val) {
  return Math.max(0, Math.min(100, val));
}

export function getBand(val) {
  if (val < 38) return 'low';
  if (val < 65) return 'mid';
  return 'high';
}

export class MacroStatsEngine {
  constructor(initial = INITIAL_STATS) {
    this.stats = {
      V: clamp0100(initial.V ?? INITIAL_STATS.V),
      R: clamp0100(initial.R ?? INITIAL_STATS.R),
      P: clamp0100(initial.P ?? INITIAL_STATS.P),
      D: clamp0100(initial.D ?? INITIAL_STATS.D),
      A: clamp0100(initial.A ?? INITIAL_STATS.A),
    };
    this.stepCount = 0;
    this.listeners = new Set();
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit() {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) fn(snap);
  }

  getSnapshot() {
    return {
      ...this.stats,
      stepCount: this.stepCount,
      bands: {
        V: getBand(this.stats.V),
        R: getBand(this.stats.R),
        P: getBand(this.stats.P),
        D: getBand(this.stats.D),
        A: getBand(this.stats.A),
      },
      tensionBand: this.getTensionBand(),
    };
  }

  getTensionBand() {
    const peak = Math.max(this.stats.R, this.stats.D, this.stats.A);
    if (peak >= 65) return 'high';
    if (peak >= 42) return 'mid';
    return 'low';
  }

  setStats(partial) {
    for (const key of ['V', 'R', 'P', 'D', 'A']) {
      if (typeof partial[key] === 'number' && !Number.isNaN(partial[key])) {
        this.stats[key] = clamp0100(partial[key]);
      }
    }
    this._emit();
    return this.getSnapshot();
  }

  applyPreset(presetName) {
    if (presetName === 'low') {
      return this.setStats({ V: 34, R: 18, P: 26, D: 22, A: 28 });
    }
    if (presetName === 'mid') {
      return this.setStats({ V: 58, R: 46, P: 48, D: 45, A: 50 });
    }
    if (presetName === 'high') {
      return this.setStats({ V: 74, R: 72, P: 68, D: 76, A: 80 });
    }
    return this.setStats(INITIAL_STATS);
  }

  /**
   * Compute one step delta using the exact SPEC Chapter 3 equations.
   * Optional interventions { IV, IR, IP, ID, IA } default to 0.
   */
  step(interventions = {}, dtScale = 1.0) {
    const { V, R, P, D, A } = this.stats;
    const IV = interventions.IV ?? 0;
    const IR = interventions.IR ?? 0;
    const IP = interventions.IP ?? 0;
    const ID = interventions.ID ?? 0;
    const IA = interventions.IA ?? 0;

    const dV = K * 0.25 * R * (1 - V / 100) - 0.20 * Math.max(0, A - 60) - DAMP * (V - 55) + IV;
    const dR = K * (0.80 * V + 0.65 * R) * (1 - R / 100) - DAMP * 0.50 * (R - 20) + IR;
    const dP = K * (0.75 * R + 0.80 * Math.max(0, 45 - V)) * (1 - P / 100) - DAMP * 0.60 * (P - 35) + IP;
    const dD = K * (0.55 * R + 0.55 * P) * (1 - D / 100) - DAMP * 0.50 * (D - 25) + ID;
    const dA = K * (0.85 * D + 0.50 * R) * (1 - A / 100) - DAMP * 0.40 * (A - 35) + IA;

    this.stats.V = clamp0100(V + dV * dtScale);
    this.stats.R = clamp0100(R + dR * dtScale);
    this.stats.P = clamp0100(P + dP * dtScale);
    this.stats.D = clamp0100(D + dD * dtScale);
    this.stats.A = clamp0100(A + dA * dtScale);
    this.stepCount += 1;

    this._emit();
    return this.getSnapshot();
  }

  /**
   * Plain-language Notice Board sheets (varies cleanly by low / mid / high band).
   */
  getNoticeContent() {
    const alertBand = getBand(this.stats.A);
    const rumorBand = getBand(this.stats.R);
    const priceBand = getBand(this.stats.P);
    const disBand = getBand(this.stats.D);

    let royalTitle = '国王陛下より布告（1675年12月）';
    let royalLines = [];
    if (alertBand === 'low') {
      royalLines = [
        '近頃、市中のコーヒーハウスにて根拠なき風聞が語られておる。',
        '各店は営業を慎み、波止場の商取引を妨げる噂を戒めるよう命ず。',
        '王室は穏健なる商議を見守るものである。',
      ];
    } else if (alertBand === 'mid') {
      royalLines = [
        'コーヒーハウスに集う者どもの間で王政と国益を損なう風説が絶えぬ。',
        '枢密院は全コーヒーハウスの営業許可見直しと閉鎖案の審議に入った。',
        '不穏なる貼り紙・偽の相場流布を行う者は厳しく取り調べる。',
      ];
    } else {
      royalLines = [
        '【厳命】市中の騒擾と虚偽の流言により治安は限界に達した。',
        '王宮は近衛衛兵を増派し、不穏な集会を即刻摘発する。',
        'コーヒーハウス閉鎖令の布告は目前——違反者は直ちに拘束せよ。',
      ];
    }

    let flyerTitle = '【街角のビラ】';
    let flyerLines = [];
    if (rumorBand === 'low' && priceBand === 'low') {
      flyerLines = [
        '東インド船の積荷は無事入港。茶葉と珈琲の値は平穏なり。',
        '今朝波止場で小さな言い争いはあったが、商いは続いている。',
      ];
    } else if (rumorBand === 'high' || disBand === 'high') {
      flyerLines = [
        '誰が偽相場で小商人を破産させたのか！黒幕は店奥の常連か、',
        'それとも宮殿の取り巻きか。パンの値も跳ね上がり、街は怒りに満ちている！',
      ];
    } else {
      flyerLines = [
        '今朝、波止場で「東インド船沈没」の偽相場が流れ、荷役夫が騒いだ。',
        '印刷所の号外は真実か、それとも部数稼ぎの作り話か？',
      ];
    }

    return {
      band: this.getTensionBand(),
      alertBand,
      rumorBand,
      royalTitle,
      royalLines,
      flyerTitle,
      flyerLines,
    };
  }

  /**
   * Ambient citizen rumors switched by low/mid/high stat bands.
   */
  getRumorPool() {
    const rumorBand = getBand(this.stats.R);
    const priceBand = getBand(this.stats.P);
    const alertBand = getBand(this.stats.A);
    const disBand = getBand(this.stats.D);

    const pool = [];
    if (rumorBand === 'low') {
      pool.push('「珈琲一杯で船便の噂が聞ける。ありがたい店だよ」');
      pool.push('「今朝の波止場の騒ぎも、すぐ落ち着いたそうだな」');
    } else if (rumorBand === 'mid') {
      pool.push('「今朝の偽相場、誰かが意図的に流したって話だぞ…」');
      pool.push('「号外が出たらしいが、発行者の話はどこまで本当やら」');
    } else {
      pool.push('「また怪しい陰謀話が広まってる！印刷所の前も騒がしいぞ」');
      pool.push('「嘘か誠か分からん噂ばかりで、商売どころじゃない！」');
    }

    if (priceBand === 'high') {
      pool.push('「パンがまた値上がりだ。家族を養うのも一苦労だよ」');
    } else if (priceBand === 'mid') {
      pool.push('「小麦の値がじわじわ上がってきている気がするな」');
    }

    if (alertBand === 'high' || disBand === 'high') {
      pool.push('「…静かにしろ、王宮の目がある。誰が見ているか分からん」');
      pool.push('「店の外にも衛兵の影が増えた。長く居座らん方がいい」');
    } else if (disBand === 'mid') {
      pool.push('「本当に店を閉める気か？商売の連絡網が切れたらどうする」');
    }

    return pool;
  }

  /**
   * Citizen avoidance level when D or A is elevated.
   */
  getAvoidanceConfig() {
    const highAlert = this.stats.A >= 65 || this.stats.D >= 65;
    const midAlert = this.stats.A >= 48 || this.stats.D >= 48;
    if (highAlert) {
      return { level: 'high', avoidRadius: 4.8, speedBoost: 1.35, hush: true };
    }
    if (midAlert) {
      return { level: 'mid', avoidRadius: 2.6, speedBoost: 1.1, hush: false };
    }
    return { level: 'low', avoidRadius: 1.2, speedBoost: 1.0, hush: false };
  }

  /**
   * Margin prose for the notebook (never shows raw stat variable names or numbers).
   */
  getNotebookMarginProse() {
    const t = this.getTensionBand();
    if (t === 'low') {
      return '街の空気：人々は普段どおり珈琲店と広場を行き交っているが、朝の波止場の騒ぎが小さな火種を残している。';
    }
    if (t === 'mid') {
      return '街の空気：偽相場と閉鎖令の噂が広場に広がり、人々の足取りが落ち着かない。張り紙の前にも人だかりができ始めた。';
    }
    return '街の空気：過激な風聞と取り締まりへの警戒が街を覆っている。市民は互いの視線を避け、広場の空気は張り詰めている。';
  }
}
