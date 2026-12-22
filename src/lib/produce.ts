import type { PresetId } from "@/lib/climate"
import type { Structure } from "@/lib/buildings"
import { foundingScore, keepsProfit, logitPick, type PropertyLine } from "@/lib/land"
import { hashSeed, mulberry32 } from "@/lib/noise"
import type { People } from "@/lib/people"
import { Feature, Terrain, type FeatureId } from "@/lib/types"

/**
 * Hundredths of a ton in the barn. A monthly sum may be half a hundredth,
 * and anything under a tenth of a ton is one roll for that tenth.
 */
const TENTH = 10
const TON = 100

/** Hundredths a farmstead will keep. A harvest past this is not stored. Salt and spices are not limited. */
export const FARM_STORE_CAP: Partial<Record<Good, number>> = {
  grain: 40 * TON,
  fiber: 20 * TON,
  meat: 15 * TON,
  fish: 15 * TON,
  dairy: 60 * TON,
  fruit: 20 * TON,
  vegetables: 20 * TON,
  coal: 100 * TON,
  wood: 2000 * TON,
  hide: 5 * TON,
  wax: 5 * TON,
}

export const CROPS = ["grain", "fiber", "fruit", "vegetables", "livestock"] as const
export type Crop = (typeof CROPS)[number]

export const GOODS = [
  "grain",
  "fiber",
  "fruit",
  "dried-fruit",
  "vegetables",
  "spices",
  "dairy",
  "cheese",
  "beer",
  "meat",
  "livestock",
  "hide",
  "wax",
  "lime",
  "wood",
  "lumber",
  "barrels",
  "fish",
  "cured-fish",
  "cured-meat",
  "leather",
  "spun-thread",
  "textiles",
  "clothing",
  "shoes",
  "coal",
  "salt",
  "iron",
  "iron-parts",
  "iron-tools",
  "wagon-parts",
] as const
export type Good = (typeof GOODS)[number]

/** One craft, rolled when a workshop is first owned and then kept. */
export type ShopSpecialty = "sawmill" | "blacksmith" | "smokehouse" | "creamery" | "brewer" | "cooper" | "tanner"

const CRAFT_IDS: readonly ShopSpecialty[] = ["sawmill", "blacksmith", "smokehouse", "creamery", "brewer", "cooper", "tanner"]

const CROP_LABEL: Record<Crop, string> = {
  grain: "Grain",
  fiber: "Raw Fiber",
  fruit: "Fruit",
  vegetables: "Vegetables",
  livestock: "Livestock",
}

export const GOOD_LABEL: Record<Good, string> = {
  grain: "Grain",
  fiber: "Raw Fiber",
  fruit: "Fruit",
  "dried-fruit": "Dried fruit",
  vegetables: "Vegetables",
  spices: "Spices",
  dairy: "Dairy",
  cheese: "Cheese",
  beer: "Beer",
  meat: "Meat",
  livestock: "Livestock",
  hide: "Hides",
  wax: "Wax",
  lime: "Lime",
  wood: "Wood",
  lumber: "Lumber",
  barrels: "Barrels",
  fish: "Fish",
  "cured-fish": "Cured fish",
  "cured-meat": "Cured meat",
  leather: "Leather",
  "spun-thread": "Spun Thread",
  textiles: "Textiles",
  clothing: "Clothing",
  shoes: "Shoes",
  coal: "Coal",
  salt: "Salt",
  iron: "Iron rods",
  "iron-parts": "Iron parts",
  "iron-tools": "Iron tools",
  "wagon-parts": "Wagon parts",
}

const SHOP_LABEL: Record<ShopSpecialty, string> = {
  sawmill: "Sawmill",
  blacksmith: "Blacksmith",
  smokehouse: "Smokehouse",
  creamery: "Creamery",
  brewer: "Brewer",
  cooper: "Cooper",
  tanner: "Tanner",
}

/** Recipe outputs and inputs. A good that is both is an output. These match the batches in trade.ts. */
const WORK_OUTPUT: Record<ShopSpecialty, readonly Good[]> = {
  sawmill: ["lumber"],
  blacksmith: ["iron-parts", "iron-tools"],
  smokehouse: ["cured-fish", "cured-meat"],
  creamery: ["cheese"],
  brewer: ["beer"],
  cooper: ["barrels"],
  tanner: ["leather"],
}

const WORK_INPUT: Record<ShopSpecialty, readonly Good[]> = {
  sawmill: ["wood"],
  blacksmith: ["coal", "wood", "iron", "iron-parts", "lumber"],
  smokehouse: ["fish", "meat", "wood", "salt", "barrels"],
  creamery: ["dairy", "wood", "salt"],
  brewer: ["grain", "wood"],
  cooper: ["wood", "iron-parts"],
  tanner: ["hide", "lime"],
}

/** What each shop sells. A supply that is also on this list is shown as goods. */
const SHOP_SHELF: Record<"baker" | "grocer" | "butcher" | "hardware" | "draper", readonly Good[]> = {
  baker: ["grain"],
  grocer: ["fruit", "vegetables", "spices", "salt"],
  butcher: ["meat", "fish", "dairy"],
  hardware: ["iron-tools", "iron-parts", "barrels"],
  draper: ["clothing", "leather", "shoes", "textiles"],
}

/** Grain plan, livestock plan, or no crops. Kept so a saved barn still has a layout. */
type Layout = "quarters" | "thirds" | "none"

