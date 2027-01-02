import type { TraitId } from './traits';
import type { Attrs } from './attrs';

export type UnitKind = 'soldier' | 'trooper' | 'sniper' | 'psi' | 'heavy' | 'commander';
export type ClassId = 'assault' | 'sniper' | 'medic' | 'engineer';
export type WeaponId = string; // 'rifle'|'smg'|'shotgun'|'sniper'|'launcher'|'mortar'|'ags' или номер из каталога (p01…m25)
export type LaunchKind = 'ugl' | 'launcher' | 'mortar' | 'ags';
export type ArmorId = string; // 'none'|'vest'|'plate'|'exo' и новые виды из game/weapons.ts
export const STEP = 0.55; // высота одного уровня рельефа, в клетках
export type Look = '' | 'tree' | 'bush' | 'rock' | 'house' | 'crate' | 'container' | 'bags' | 'wall' | 'window' | 'car' | 'door' | 'ship' | 'well';
export type LootKind = 'mag' | 'gren' | 'mat' | 'kit' | 'wpn' | 'smoke' | 'gear';
export interface Loot { x: number; y: number; kind: LootKind; n: number; sm?: string; raid?: boolean; w?: WeaponId; ammo?: number; warn?: boolean }
export interface Stash { x: number; y: number; opened: boolean; items: { kind: LootKind; n: number; w?: WeaponId; ammo?: number; sm?: string }[]; big?: boolean }
export interface House { x: number; y: number; w: number; h: number; id: number; hp: number }
/** Вид будинку: 0 — хата, 1 — зруб, 2 — цегляний, 3 — руїна. */
export const houseType = (s: { biome: Biome; missionNo: number }, id: number) => s.biome === 'ruins' ? 3 : (id + s.missionNo) % 3;
export type Stance = 'stand' | 'kneel' | 'prone';
export type Biome = 'ruins' | 'forest' | 'lake';
export type Terrain = 'ground' | 'water';
export type Objective = 'clear' | 'extract' | 'hold' | 'assassinate' | 'sabotage' | 'defend' | 'rescue' | 'storm' | 'holdbld' | 'hostage' | 'bomb' | 'counter' | 'escort' | 'ambush' | 'raid';
export type PerkId = 'aim' | 'hp' | 'nerve';
export type Difficulty = 'easy' | 'normal' | 'hard' | 'nightmare';
export interface Tech { armor: boolean; optics: boolean; kits: boolean; grenades: boolean }

/** Боец кампании: хранится между миссиями. */
export interface Soldier {
  id: number;
  name: string;
  bio: string;
  traits: TraitId[];
  hpLoss: number;
  fracture: boolean;
  kills: number;
  missions: number;
  xp: number;
  rank: number;
  perks: PerkId[];
  perkPoints: number;
  weapon: WeaponId;
  armor: ArmorId;
  cls: ClassId;
  sec?: WeaponId; // запасное оружие
  helmet?: string; gear?: string[]; // каска и до двух предметов обвеса
  att?: ('optic' | 'supp' | 'mag' | 'nvg')[]; // обвес оружия
  attr?: Attrs; // характеристики 1–10, ростуть після успішних місій
}

export type Team = 'human' | 'alien';
export type Cover = 'none' | 'half' | 'full';

