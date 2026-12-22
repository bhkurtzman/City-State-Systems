import { wharfBill, type Structure } from "@/lib/buildings"
import { HIRE_MAX_AGE, type Hire } from "@/lib/construction"
import type { PropertyLine } from "@/lib/land"
import { noteOperatingIncome, OCCUPATION, Sex, type People } from "@/lib/people"
import { formatTons, GOOD_LABEL, type Good } from "@/lib/produce"
import { hashSeed, mulberry32 } from "@/lib/noise"

const YEARLY_HOURS = 1200
const HIRE_MIN_AGE = 18
const TON = 100

/** The cog, paid once when the family takes the wharf. */
export const COG_PRICE = 5000
/** A foreign sailor. Hired only after the local search leaves the seat empty. */
export const FOREIGN_HAND_WAGE = 400
/** A foreign mate. */
export const FOREIGN_MATE_WAGE = 600
/** Tons each way once the cog has a full crew. */
export const WHARF_WAY = 40
/** Added to the coastal ask or bid on every ton the cog carries. */
export const COASTAL_FEE = 10
const HANDS = 5

/** Regional bases for the wharf's own stores. Wax is coastal only. */
const BASE_PRICE: Partial<Record<Good, number>> = {
  wood: 15,
  lumber: 40,
  "iron-parts": 700,
  barrels: 250,
  "spun-thread": 1800,
  textiles: 3400,
  wax: 700,
  beer: 100,
  grain: 180,
  cheese: 350,
  "cured-fish": 200,
  "cured-meat": 400,
}

/** Whole tons put aboard with the cog. */
const OPENING_STORES: readonly { good: Good; hundredths: number }[] = [
  { good: "barrels", hundredths: 10 * TON },
  { good: "spun-thread", hundredths: TON },
  { good: "textiles", hundredths: TON },
  { good: "wax", hundredths: TON },
  { good: "lumber", hundredths: TON },
  { good: "iron-parts", hundredths: TON },
  { good: "beer", hundredths: TON },
  { good: "grain", hundredths: TON },
  { good: "cheese", hundredths: TON },
  { good: "cured-fish", hundredths: TON },
]

export type WharfNeed = { good: Good; hundredths: number }

export type WharfHouse = {
  structureId: number
  spent: number
  needs: WharfNeed[]
  /** The cog has been paid for. */
  cog: boolean
  /** The opening stores and construction goods have been bought. */
  stocked: boolean
  crew: Hire[]
  mate: Hire | null
  foreignHands: number
  foreignMate: boolean
  officeId: number | null
  /** Man-hours the building needs, including wetland tiles. */
  hours: number
}

export function emptyWharves(): WharfHouse[] {
  return []
}

export function sailorIds(houses: readonly WharfHouse[]): Set<number> {
  const ids = new Set<number>()
  for (const house of houses) {
    for (const hire of house.crew) ids.add(hire.id)
    if (house.mate) ids.add(house.mate.id)
  }
  return ids
}

export function basePrice(good: Good): number | null {
  return BASE_PRICE[good] ?? null
}

/** The cheaper of the town quote and the foreign base. */
export function cheaper(good: Good, town: number | undefined): number {
  const base = basePrice(good)
  if (base === null) return Math.max(0, town ?? 0)
  if (town === undefined || !Number.isFinite(town)) return base
  return Math.min(Math.max(0, town), base)
}

function priced(prices: Partial<Record<Good, number>>, items: readonly { good: Good; hundredths: number }[]): number {
  let total = 0
  for (const item of items) total += Math.round((cheaper(item.good, prices[item.good]) * item.hundredths) / TON)
  return total
}

export function wharfLabor(wage: number, terrain: Uint8Array, feature: Uint8Array, tiles: readonly number[]): number {
  const bill = wharfBill(terrain, feature, tiles)
  return Math.round((Math.max(0, wage) / YEARLY_HOURS) * bill.hours)
}

/** Labor and construction goods. The cog, stores, and wages stay out of the founding annuity. */
export function wharfBuildCash(prices: Partial<Record<Good, number>>, wage: number, terrain: Uint8Array, feature: Uint8Array, tiles: readonly number[]): number {
  const bill = wharfBill(terrain, feature, tiles)
  return wharfLabor(wage, terrain, feature, tiles) + priced(prices, [
    { good: "wood", hundredths: bill.wood },
    { good: "lumber", hundredths: bill.lumber },
    { good: "iron-parts", hundredths: bill.parts },
  ])
}

/** One year of a full foreign crew. The opening test uses this even when local men later take the seats. */
export function foreignCrewBill(): number {
  return HANDS * FOREIGN_HAND_WAGE + FOREIGN_MATE_WAGE
}

