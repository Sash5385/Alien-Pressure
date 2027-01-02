// Автотести бойової й кампанійної логіки: `npm test` (node:test + tsx).
import { runAlienTurn } from '../src/game/ai';
import { carRoll, isWreck } from '../src/game/types';
import { bldgAt, coverAt, sagBuilding, sagLimit } from '../src/game/floors';
import { cellKind, footprint, maxLevel, tileCover } from '../src/render/buildings';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMission } from '../src/game/mission';
import { findPath } from '../src/game/pathfinding';
import { canFire, hitChance, hitParts, immobile, living, moveRange, blast, coverSource, CRATER_COVER, CRATER_MAX, craterAt, isFlanked, CAR_SECS, carDanger, igniteCar, tickCars, placeTraps, shoot, trapStep } from '../src/game/combat';
import { CATALOG } from '../src/game/catalog';
import { autoPickup, bagOf, dropItem, giveItem, takers } from '../src/game/inventory';
import { dailyCampaign, finishMission, nameCommander, newCampaign } from '../src/game/campaign';
import { braceGun, bracedAt, BRACE_AIM, isBraced, peekTile, restSpot, unbrace, setStance, throwRange } from '../src/game/combat';
import { orderMove, quickAct } from '../src/game/rt';
import { actOf, FINAL_MISSION } from '../src/game/story';

const soldier = (i: number, extra: Record<string, unknown> = {}) => ({ id: i + 1, name: 'S' + i, weapon: 'a06', armor: 'vest', cls: 'assault', traits: [], perks: [], bio: '', hpLoss: 0, fracture: false, att: [], ...extra });
const mission = (o: Record<string, unknown> = {}) => createMission({ rng: 777, difficulty: 'normal', missionNo: 3, objective: 'clear', biome: 'ruins', size: 44, soldiers: [0, 1, 2, 3].map(i => soldier(i)), tech: { armor: false, optics: false, kits: false, grenades: false }, ...o } as never);
const pair = () => { // боєць і прибулець поруч на відкритій землі
  const s = mission(); const h = living(s, 'human')[0], a = living(s, 'alien')[0];
  for (let y = 2; y < s.size - 2; y++) for (let x = 2; x < s.size - 4; x++) if ([0, 1, 2, 3].every(d => s.terrain[y][x + d] === 'ground' && s.cover[y][x + d] === 'none' && (s.height[y][x + d] ?? 0) === 0)) { h.x = x; h.y = y; a.x = x + 3; a.y = y; s.units = [h, a]; return { s, h, a }; }
  throw new Error('немає вільної ділянки');
};

test('шанс влучання: у межах 5–95 і збігається з сумою складників', () => {
  const { s, h, a } = pair();
  const c = hitChance(s, h, a); const P = hitParts(s, h, a);
  assert.ok(c !== null && P !== null);
  assert.ok(c! >= 5 && c! <= 95);
  assert.equal(c, Math.round(Math.min(95, Math.max(5, P!.reduce((x, [, v]) => x + v, 0)))));
});

test('без набоїв і поза дальністю стріляти не можна', () => {
  const { s, h, a } = pair();
  h.ammo = 0; assert.equal(hitChance(s, h, a), null);
  h.ammo = 5; a.x = h.x + h.range + 3; assert.equal(hitChance(s, h, a), null);
});

test('руки: з однією пораненою — лише пістолет; прибулець з однією стріляє', () => {
  const { h, a } = pair();
  h.hurt = ['armL']; h.weapon = 'a06'; assert.equal(canFire(h), false);
  h.weapon = 'p01'; assert.equal(canFire(h), true);
  h.hurt = ['armL', 'armR']; assert.equal(canFire(h), false);
  a.hurt = ['armL']; assert.equal(canFire(a), true);
  a.hurt = ['armL', 'armR']; assert.equal(canFire(a), false);
});

test('ноги: одна — рух удвічі менший, дві — не рухається', () => {
  const { h } = pair();
  const full = moveRange(h);
  h.hurt = ['legL']; assert.ok(moveRange(h) <= Math.ceil(full / 2) + 1);
  h.hurt = ['legL', 'legR']; assert.equal(moveRange(h), 0); assert.equal(immobile(h), true);
});

test('з повного здоров’я один постріл не вбиває бійця (запобіжник на голову)', () => {
  const { s, h, a } = pair();
  for (let i = 0; i < 400; i++) {
    h.hp = h.maxHp; h.hurt = []; h.down = false; h.revived = false; h.bleeding = false; a.ammo = 9; s.status = 'playing';
    const r = shoot(s, a, h, false, 200);
    if (r.dmg < h.maxHp) assert.ok(h.hp > 0, `постріл ${i}: −${r.dmg}, зона ${r.part}`);
  }
});

test('каталог: 100 стволів, у кожній категорії всі різні, ціни в межах', () => {
  assert.equal(CATALOG.length, 100);
  assert.equal(new Set(CATALOG.map(g => g.id)).size, 100);
  for (const cat of ['pistol', 'auto', 'rifle', 'mg'] as const) {
    const g = CATALOG.filter(x => x.cat === cat);
    assert.equal(new Set(g.map(x => JSON.stringify(x.stats))).size, 25, cat);
    for (const x of g) { assert.ok(x.stats.dmg[0] >= 1 && x.stats.dmg[1] >= x.stats.dmg[0]); assert.ok(x.stats.cost >= 0 && x.stats.cost <= 14); }
  }
  assert.ok(CATALOG.filter(x => x.cat === 'pistol').every(x => x.stats.cost <= 8));
});

