// PAIXU 2.0 content. Each effect resolves in its declared scoring or lifecycle phase.
export const SCORE_LIMIT = Number.MAX_SAFE_INTEGER;
export const boundedScore = value => Number.isNaN(value) ? 0 : Math.max(0, Math.min(SCORE_LIMIT, value));
export const scoreProduct = (chips, mult) => Math.floor(boundedScore(chips * mult));
export const LEVEL_LIMIT = 999;

export const HAND_BALANCE = {
  high: [8, 1, 18, 2, '微光站'],
  pair: [14, 2, 22, 2, '双轨星'],
  twoPair: [23, 3, 27, 3, '镜湾星'],
  three: [34, 4, 32, 3, '三峰星'],
  straight: [38, 5, 36, 4, '巡线星'],
  flush: [42, 5, 35, 4, '潮纹星'],
  fullHouse: [49, 6, 39, 4, '环栖星'],
  four: [66, 8, 47, 5, '四棱星'],
  straightFlush: [108, 10, 58, 6, '虹脊星'],
};

export const ENHANCEMENTS = {
  bonus: { name: '奖励牌', badge: '+30', desc: '计分时 +30 筹码' },
  mult: { name: '倍率牌', badge: '+4×', desc: '计分时 +4 倍率' },
  steel: { name: '静钢', badge: '钢', desc: '留在手中且未失效时 ×1.35 倍率' },
  echo: { name: '回声刻纹', badge: '回', desc: '计分时额外触发一次' },
  vault: { name: '砂金嵌片', badge: '+45', desc: '每次计分触发 +45 筹码' },
  lucky: { name: '掷羽', badge: '运', desc: '每次触发有 1/3 概率 +12 倍率' },
  flare: { name: '星火镀层', badge: '+7×', desc: '每次触发 +7 倍率，牌型达到 4 级时改为 +12' },
  prism: { name: '虹纱', badge: '虹', desc: '判定同花时可适配任意花色，同时保留印刷花色' },
  mirror: { name: '摹光', badge: '摹', desc: '复制前一张有效计分牌的逐牌强化，回声最多额外触发一次' },
};
const enhancementKeys = ['steel', 'echo', 'vault', 'lucky', 'flare', 'prism', 'mirror'];
export const EFFECT_CARDS = enhancementKeys.map((id, index) => ({
  id: 'px-' + id, enhancement: id, name: ENHANCEMENTS[id].name,
  desc: '为选中的 1–2 张手牌覆写强化。' + ENHANCEMENTS[id].desc + '。',
  price: 4, art: 'observatory-' + (index + 100), color: '#9bbac4',
}));
export const PACKS = {
  joker: { name: '小丑补充包', limit: 'joker' },
  planet: { name: '星球航线包', price: 5 },
  special: { name: '异材样本包', price: 5, limit: 'tarot', ids: ['lucky', 'prism', 'mirror', 'echo'] },
  enhancement: { name: '工坊强化包', price: 5, limit: 'tarot', ids: ['steel', 'vault', 'flare', 'echo'] },
};

