import { Feature, Terrain, type Coast } from "@/lib/types"

/** A new farmstead settles inside this range. A pending draft outside it is dropped. */
export const FARMSTEAD_MIN = 20
export const FARMSTEAD_CAP = 1200

export type PlopKind = "trading-post" | "workshop" | "market" | "sawpit" | "shop"
export type StructureKind = "farmstead" | "shack" | "construction-office" | "caravan-house" | "wharf" | "schoolhouse" | "grammar-school" | PlopKind
export type BuildTool = StructureKind | "logging-camp" | "mining-camp" | "cart-path" | "wooden-bridge" | "delete"

/** Standing buildings of these kinds, not ones marked for removal. Deleting one frees the slot. */
export const BUILD_CAP: Partial<Record<BuildTool, number>> = {
  "construction-office": 1,
  "trading-post": 1,
  market: 1,
  sawpit: 1,
}

export function canBuild(structures: readonly Structure[], tool: BuildTool | null): boolean {
  if (!tool || tool === "delete") return true
  const cap = BUILD_CAP[tool]
  if (cap === undefined) return true
  return structures.filter((structure) => structure.kind === tool && !structure.removing).length < cap
}

export const BASIC_BUILDINGS: readonly { id: BuildTool; label: string; enabled: boolean }[] = [
  { id: "farmstead", label: "Farmstead", enabled: true },
  { id: "shack", label: "Shack", enabled: true },
  { id: "construction-office", label: "Construction Office", enabled: true },
  { id: "trading-post", label: "Trading Post", enabled: true },
  { id: "logging-camp", label: "Logging Camp", enabled: false },
  { id: "mining-camp", label: "Mining Camp", enabled: false },
  { id: "market", label: "Market", enabled: true },
  { id: "sawpit", label: "Sawpit", enabled: true },
]

export const PLOP_STYLE: Record<PlopKind, { fill: string; label: string }> = {
  "trading-post": { fill: "#6e4420", label: "TP" },
  workshop: { fill: "#e07a1a", label: "WS" },
  market: { fill: "#2c6cb5", label: "M" },
  sawpit: { fill: "#a56b2f", label: "SP" },
  shop: { fill: "#2c6cb5", label: "Sh" },
}

export const HOME_STYLE = { fill: "#2f8a3e", label: "H" }
export const SHACK_STYLE = { fill: HOME_STYLE.fill, label: "S" }
export const OFFICE_STYLE = { fill: "#e0b400", label: "CO" }
export const CARAVAN_STYLE = { fill: "#7a2f4a", label: "CH" }
export const WHARF_STYLE = { fill: "#146678", label: "Wf" }
/** A wharf before it trades. Wetland on the land half adds the cart-path wetland bill. */
export const WHARF_HOURS = 2000
export const WHARF_WOOD = 5000
export const WHARF_LUMBER = 3000
export const WHARF_PARTS = 30
const WHARF_WETLAND_HOURS = 30
const WHARF_WETLAND_WOOD = 100
export const SCHOOL_STYLE = { fill: "#f7f4ea", label: "SH", ink: "#1c2430" }
export const GRAMMAR_STYLE = { fill: "#f7f4ea", label: "GS", ink: "#1c2430" }
export const OFFICE_SPAN = 3
export const CARAVAN_WIDTH = 2
export const CARAVAN_HEIGHT = 3

const STRUCTURE_NAME: Record<StructureKind, string> = {
  farmstead: "Farmstead",
  shack: "Shack",
  "construction-office": "Construction Office",
  "trading-post": "Trading Post",
  "caravan-house": "Caravan House",
  wharf: "Wharf",
  workshop: "Workshop",
  market: "Market",
  sawpit: "Sawpit",
  shop: "Shop",
  schoolhouse: "Schoolhouse",
  "grammar-school": "Grammar School",
}

export type Structure = {
  id: number
  kind: StructureKind
  /** Packed cell indexes, ascending. */
  tiles: number[]
  /** Tiles painted since the last month. A planned structure lists every tile here. */
  fresh: number[]
  pending: boolean
  removing: boolean
  /** Two packed cells, or null when a farmstead has no home yet. */
  home: [number, number] | null
}

export type Settlement = {
  nextId: number
  structures: Structure[]
}

export function emptySettlement(): Settlement {
  return { nextId: 1, structures: [] }
}

export function isPlop(tool: BuildTool | null): tool is PlopKind {
  return tool === "trading-post" || tool === "workshop" || tool === "market" || tool === "sawpit" || tool === "shop"
}

/** A building dropped by one click: a 2×2 shop, a 1×2 shack, a 1×2 schoolhouse, a 1×3 grammar school, or a 3×3 office. */
export function isPlaced(tool: BuildTool | null): tool is PlopKind | "shack" | "construction-office" | "caravan-house" | "wharf" | "schoolhouse" | "grammar-school" {
  return isPlop(tool) || tool === "shack" || tool === "construction-office" || tool === "caravan-house" || tool === "wharf" || tool === "schoolhouse" || tool === "grammar-school"
}

/** Prairie, scrub, or barren, and not a mountain. */
export function shackGround(terrain: Uint8Array, feature: Uint8Array, index: number): boolean {
  if (terrain[index] === Terrain.Mountain) return false
  const cover = feature[index]
  return cover === Feature.Prairie || cover === Feature.Scrub || cover === Feature.Barren
}

export type ShackPreview = { tiles: [number, number]; open: boolean }

/**
 * A 1×2 shack. The cell east of the click is used when that pair is on the map
 * and open. Otherwise the cell to the south. A closed pair is returned so the
 * ghost can draw red; null when neither pair fits on the map.
 */