test('рюкзак: підсумки й рюкзак додають місця', () => {
  const s = mission({ soldiers: [soldier(0, { gear: ['pouches', 'backpack'] }), soldier(1)] });
  const [a, b] = living(s, 'human');
  assert.equal(bagOf(a) - bagOf(b), 6);
});

test('навчальна перша місія: ясно і троє рядових прибульців', () => {
  const s = mission({ missionNo: 1, intro: true });
  const al = living(s, 'alien');
  assert.equal(al.length, 3);
  assert.equal(s.weather, 'clear');
  assert.ok(al.every(u => u.kind === 'trooper'));
});

test('прибульці з номером місії міцнішають', () => {
  const hp = (m: number) => living(mission({ missionNo: m }), 'alien').filter(u => u.kind === 'trooper')[0]?.maxHp ?? 0;
  assert.ok(hp(14) > hp(2));
});

test('поразка не завершує кампанію, перемога веде далі', () => {
  const c = newCampaign('normal', 4242);
  const s = mission({ missionNo: 1 });
  const ids = c.roster.slice(0, 2).map(x => x.id);
  s.units.filter(u => u.team === 'human').forEach((u, i) => { u.id = ids[i % ids.length]; u.hp = i < 2 ? 0 : u.hp; });
  s.status = 'lost';
  finishMission(c, s, ids);
  assert.equal(c.over, false);
  assert.equal(c.missionNo, 1);
  assert.ok(c.roster.length > 0);
});

test('сюжет: 15 місій, фінал на останній', () => {
  assert.equal(FINAL_MISSION, 15);
  assert.match(actOf(1).title, /Розділ 1/);
  assert.match(actOf(FINAL_MISSION).title, /Фінал/);
});

test('під вогнем нерухомий боєць лягає, а той, що йде, — ні', () => {
  const { s, h, a } = pair();
  h.stance = 'stand'; h.dest = undefined; h.queue = undefined; h.route = undefined; a.ammo = 9;
  shoot(s, a, h, false, 200);
  assert.equal(h.stance, 'prone');
  h.stance = 'stand'; h.dest = { x: h.x + 1, y: h.y }; h.hp = h.maxHp; h.hurt = [];
  shoot(s, a, h, false, 200);
  assert.equal(h.stance, 'stand');
});

test('боєць, що ліг сам під вогнем, на наказ іти встає, а не повзе', async () => {
  const { orderMove } = await import('../src/game/rt');
  const { s, h, a } = pair(); void s;
  h.stance = 'stand'; h.dest = undefined; a.ammo = 9; shoot(s, a, h, false, 200);
  assert.equal(h.stance, 'prone');
  orderMove(h, h.x + 2, h.y);
  assert.equal(h.stance, 'stand');
});

test('пастки прибульців: далеко від загону, помічаються поруч, вибухають під ногою', () => {
  const s = mission(); placeTraps(s);
  const traps = s.mines.filter(m => m.alien);
  assert.ok(traps.length >= 2 && traps.length <= 3);
  const h = living(s, 'human')[0];
  for (const m of traps) assert.ok(living(s, 'human').every(u => Math.hypot(u.x - m.x, u.y - m.y) >= 12));
  const m = traps[0];
  h.x = m.x + 2; h.y = m.y; h.cls = 'assault';
  assert.equal(trapStep(s, h), null); assert.ok(m.seen);
  if (s.terrain[m.y][m.x + 1] === 'ground' && s.cover[m.y][m.x + 1] === 'none') { const p = findPath(s, h.x, h.y, m.x - 2, m.y, 20); assert.ok(!p.some(([x, y]) => x === m.x && y === m.y)); } // помічену пастку обходять
  h.x = m.x; h.y = m.y;
  assert.ok(trapStep(s, h)); assert.ok(!s.mines.includes(m));
});

test('командир, що втік, повертається з тим самим ім’ям і сильнішим', () => {
  const c = newCampaign('normal', 5); c.missionNo = 3;
  const s = mission({ objective: 'assassinate' });
  const cmd = s.units.find(u => u.kind === 'commander')!; cmd.name = 'Командир';
  nameCommander(c, s); const nm = cmd.name; assert.ok(nm.startsWith('Командир '));
  s.status = 'lost'; finishMission(c, s, []);
  assert.equal(c.nemesis?.name, nm);
  const s2 = mission({ objective: 'assassinate' }); const c2 = s2.units.find(u => u.kind === 'commander')!; c2.name = 'Командир'; const hp0 = c2.maxHp;
  nameCommander(c, s2); assert.equal(c2.name, nm); assert.ok(c2.maxHp > hp0);
});

test('місія дня однакова для того самого дня', () => {
  const a = dailyCampaign(20500), b = dailyCampaign(20500), c = dailyCampaign(20501);
  assert.deepEqual([a.objective, a.biome, a.rng, a.roster.map(s => s.name)], [b.objective, b.biome, b.rng, b.roster.map(s => s.name)]);
  assert.notEqual(a.rng, c.rng);
});

test('руїни: розбитий корабель стоїть на карті й не на зоні висадки', () => {
  let withShip = 0;
  for (const rng of [11, 222, 3333, 44444, 555]) {
    const s = mission({ rng });
    const cells: [number, number][] = [];
    for (let y = 0; y < s.size; y++) for (let x = 0; x < s.size; x++) if (s.look[y][x] === 'ship') { cells.push([x, y]); assert.equal(s.cover[y][x], 'full'); }
    if (cells.length) withShip++;
    for (const u of living(s, 'human')) assert.notEqual(s.look[u.y][u.x], 'ship');
  }
  assert.ok(withShip >= 4, `корабель лише на ${withShip}/5 картах`);
});

