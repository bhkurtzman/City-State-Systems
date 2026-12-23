import type { Structure } from "@/lib/buildings"
import { hashSeed, mulberry32 } from "@/lib/noise"
import { homelessHeads, noteOperatingIncome, occupantCount, openIncomeMonth, propertySeekers, type People } from "@/lib/people"
import { Feature, Terrain } from "@/lib/types"

/** A sale price is twenty yearly lease payments. */
const SALE_PER_LEASE = 20
/** Farmsteads above this many tiles, and every shop and market, need a purse. */
const LARGE_FARM = 1000
/** That purse is this many years of one adult's cost of living, after the opening decade. */
const WEALTH_YEARS = 5
const OPENING_YEARS = 10
const OPENING_MARKET = 2000
const OPENING_HOLDING = 1000

export const LAND_TYPES = ["farmland", "forest", "marginal", "urban", "coast"] as const
export type LandType = (typeof LAND_TYPES)[number]
export type LandTenure = "sale" | "lease"

export const LAND_LABEL: Record<LandType, string> = {
  farmland: "Farmland",
  forest: "Forest",
  marginal: "Marginal land",
  urban: "Urban land",
  coast: "Coast",
}

export type LandRate = {
  /** What the entered price means for this land type. */
  tenure: LandTenure
  /** Whole dollars per tile. */
  price: number
}

export type LandSchedule = Record<LandType, LandRate>

export type Holding = {
  structureId: number
  /** Person id of the household head, or −1 while the state holds the plot. */
  owner: number
  /** Yearly lease locked at signing. 0 when the plot was bought. */
  lease: number
  /** Calendar month the lease was signed. */
  leaseMonth: number
  /** Dollars paid the last time this plot was bought. 0 while it is leased or unsold. */
  paid: number
}

export type Holdings = {
  /** True after the first month that had a plot to offer. Later sales are random. */
  opened: boolean
  rows: Holding[]
}

export type PropertyLine = { label: string; value: string; group?: "Outputs" | "Inputs" | "Goods" | "Supplies" }

export function defaultLandSchedule(): LandSchedule {
  return {
    farmland: { tenure: "sale", price: 0 },
    forest: { tenure: "sale", price: 0 },
    marginal: { tenure: "sale", price: 0 },
    urban: { tenure: "sale", price: 0 },
    coast: { tenure: "sale", price: 0 },
  }
}

export function emptyHoldings(): Holdings {
  return { opened: false, rows: [] }
}

type Quote = {
  tenure: LandTenure
  /** Dollars due at signing. The sale price, or the first year's lease. */
  due: number
  /** Yearly amount after a lease. 0 after a sale. */
  lease: number
}

/** Twelve-month mean, or null when fewer than twelve months are on record. */
export function recordedProfit(history: readonly number[] | undefined): number | null {
  if (!history || history.length < 12) return null
  let sum = 0
  for (const value of history) sum += value
  return sum / history.length
}

/** A blank reading stays open. A measured average under twice one adult's keep does not. */
export function keepsProfit(profit: number | null, adultCost: number): boolean {
  if (profit === null) return true
  return profit >= Math.max(0, adultCost) * 2
}

/**
 * Blank readings score three years of keep and skip the capital charge.
 * A measured profit subtracts one twentieth of the founding bill.
 */
export function foundingScore(profit: number | null, capital: number, adultCost: number): number {
  const living = Math.max(0, adultCost)
  if (profit === null) return living * 3
  return profit - capital / 20
}

/** One adult's keep of score is one e-fold. The roll is in [0, 1). */
export function logitPick<T>(options: readonly { item: T; score: number }[], adultCost: number, roll: number): T | null {
  if (options.length === 0) return null
  if (options.length === 1) return options[0].item
  const scale = Math.max(1, adultCost)
  let peak = options[0].score
  for (const option of options) if (option.score > peak) peak = option.score
  const weights = options.map((option) => Math.exp((option.score - peak) / scale))
  let cursor = roll * weights.reduce((sum, weight) => sum + weight, 0)
  for (let index = 0; index < options.length; index++) {
    cursor -= weights[index]
    if (cursor <= 0) return options[index].item
  }
  return options[options.length - 1].item
}