const C = n => ({ chips: n });
const M = n => ({ mult: n });
const X = n => ({ times: n });
const effectOn = (test, effect) => ctx => test(ctx) ? effect : null;
const type = (id, effect) => effectOn(c => c.hand.id === id, effect);
const perRank = (test, effect) => effectOn(c => test(c.card.rank), effect);
const perSuit = (suit, effect) => effectOn(c => c.card.suit === suit, effect);
const enhanced = (id, effect) => effectOn(c => c.enhancement === id, effect);
const count = (cards, test) => cards.filter(test).length;
const unique = (cards, key) => new Set(cards.map(c => c[key])).size;
const entries = [
  // 普通 · 30
  ['纸灰记账员','整手结算时 +38 筹码','hand',()=>C(38)],
  ['烛台检修员','每手结算时 +6 倍率','hand',()=>M(6)],
  ['空杯守夜人','只打出 1 张牌时 +64 筹码','hand',effectOn(c=>c.cards.length===1,C(64))],
  ['成双印铺','打出对子时 +9 倍率','hand',type('pair',M(9))],
  ['隔窗合唱','打出两对时 +54 筹码、+3 倍率','hand',type('twoPair',{chips:54,mult:3})],
  ['三脚灯架','打出三条且只出 3 张牌时 +16 倍率','hand',effectOn(c=>c.hand.id==='three'&&c.cards.length===3,M(16))],
  ['坡道巡线员','打出顺子时 +75 筹码','hand',type('straight',C(75))],
  ['同色抄本','打出同花时，每张有效计分牌 +2 倍率','hand',c=>c.hand.id==='flush'&&M(c.scoring.length*2)],
  ['榫卯小院','打出葫芦时 +85 筹码','hand',type('fullHouse',C(85))],
  ['四棱算盘','打出四条时 +18 倍率','hand',type('four',M(18))],
  ['心拍缝纫师','红桃每次计分 +15 筹码','card',perSuit('H',C(15))],
  ['黑帆测风员','黑桃人头牌每次计分 +7 倍率','card',effectOn(c=>c.card.suit==='S'&&c.face,M(7))],
  ['草籽温室','梅花 2–8 每次计分 +24 筹码','card',effectOn(c=>c.card.suit==='C'&&c.card.rank<=8,C(24))],
  ['棱镜收据','方片首次触发时 +4 倍率、+8 筹码','card',effectOn(c=>c.card.suit==='D'&&!c.trigger,{chips:8,mult:4})],
  ['低音风箱','2、3、4 每次计分 +5 倍率','card',perRank(r=>r<=4,M(5))],
  ['十格尺','每张计分的 10 提供 +35 筹码，重触发时生效','card',perRank(r=>r===10,C(35))],
  ['王冠砂模','K 每次计分 +30 筹码、+3 倍率','card',perRank(r=>r===13,{chips:30,mult:3})],
  ['末班署名','最后一张有效计分牌首次触发时 +6 倍率','card',effectOn(c=>c.card===c.scoring.at(-1)&&!c.trigger,M(6))],
  ['清漆工桌','无强化牌每次计分 +10 筹码','card',effectOn(c=>!c.card.enhancement,C(10))],
  ['余票箱','每次剩余出牌机会（含本次）+12 筹码','hand',c=>C(c.state.hands*12)],
  ['弃纸团','本盲注每弃牌 1 次 +3 倍率','hand',c=>M((c.state.blindDiscards||0)*3)],
  ['头班闸门','盲注第一手 +60 筹码','hand',effectOn(c=>!c.state.roundPlayed.length,C(60))],
  ['压哨签','剩最后一次出牌时 +12 倍率','hand',effectOn(c=>c.state.hands===1,M(12))],
  ['宽边信封','恰好打出 4 张时 +58 筹码','hand',effectOn(c=>c.cards.length===4,C(58))],
  ['旅费倒影','每持有 3 金币 +1 倍率，最多 +10','hand',c=>M(Math.min(10,Math.floor(c.state.money/3)))],
  ['空座铃','每个空余小丑席位 +12 筹码','hand',c=>C(c.empty*12)],
  ['墨迹拾荒者','每张打出但未组成牌型的牌 +3 倍率','hand',c=>M((c.cards.length-c.hand.scoring.length)*3)],
  ['铁柜钥匙','每张未失效的留手静钢 +22 筹码','hand',c=>C(count(c.held,k=>k.enhancement==='steel')*22)],
  ['坛底铜币','结算盲注时，若还剩至少 2 次出牌，额外获得 2 金币','payout',c=>c.state.hands>=2?2:0],
  ['星图学徒','打出至少 3 级的牌型时 +44 筹码','hand',effectOn(c=>c.level>=3,C(44))],

  // 非凡 · 30
  ['对照室','本盲注上一手是不同牌型时 ×1.8 倍率','hand',effectOn(c=>c.state.roundPlayed.length&&c.state.roundPlayed.at(-1)!==c.hand.id,X(1.8))],
  ['回廊翻板','本盲注已打过此牌型时 +9 倍率、×1.5 倍率','hand',effectOn(c=>c.state.roundPlayed.includes(c.hand.id),{mult:9,times:1.5})],
  ['低轨电梯','高牌达到 4 级时 ×2.1 倍率','hand',effectOn(c=>c.hand.id==='high'&&c.level>=4,X(2.1))],
  ['双铆轴','对子由不同印刷花色组成时 ×1.9 倍率','hand',effectOn(c=>c.hand.id==='pair'&&unique(c.scoring,'suit')===2,X(1.9))],
  ['四边协约','有效计分牌含四种印刷花色时 ×2.2 倍率','hand',effectOn(c=>unique(c.scoring,'suit')===4,X(2.2))],
  ['双岸缆索','有效计分牌恰有两种印刷花色且每种至少两张时 ×2.1 倍率','hand',effectOn(c=>unique(c.scoring,'suit')===2&&c.scoring.every(k=>count(c.scoring,a=>a.suit===k.suit)>=2),X(2.1))],
  ['裂纹石版','同一手中至少 3 张有效计分牌有强化时 ×2 倍率','hand',effectOn(c=>count(c.scoring,k=>k.enhancement)>=3,X(2))],
  ['锻床余温','每张留手静钢令此小丑 +5 倍率，最多 +20','hand',c=>M(Math.min(20,count(c.held,k=>k.enhancement==='steel')*5))],
  ['刮砂天平','砂金嵌片每次触发额外 +6 倍率','card',enhanced('vault',M(6))],
  ['羽签旁注','掷羽中奖时额外 +70 筹码','card',effectOn(c=>c.lucky,C(70))],
  ['望火线圈','星火镀层在 4 级及以上牌型中每次额外 +25 筹码','card',effectOn(c=>c.enhancement==='flare'&&c.level>=4,C(25))],
  ['虹织底稿','有效计分的虹纱牌每次 +32 筹码、+3 倍率','card',enhanced('prism',{chips:32,mult:3})],
  ['回授匠','每次计分牌额外触发时 +5 倍率','card',effectOn(c=>c.trigger,M(5))],
  ['复印墨盒','摹光复制到逐牌强化时 +13 倍率','card',effectOn(c=>c.card.enhancement==='mirror'&&c.enhancement,M(13))],
  ['路边止步牌','首次触发的有效计分 2 或 3，且为首张有效计分牌时额外触发 1 次','repeat',c=>c.card===c.scoring[0]&&c.card.rank<=3],
  ['蓄声垫片','每手首张有强化的有效计分牌额外触发 1 次','repeat',c=>c.card===c.scoring.find(k=>k.enhancement)],
  ['压力墨尺','前序效果已使筹码至少达到 180 时 +13 倍率','hand',effectOn(c=>c.chips>=180,M(13))],
  ['二级齿轮','前序效果已使倍率至少达到 20 时 ×1.65 倍率','hand',effectOn(c=>c.mult>=20,X(1.65))],
  ['留白展柜','结算时至少有 3 张未失效的无强化留手牌，+90 筹码','hand',effectOn(c=>count(c.held,k=>!k.enhancement)>=3,C(90))],
  ['夜行校对员','有效计分牌全部为 4–10 时 ×1.75 倍率','hand',effectOn(c=>c.scoring.length&&c.scoring.every(k=>k.rank>=4&&k.rank<=10),X(1.75))],
  ['接力火炬','打出牌型本局首次出现时 ×2.1 倍率','hand',effectOn(c=>!c.state.played[c.hand.id],X(2.1))],
  ['月结出纳','击败大盲注后额外获得 4 金币','payout',c=>c.state.blindIndex===1?4:0],
  ['节用账页','击败盲注时，每剩 1 次弃牌获得 1 金币，最多 3 枚','payout',c=>Math.min(3,c.state.discards)],
  ['标价修订员','常规商品每件减 1 金币，最低 1 金币','discount',()=>1],
  ['验票口','每家商店第一次刷新减 2 金币，最低 1 金币','reroll',()=>2],
  ['仓库会员','所有卡包减 1 金币，最低 1 金币','pack',()=>1],
  ['树轮刻针','每打出 5 张牌永久 +12 筹码，最高 +180','play',c=>c.cards.length===5,C,12,180],
  ['折页编目员','每次打出本局尚未用过的牌型永久 +3 倍率，最高 +27','play',c=>!c.state.played[c.hand.id],M,3,27],
  ['盲岸路碑','每击败一个盲注永久 +14 筹码，最高 +280','win',()=>true,C,14,280],
  ['满格零钱袋','以 0 次剩余出牌击败盲注时永久 +4 倍率，最高 +32','win',c=>c.state.hands===0,M,4,32],

  // 稀有 · 28
  ['镜面译员','复制右侧小丑的计分能力；遇到复制小丑时静默','copy','right'],
  ['反照导播','复制左侧小丑的计分能力；遇到复制小丑时静默','copy','left'],
  ['晨曦拨片','本盲注第一手且牌型达到 4 级，×2.6 倍率','hand',effectOn(c=>!c.state.roundPlayed.length&&c.level>=4,X(2.6))],
  ['晚钟撞锤','剩最后一次出牌且前序倍率至少为 16 时 ×2.8 倍率','hand',effectOn(c=>c.state.hands===1&&c.mult>=16,X(2.8))],
  ['近地点站长','牌型每升一级额外 +9 筹码、+1 倍率；最多计 15 次升级','hand',c=>({chips:Math.min(15,c.level-1)*9,mult:Math.min(15,c.level-1)})],
  ['潮汐平台','同花含有效计分的虹纱牌时 ×2.7 倍率','hand',effectOn(c=>c.hand.id==='flush'&&c.scoring.some(k=>k.enhancement==='prism'),X(2.7))],
  ['锚地过磅','至少留着两张未失效的静钢时 ×2.4 倍率','hand',effectOn(c=>count(c.held,k=>k.enhancement==='steel')>=2,X(2.4))],
  ['重音转盘','每张有效计分的回声刻纹令倍率额外 ×1.22，最多 4 张','hand',c=>X(1.22**Math.min(4,count(c.scoring,k=>k.enhancement==='echo')))],
  ['烫印母版','摹光复制到强化时额外 ×1.35 倍率，每次重复触发也生效','card',effectOn(c=>c.card.enhancement==='mirror'&&c.enhancement,X(1.35))],
  ['好运转辙机','掷羽中奖时额外 ×1.55 倍率','card',effectOn(c=>c.lucky,X(1.55))],
  ['砂金涡轮','若有效计分牌有砂金嵌片且前序筹码达到 220，×2.5 倍率','hand',effectOn(c=>c.chips>=220&&c.scoring.some(k=>k.enhancement==='vault'),X(2.5))],
  ['两级灯丝','每张有效计分的星火镀层 ×1.25 倍率，最多 4 张','hand',c=>X(1.25**Math.min(4,count(c.scoring,k=>k.enhancement==='flare')))],
  ['短句宣判','只打出两张牌、两张均有效计分且无强化时 ×2.4 倍率','hand',effectOn(c=>c.cards.length===2&&c.scoring.length===2&&c.scoring.every(k=>!k.enhancement),X(2.4))],
  ['缄默台风','恰好打出五张，仅一张有效计分且为 A 时 ×3 倍率','hand',effectOn(c=>c.cards.length===5&&c.scoring.length===1&&c.scoring[0].rank===14,X(3))],
  ['明暗交接','红桃方片与黑桃梅花的有效计分牌各至少两张时 +30 筹码、×2.35 倍率','hand',effectOn(c=>count(c.scoring,k=>'HD'.includes(k.suit))>=2&&count(c.scoring,k=>'SC'.includes(k.suit))>=2,{chips:30,times:2.35})],
  ['边界铁路','含 A 的顺子或同花顺 ×2.7 倍率','hand',effectOn(c=>c.hand.containsStraight&&c.scoring.some(k=>k.rank===14),X(2.7))],
  ['对顶观景台','葫芦含两张以上有效计分的人头牌时 ×2.5 倍率','hand',effectOn(c=>c.hand.id==='fullHouse'&&count(c.scoring,c.isFace)>=2,X(2.5))],
  ['霜花铸型','四条且有效计分牌涵盖至少三种印刷花色时 ×3 倍率','hand',effectOn(c=>c.hand.id==='four'&&unique(c.scoring,'suit')>=3,X(3))],
  ['钟摆预算','恰剩一次出牌和一次弃牌时 +95 筹码、×2.7 倍率','hand',effectOn(c=>c.state.hands===1&&c.state.discards===1,{chips:95,times:2.7})],
  ['金库存票','持有至少 20 金币时 ×2 倍率，持有至少 40 金币时改为 ×2.6','hand',c=>c.state.money>=20&&X(c.state.money>=40?2.6:2)],
  ['独席灯控','至少留两个空小丑席位时 ×2.4 倍率','hand',effectOn(c=>c.empty>=2,X(2.4))],
  ['空港行灯','击败首领时多获得 6 金币','payout',c=>c.state.blindIndex===2?6:0],
  ['回收柜台','击败盲注时，消耗牌槽满则多获得 4 金币','payout',c=>c.state.consumables.length===2?4:0],
  ['裂隙采购员','商店额外上架一张稀有或传说小丑','supply',()=>true],
  ['退潮档案','打出至少 4 级的牌型后永久 +4 筹码，最高 +140','play',c=>c.level>=4,C,4,140],
  ['首领墓志','每击败一个首领永久 +8 倍率，最高 +64','win',c=>c.state.blindIndex===2,M,8,64],
  ['冷轧码头','留手含未失效静钢并击败盲注时永久 +0.15 乘倍率，最高 ×2.8','win',c=>c.held.some(k=>k.enhancement==='steel'),n=>X(1+n/100),15,180],
  ['临界誓约','未弃牌击败盲注时永久 +0.12 乘倍率，最高 ×2.8','win',c=>!c.state.blindDiscards,n=>X(1+n/100),12,180],

  // 传说 · 12
  ['远日指挥台','打出至少 8 级的牌型时 ×3.4 倍率','hand',effectOn(c=>c.level>=8,X(3.4))],
  ['浮光总谱','有效计分牌含三种不同强化时 ×3.2 倍率','hand',effectOn(c=>new Set(c.scoring.map(k=>k.enhancement).filter(Boolean)).size>=3,X(3.2))],
  ['铆星熔炉','手中有未失效静钢，且计分牌有星火镀层时 ×3 倍率','hand',effectOn(c=>c.held.some(k=>k.enhancement==='steel')&&c.scoring.some(k=>k.enhancement==='flare'),X(3))],
  ['两相潮汐','计分牌同时含回声刻纹与摹光时 ×3.2 倍率','hand',effectOn(c=>['echo','mirror'].every(id=>c.scoring.some(k=>k.enhancement===id)),X(3.2))],
  ['逆光邮轮','打出同花顺时 +120 筹码、×3.6 倍率','hand',type('straightFlush',{chips:120,times:3.6})],
  ['分形城门','本盲注已打出至少两种不同牌型，且本手又是新牌型时 ×3.5 倍率','hand',effectOn(c=>new Set(c.state.roundPlayed).size>=2&&!c.state.roundPlayed.includes(c.hand.id),X(3.5))],
  ['群峰观测者','双轨星、镜湾星和三峰星均达 4 级时 ×3 倍率','hand',effectOn(c=>['pair','twoPair','three'].every(id=>c.state.levels[id]>=4),X(3))],
  ['长夜投影师','复制最左侧小丑的计分能力；不能复制自己或其他复制小丑','copy','first'],
  ['发条档案馆','每次打出至少 6 级牌型永久 +0.10 乘倍率，最高 ×3.4','play',c=>c.level>=6,n=>X(1+n/100),10,240],
  ['决光里程碑','击败首领时若还有出牌次数，永久 +0.35 乘倍率，最高 ×3.8','win',c=>c.state.blindIndex===2&&c.state.hands>0,n=>X(1+n/100),35,280],
  ['檐上共振塔','每手最后一张有效计分牌若有强化，额外触发 1 次','repeat',c=>c.card===c.scoring.at(-1)&&!!c.card.enhancement],
  ['极昼合议庭','前序筹码达到 240 且倍率达到 32 时 ×3.1 倍率','hand',effectOn(c=>c.chips>=240&&c.mult>=32,X(3.1))],
];
const tiers = [
  ['普通', '#83a8ad', 4],
  ['非凡', '#a7b77c', 6],
  ['稀有', '#d49291', 9],
  ['传说', '#e5bc78', 13],
];
export const EXPANSION_JOKERS = entries.map(([name, desc, phase, resolve, amount, step, limit], index) => {
  const [rarity, color, price] = tiers[index < 30 ? 0 : index < 60 ? 1 : index < 88 ? 2 : 3];
  return { id: 'pxj-' + (index + 1), name, desc: desc + '。', rarity, color, price, art: 'observatory-' + index, phase, resolve, amount, step, limit };
});

