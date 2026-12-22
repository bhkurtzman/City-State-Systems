import type { Structure } from "@/lib/buildings"
import { reachedEdges, type MapEdge } from "@/lib/caravan"

/** A cog's counterparties. They are not map edges. */
export type SeaLane = "coastal-1" | "coastal-2"
export type MerchantLane = "merchant"
export type PartnerEdge = MapEdge | SeaLane | MerchantLane
import { hashSeed, mulberry32 } from "@/lib/noise"
import type { Good } from "@/lib/produce"
import type { RoadBook } from "@/lib/roads"
import { Terrain } from "@/lib/types"

export type { MapEdge }

/** Tons shipped on one partner last month. The next month's price reads this. */
export type PartnerFlow = Partial<Record<PartnerEdge, Partial<Record<Good, { out: number; in: number }>>>>

export const TRADE_FOCUSES = ["agriculture", "mining", "provisions", "cloth", "industry"] as const
export type TradeFocus = (typeof TRADE_FOCUSES)[number]

export type TradePartner = {
  edge: PartnerEdge
  /** Added to the regional list, per good. */
  markup: Partial<Record<Good, number>>
  /** Monthly tons this partner will buy, per good. The town exports into this. */
  appetite: Partial<Record<Good, number>>
  /** Monthly tons this partner will sell, per good. The town imports from this. */
  importAppetite: Partial<Record<Good, number>>
  /** How fast the price moves once the flow passes that appetite. */
  elasticity: Partial<Record<Good, number>>
  /** The group this partner sells. */
  sells: TradeFocus
  /** The group this partner buys. A different group from the one it sells. */
  buys: TradeFocus
}

/** Usual tons a post will buy and sell together. A road multiplies the split by four. */
const APPETITE_WEIGHT: Partial<Record<Good, number>> = {
  grain: 40,
  wood: 32,
  lumber: 28,
  salt: 28,
  coal: 28,
  fiber: 20,
  livestock: 20,
  hide: 20,
  lime: 20,
  iron: 12,
  barrels: 12,
  "cured-fish": 12,
  "cured-meat": 12,
  "dried-fruit": 12,
  cheese: 12,
  spices: 8,
  leather: 6,
  "iron-parts": 6,
  "iron-tools": 6,
  "wagon-parts": 6,
  "spun-thread": 4,
  shoes: 4,
  textiles: 4,
  clothing: 4,
}

const FOCUS_GOODS: Record<TradeFocus, readonly Good[]> = {
  agriculture: ["grain", "fiber", "livestock", "hide", "dried-fruit", "cheese"],
  mining: ["wood", "lumber", "coal", "iron", "lime"],
  provisions: ["barrels", "salt", "spices", "cured-fish", "cured-meat"],
  cloth: ["leather", "spun-thread", "textiles", "clothing", "shoes"],
  industry: ["wagon-parts", "iron-tools", "iron-parts"],
}

function focusOf(good: Good): TradeFocus | null {
  for (const focus of TRADE_FOCUSES) if (FOCUS_GOODS[focus].includes(good)) return focus
  return null
}

/** Most of the budget, from about two thirds to all but one ton. */
function favoredTons(budget: number, rng: () => number): number {
  const low = Math.min(budget - 1, Math.max(1, Math.round((budget * 2) / 3)))
  const high = Math.max(low, budget - 1)
  return low + Math.floor(rng() * (high - low + 1))
}

/** A near-even share of the budget, between about two fifths and three fifths. */
function middleTons(budget: number, rng: () => number): number {
  const low = Math.max(1, Math.round(budget * 0.4))
  const high = Math.max(low, Math.min(budget - 1, Math.round(budget * 0.6)))
  return low + Math.floor(rng() * (high - low + 1))
}

const EDGES: MapEdge[] = ["north", "east", "south", "west"]
const COASTAL: SeaLane[] = ["coastal-1", "coastal-2"]

