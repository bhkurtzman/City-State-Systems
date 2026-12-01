"use client"

import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Slider } from "@/components/ui/slider"
import { structureKindName, type Structure } from "@/lib/buildings"
import type { OfficeCrew } from "@/lib/construction"
import { MONTHLY_HOURS } from "@/lib/roads"
import type { PropertyLine } from "@/lib/land"
import { legendFor } from "@/lib/colors"
import { BEDROCK_NAME, CELL_M, FEATURE_NAME, RESOURCE_NAME, TERRAIN_NAME, type BedrockId, type FeatureId, type LayerId, type ResourceId, type TerrainId, type World } from "@/lib/types"

type InspectorPanelProps = {
  world: World | null
  cell: { x: number; y: number } | null
  layer: LayerId
  structure: string | null
  open: boolean
  onToggle: () => void
}

export function InspectorPanel({ world, cell, layer, structure, open, onToggle }: InspectorPanelProps) {
  if (!open) {
    return (
      <Button type="button" variant="outline" size="sm" onClick={onToggle}>
        Cell inspector
      </Button>
    )
  }

  return (
    <Card className="max-h-full w-72 overflow-auto shadow-md">
      <CardHeader>
        <CardTitle>Cell inspector</CardTitle>
        <CardDescription>Choose a cell on the map.</CardDescription>
        <CardAction>
          <Button type="button" variant="outline" size="sm" onClick={onToggle}>
            Minimize
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {world && cell ? <CellReadout world={world} x={cell.x} y={cell.y} structure={structure} /> : (
          <p className="text-sm leading-relaxed text-muted-foreground">
            The readout lists terrain, bedrock, cover, fertility, groundwater, and any mineral under
            the pointer. It does not list people. Those records are not on this grid.
          </p>
        )}
        <Legend layer={layer} />
      </CardContent>
    </Card>
  )
}

function CellReadout({ world, x, y, structure }: { world: World; x: number; y: number; structure: string | null }) {
  const index = y * world.size + x
  const terrain = world.terrain[index] as TerrainId
  const feature = world.feature[index] as FeatureId
  const rock = world.bedrock[index] as BedrockId
  const resource = world.resourceType[index] as ResourceId
  const amount = world.resourceAmount[index]
  return (
    <dl className="grid gap-2 text-sm">
      <Row label="Cell" value={`${x}, ${y}`} />
      <Row label="Position" value={`${x * CELL_M} m east, ${y * CELL_M} m south`} />
      <Row label="Terrain" value={TERRAIN_NAME[terrain]} />
      <Row label="Bedrock" value={BEDROCK_NAME[rock] ?? "—"} />
      <Row label="Feature" value={feature === 0 ? "—" : FEATURE_NAME[feature]} />
      <Row label="Fertility" value={`${world.fertility[index]}`} />
      <Row label="Groundwater" value={`${world.groundwater[index]}`} />
      <Row
        label="Resource"
        value={resource === 0 ? "None" : `${RESOURCE_NAME[resource]} · ${amount}%`}
      />
      {structure ? <Row label="Structure" value={structure} /> : null}
    </dl>
  )
}

function Legend({ layer }: { layer: LayerId }) {
  const legend = legendFor(layer)
  return (
    <div className="mt-3 grid gap-2 border-t pt-3">
      <div className="text-xs font-medium">Legend</div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {legend.swatches.map((swatch) => (
          <span key={swatch.label} className="inline-flex items-center gap-1.5">
            <span className="size-3 rounded-sm ring-1 ring-foreground/15" style={{ background: swatch.hex }} />
            {swatch.label}
          </span>
        ))}
      </div>
      {legend.note ? <p className="text-xs leading-relaxed text-muted-foreground">{legend.note}</p> : null}
    </div>
  )
}

type BuildingInspectorProps = {
  structure: Structure | null
  chosen: boolean
  lines: readonly PropertyLine[]
  office: OfficeCrew | null
  /** E1 yearly wage, in whole dollars. */
  wage: number
  road: readonly PropertyLine[] | null
  open: boolean
  onToggle: () => void
  onWorkers: (structureId: number, target: number) => void
  school?: { tuition: number } | null
  onTuition?: (structureId: number, tuition: number) => void
}

export function BuildingInspector({ structure, chosen, lines, office, wage, road, open, onToggle, onWorkers, school = null, onTuition }: BuildingInspectorProps) {
  if (!open) {
    return (
      <Button type="button" variant="outline" size="sm" onClick={onToggle}>
        Building inspector
      </Button>
    )
  }

  return (
    <Card className="max-h-full w-72 overflow-auto shadow-md">
      <CardHeader>
        <CardTitle>Building inspector</CardTitle>
        <CardDescription>{road && !structure ? "The road on the selected cell." : "The farmstead or building on the selected cell."}</CardDescription>
        <CardAction>
          <Button type="button" variant="outline" size="sm" onClick={onToggle}>
            Minimize
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {structure ? (
          <BuildingReadout structure={structure} lines={lines} office={office} wage={wage} onWorkers={onWorkers} school={school} onTuition={onTuition} />
        ) : road && road.length > 0 ? (
          <dl className="grid gap-2 text-sm">
            {road.map((line) => (
              <Row key={line.label} label={line.label} value={line.value} />
            ))}
          </dl>
        ) : (
          <p className="text-sm leading-relaxed text-muted-foreground">
            {chosen
              ? "No farmstead or building on this cell."
              : "Choose a cell on the map."}
          </p>
        )}
      </CardContent>
    </Card>
  )
}

