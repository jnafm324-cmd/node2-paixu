import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../engine.js';
import { EXPANSION_JOKERS, HAND_BALANCE, SCORE_LIMIT } from '../paixu2.js';
import { applyAction, clientState } from '../backend/game.js';

const owned = (...names) => names.map(name => {
  const info = E.JOKERS.find(card => card.name === name || card.id === name);
  assert.ok(info, name);
  return { id: info.id, value: 0 };
});
const card = (state, id) => state.deck.find(card => card.id === id);
const load = (state, ids) => ids.map(id => card(state, id));
const classic = seed => E.newRun(seed, undefined, 'medium');
const shop = state => { state.phase = 'shop'; state.money = 50; E.createShop(state); return state; };

test('classic and quick have 100 distinct original expansion jokers, with six-seat still restricted', () => {
  assert.equal(EXPANSION_JOKERS.length, 100);
  for (const property of ['id', 'name', 'desc', 'art']) {
    assert.equal(new Set(EXPANSION_JOKERS.map(j => j[property])).size, 100);
  }
  assert.deepEqual(['普通', '非凡', '稀有', '传说'].map(rarity =>
    EXPANSION_JOKERS.filter(j => j.rarity === rarity).length), [30, 30, 28, 12]);
  for (const mode of ['classic', 'quick']) assert.equal(E.jokerPool(E.newRun('POOL', undefined, 'medium', mode)).length, 126);
  assert.equal(E.jokerPool(E.newRun('POOL', undefined, 'medium', 'six-seat')).length, 33);
});

test('additive multipliers, prerequisites, copy order and adjacent copy cards have bounded resolution', () => {
  const state = classic('JOKERS'), cards = load(state, ['S13', 'H13']);
  state.jokers = owned('成双印铺', '镜面译员', '双铆轴', '长夜投影师');
  const score = E.scoreHand(state, cards);
  assert.equal(score.total, Math.floor(34 * (11 * 1.9 * 1.9 + 9)));
  assert.ok(score.events.some(event => event.jokerIndex === 1 && event.label === '镜面译员 → 双铆轴'));
  state.jokers.reverse();
  assert.ok(E.scoreHand(state, cards).total < score.total);
  state.jokers = owned('镜面译员', '反照导播', '长夜投影师');
  assert.equal(E.scoreHand(state, cards).events.length, 3);
  state.jokers = owned('镜面译员', '标价修订员');
  assert.equal(E.scoreHand(state, cards).total, 68);
});

test('prism, held steel, vault, mirror, echo, flair and per-card combos resolve in phase order', () => {
  const state = classic('MATERIALS');
  const cards = load(state, ['S13', 'S11', 'S9', 'S7', 'H4']);
  [cards[0].enhancement, cards[1].enhancement, cards[2].enhancement, cards[3].enhancement, cards[4].enhancement] =
    ['vault', 'mirror', 'echo', 'flare', 'prism'];
  card(state, 'D6').enhancement = 'steel';
  state.hand = [...cards.map(c => c.id), 'D6'];
  state.levels.flush = 4;
  state.jokers = owned('刮砂天平', '蓄声垫片', '回授匠', '铆星熔炉', '浮光总谱');
  const score = E.scoreHand(state, cards);
  assert.equal(score.id, 'flush');
  assert.equal(score.chips, 341);
  assert.equal(score.events.filter(event => event.label === '刮砂天平').length, 3);
  assert.ok(score.events.some(event => event.label === '摹光' && event.text === '复制砂金嵌片'));
  assert.ok(score.events.some(event => event.label === '星火镀层' && event.text === '+12 倍率'));
  assert.ok(score.events.some(event => event.label === '静钢' && event.cardId === 'D6'));
  assert.ok(score.events.some(event => event.label === '铆星熔炉'));
  state.ante = 1; state.blindIndex = 2;
  card(state, 'D6').suit = 'C';
  assert.ok(!E.scoreHand(state, cards).events.some(event => event.label === '静钢'));
  cards[4].suit = 'C';
  assert.notEqual(E.scoreHand(state, cards).id, 'flush');
});