test('вирва: слабке укриття з усіх боків, окіп сильніший, кількість обмежена', () => {
  const { s, h, a } = pair(); const c0 = hitChance(s, a, h)!;
  const hp = [h.hp, a.hp]; blast(s, null, h.x, h.y, 'тест'); [h.hp, a.hp] = hp; h.bleeding = false; h.stance = a.stance = 'stand'; s.status = 'playing';
  assert.ok(craterAt(s, h.x, h.y));
  assert.equal(coverSource(s, a, h)?.bonus, CRATER_COVER); assert.equal(isFlanked(s, a, h), false); assert.ok(hitChance(s, a, h)! < c0);
  s.trenches.push({ x: h.x, y: h.y }); assert.equal(coverSource(s, a, h)?.bonus, 30);
  s.units = []; for (let y = 2; y < s.size - 2; y += 3) for (let x = 2; x < s.size - 2; x += 3) blast(s, null, x, y, 'тест');
  assert.equal(s.craters!.length, CRATER_MAX);
  assert.ok(s.craters!.every(c => s.cover[c.y][c.x] === 'none' && s.terrain[c.y][c.x] === 'ground'));
});

test('криниця: стоїть біля хати, пів-укриття, мапа лишається прохідною', () => {
  let wells = 0;
  for (let i = 0; i < 24; i++) for (const biome of ['forest', 'river']) {
    const s = mission({ rng: 1000 + i, biome, objective: ['clear', 'defend', 'extract'][i % 3] });
    for (let y = 0; y < s.size; y++) for (let x = 0; x < s.size; x++) if (s.look[y][x] === 'well') {
      wells++; assert.equal(s.cover[y][x], 'half'); assert.ok(!s.units.some(u => u.x === x && u.y === y));
      const h = living(s, 'human')[0], spot = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => (h.x === x + dx && h.y === y + dy) || findPath(s, h.x, h.y, x + dx, y + dy, 300).length > 0); assert.ok(spot);
    }
  }
  assert.ok(wells > 10, `криниць: ${wells}`);
});

/** Відкрите поле з двома цілими авто на відстані d. */
const parking = (d: number) => { const s = mission(); s.units.forEach(u => { u.x = 1; u.y = 1; }); for (let y = 0; y < s.size; y++) for (let x = 0; x < s.size; x++) { s.cover[y][x] = 'none'; s.look[y][x] = ''; s.terrain[y][x] = 'ground'; s.height[y][x] = 0; } s.barrels = []; s.houses = [];
  for (let y = 10; y < 30; y++) for (let x = 10; x < 30; x++) if (carRoll(x, y) < 0.78 && carRoll(x + d, y) < 0.78) { for (const c of [x, x + d]) { s.cover[y][c] = 'half'; s.look[y][c] = 'car'; } return { s, x, y }; } throw new Error('немає місця'); };

test('авто: загоряється, вибухає в строк, підпалює сусіднє й лишає остов', () => {
  const { s, x, y } = parking(1); s.rt = { speed: 1, paused: false, clock: 100, pulseAt: 0, planAt: 0, auto: true } as never;
  blast(s, null, x - 1, y, 'тест'); assert.equal(s.carFires?.length, 1); assert.equal(s.cover[y][x], 'half');
  s.rt!.clock += CAR_SECS - 0.1; assert.equal(tickCars(s).length, 0);
  s.rt!.clock += 0.2; assert.equal(tickCars(s).length, 1);
  assert.ok(isWreck(s, x, y)); assert.equal(s.cover[y][x], 'half'); assert.equal(s.look[y][x], 'car');
  assert.deepEqual(s.carFires!.map(c => c.x), [x + 1]); // черга сусіднього
  blast(s, null, x + 2, y, 'тест'); assert.equal(s.carFires!.length, 0); assert.ok(isWreck(s, x + 1, y)); // друге влучання — вибух одразу
  assert.equal(igniteCar(s, x, y, 0), false); blast(s, null, x - 1, y, 'тест'); assert.equal(s.cover[y][x], 'half'); // остов не горить і не ламається
});

test('авто: прибулець тікає із зони вибуху, покроково лишається час', async () => {
  const { s, x, y } = parking(5); const a = living(s, 'alien').find(u => !u.static)!, h = living(s, 'human')[0]; s.units = [h, a]; h.x = 2; h.y = 40; a.x = x - 1; a.y = y; a.alert = true; a.dormant = false; a.ap = a.maxAp;
  s.turn = 'human'; igniteCar(s, x, y, h.id); assert.ok(carDanger(s, a.x, a.y)); assert.equal(tickCars(s).length, 0);
  s.turn = 'alien'; await runAlienTurn(s, { moved: async () => {}, shot: async () => {}, blast: async () => {}, alerted: () => {} } as never);
  assert.ok(!carDanger(s, a.x, a.y)); s.turnNo += 1; const hp = a.hp; assert.equal(tickCars(s).length, 1); assert.equal(a.hp, hp);
});

