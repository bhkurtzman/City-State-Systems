import { coverClear, type Structure } from "@/lib/buildings"
import { HIRE_MAX_AGE, type Hire, type OfficeCrew } from "@/lib/construction"
import type { PropertyLine } from "@/lib/land"
import { noteOperatingIncome, OCCUPATION, Sex, type People } from "@/lib/people"
import { formatTons, GOOD_LABEL, type Farms, type Good } from "@/lib/produce"
import { Feature } from "@/lib/types"
import { MONTHLY_HOURS, projectOfOffice, type RoadBook } from "@/lib/roads"
import { GRAMMAR_HOURS, type GrammarSchool } from "@/lib/grammar"
import type { WharfHouse } from "@/lib/wharf"
import { SCHOOL_HOURS, type SchoolHouse } from "@/lib/school"
import { WORKSHOP_HOURS, type WorkshopSite } from "@/lib/workshop"

/** Man-hours to raise a caravan house. The family pays the treasury for these up front. */
export const CARAVAN_HOURS = 1500
const YEARLY_HOURS = 1200
const HIRE_MIN_AGE = 18
/** Outbound tons in the last twelve months before a house may hire. */
const OUT_HIRE = 10

const BUILD: readonly { good: Good; hundredths: number }[] = [
  { good: "lumber", hundredths: 4000 },
  { good: "iron-parts", hundredths: 40 },
  { good: "wagon-parts", hundredths: 100 },
]

/** Starting supplies the house buys: 4 t of grain, 0.1 t of leather, 0.1 t of tools, 0.1 t of wagon parts, 1 t of barrels, and 3 t of livestock. Nothing is granted. Family food is not included. Grain burned on the road is charged per ton shipped. */
const OPERATING: readonly { good: Good; hundredths: number }[] = [
  { good: "grain", hundredths: 400 },
  { good: "leather", hundredths: 10 },
  { good: "iron-tools", hundredths: 10 },
  { good: "wagon-parts", hundredths: 10 },
  { good: "barrels", hundredths: 100 },
  { good: "livestock", hundredths: 300 },
]

export type CaravanNeed = { good: Good; hundredths: number }

export type CaravanMonth = {
  tons: number
  linked: boolean
  /** Tons shipped either way. Older months may omit this and count as the outbound tons. */
  moved?: number
  /** Net spread on those tons, after the toll and the grain. */
  spread?: number
}

export type CaravanHouse = {
  structureId: number
  spent: number
  needs: CaravanNeed[]
  /** Starting supplies still to buy. A house saved before this bill treats a missing list as already bought. */
  supplies?: CaravanNeed[]
  /** Seats the last January decision authorized. Hiring fills these during the year. */
  target: number
  /** Oldest hire first. */
  crew: Hire[]
  /** Months the house was open, oldest first. The January decision reads the last twelve. */
  history: CaravanMonth[]
  officeId: number | null
  /** Man-hours of woodland and forest on the lot, counted before the build itself. */
  clearHours: number
  /** Hundredths of a ton of wood the pantry receives when those hours are done. */
  clearWood: number
  cleared: boolean
}

export function emptyCaravans(): CaravanHouse[] {
  return []
}

export function teamsterIds(houses: readonly CaravanHouse[]): Set<number> {
  const ids = new Set<number>()
  for (const house of houses) for (const hire of house.crew) ids.add(hire.id)
  return ids
}

/** Dollars the purse must hold besides the land price: labor, construction goods, and the starting supplies. */
export function moveInCash(prices: Partial<Record<Good, number>>, wage: number, feature: Uint8Array, tiles: readonly number[]): number {
  return buildCash(prices, wage, feature, tiles) + priced(prices, OPERATING)
}

/** Labor and construction goods. The starting supplies stay out of the founding annuity. */
export function buildCash(prices: Partial<Record<Good, number>>, wage: number, feature: Uint8Array, tiles: readonly number[]): number {
  return laborBill(wage, feature, tiles) + priced(prices, BUILD)
}

export function laborBill(wage: number, feature: Uint8Array, tiles: readonly number[]): number {
  return Math.round((Math.max(0, wage) / YEARLY_HOURS) * (CARAVAN_HOURS + coverClear(feature, tiles).hours))
}