test('lucky is resolved only when played and mirrors of echo stay finite', () => {
  const state = classic('CHANCE');
  const cards = load(state, ['H13','D13','S13']);
  cards[0].enhancement = 'lucky';
  cards[1].enhancement = cards[2].enhancement = 'mirror';
  state.jokers = owned('羽签旁注','好运转辙机');
  const before = state.rng;
  assert.equal(E.scoreHand(state, cards).hasChance, true);
  assert.equal(state.rng, before);
  state.serverEntropy = [.8, .9, .1];
  const result = E.scoreHand(state, cards, { resolveChance: true });
  assert.equal(result.events.filter(event => event.label === '羽签旁注').length, 1);
  assert.equal(result.events.filter(event => event.text === '本次未中奖').length, 2);
  assert.equal(state.serverEntropy.length, 0);
  cards[0].enhancement = 'echo';
  const echo = E.scoreHand(state, cards);
  assert.equal(echo.events.filter(event => event.text === '追加一次计分触发').length, 3);
});

test('planet tiers, upgrade records, money, targeting and all four pack purchases work', () => {
  const state = shop(classic('PACKS'));
  state.jokers = owned('标价修订员', '验票口', '仓库会员', '裂隙采购员');
  state.ante = 3;
  E.createShop(state);
  assert.equal(state.shop.items.length, 5);
  assert.ok(['稀有', '传说'].includes(E.itemInfo(state.shop.items[4], state).rarity));
  assert.equal(new Set(state.shop.items.filter(offer => offer.type === 'joker').map(offer => offer.id)).size, 3);
  const planet = state.shop.items[2];
  const info = E.itemInfo(planet, state);
  assert.equal(info.price, 2);
  assert.match(info.desc, /1 → 2 级/);
  assert.equal(E.buyItem(state, 2), null);
  assert.notEqual(E.buyItem(state, 2), null);
  assert.equal(state.money, 48);
  for (const [index, [id, [chips, mult, chipStep, multStep]]] of Object.entries(HAND_BALANCE).entries()) {
    assert.equal(E.setPlanetFocus(state, index), true);
    const level = E.handLevel(state, id);
    assert.deepEqual(E.handBase(state, id), { chips: chips + (level - 1) * chipStep, mult: mult + (level - 1) * multStep });
    assert.equal(E.upgradePlanet(state, id), true);
    assert.deepEqual(E.handBase(state, id), { chips: chips + level * chipStep, mult: mult + level * multStep });
  }
  assert.equal(E.packPrice(state, 'planet'), 4);
  assert.ok(E.buyBooster(state, 'planet'));
  assert.equal(state.shop.pack[0], 'straightFlush');
  assert.equal(E.nextBlind(state), false);
  assert.ok(E.chooseBooster(state, 0));
  assert.equal(state.levelHistory.at(-1).id, 'straightFlush');
  assert.ok(E.buyBooster(state, 'special'));
  assert.ok(E.chooseBooster(state, 0));
  assert.ok(E.buyBooster(state, 'enhancement'));
  assert.ok(E.chooseBooster(state, 0));
  assert.equal(state.consumables.length, 2);
  assert.ok(E.buyBooster(state, 'joker'));
  assert.ok(E.chooseBooster(state, 0));
  assert.equal(state.jokers.length, 5);
  assert.equal(E.rerollPrice(state), 3);
  assert.ok(E.reroll(state));
  assert.equal(E.rerollPrice(state), 6);
  for (const kind of Object.keys(E.PACKS)) assert.equal(E.packAvailable(state, kind), false);
  assert.ok(E.nextBlind(state));
  assert.ok(E.startBlind(state));
  const consumable = E.CONSUMABLES.find(item => item.id === state.consumables[1]);
  state.selected = [state.hand[0], state.hand[1]];
  assert.equal(E.useTarot(state, 1), null);
  assert.ok(state.selected.every(id => card(state, id).enhancement === consumable.enhancement));
});