export function shackPreview(
  x: number,
  y: number,
  size: number,
  terrain: Uint8Array,
  feature: Uint8Array,
  blocked: (index: number) => boolean,
): ShackPreview | null {
  if (x < 0 || y < 0 || x >= size || y >= size) return null
  const origin = y * size + x
  const east = x + 1 < size ? ([origin, origin + 1] as [number, number]) : null
  const south = y + 1 < size ? ([origin, origin + size] as [number, number]) : null
  const open = (pair: [number, number]) => pair.every((index) => shackGround(terrain, feature, index) && !blocked(index))
  if (east && open(east)) return { tiles: east, open: true }
  if (south && open(south)) return { tiles: south, open: true }
  if (east) return { tiles: east, open: false }
  if (south) return { tiles: south, open: false }
  return null
}

/** A 1×2 shop. East of the click when that pair is open, otherwise south. Wetland and mountain are refused. */
export function shopPreview(
  x: number,
  y: number,
  size: number,
  terrain: Uint8Array,
  feature: Uint8Array,
  blocked: (index: number) => boolean,
): ShackPreview | null {
  if (x < 0 || y < 0 || x >= size || y >= size) return null
  const origin = y * size + x
  const east = x + 1 < size ? ([origin, origin + 1] as [number, number]) : null
  const south = y + 1 < size ? ([origin, origin + size] as [number, number]) : null
  const open = (pair: [number, number]) => pair.every((index) => raisedGround(terrain, feature, index) && !blocked(index))
  if (east && open(east)) return { tiles: east, open: true }
  if (south && open(south)) return { tiles: south, open: true }
  if (east) return { tiles: east, open: false }
  if (south) return { tiles: south, open: false }
  return null
}

/** A 1×3 grammar school. East of the click when that run is open, otherwise south. Wetland and mountain are refused. */
export function grammarPreview(
  x: number,
  y: number,
  size: number,
  terrain: Uint8Array,
  feature: Uint8Array,
  blocked: (index: number) => boolean,
): { tiles: number[]; open: boolean } | null {
  if (x < 0 || y < 0 || x >= size || y >= size) return null
  const origin = y * size + x
  const east = x + 2 < size ? [origin, origin + 1, origin + 2] : null
  const south = y + 2 < size ? [origin, origin + size, origin + size * 2] : null
  const fits = (tiles: number[]) => tiles.every((index) => raisedGround(terrain, feature, index) && !blocked(index))
  if (east && fits(east)) return { tiles: east, open: true }
  if (south && fits(south)) return { tiles: south, open: true }
  if (east) return { tiles: east, open: false }
  if (south) return { tiles: south, open: false }
  return null
}

export type OfficePreview = { tiles: number[]; open: boolean }

/**
 * On-map cells of a rectangle with the click as the northwest corner.
 * North–south is the row count and east–west is the column count.
 * Null when a side is below 1 or the full rectangle is outside 20 to 1,200 tiles.
 * Roads and buildings are not checked here.
 */
export function farmRect(
  x: number,
  y: number,
  northSouth: number,
  eastWest: number,
  size: number,
): { x: number; y: number }[] | null {
  if (!Number.isInteger(northSouth) || !Number.isInteger(eastWest) || northSouth < 1 || eastWest < 1) return null
  const tiles = northSouth * eastWest
  if (tiles < FARMSTEAD_MIN || tiles > FARMSTEAD_CAP) return null
  if (x < 0 || y < 0 || x >= size || y >= size) return null
  const rows = Math.min(northSouth, size - y)
  const columns = Math.min(eastWest, size - x)
  const cells: { x: number; y: number }[] = []
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) cells.push({ x: x + column, y: y + row })
  }
  return cells
}

/** A 3×3 office with the click as the northwest corner. Null when the square leaves the map. */
export function officePreview(
  x: number,
  y: number,
  size: number,
  terrain: Uint8Array,
  feature: Uint8Array,
  blocked: (index: number) => boolean,
): OfficePreview | null {
  if (x < 0 || y < 0 || x + OFFICE_SPAN > size || y + OFFICE_SPAN > size) return null
  const tiles: number[] = []
  for (let row = 0; row < OFFICE_SPAN; row++) {
    for (let column = 0; column < OFFICE_SPAN; column++) tiles.push((y + row) * size + (x + column))
  }
  const open = tiles.every((index) => !isWater(terrain, feature, index) && !blocked(index))
  return { tiles, open }
}

export type CaravanPreview = { tiles: number[]; open: boolean }

/** A 2×3 caravan house with the click as the northwest corner. */
export function caravanPreview(
  x: number,
  y: number,
  size: number,
  terrain: Uint8Array,
  feature: Uint8Array,
  blocked: (index: number) => boolean,
): CaravanPreview | null {
  if (x < 0 || y < 0 || x + CARAVAN_WIDTH > size || y + CARAVAN_HEIGHT > size) return null
  const tiles: number[] = []
  for (let row = 0; row < CARAVAN_HEIGHT; row++) {
    for (let column = 0; column < CARAVAN_WIDTH; column++) tiles.push((y + row) * size + (x + column))
  }
  const open = tiles.every((index) => raisedGround(terrain, feature, index) && !blocked(index))
  return { tiles, open }
}

export type WharfPreview = { tiles: number[] }