export type FarmRecord = {
  structureId: number
  /** Person the current crop plan was rolled for. */
  owner: number
  layout: Layout
  uses: Crop[]
  /** Unused. Older barns stored an orchard age here. */
  fruitAge: number
  /** Flat prairie tiles counted each February after clearing. */
  prairie: number
  /** Flat prairie tiles in grain this year. */
  grainTiles: number
  /** Flat prairie tiles in fiber this year. Zero outside a fiber year. */
  fiberTiles: number
  /** Hill prairie, scrub, and one third of the flat prairie. */
  pastureTiles: number
  /** Average fertility of the flat prairie. Absent until the farm has flat prairie. */
  fertility?: number
  /** Average fertility of the pasture tiles. Absent until the farm has pasture. */
  pastureFertility?: number
  /** Hundredths of a ton sitting in the barn. */
  store: Record<Good, number>
  /** Dollars per ton the market paid for goods it is holding to resell. */
  cost?: Partial<Record<Good, number>>
  /** Hundredths an earlier month set aside to export. The next trade month returns them to the barn. */
  trade?: Partial<Record<Good, number>>
  /** Set once, the first month a workshop has an owner. */
  specialty?: ShopSpecialty
  /** Set once, the first month an open shop can afford a specialty. */
  retail?: "baker" | "grocer" | "butcher" | "hardware" | "draper"
  /** Large refill still short of half the shelf. A split delivery adds to `got` and scores once. */
  shelfEpisode?: Partial<Record<Good, { got: number; scored: boolean; debut: boolean }>>
  /** This good has already been lifted above half, so a later large refill can score. */
  shelfReady?: Partial<Record<Good, true>>
  /** This month's harvest that did not fit. The household can eat it without lowering the pile. */
  surplus?: Partial<Record<Good, number>>
  /** Dollars per ton this workshop posts for each output. */
  ask?: Partial<Record<Good, number>>
  /** Month the workshop took its specialty. Its prices are set again that month. */
  openMonth?: number
  /** Calendar year those prices were last set. */
  askYear?: number
}

export type Farms = {
  rows: FarmRecord[]
  /** Household heads of the founding families. Only these heads receive the starting pantry. */
  founding?: number[]
  /** Founding heads who have already received that pantry. */
  allotted?: number[]
  /** Founding heads whose first farmstead has already received the farm supplies. */
  supplied?: number[]
  /** A founding family has already received the sawpit tools. */
  sawpitTools?: boolean
}

type OwnerRow = { structureId: number; owner: number }

const FEBRUARY = 1
const APRIL = 3
const MAY = 4
const JULY = 6
const AUGUST = 7
const OCTOBER = 9
const NOVEMBER = 10
/** A forest tile can be cut while at least this many forest tiles remain. Woodland takes twice that. */
const FOREST_KEEP = 100
const WOODLAND_KEEP = FOREST_KEEP * 2
/** Flat prairie at or above this runs the grain plan. */
const GRAIN_FLAT = 50
/** Pasture at or above this raises livestock when the flat prairie is under the grain plan. */
const PASTURE_MIN = 40
/** Share of grain tiles grown as vegetables, and of pasture tiles grown as fruit. */
const GARDEN_SHARE = 0.01
/** Hundredths. One farmstead's fish for the year. */
const FISH_CAP = 1500

export function emptyFarms(): Farms {
  return { rows: [] }
}

/** Hundredths. A founding household opens with 1 t of grain, vegetables, and fruit, 2 t of dairy, 0.5 t of meat and fish, 0.1 t of salt, clothing, and shoes, and 30 t of wood. */
const HOUSEHOLD_START: Partial<Record<Good, number>> = {
  grain: 100,
  vegetables: 100,
  fruit: 100,
  dairy: 200,
  meat: 50,
  fish: 50,
  salt: 10,
  clothing: 10,
  shoes: 10,
  wood: 3000,
}

/** Hundredths. The first farmstead of a founding family opens with 0.1 t of leather, iron parts, and iron tools. */
const FARM_START: Partial<Record<Good, number>> = {
  leather: 10,
  "iron-parts": 10,
  "iron-tools": 10,
}

/** Hundredths. A sawpit occupied by a founding family opens with 0.1 t of iron tools. */
const SAWPIT_TOOLS = 10

/** Hundredths a market keeps on the shelf. One refill a month, in whole tons. */
export const SHELF_TARGET: Partial<Record<Good, number>> = {
  grain: 400,
  fruit: 500,
  vegetables: 500,
  meat: 200,
  fish: 200,
  dairy: 400,
  clothing: 100,
  shoes: 100,
  leather: 100,
  "iron-tools": 100,
  salt: 100,
  spices: 100,
  "iron-parts": 100,
  textiles: 100,
  barrels: 100,
}

/**
 * Dollars per ton the opening shelf is treated as having cost.
 * Half the old opening cost, so the starting stock sells for about half.
 * Later refills use what the market actually paid.
 */
const SHELF_OPEN_COST: Partial<Record<Good, number>> = {
  grain: 90,
  fruit: 23,
  vegetables: 20,
  meat: 100,
  fish: 50,
  dairy: 15,
  clothing: 2200,
  shoes: 900,
  leather: 600,
  "iron-tools": 250,
  salt: 45,
  spices: 250,
  "iron-parts": 350,
  textiles: 1700,
  barrels: 125,
}

function isHousehold(kind: Structure["kind"]): boolean {
  return kind === "farmstead" || kind === "shack" || kind === "market" || kind === "caravan-house" || kind === "wharf" || kind === "workshop" || kind === "sawpit" || kind === "shop"
}

function isBusiness(kind: Structure["kind"]): boolean {
  return kind === "market" || kind === "workshop" || kind === "caravan-house" || kind === "wharf" || kind === "sawpit" || kind === "shop"
}