export type FoundingOffer = {
  /** Twelve-month farm profit, or null when that reading does not exist yet. */
  farmer: number | null
  /** Twelve-month trade profit, or null when that reading does not exist yet. */
  trader: number | null
  crafts: readonly { id: string; profit: number | null; purse: number }[]
  retail: readonly { id: string; profit: number | null; fill: number }[]
  /** Construction dollars besides the land. A caravan leaves out its operating year. */
  build: (structure: Structure) => number
}

/**
 * Record new plots, return a dead owner's plot to the state, charge leases
 * that are due, then offer anything the state still holds.
 * With a founding table, the wealthiest seeker draws one plot. A market goes
 * first.
 * The draw then covers farms, workshop specialties, shop specialties,
 * caravan houses, and wharves. A blank profit scores three years of keep. A measured
 * profit subtracts one twentieth of that plot's sale and construction. A shop's
 * fill stays a purse test. Trade and a measured specialty under twice one adult's
 * keep stay off the table. A farm does not. A sawpit follows the draw. A shack
 * is last and goes only to a homeless household.
 * Without that table, gated plots go first, largest first, each to the
 * wealthiest buyer who can pay.
 */
export function settleHoldings(
  holdings: Holdings,
  structures: readonly Structure[],
  people: People,
  terrain: Uint8Array,
  feature: Uint8Array,
  size: number,
  schedule: LandSchedule,
  month: number,
  year: number,
  seed: string,
  adultCost = 0,
  idMap: Int32Array | null = null,
  workshopsOpen = true,
  foundedYear = year,
  caravan: CaravanOffer | null = null,
  founding: FoundingOffer | null = null,
): { holdings: Holdings; people: People; toTreasury: number; vacated: number[]; shops: ReadonlyMap<number, string> } {
  const byId = new Map(structures.map((structure) => [structure.id, structure]))
  const rows = holdings.rows
    .filter((row) => {
      const structure = byId.get(row.structureId)
      return structure !== undefined && structure.kind !== "construction-office" && structure.kind !== "trading-post" && structure.kind !== "schoolhouse" && structure.kind !== "grammar-school"
    })
    .map((row) => ({ ...row }))
  if (idMap) {
    for (const row of rows) {
      if (row.owner < 0) continue
      row.owner = row.owner < idMap.length ? idMap[row.owner] : -1
    }
  }
  for (const structure of structures) {
    if (structure.pending || structure.removing || structure.kind === "construction-office" || structure.kind === "trading-post" || structure.kind === "schoolhouse" || structure.kind === "grammar-school") continue
    if (rows.some((row) => row.structureId === structure.id)) continue
    rows.push({ structureId: structure.id, owner: -1, lease: 0, leaseMonth: month, paid: 0 })
  }

  const openedBooks = openIncomeMonth(people, month)
  const wealth = new Int32Array(openedBooks.wealth)
  const income = openedBooks.income
  const incomeLog = openedBooks.incomeLog
  let toTreasury = 0
  for (const row of rows) {
    if (row.owner < 0) continue
    if (row.owner < people.alive.length && people.alive[row.owner] !== 0) continue
    row.owner = -1
    row.lease = 0
    row.paid = 0
  }

  for (const row of rows) {
    if (row.lease <= 0 || row.leaseMonth !== month || row.owner < 0) continue
    if (wealth[row.owner] < row.lease) continue
    wealth[row.owner] -= row.lease
    const business = row.lease - homeLease(byId.get(row.structureId), row.lease)
    if (business > 0) noteOperatingIncome(income, incomeLog, row.owner, -business, month)
    toTreasury += row.lease
  }

  const unsold = rows.filter((row) => row.owner < 0)
  let opened = holdings.opened
  let vacated: number[] = []
  let shops: ReadonlyMap<number, string> = new Map()
  if (unsold.length > 0) {
    const quotes = new Map(unsold.map((row) => [row.structureId, quoteFor(byId.get(row.structureId) as Structure, terrain, feature, size, schedule)]))
    const owned = new Set<number>()
    for (const row of rows) if (row.owner >= 0) owned.add(row.owner)
    const offered = founding
      ? offerByProfit(unsold, quotes, byId, people, owned, wealth, income, incomeLog, month, adultCost, year, foundedYear, rows, caravan, seed, founding)
      : offerByWealth(unsold, quotes, byId, people, owned, wealth, income, incomeLog, month, adultCost, workshopsOpen, year, foundedYear, rows, caravan)
    toTreasury += offered.paid
    vacated = offered.vacated
    shops = offered.shops
    opened = true
  }

  return { holdings: { opened, rows }, people: { ...openedBooks, wealth, income, incomeLog }, toTreasury, vacated, shops }
}