function edgeRank(edge: PartnerEdge): number {
  const land = EDGES.indexOf(edge as MapEdge)
  if (land >= 0) return land
  const sea = COASTAL.indexOf(edge as SeaLane)
  if (sea >= 0) return EDGES.length + sea
  return EDGES.length + COASTAL.length
}

type Regional = { price: number; export: boolean; import?: boolean } | null

/**
 * price = base × (1 + tons / appetite) ^ (sign / elasticity).
 * Exports use a negative sign, so a heavier flow pays less. At zero tons the price is the base.
 * Elasticity 2 moves the price about 30% when the flow doubles the appetite.
 */
export function elasticityPrice(base: number, appetite: number, elasticity: number, tons: number, way: "export" | "import"): number {
  const room = Math.max(1, appetite)
  const bend = Math.max(0.5, elasticity)
  const sign = way === "export" ? -1 : 1
  const next = base * Math.pow(1 + Math.max(0, tons) / room, sign / bend)
  return Math.max(1, Math.round(next))
}

/** An edge counts when at least one of its tiles is dry land. */
export function landEdges(terrain: Uint8Array, size: number): MapEdge[] {
  if (size <= 0 || terrain.length < size * size) return []
  return EDGES.filter((edge) => {
    for (let step = 0; step < size; step++) {
      const index =
        edge === "north" ? step : edge === "south" ? (size - 1) * size + step : edge === "west" ? step * size : step * size + (size - 1)
      const tile = terrain[index]
      if (tile !== Terrain.Sea && tile !== Terrain.Fresh) return true
    }
    return false
  })
}

/**
 * One placeholder partner per land edge. Each good is marked up on its own.
 * A finished road multiplies both appetites by four.
 * The markup rolls are unchanged. Appetite comes from its own seed: the partner sells one group and buys another.
 */
export function makePartners(
  seed: string,
  goods: readonly Good[],
  list: Record<Good, Regional>,
  edges: readonly MapEdge[],
  postEdge: MapEdge | null,
  roads: ReadonlySet<MapEdge>,
): TradePartner[] {
  return edges.map((edge) => {
    const rng = mulberry32(hashSeed(`${seed}:partner:${edge}`))
    const focusRng = mulberry32(hashSeed(`${seed}:partner:${edge}:focus`))
    const markup: Partial<Record<Good, number>> = {}
    const appetite: Partial<Record<Good, number>> = {}
    const importAppetite: Partial<Record<Good, number>> = {}
    const elasticity: Partial<Record<Good, number>> = {}
    const seeded = edge !== postEdge || roads.has(edge)
    const factor = seeded ? 4 : 1
    const sellIndex = Math.floor(focusRng() * TRADE_FOCUSES.length)
    let buyIndex = Math.floor(focusRng() * (TRADE_FOCUSES.length - 1))
    if (buyIndex >= sellIndex) buyIndex += 1
    const sells = TRADE_FOCUSES[sellIndex]
    const buys = TRADE_FOCUSES[buyIndex]
    for (const good of goods) {
      if (!list[good]) continue
      const roll = rng() * 0.4 - 0.2
      markup[good] = seeded ? Math.round(roll * 100) / 100 : 0
      rng()
      elasticity[good] = Math.round(15 + rng() * 20) / 10
      const weight = APPETITE_WEIGHT[good]
      const focus = focusOf(good)
      if (!weight || !focus) continue
      const raised = focus === sells || focus === buys
      const scaled = raised ? Math.min(40, Math.round(weight * 1.5)) : Math.max(2, Math.round(weight * 0.5))
      const budget = Math.min(40, Math.max(2, Math.round(scaled * (0.8 + focusRng() * 0.4))))
      const major = raised ? favoredTons(budget, focusRng) : middleTons(budget, focusRng)
      const minor = budget - major
      const buying = focus === sells ? minor : major
      const selling = focus === sells ? major : minor
      appetite[good] = buying * factor
      importAppetite[good] = selling * factor
    }
    return { edge, markup, appetite, importAppetite, elasticity, sells, buys }
  })
}