/** Hours and goods for a placed wharf. Each wetland tile on the land half adds 30 man-hours and 1 t of wood. */
export function wharfBill(terrain: Uint8Array, feature: Uint8Array, tiles: readonly number[]): { hours: number; wood: number; lumber: number; parts: number } {
  let hours = WHARF_HOURS
  let wood = WHARF_WOOD
  for (const index of tiles) {
    if (terrain[index] !== Terrain.Flat || feature[index] !== Feature.Wetland) continue
    hours += WHARF_WETLAND_HOURS
    wood += WHARF_WETLAND_WOOD
  }
  return { hours, wood, lumber: WHARF_LUMBER, parts: WHARF_PARTS }
}

/**
 * A 2×3 wharf with the click as the northwest corner. One half is flat land, wetland allowed,
 * and the other half is sea or fresh water that reaches the sea. The long side follows the shore.
 * Two tiles of open water stand beyond the water half, and the line past them hits land before the map edge.
 * A sea berth also needs land in the map's ocean direction before that edge.
 * Null when no 2×3 fits on the map. The tiles are drawn red when the shore test fails.
 */
export function wharfPreview(
  x: number,
  y: number,
  size: number,
  terrain: Uint8Array,
  blocked: (index: number) => boolean,
  coast: Coast = "none",
): (WharfPreview & { open: boolean }) | null {
  const layouts = wharfLayouts(x, y, size)
  if (layouts.length === 0) return null
  let best: { tiles: number[]; depth: number } | null = null
  for (const layout of layouts) {
    if (!wharfOpen(layout, size, terrain, blocked, coast)) continue
    const depth = wharfDepth(layout, size, terrain)
    if (!best || depth > best.depth) best = { tiles: layout.tiles, depth }
  }
  if (best) return { tiles: best.tiles, open: true }
  return { tiles: layouts[0].tiles, open: false }
}

type WharfLayout = { tiles: number[]; land: number[]; water: number[]; dx: number; dy: number }

function wharfLayouts(x: number, y: number, size: number): WharfLayout[] {
  const specs: { columns: number; rows: number; waterColumn: number; waterRow: number; dx: number; dy: number }[] = [
    { columns: 2, rows: 3, waterColumn: 0, waterRow: -1, dx: -1, dy: 0 },
    { columns: 2, rows: 3, waterColumn: 1, waterRow: -1, dx: 1, dy: 0 },
    { columns: 3, rows: 2, waterColumn: -1, waterRow: 0, dx: 0, dy: -1 },
    { columns: 3, rows: 2, waterColumn: -1, waterRow: 1, dx: 0, dy: 1 },
  ]
  const layouts: WharfLayout[] = []
  for (const spec of specs) {
    if (x < 0 || y < 0 || x + spec.columns > size || y + spec.rows > size) continue
    const tiles: number[] = []
    const land: number[] = []
    const water: number[] = []
    for (let row = 0; row < spec.rows; row++) {
      for (let column = 0; column < spec.columns; column++) {
        const index = (y + row) * size + (x + column)
        tiles.push(index)
        const wet = (spec.waterColumn >= 0 && column === spec.waterColumn) || (spec.waterRow >= 0 && row === spec.waterRow)
        if (wet) water.push(index)
        else land.push(index)
      }
    }
    layouts.push({ tiles, land, water, dx: spec.dx, dy: spec.dy })
  }
  return layouts
}

function wharfOpen(layout: WharfLayout, size: number, terrain: Uint8Array, blocked: (index: number) => boolean, coast: Coast): boolean {
  if (layout.tiles.some(blocked)) return false
  if (layout.land.some((index) => terrain[index] !== Terrain.Flat)) return false
  if (layout.water.some((index) => !channel(terrain, index) || !reachesSea(terrain, size, index))) return false
  for (const index of layout.water) {
    const x = index % size
    const y = (index - x) / size
    for (let step = 1; step <= 2; step++) {
      const nx = x + layout.dx * step
      const ny = y + layout.dy * step
      if (nx < 0 || ny < 0 || nx >= size || ny >= size || !channel(terrain, ny * size + nx)) return false
    }
    if (!sheltered(terrain, size, x + layout.dx * 3, y + layout.dy * 3, layout.dx, layout.dy)) return false
  }
  return seaSheltered(layout, size, terrain, coast)
}

/** A sea berth needs land toward the open ocean. A fresh-water berth keeps the cross-channel test only. */
function seaSheltered(layout: WharfLayout, size: number, terrain: Uint8Array, coast: Coast): boolean {
  const vector = seaVector(coast)
  if (!vector || layout.water.every((index) => terrain[index] !== Terrain.Sea)) return true
  for (const index of layout.water) {
    if (terrain[index] !== Terrain.Sea) continue
    const x = index % size
    const y = (index - x) / size
    if (!sheltered(terrain, size, x + vector.dx, y + vector.dy, vector.dx, vector.dy)) return false
  }
  return true
}

function seaVector(coast: Coast): { dx: number; dy: number } | null {
  if (coast === "west") return { dx: -1, dy: 0 }
  if (coast === "east") return { dx: 1, dy: 0 }
  if (coast === "north") return { dx: 0, dy: -1 }
  if (coast === "south") return { dx: 0, dy: 1 }
  return null
}

function wharfDepth(layout: WharfLayout, size: number, terrain: Uint8Array): number {
  let depth = Number.POSITIVE_INFINITY
  for (const index of layout.water) {
    let x = index % size
    let y = (index - x) / size
    let run = 0
    while (x >= 0 && y >= 0 && x < size && y < size && channel(terrain, y * size + x)) {
      run += 1
      x += layout.dx
      y += layout.dy
    }
    if (run < depth) depth = run
  }
  return depth
}