test('обвал: після межі пробоїн верхній поверх осідає, бійці нижче, поранені й живі', () => {
  const s = mission({ objective: 'storm', size: 96 });
  const bi = s.bldgs!.findIndex(b => b.floors >= 3 && !b.sunk && b.w * b.d >= 20), sp = s.bldgs![bi], F = sp.floors, lim = sagLimit(sp); assert.ok(bi >= 0);
  const free: [number, number][] = []; for (let y = 1; y < sp.d - 1; y++) for (let x = 1; x < sp.w - 1; x++) if (tileCover(sp, x, y, F - 1) === 'none') free.push([sp.x! + x, sp.y! + y]);
  s.units = s.units.filter(u => bldgAt(s, u.x, u.y) !== bi); const [a, b] = living(s, 'human'); a.x = b.x = free[0][0]; a.y = b.y = free[0][1]; a.fl = F - 1; b.fl = F - 2; a.hp = 1; b.hp = 5; a.dest = { x: a.x, y: a.y, fl: F - 1 };
  s.captives = [{ x: free[1][0], y: free[1][1], fl: F - 1, saved: false }];
  const low = JSON.stringify(footprint({ ...sp, broken: undefined }));
  sp.broken = Array.from({ length: lim - 1 }, (_, i) => `0Z${i}`); assert.equal(sagBuilding(s, bi), null); assert.equal(sp.floors, F);
  sp.broken.push('0Z99'); const hurt = sagBuilding(s, bi)!; assert.equal(sp.floors, F - 1); assert.equal(sp.sunk, 1);
  assert.equal(a.fl, F - 2); assert.equal(a.hp, 1); assert.equal(a.dest, undefined); assert.ok(b.hp < 5 && b.hp > 0); assert.ok(hurt.some(h => h.id === b.id));
  assert.ok(a.x !== b.x || a.y !== b.y); assert.equal(s.captives[0].fl, F - 2); assert.equal(coverAt(s, a.x, a.y, F - 2), 'none');
  assert.equal(sagBuilding(s, bi), null); // другий поверх — лише після нових пробоїн
  assert.equal(JSON.stringify(footprint({ ...sp, broken: undefined })), low); // укриття першого поверху ті самі
  assert.ok(maxLevel(sp) <= sp.floors - 1);
});

test('обвал: справжні вибухи під стіною валять поверх, гра не ламається', () => {
  const s = mission({ objective: 'storm', size: 96 }), bi = s.bldgs!.findIndex(b => b.floors >= 2), sp = s.bldgs![bi], F = sp.floors; let n = 0;
  s.units = s.units.filter(u => u.team === 'alien' || bldgAt(s, u.x, u.y) !== bi);
  const ring: [number, number][] = []; for (let x = 0; x < sp.w; x += 2) ring.push([sp.x! + x, sp.y! - 1], [sp.x! + x, sp.y! + sp.d]); for (let y = 0; y < sp.d; y += 2) ring.push([sp.x! - 1, sp.y! + y], [sp.x! + sp.w, sp.y! + y]);
  for (const [x, y] of ring) if (sp.floors === F) { blast(s, null, x, y, 'тест'); n++; }
  assert.equal(sp.floors, F - 1); assert.ok(n >= 2, `замало вибухів: ${n}`); for (const u of living(s)) assert.ok((u.fl ?? 0) <= (bldgAt(s, u.x, u.y) === bi ? maxLevel(sp) : 99));
  JSON.parse(JSON.stringify(s));
});

test('рюкзак: передати й викласти магазин, гранату, димову', () => {
  const s = mission(), [a, b, c] = living(s, 'human'); s.loot = [];
  b.x = a.x + 1; b.y = a.y; c.x = a.x + 5; c.y = a.y; for (const h of living(s, 'human')) { h.mags = 1; h.grenades = 1; h.smoke = { white: 1 }; if (h !== a && h !== b) h.x = a.x + 5; }
  assert.deepEqual(takers(s, a), [b]);
  for (const k of ['mag', 'gren', 'smoke:white'] as const) assert.ok(giveItem(s, a, k, b) && !giveItem(s, a, k, b));
  assert.deepEqual([a.mags, a.grenades, a.smoke!.white, b.mags, b.grenades, b.smoke!.white], [0, 0, 0, 2, 2, 2]);
  assert.ok(!giveItem(s, b, 'mag', c)); assert.equal(b.mags, 2); // далеко
  a.fl = 1; assert.equal(takers(s, b).length, 0); a.fl = 0; // інший поверх
  for (const k of ['mag', 'gren', 'smoke:white'] as const) assert.ok(dropItem(s, b, k));
  assert.equal(s.loot!.length, 3); assert.ok(!dropItem(s, a, 'mag'));
  autoPickup(s, b); assert.deepEqual([b.mags, b.grenades, b.smoke!.white, s.loot!.length], [2, 2, 2, 0]);
});