export interface Unit {
  /** Реальний час: дія в черзі (виконається, щойно боєць буде готовий); не зберігається. */
  qAct?: () => boolean;
  qLabel?: string;
  id: number;
  team: Team;
  kind: UnitKind;
  name: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  ap: number;
  maxAp: number;
  move: number; // клеток за 1 AP
  aim: number; // базовая меткость, %
  ammo: number;
  maxAmmo: number;
  weapon: WeaponId;
  armor: ArmorId;
  burst: number;
  falloffFrom: number;
  falloff: number;
  cut: number; // снижение урона от попадания (броня)
  stance: Stance; // стоя / на колене / лёжа
  brace?: { x: number; y: number; tx: number; ty: number; st: Stance }; // зброя на сошках: де боєць, на чому стоїть зброя, попередня стійка
  cls: ClassId;
  abilityUsed: number; // применений умения за миссию
  suppressed: boolean; // подавлен: −25% меткости и −1 AP в свой ход
  alert: boolean; // пришелец знает о бойцах (иначе патрулирует)
  homeX: number;
  homeY: number;
  grenades: number;
  facing: number; // радианы: 0 — на юг (+Z), π — на север
  mags: number; // запасные магазины (у пришельцев не ограничены)
  dmg: [number, number];
  range: number;
  overwatch: boolean;
  bleeding: boolean; // −1 HP в начале хода, пока не перевязан
  fracture: boolean; // −20% меткости, −2 к ходу
  traits: TraitId[];
  perks: PerkId[];
  bio: string;
  kills: number;
  st?: [number, number, number]; // за бій: пострілів, влучань, шкоди
  courage?: boolean; // кураж: 3 вбивства за бій
  grp?: number; // тактическая группа пришельцев
  retreatUntil?: number; // до какого хода держит оборону после отхода
  ugl?: number; // выстрелов подствольника
  cd?: number; // реальное время: секунд до следующего действия
  lock?: number; // реальний час: секунд, поки не можна стріляти/діяти (рух уже дозволено — швидка реакція на наказ)
  stepCd?: boolean; // поточний cd — від кроку, не від дії
  march?: { x: number; y: number }; // колонна идёт к этой точке, пока не заметит бойцов
  smoke?: Record<string, number>; // дымовые гранаты по видам
  helmet?: string; gear?: string[]; // каска и обвес (для веса и отрисовки)
  autoProne?: boolean; // боєць ліг сам під вогнем: наказ рухатись його піднімає
  hurt?: string[]; // ранены части тела: torso, armL, armR, legL, legR
  hcut?: number; // шанс, что каска погасит часть урона, %
  stealth?: number; // заметность ниже: 0..0.6
  attr?: Attrs; gx?: number[]; lx?: number; ly?: number; staDrain?: number; // характеристики й лічильники росту за бій
  blastRes?: number; // защита от взрывов
  bagExtra?: number; // дополнительные слоты рюкзака
  kneelAim?: number; // прибавка к меткости с колена и лёжа
  sightBonus?: number; // прибавка к дальности зрения
  healBonus?: number; staRegen?: number; radio?: boolean; bleedRes?: number;
  rec?: number; // накопленная отдача: падает со временем
  sta?: number; // выносливость 0..100: бег утомляет, отдых восстанавливает
  horn?: boolean; // командир уже поднял всех по тревоге
  static?: boolean; // турель: не ходит
  stuck?: number; // сколько раз подряд путь был перекрыт (союзники в проходе)
  optic?: boolean; extMag?: boolean; // обвес для отрисовки
  nvg?: boolean; // ночное видение
  supp?: boolean; // глушитель: выстрелы почти не слышны
  sec?: WeaponId; secAmmo?: number; // запасное оружие на ремне
  fl?: number; // этаж здания (0 — земля)
  dest?: { x: number; y: number; fl?: number };
  queue?: { x: number; y: number; fl?: number }[]; // следующие точки маршрута (Shift+клик) // приказ «идти» (реальное время)
  atk?: number; // приказ «атаковать» (id цели)
  busyRt?: boolean;
  route?: [number, number][]; // кэш маршрута к далёкой цели (огромные карты)
  dormant?: boolean; // чекає засады: не действует, пока рядом нет бойцов
  hidden?: boolean; // прячется в яме: невидим, пока бойцы не подойдут вплотную
  looted?: boolean; // трофей с этого пришельца уже разыгран // выполняет действие (анимация)
  down?: boolean; // тяжело ранен: лежит, можно поднять
  bleedOut?: number; // ходов до смерти
  revived?: boolean; // уже падал в этой миссии
}