function channel(terrain: Uint8Array, index: number): boolean {
  const ground = terrain[index]
  return ground === Terrain.Sea || ground === Terrain.Fresh
}

/** The line past the clearance hits dry ground before it leaves the map. */
function sheltered(terrain: Uint8Array, size: number, x: number, y: number, dx: number, dy: number): boolean {
  let cx = x
  let cy = y
  while (cx >= 0 && cy >= 0 && cx < size && cy < size) {
    if (!channel(terrain, cy * size + cx)) return true
    cx += dx
    cy += dy
  }
  return false
}

let seaReachKey: Uint8Array | null = null
let seaReachMask: Uint8Array | null = null

/** Fresh water that can reach the sea by a cardinal walk, or a sea tile itself. */
function reachesSea(terrain: Uint8Array, size: number, index: number): boolean {
  if (terrain[index] === Terrain.Sea) return true
  if (terrain[index] !== Terrain.Fresh) return false
  if (seaReachKey !== terrain || seaReachMask?.length !== terrain.length) {
    seaReachMask = markSeaReach(terrain, size)
    seaReachKey = terrain
  }
  return seaReachMask[index] === 1
}

function markSeaReach(terrain: Uint8Array, size: number): Uint8Array {
  const reach = new Uint8Array(terrain.length)
  const queue = new Int32Array(terrain.length)
  let head = 0
  let tail = 0
  const push = (index: number) => {
    if (reach[index]) return
    reach[index] = 1
    queue[tail++] = index
  }
  for (let index = 0; index < terrain.length; index++) {
    if (terrain[index] !== Terrain.Fresh) continue
    const x = index % size
    const y = (index - x) / size
    if (
      (x > 0 && terrain[index - 1] === Terrain.Sea) ||
      (x + 1 < size && terrain[index + 1] === Terrain.Sea) ||
      (y > 0 && terrain[index - size] === Terrain.Sea) ||
      (y + 1 < size && terrain[index + size] === Terrain.Sea)
    ) push(index)
  }
  while (head < tail) {
    const index = queue[head++]
    const x = index % size
    const y = (index - x) / size
    const step = (nx: number, ny: number) => {
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) return
      const next = ny * size + nx
      if (reach[next] || terrain[next] !== Terrain.Fresh) return
      reach[next] = 1
      queue[tail++] = next
    }
    step(x - 1, y)
    step(x + 1, y)
    step(x, y - 1)
    step(x, y + 1)
  }
  return reach
}

/** Sea, a lake, a river, or wetland. Lakes and rivers are both stored as fresh water. */
export function isWater(terrain: Uint8Array, feature: Uint8Array, index: number): boolean {
  const ground = terrain[index]
  if (ground === Terrain.Sea || ground === Terrain.Fresh) return true
  return feature[index] === Feature.Wetland
}

/** A workshop or caravan house. Wetland and mountain are refused. Woods are cleared later. */
export function raisedGround(terrain: Uint8Array, feature: Uint8Array, index: number): boolean {
  if (terrain[index] === Terrain.Mountain) return false
  return !isWater(terrain, feature, index)
}

/** Woodland is 20 man-hours and 2 t. Forest is 50 man-hours and 5 t. The wood waits for the building's pantry. */
export function coverClear(feature: Uint8Array, tiles: readonly number[]): { hours: number; wood: number } {
  let hours = 0
  let wood = 0
  for (const index of tiles) {
    const cover = feature[index]
    if (cover === Feature.Woodland) {
      hours += 20
      wood += 200
    } else if (cover === Feature.Forest) {
      hours += 50
      wood += 500
    }
  }
  return { hours, wood }
}

/** Northwest corner plus the other three cells, or null when the footprint leaves the map. */
export function plopTiles(x: number, y: number, size: number): number[] | null {
  if (x < 0 || y < 0 || x + 1 >= size || y + 1 >= size) return null
  const origin = y * size + x
  return [origin, origin + 1, origin + size, origin + size + 1]
}

export function structureAt(settlement: Settlement, index: number): Structure | null {
  return findStructure(settlement, index) ?? null
}

export function structureKindName(kind: StructureKind): string {
  return STRUCTURE_NAME[kind]
}

export function structureLabel(settlement: Settlement, index: number): string | null {
  const structure = structureAt(settlement, index)
  if (!structure) return null
  const name = structureKindName(structure.kind)
  if (structure.removing) return `${name}, removing`
  if (structure.pending || structure.fresh.includes(index)) return `${name}, planned`
  return name
}

/**
 * A 1×2 home on dry land. Flat ground wins, and a one-cell gap from the farm edge
 * wins when a pair can sit fully inside. Water never holds the house. The scan
 * starts at the northwest tile.
 */
export function placeHome(
  tiles: readonly number[],
  terrain: Uint8Array,
  feature: Uint8Array,
  size: number,
): [number, number] | null {
  if (tiles.length < 2) return null
  const set = new Set(tiles)
  let best: [number, number] | null = null
  let bestScore = 4
  for (const index of tiles) {
    if (isWater(terrain, feature, index)) continue
    const x = index % size
    const y = (index - x) / size
    const others: number[] = []
    if (x + 1 < size && set.has(index + 1) && !isWater(terrain, feature, index + 1)) others.push(index + 1)
    if (y + 1 < size && set.has(index + size) && !isWater(terrain, feature, index + size)) others.push(index + size)
    for (const other of others) {
      const score = pairScore(index, other, set, terrain, size)
      if (score < bestScore) {
        bestScore = score
        best = [index, other]
      }
    }
  }
  return best
}