export function caravanGoal(house: CaravanHouse): number {
  return CARAVAN_HOURS + (house.clearHours ?? 0)
}

/** Tons each way. One ton, or two once both teamsters are on the crew. */
export function wayTons(staff: number): number {
  return staff >= 2 ? 2 : 1
}

export function isOpen(house: CaravanHouse): boolean {
  const supplies = house.supplies
  return house.spent >= caravanGoal(house) && house.needs.every((need) => need.hundredths <= 0) && (supplies === undefined || supplies.every((need) => need.hundredths <= 0))
}

export type MapEdge = "north" | "east" | "south" | "west"

/** A map-edge tile can sit on two edges at once. A corner counts for both. */
export function tileEdges(index: number, size: number): MapEdge[] {
  const x = index % size
  const y = (index - x) / size
  const edges: MapEdge[] = []
  if (y === 0) edges.push("north")
  if (x === size - 1) edges.push("east")
  if (y === size - 1) edges.push("south")
  if (x === 0) edges.push("west")
  return edges
}

/** Finished road tiles reachable from beside the house, and the map edges those tiles touch. */
export function reachedEdges(structure: Structure, book: RoadBook, size: number): MapEdge[] {
  const finished = new Set(book.tiles.filter((tile) => tile.spent >= tile.hours).map((tile) => tile.index))
  const seen = new Set<number>()
  const queue: number[] = []
  const found = new Set<MapEdge>()
  for (const tile of structure.tiles) {
    for (const next of neighbors(tile, size)) {
      if (!finished.has(next) || seen.has(next)) continue
      seen.add(next)
      queue.push(next)
    }
  }
  for (let index = 0; index < queue.length; index++) {
    const tile = queue[index]
    for (const edge of tileEdges(tile, size)) found.add(edge)
    for (const next of neighbors(tile, size)) {
      if (!finished.has(next) || seen.has(next)) continue
      seen.add(next)
      queue.push(next)
    }
  }
  return [...found]
}

/** A finished cart path runs from a tile beside the house to the map edge. */
export function roadLinked(structure: Structure, book: RoadBook, size: number): boolean {
  return reachedEdges(structure, book, size).length > 0
}

export function caravanLines(
  structure: Structure,
  house: CaravanHouse | null,
  linked: boolean,
  wage: number,
  prices: Partial<Record<Good, number>>,
  feature: Uint8Array,
): PropertyLine[] {
  if (structure.kind !== "caravan-house") return []
  const lines: PropertyLine[] = [{ label: "Road", value: linked ? "To the map edge" : "None" }]
  if (!house) {
    const cover = coverClear(feature, structure.tiles)
    const bill = BUILD.map((item) => `${formatTons(item.hundredths)} ${GOOD_LABEL[item.good].toLowerCase()}`).join(", ")
    const clearing = cover.wood > 0 ? `, ${formatTons(cover.wood)} wood into the pantry` : ""
    lines.push({ label: "Build", value: `${(CARAVAN_HOURS + cover.hours).toLocaleString("en-US")} man-hours, ${bill}${clearing}` })
    lines.push({ label: "To move in", value: `${money(moveInCash(prices, wage, feature, structure.tiles))} besides the land` })
    return lines
  }
  const open = isOpen(house)
  const left = Math.max(0, caravanGoal(house) - house.spent)
  lines.push({ label: "Construction", value: open ? "Open" : left > 0 ? `${left.toLocaleString("en-US")} man-hours left` : "Waiting on materials" })
  if (!open && !house.cleared && house.clearWood > 0) lines.push({ label: "Clearing", value: `${formatTons(house.clearWood)} wood into the pantry` })
  if (!open) {
    const waiting = [...house.needs, ...(house.supplies ?? [])].filter((need) => need.hundredths > 0)
    lines.push({ label: "Materials", value: waiting.length > 0 ? waiting.map((need) => `${formatTons(need.hundredths)} ${GOOD_LABEL[need.good].toLowerCase()}`).join(", ") : "Bought" })
  }
  if (!open) lines.push({ label: "Office", value: house.officeId === null ? "None" : `Office ${house.officeId}` })
  const tons = wayTons(house.crew.length)
  lines.push({ label: "Capacity", value: open ? `${tons} t each way` : "None yet" })
  lines.push({ label: "Staff", value: `${house.crew.length} of ${house.target}` })
  lines.push({ label: "Wages", value: `${money(Math.max(0, Math.floor(wage)))} a year, from the owner` })
  const recent = house.history.slice(-12)
  const shipped = recent.reduce((sum, month) => sum + month.tons, 0)
  lines.push({ label: "Shipped out", value: recent.length > 0 ? `${shipped} t over ${recent.length} month${recent.length === 1 ? "" : "s"}` : "None yet" })
  return lines
}

