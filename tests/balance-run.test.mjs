import assert from 'node:assert/strict';
import test from 'node:test';
import * as E from '../engine.js';

const byId = new Map(E.JOKERS.map(joker => [joker.id, joker]));
const combinations = (cards, start = 0, chosen = []) => {
  const hands = chosen.length ? [chosen] : [];
  if (chosen.length < 5) for (let i = start; i < cards.length; i++) {
    hands.push(...combinations(cards, i + 1, [...chosen, cards[i]]));
  }
  return hands;
};

function shopForPairs(state) {
  E.setPlanetFocus(state, 1);
  const material = ['echo', 'vault', 'flare', 'steel'];
  const interestFloor = 5;
  function rating(jokers) {
    // Estimate a pair build across an ordinary hand and its repeat within a blind.
    const model = { ...state, blindIndex: 0, jokers, hands: 3, discards: 2 };
    const trials = [['S13', 'H13'], ['C10', 'D10'], ['H7', 'S7'], ['C3', 'D3']];
    return trials.reduce((total, ids, i) => {
      model.roundPlayed = i % 2 ? ['pair'] : [];
      const cards = ids.map(id => model.deck.find(c => c.id === id));
      return total + E.scoreHand(model, cards).total;
    }, 0);
  }
  function arrange(jokers) {
    const order = joker => {
      const info = byId.get(joker.id);
      if (info.phase === 'copy') return 2;
      if (info.rarity === '普通') return 0;
      return 1;
    };
    return [...jokers].sort((a, b) => order(a) - order(b));
  }

  if (state.shop.items[2].id === 'pair') E.buyItem(state, 2);
  if (state.money >= 10 && E.buyBooster(state, 'planet')) E.chooseBooster(state, 0);

  for (const [index, item] of state.shop.items.entries()) {
    const info = byId.get(item.id);
    if (!info || state.money < info.price) continue;
    const candidate = { id: item.id, value: 0 };
    const current = rating(state.jokers);
    let sale = -1;
    let best = state.jokers.length < E.jokerSlots(state) ? rating(arrange([...state.jokers, candidate])) : current;
    if (state.jokers.length === E.jokerSlots(state)) for (const i of state.jokers.keys()) {
      const simulated = rating(arrange([...state.jokers.filter((_, index) => i !== index), candidate]));
      if (simulated > best * 1.05) { best = simulated; sale = i; }
    }
    if (best <= current || (state.jokers.length >= E.jokerSlots(state) && sale < 0)) continue;
    if (sale >= 0) E.sellJoker(state, sale);
    assert.equal(E.buyItem(state, index), null);
    state.jokers = arrange(state.jokers);
  }

  if (state.money >= 10 && state.shop.voucher === 'hand') E.buyVoucher(state);
  if (state.money >= interestFloor && state.consumables.length < 2) {
    const item = state.shop.items[3];
    if (material.some(id => item.id === 'px-' + id)) E.buyItem(state, 3);
  }
}

function run(seed, construct, scenario) {
  let state = E.newRun(seed);
  scenario?.setup(state);
  while (state.phase !== 'lost' && state.phase !== 'victory') {
    assert.ok(E.startBlind(state));
    while (state.phase === 'playing') {
      const cards = state.hand.map(id => state.deck.find(c => c.id === id));
      if (construct) {
        const index = state.consumables.findIndex(id => id.startsWith('px-'));
        if (index >= 0) {
          state.selected = cards.filter(c => !c.enhancement && !E.isDebuffed(state, c)).sort((a,b) => b.rank-a.rank).slice(0,2).map(c => c.id);
          if (state.selected.length) assert.equal(E.useTarot(state, index), null);
        }
      }
      const goal = E.targetFor(state) - state.score;
      let best, bestScore = -1;
      for (const played of combinations(cards)) {
        if (E.playError(state, played)) continue;
        const result = E.scoreHand(state, played);
        if (result.total > bestScore || (result.total === bestScore && played.length > best.length)) {
          best = played; bestScore = result.total;
        }
      }
      if (state.discards && state.drawPile.length &&
          (bestScore < goal / state.hands || !best)) {
        const groups = Map.groupBy(cards, card => card.rank);
        const keep = scenario?.keep(cards) ?? [...groups.values()].sort((a, b) => b.length - a.length || b[0].rank - a[0].rank)[0];
        const discards = cards.filter(card => !keep.includes(card)).slice(0,5);
        if (discards.length) {
          state.selected = discards.map(card => card.id);
          assert.ok(E.discard(state));
          continue;
        }
      }
      assert.ok(best, '有足够的手牌满足盲注要求');
      state.selected = best.map(card => card.id);
      assert.equal(E.playHand(state).error, undefined);
    }
    if (state.phase === 'roundWon') {
      assert.ok(E.cashOut(state));
      if (state.phase === 'shop') {
        if (construct && !scenario) shopForPairs(state);
        state = E.migrateLocalRun(JSON.parse(JSON.stringify(state)));
        assert.ok(E.nextBlind(state));
      }
    }
  }
  return state;
}

