"use client"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { BASIC_BUILDINGS, BUILD_CAP, FARMSTEAD_CAP, FARMSTEAD_MIN, canBuild, type BuildTool, type Structure } from "@/lib/buildings"
import { cn } from "@/lib/utils"

export type FarmDraw = "draw" | "rect"

const BUILD_INFO: Partial<Record<BuildTool, { name: string; detail: string }>> = {
  farmstead: {
    name: "Farmstead",
    detail: "No materials. A dry 1×2 house is placed when the month advances. 20 to 1,200 tiles. Grain, pasture, woods, and fish come from the tiles.",
  },
  shack: {
    name: "Shack",
    detail: "A 1×2 house on prairie, scrub, or barren. No mountain and no materials. One household.",
  },
  "construction-office": {
    name: "Construction Office",
    detail: "A 3×3 state building on dry ground. One per town. Each laborer gives 100 man-hours a month. A staffed office keeps lumber and iron parts.",
  },
  "trading-post": {
    name: "Trading Post",
    detail: "A 2×2 post. One per town. Free to place, with no family, supplies, or fuel. In July the market or the construction office may buy 1 t of salt, leather, textiles, clothing, shoes, iron parts, or iron tools at the regional price plus $100. The same July it buys up to 1 t of spun thread from farmers, in 0.1 t lots at $120.",
  },
  market: {
    name: "Market",
    detail: "A 2×2 shop. One per town. Sells from a shelf at 20% over cost. The family lives in the market.",
  },
  sawpit: {
    name: "Sawpit",
    detail: "A 2×2 pit. One per town. No materials. Runs the sawmill recipe and opens with a household pantry.",
  },
  "cart-path": {
    name: "Cart Path",
    detail: "A straight cardinal line. Hill is 15 man-hours, scrub adds 10, woodland 20, forest 50, and wetland 30. Woodland yields 2 t and forest 5 t. Wetland takes 1 t of wood.",
  },
  "wooden-bridge": {
    name: "Wooden Bridge",
    detail: "A straight line on sea or fresh water. Each tile must touch land, so a crossing wider than two tiles is refused. 300 man-hours, 5 t of lumber, and 0.1 t of iron parts per tile.",
  },
  workshop: {
    name: "Workshop",
    detail: "800 man-hours, 20 t of lumber, and 0.3 t of iron parts. Woods add clearing time. Sawmill, blacksmith, smokehouse, creamery, brewer, cooper, or tanner.",
  },
  shop: {
    name: "Shop",
    detail: "500 man-hours, 12 t of lumber, and 0.1 t of iron parts. Woods add clearing time. Baker, grocer, butcher, hardware, or draper.",
  },
  schoolhouse: {
    name: "Schoolhouse",
    detail: "A state 1×2. 500 man-hours, 12 t of lumber, and 0.1 t of iron parts, paid from the treasury. Teaches twenty boys, ages 6–12. One literate teacher at the E2 wage.",
  },
  "grammar-school": {
    name: "Grammar School",
    detail: "A state 1×3. 700 man-hours, 16 t of lumber, and 0.1 t of iron parts, paid from the treasury. Teaches thirty literate boys, ages 13–17. One headmaster at the E3 wage.",
  },
  "caravan-house": {
    name: "Caravan House",
    detail: "A 2×3 house. 1,500 man-hours, 40 t of lumber, 0.4 t of iron parts, and 1 t of wagon parts. Hauls 1 t each way, or 2 t once both teamsters are hired, after a finished road reaches the map edge. Takes 4 t of grain in November. Buys a ton of fuel grain from a farm when the bin falls under 1 t. Each ton shipped either way uses 0.3 t of that grain and pays $100. Buys 3 t of livestock and, in July, has a 15% chance to use 1 t.",
  },
  wharf: {
    name: "Wharf",
    detail: "A 2×3 on flat ground, half on land and half in water that reaches the sea. Two tiles of open water stand beyond the water half, and the line past them hits land before the map edge. A sea berth also needs land toward the open ocean. 2,000 man-hours, 50 t of wood, 30 t of lumber, and 0.3 t of iron parts. Each wetland tile adds 30 man-hours and 1 t of wood. A cog and six hands carry 40 t each way to Coastal 1 and Coastal 2. The fee is $10 a ton.",
  },
}

export type BuildCategory = "basic" | "infrastructure" | "production" | "residential" | "government"

const GOVERNMENT: readonly { id: BuildTool; label: string; enabled: boolean }[] = [
  { id: "schoolhouse", label: "Schoolhouse", enabled: true },
  { id: "grammar-school", label: "Grammar School", enabled: true },
]

const INFRASTRUCTURE: readonly { id: BuildTool; label: string; enabled: boolean }[] = [
  { id: "cart-path", label: "Cart Path", enabled: true },
  { id: "wooden-bridge", label: "Wooden Bridge", enabled: true },
]

const PRODUCTION: readonly { id: BuildTool; label: string; enabled: boolean }[] = [
  { id: "workshop", label: "Workshop", enabled: true },
  { id: "caravan-house", label: "Caravan House", enabled: true },
  { id: "wharf", label: "Wharf", enabled: true },
]

const RESIDENTIAL: readonly { id: BuildTool; label: string; enabled: boolean }[] = [
  { id: "shop", label: "Shop", enabled: true },
]