/** Dollars the purse must hold besides the land: construction, the cog, the first stores, and a year of foreign wages. */
export function wharfMoveInCash(prices: Partial<Record<Good, number>>, wage: number, terrain: Uint8Array, feature: Uint8Array, tiles: readonly number[]): number {
  return wharfBuildCash(prices, wage, terrain, feature, tiles) + COG_PRICE + priced(prices, OPENING_STORES) + foreignCrewBill()
}

export function isBuilt(house: WharfHouse): boolean {
  return house.cog && house.spent >= house.hours && house.needs.every((need) => need.hundredths <= 0)
}

export function crewCount(house: WharfHouse): number {
  return house.crew.length + house.foreignHands + (house.mate ? 1 : 0) + (house.foreignMate ? 1 : 0)
}

/** Forty tons each way once the building, the cog, and all six hands are aboard. */
export function canSail(house: WharfHouse): boolean {
  return isBuilt(house) && crewCount(house) >= HANDS + 1
}

export function openingBill(terrain: Uint8Array, feature: Uint8Array, tiles: readonly number[]): { stores: readonly { good: Good; hundredths: number }[]; build: WharfNeed[]; hours: number } {
  const bill = wharfBill(terrain, feature, tiles)
  return {
    stores: OPENING_STORES,
    build: [
      { good: "wood", hundredths: bill.wood },
      { good: "lumber", hundredths: bill.lumber },
      { good: "iron-parts", hundredths: bill.parts },
    ],
    hours: bill.hours,
  }
}

/** January draws. Barrels are kept up toward 10 t by the reorder, after this ton is used. */
export function januaryDraw(structureId: number, year: number, seed: string): { good: Good; hundredths: number }[] {
  const roll = mulberry32(hashSeed(`${seed}:wharf-parts:${structureId}:${year}`))()
  const draw: { good: Good; hundredths: number }[] = [
    { good: "barrels", hundredths: TON },
    { good: "spun-thread", hundredths: 40 },
    { good: "textiles", hundredths: 20 },
    { good: "wax", hundredths: 20 },
    { good: "lumber", hundredths: TON },
  ]
  if (roll < 0.5) draw.push({ good: "iron-parts", hundredths: 10 })
  return draw
}

/** One sailing. Preserved meat uses whichever pile can spare a tenth. */
export const SAIL_BEER = TON
export const SAIL_GRAIN = 10
export const SAIL_CHEESE = 10
export const SAIL_MEAT = 10

export function fuelReady(store: Partial<Record<Good, number>>): boolean {
  if ((store.beer ?? 0) < SAIL_BEER) return false
  if ((store.grain ?? 0) < SAIL_GRAIN) return false
  if ((store.cheese ?? 0) < SAIL_CHEESE) return false
  return (store["cured-fish"] ?? 0) >= SAIL_MEAT || (store["cured-meat"] ?? 0) >= SAIL_MEAT
}

export function burnFuel(store: Partial<Record<Good, number>>) {
  store.beer = Math.max(0, (store.beer ?? 0) - SAIL_BEER)
  store.grain = Math.max(0, (store.grain ?? 0) - SAIL_GRAIN)
  store.cheese = Math.max(0, (store.cheese ?? 0) - SAIL_CHEESE)
  const fish = store["cured-fish"] ?? 0
  const meat = store["cured-meat"] ?? 0
  if (fish >= SAIL_MEAT && (meat < SAIL_MEAT || fish <= meat)) store["cured-fish"] = fish - SAIL_MEAT
  else store["cured-meat"] = Math.max(0, meat - SAIL_MEAT)
}

/**
 * Whole tons to buy while the ship can still sail.
 * Fuel is reordered under two sailings. The yearly pile is reordered under its next draw.
 * Barrels are topped back toward 10 t. Cured fish stands in until the caller picks the cheaper meat.
 */
export function restockWants(store: Partial<Record<Good, number>>): Good[] {
  const wants: Good[] = []
  if ((store.barrels ?? 0) < 10 * TON) wants.push("barrels")
  if ((store["spun-thread"] ?? 0) < 40) wants.push("spun-thread")
  if ((store.textiles ?? 0) < 20) wants.push("textiles")
  if ((store.wax ?? 0) < 20) wants.push("wax")
  if ((store.lumber ?? 0) < TON) wants.push("lumber")
  if ((store["iron-parts"] ?? 0) < 10) wants.push("iron-parts")
  if ((store.beer ?? 0) < SAIL_BEER * 2) wants.push("beer")
  if ((store.grain ?? 0) < SAIL_GRAIN * 2) wants.push("grain")
  if ((store.cheese ?? 0) < SAIL_CHEESE * 2) wants.push("cheese")
  if ((store["cured-fish"] ?? 0) + (store["cured-meat"] ?? 0) < SAIL_MEAT * 2) wants.push("cured-fish")
  return wants
}