export function applyBuild(
  settlement: Settlement,
  tool: BuildTool | null,
  cells: readonly { x: number; y: number }[],
  terrain: Uint8Array,
  feature: Uint8Array,
  size: number,
  mode: "tap" | "stroke" | "place" | "stamp",
  latch: Set<number>,
  allowNew = false,
  roads: ReadonlySet<number> = new Set(),
  coast: Coast = "none",
): Settlement {
  if (cells.length === 0 || tool === null) return settlement
  if (tool === "farmstead") {
    if (mode === "stamp") return stampRectangle(settlement, cells, size, terrain, feature, roads)
    return mode === "tap"
      ? tapFarm(settlement, pack(cells[0], size), size, terrain, feature, roads)
      : paintStroke(settlement, cells.map((cell) => pack(cell, size)), size, terrain, feature, allowNew, roads)
  }
  if (tool === "delete") {
    return eraseStroke(
      settlement,
      cells.map((cell) => pack(cell, size)),
      size,
      terrain,
      feature,
      latch,
      roads,
    )
  }
  if (mode === "place" && tool === "shack") {
    return placeShack(settlement, cells[0].x, cells[0].y, size, terrain, feature, roads)
  }
  if (mode === "place" && tool === "shop") {
    return placeShop(settlement, cells[0].x, cells[0].y, size, terrain, feature, roads)
  }
  if (mode === "place" && tool === "schoolhouse") {
    return placeSchool(settlement, cells[0].x, cells[0].y, size, terrain, feature, roads)
  }
  if (mode === "place" && tool === "grammar-school") {
    return placeGrammar(settlement, cells[0].x, cells[0].y, size, terrain, feature, roads)
  }
  if (mode === "place" && tool === "construction-office") {
    if (!canBuild(settlement.structures, tool)) return settlement
    return placeOffice(settlement, cells[0].x, cells[0].y, size, terrain, feature, roads)
  }
  if (mode === "place" && tool === "caravan-house") {
    return placeCaravan(settlement, cells[0].x, cells[0].y, size, terrain, feature, roads)
  }
  if (mode === "place" && tool === "wharf") {
    return placeWharf(settlement, cells[0].x, cells[0].y, size, terrain, roads, coast)
  }
  if (mode === "place" && isPlop(tool)) {
    if (!canBuild(settlement.structures, tool)) return settlement
    return placePlop(settlement, cells[0].x, cells[0].y, size, tool, terrain, feature, roads)
  }
  return settlement
}

/**
 * Drafts become real. A farmstead with no dry 1×2 for a house is dropped, including
 * one that is simply too small. A structure marked for removal is dropped. A house
 * that still sits on dry farm tiles is kept.
 */
export function commitSettlement(
  settlement: Settlement,
  terrain: Uint8Array,
  feature: Uint8Array,
  size: number,
): Settlement {
  const structures: Structure[] = []
  for (const structure of settlement.structures) {
    if (structure.removing) continue
    if (structure.kind === "farmstead") {
      let tiles = structure.tiles
      if (structure.pending && tiles.length < FARMSTEAD_MIN) continue
      if (tiles.length > FARMSTEAD_CAP) {
        if (structure.pending) continue
        const planned = new Set(structure.fresh)
        tiles = tiles.filter((tile) => !planned.has(tile))
        if (tiles.length === 0) continue
      }
      const kept = structure.home && homeFits(structure.home, tiles) && dryPair(structure.home, terrain, feature)
      const home = kept ? structure.home : placeHome(tiles, terrain, feature, size)
      if (!home) continue
      structures.push({ ...structure, tiles, pending: false, fresh: [], removing: false, home })
      continue
    }
    structures.push({ ...structure, pending: false, fresh: [], removing: false })
  }
  return { ...settlement, structures }
}

function paintStroke(
  settlement: Settlement,
  indices: readonly number[],
  size: number,
  terrain: Uint8Array,
  feature: Uint8Array,
  allowNew: boolean,
  roads: ReadonlySet<number>,
): Settlement {
  let next = settlement
  let canCreate = allowNew
  let extendId: number | null = null
  for (const index of indices) {
    const occupied = findStructure(next, index)
    if (occupied) {
      if (extendId === null && occupied.kind === "farmstead" && !occupied.removing) extendId = occupied.id
      continue
    }
    const before = next
    next = addFarm(next, index, size, terrain, feature, canCreate, roads, extendId)
    if (next === before) continue
    canCreate = false
    if (extendId === null) {
      const created = findStructure(next, index)
      if (created) extendId = created.id
    }
  }
  if (next === settlement) return settlement
  return closeFarms(next, size, terrain, feature, roads)
}

/**
 * One planned farm from a rectangle. Road and building tiles are left out.
 * Tiles separated from the rest by those gaps are dropped. A farm beside
 * another stays its own farmstead.
 */
function stampRectangle(
  settlement: Settlement,
  cells: readonly { x: number; y: number }[],
  size: number,
  terrain: Uint8Array,
  feature: Uint8Array,
  roads: ReadonlySet<number>,
): Settlement {
  const occupied = new Set<number>()
  for (const structure of settlement.structures) {
    for (const tile of structure.tiles) occupied.add(tile)
  }
  const open = new Set<number>()
  const order: number[] = []
  for (const cell of cells) {
    const index = pack(cell, size)
    order.push(index)
    if (roads.has(index) || occupied.has(index)) continue
    open.add(index)
  }
  const start = order.find((index) => open.has(index))
  if (start === undefined) return settlement
  const keep: number[] = []
  const stack = [start]
  open.delete(start)
  while (stack.length > 0) {
    const index = stack.pop() as number
    keep.push(index)
    for (const neighbor of edgeNeighbors(index, size)) {
      if (!open.has(neighbor)) continue
      open.delete(neighbor)
      stack.push(neighbor)
    }
  }
  const tiles = uniqueSorted(keep)
  const next = append(settlement, { kind: "farmstead", tiles, fresh: tiles, pending: true, removing: false, home: null })
  return closeFarms(next, size, terrain, feature, roads)
}