/** Beer sits with provisions and wax with agriculture. Land partners do not use these weights. */
const COASTAL_WEIGHT: Partial<Record<Good, number>> = { ...APPETITE_WEIGHT, beer: 12, wax: 12 }

function coastalFocus(good: Good): TradeFocus | null {
  if (good === "beer") return "provisions"
  if (good === "wax") return "agriculture"
  return focusOf(good)
}

/**
 * Two sea partners. Markup, elasticity, and focus follow a land route.
 * Both appetites are twenty times the local budget.
 */
export function makeCoastalPartners(seed: string, goods: readonly Good[], list: Record<Good, Regional>): TradePartner[] {
  return COASTAL.map((edge) => {
    const rng = mulberry32(hashSeed(`${seed}:partner:${edge}`))
    const focusRng = mulberry32(hashSeed(`${seed}:partner:${edge}:focus`))
    const markup: Partial<Record<Good, number>> = {}
    const appetite: Partial<Record<Good, number>> = {}
    const importAppetite: Partial<Record<Good, number>> = {}
    const elasticity: Partial<Record<Good, number>> = {}
    const factor = 20
    const sellIndex = Math.floor(focusRng() * TRADE_FOCUSES.length)
    let buyIndex = Math.floor(focusRng() * (TRADE_FOCUSES.length - 1))
    if (buyIndex >= sellIndex) buyIndex += 1
    const sells = TRADE_FOCUSES[sellIndex]
    const buys = TRADE_FOCUSES[buyIndex]
    for (const good of goods) {
      if (!list[good]) continue
      const roll = rng() * 0.4 - 0.2
      markup[good] = Math.round(roll * 100) / 100
      rng()
      elasticity[good] = Math.round(15 + rng() * 20) / 10
      const weight = COASTAL_WEIGHT[good]
      const focus = coastalFocus(good)
      if (!weight || !focus) continue
      const raised = focus === sells || focus === buys
      const scaled = raised ? Math.min(40, Math.round(weight * 1.5)) : Math.max(2, Math.round(weight * 0.5))
      const budget = Math.min(40, Math.max(2, Math.round(scaled * (0.8 + focusRng() * 0.4))))
      const major = raised ? favoredTons(budget, focusRng) : middleTons(budget, focusRng)
      const minor = budget - major
      const buying = focus === sells ? minor : major
      const selling = focus === sells ? major : minor
      appetite[good] = buying * factor
      importAppetite[good] = selling * factor
    }
    return { edge, markup, appetite, importAppetite, elasticity, sells, buys }
  })
}

/** Dry edges a finished caravan road reaches. Those sides use their seeded prices. */
export function roadEdges(structures: readonly Structure[], owned: ReadonlySet<number>, book: RoadBook, terrain: Uint8Array, size: number): MapEdge[] {
  const land = new Set(landEdges(terrain, size))
  const found = new Set<MapEdge>()
  for (const structure of structures) {
    if (structure.kind !== "caravan-house" || structure.pending || structure.removing || !owned.has(structure.id)) continue
    for (const edge of reachedEdges(structure, book, size)) if (land.has(edge)) found.add(edge)
  }
  return EDGES.filter((edge) => found.has(edge))
}

/**
 * A caravan opens any dry edge its finished road reaches.
 * Every trader then uses every open edge.
 */
export function openEdges(structures: readonly Structure[], owned: ReadonlySet<number>, book: RoadBook, terrain: Uint8Array, size: number): MapEdge[] {
  return roadEdges(structures, owned, book, terrain, size)
}

export type ImportHold = { good: Good; tons: number; edge: PartnerEdge; price: number }

export type PartnerSnap = { left: Record<string, number>; flow: PartnerFlow; holds: ImportHold[] }