/** Fuel tons still short of one sailing. The backup buy uses these when the ship cannot leave. */
export function fuelGaps(store: Partial<Record<Good, number>>): Good[] {
  const gaps: Good[] = []
  if ((store.beer ?? 0) < SAIL_BEER) gaps.push("beer")
  if ((store.grain ?? 0) < SAIL_GRAIN) gaps.push("grain")
  if ((store.cheese ?? 0) < SAIL_CHEESE) gaps.push("cheese")
  if ((store["cured-fish"] ?? 0) < SAIL_MEAT && (store["cured-meat"] ?? 0) < SAIL_MEAT) gaps.push("cured-fish")
  return gaps
}

export function wharfLines(
  structure: Structure,
  house: WharfHouse | null,
  wage: number,
  mateWage: number,
  prices: Partial<Record<Good, number>>,
  terrain: Uint8Array,
  feature: Uint8Array,
): PropertyLine[] {
  if (structure.kind !== "wharf") return []
  const lines: PropertyLine[] = []
  if (!house) {
    const bill = wharfBill(terrain, feature, structure.tiles)
    lines.push({
      label: "Build",
      value: `${bill.hours.toLocaleString("en-US")} man-hours, ${formatTons(bill.wood)} wood, ${formatTons(bill.lumber)} lumber, ${formatTons(bill.parts)} iron parts`,
    })
    lines.push({ label: "To open", value: `${money(wharfMoveInCash(prices, wage, terrain, feature, structure.tiles))} besides the land` })
    return lines
  }
  const open = isBuilt(house)
  const left = Math.max(0, house.hours - house.spent)
  lines.push({ label: "Construction", value: open ? "Open" : left > 0 ? `${left.toLocaleString("en-US")} man-hours left` : "Waiting on materials" })
  if (!open) {
    const waiting = house.needs.filter((need) => need.hundredths > 0)
    lines.push({ label: "Materials", value: waiting.length > 0 ? waiting.map((need) => `${formatTons(need.hundredths)} ${GOOD_LABEL[need.good].toLowerCase()}`).join(", ") : "Bought" })
    lines.push({ label: "Office", value: house.officeId === null ? "None" : `Office ${house.officeId}` })
  }
  lines.push({ label: "Cog", value: house.cog ? "Bought" : "Not yet" })
  lines.push({ label: "Capacity", value: canSail(house) ? `${WHARF_WAY} t each way` : "None yet" })
  const local = house.crew.length + (house.mate ? 1 : 0)
  const foreign = house.foreignHands + (house.foreignMate ? 1 : 0)
  lines.push({ label: "Crew", value: `${local} local, ${foreign} foreign` })
  lines.push({ label: "Local wages", value: `${money(wage)} and ${money(mateWage)} a year` })
  lines.push({ label: "Foreign wages", value: `${money(FOREIGN_HAND_WAGE)} and ${money(FOREIGN_MATE_WAGE)} a year` })
  return lines
}

/**
 * Keep local sailors who still have no other job. December pays them, and pays
 * the foreign seats, once the wharf is open. Empty seats are filled from the
 * town first. January drops the foreign seats and searches the town again.
 */