test('сошки: упор на ящику дає влучність у секторі, рух і злам знімають', () => {
  const { s, h, a } = pair(), g = CATALOG.find(c => c.cat === 'rifle' && c.bipod)!, no = CATALOG.find(c => c.cat === 'rifle' && !c.bipod)!;
  a.x = h.x + 3; h.weapon = g.id; h.ap = 2; h.ammo = 5; h.range = 20; h.aim = 40; h.stance = 'stand'; h.facing = Math.PI / 2; a.stance = 'stand';
  assert.equal(restSpot(s, h), null); assert.ok(!braceGun(s, h)); // поруч нічого
  s.cover[h.y][h.x + 1] = 'half'; s.look[h.y][h.x + 1] = 'crate';
  h.weapon = no.id; assert.equal(restSpot(s, h), null); h.weapon = g.id; // без сошок не можна
  h.stance = 'kneel'; const before = hitChance(s, h, a)!; h.stance = 'stand';
  assert.ok(braceGun(s, h, a)); assert.equal(h.ap, 1); assert.equal(h.stance, 'kneel'); assert.ok(isBraced(s, h) && !braceGun(s, h));
  assert.equal(hitChance(s, h, a), before + BRACE_AIM);
  assert.ok(bracedAt(s, h, h.x + 4, h.y + 4) && !bracedAt(s, h, h.x + 2, h.y + 4) && !bracedAt(s, h, h.x - 3, h.y));
  h.rec = 0; shoot(s, h, a); const r1 = h.rec!; unbrace(h); assert.equal(h.stance, 'stand'); h.stance = 'kneel'; h.rec = 0; h.ap = 2; h.ammo = 5; a.hp = a.maxHp; shoot(s, h, a); assert.ok(r1 < h.rec! * 0.5);
  h.ap = 2; h.stance = 'stand'; assert.ok(braceGun(s, h)); orderMove(h, h.x, h.y + 1); assert.ok(!h.brace && h.stance === 'stand');
  h.dest = undefined; h.ap = 2; assert.ok(braceGun(s, h)); setStance(s, h, 'stand'); assert.ok(!isBraced(s, h));
  h.ap = 2; assert.ok(braceGun(s, h)); s.cover[h.y][h.x + 1] = 'none'; assert.ok(!isBraced(s, h)); // ящик зламали
});

test('сошки: підвіконня на першому й верхньому поверсі, пробоїна знімає', () => {
  const s = mission({ objective: 'storm', size: 96 }), g = CATALOG.find(c => c.cat === 'mg')!, h = living(s, 'human')[0]; h.weapon = g.id; let n = 0;
  for (const sp of s.bldgs!) for (const f of [0, 1]) {
    if (f >= sp.floors) continue;
    for (let i = 1; i < sp.w - 1; i++) {
      if (cellKind(sp, 'B', i, f) !== 'window' || tileCover(sp, i, 1, f) !== 'none') continue;
      const x = sp.x! + i, y = sp.y!; Object.assign(h, { x, y: y + 1, fl: f, ap: 2, stance: 'stand', brace: undefined, facing: Math.PI });
      assert.deepEqual(restSpot(s, h), { x, y }); assert.ok(braceGun(s, h)); assert.ok(isBraced(s, h) && bracedAt(s, h, x, y - 5) && !bracedAt(s, h, x, y + 5));
      assert.ok(sp.open!.includes(`${f}B${i}`)); const rev = sp.rev; unbrace(h); h.ap = 2; assert.ok(braceGun(s, h)); assert.equal(sp.rev, rev); // вікно вже відчинене
      (sp.broken ??= []).push(`${f}B${i}`); assert.ok(!isBraced(s, h)); sp.broken.pop(); n++; break;
    }
  }
  assert.ok(n >= 3, `вікон: ${n}`); JSON.parse(JSON.stringify(s));
});

test('зброя прибульців: трофей лише їхній, перезаряджання без магазинів', async () => {
  const { checkEnd, reload } = await import('../src/game/combat');
  const { isAlienWeapon, WEAPONS } = await import('../src/game/weapons');
  const kinds = new Set<string>();
  for (let seed = 1; seed < 40; seed++) {
    const s = mission({ rng: seed }); s.loot = [];
    for (const a of s.units.filter(u => u.team === 'alien')) a.hp = 0;
    checkEnd(s);
    for (const l of s.loot) { assert.ok(l.kind !== 'mag' && l.kind !== 'gren' && l.kind !== 'smoke', 'у прибульців немає людських магазинів і гранат'); if (l.kind === 'wpn') { assert.ok(isAlienWeapon(l.w), 'зброя з прибульця — їхня'); kinds.add(l.w!); } }
  }
  assert.ok(kinds.size >= 2, 'випадають різні види');
  const s = mission(), u = s.units.find(v => v.team === 'human')!;
  u.weapon = 'laser'; u.maxAmmo = WEAPONS.laser.ammo; u.ammo = 0; u.mags = 0; u.ap = 2;
  assert.ok(reload(s, u)); assert.equal(u.ammo, u.maxAmmo); assert.equal(u.mags, 0);
});

test('стрейф: обирає найкращу клітинку, показаний шанс — той самий, що в пострілу', async () => {
  const { peekTile, peekShot } = await import('../src/game/combat'); let many = 0;
  const { s, h, a } = pair(); const x0 = Math.max(4, Math.min(s.size - 20, h.x)); // чисте поле
  for (let y = 0; y < s.size; y++) for (let x = 0; x < s.size; x++) { s.cover[y][x] = 'none'; s.terrain[y][x] = 'ground'; s.height[y][x] = 0; }
  h.x = x0; h.y = 20; h.range = 40; h.aim = 60; h.falloffFrom = 3; h.falloff = 2;
  for (let dx = 4; dx < 14; dx++) for (let dy = 0; dy < 12; dy++) {
    a.x = h.x + dx; a.y = h.y + dy; const c: number[] = [], d0 = Math.hypot(dx, dy);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if ((i || j) && Math.hypot(dx - i, dy - j) <= d0 + 0.3) c.push(hitChance(s, { ...h, x: h.x + i, y: h.y + j }, a)!);
    assert.equal(peekTile(s, h, a)!.chance, Math.max(...c)); if (new Set(c).size > 2) many++;
  }
  assert.ok(many > 20); a.x = h.x + 8; a.y = h.y; const pk = peekTile(s, h, a)!, r = peekShot(s, h, a)!; assert.equal(r.chance, pk.chance);
});