function emptyStore(): Record<Good, number> {
  const store = {} as Record<Good, number>
  for (const good of GOODS) store[good] = 0
  return store
}

/**
 * February crop plan. Flat prairie of 50 or more is one third fallow and the rest grain.
 * A fiber year moves another third into fiber and leaves the remainder in grain.
 * Pasture is hill prairie, scrub, and that fallow third. Under 50 flat prairie, the farm
 * raises livestock only when the pasture is at least 40 tiles.
 */
export function planFarm(flatPrairie: number, hillPrairie: number, scrub: number, fiberYear: boolean): {
  layout: Layout
  uses: Crop[]
  grainTiles: number
  fiberTiles: number
  pastureTiles: number
} {
  const fallow = Math.floor(flatPrairie / 3)
  const pastureTiles = hillPrairie + scrub + fallow
  if (flatPrairie >= GRAIN_FLAT) {
    const fiberTiles = fiberYear ? fallow : 0
    const uses: Crop[] = ["grain"]
    if (fiberTiles > 0) uses.push("fiber")
    if (pastureTiles > 0) uses.push("livestock")
    return { layout: "thirds", uses, grainTiles: flatPrairie - fallow - fiberTiles, fiberTiles, pastureTiles }
  }
  if (pastureTiles >= PASTURE_MIN) return { layout: "thirds", uses: ["livestock"], grainTiles: 0, fiberTiles: 0, pastureTiles }
  return { layout: "none", uses: [], grainTiles: 0, fiberTiles: 0, pastureTiles }
}

/** Added to the fertility reading for this product only. 50 fertility and +20 pay at 0.70, and the sum may pass 100. */
function climateBonus(preset: PresetId, good: Good): number {
  if (preset === "mediterranean" && good === "fruit") return 20
  if (preset === "marine-west-coast" && (good === "livestock" || good === "dairy")) return 20
  if (preset === "humid-continental" && good === "grain") return 20
  if (preset === "tropical-savanna" && good === "fiber") return 20
  if (preset === "humid-subtropical" && (good === "grain" || good === "fiber")) return 10
  return 0
}

/**
 * Harvest this calendar month. The crop plan is taken in February, after clearing.
 * A farm settled later in the year has no crops until the next February.
 * Forest can be cut while 100 forest tiles remain, and woodland while 200 remain.
 * Two cut-points are spent, woodland before forest, and flat ground before hills.
 * A farmstead's April fish haul stops at 15 tons. Salt is taken in that same month.
 */
type Land = { feature: Uint8Array; fertility: Uint8Array; soilGain: Uint8Array; changed: boolean }

/** A trading post left empty by a move into a caravan house. Its barn is added to that house. */
function carriedPantry(
  farms: Farms,
  structures: readonly Structure[],
  ownerOf: Map<number, number>,
  idMap: Int32Array | null,
): Map<number, Record<Good, number>> {
  const kindOf = new Map(structures.map((structure) => [structure.id, structure.kind]))
  const into = new Map<number, Record<Good, number>>()
  for (const row of farms.rows) {
    if (kindOf.get(row.structureId) !== "trading-post") continue
    if ((ownerOf.get(row.structureId) ?? -1) >= 0) continue
    let head = row.owner
    if (idMap && head >= 0) head = head < idMap.length ? idMap[head] : -1
    if (head < 0) continue
    const house = structures.find((structure) => structure.kind === "caravan-house" && !structure.removing && (ownerOf.get(structure.id) ?? -1) === head)
    if (!house) continue
    const bag = into.get(house.id) ?? emptyStore()
    for (const good of GOODS) bag[good] += row.store[good] ?? 0
    into.set(house.id, bag)
  }
  return into
}