export function materialOrders(
  houses: readonly CaravanHouse[],
  holdings: readonly { structureId: number; owner: number }[],
): { structureId: number; buyer: number; good: Good; hundredths: number }[] {
  const ownerOf = new Map(holdings.filter((row) => row.owner >= 0).map((row) => [row.structureId, row.owner]))
  const orders: { structureId: number; buyer: number; good: Good; hundredths: number }[] = []
  for (const house of houses) {
    const buyer = ownerOf.get(house.structureId)
    if (buyer === undefined) continue
    for (const need of [...house.needs, ...(house.supplies ?? [])]) {
      if (need.hundredths > 0) orders.push({ structureId: house.structureId, buyer, good: need.good, hundredths: need.hundredths })
    }
  }
  return orders
}

export function applyBought(
  houses: readonly CaravanHouse[],
  bought: readonly { structureId: number; good: Good; taken: number }[],
): CaravanHouse[] {
  if (bought.length === 0) return [...houses]
  return houses.map((house) => {
    const mine = bought.filter((item) => item.structureId === house.structureId && item.taken > 0)
    if (mine.length === 0) return house
    const left = new Map<Good, number>()
    for (const item of mine) left.set(item.good, (left.get(item.good) ?? 0) + item.taken)
    const take = (need: CaravanNeed): CaravanNeed => {
      const have = left.get(need.good) ?? 0
      if (have <= 0 || need.hundredths <= 0) return need
      const used = Math.min(have, need.hundredths)
      left.set(need.good, have - used)
      return { ...need, hundredths: need.hundredths - used }
    }
    const needs = house.needs.map(take)
    const supplies = house.supplies?.map(take)
    return supplies ? { ...house, needs, supplies } : { ...house, needs }
  })
}

/** Houses that can ship this month, with the crew they have after hiring. */
export function openCaps(
  houses: readonly CaravanHouse[],
  structures: readonly Structure[],
): { structureId: number; staff: number; eachWay: number }[] {
  const standing = new Set(structures.filter((structure) => structure.kind === "caravan-house" && !structure.pending && !structure.removing).map((structure) => structure.id))
  const caps: { structureId: number; staff: number; eachWay: number }[] = []
  for (const house of houses) {
    if (!standing.has(house.structureId) || !isOpen(house)) continue
    const staff = house.crew.length
    caps.push({ structureId: house.structureId, staff, eachWay: wayTons(staff) })
  }
  return caps
}

/**
 * Keep men who still have no house job. In December the owner pays each man
 * the E1 wage. In January, a full year of at least 10 outbound tons hires both
 * teamsters when two men can be found and twice the E1 wage is under ten times
 * last year's average spread. Otherwise the house keeps no crew.
 * A pair is hired only together, and a house that cannot field both keeps neither.
 */