test('growth is permanent, copied growth never increments twice, and accumulated scores saturate safely', () => {
  const state = classic('GROWTH');
  assert.ok(E.startBlind(state));
  state.jokers = owned('镜面译员', '折页编目员', '盲岸路碑', '坛底铜币');
  state.hand = ['S13','H13'];
  state.selected = [...state.hand];
  state.score = E.targetFor(state);
  assert.ok(E.playHand(state).events.some(event => event.text.includes('永久成长')));
  assert.deepEqual(state.jokers.map(j => j.value), [0,3,14,0]);
  assert.equal(E.payout(state).effects[0].value, 2);
  assert.ok(E.cashOut(state));
  assert.ok(E.nextBlind(state));
  assert.ok(E.startBlind(state));
  assert.ok(E.scoreHand(state, load(state, ['S13','H13'])).events.some(event => event.label === '镜面译员 → 折页编目员'));

  state.ante = 1000000;
  state.levels.straightFlush = E.LEVEL_LIMIT;
  state.jokers = Array.from({length: 5}, () => owned('好运转辙机')[0]);
  state.hand = ['S13','S12','S11','S10','S9'];
  for (const id of state.hand) card(state, id).enhancement = 'lucky';
  state.serverEntropy = Array(5).fill(0);
  const high = E.scoreHand(state, load(state, state.hand), { resolveChance: true });
  assert.ok(Number.isSafeInteger(high.total) && high.total > 1e12);
  assert.equal(E.targetFor(state), SCORE_LIMIT);
  state.totalScore = SCORE_LIMIT - 1; state.score = SCORE_LIMIT - 1;
  state.serverEntropy = Array(5).fill(0);
  state.selected = [...state.hand];
  E.playHand(state);
  assert.equal(state.score, SCORE_LIMIT);
  assert.equal(state.totalScore, SCORE_LIMIT);
  assert.equal(JSON.stringify(state).includes('Infinity'), false);
});

test('v1 open joker pack and existing effects migrate, and ranked actions persist expansion packs', () => {
  const old = E.newRun('MIGRATE', undefined, 'medium', 'classic', { legacy: true });
  old.levels.pair = 3; old.deck[0].enhancement = 'bonus'; old.jokers = [{ id: 'green', value: 6 }];
  shop(old);
  E.buyBooster(old);
  const saved = JSON.parse(JSON.stringify(old));
  const upgraded = E.migrateLocalRun(saved);
  assert.equal(upgraded.version, 2);
  assert.deepEqual(upgraded.shop.pack, old.shop.pack);
  assert.equal(upgraded.deck[0].enhancement, 'bonus');
  assert.equal(upgraded.jokers[0].value, 6);
  assert.equal(upgraded.levels.pair, 3);
  assert.equal(E.targetFor(upgraded), E.targetFor(old));
  assert.ok(E.chooseBooster(upgraded, 0));
  assert.deepEqual(E.migrateLocalRun(JSON.parse(JSON.stringify(upgraded))), upgraded);

  const ranked = shop(classic('RANKED'));
  assert.throws(() => applyAction(ranked, { action: 'booster', kind: { toString: 3 } }), { status: 400 });
  assert.equal(ranked.money, 50);
  applyAction(ranked, { action: 'planet-focus', index: 8 });
  applyAction(ranked, { action: 'booster', kind: 'planet' });
  const resumed = JSON.parse(JSON.stringify(ranked));
  assert.equal(clientState(resumed).shop.pack[0], 'straightFlush');
  applyAction(resumed, { action: 'pack-pick', index: 0 });
  assert.equal(resumed.levels.straightFlush, 2);
  assert.throws(() => applyAction(resumed, { action: 'booster', kind: 'planet' }));
  assert.equal(resumed.levels.straightFlush, 2);
});
