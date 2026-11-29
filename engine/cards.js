export const SUITS = ["♠", "♥", "♣", "♦"];
export const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
export const RANK_BASE = {
  "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7,
  "8": 8, "9": 9, "10": 10, "J": 11, "Q": 12, "K": 13, "A": 14
};
export const BASE_TO_RANK = Object.fromEntries(
  Object.entries(RANK_BASE).map(([k, v]) => [v, k])
);

export const STRAIGHT_SEQS = [
  [14, 2, 3, 4, 5],
  ...Array.from({ length: 9 }, (_, i) => [i + 2, i + 3, i + 4, i + 5, i + 6])
];

export const TUBE_SEQS = [
  [14, 2, 3],
  ...Array.from({ length: 11 }, (_, i) => [i + 2, i + 3, i + 4])
];

export const PLATE_SEQS = [
  [14, 2],
  ...Array.from({ length: 12 }, (_, i) => [i + 2, i + 3])
];

/** 构建标准两副 108 张扑克牌。 */
export function buildDeck108() {
  const deck = [];
  for (let d = 0; d < 2; d++) {
    deck.push("大王", "小王");
    for (const s of SUITS) {
      for (const r of RANKS) deck.push(s + r);
    }
  }
  return deck;
}

/** Fisher-Yates 无偏洗牌。 */
export function shuffleArr(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * 解析单张牌面：严格区分点数顺序 base（用于顺子/连对/钢板）
 * 与牌力大小 power（级牌=15，小王=16，大王=17）。
 */
export function parseCard(token, levelRank) {
  const clean = String(token || "").trim();
  if (clean === "大王") return { token: clean, suit: "J", rankStr: "大王", base: 17, power: 17, isWild: false };
  if (clean === "小王") return { token: clean, suit: "j", rankStr: "小王", base: 16, power: 16, isWild: false };
  const suit = clean.slice(0, 1);
  const rankStr = clean.slice(1);
  const base = RANK_BASE[rankStr];
  const power = base === levelRank ? 15 : base;
  const isWild = suit === "♥" && base === levelRank;
  return { token: clean, suit, rankStr, base, power, isWild };
}

/** 按点数（power 降序）或按花色排序手牌。 */
export function sortCards(cards, levelRank, sortBy = "rank") {
  const suitOrder = { "♥": 4, "♠": 3, "♦": 2, "♣": 1, "J": 6, "j": 5 };
  return [...cards].sort((a, b) => {
    const ca = parseCard(a, levelRank);
    const cb = parseCard(b, levelRank);
    if (sortBy === "suit") {
      if (ca.base >= 16 || cb.base >= 16) return cb.power - ca.power;
      if (ca.isWild !== cb.isWild) return ca.isWild ? -1 : 1;
      if (suitOrder[cb.suit] !== suitOrder[ca.suit]) return suitOrder[cb.suit] - suitOrder[ca.suit];
      return cb.base - ca.base;
    }
    if (cb.power !== ca.power) return cb.power - ca.power;
    if (ca.isWild !== cb.isWild) return ca.isWild ? -1 : 1;
    return suitOrder[cb.suit] - suitOrder[ca.suit];
  });
}