function tapFarm(
  settlement: Settlement,
  index: number,
  size: number,
  terrain: Uint8Array,
  feature: Uint8Array,
  roads: ReadonlySet<number>,
): Settlement {
  const structure = findStructure(settlement, index)
  if (structure?.kind === "farmstead" && (structure.pending || structure.fresh.includes(index))) {
    return closeFarms(removeTile(settlement, structure, index, terrain, feature, size), size, terrain, feature, roads)
  }
  const next = addFarm(settlement, index, size, terrain, feature, true, roads)
  if (next === settlement) return settlement
  return closeFarms(next, size, terrain, feature, roads)
}

function addFarm(
  settlement: Settlement,
  index: number,
  size: number,
  terrain: Uint8Array,
  feature: Uint8Array,
  allowNew: boolean,
  roads: ReadonlySet<number>,
  extendId: number | null = null,
): Settlement {
  if (index < 0 || index >= size * size) return settlement
  if (roads.has(index) || findStructure(settlement, index)) return settlement
  if (extendId !== null) {
    const host = settlement.structures.find((structure) => structure.id === extendId)
    if (!host || host.kind !== "farmstead" || host.removing || !sharesEdge(host.tiles, index, size)) return settlement
    return extendFarm(settlement, host, index, terrain, feature, size)
  }
  if (!allowNew) return settlement
  return append(settlement, {
    kind: "farmstead",
    tiles: [index],
    fresh: [index],
    pending: true,
    removing: false,
    home: null,
  })
}

function extendFarm(
  settlement: Settlement,
  host: Structure,
  index: number,
  terrain: Uint8Array,
  feature: Uint8Array,
  size: number,
): Settlement {
  const tiles = uniqueSorted([index, ...host.tiles])
  const fresh = host.pending ? tiles : uniqueSorted([index, ...host.fresh])
  const shaped = retile(host, tiles, fresh, host.pending, terrain, feature, size, host.removing)
  return {
    ...settlement,
    structures: settlement.structures.map((item) => (item.id === host.id ? shaped : item)),
  }
}

function eraseStroke(
  settlement: Settlement,
  indices: readonly number[],
  size: number,
  terrain: Uint8Array,
  feature: Uint8Array,
  latch: Set<number>,
  roads: ReadonlySet<number>,
): Settlement {
  let next = settlement
  for (const index of indices) {
    const structure = findStructure(next, index)
    if (!structure) continue
    if (structure.pending && structure.kind !== "farmstead") {
      next = { ...next, structures: next.structures.filter((item) => item.id !== structure.id) }
      continue
    }
    if (structure.pending || structure.fresh.includes(index)) {
      next = removeTile(next, structure, index, terrain, feature, size)
      continue
    }
    if (latch.has(structure.id)) continue
    if (structure.removing && !canBuild(next.structures, structure.kind)) continue
    latch.add(structure.id)
    next = {
      ...next,
      structures: next.structures.map((item) =>
        item.id === structure.id ? { ...item, removing: !item.removing } : item,
      ),
    }
  }
  if (next === settlement) return settlement
  return closeFarms(next, size, terrain, feature, roads)
}

function placePlop(
  settlement: Settlement,
  x: number,
  y: number,
  size: number,
  kind: PlopKind,
  terrain: Uint8Array,
  feature: Uint8Array,
  roads: ReadonlySet<number>,
): Settlement {
  const tiles = plopTiles(x, y, size)
  if (!tiles) return settlement
  const blocked = (index: number) =>
    (kind === "workshop" ? !raisedGround(terrain, feature, index) : isWater(terrain, feature, index)) ||
    roads.has(index) ||
    findStructure(settlement, index) !== undefined
  if (tiles.some(blocked)) return settlement
  return append(settlement, { kind, tiles, fresh: tiles, pending: true, removing: false, home: null })
}

function placeShack(
  settlement: Settlement,
  x: number,
  y: number,
  size: number,
  terrain: Uint8Array,
  feature: Uint8Array,
  roads: ReadonlySet<number>,
): Settlement {
  const preview = shackPreview(x, y, size, terrain, feature, (index) => roads.has(index) || findStructure(settlement, index) !== undefined)
  if (!preview?.open) return settlement
  return append(settlement, {
    kind: "shack",
    tiles: [...preview.tiles],
    fresh: [...preview.tiles],
    pending: true,
    removing: false,
    home: preview.tiles,
  })
}

function placeSchool(
  settlement: Settlement,
  x: number,
  y: number,
  size: number,
  terrain: Uint8Array,
  feature: Uint8Array,
  roads: ReadonlySet<number>,
): Settlement {
  const preview = shopPreview(x, y, size, terrain, feature, (index) => roads.has(index) || findStructure(settlement, index) !== undefined)
  if (!preview?.open) return settlement
  return append(settlement, {
    kind: "schoolhouse",
    tiles: [...preview.tiles],
    fresh: [...preview.tiles],
    pending: true,
    removing: false,
    home: null,
  })
}