test('поверхи: крізь перекриття не б’ють, не піднімають і не бинтують; стрейф і фланг — за стінами свого поверху', async () => {
  const { bandage, canMelee, canRevive, peekTile } = await import('../src/game/combat'), { openDoorAt } = await import('../src/game/doors');
  const s = mission({ objective: 'storm', size: 96 }), [h, m] = living(s, 'human'), a = living(s, 'alien')[0]; let peeks = 0, n = 0;
  s.units = [h, m, a]; h.cls = 'assault'; h.ap = 2; s.medkits = 3;
  for (const sp of s.bldgs!) {
    if (sp.floors < 2) continue;
    const x = sp.x! + (sp.w >> 1), y = sp.y! + sp.d - 2; n++;
    Object.assign(h, { x, y, fl: 0 }); Object.assign(a, { x: x + 1, y, fl: 1 }); Object.assign(m, { x: x + 1, y, fl: 1, down: true, bleeding: true });
    assert.ok(!canMelee(h, a) && !canRevive(h, m)); h.bleeding = false; h.hurt = []; assert.equal(bandage(s, h), null);
    h.fl = 1; assert.ok(canMelee(h, a) && canRevive(h, m)); m.down = false; m.bleeding = false;
    openDoorAt(s, x, y + 1); assert.equal(coverAt(s, x, y + 1, 0), 'none'); // унизу двері відчинені, нагорі над ними стіна
    Object.assign(m, { x: 1, y: 1, fl: 0 }); h.range = 40;
    for (let oy = 1; oy < 8; oy++) for (let ox = -6; ox <= 6; ox++) { Object.assign(a, { x: x + ox, y: y + 1 + oy, fl: 0 }); const pk = a.y < s.size && peekTile(s, h, a); if (pk) { peeks++; assert.equal(coverAt(s, pk.x, pk.y, 1), 'none'); assert.equal(bldgAt(s, pk.x, pk.y), bldgAt(s, h.x, h.y)); } }
    if (sp.d >= 5 && coverAt(s, x, y + 1, 1) !== 'none') { Object.assign(a, { x, y: y - 2, fl: 1 }); if ([[1, 0], [-1, 0], [0, -1]].every(([i, j]) => coverAt(s, x + i, y + j, 1) === 'none')) assert.ok(isFlanked(s, a, h)); }
  }
  assert.ok(n >= 2, `будинків ${n}`); assert.ok(peeks > 0, `стрейфів ${peeks}`);
});

test('важке поранення в голову: показана шкода дорівнює втраченому здоров’ю', () => {
  const { s, h, a } = pair(); let saves = 0; h.maxHp = 12;
  for (let i = 0; i < 600; i++) {
    h.hp = 12; h.hcut = 0; h.hurt = []; h.down = false; h.revived = false; h.bleeding = false; h.fracture = false; a.ammo = 9; s.status = 'playing';
    const r = shoot(s, a, h, false, 200); if (r.part === 'head') saves++; assert.equal(r.dmg, 12 - h.hp);
  }
  assert.ok(saves > 5);
});

test('«Із висоти»: постріл із верхнього поверху зараховується', () => {
  const { s, h, a } = pair(); const k = () => { h.ammo = 5; a.hp = 1; a.cut = 0; a.looted = true; s.status = 'playing'; for (let i = 0; i < 60 && a.hp > 0; i++) { h.ammo = 5; shoot(s, h, a, false, 200); } assert.equal(a.hp, 0); };
  k(); assert.equal(s.upKills ?? 0, 0); h.fl = 1; k(); assert.equal(s.upKills, 1);
});

test('непритомний боєць не панікує', async () => {
  const { humanPulse } = await import('../src/game/combat'); const { s, h } = pair();
  h.down = true; h.bleedOut = 3; h.hp = 1; h.cd = 0; humanPulse(s);
  assert.equal(h.cd, 0); assert.ok(!s.log.some(l => l.includes('у паніці')));
});

test('важкий прибулець ламає стіну разом із моделлю будинку, а нижній поверх під ціллю — ні', () => {
  const s = mission({ objective: 'storm', size: 96 }), h = living(s, 'human')[0], a = living(s, 'alien')[0]; let holes = 0; s.units = [h, a]; a.kind = 'heavy';
  const same = () => { for (const sp of s.bldgs!) for (const f of footprint(sp)) { const x = sp.x! + f.dx, y = sp.y! + f.dy; assert.equal(s.cover[y][x], tileCover(sp, f.dx, f.dy, 0), `${x},${y}`); } };
  same();
  for (const sp of s.bldgs!) for (const fl of [0, 1]) for (let i = 1; i < sp.w - 1; i++) {
    if (fl >= sp.floors || tileCover(sp, i, 1, fl) !== 'none') continue;
    const before = (sp.broken ?? []).length;
    Object.assign(h, { x: sp.x! + i, y: sp.y! + 1, fl, hp: h.maxHp, down: false }); Object.assign(a, { x: sp.x! + i, y: Math.max(0, sp.y! - 4), fl: 0, hp: a.maxHp, ammo: 9 }); s.status = 'playing';
    shoot(s, a, h); const d = (sp.broken ?? []).length - before; if (fl) assert.equal(d, 0); else holes += d;
  }
  same(); assert.ok(holes > 0);
});