export function workFarms(
  farms: Farms,
  structures: readonly Structure[],
  owners: readonly OwnerRow[],
  terrain: Uint8Array,
  featureIn: Uint8Array,
  fertilityIn: Uint8Array,
  soilGainIn: Uint8Array,
  preset: PresetId,
  month: number,
  year: number,
  seed: string,
  idMap: Int32Array | null = null,
  saltYield = 0,
  openingRanks: readonly { id: ShopSpecialty; profit: number | null }[] = [],
  wealth: Int32Array | null = null,
  buildReserve: (structureId: number) => number = () => 0,
  shopRetail: ReadonlyMap<number, string> = new Map(),
  adultCost = 0,
): { farms: Farms; feature: Uint8Array; fertility: Uint8Array; soilGain: Uint8Array; changedLand: boolean } {
  const ownerOf = new Map(owners.map((row) => [row.structureId, row.owner]))
  const standing = structures.filter((structure) => {
    if (structure.removing) return false
    if (structure.pending) return (structure.kind === "caravan-house" || structure.kind === "wharf") && (ownerOf.get(structure.id) ?? -1) >= 0
    return structure.kind === "farmstead" || structure.kind === "shack" || structure.kind === "construction-office" || isBusiness(structure.kind)
  })
  const land: Land = { feature: featureIn, fertility: fertilityIn, soilGain: soilGainIn, changed: false }
  const writeLand = () => {
    if (land.changed) return
    land.feature = new Uint8Array(featureIn)
    land.fertility = new Uint8Array(fertilityIn)
    land.soilGain = new Uint8Array(soilGainIn)
    land.changed = true
  }

  const carried = carriedPantry(farms, structures, ownerOf, idMap)
  const founding = remapHeads(farms.founding, idMap)
  const allotted = new Set(remapHeads(farms.allotted, idMap))
  const supplied = new Set(remapHeads(farms.supplied, idMap))
  const rows: FarmRecord[] = []
  for (const structure of standing) {
    const owner = ownerOf.get(structure.id) ?? -1
    const previous = farms.rows.find((row) => row.structureId === structure.id)
    let record: FarmRecord | null = previous
      ? {
          ...previous,
          uses: [...previous.uses],
          store: { ...emptyStore(), ...previous.store },
          trade: previous.trade ? { ...previous.trade } : undefined,
          ask: previous.ask ? { ...previous.ask } : undefined,
        }
      : null
    if (record) {
      for (const good of GOODS) if (!Number.isFinite(record.store[good])) record.store[good] = 0
    }
    if (record && idMap && record.owner >= 0) record.owner = record.owner < idMap.length ? idMap[record.owner] : -1
    if (owner < 0) {
      if (structure.kind === "construction-office") {
        if (!record) record = stockRecord(structure, -1, seed)
        rows.push(record)
      } else if (record) rows.push(record)
      continue
    }
    if (!record) record = structure.kind === "farmstead" ? rollRecord(structure, land, preset, owner, seed, year, month) : stockRecord(structure, owner, seed)
    if (structure.kind === "sawpit" && !record.specialty) {
      record.specialty = "sawmill"
      record.openMonth = month
    }
    if (structure.kind === "workshop" && !record.specialty) {
      const chosen = shopRetail.get(structure.id)
      if (chosen && (CRAFT_IDS as readonly string[]).includes(chosen)) {
        record.specialty = chosen as ShopSpecialty
        record.openMonth = month
      } else {
        const purse = wealth && owner >= 0 && owner < wealth.length ? wealth[owner] ?? 0 : 0
        const cash = purse - Math.max(0, buildReserve(structure.id))
        const affordable = openingRanks.filter((specialty) => canFoundShop(specialty.id, cash))
        record.specialty = pickShopSpecialty(affordable, structure.id, seed, year, month, adultCost) ?? undefined
        if (record.specialty) record.openMonth = month
      }
    }
    if (structure.kind === "shop" && !record.retail) {
      const chosen = shopRetail.get(structure.id)
      if (chosen === "baker" || chosen === "grocer" || chosen === "butcher" || chosen === "hardware" || chosen === "draper") record.retail = chosen
    }
    if (structure.kind !== "farmstead") {
      record.owner = owner
      const brought = carried.get(structure.id)
      if (brought) for (const good of GOODS) record.store[good] = (record.store[good] ?? 0) + brought[good]
      rows.push(record)
      continue
    }
    record.owner = owner
    const harvest = monthWork(structure, record, terrain, land, preset, month, year, seed, writeLand, saltYield)
    rows.push(harvest.record)
  }
  settleAllotment(rows, farms.rows, structures, founding, allotted, idMap)
  settleFarmSupplies(rows, structures, founding, supplied)
  const sawpitTools = settleSawpitTools(rows, structures, founding, farms.sawpitTools === true)
  return { farms: { rows, founding, allotted: [...allotted], supplied: [...supplied], sawpitTools }, feature: land.feature, fertility: land.fertility, soilGain: land.soilGain, changedLand: land.changed }
}

function remapHeads(ids: readonly number[] | undefined, idMap: Int32Array | null): number[] {
  if (!ids) return []
  const next: number[] = []
  for (const id of ids) {
    const mapped = idMap && id >= 0 ? (id < idMap.length ? idMap[id] : -1) : id
    if (mapped >= 0) next.push(mapped)
  }
  return next
}

/** Founding heads receive the pantry once. A later move carries what is left of it. */
function settleAllotment(
  rows: FarmRecord[],
  previous: readonly FarmRecord[],
  structures: readonly Structure[],
  founding: readonly number[],
  allotted: Set<number>,
  idMap: Int32Array | null,
) {
  const kindOf = new Map(structures.map((structure) => [structure.id, structure.kind]))
  const entitled = new Set(founding)
  const priorByOwner = new Map<number, FarmRecord>()
  for (const row of previous) {
    let owner = row.owner
    if (idMap && owner >= 0) owner = owner < idMap.length ? idMap[owner] : -1
    if (owner >= 0) priorByOwner.set(owner, row)
  }
  const taken = new Map<number, Partial<Record<Good, number>>>()
  for (const record of rows) {
    const kind = kindOf.get(record.structureId)
    if (!kind || !isHousehold(kind) || record.owner < 0 || !entitled.has(record.owner)) continue
    if (!allotted.has(record.owner)) {
      for (const good of GOODS) record.store[good] = (record.store[good] ?? 0) + (HOUSEHOLD_START[good] ?? 0)
      allotted.add(record.owner)
      continue
    }
    const prior = priorByOwner.get(record.owner)
    if (!prior || prior.structureId === record.structureId) continue
    const bag: Partial<Record<Good, number>> = {}
    for (const good of GOODS) {
      const start = HOUSEHOLD_START[good] ?? 0
      if (start <= 0) continue
      const move = Math.min(prior.store[good] ?? 0, start)
      if (move <= 0) continue
      bag[good] = move
      record.store[good] = (record.store[good] ?? 0) + move
    }
    taken.set(prior.structureId, bag)
  }
  for (const record of rows) {
    const bag = taken.get(record.structureId)
    if (!bag) continue
    for (const good of GOODS) {
      const move = bag[good] ?? 0
      if (move > 0) record.store[good] = Math.max(0, (record.store[good] ?? 0) - move)
    }
  }
}