/** Extra inspector lines for the plot on this cell. */
export function propertyLines(
  structure: Structure,
  holdings: Holdings,
  people: People,
  terrain: Uint8Array,
  feature: Uint8Array,
  size: number,
  schedule: LandSchedule,
): PropertyLine[] {
  if (structure.kind === "construction-office" || structure.kind === "trading-post" || structure.kind === "schoolhouse" || structure.kind === "grammar-school") return [{ label: "Owner", value: "State" }]
  if (structure.pending) return [{ label: "Offer", value: "Not for sale yet" }]
  const row = holdings.rows.find((item) => item.structureId === structure.id)
  const living = householdLine(structure, holdings, people, row?.owner ?? -1)
  if (!row || row.owner < 0) {
    const quote = quoteFor(structure, terrain, feature, size, schedule)
    return [
      { label: "Offer", value: quote.tenure === "sale" ? "For sale" : "For lease" },
      { label: "Price", value: quote.tenure === "sale" ? dollars(quote.due) : `${dollars(quote.due)} a year` },
      ...(living ? [living] : []),
    ]
  }
  const houseName = people.surnames[people.surname[row.owner]]
  const lines: PropertyLine[] = [
    { label: "Owner", value: houseName || `Family ${row.owner}` },
    { label: "Purse", value: dollars(people.wealth[row.owner] ?? 0) },
  ]
  if (living) lines.push(living)
  if (row.lease > 0) lines.push({ label: "Lease", value: `${dollars(row.lease)} a year` })
  if (row.paid > 0) lines.push({ label: "Paid", value: dollars(row.paid) })
  if (row.lease > 0 || row.paid > 0) lines.push({ label: "Upkeep", value: `${fineMoney(monthlyCapital(row))} a month` })
  return lines
}

const HOUSEHOLD_KIND = new Set<Structure["kind"]>(["farmstead", "shack", "market", "caravan-house", "wharf", "workshop", "sawpit", "shop"])

function householdLine(structure: Structure, holdings: Holdings, people: People, owner: number): PropertyLine | null {
  if (!HOUSEHOLD_KIND.has(structure.kind)) return null
  const owners = new Set<number>()
  for (const row of holdings.rows) if (row.owner >= 0) owners.add(row.owner)
  return { label: "Occupants", value: `${owner < 0 ? 0 : occupantCount(people, owner, owners)}` }
}

/** What the treasury pays to take this plot back. A lease is converted at twenty years. */
export function plotSalePrice(
  structure: Structure,
  terrain: Uint8Array,
  feature: Uint8Array,
  size: number,
  schedule: LandSchedule,
): number {
  const quote = quoteFor(structure, terrain, feature, size, schedule)
  return quote.tenure === "sale" ? quote.due : quote.due * SALE_PER_LEASE
}

/** One urban tile for a year: the lease, or a sale price divided by 20. */
export function yearlyUrbanTile(schedule: LandSchedule): number {
  const rate = schedule.urban
  return rate.tenure === "lease" ? rate.price : rate.price / SALE_PER_LEASE
}