function placeGrammar(
  settlement: Settlement,
  x: number,
  y: number,
  size: number,
  terrain: Uint8Array,
  feature: Uint8Array,
  roads: ReadonlySet<number>,
): Settlement {
  const preview = grammarPreview(x, y, size, terrain, feature, (index) => roads.has(index) || findStructure(settlement, index) !== undefined)
  if (!preview?.open) return settlement
  return append(settlement, {
    kind: "grammar-school",
    tiles: [...preview.tiles],
    fresh: [...preview.tiles],
    pending: true,
    removing: false,
    home: null,
  })
}

function placeShop(
  settlement: Settlement,
  x: number,
  y: number,
  size: number,
  terrain: Uint8Array,
  feature: Uint8Array,
  roads: ReadonlySet<number>,
): Settlement {
  const preview = shopPreview(x, y, size, terrain, feature, (index) => roads.has(index) || findStructure(settlement, index) !== undefined)
  if (!preview?.open) return settlement
  return append(settlement, {
    kind: "shop",
    tiles: [...preview.tiles],
    fresh: [...preview.tiles],
    pending: true,
    removing: false,
    home: preview.tiles,
  })
}

function placeOffice(
  settlement: Settlement,
  x: number,
  y: number,
  size: number,
  terrain: Uint8Array,
  feature: Uint8Array,
  roads: ReadonlySet<number>,
): Settlement {
  const preview = officePreview(x, y, size, terrain, feature, (index) => roads.has(index) || findStructure(settlement, index) !== undefined)
  if (!preview?.open) return settlement
  return append(settlement, {
    kind: "construction-office",
    tiles: preview.tiles,
    fresh: preview.tiles,
    pending: true,
    removing: false,
    home: null,
  })
}

function placeWharf(
  settlement: Settlement,
  x: number,
  y: number,
  size: number,
  terrain: Uint8Array,
  roads: ReadonlySet<number>,
  coast: Coast,
): Settlement {
  const preview = wharfPreview(x, y, size, terrain, (index) => roads.has(index) || findStructure(settlement, index) !== undefined, coast)
  if (!preview?.open) return settlement
  return append(settlement, {
    kind: "wharf",
    tiles: preview.tiles,
    fresh: preview.tiles,
    pending: true,
    removing: false,
    home: null,
  })
}

function placeCaravan(
  settlement: Settlement,
  x: number,
  y: number,
  size: number,
  terrain: Uint8Array,
  feature: Uint8Array,
  roads: ReadonlySet<number>,
): Settlement {
  const preview = caravanPreview(x, y, size, terrain, feature, (index) => roads.has(index) || findStructure(settlement, index) !== undefined)
  if (!preview?.open) return settlement
  return append(settlement, {
    kind: "caravan-house",
    tiles: preview.tiles,
    fresh: preview.tiles,
    pending: true,
    removing: false,
    home: null,
  })
}

function removeTile(
  settlement: Settlement,
  structure: Structure,
  index: number,
  terrain: Uint8Array,
  feature: Uint8Array,
  size: number,
): Settlement {
  const current = settlement.structures.find((item) => item.id === structure.id) ?? structure
  const tiles = current.tiles.filter((tile) => tile !== index)
  if (tiles.length === 0) {
    return { ...settlement, structures: settlement.structures.filter((item) => item.id !== current.id) }
  }
  const groups = components(tiles, size)
  const freshTiles = new Set(current.fresh)
  let nextId = settlement.nextId
  const built = groups.map((group, groupIndex) => {
    const fresh = current.pending ? group : group.filter((tile) => freshTiles.has(tile))
    const shaped = retile(current, group, fresh, current.pending, terrain, feature, size, current.removing)
    if (groupIndex === 0) return { ...shaped, id: current.id }
    nextId += 1
    return { ...shaped, id: nextId - 1 }
  })
  return {
    nextId,
    structures: [...settlement.structures.filter((item) => item.id !== current.id), ...built],
  }
}

function components(tiles: readonly number[], size: number): number[][] {
  const remaining = new Set(tiles)
  const groups: number[][] = []
  for (const start of tiles) {
    if (!remaining.has(start)) continue
    const group: number[] = []
    const stack = [start]
    remaining.delete(start)
    while (stack.length > 0) {
      const index = stack.pop() as number
      group.push(index)
      for (const neighbor of edgeNeighbors(index, size)) {
        if (!remaining.has(neighbor)) continue
        remaining.delete(neighbor)
        stack.push(neighbor)
      }
    }
    groups.push(uniqueSorted(group))
  }
  return groups
}

/** A closed farmstead absorbs the unoccupied cells it surrounds. */
function closeFarms(
  settlement: Settlement,
  size: number,
  terrain: Uint8Array,
  feature: Uint8Array,
  roads: ReadonlySet<number>,
): Settlement {
  let next = settlement
  const ids = next.structures.filter((item) => item.kind === "farmstead" && !item.removing).map((item) => item.id)
  for (const id of ids) next = enclose(next, id, size, terrain, feature, roads)
  return next
}