test('огляд: пропуск зайвих перерахунків дає ту саму сітку, що й повний перерахунок', async () => {
  const { updateVision } = await import('../src/game/combat');
  for (const s of [mission(), mission({ objective: 'storm', size: 96 })]) {
    const h = living(s, 'human'); updateVision(s); const v0 = s.vis; updateVision(s); assert.equal(s.vis, v0);
    let r = 5; const rnd = (n: number) => (r = (r * 1103515245 + 12345) % 2147483648) % n;
    for (let i = 0; i < 60; i++) {
      const u = h[rnd(h.length)], x = Math.min(s.size - 2, Math.max(1, u.x + rnd(9) - 4)), y = Math.min(s.size - 2, Math.max(1, u.y + rnd(9) - 4));
      [() => { u.x = x; u.y = y; }, () => { s.cover[y][x] = s.cover[y][x] === 'full' ? 'none' : 'full'; }, () => { (s.smokes ??= []).push({ x, y, ttl: 2 }); }, () => { s.smokes = []; }, () => { u.nvg = !u.nvg; s.weather = rnd(2) ? 'night' : 'fog'; }, () => { u.hp = u.hp > 0 ? 0 : 5; }, () => { u.fl = u.fl ? 0 : 1; }][rnd(7)]();
      updateVision(s); const c = JSON.parse(JSON.stringify(s)); for (const row of c.vis) row.fill(false); updateVision(c);
      assert.deepEqual(s.vis, c.vis, `крок ${i}`);
    }
  }
});

const aiHooks = (o: Record<string, unknown> = {}) => ({ moved: async () => {}, shot: async () => {}, blast: async () => {}, alerted: () => {}, ...o }) as never;
/** Рівне порожнє поле без будівель; прибулець уже на сторожі. */
const field = () => { const s = mission(); for (let y = 0; y < s.size; y++) for (let x = 0; x < s.size; x++) { s.cover[y][x] = 'none'; s.look[y][x] = ''; s.terrain[y][x] = 'ground'; s.height[y][x] = 0; } s.houses = []; s.trenches = []; s.mines = [];
  const h = living(s, 'human')[0], a = living(s, 'alien').find(u => u.kind === 'trooper')!; s.units = [h, a]; Object.assign(a, { alert: true, dormant: false, grp: undefined, grenades: 0 }); return { s, h, a }; };

test('ШІ: обходить довгу стіну, а не тупцює перед нею', async () => {
  const { s, h, a } = field(); h.x = 22; h.y = 40; a.x = 22; a.y = 12;
  for (let x = 4; x <= 40; x++) { s.cover[22][x] = 'full'; s.look[22][x] = 'rock'; } for (let y = 12; y < 22; y++) for (const x of [4, 40]) { s.cover[y][x] = 'full'; s.look[y][x] = 'rock'; } // «кишеня»: вихід лише назад
  h.overwatch = false; for (let t = 0; t < 40 && a.y <= 22; t++) { await runAlienTurn(s, aiHooks()); h.hp = h.maxHp; s.status = 'playing'; s.turnNo++; }
  assert.ok(a.y > 22, `лишився на ${a.x},${a.y}`);
});

test('ШІ: дві істоти не стають в одну клітинку, хоч шлях перекрили на ходу', async () => {
  const { s, h, a } = field(), b = { ...a, id: 9001, hp: 6, dormant: true }; h.x = 22; h.y = 40; a.x = 22; a.y = 8; b.x = 1; b.y = 1; s.units.push(b); let n = 0, both = false;
  for (let y = 4; y < 36; y++) for (const x of [21, 23]) s.cover[y][x] = 'full'; // коридор: іти можна лише прямо
  await runAlienTurn(s, aiHooks({ moved: async () => { if (a.x === b.x && a.y === b.y) both = true; if (n++) return; // інший прибулець заступає наступну клітинку
    b.x = a.x; b.y = a.y + 1; } }));
  assert.ok(n > 0); assert.ok(!both);
});

test('ШІ: граната — лише туди, де дістане бійця; окоп не з матеріалів загону', async () => {
  const s = mission({ objective: 'storm', size: 96 }), sp = s.bldgs!.find(b => b.floors >= 2)!, [h] = living(s, 'human'), a = living(s, 'alien').find(u => u.kind === 'trooper')!; s.units = [h, a];
  const spot = (f: number) => { for (let y = 1; y < sp.d - 1; y++) for (let x = 1; x < sp.w - 1; x++) if (tileCover(sp, x, y, f) === 'none') return [sp.x! + x, sp.y! + y]; throw new Error('немає місця'); };
  const throws = async (fl: number) => { let n = 0, miss = 0; for (let i = 0; i < 60; i++) { [h.x, h.y] = spot(fl); Object.assign(h, { fl, hp: 60, maxHp: 60, down: false, overwatch: false }); Object.assign(a, { x: sp.x! + 1, y: sp.y! - 2, fl: 0, hp: a.maxHp, alert: true, dormant: false, grenades: 1, ammo: 0, maxAmmo: 0, hurt: [], grp: undefined }); s.status = 'playing';
    await runAlienTurn(s, aiHooks({ blast: async (r: { hits: { id: number }[]; thrown?: boolean }) => { if (r.thrown) { n++; if (!r.hits.some(q => q.id === h.id)) miss++; } } })); } return [n, miss]; };
  assert.equal((await throws(1))[0], 0); // знадвору на другий поверх не докинути — не марнує
  const [n, miss] = await throws(0); assert.ok(n > 0); assert.equal(miss, 0);
  const f = field(); Object.assign(f.a, { grp: 1, retreatUntil: 99 }); f.h.x = 2; f.h.y = 2; f.a.x = 40; f.a.y = 40; f.s.mats = 4; await runAlienTurn(f.s, aiHooks()); assert.equal(f.s.trenches.length, 1); assert.equal(f.s.mats, 4);
});