/** Lease divided by 12, or the sale price divided by 20 and then by 12. */
export function monthlyCapital(row: Holding): number {
  if (row.lease > 0) return row.lease / 12
  return row.paid / 240
}

type CaravanOffer = {
  /** Dollars required besides the land price. */
  extra: (structure: Structure) => number
  /** A finished road reaches the map edge from this house. */
  linked: (structure: Structure) => boolean
  /** Man-hour bill paid to the treasury when the family buys. */
  labor: (structure: Structure) => number
  /** A specialty this purse can stock, or null when none of the ranked specialties fit. */
  shop?: {
    choose: (structure: Structure, purse: number) => string | null
    commit: (specialty: string) => void
  }
}

type DrawnPlot = { row: Holding; structure: Structure; quote: Quote; specialty: string | null; score: number }

function offerByProfit(
  unsold: Holding[],
  quotes: Map<number, Quote>,
  byId: Map<number, Structure>,
  people: People,
  owned: ReadonlySet<number>,
  wealth: Int32Array,
  income: Int32Array,
  incomeLog: Int32Array,
  month: number,
  adultCost: number,
  year: number,
  foundedYear: number,
  rows: Holding[],
  caravan: CaravanOffer | null,
  seed: string,
  founding: FoundingOffer,
): { paid: number; vacated: number[]; shops: Map<number, string> } {
  let traders = caravanTraders(rows, byId, people)
  let seekers = propertySeekers(people, owned)
  const vacated: number[] = []
  const shops = new Map<number, string>()
  const homeless = homelessHeads(people, owned)
  const tradeOpen = keepsProfit(founding.trader, adultCost)
  let paid = 0
  const take = (row: Holding, structure: Structure, quote: Quote, id: number, specialty: string | null) => {
    paid += assign(row, structure, quote, id, wealth, income, incomeLog, month)
    const labor = caravan?.labor(structure) ?? 0
    if (labor > 0 && id < wealth.length) {
      wealth[id] -= labor
      noteOperatingIncome(income, incomeLog, id, -labor, month)
      paid += labor
    }
    if (structure.kind === "caravan-house") vacated.push(...vacatePosts(rows, byId, id))
    if (specialty) shops.set(structure.id, specialty)
    seekers = seekers.filter((seeker) => seeker !== id)
    traders = traders.filter((seeker) => seeker !== id)
  }
  const menuFor = (id: number): DrawnPlot[] => {
    const purse = wealth[id] ?? 0
    const options: DrawnPlot[] = []
    for (const row of unsold) {
      if (row.owner >= 0) continue
      const structure = byId.get(row.structureId) as Structure
      const quote = quotes.get(row.structureId) as Quote
      const land = quote.tenure === "sale" ? quote.due : 0
      const built = founding.build(structure)
      if (structure.kind === "farmstead") {
        if (!canBuy(purse, quote, structure, adultCost, year, foundedYear)) continue
        options.push({ row, structure, quote, specialty: null, score: foundingScore(founding.farmer, land, adultCost) })
        continue
      }
      if (structure.kind === "workshop") {
        const extra = caravan?.extra(structure) ?? 0
        if (!canBuy(purse, quote, structure, adultCost, year, foundedYear, extra)) continue
        for (const craft of founding.crafts) {
          if (!keepsProfit(craft.profit, adultCost)) continue
          if (purse < quote.due + extra + craft.purse) continue
          options.push({ row, structure, quote, specialty: craft.id, score: foundingScore(craft.profit, land + built, adultCost) })
        }
        continue
      }
      if (structure.kind === "shop") {
        const extra = caravan?.extra(structure) ?? Number.POSITIVE_INFINITY
        if (!Number.isFinite(extra)) continue
        const keep = Math.max(0, Math.floor(adultCost))
        const left = purse - quote.due - extra - keep
        if (left < 0) continue
        for (const line of founding.retail) {
          if (!keepsProfit(line.profit, adultCost)) continue
          if (line.fill > left) continue
          options.push({ row, structure, quote, specialty: line.id, score: foundingScore(line.profit, land + built, adultCost) })
        }
        continue
      }
      if (structure.kind === "caravan-house") {
        if (!tradeOpen || !caravan?.linked(structure)) continue
        const extra = caravan.extra(structure)
        if (!canBuy(purse, quote, structure, adultCost, year, foundedYear, extra)) continue
        options.push({ row, structure, quote, specialty: null, score: foundingScore(founding.trader, land + built, adultCost) })
      }
      if (structure.kind === "wharf") {
        if (!tradeOpen || !caravan) continue
        const extra = caravan.extra(structure)
        if (!canBuy(purse, quote, structure, adultCost, year, foundedYear, extra)) continue
        options.push({ row, structure, quote, specialty: null, score: foundingScore(founding.trader, land + built, adultCost) })
      }
    }
    options.sort((a, b) => a.structure.id - b.structure.id || (a.specialty ?? "").localeCompare(b.specialty ?? ""))
    return options
  }

  for (const row of unsold.filter((item) => byId.get(item.structureId)?.kind === "market").sort(bySize(byId))) {
    if (row.owner >= 0) continue
    const structure = byId.get(row.structureId) as Structure
    const quote = quotes.get(row.structureId) as Quote
    const pick = richest(seekers.filter((id) => canBuy(wealth[id] ?? 0, quote, structure, adultCost, year, foundedYear)), wealth)
    if (pick === undefined) continue
    take(row, structure, quote, pick, null)
  }
  if (tradeOpen) {
    for (const row of unsold.filter((item) => byId.get(item.structureId)?.kind === "caravan-house").sort(bySize(byId))) {
      if (row.owner >= 0) continue
      const structure = byId.get(row.structureId) as Structure
      if (!caravan?.linked(structure)) continue
      const quote = quotes.get(row.structureId) as Quote
      const extra = caravan.extra(structure)
      const pick = richest(traders.filter((id) => canBuy(wealth[id] ?? 0, quote, structure, adultCost, year, foundedYear, extra)), wealth)
      if (pick === undefined) continue
      take(row, structure, quote, pick, null)
    }
    for (const row of unsold.filter((item) => byId.get(item.structureId)?.kind === "wharf").sort(bySize(byId))) {
      if (row.owner >= 0) continue
      const structure = byId.get(row.structureId) as Structure
      const quote = quotes.get(row.structureId) as Quote
      const extra = caravan?.extra(structure) ?? Number.POSITIVE_INFINITY
      const pick = richest(traders.filter((id) => canBuy(wealth[id] ?? 0, quote, structure, adultCost, year, foundedYear, extra)), wealth)
      if (pick === undefined) continue
      take(row, structure, quote, pick, null)
    }
  }
  for (const id of [...seekers].sort((a, b) => (wealth[b] ?? 0) - (wealth[a] ?? 0) || a - b)) {
    if (!seekers.includes(id)) continue
    const options = menuFor(id)
    if (options.length === 0) continue
    const pick = logitPick(options.map((option) => ({ item: option, score: option.score })), adultCost, mulberry32(hashSeed(`${seed}:found:${id}:${year}:${month}`))())
    if (!pick) continue
    take(pick.row, pick.structure, pick.quote, id, pick.specialty)
  }
  for (const row of unsold.filter((item) => byId.get(item.structureId)?.kind === "sawpit").sort(bySize(byId))) {
    if (row.owner >= 0) continue
    const structure = byId.get(row.structureId) as Structure
    const quote = quotes.get(row.structureId) as Quote
    const pick = richest(seekers.filter((id) => canBuy(wealth[id] ?? 0, quote, structure, adultCost, year, foundedYear)), wealth)
    if (pick === undefined) continue
    take(row, structure, quote, pick, null)
  }
  for (const row of unsold.filter((item) => byId.get(item.structureId)?.kind === "shack").sort(bySize(byId))) {
    if (row.owner >= 0) continue
    const structure = byId.get(row.structureId) as Structure
    const quote = quotes.get(row.structureId) as Quote
    const pick = richest(
      seekers.filter((id) => homeless.has(id) && canBuy(wealth[id] ?? 0, quote, structure, adultCost, year, foundedYear)),
      wealth,
    )
    if (pick === undefined) continue
    take(row, structure, quote, pick, null)
  }
  return { paid, vacated, shops }
}