export function staffCaravans(
  people: People,
  houses: readonly CaravanHouse[],
  structures: readonly Structure[],
  holdings: readonly { structureId: number; owner: number }[],
  takenIds: ReadonlySet<number>,
  month: number,
  year: number,
  idMap: Int32Array | null,
  wage: number,
  feature: Uint8Array,
): { people: People; houses: CaravanHouse[] } {
  const standing = new Map<number, Structure>()
  for (const structure of structures) {
    if (structure.kind !== "caravan-house" || structure.removing) continue
    standing.set(structure.id, structure)
  }
  const owners = new Map(holdings.filter((row) => row.owner >= 0).map((row) => [row.structureId, row.owner]))
  const taken = new Set(takenIds)
  const next: CaravanHouse[] = []
  for (const house of [...houses].sort((a, b) => a.structureId - b.structureId)) {
    if (!standing.has(house.structureId) || !owners.has(house.structureId)) continue
    const crew: Hire[] = []
    for (const hire of house.crew) {
      const moved = remap(hire, idMap)
      if (!moved || !keepsJob(people, moved.id) || taken.has(moved.id)) continue
      taken.add(moved.id)
      crew.push(moved)
    }
    const clearHours = house.clearHours ?? 0
    next.push({
      ...house,
      crew,
      needs: house.needs.map((need) => ({ ...need })),
      supplies: house.supplies?.map((need) => ({ ...need })),
      history: [...house.history],
      clearHours,
      clearWood: house.clearWood ?? 0,
      cleared: house.cleared ?? clearHours === 0,
    })
  }
  for (const structure of standing.values()) {
    if (!owners.has(structure.id) || next.some((house) => house.structureId === structure.id)) continue
    const cover = coverClear(feature, structure.tiles)
    next.push({
      structureId: structure.id,
      spent: 0,
      needs: BUILD.map((item) => ({ ...item })),
      supplies: OPERATING.map((item) => ({ ...item })),
      target: 0,
      crew: [],
      history: [],
      officeId: null,
      clearHours: cover.hours,
      clearWood: cover.wood,
      cleared: cover.hours === 0,
    })
  }
  next.sort((a, b) => a.structureId - b.structureId)

  const wealth = new Int32Array(people.wealth)
  const income = new Int32Array(people.income)
  const incomeLog = new Int32Array(people.incomeLog)
  const yearly = Math.max(0, Math.floor(wage))
  for (const house of next) {
    const owner = owners.get(house.structureId) ?? -1
    if (month === 11 && isOpen(house)) {
      for (const hire of house.crew) {
        if (hire.id < 0 || hire.id >= wealth.length || owner < 0 || owner >= wealth.length) continue
        wealth[owner] -= yearly
        noteOperatingIncome(income, incomeLog, owner, -yearly, month)
        wealth[hire.id] += yearly
        noteOperatingIncome(income, incomeLog, hire.id, yearly, month)
      }
    }
    if (month === 0 && isOpen(house)) house.target = seats(house.history, yearly)
    if (house.target < 2) {
      for (const hire of house.crew) taken.delete(hire.id)
      house.crew = []
    } else if (house.crew.length < 2) {
      const hired: Hire[] = []
      while (house.crew.length + hired.length < 2) {
        const id = seekHand(people, taken)
        if (id < 0) break
        taken.add(id)
        hired.push({ id, year, month })
      }
      if (house.crew.length + hired.length < 2) {
        for (const hire of house.crew) taken.delete(hire.id)
        for (const hire of hired) taken.delete(hire.id)
        house.crew = []
      } else house.crew = [...house.crew, ...hired]
    }
  }
  return { people: { ...people, wealth, income, incomeLog }, houses: next }
}

/**
 * Spend free office hours on caravan houses and workshops still going up.
 * Lower structure ids take an office first, and that office is the one that
 * would finish the building soonest. A caravan house that was already open
 * records this month's outbound tons.
 */