/** A founding family receives the farm supplies once, on the first farmstead it occupies. Later farmsteads start empty. */
function settleFarmSupplies(
  rows: FarmRecord[],
  structures: readonly Structure[],
  founding: readonly number[],
  supplied: Set<number>,
) {
  const kindOf = new Map(structures.map((structure) => [structure.id, structure.kind]))
  const entitled = new Set(founding)
  for (const record of rows) {
    if (kindOf.get(record.structureId) !== "farmstead" || record.owner < 0 || !entitled.has(record.owner) || supplied.has(record.owner)) continue
    for (const good of GOODS) record.store[good] = (record.store[good] ?? 0) + (FARM_START[good] ?? 0)
    supplied.add(record.owner)
  }
}

/** A founding family receives the sawpit tools once. A later family does not. The tools stay on the sawpit. */
function settleSawpitTools(
  rows: FarmRecord[],
  structures: readonly Structure[],
  founding: readonly number[],
  granted: boolean,
): boolean {
  if (granted) return true
  const kindOf = new Map(structures.map((structure) => [structure.id, structure.kind]))
  const entitled = new Set(founding)
  for (const record of rows) {
    if (kindOf.get(record.structureId) !== "sawpit" || record.owner < 0 || !entitled.has(record.owner)) continue
    record.store["iron-tools"] = (record.store["iron-tools"] ?? 0) + SAWPIT_TOOLS
    return true
  }
  return false
}

function rollRecord(
  structure: Structure,
  land: Land,
  _preset: PresetId,
  owner: number,
  _seed: string,
  _year: number,
  _month: number,
): FarmRecord {
  const prairie = tilesWhere(structure.tiles, land.feature, Feature.Prairie)
  return {
    structureId: structure.id,
    owner,
    layout: "none",
    uses: [],
    fruitAge: -1,
    prairie: prairie.length,
    grainTiles: 0,
    fiberTiles: 0,
    pastureTiles: 0,
    store: openingStore(structure.kind),
  }
}

function stockRecord(structure: Structure, owner: number, _seed: string): FarmRecord {
  return {
    structureId: structure.id,
    owner,
    layout: "none",
    uses: [],
    fruitAge: -1,
    prairie: 0,
    grainTiles: 0,
    fiberTiles: 0,
    pastureTiles: 0,
    store: openingStore(structure.kind),
    cost: structure.kind === "market" ? { ...SHELF_OPEN_COST } : undefined,
  }
}

/** Logit among the specialties this purse can found. The land and the build are already sunk, so the score is the profit alone. A blank profit stays in at three years of keep. */
export function pickShopSpecialty(
  ranked: readonly { id: ShopSpecialty; profit: number | null }[],
  structureId: number,
  seed: string,
  year: number,
  month: number,
  adultCost = 0,
): ShopSpecialty | null {
  const open = ranked.filter((specialty) => keepsProfit(specialty.profit, adultCost))
  if (open.length === 0) return null
  const roll = mulberry32(hashSeed(`${seed}:shop:${structureId}:${year}:${month}`))()
  return logitPick(
    open.map((specialty) => ({ item: specialty.id, score: foundingScore(specialty.profit, 0, adultCost) })),
    adultCost,
    roll,
  )
}

/** Dollars that must remain after the plot, the man-hours, and the materials. */
export function craftPurse(specialty: ShopSpecialty): number {
  return SHOP_PURSE[specialty]
}

const SHOP_PURSE: Record<ShopSpecialty, number> = {
  sawmill: 1000,
  blacksmith: 5000,
  smokehouse: 1000,
  creamery: 1000,
  brewer: 1000,
  cooper: 1000,
  tanner: 1000,
}

function canFoundShop(specialty: ShopSpecialty, cash: number): boolean {
  return cash >= SHOP_PURSE[specialty]
}

function openingStore(kind: Structure["kind"]): Record<Good, number> {
  const store = emptyStore()
  if (kind === "market") {
    for (const good of GOODS) {
      const target = SHELF_TARGET[good]
      if (target) store[good] = Math.max(store[good], target)
    }
  }
  return store
}