function bySize(byId: Map<number, Structure>): (a: Holding, b: Holding) => number {
  return (a, b) => {
    const left = byId.get(a.structureId) as Structure
    const right = byId.get(b.structureId) as Structure
    return right.tiles.length - left.tiles.length || a.structureId - b.structureId
  }
}

function richest(ids: readonly number[], wealth: Int32Array): number | undefined {
  let best: number | undefined
  for (const id of ids) {
    if (best === undefined || (wealth[id] ?? 0) > (wealth[best] ?? 0) || ((wealth[id] ?? 0) === (wealth[best] ?? 0) && id < best)) best = id
  }
  return best
}

function offerByWealth(
  unsold: Holding[],
  quotes: Map<number, Quote>,
  byId: Map<number, Structure>,
  people: People,
  owned: ReadonlySet<number>,
  wealth: Int32Array,
  income: Int32Array,
  incomeLog: Int32Array,
  month: number,
  adultCost: number,
  workshopsOpen: boolean,
  year: number,
  foundedYear: number,
  rows: Holding[],
  caravan: CaravanOffer | null,
): { paid: number; vacated: number[]; shops: Map<number, string> } {
  let traders = caravanTraders(rows, byId, people)
  let seekers = propertySeekers(people, owned)
  const vacated: number[] = []
  const shops = new Map<number, string>()
  const open = [...unsold].sort((a, b) => {
    const left = byId.get(a.structureId) as Structure
    const right = byId.get(b.structureId) as Structure
    const rank = offerRank(left) - offerRank(right)
    const tiles = right.tiles.length - left.tiles.length
    return rank || tiles || a.structureId - b.structureId
  })
  let paid = 0
  for (const row of open) {
    if (row.owner >= 0) continue
    const structure = byId.get(row.structureId) as Structure
    if (structure.kind === "workshop" && !workshopsOpen) continue
    if (structure.kind === "caravan-house" && !caravan?.linked(structure)) continue
    if (structure.kind === "wharf" && !caravan) continue
    const quote = quotes.get(row.structureId) as Quote
    if (structure.kind === "shop") {
      const chosen = settleShop(structure, quote, seekers, wealth, adultCost, caravan)
      if (!chosen) continue
      paid += assign(row, structure, quote, chosen.id, wealth, income, incomeLog, month)
      const labor = caravan?.labor(structure) ?? 0
      if (labor > 0 && chosen.id < wealth.length) {
        wealth[chosen.id] -= labor
        noteOperatingIncome(income, incomeLog, chosen.id, -labor, month)
        paid += labor
      }
      caravan?.shop?.commit(chosen.specialty)
      shops.set(structure.id, chosen.specialty)
      seekers = seekers.filter((id) => id !== chosen.id)
      continue
    }
    const builds = structure.kind === "caravan-house" || structure.kind === "workshop" || structure.kind === "wharf"
    const extra = builds ? caravan?.extra(structure) ?? (structure.kind === "caravan-house" || structure.kind === "wharf" ? Number.POSITIVE_INFINITY : 0) : 0
    const pool = structure.kind === "caravan-house" || structure.kind === "wharf" ? [...new Set([...traders, ...seekers])] : seekers
    const choices = pool
      .filter((id) => canBuy(wealth[id] ?? 0, quote, structure, adultCost, year, foundedYear, extra))
      .sort((a, b) => Number(traders.includes(b)) - Number(traders.includes(a)) || (wealth[b] ?? 0) - (wealth[a] ?? 0) || a - b)
    const pick = choices[0]
    if (pick === undefined) continue
    paid += assign(row, structure, quote, pick, wealth, income, incomeLog, month)
    if ((structure.kind === "caravan-house" || structure.kind === "workshop" || structure.kind === "wharf") && caravan) {
      const labor = caravan.labor(structure)
      if (labor > 0 && pick < wealth.length) {
        wealth[pick] -= labor
        noteOperatingIncome(income, incomeLog, pick, -labor, month)
        paid += labor
      }
      if (structure.kind === "caravan-house") vacated.push(...vacatePosts(rows, byId, pick))
    }
    seekers = seekers.filter((id) => id !== pick)
    traders = traders.filter((id) => id !== pick)
  }
  return { paid, vacated, shops }
}