export function workCaravans(
  houses: readonly CaravanHouse[],
  structures: readonly Structure[],
  offices: readonly OfficeCrew[],
  book: RoadBook,
  shipments: readonly { postId: number; way: string; dollars: number; foreign?: number }[],
  shipping: ReadonlySet<number>,
  size: number,
  sites: readonly WorkshopSite[] = [],
  farms: Farms = { rows: [] },
  feature: Uint8Array = new Uint8Array(),
  schools: readonly SchoolHouse[] = [],
  grammars: readonly GrammarSchool[] = [],
  haul = 100,
  wharves: readonly WharfHouse[] = [],
): { houses: CaravanHouse[]; sites: WorkshopSite[]; schools: SchoolHouse[]; grammars: GrammarSchool[]; farms: Farms; feature: Uint8Array; changedLand: boolean; wharves: WharfHouse[] } {
  const standing = new Map(structures.filter((structure) => structure.kind === "caravan-house" && !structure.pending && !structure.removing).map((structure) => [structure.id, structure]))
  const next = houses
    .filter((house) => standing.has(house.structureId))
    .map((house) => {
      const clearHours = house.clearHours ?? 0
      return {
        ...house,
        needs: house.needs.map((need) => ({ ...need })),
        history: [...house.history],
        crew: [...house.crew],
        clearHours,
        clearWood: house.clearWood ?? 0,
        cleared: house.cleared ?? clearHours === 0,
      }
    })
  const shopStanding = new Map(structures.filter((structure) => (structure.kind === "workshop" || structure.kind === "shop") && !structure.pending && !structure.removing).map((structure) => [structure.id, structure]))
  const shops = sites
    .filter((site) => shopStanding.has(site.structureId))
    .map((site) => {
      const clearHours = site.clearHours ?? 0
      return { ...site, needs: site.needs.map((need) => ({ ...need })), clearHours, clearWood: site.clearWood ?? 0, cleared: site.cleared ?? clearHours === 0 }
    })
  const schoolStanding = new Map(structures.filter((structure) => structure.kind === "schoolhouse" && !structure.pending && !structure.removing).map((structure) => [structure.id, structure]))
  const nextSchools = schools
    .filter((school) => schoolStanding.has(school.structureId))
    .map((school) => {
      const clearHours = school.clearHours ?? 0
      return { ...school, teacher: school.teacher ? { ...school.teacher } : null, students: [...school.students], needs: school.needs.map((need) => ({ ...need })), clearHours, clearWood: school.clearWood ?? 0, cleared: school.cleared ?? clearHours === 0 }
    })
  const grammarStanding = new Map(structures.filter((structure) => structure.kind === "grammar-school" && !structure.pending && !structure.removing).map((structure) => [structure.id, structure]))
  const nextGrammars = grammars
    .filter((school) => grammarStanding.has(school.structureId))
    .map((school) => {
      const clearHours = school.clearHours ?? 0
      return { ...school, headmaster: school.headmaster ? { ...school.headmaster } : null, students: [...school.students], needs: school.needs.map((need) => ({ ...need })), clearHours, clearWood: school.clearWood ?? 0, cleared: school.cleared ?? clearHours === 0 }
    })
  const wharfStanding = new Map(structures.filter((structure) => structure.kind === "wharf" && !structure.pending && !structure.removing).map((structure) => [structure.id, structure]))
  const nextWharves = wharves
    .filter((house) => wharfStanding.has(house.structureId))
    .map((house) => ({ ...house, needs: house.needs.map((need) => ({ ...need })), crew: [...house.crew], mate: house.mate ? { ...house.mate } : null }))
  const jobs: { kind: "caravan" | "workshop" | "school" | "grammar" | "wharf"; structureId: number; spent: number; goal: number; officeId: number | null; hands: number | null }[] = [
    ...next.map((house) => ({ kind: "caravan" as const, structureId: house.structureId, spent: house.spent, goal: caravanGoal(house), officeId: house.officeId, hands: null })),
    ...nextWharves.map((house) => ({ kind: "wharf" as const, structureId: house.structureId, spent: house.spent, goal: house.hours, officeId: house.officeId, hands: null })),
    ...shops.map((site) => ({ kind: "workshop" as const, structureId: site.structureId, spent: site.spent, goal: (site.hours ?? WORKSHOP_HOURS) + (site.clearHours ?? 0), officeId: site.officeId, hands: null })),
    ...nextSchools.map((school) => ({ kind: "school" as const, structureId: school.structureId, spent: school.spent, goal: SCHOOL_HOURS + (school.clearHours ?? 0), officeId: school.officeId, hands: null })),
    ...nextGrammars.map((school) => ({ kind: "grammar" as const, structureId: school.structureId, spent: school.spent, goal: GRAMMAR_HOURS + (school.clearHours ?? 0), officeId: school.officeId, hands: null })),
  ]
  const busy = new Set(offices.map((office) => office.structureId).filter((id) => projectOfOffice(book, id) !== null))
  const ready = offices.filter((office) => office.crew.length > 0 && !busy.has(office.structureId) && structures.some((structure) => structure.id === office.structureId && structure.kind === "construction-office" && !structure.pending && !structure.removing))
  const waiting = jobs.filter((job) => job.spent < job.goal).sort((a, b) => a.structureId - b.structureId)
  for (const job of waiting) {
    const left = job.goal - job.spent
    const choice = pickOffice(ready.filter((office) => !busy.has(office.structureId)), left)
    job.officeId = choice?.structureId ?? null
    if (!choice) continue
    job.hands = choice.structureId
    busy.add(choice.structureId)
    job.spent += Math.min(left, choice.crew.length * MONTHLY_HOURS)
  }
  for (const job of jobs) if (job.spent >= job.goal) job.officeId = null
  let stock = farms
  let cover = feature
  let changedLand = false
  for (const house of next) {
    const job = jobs.find((item) => item.kind === "caravan" && item.structureId === house.structureId)
    if (!job) continue
    house.spent = job.spent
    house.officeId = job.officeId
    const structure = standing.get(house.structureId)
    if (structure && job.spent >= (house.clearHours ?? 0) && !house.cleared) {
      const granted = grantClearing(stock, cover, house.structureId, structure.tiles, house.clearWood ?? 0)
      stock = granted.farms
      cover = granted.feature
      changedLand = changedLand || granted.changedLand
      house.cleared = true
    }
  }
  for (const site of shops) {
    const job = jobs.find((item) => item.kind === "workshop" && item.structureId === site.structureId)
    if (!job) continue
    site.spent = job.spent
    site.officeId = job.officeId
    const structure = shopStanding.get(site.structureId)
    if (structure && job.spent >= (site.clearHours ?? 0) && !site.cleared) {
      const granted = grantClearing(stock, cover, site.structureId, structure.tiles, site.clearWood ?? 0)
      stock = granted.farms
      cover = granted.feature
      changedLand = changedLand || granted.changedLand
      site.cleared = true
    }
  }
  for (const school of nextSchools) {
    const job = jobs.find((item) => item.kind === "school" && item.structureId === school.structureId)
    if (!job) continue
    school.spent = job.spent
    school.officeId = job.officeId
    const structure = schoolStanding.get(school.structureId)
    if (structure && job.spent >= (school.clearHours ?? 0) && !school.cleared) {
      const granted = grantClearing(stock, cover, job.hands ?? -1, structure.tiles, school.clearWood ?? 0)
      stock = granted.farms
      cover = granted.feature
      changedLand = changedLand || granted.changedLand
      school.cleared = true
    }
  }
  for (const school of nextGrammars) {
    const job = jobs.find((item) => item.kind === "grammar" && item.structureId === school.structureId)
    if (!job) continue
    school.spent = job.spent
    school.officeId = job.officeId
    const structure = grammarStanding.get(school.structureId)
    if (structure && job.spent >= (school.clearHours ?? 0) && !school.cleared) {
      const granted = grantClearing(stock, cover, job.hands ?? -1, structure.tiles, school.clearWood ?? 0)
      stock = granted.farms
      cover = granted.feature
      changedLand = changedLand || granted.changedLand
      school.cleared = true
    }
  }
  for (const house of nextWharves) {
    const job = jobs.find((item) => item.kind === "wharf" && item.structureId === house.structureId)
    if (!job) continue
    house.spent = job.spent
    house.officeId = job.officeId
  }
  for (const house of next) {
    const structure = standing.get(house.structureId)
    if (!structure || !shipping.has(house.structureId)) continue
    const mine = shipments.filter((item) => item.postId === house.structureId)
    const tons = mine.filter((item) => item.way === "export").length
    let spread = 0
    let moved = 0
    for (const item of mine) {
      if (item.foreign === undefined) continue
      const gap = item.way === "export" ? item.foreign - item.dollars : item.dollars - item.foreign
      spread += gap - haul
      moved += 1
    }
    house.history = [...house.history, { tons, linked: roadLinked(structure, book, size), moved, spread }].slice(-24)
  }
  return { houses: next, sites: shops, schools: nextSchools, grammars: nextGrammars, farms: stock, feature: cover, changedLand, wharves: nextWharves }
}