test('стрейф нагорі: не крізь стіну свого поверху й не за межі будинку', () => {
  const s = mission({ objective: 'storm', size: 96 }), [h] = living(s, 'human'), a = living(s, 'alien')[0]; s.units = [h, a]; h.range = 30; h.ammo = 9; let n = 0;
  for (const [bi, sp] of s.bldgs!.entries()) { if (sp.floors < 2) continue;
    for (let i = 1; i < sp.w - 1; i++) { s.cover[sp.y!][sp.x! + i] = 'none'; } // стіну першого поверху знесено, другий цілий
    for (let i = 1; i < sp.w - 1; i++) { if (tileCover(sp, i, 1, 1) !== 'none') continue; Object.assign(h, { x: sp.x! + i, y: sp.y! + 1, fl: 1 }); Object.assign(a, { x: h.x, y: Math.max(1, sp.y! - 6), fl: 0 });
      const p = peekTile(s, h, a); if (p) assert.ok(bldgAt(s, p.x, p.y) === bi && coverAt(s, p.x, p.y, 1) === 'none', `${p.x},${p.y}`); n++; } }
  assert.ok(n > 3);
});

test('бинт: вибір кого лікувати, рана без кровотечі, медик без аптечок', async () => {
  const { bandage, bandageTargets } = await import('../src/game/combat');
  const s = mission({ objective: 'storm', size: 48 }), [h, a, b] = living(s, 'human');
  s.units = [h, a, b, ...living(s, 'alien')];
  Object.assign(h, { x: 10, y: 10, fl: 0, ap: 2, bleeding: false, hurt: [], traits: [] });
  Object.assign(a, { x: 11, y: 10, fl: 0, hp: 2, bleeding: true, hurt: [] });
  Object.assign(b, { x: 10, y: 11, fl: 0, hp: 5, bleeding: false, hurt: ['legL'] });
  s.medkits = 2;
  assert.deepEqual(bandageTargets(s, h).map(u => u.id), [a.id, b.id]);
  assert.equal(bandage(s, h, b), b); assert.equal(b.hurt!.length, 0); assert.equal(s.medkits, 1);
  s.medkits = 0; assert.equal(bandageTargets(s, h).length, 0);
  h.traits = ['medic']; assert.equal(bandage(s, h), a); assert.equal(a.bleeding, false); assert.equal(s.medkits, 0);
});

test('характеристики: вплив на бійця й ріст після місії', async () => {
  const { applyAttrs, baseAttrs, growAfter } = await import('../src/game/attrs');
  const base = { aim: 50, hp: 8, maxHp: 8, bleedRes: 0, stealth: 0 } as any;
  const hi = { ...base }; applyAttrs(hi, { aim: 9, sta: 9, tough: 10, alert: 8, stealth: 9 });
  assert.equal(hi.aim, 62); assert.equal(hi.maxHp, 10); assert.equal(hi.sightBonus, 1); assert.ok(hi.staDrain < 1 && hi.stealth > 0);
  const lo = { ...base }; applyAttrs(lo, { aim: 1, sta: 1, tough: 1, alert: 1, stealth: 1 });
  assert.equal(lo.aim, 38); assert.equal(lo.maxHp, 6); assert.equal(lo.sightBonus, -1); assert.ok(lo.staDrain > 1);
  const sol = { name: 'Тест', attr: baseAttrs() } as any;
  const up = growAfter(sol, { gx: [10, 100, 0, 5, 0] } as any);
  assert.equal(up.length, 2); // не більше двох за місію
  assert.equal(sol.attr.tough, 5); assert.equal(sol.attr.stealth, 5);
  assert.deepEqual(growAfter({ attr: { ...baseAttrs(), aim: 10 } } as any, { gx: [99, 0, 0, 0, 0] } as any), []); // максимум 10
});

test('швидка реакція: наказ іти після дії — рух за 0,35 с, а стріляти пізніше; граната лежачи — ближче', () => {
  const s = mission(); const u = living(s, 'human')[0];
  u.cd = 2.4; u.ap = 0; u.stepCd = false;
  orderMove(u, u.x + 3, u.y);
  assert.ok((u.cd ?? 0) <= 0.35 + 1e-9, 'рух майже одразу');
  assert.ok((u.lock ?? 0) > 1.9, 'вогонь іще заблоковано');
  u.stance = 'prone'; u.ap = u.maxAp; u.grenades = 1;
  assert.equal(throwRange(u), 5);
  u.stance = 'stand'; assert.equal(throwRange(u), 8);
});

test('граната на ходу: кидок у відкаті кроку — одразу, ціна йде в замок', () => {
  const s = mission(); s.rt = { speed: 1, paused: false, clock: 0, pulseAt: 0, planAt: -9, auto: true };
  const u = living(s, 'human')[0]; u.ap = 0; u.cd = 0.3; u.stepCd = true; u.grenades = 2; u.lock = 0;
  let ran = false;
  quickAct(s, u, () => { ran = true; u.ap -= 1; u.grenades -= 1; return true; });
  assert.ok(ran); assert.equal(u.grenades, 1); assert.equal(u.ap, 0);
  assert.ok((u.lock ?? 0) >= 2.3, 'стріляти пізніше');
  assert.ok(Math.abs((u.cd ?? 0) - 0.3) < 1e-9, 'біг не переривається');
});