/** The wealthiest seeker who can stock a ranked specialty. The purse is what remains after the land, the build, and a year of keep. */
function settleShop(
  structure: Structure,
  quote: Quote,
  seekers: readonly number[],
  wealth: Int32Array,
  adultCost: number,
  caravan: CaravanOffer | null,
): { id: number; specialty: string } | null {
  if (!caravan?.shop) return null
  const build = caravan.extra(structure)
  if (!Number.isFinite(build)) return null
  const keep = Math.max(0, Math.floor(adultCost))
  const ordered = [...seekers].sort((a, b) => (wealth[b] ?? 0) - (wealth[a] ?? 0) || a - b)
  for (const id of ordered) {
    const purse = (wealth[id] ?? 0) - quote.due - build - keep
    const specialty = caravan.shop.choose(structure, purse)
    if (!specialty) continue
    return { id, specialty }
  }
  return null
}

/** Heads who already run a trading post. They are offered a caravan house ahead of everyone else. */
function caravanTraders(rows: readonly Holding[], byId: Map<number, Structure>, people: People): number[] {
  const ids: number[] = []
  for (const row of rows) {
    if (row.owner < 0 || ids.includes(row.owner)) continue
    if (byId.get(row.structureId)?.kind !== "trading-post") continue
    if (row.owner >= people.alive.length || people.alive[row.owner] === 0) continue
    if ((people.retired?.[row.owner] ?? 0) !== 0) continue
    ids.push(row.owner)
  }
  return ids
}