const scoringPhases = ['repeat', 'card', 'hand', 'play', 'win'];
export function copyTargetIndex(info, index) {
  return info.resolve === 'first' ? 0 : index + (info.resolve === 'right' ? 1 : -1);
}
export function isCopyable(info) {
  return !!info && (info.phase ? scoringPhases.includes(info.phase) : !info.modes);
}

export function scoreJokers(state, byId) {
  return state.jokers.flatMap((owned, index) => {
    const info = byId.get(owned.id);
    if (!info) return [];
    if (info.phase !== 'copy') return [{ info, owned, index, label: info.name }];
    const target = state.jokers[copyTargetIndex(info, index)];
    const copied = byId.get(target?.id);
    if (!isCopyable(copied)) return [];
    return [{ info: copied, owned: target, index, label: info.name + ' → ' + copied.name }];
  });
}

const expansionById = new Map(EXPANSION_JOKERS.map(card => [card.id, card]));
export function shopEffects(state, phase) {
  return (state.jokers || []).flatMap(owned => {
    const info = expansionById.get(owned.id);
    if (info?.phase !== phase) return [];
    const value = info.resolve({ state });
    return value ? [{ name: info.name, value }] : [];
  });
}
export function shopBenefit(state, phase) {
  return shopEffects(state, phase).reduce((sum, effect) => sum + effect.value, 0);
}