/** The clearing hours are a prefix of the build. Their wood goes into this building's pantry, and the woods become prairie. */
function grantClearing(
  farms: Farms,
  feature: Uint8Array,
  structureId: number,
  tiles: readonly number[],
  wood: number,
): { farms: Farms; feature: Uint8Array; changedLand: boolean } {
  let rows = farms.rows
  if (wood > 0) {
    rows = farms.rows.map((row) =>
      row.structureId === structureId ? { ...row, store: { ...row.store, wood: (row.store.wood ?? 0) + wood } } : row,
    )
  }
  let next = feature
  let changedLand = false
  for (const index of tiles) {
    if (index < 0 || index >= feature.length) continue
    const cover = feature[index]
    if (cover !== Feature.Woodland && cover !== Feature.Forest) continue
    if (next === feature) next = feature.slice()
    next[index] = Feature.Prairie
    changedLand = true
  }
  return { farms: rows === farms.rows ? farms : { ...farms, rows }, feature: next, changedLand }
}

function seats(history: readonly CaravanMonth[], wage: number): number {
  const year = history.slice(-12)
  if (year.length < 12) return 0
  const tons = year.reduce((sum, month) => sum + month.tons, 0)
  if (tons < OUT_HIRE) return 0
  let moved = 0
  let spread = 0
  for (const month of year) {
    moved += month.moved ?? month.tons
    spread += month.spread ?? 0
  }
  if (moved <= 0) return 0
  const average = spread / moved
  if (!(2 * Math.max(0, wage) < 10 * average)) return 0
  return 2
}