test('seeded classic runs compare active construction with unmodified decks', t => {
  const seeds = ['WORKSHOP', 'ORBIT', 'COPPER', 'FERRY'];
  const plain = seeds.map(seed => run(seed, false));
  const built = seeds.map(seed => run(seed, true));
  t.diagnostic(seeds.map((seed, i) => `${seed}: plain ${plain[i].phase} at round ${plain[i].round}; built ${built[i].phase} at round ${built[i].round}; best hand ${built[i].bestHand}`).join('\n'));
  assert.ok(plain.every(state => state.phase === 'lost' && state.ante <= 3));
  assert.ok(built.some(state => state.phase === 'victory' && state.cleared === 24), JSON.stringify(built.map(state => [state.seed, state.round, state.bestHand])));
  assert.ok(built.some(state => state.bestHand > 100000));
});

function keepFlush(cards) {
  const groups = E.SUITS.map(({ id }) => cards.filter(card => card.suit === id || card.enhancement === 'prism'));
  return groups.sort((a, b) => b.length - a.length)[0];
}

function keepStraight(cards) {
  const sequences = Array.from({ length: 10 }, (_, i) => i + 1).map(low => {
    const ranks = Array.from({ length: 5 }, (_, i) => low + i === 1 ? 14 : low + i);
    return ranks.map(rank => cards.find(card => card.rank === rank)).filter(Boolean);
  });
  return sequences.sort((a, b) => b.length - a.length)[0];
}

const scenarios = [
  {
    name: '同花流', hand: 'flush', level: 15, keep: keepFlush,
    jokers: ['虹织底稿', '同色抄本', '潮汐平台', '远日指挥台', '极昼合议庭'],
    enhance(deck) {
      for (const card of deck.filter(card => card.rank === 2 || card.rank === 6)) card.enhancement = 'prism';
    },
    defining: '潮汐平台',
    example: ['S13', 'S11', 'S9', 'S7', 'H6'],
  },
  {
    name: '顺子流', hand: 'straight', level: 15, keep: keepStraight,
    jokers: ['坡道巡线员', '夜行校对员', '边界铁路', '远日指挥台', '极昼合议庭'],
    enhance(deck) {
      for (const card of deck.filter(card => card.suit === 'H' || card.suit === 'S')) card.enhancement = 'flare';
    },
    defining: '边界铁路',
    example: ['S14', 'H13', 'D12', 'S11', 'C10'],
  },
  {
    name: '复制流', hand: 'pair', level: 15,
    keep: cards => [...Map.groupBy(cards, card => card.rank).values()].sort((a,b) => b.length - a.length)[0],
    jokers: ['双铆轴', '反照导播', '成双印铺', '镜面译员', '远日指挥台'],
    enhance(deck) {
      for (const card of deck.filter(card => card.suit === 'D' || card.suit === 'H')) card.enhancement = 'echo';
    },
    defining: '镜面译员',
    example: ['S13','H13'],
  },
];

for (const scenario of scenarios) test(scenario.name + '在底注 6–8 的构筑对照', t => {
  function setup(state, synergy = true) {
    Object.assign(state, { ante: 6, round: 16, cleared: 15 });
    state.levels[scenario.hand] = scenario.level;
    scenario.enhance(state.deck);
    state.jokers = scenario.jokers.filter(name => synergy || name !== scenario.defining).map(name => ({ id: E.JOKERS.find(j => j.name === name).id }));
  }
  const sample = E.newRun('FLOW-SCORE');
  setup(sample);
  const cards = scenario.example.map(id => sample.deck.find(card => card.id === id));
  const full = E.scoreHand(sample, cards);
  assert.equal(full.id, scenario.hand);
  assert.ok(full.events.some(event => event.label.startsWith(scenario.defining)));
  setup(sample, false);
  assert.ok(full.total >= E.scoreHand(sample, cards).total * 1.8);
  const seeds = ['WORKSHOP', 'ORBIT', 'COPPER', 'FERRY'];
  const result = seeds.map(seed => run(seed, false, { setup, keep: scenario.keep }));
  t.diagnostic(result.map(state => `${state.seed}: ${state.phase} round ${state.round}, best hand ${state.bestHand}`).join('\n'));
  assert.ok(result.some(state => state.phase === 'victory' && state.cleared === 24));
  assert.ok(result.every(state => Number.isSafeInteger(state.totalScore)));
});