function enclose(
  settlement: Settlement,
  id: number,
  size: number,
  terrain: Uint8Array,
  feature: Uint8Array,
  roads: ReadonlySet<number>,
): Settlement {
  const structure = settlement.structures.find((item) => item.id === id)
  if (!structure || structure.kind !== "farmstead" || structure.removing) return settlement
  if (structure.tiles.length < 8) return settlement

  let minX = size
  let minY = size
  let maxX = 0
  let maxY = 0
  const farm = new Set(structure.tiles)
  for (const index of structure.tiles) {
    const x = index % size
    const y = (index - x) / size
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  const width = maxX - minX + 1
  const height = maxY - minY + 1
  if (width * height <= structure.tiles.length) return settlement

  const local = (x: number, y: number) => (y - minY) * width + (x - minX)
  const seen = new Uint8Array(width * height)
  const stack: number[] = []
  const consider = (x: number, y: number) => {
    if (x < minX || y < minY || x > maxX || y > maxY) return
    const slot = local(x, y)
    if (seen[slot]) return
    if (farm.has(y * size + x)) return
    seen[slot] = 1
    stack.push(y * size + x)
  }
  for (let x = minX; x <= maxX; x++) {
    consider(x, minY)
    consider(x, maxY)
  }
  for (let y = minY; y <= maxY; y++) {
    consider(minX, y)
    consider(maxX, y)
  }
  while (stack.length > 0) {
    const index = stack.pop() as number
    const x = index % size
    const y = (index - x) / size
    consider(x - 1, y)
    consider(x + 1, y)
    consider(x, y - 1)
    consider(x, y + 1)
  }

  const occupied = new Set<number>()
  for (const other of settlement.structures) {
    if (other.id === structure.id) continue
    for (const tile of other.tiles) occupied.add(tile)
  }

  const queued = new Uint8Array(width * height)
  const queue: number[] = []
  const enqueue = (index: number) => {
    const x = index % size
    const y = (index - x) / size
    if (x < minX || y < minY || x > maxX || y > maxY) return
    const slot = local(x, y)
    if (seen[slot] || queued[slot] || farm.has(index) || occupied.has(index) || roads.has(index)) return
    queued[slot] = 1
    queue.push(index)
  }
  for (const index of structure.tiles) {
    const x = index % size
    const y = (index - x) / size
    if (x > minX) enqueue(index - 1)
    if (x < maxX) enqueue(index + 1)
    if (y > minY) enqueue(index - size)
    if (y < maxY) enqueue(index + size)
  }

  const added: number[] = []
  for (let head = 0; head < queue.length; head++) {
    const index = queue[head]
    added.push(index)
    const x = index % size
    const y = (index - x) / size
    if (x > minX) enqueue(index - 1)
    if (x < maxX) enqueue(index + 1)
    if (y > minY) enqueue(index - size)
    if (y < maxY) enqueue(index + size)
  }
  if (added.length === 0) return settlement

  const tiles = uniqueSorted([...structure.tiles, ...added])
  const fresh = structure.pending ? tiles : uniqueSorted([...added, ...structure.fresh])
  const shaped = retile(structure, tiles, fresh, structure.pending, terrain, feature, size, structure.removing)
  return {
    ...settlement,
    structures: settlement.structures.map((item) => (item.id === structure.id ? shaped : item)),
  }
}

function retile(
  structure: Structure,
  tiles: number[],
  fresh: number[],
  pending: boolean,
  terrain: Uint8Array,
  feature: Uint8Array,
  size: number,
  removing: boolean,
): Structure {
  const home =
    !pending && structure.home && homeFits(structure.home, tiles) && dryPair(structure.home, terrain, feature)
      ? structure.home
      : placeHome(tiles, terrain, feature, size)
  return { ...structure, tiles, fresh, pending, removing, home }
}

function dryPair(home: [number, number], terrain: Uint8Array, feature: Uint8Array): boolean {
  return !isWater(terrain, feature, home[0]) && !isWater(terrain, feature, home[1])
}

function append(settlement: Settlement, structure: Omit<Structure, "id">): Settlement {
  return {
    nextId: settlement.nextId + 1,
    structures: [...settlement.structures, { ...structure, id: settlement.nextId }],
  }
}

function sharesEdge(tiles: readonly number[], index: number, size: number): boolean {
  const owned = new Set(tiles)
  return edgeNeighbors(index, size).some((neighbor) => owned.has(neighbor))
}

function findStructure(settlement: Settlement, index: number): Structure | undefined {
  return settlement.structures.find((structure) => structure.tiles.includes(index))
}

function homeFits(home: [number, number], tiles: readonly number[]): boolean {
  const set = new Set(tiles)
  return set.has(home[0]) && set.has(home[1])
}

function pack(cell: { x: number; y: number }, size: number): number {
  return cell.y * size + cell.x
}

function edgeNeighbors(index: number, size: number): number[] {
  const x = index % size
  const y = (index - x) / size
  const out: number[] = []
  if (x > 0) out.push(index - 1)
  if (x + 1 < size) out.push(index + 1)
  if (y > 0) out.push(index - size)
  if (y + 1 < size) out.push(index + size)
  return out
}

function uniqueSorted(values: number[]): number[] {
  values.sort((a, b) => a - b)
  const out: number[] = []
  for (const value of values) {
    if (out.length === 0 || out[out.length - 1] !== value) out.push(value)
  }
  return out
}

function pairScore(a: number, b: number, tiles: Set<number>, terrain: Uint8Array, size: number): number {
  const flat = terrain[a] === Terrain.Flat && terrain[b] === Terrain.Flat
  const gap = inset(a, tiles, size) && inset(b, tiles, size)
  if (flat && gap) return 0
  if (flat) return 1
  if (gap) return 2
  return 3
}

/** Every edge neighbor is also part of the farm, so the cell sits one step in from the edge. */
function inset(index: number, tiles: Set<number>, size: number): boolean {
  const x = index % size
  const y = (index - x) / size
  if (x <= 0 || y <= 0 || x + 1 >= size || y + 1 >= size) return false
  return tiles.has(index - 1) && tiles.has(index + 1) && tiles.has(index - size) && tiles.has(index + size)
}