export type TradeDesk = {
  live: boolean
  /** List is the posts' base when that side is open, otherwise the best export base. Bid and ask include last month's tons. */
  price(good: Good, lane: "list" | "bid" | "ask"): number | null
  /** Monthly tons the open partners will clear. Producers read this beside the wagon slots. */
  appetite(good: Good, way: "export" | "import"): number
  /** Tons still open on the best-priced partner that clears this haul. */
  laneLeft(good: Good, way: "export" | "import", town: number, haul: number): number
  bookExport(good: Good, town: number, haul: number): { edge: PartnerEdge; price: number } | null
  bookImport(good: Good, tons: number, town: number, haul: number): { foreign: number; edge: PartnerEdge } | null
  /** A direct buy from partners on the given edges. Tenths are allowed, and the haul test is not applied. */
  buyDirect(good: Good, tons: number, edges: readonly MapEdge[]): { price: number; edge: PartnerEdge } | null
  /** Sets appetite aside without counting the tons as shipped. Payment notes them later. */
  holdImport(good: Good, tons: number, town: number, haul: number): { foreign: number; edge: PartnerEdge } | null
  /** Tons set aside for this good, still unpaid. */
  heldTons(good: Good): number
  /** Drops unpaid tons off the hold. The appetite stays taken until undoHold puts it back. */
  takeHold(good: Good, tons: number): ImportHold[] | null
  undoHold(slice: ImportHold): void
  /** Counts tons that were held and have now been paid for. */
  noteImport(edge: PartnerEdge, good: Good, tons: number): void
  flow(): PartnerFlow
  capture(): PartnerSnap
  restore(saved: PartnerSnap): void
}

type Lane = { edge: PartnerEdge; price: number; left: number }

function deadDesk(): TradeDesk {
  return {
    live: false,
    price: () => null,
    appetite: () => 0,
    laneLeft: () => 0,
    bookExport: () => null,
    bookImport: () => null,
    buyDirect: () => null,
    holdImport: () => null,
    heldTons: () => 0,
    takeHold: () => null,
    undoHold: () => undefined,
    noteImport: () => undefined,
    flow: () => ({}),
    capture: () => ({ left: {}, flow: {}, holds: [] }),
    restore: () => undefined,
  }
}

function cloneFlow(flow: PartnerFlow): PartnerFlow {
  const next: PartnerFlow = {}
  for (const edge of Object.keys(flow) as PartnerEdge[]) {
    const goods = flow[edge]
    if (!goods) continue
    const copy: Partial<Record<Good, { out: number; in: number }>> = {}
    for (const good of Object.keys(goods) as Good[]) {
      const row = goods[good]
      if (!row) continue
      copy[good] = { out: row.out, in: row.in }
    }
    next[edge] = copy
  }
  return next
}

/**
 * Partners for this month. Prices stay fixed. Appetite is what the wagon still has left.
 * No open edge leaves the desk idle, and the town keeps the regional list.
 */
export function bindPartners(
  seed: string,
  goods: readonly Good[],
  list: Record<Good, Regional>,
  structures: readonly Structure[],
  owned: ReadonlySet<number>,
  book: RoadBook,
  terrain: Uint8Array,
  prior: PartnerFlow | undefined,
): TradeDesk {
  const size = Math.round(Math.sqrt(terrain.length))
  const land = landEdges(terrain, size)
  const open = new Set(openEdges(structures, owned, book, terrain, size))
  if (open.size === 0) return deadDesk()
  const partners = makePartners(seed, goods, list, land, null, new Set(roadEdges(structures, owned, book, terrain, size))).filter((partner) => open.has(partner.edge as MapEdge))
  return openDesk(partners, list, null, prior ?? {})
}

/** Coastal 1 and Coastal 2. The caller opens this once a wharf owns a cog. */
export function bindCoastal(seed: string, goods: readonly Good[], list: Record<Good, Regional>, prior: PartnerFlow | undefined): TradeDesk {
  return openDesk(makeCoastalPartners(seed, goods, list), list, null, prior ?? {})
}