function monthWork(
  structure: Structure,
  record: FarmRecord,
  terrain: Uint8Array,
  land: Land,
  preset: PresetId,
  month: number,
  year: number,
  seed: string,
  writeLand: () => void,
  saltYield = 0,
): { record: FarmRecord } {
  const next = record
  if (!Number.isFinite(next.prairie)) next.prairie = 0
  if (!Number.isFinite(next.grainTiles)) next.grainTiles = 0
  if (!Number.isFinite(next.fiberTiles)) next.fiberTiles = 0
  if (!Number.isFinite(next.pastureTiles)) next.pastureTiles = 0
  next.uses = withLivestock(next.uses)
  const feature = () => land.feature
  const bucket = emptyStore()

  if (month === FEBRUARY) {
    const cut = clearCover(structure.tiles, terrain, feature())
    for (const tile of structure.tiles) {
      if (cut.has(tile)) continue
      if (feature()[tile] === Feature.Woodland) bucket.wood += 10
      else if (feature()[tile] === Feature.Forest) bucket.wood += 20
    }
    for (const tile of cut) bucket.wood += feature()[tile] === Feature.Forest ? 500 : 200
    if (cut.size > 0) {
      writeLand()
      for (const tile of cut) land.feature[tile] = Feature.Prairie
    }
    const counted = countFields(structure.tiles, terrain, feature(), land.fertility)
    const fiberYear = counted.flatPrairie >= GRAIN_FLAT && mulberry32(hashSeed(`${seed}:fiber:${structure.id}:${year}`))() < 0.1
    const plan = planFarm(counted.flatPrairie, counted.hillPrairie, counted.scrub, fiberYear)
    next.prairie = counted.flatPrairie
    next.fertility = counted.grainFertility
    next.pastureFertility = counted.pastureFertility
    next.grainTiles = plan.grainTiles
    next.fiberTiles = plan.fiberTiles
    next.pastureTiles = plan.pastureTiles
    next.layout = plan.layout
    next.uses = plan.uses
    next.fruitAge = -1
  }

  const grainTiles = next.grainTiles
  const fiberTiles = next.fiberTiles
  const pastureTiles = next.pastureTiles
  if (next.fertility !== undefined && grainTiles > 0 && month === OCTOBER) pile(bucket, "grain", grainTiles, 3, next.fertility, preset)
  if (next.fertility !== undefined && fiberTiles > 0 && month === OCTOBER) {
    pile(bucket, "fiber", fiberTiles, 1, next.fertility, preset)
    pile(bucket, "wax", fiberTiles, 0.5, next.fertility, preset)
  }
  if (next.fertility !== undefined && grainTiles > 0 && month === JULY) pile(bucket, "vegetables", grainTiles * GARDEN_SHARE, 20, next.fertility, preset)
  if (next.pastureFertility !== undefined && next.uses.includes("livestock") && pastureTiles > 0 && month === AUGUST) {
    pile(bucket, "fruit", pastureTiles * GARDEN_SHARE, 20, next.pastureFertility, preset)
  }
  if (next.pastureFertility !== undefined) tendHerd(next, bucket, pastureTiles, next.pastureFertility, preset, month)

  if (month === AUGUST) {
    for (const tile of structure.tiles) if (feature()[tile] === Feature.Woodland) bucket.fruit += 0.1
  }
  if (month === JULY) {
    for (const tile of structure.tiles) if (feature()[tile] === Feature.Forest) bucket.vegetables += 0.1
  }
  if (month === NOVEMBER) {
    for (const tile of structure.tiles) {
      if (feature()[tile] === Feature.Woodland) {
        bucket.meat += 0.1
        bucket.hide += 0.1
      } else if (feature()[tile] === Feature.Forest) {
        bucket.meat += 0.1
        bucket.hide += 0.1
      } else if (feature()[tile] === Feature.Wetland) bucket.meat += 0.1
    }
  }
  if (month === OCTOBER) {
    for (const tile of structure.tiles) if (feature()[tile] === Feature.Wetland) bucket.fiber += 0.2
  }
  if (month === APRIL) {
    let sea = false
    for (const tile of structure.tiles) {
      if (terrain[tile] === Terrain.Sea) {
        bucket.fish += 10
        sea = true
      } else if (terrain[tile] === Terrain.Fresh) bucket.fish += 5
    }
    if (bucket.fish > FISH_CAP) bucket.fish = FISH_CAP
    if (sea) next.store.salt += saltYield
  }

  const rng = mulberry32(hashSeed(`${seed}:harvest:${structure.id}:${year}:${month}`))
  const surplus: Partial<Record<Good, number>> = {}
  for (const good of GOODS) {
    const gained = keep(bucket[good], rng)
    if (gained <= 0) continue
    const cap = FARM_STORE_CAP[good]
    if (cap === undefined) {
      next.store[good] += gained
      continue
    }
    const room = Math.max(0, cap - (next.store[good] ?? 0))
    const kept = Math.min(gained, room)
    next.store[good] += kept
    if (gained > kept) surplus[good] = gained - kept
  }
  next.surplus = surplus
  return { record: next }
}

/** A saved meat or dairy plan is one livestock share. */
function withLivestock(uses: readonly string[]): Crop[] {
  const kept: Crop[] = []
  let herd = false
  for (const crop of uses) {
    if (crop === "dairy" || crop === "meat" || crop === "livestock") {
      herd = true
      continue
    }
    if ((CROPS as readonly string[]).includes(crop) && !kept.includes(crop as Crop)) kept.push(crop as Crop)
  }
  if (herd) kept.push("livestock")
  return kept
}

/** May milks the herd already on hand and shears 0.01 t of raw fiber per ton. November adds births and slaughters anything above 1 t per 40 pasture tiles. */
function tendHerd(record: FarmRecord, bucket: Record<Good, number>, tiles: number, average: number, preset: PresetId, month: number) {
  if (!record.uses.includes("livestock")) return
  const areas = Math.floor(tiles / 40)
  const factor = (good: Good) => (average + climateBonus(preset, good)) / 100
  if (month === MAY) {
    const herd = record.store.livestock ?? 0
    bucket.dairy += herd * 5 * factor("dairy")
    bucket.fiber += herd * 0.01
  }
  if (month !== NOVEMBER) return
  const born = areas * 0.5 * factor("livestock") * TON
  const cap = areas * TON
  const next = (record.store.livestock ?? 0) + born
  const kept = Math.min(next, cap)
  record.store.livestock = kept
  const slaughtered = next - kept
  bucket.meat += slaughtered * 0.5
  bucket.hide += slaughtered * 0.1
  bucket.wax += slaughtered * 0.05
}

function pile(bucket: Record<Good, number>, good: Good, count: number, perTile: number, average: number, preset: PresetId) {
  const factor = (average + climateBonus(preset, good)) / 100
  bucket[good] += perTile * count * factor
}

/** Sums under a tenth of a ton are one roll for that tenth. Larger sums are whole hundredths. */
function keep(amount: number, rng: () => number): number {
  if (amount <= 0) return 0
  if (amount >= TENTH) return Math.round(amount)
  return rng() < amount / TENTH ? TENTH : 0
}

function tilesWhere(tiles: readonly number[], feature: Uint8Array, kind: FeatureId): number[] {
  const found: number[] = []
  for (const tile of tiles) if (feature[tile] === kind) found.push(tile)
  return found
}