export function BuildInfoBar({
  tool,
  farmDraw,
  onFarmDraw,
  northSouth,
  eastWest,
  onNorthSouth,
  onEastWest,
}: {
  tool: BuildTool | null
  farmDraw: FarmDraw
  onFarmDraw: (mode: FarmDraw) => void
  northSouth: string
  eastWest: string
  onNorthSouth: (value: string) => void
  onEastWest: (value: string) => void
}) {
  if (!tool || tool === "delete") return null
  const info = BUILD_INFO[tool]
  if (!info) return null
  const plot = farmPlot(northSouth, eastWest)
  return (
    <div className="flex min-h-10 shrink-0 items-center gap-3 border-t px-3 py-1">
      <div className="min-w-0 flex-1 truncate text-sm" title={info.detail}>
        <span className="font-medium">{info.name}</span>
        <span className="text-muted-foreground"> — {info.detail}</span>
      </div>
      {tool === "farmstead" ? (
        <div className="flex shrink-0 flex-col items-end gap-0.5">
          <div className="flex items-center gap-1">
            <Button type="button" size="sm" variant={farmDraw === "draw" ? "secondary" : "outline"} aria-pressed={farmDraw === "draw"} onClick={() => onFarmDraw("draw")}>
              Free draw
            </Button>
            <Button type="button" size="sm" variant={farmDraw === "rect" ? "secondary" : "outline"} aria-pressed={farmDraw === "rect"} onClick={() => onFarmDraw("rect")}>
              Rectangle
            </Button>
            {farmDraw === "rect" ? (
              <>
                <label className="ml-1 text-xs text-muted-foreground" htmlFor="farm-ns">
                  N-S
                </label>
                <Input id="farm-ns" inputMode="numeric" value={northSouth} onChange={(event) => onNorthSouth(event.target.value.replace(/[^\d]/g, "").slice(0, 4))} className="h-7 w-14 px-2 text-sm" />
                <label className="text-xs text-muted-foreground" htmlFor="farm-ew">
                  E-W
                </label>
                <Input id="farm-ew" inputMode="numeric" value={eastWest} onChange={(event) => onEastWest(event.target.value.replace(/[^\d]/g, "").slice(0, 4))} className="h-7 w-14 px-2 text-sm" />
              </>
            ) : null}
          </div>
          {farmDraw === "rect" && plot ? (
            <p className={cn("text-xs", plot.over ? "text-red-700" : "text-muted-foreground")}>{plot.label}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function farmPlot(northSouth: string, eastWest: string): { label: string; over: boolean } | null {
  if (!/^\d+$/.test(northSouth) || !/^\d+$/.test(eastWest)) return null
  const tiles = Number(northSouth) * Number(eastWest)
  if (tiles < 1) return null
  const hectares = tiles / 100
  const hectareText = hectares.toLocaleString("en-US", { maximumFractionDigits: 2 })
  return { label: `${tiles.toLocaleString("en-US")} tiles, ${hectareText} ha`, over: tiles < FARMSTEAD_MIN || tiles > FARMSTEAD_CAP }
}

export function CategoryBar({
  category,
  onCategory,
  tool,
  onTool,
}: {
  category: BuildCategory
  onCategory: (category: BuildCategory) => void
  tool: BuildTool | null
  onTool: (tool: BuildTool) => void
}) {
  return (
    <div className="flex h-10 shrink-0 items-center gap-2 border-t px-3">
      <Button
        type="button"
        size="sm"
        variant={category === "basic" ? "secondary" : "outline"}
        aria-pressed={category === "basic"}
        onClick={() => onCategory("basic")}
      >
        Basic
      </Button>
      <Button
        type="button"
        size="sm"
        variant={category === "infrastructure" ? "secondary" : "outline"}
        aria-pressed={category === "infrastructure"}
        onClick={() => onCategory("infrastructure")}
      >
        Infrastructure
      </Button>
      <Button
        type="button"
        size="sm"
        variant={category === "production" ? "secondary" : "outline"}
        aria-pressed={category === "production"}
        onClick={() => onCategory("production")}
      >
        Production/Trade
      </Button>
      <Button
        type="button"
        size="sm"
        variant={category === "residential" ? "secondary" : "outline"}
        aria-pressed={category === "residential"}
        onClick={() => onCategory("residential")}
      >
        Residential/Shops
      </Button>
      <Button
        type="button"
        size="sm"
        variant={category === "government" ? "secondary" : "outline"}
        aria-pressed={category === "government"}
        onClick={() => onCategory("government")}
      >
        Government
      </Button>
      <Button
        type="button"
        size="sm"
        variant={tool === "delete" ? "secondary" : "outline"}
        aria-pressed={tool === "delete"}
        className="ml-auto"
        onClick={() => onTool("delete")}
      >
        Delete
      </Button>
    </div>
  )
}

export function BuildingMenu({
  category,
  tool,
  structures,
  onTool,
}: {
  category: BuildCategory
  tool: BuildTool | null
  structures: readonly Structure[]
  onTool: (tool: BuildTool) => void
}) {
  const buildings =
    category === "infrastructure"
      ? INFRASTRUCTURE
      : category === "production"
        ? PRODUCTION
        : category === "residential"
          ? RESIDENTIAL
          : category === "government"
            ? GOVERNMENT
            : BASIC_BUILDINGS
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
      {buildings.map((building) => {
        const room = canBuild(structures, building.id)
        const cap = BUILD_CAP[building.id]
        return (
          <Button
            key={building.id}
            type="button"
            size="sm"
            variant={tool === building.id ? "secondary" : "outline"}
            aria-pressed={tool === building.id}
            disabled={!building.enabled || !room}
            title={!building.enabled ? "Not available yet" : !room && cap !== undefined ? `Limit of ${cap}` : undefined}
            className={cn("shrink-0", (!building.enabled || !room) && "opacity-50")}
            onClick={() => onTool(building.id)}
          >
            {building.label}
          </Button>
        )
      })}
    </div>
  )
}