export function staffWharves(
  people: People,
  houses: readonly WharfHouse[],
  structures: readonly Structure[],
  holdings: readonly { structureId: number; owner: number }[],
  takenIds: ReadonlySet<number>,
  month: number,
  year: number,
  idMap: Int32Array | null,
  wage: number,
  mateWage: number,
  terrain: Uint8Array,
  feature: Uint8Array,
): { people: People; houses: WharfHouse[] } {
  const standing = new Map<number, Structure>()
  for (const structure of structures) {
    if (structure.kind !== "wharf" || structure.pending || structure.removing) continue
    standing.set(structure.id, structure)
  }
  const owners = new Map(holdings.filter((row) => row.owner >= 0).map((row) => [row.structureId, row.owner]))
  const taken = new Set(takenIds)
  const next: WharfHouse[] = []
  for (const house of [...houses].sort((a, b) => a.structureId - b.structureId)) {
    if (!standing.has(house.structureId) || !owners.has(house.structureId)) continue
    const crew: Hire[] = []
    for (const hire of house.crew) {
      const moved = remap(hire, idMap)
      if (!moved || !keepsJob(people, moved.id) || taken.has(moved.id)) continue
      taken.add(moved.id)
      crew.push(moved)
    }
    let mate = remap(house.mate, idMap)
    if (!mate || !keepsJob(people, mate.id) || taken.has(mate.id) || (people.education?.[mate.id] ?? 0) < 1) mate = null
    else taken.add(mate.id)
    next.push({
      ...house,
      crew,
      mate,
      needs: house.needs.map((need) => ({ ...need })),
      foreignHands: house.foreignHands ?? 0,
      foreignMate: house.foreignMate ?? false,
    })
  }
  for (const structure of standing.values()) {
    if (!owners.has(structure.id) || next.some((house) => house.structureId === structure.id)) continue
    const bill = wharfBill(terrain, feature, structure.tiles)
    next.push({
      structureId: structure.id,
      spent: 0,
      needs: [
        { good: "wood", hundredths: bill.wood },
        { good: "lumber", hundredths: bill.lumber },
        { good: "iron-parts", hundredths: bill.parts },
      ],
      cog: false,
      stocked: false,
      crew: [],
      mate: null,
      foreignHands: 0,
      foreignMate: false,
      officeId: null,
      hours: bill.hours,
    })
  }
  next.sort((a, b) => a.structureId - b.structureId)

  const wealth = new Int32Array(people.wealth)
  const income = new Int32Array(people.income)
  const incomeLog = new Int32Array(people.incomeLog)
  const handPay = Math.max(0, Math.floor(wage))
  const matePay = Math.max(0, Math.floor(mateWage))
  for (const house of next) {
    const owner = owners.get(house.structureId) ?? -1
    const open = isBuilt(house)
    if (!open) {
      for (const hire of house.crew) taken.delete(hire.id)
      if (house.mate) taken.delete(house.mate.id)
      house.crew = []
      house.mate = null
      house.foreignHands = 0
      house.foreignMate = false
      continue
    }
    if (month === 0) {
      house.foreignHands = 0
      house.foreignMate = false
    }
    if (month === 11 && owner >= 0 && owner < wealth.length) {
      for (const hire of house.crew) payLocal(wealth, income, incomeLog, owner, hire.id, handPay, month)
      if (house.mate) payLocal(wealth, income, incomeLog, owner, house.mate.id, matePay, month)
      const foreign = house.foreignHands * FOREIGN_HAND_WAGE + (house.foreignMate ? FOREIGN_MATE_WAGE : 0)
      if (foreign > 0) {
        wealth[owner] -= foreign
        noteOperatingIncome(income, incomeLog, owner, -foreign, month)
      }
    }
    while (house.crew.length < HANDS) {
      const id = seekHand(people, taken, false)
      if (id < 0) break
      taken.add(id)
      house.crew.push({ id, year, month })
    }
    if (!house.mate) {
      const id = seekHand(people, taken, true)
      if (id >= 0) {
        taken.add(id)
        house.mate = { id, year, month }
      }
    }
    house.foreignHands = Math.max(0, HANDS - house.crew.length)
    house.foreignMate = house.mate === null
  }
  return { people: { ...people, wealth, income, incomeLog }, houses: next }
}

function payLocal(wealth: Int32Array, income: Int32Array, incomeLog: Int32Array, owner: number, id: number, wage: number, month: number) {
  if (id < 0 || id >= wealth.length || wage <= 0) return
  wealth[owner] -= wage
  noteOperatingIncome(income, incomeLog, owner, -wage, month)
  wealth[id] += wage
  noteOperatingIncome(income, incomeLog, id, wage, month)
}

function keepsJob(people: People, id: number): boolean {
  if (id < 0 || id >= people.alive.length || people.alive[id] === 0) return false
  if ((people.retired?.[id] ?? 0) !== 0) return false
  const job = people.occupation?.[id] ?? OCCUPATION.unemployed
  return job === OCCUPATION.unemployed || job === OCCUPATION.teamster
}

function seekHand(people: People, taken: ReadonlySet<number>, mate: boolean): number {
  for (let id = 0; id < people.age.length; id++) {
    if (taken.has(id) || people.alive[id] === 0 || people.sex[id] !== Sex.Male) continue
    if (people.age[id] < HIRE_MIN_AGE || people.age[id] > HIRE_MAX_AGE) continue
    if ((people.retired?.[id] ?? 0) !== 0) continue
    if ((people.occupation?.[id] ?? OCCUPATION.unemployed) !== OCCUPATION.unemployed) continue
    if (mate && (people.education?.[id] ?? 0) < 1) continue
    return id
  }
  return -1
}

function remap(hire: Hire | null, idMap: Int32Array | null): Hire | null {
  if (!hire) return null
  if (!idMap) return hire
  const id = hire.id < idMap.length ? idMap[hire.id] : -1
  if (id < 0) return null
  return { ...hire, id }
}

function money(dollars: number): string {
  return `$${Math.round(dollars).toLocaleString("en-US")}`
}