function openDesk(partners: readonly TradePartner[], list: Record<Good, Regional>, post: MapEdge | null, history: PartnerFlow): TradeDesk {
  const remaining = new Map<string, number>()
  const shipped: PartnerFlow = {}
  const holds: ImportHold[] = []
  const token = (edge: PartnerEdge, good: Good, way: "export" | "import") => `${edge}:${good}:${way}`

  const baseOf = (partner: TradePartner, good: Good): number | null => {
    const regional = list[good]
    if (!regional) return null
    return Math.max(1, Math.round(regional.price * (1 + (partner.markup[good] ?? 0))))
  }
  const traded = (good: Good, way: "export" | "import"): boolean => {
    const regional = list[good]
    if (!regional) return false
    if (way === "export") return regional.export
    return regional.import !== false
  }
  const capOf = (partner: TradePartner, good: Good, way: "export" | "import") =>
    (way === "export" ? partner.appetite[good] : partner.importAppetite[good]) ?? 0
  const quoted = (partner: TradePartner, good: Good, way: "export" | "import"): number | null => {
    if (!traded(good, way)) return null
    const base = baseOf(partner, good)
    const appetite = capOf(partner, good, way)
    if (base === null || appetite <= 0) return null
    const tons = history[partner.edge]?.[good]?.[way === "export" ? "out" : "in"] ?? 0
    return elasticityPrice(base, appetite, partner.elasticity[good] ?? 2, tons, way)
  }
  const lanes = (good: Good, way: "export" | "import", town: number, haul: number): Lane[] => {
    const rows: Lane[] = []
    for (const partner of partners) {
      const price = quoted(partner, good, way)
      if (price === null) continue
      const left = remaining.get(token(partner.edge, good, way)) ?? capOf(partner, good, way)
      if (left < 1) continue
      const clears = way === "export" ? price - town >= haul : town - price >= haul
      if (!clears) continue
      rows.push({ edge: partner.edge, price, left })
    }
    rows.sort((a, b) => (way === "export" ? b.price - a.price : a.price - b.price) || edgeRank(a.edge) - edgeRank(b.edge))
    return rows
  }
  const note = (edge: PartnerEdge, good: Good, way: "out" | "in", tons: number) => {
    const goods = shipped[edge] ?? {}
    const row = goods[good] ?? { out: 0, in: 0 }
    row[way] += tons
    goods[good] = row
    shipped[edge] = goods
  }
  const claimImport = (good: Good, tons: number, town: number, haul: number): Lane | null => {
    if (tons < 1) return null
    const pick = lanes(good, "import", town, haul)[0]
    if (!pick || pick.left < tons) return null
    remaining.set(token(pick.edge, good, "import"), pick.left - tons)
    return pick
  }

  return {
    live: true,
    price(good, lane) {
      if (lane === "list") {
        const home = post !== null ? partners.find((partner) => partner.edge === post) : undefined
        if (home && traded(good, "export")) {
          const base = baseOf(home, good)
          if (base !== null) return base
        }
        let best: number | null = null
        for (const partner of partners) {
          if (!traded(good, "export")) break
          const base = baseOf(partner, good)
          if (base === null) continue
          if (best === null || base > best) best = base
        }
        if (best !== null) return best
        let cheap: number | null = null
        for (const partner of partners) {
          if (!traded(good, "import")) break
          const base = baseOf(partner, good)
          if (base === null) continue
          if (cheap === null || base < cheap) cheap = base
        }
        return cheap
      }
      const way = lane === "bid" ? "export" : "import"
      if (!traded(good, way)) return null
      let pick: number | null = null
      for (const partner of partners) {
        const price = quoted(partner, good, way)
        if (price === null) continue
        if (pick === null || (way === "export" ? price > pick : price < pick)) pick = price
      }
      return pick
    },
    appetite(good, way) {
      if (!traded(good, way)) return 0
      let tons = 0
      for (const partner of partners) tons += capOf(partner, good, way)
      return tons
    },
    laneLeft(good, way, town, haul) {
      return lanes(good, way, town, haul)[0]?.left ?? 0
    },
    bookExport(good, town, haul) {
      const pick = lanes(good, "export", town, haul)[0]
      if (!pick) return null
      remaining.set(token(pick.edge, good, "export"), pick.left - 1)
      note(pick.edge, good, "out", 1)
      return { edge: pick.edge, price: pick.price }
    },
    bookImport(good, tons, town, haul) {
      const pick = claimImport(good, tons, town, haul)
      if (!pick) return null
      note(pick.edge, good, "in", tons)
      return { foreign: pick.price * tons, edge: pick.edge }
    },
    buyDirect(good, tons, edges) {
      if (tons <= 0 || edges.length === 0) return null
      const allowed = new Set(edges)
      let pick: Lane | null = null
      for (const partner of partners) {
        if (!allowed.has(partner.edge as MapEdge)) continue
        const price = quoted(partner, good, "import")
        if (price === null) continue
        const left = remaining.get(token(partner.edge, good, "import")) ?? capOf(partner, good, "import")
        if (left + 1e-9 < tons) continue
        if (!pick || price < pick.price || (price === pick.price && edgeRank(partner.edge) < edgeRank(pick.edge))) {
          pick = { edge: partner.edge, price, left }
        }
      }
      if (!pick) return null
      remaining.set(token(pick.edge, good, "import"), pick.left - tons)
      note(pick.edge, good, "in", tons)
      return { price: pick.price, edge: pick.edge }
    },
    holdImport(good, tons, town, haul) {
      const pick = claimImport(good, tons, town, haul)
      if (!pick) return null
      holds.push({ good, tons, edge: pick.edge, price: pick.price })
      return { foreign: pick.price * tons, edge: pick.edge }
    },
    heldTons(good) {
      let tons = 0
      for (const hold of holds) if (hold.good === good) tons += hold.tons
      return tons
    },
    takeHold(good, tons) {
      if (tons < 1) return null
      let have = 0
      for (const hold of holds) if (hold.good === good) have += hold.tons
      if (have < tons) return null
      const taken: ImportHold[] = []
      let left = tons
      for (let index = 0; index < holds.length && left > 0; index++) {
        const hold = holds[index]
        if (hold.good !== good) continue
        const slice = Math.min(hold.tons, left)
        taken.push({ good, tons: slice, edge: hold.edge, price: hold.price })
        hold.tons -= slice
        left -= slice
        if (hold.tons <= 0) {
          holds.splice(index, 1)
          index -= 1
        }
      }
      return taken
    },
    undoHold(slice) {
      const key = token(slice.edge, slice.good, "import")
      remaining.set(key, (remaining.get(key) ?? 0) + slice.tons)
      holds.push({ ...slice })
    },
    noteImport(edge, good, tons) {
      if (tons > 0) note(edge, good, "in", tons)
    },
    flow: () => cloneFlow(shipped),
    capture() {
      const left: Record<string, number> = {}
      for (const [key, value] of remaining) left[key] = value
      return { left, flow: cloneFlow(shipped), holds: holds.map((hold) => ({ ...hold })) }
    },
    restore(saved) {
      remaining.clear()
      for (const key of Object.keys(saved.left)) remaining.set(key, saved.left[key] ?? 0)
      for (const edge of Object.keys(shipped) as PartnerEdge[]) delete shipped[edge]
      const copy = cloneFlow(saved.flow)
      for (const edge of Object.keys(copy) as PartnerEdge[]) shipped[edge] = copy[edge]
      holds.splice(0, holds.length, ...(saved.holds ?? []).map((hold) => ({ ...hold })))
    },
  }
}