function pickOffice(ready: readonly OfficeCrew[], hours: number): OfficeCrew | null {
  let best: OfficeCrew | null = null
  let bestMonths = Number.POSITIVE_INFINITY
  for (const office of ready) {
    const monthly = office.crew.length * MONTHLY_HOURS
    if (monthly <= 0) continue
    const months = Math.ceil(hours / monthly)
    const better =
      best === null ||
      months < bestMonths ||
      (months === bestMonths && office.crew.length < best.crew.length) ||
      (months === bestMonths && office.crew.length === best.crew.length && office.structureId < best.structureId)
    if (!better) continue
    best = office
    bestMonths = months
  }
  return best
}

function keepsJob(people: People, id: number): boolean {
  if (id < 0 || id >= people.alive.length || people.alive[id] === 0) return false
  if ((people.retired?.[id] ?? 0) !== 0) return false
  const job = people.occupation?.[id] ?? OCCUPATION.unemployed
  return job === OCCUPATION.unemployed || job === OCCUPATION.teamster
}

function seekHand(people: People, taken: ReadonlySet<number>): number {
  for (let id = 0; id < people.age.length; id++) {
    if (taken.has(id) || people.alive[id] === 0 || people.sex[id] !== Sex.Male) continue
    if (people.age[id] < HIRE_MIN_AGE || people.age[id] > HIRE_MAX_AGE) continue
    if ((people.retired?.[id] ?? 0) !== 0) continue
    if ((people.occupation?.[id] ?? OCCUPATION.unemployed) !== OCCUPATION.unemployed) continue
    return id
  }
  return -1
}

function remap(hire: Hire, idMap: Int32Array | null): Hire | null {
  if (!idMap) return hire
  const id = hire.id < idMap.length ? idMap[hire.id] : -1
  if (id < 0) return null
  return { ...hire, id }
}

function priced(prices: Partial<Record<Good, number>>, items: readonly { good: Good; hundredths: number }[]): number {
  let total = 0
  for (const item of items) total += Math.round(((prices[item.good] ?? 0) * item.hundredths) / 100)
  return total
}

function money(dollars: number): string {
  return `$${Math.round(dollars).toLocaleString("en-US")}`
}

function neighbors(index: number, size: number): number[] {
  const x = index % size
  const y = (index - x) / size
  const out: number[] = []
  if (x > 0) out.push(index - 1)
  if (x + 1 < size) out.push(index + 1)
  if (y > 0) out.push(index - size)
  if (y + 1 < size) out.push(index + size)
  return out
}