export interface GameState {
  /** Навчання: гравець сам натиснув ВОГОНЬ (крок навчання зараховується лише так). */
  tutFired?: boolean;
  size: number;
  cover: Cover[][]; // cover[y][x]
  height: number[][]; // уровень рельефа 0–3: подъём на 1 проходим, обрыв (2+) — нет
  look: Look[][]; // вид укрытия (дерево, камень, дом…)
  houses: House[];
  rubble?: { x: number; y: number; t: number }[]; // клітинки на місці зруйнованих будинків: купа уламків (t — вид будинку)
  scn?: 'storm' | 'holdbld' | 'hostage' | 'bomb' | 'counter' | 'escort' | 'ambush' | 'raid';
  fuse?: { x: number; y: number; fl: number; at: number }; // запал заряда («Підрив»)
  exitPt?: { x: number; y: number }; // точка выхода колонны («Засідка»)
  raidUntil?: number; // время, к которому надо вынести добычу («Наліт») // сценарий «квартал»: штурм, удержание здания, заложник
  target?: number; // номер здания-цели
  captives?: { x: number; y: number; fl?: number; saved: boolean }[]; // полонённые (задание «Порятунок»)
  todOn?: boolean; tod?: number; tod0?: number; // смена дня и ночи: время суток 0..1 (0 — полночь, 0.5 — полдень)
  upKills?: number; breaches?: number; // статистика для достижений
  locId?: number; // номер локации каталога
  roads?: { x: number; y: number; w: number; h: number }[]; // улицы населённых пунктов
  roadm?: Uint8Array; // карта асфальта (мини-карта)
  bidx?: Int16Array; // клетка → номер здания + 1
  bldgs?: import('../render/buildings').BuildingSpec[]; // будівлі з поверхами (великі карти)
  locName?: string;
  trenches: { x: number; y: number }[]; // окопы
  carFires?: { x: number; y: number; at: number; by: number }[]; // авто горить: at — секунда (реальний час) або хід вибуху, by — хто підпалив
  wrecks?: { x: number; y: number }[]; // остови підірваних авто
  craters?: { x: number; y: number; r: number }[]; // вирви від вибухів: слабке укриття з усіх боків
  terrain: Terrain[][]; // вода непроходима, но не мешает видеть и стрелять
  biome: Biome;
  units: Unit[];
  selectedId: number | null;
  targetId: number | null;
  turn: Team;
  turnNo: number;
  status: 'playing' | 'won' | 'lost';
  medkits: number;
  vis: boolean[][]; // что видят бойцы сейчас
  seen: boolean[][]; // что исследовано
  revealed: number[]; // пришельцы, выдавшие себя выстрелом
  spotIds?: number[]; // прибульці, яких уже хтось помітив (для росту пильності)
  missionNo: number;
  difficulty: Difficulty;
  objective: Objective;
  markId: number | null; // помеченная цель (командир) видна всегда
  beacons: { x: number; y: number; done: boolean; fl?: number }[];
  holdTurns: number;
  zone: { x: number; y: number; w: number; h: number } | null;
  aiming: 'grenade' | 'roll' | 'bags' | 'drone' | null; // режим прицеливания гранаты или выбора клетки для переката
  mines: { x: number; y: number; owner: number; alien?: boolean; seen?: boolean }[]; // alien — пастка прибульців (видно, лише коли помітили)
  barrels: { x: number; y: number }[]; // взрывоопасные бочки (половинное укрытие)
  fires: { x: number; y: number; ttl: number }[]; // горящие клетки: непроходимы, жгут стоящих
  scorched: boolean[][]; // выжженное не загорается снова
  bridges: { x: number; y: number }[]; // мосты (визуально) на бродах
  targetBarrel: { x: number; y: number } | null;
  turning: boolean; // режим «повернуть бойца» (тач)
  busy: boolean; // идёт анимация/ход ИИ — ввод заблокирован
  log: string[];
  rng: number; // состояние генератора (сид миссии)
  boss?: boolean; // миссия с боссом (ликвидация)
  rt?: { speed: 0.5 | 1 | 2; paused: boolean; clock: number; pulseAt: number; planAt: number; auto: boolean }; // режим реального времени
  smokeKind?: string; // выбранный вид дымовой гранаты
  smokes?: { x: number; y: number; ttl: number; kind?: string }[]; // дым: закрывает обзор
  drone?: { x: number; y: number; until: number }; // разведдрон: видит всё вокруг точки, пока не истечёт время
  droneAt?: number; // дрон снова готов
  radioAt?: number; // реальное время, с которого рация снова готова
  alertAt?: { x: number; y: number; t: number }; // де піднялася тривога: без пам'яті про бійців прибульці прочісують це місце
  aiMem?: Record<number, { x: number; y: number; t: number }>; // что пришельцы знают о бойцах: последняя замеченная позиция
  tapSel?: { id: number; t: number }; // останній тап по бійцю: подвійний — коло дій, одинарний по вибраному — зняти вибір
  radialOff?: boolean; // коло дій згорнуто; false — відкрите (повторний тап по вибраному бійцю)
  noise?: { x: number; y: number; r?: number }[]; // выстрелы бойцов с последней проверки (будят спящих)
  pits?: { x: number; y: number }[]; // ямы, в которых прячутся пришельцы (огромная карта)
  huge?: boolean; // огромная карта (лес): кусочная отрисовка, засады
  mats?: number; // стройматериалы: окоп и мешки с песком стоят по 1; пополняются за волны и трофеи
  loot?: Loot[];
  stash?: Stash[]; // ящики и контейнеры с содержимым
  foundGear?: string[]; // найденные каски/обвес/броня: 'helmet:id' (открываются в лагере)
  found?: WeaponId[]; // найденное оружие (открывается в лагере) // трофеи с убитых пришельцев
  wavePlan?: { x: number; y: number; kind: UnitKind }[]; // следующая волна: откуда и кто придёт (видно заранее)
  smokeMode?: boolean; // прицел дымовой гранаты
  lookMode?: boolean; // режим «Осмотр»: подсветка зоны обзора выбранного бойца
  launch?: LaunchKind; // прицел гранатомёта/миномёта/подствольника (вместе с aiming 'grenade')
  weather?: string; // принудительная погода миссии
  sides?: 'all' | 'ns'; // откуда идут волны обороны
  waveBoost?: number; // добавка к размеру волн
  survival?: boolean; // виживання: оборона без кінця, хвилі ростуть
  retreat?: boolean; // загін відступив сам
  defendName?: string; // название варианта обороны
  undo?: { id: number; x: number; y: number; ap: number; stance: Stance; overwatch: boolean; facing: number; fp: string; vis: number }; // отмена последнего хода
}

/** 0..1 — яке авто стоїть у клітинці (до 0.78 — ціле, далі — згоріле з самого початку). */
export const carRoll = (x: number, y: number) => { let h = (Math.imul(x * 5 + 2, 374761393) + Math.imul(y * 3 + 7, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
export const isWreck = (s: GameState, x: number, y: number) => carRoll(x, y) >= 0.78 || !!s.wrecks?.some(w => w.x === x && w.y === y);