/** The family's posts are left empty. The caller removes the buildings after the pantry has moved. */
function vacatePosts(rows: Holding[], byId: Map<number, Structure>, head: number): number[] {
  const ids: number[] = []
  for (const row of rows) {
    if (row.owner !== head || byId.get(row.structureId)?.kind !== "trading-post") continue
    ids.push(row.structureId)
    row.owner = -1
    row.lease = 0
    row.paid = 0
  }
  return ids
}

function offerRank(structure: Structure): number {
  if (structure.kind === "caravan-house") return -1
  if (structure.kind === "trading-post") return 0
  if (structure.kind === "market") return 1
  if (structure.kind === "workshop" || structure.kind === "shop") return 2
  if (structure.kind === "farmstead" && structure.tiles.length > LARGE_FARM) return 3
  if (structure.kind === "farmstead") return 4
  return 5
}

function needsPurse(structure: Structure): boolean {
  if (structure.kind === "trading-post" || structure.kind === "market" || structure.kind === "workshop" || structure.kind === "shop") return true
  return structure.kind === "farmstead" && structure.tiles.length > LARGE_FARM
}

/** The home's share of a lease. A farmstead's land is all business. A shop's land is all personal. A post, caravan house, workshop, market, or sawpit keeps two tiles personal. */
function homeLease(structure: Structure | undefined, lease: number): number {
  if (!structure || lease <= 0) return 0
  const tiles = structure.tiles.length
  if (structure.kind === "farmstead") return 0
  if (structure.kind === "trading-post" || structure.kind === "caravan-house" || structure.kind === "workshop" || structure.kind === "market" || structure.kind === "sawpit") {
    if (tiles <= 0) return 0
    return Math.round((lease * Math.min(2, tiles)) / tiles)
  }
  return lease
}