function sumFertility(tiles: readonly number[], fertility: Uint8Array): number {
  let sum = 0
  for (const tile of tiles) sum += fertility[tile]
  return sum
}

/**
 * Flat woods are cut before hill woods. Woodland spends its point before forest.
 * A cover can be cut while the farm still has its keep: 200 woodland or 100 forest.
 */
function clearCover(tiles: readonly number[], terrain: Uint8Array, feature: Uint8Array): Set<number> {
  const flatWood: number[] = []
  const hillWood: number[] = []
  const flatForest: number[] = []
  const hillForest: number[] = []
  let woodland = 0
  let forest = 0
  for (const tile of tiles) {
    const cover = feature[tile]
    const ground = terrain[tile]
    if (cover === Feature.Woodland) {
      woodland += 1
      if (ground === Terrain.Flat) flatWood.push(tile)
      else if (ground === Terrain.Hill) hillWood.push(tile)
    } else if (cover === Feature.Forest) {
      forest += 1
      if (ground === Terrain.Flat) flatForest.push(tile)
      else if (ground === Terrain.Hill) hillForest.push(tile)
    }
  }
  const cut = new Set<number>()
  let points = 2
  const take = (list: number[], cost: number, kind: "woodland" | "forest") => {
    while (points >= cost && list.length > 0) {
      const have = kind === "woodland" ? woodland : forest
      if (have < (kind === "woodland" ? WOODLAND_KEEP : FOREST_KEEP)) return
      cut.add(list.shift() as number)
      points -= cost
      if (kind === "woodland") woodland -= 1
      else forest -= 1
    }
  }
  take(flatWood, 1, "woodland")
  take(hillWood, 1, "woodland")
  take(flatForest, 2, "forest")
  take(hillForest, 2, "forest")
  return cut
}

function countFields(tiles: readonly number[], terrain: Uint8Array, feature: Uint8Array, fertility: Uint8Array): {
  flatPrairie: number
  hillPrairie: number
  scrub: number
  grainFertility?: number
  pastureFertility?: number
} {
  const flat: number[] = []
  const hill: number[] = []
  const scrub: number[] = []
  for (const tile of tiles) {
    const cover = feature[tile]
    const ground = terrain[tile]
    if (cover === Feature.Scrub) scrub.push(tile)
    if (cover !== Feature.Prairie) continue
    if (ground === Terrain.Flat) flat.push(tile)
    else if (ground === Terrain.Hill) hill.push(tile)
  }
  const fallow = Math.floor(flat.length / 3)
  const pastureCount = hill.length + scrub.length + fallow
  const grainFertility = flat.length > 0 ? sumFertility(flat, fertility) / flat.length : undefined
  const pastureFertility = pastureCount > 0
    ? (sumFertility(hill, fertility) + sumFertility(scrub, fertility) + (grainFertility ?? 0) * fallow) / pastureCount
    : undefined
  return { flatPrairie: flat.length, hillPrairie: hill.length, scrub: scrub.length, grainFertility, pastureFertility }
}

export function productionLines(
  structure: Structure,
  farms: Farms,
  people: People | null,
  terrain: Uint8Array = new Uint8Array(),
  feature: Uint8Array = new Uint8Array(),
): PropertyLine[] {
  if (structure.kind === "construction-office") return supplyLines(structure, farms)
  if (structure.pending) return []
  const record = farms.rows.find((row) => row.structureId === structure.id)
  if (!record || record.owner < 0) return []
  const lines: PropertyLine[] = []
  if (record.specialty) lines.push({ label: "Specialty", value: SHOP_LABEL[record.specialty] })
  if (record.ask) {
    const posted: string[] = []
    for (const good of GOODS) {
      const price = record.ask[good]
      if (price == null) continue
      posted.push(`${GOOD_LABEL[good]} $${price.toLocaleString("en-US")}`)
    }
    if (posted.length > 0) lines.push({ label: "Ask", value: posted.join(", ") })
  }
  if (structure.kind === "farmstead") {
    const fertilityText = (value: number | undefined) => (value === undefined ? "—" : value.toLocaleString("en-US", { maximumFractionDigits: 1 }))
    lines.push({ label: "Flat prairie", value: `${record.prairie ?? 0}` })
    lines.push({ label: "Grain tiles", value: `${record.grainTiles ?? 0}` })
    lines.push({ label: "Grain fertility", value: fertilityText(record.fertility) })
    lines.push({ label: "Pasture tiles", value: `${record.pastureTiles ?? 0}` })
    lines.push({ label: "Pasture fertility", value: fertilityText(record.pastureFertility) })
    lines.push({ label: "Raw fiber year", value: (record.fiberTiles ?? 0) > 0 ? "Yes" : "No" })
    lines.push({ label: "Crops", value: cropLine(record) })
  }
  const made = madeHere(structure, record, terrain, feature)
  const consumed = usedHere(structure, record)
  const sold = soldHere(structure, record)
  for (const good of GOODS) {
    if (record.store[good] <= 0) continue
    const group = sold.has(good) ? "Goods" : made.has(good) ? "Outputs" : consumed.has(good) ? "Inputs" : "Supplies"
    lines.push({ label: GOOD_LABEL[good], value: formatTons(record.store[good]), group })
  }
  if (people) lines.push({ label: "Yearly need", value: yearlyNeed(people, record.owner, structure.kind === "farmstead") })
  return lines
}