function BuildingReadout({
  structure,
  lines,
  office,
  wage,
  onWorkers,
  school,
  onTuition,
}: {
  structure: Structure
  lines: readonly PropertyLine[]
  office: OfficeCrew | null
  wage: number
  onWorkers: (structureId: number, target: number) => void
  school: { tuition: number } | null
  onTuition?: (structureId: number, tuition: number) => void
}) {
  const status = structure.removing ? "Removing" : structure.pending ? "Planned" : "In place"
  const fresh = !structure.pending && structure.fresh.length > 0 ? structure.fresh.length : 0
  const target = office?.target ?? 0
  const crew = office?.crew.length ?? 0
  const leaving = Math.max(0, crew - target)
  const pantry = pantryBlocks(lines)
  return (
    <div className="grid gap-2 text-sm">
      <dl className="grid gap-2">
      <Row label="Kind" value={structureKindName(structure.kind)} />
      <Row label="Status" value={status} />
      <Row label="Tiles" value={`${structure.tiles.length}`} />
      <Row label="Area" value={`${(structure.tiles.length * CELL_M * CELL_M).toLocaleString("en-US")} m²`} />
      {fresh > 0 ? <Row label="Planned tiles" value={`${fresh}`} /> : null}
      {pantry.before.map((line) => (
        <Row key={line.label} label={line.label} value={line.value} />
      ))}
      </dl>
      {pantry.blocks.map((block) => (
        <section key={block.name} className="rounded-md border p-3">
          <h3 className="text-sm font-medium">{block.name}</h3>
          <dl className="mt-2 grid gap-2">
            {block.rows.map((line) => (
              <Row key={line.label} label={line.label} value={line.value} />
            ))}
          </dl>
        </section>
      ))}
      {pantry.after.length > 0 ? (
        <dl className="grid gap-2">
          {pantry.after.map((line) => (
            <Row key={line.label} label={line.label} value={line.value} />
          ))}
        </dl>
      ) : null}
      {structure.kind === "construction-office" ? (
        <div className="grid gap-2 pt-1">
          <dl className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2">
            <dt className="text-muted-foreground">Workers</dt>
            <dd className="font-medium">{crew} of {target}</dd>
          </dl>
          <Row label="Man-hours" value={`${crew * MONTHLY_HOURS}`} />
          <Slider
            aria-label="Laborers"
            min={0}
            max={10}
            step={2}
            value={[target]}
            onValueChange={(value) => {
              const next = Array.isArray(value) ? value[0] : value
              if (typeof next === "number") onWorkers(structure.id, next)
            }}
          />
          <p className="text-xs leading-snug text-muted-foreground">
            {leaving > 0 ? `${leaving} leave in January.` : structure.pending ? "Hiring starts when the office opens." : crew < target ? "Open jobs are filled each month." : `E1 wage $${wage.toLocaleString("en-US")} a year.`}
          </p>
          {leaving > 0 || structure.pending || crew < target ? (
            <p className="text-xs leading-snug text-muted-foreground">E1 wage ${wage.toLocaleString("en-US")} a year.</p>
          ) : null}
        </div>
      ) : null}
      {(structure.kind === "schoolhouse" || structure.kind === "grammar-school") && school && onTuition ? (
        <div className="grid gap-1 pt-1">
          <label className="text-muted-foreground" htmlFor={`tuition-${structure.id}`}>
            Yearly fee
          </label>
          <Input
            id={`tuition-${structure.id}`}
            inputMode="numeric"
            aria-label="Yearly tuition"
            value={String(school.tuition)}
            onChange={(event) => {
              const digits = event.target.value.replace(/[^\d]/g, "").slice(0, 6)
              onTuition(structure.id, digits === "" ? 0 : Number(digits))
            }}
            className="h-7 w-28 px-2 text-sm"
          />
        </div>
      ) : null}
    </div>
  )
}

const PANTRY_ORDER = ["Outputs", "Inputs", "Goods", "Supplies"] as const

/** Stock lines become bordered groups. Other lines stay in the order they arrived. */
function pantryBlocks(lines: readonly PropertyLine[]) {
  const before: PropertyLine[] = []
  const after: PropertyLine[] = []
  const rows = new Map<string, PropertyLine[]>()
  let stock = false
  for (const line of lines) {
    if (!line.group) {
      if (stock) after.push(line)
      else before.push(line)
      continue
    }
    stock = true
    const list = rows.get(line.group) ?? []
    list.push(line)
    rows.set(line.group, list)
  }
  const blocks = PANTRY_ORDER.flatMap((name) => {
    const held = rows.get(name)
    return held && held.length > 0 ? [{ name, rows: held }] : []
  })
  return { before, after, blocks }
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  )
}