function assign(
  row: Holding,
  structure: Structure,
  quote: Quote,
  head: number,
  wealth: Int32Array,
  income: Int32Array,
  incomeLog: Int32Array,
  month: number,
): number {
  wealth[head] -= quote.due
  if (quote.tenure === "lease") {
    const business = quote.due - homeLease(structure, quote.due)
    if (business > 0) noteOperatingIncome(income, incomeLog, head, -business, month)
  }
  row.owner = head
  row.lease = quote.tenure === "lease" ? quote.lease : 0
  row.paid = quote.tenure === "sale" ? quote.due : 0
  row.leaseMonth = month
  return quote.due
}

function affordable(wealth: number, quote: Quote): boolean {
  const share = quote.tenure === "sale" ? 70 : 20
  return quote.due <= Math.floor((wealth * share) / 100)
}

function openingPurse(structure: Structure): number {
  if (structure.kind === "market") return OPENING_MARKET
  return OPENING_HOLDING
}

function canBuy(wealth: number, quote: Quote, structure: Structure, adultCost: number, year: number, foundedYear: number, extra = 0): boolean {
  if (structure.kind === "caravan-house" || structure.kind === "wharf") return wealth >= quote.due + extra
  if (structure.kind === "shop") return Number.isFinite(extra) && wealth >= quote.due + extra + Math.max(0, Math.floor(adultCost))
  if (structure.kind === "workshop") {
    const opening = openingPurse(structure)
    const keep = year < foundedYear + OPENING_YEARS ? opening : Math.max(opening, WEALTH_YEARS * Math.max(0, Math.floor(adultCost)))
    return wealth >= quote.due + extra + keep
  }
  if (!affordable(wealth, quote)) return false
  if (!needsPurse(structure)) return true
  const keep = year < foundedYear + OPENING_YEARS ? openingPurse(structure) : WEALTH_YEARS * Math.max(0, Math.floor(adultCost))
  return wealth >= keep
}

function quoteFor(
  structure: Structure,
  terrain: Uint8Array,
  feature: Uint8Array,
  size: number,
  schedule: LandSchedule,
): Quote {
  const contract: LandTenure = structure.kind === "farmstead" ? schedule.farmland.tenure : schedule.urban.tenure
  let due = 0
  for (const index of structure.tiles) {
    const type = landTypeAt(index, terrain, feature, size, structure.kind !== "farmstead")
    if (!type) continue
    due += tilePrice(schedule[type], contract)
  }
  return { tenure: contract, due, lease: contract === "lease" ? due : 0 }
}

/** Dollars for one tile, folded into the plot's sale or lease. */
function tilePrice(rate: LandRate, contract: LandTenure): number {
  const price = Math.max(0, Math.floor(rate.price))
  if (rate.tenure === contract) return price
  return contract === "sale" ? price * SALE_PER_LEASE : Math.round(price / SALE_PER_LEASE)
}

/**
 * Farmland, forest, marginal, urban, or coast. Open water that does not touch
 * land has no price and is not owned, so this returns null.
 */
function landTypeAt(
  index: number,
  terrain: Uint8Array,
  feature: Uint8Array,
  size: number,
  urban: boolean,
): LandType | null {
  const ground = terrain[index]
  if (ground === Terrain.Sea || ground === Terrain.Fresh) {
    return bordersLand(index, terrain, size) ? "coast" : null
  }
  if (urban) return "urban"
  const cover = feature[index]
  if (cover === Feature.Prairie) return "farmland"
  if (cover === Feature.Forest || cover === Feature.Woodland) return "forest"
  return "marginal"
}

function bordersLand(index: number, terrain: Uint8Array, size: number): boolean {
  const x = index % size
  const y = (index - x) / size
  const neighbors = [index - 1, index + 1, index - size, index + size]
  if (x === 0) neighbors[0] = -1
  if (x + 1 === size) neighbors[1] = -1
  if (y === 0) neighbors[2] = -1
  if (y + 1 === size) neighbors[3] = -1
  return neighbors.some((neighbor) => {
    if (neighbor < 0) return false
    const ground = terrain[neighbor]
    return ground !== Terrain.Sea && ground !== Terrain.Fresh
  })
}

function dollars(value: number): string {
  return `$${value.toLocaleString("en-US")}`
}

function fineMoney(value: number): string {
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