/** Goods this building makes. A sawpit is a sawmill. A farm's list follows its crops and its land. */
function madeHere(structure: Structure, record: FarmRecord, terrain: Uint8Array, feature: Uint8Array): Set<Good> {
  const made = new Set<Good>()
  const craft = structure.kind === "sawpit" ? "sawmill" : record.specialty
  if (craft) for (const good of WORK_OUTPUT[craft]) made.add(good)
  if (structure.kind !== "farmstead") return made
  made.add("spun-thread")
  if (record.uses.includes("grain") || record.uses.includes("fiber")) made.add("grain")
  if (record.uses.includes("fiber") || (record.fiberTiles ?? 0) > 0) {
    made.add("fiber")
    made.add("wax")
  }
  if ((record.grainTiles ?? 0) > 0) {
    made.add("vegetables")
    made.add("spices")
  }
  if (record.uses.includes("livestock") && (record.pastureTiles ?? 0) > 0) {
    made.add("fruit")
    made.add("dried-fruit")
  }
  if (record.uses.includes("livestock")) {
    made.add("livestock")
    made.add("dairy")
    made.add("fiber")
    made.add("meat")
    made.add("hide")
    made.add("wax")
  }
  for (const tile of structure.tiles) {
    const ground = terrain[tile]
    if (ground === Terrain.Sea) {
      made.add("fish")
      made.add("salt")
    } else if (ground === Terrain.Fresh) made.add("fish")
    const cover = feature[tile]
    if (cover === Feature.Woodland) {
      made.add("wood")
      made.add("fruit")
      made.add("dried-fruit")
      made.add("meat")
      made.add("hide")
    } else if (cover === Feature.Forest) {
      made.add("wood")
      made.add("vegetables")
      made.add("meat")
      made.add("hide")
    } else if (cover === Feature.Wetland) {
      made.add("meat")
      made.add("fiber")
    }
  }
  return made
}

/** Recipe inputs that are not themselves outputs. */
function usedHere(structure: Structure, record: FarmRecord): Set<Good> {
  const used = new Set<Good>()
  const craft = structure.kind === "sawpit" ? "sawmill" : record.specialty
  if (!craft) return used
  for (const good of WORK_INPUT[craft]) used.add(good)
  return used
}

/** Shelf lines. A shop's list is its specialty. The market stocks every shelf good. */
function soldHere(structure: Structure, record: FarmRecord): Set<Good> {
  const sold = new Set<Good>()
  if (structure.kind === "shop" && record.retail) for (const good of SHOP_SHELF[record.retail]) sold.add(good)
  if (structure.kind === "market") for (const good of Object.keys(SHELF_TARGET) as Good[]) sold.add(good)
  return sold
}

/** The office pantry. Empty until construction supplies are stocked. */
function supplyLines(structure: Structure, farms: Farms): PropertyLine[] {
  const record = farms.rows.find((row) => row.structureId === structure.id)
  const lines: PropertyLine[] = []
  if (record) {
    for (const good of GOODS) {
      if ((record.store[good] ?? 0) <= 0) continue
      lines.push({ label: GOOD_LABEL[good], value: formatTons(record.store[good]), group: "Supplies" })
    }
  }
  if (lines.length === 0) lines.push({ label: "Supplies", value: "None" })
  return lines
}

/** The owner's living household: self, a living spouse, and their unmarried children. */
export function familyPortions(people: People, owner: number): { scale: number; adults: number; children: number } {
  const empty = { scale: 0, adults: 0, children: 0 }
  if (owner < 0 || owner >= people.age.length || people.alive[owner] === 0) return empty
  const mate = people.spouse[owner]
  const spouse = mate >= 0 && mate < people.alive.length && people.alive[mate] !== 0 ? mate : -1
  const members = [owner]
  if (spouse >= 0) members.push(spouse)
  for (let i = 0; i < people.age.length; i++) {
    if (people.alive[i] === 0 || i === owner || i === spouse || people.spouse[i] >= 0) continue
    const mother = people.mother[i]
    const father = people.father[i]
    if (mother === owner || father === owner || (spouse >= 0 && (mother === spouse || father === spouse))) members.push(i)
  }
  let scale = 0
  let adults = 0
  let children = 0
  for (const id of members) {
    const age = people.age[id] ?? 0
    scale += portion(age)
    if (age >= 13) adults += 1
    else children += 1
  }
  return { scale, adults, children }
}

function cropLine(record: FarmRecord): string {
  if (!record.uses.includes("grain") && !record.uses.includes("livestock")) return "None"
  const names: string[] = []
  if (record.uses.includes("grain")) names.push("Grain")
  if (record.uses.includes("fiber")) names.push("Raw Fiber")
  if (record.uses.includes("grain")) names.push("Fallow")
  if (record.uses.includes("livestock")) names.push("Livestock")
  return names.join(", ")
}

function yearlyNeed(people: People, owner: number, farmstead: boolean): string {
  const family = familyPortions(people, owner)
  if (family.scale <= 0) return "—"
  const protein = `${formatNeed(family.scale * 0.1)} meat or fish, or ${formatNeed(family.scale * 0.4)} dairy`
  const grain = `${formatNeed(family.scale * 0.2)} grain`
  if (farmstead) return `${protein} · ${grain}`
  return `${protein} · ${formatNeed(family.scale * 0.2)} fruit or vegetables · ${grain}`
}

function portion(age: number): number {
  if (age <= 5) return 0.5
  if (age <= 12) return 0.75
  return 1
}

export function formatTons(hundredths: number): string {
  const tons = hundredths / 100
  return `${tons.toLocaleString("en-US", { maximumFractionDigits: 2 })} t`
}

function formatNeed(tons: number): string {
  return `${tons.toLocaleString("en-US", { maximumFractionDigits: 3 })} t`
}
