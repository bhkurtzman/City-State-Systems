"use client"

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { BuildInfoBar, BuildingMenu, CategoryBar, type BuildCategory, type FarmDraw } from "@/components/building-bars"
import { BuildingInspector, InspectorPanel } from "@/components/inspector-panel"
import { LedgerPanel, type DemandGroup, type LedgerId } from "@/components/ledger-panel"
import { MapPane, type MapPaneHandle } from "@/components/map-pane"
import { SetupPanel } from "@/components/setup-panel"
import { WeatherIcon } from "@/components/weather-icon"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { DEFAULT_WAGES, emptyOffices, laborerIds, runConstruction, setOfficeTarget, type OfficeCrew, type PublicWages } from "@/lib/construction"
import {
  cloneMonths,
  deriveClimate,
  presetById,
  sanitizeMonth,
  temperaturesForLatitude,
  type PresetId,
} from "@/lib/climate"
import {
  advancePeople,
  assignOccupations,
  beginFertility,
  citizenCensus,
  classCensus,
  economyCensus,
  educationCensus,
  householdHomes,
  residenceCensus,
  sectorIncomes,
  DIFFICULTIES,
  emptyEpidemic,
  epidemicNotice,
  foundPeople,
  foundingHeads,
  livingCount,
  beginStarvation,
  noteMonth,
  noteStarvation,
  starvationCensus,
  type DifficultyId,
  type Epidemic,
  type FertilityLedger,
  type People,
  type SchoolSession,
  type StarvationLedger,
} from "@/lib/people"
import { applyBuild, canBuild, commitSettlement, emptySettlement, structureAt, structureLabel, type BuildTool, type Structure } from "@/lib/buildings"
import { LINEAGES, type Lineage } from "@/lib/surname-banks"
import { applyBought, buildCash, caravanLines, emptyCaravans, isOpen, laborBill, materialOrders, moveInCash, openCaps, reachedEdges, roadLinked, staffCaravans, teamsterIds, workCaravans, type CaravanHouse } from "@/lib/caravan"
import { canSail, crewCount, emptyWharves, sailorIds, staffWharves, WHARF_WAY, wharfBuildCash, wharfLabor, wharfLines, wharfMoveInCash, type WharfHouse } from "@/lib/wharf"
import { applyWorkshopBought, closedWorkshops, emptyWorkshops, materialReserve, trackWorkshops, workshopCash, workshopLabor, workshopLines, workshopOrders, type WorkshopSite } from "@/lib/workshop"
import { fillDollars, RETAIL_NAME, RETAIL_ORDER, shopCash, shopLabor, shopLines, trackShops } from "@/lib/shop"
import { applyGrammarBought, emptyGrammars, enrollGrammars, grammarLines, grammarOrders, grammarSession, headmasterIds, remapGrammars, setGrammarTuition, staffGrammars, trackGrammars, type GrammarSchool } from "@/lib/grammar"
import { applySchoolBought, emptySchools, enrollSchools, remapSchools, SCHOOL_ENROLL_MONTH, schoolLines, schoolOrders, schoolSession, setSchoolTuition, staffSchools, teacherIds, trackSchools, type SchoolHouse } from "@/lib/school"
import { defaultLandSchedule, emptyHoldings, plotSalePrice, propertyLines, recordedProfit, settleHoldings, yearlyUrbanTile, type Holding, type LandSchedule } from "@/lib/land"
import { emptyFarms, productionLines, workFarms, type Good, type ShopSpecialty } from "@/lib/produce"
import { assignOffices, emptyRoads, eraseRoad, idleOffices, paintRoad, projectAt, projectLines, projectOfOffice, roadCells, runRoads, supplyOrders, type RoadBook } from "@/lib/roads"
import { beerSoldYear, caravanPursePrices, emptyTown, haulSpread, householdSupplyBill, livingCosts, marketLines, marketSale, shopOpening, townPriceRows, tradeLines, tradeMonth, tradeReport, workshopOpening, type ShipHouse } from "@/lib/trade"
import { runGeneration } from "@/lib/run-generation"
import { monthWeather } from "@/lib/weather"
import { LAYERS, type Coast, type LayerId, type MapSize, type MonthClimate, type World } from "@/lib/types"
import { cn } from "@/lib/utils"

const INITIAL = presetById("mediterranean")
const CALENDAR_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const
const OPENING_MONTH = 6

const FOUNDERS = [
  { id: "warrior", label: "Warrior", treasury: 50_000, families: 20 },
  { id: "merchant", label: "Merchant", treasury: 200_000, families: 10 },
  { id: "explorer", label: "Explorer", treasury: 25_000, families: 30 },
] as const

type FounderId = (typeof FOUNDERS)[number]["id"]

const REGIONS = [
  "West Europe",
  "East Europe",
  "MENA",
  "South Asia",
  "East Asia",
  "North America",
  "South America",
  "Oceania",
  "Sub-Sahara",
] as const

type Region = (typeof REGIONS)[number]

function founderById(id: FounderId) {
  return FOUNDERS.find((founder) => founder.id === id) ?? FOUNDERS[0]
}

function lineagePhrase(groups: readonly string[]): string {
  if (groups.length === 0) return "many origins"
  if (groups.length === 1) return `the ${groups[0]}`
  return `the ${groups[0]} and the ${groups[1]}`
}

function foundingStory(founderId: FounderId, year: number, groups: readonly string[], nationality: string): string {
  const founder = founderById(founderId)
  const people = nationality.trim() || "a people as yet unnamed"
  const descent = `Your people descend from ${lineagePhrase(groups)} but together will form a new people known as ${people}.`
  const close = "The future of your lands and people is in your hands."
  const opening = `The year is ${year}.`
  if (founder.id === "merchant") {
    return `${opening} After years of trade, you have founded a small merchant republic on marginal lands. You are joined by ${founder.families} of your most trusted employees and their families who have sworn loyalty to you. ${descent} ${close}`
  }
  if (founder.id === "explorer") {
    return `${opening} After years of exploration, you have settled a new colony in these newly discovered lands. You are joined by ${founder.families} pioneers and their families who have sworn loyalty to you. ${descent} ${close}`
  }
  return `${opening} After years of warfare, you have been granted a small principality from among the conquered lands as compensation for your leadership in battle. You are joined by ${founder.families} of your most trusted men and their families who have sworn loyalty to you. ${descent} ${close}`
}

function formatMoney(value: number): string {
  return `$${value.toLocaleString("en-US")}`
}

type TreasuryBooks = {
  salaries: number[]
  capitalExpenses: number[]
  capitalIncome: number[]
}

const EMPTY_TREASURY_BOOKS: TreasuryBooks = { salaries: [], capitalExpenses: [], capitalIncome: [] }

function rememberTreasury(
  books: TreasuryBooks,
  month: { salaries: number; capitalExpenses: number; capitalIncome: number },
): TreasuryBooks {
  const keep = (list: number[], value: number) => [...list, value].slice(-12)
  return {
    salaries: keep(books.salaries, month.salaries),
    capitalExpenses: keep(books.capitalExpenses, month.capitalExpenses),
    capitalIncome: keep(books.capitalIncome, month.capitalIncome),
  }
}

function yearTotal(list: number[]): number | null {
  if (list.length === 0) return null
  return list.reduce((sum, value) => sum + value, 0)
}

function literacyLabel(schooling: { adults: number; literateAdults: number } | null): string {
  if (schooling === null || schooling.adults <= 0) return "—"
  const share = (schooling.literateAdults / schooling.adults) * 100
  return share.toLocaleString("en-US", { maximumFractionDigits: 0 }) + "%"
}

function BarStat({
  label,
  value,
  pressed,
  onClick,
  meter,
  described,
}: {
  label: string
  value: string
  pressed: boolean
  onClick: () => void
  meter?: ReactNode
  described?: string
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={described}
      onClick={onClick}
      className={cn(
        "rounded-md px-1.5 py-0.5 text-left leading-tight hover:bg-muted",
        pressed && "bg-muted",
      )}
    >
      <div className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
        {label}
      </div>
      {meter ?? <div className="text-sm font-medium tabular-nums">{value}</div>}
    </button>
  )
}

const DEMAND_BARS = [
  { name: "Extraction", color: "#e6b800" },
  { name: "Manufacturing", color: "#e07a1a" },
  { name: "Retail", color: "#2c6cb5" },
  { name: "Trade/Transport", color: "#722F37" },
] as const

/** A missing reading stays at a quarter. A real reading is its share of the tallest one, and a loss is empty. */
function demandBarHeight(amount: number | null, peak: number): number {
  if (amount === null) return 25
  if (amount <= 0 || peak <= 0) return 0
  return Math.min(100, (amount / peak) * 100)
}

function DemandMeter({ groups }: { groups: readonly DemandGroup[] }) {
  const amounts = DEMAND_BARS.map((bar) => groups.find((group) => group.name === bar.name)?.amount ?? null)
  const peak = Math.max(0, ...amounts.filter((amount): amount is number => amount !== null && amount > 0))
  return (
    <span className="mt-0.5 flex h-5 items-end gap-1" aria-hidden="true">
      {DEMAND_BARS.map((bar, index) => {
        const amount = amounts[index]
        const height = demandBarHeight(amount, peak)
        return (
          <span
            key={bar.name}
            title={`${bar.name} ${amount === null ? "—" : formatMoney(amount)}`}
            className="block w-2 rounded-sm"
            style={{ height: `${(height / 100) * 20}px`, backgroundColor: bar.color }}
          />
        )
      })}
    </span>
  )
}

function demandSummary(groups: readonly DemandGroup[]): string {
  return DEMAND_BARS.map((bar) => {
    const group = groups.find((item) => item.name === bar.name)
    return `${bar.name} ${group?.profit ?? "—"}`
  }).join(", ")
}

function readYear(raw: string): number | null {
  if (!/^-?\d+$/.test(raw.trim())) return null
  const year = Number(raw)
  if (!Number.isSafeInteger(year) || year < -9999 || year > 9999) return null
  return year
}

function classSession(schools: readonly SchoolHouse[], grammars: readonly GrammarSchool[], people: People): SchoolSession {
  return {
    primary: schoolSession(schools, people).primary,
    secondary: grammarSession(grammars, people).secondary,
  }
}

export function PlannerApp() {
  const [presetId, setPresetId] = useState<PresetId>(INITIAL.id)
  const [latitude, setLatitude] = useState(INITIAL.latitude)
  const [latitudeDrivesTemp, setLatitudeDrivesTemp] = useState(false)
  const [months, setMonths] = useState<MonthClimate[]>(cloneMonths(INITIAL.months))
  const [seed, setSeed] = useState("cistern-4")
  const [size, setSize] = useState<MapSize>(512)
  const [relief, setRelief] = useState(48)
  const [coast, setCoast] = useState<Coast>("none")
  const [world, setWorld] = useState<World | null>(null)
  const [layer, setLayer] = useState<LayerId>("terrain")
  const [cell, setCell] = useState<{ x: number; y: number } | null>(null)
  const [screen, setScreen] = useState<"start" | "play">("start")
  const [inspectorOpen, setInspectorOpen] = useState(true)
  const [buildingOpen, setBuildingOpen] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [progress, setProgress] = useState(0)
  const [stage, setStage] = useState("Preparing the grid")
  const [error, setError] = useState<string | null>(null)
  const [generation, setGeneration] = useState(0)
  const [stateName, setStateName] = useState("")
  const [foundedName, setFoundedName] = useState("")
  const [nationalityName, setNationalityName] = useState("")
  const [lineages, setLineages] = useState<Lineage[]>([])
  const [founderId, setFounderId] = useState<FounderId>("warrior")
  const [difficulty, setDifficulty] = useState<DifficultyId>("medium")
  const [region, setRegion] = useState<Region>("West Europe")
  const [treasury, setTreasury] = useState<number>(FOUNDERS[0].treasury)
  const [people, setPeople] = useState<People | null>(null)
  const [fertility, setFertility] = useState<FertilityLedger | null>(null)
  const [starvation, setStarvation] = useState<StarvationLedger>({ year: 1, deaths: 0, lastDeaths: null })
  const [epidemic, setEpidemic] = useState<Epidemic>(emptyEpidemic())
  const [epidemicDismissed, setEpidemicDismissed] = useState<string | null>(null)
  const [charterOpen, setCharterOpen] = useState(false)
  const [ledger, setLedger] = useState<LedgerId | null>(null)
  const [tool, setTool] = useState<BuildTool | null>(null)
  const [farmDraw, setFarmDraw] = useState<FarmDraw>("draw")
  const [farmNorthText, setFarmNorthText] = useState("40")
  const [farmEastText, setFarmEastText] = useState("20")
  const [category, setCategory] = useState<BuildCategory>("basic")
  const [roads, setRoads] = useState(emptyRoads)
  const [settlement, setSettlement] = useState(emptySettlement)
  const [landSchedule, setLandSchedule] = useState<LandSchedule>(defaultLandSchedule)
  const [holdings, setHoldings] = useState(emptyHoldings)
  const [offices, setOffices] = useState<OfficeCrew[]>(emptyOffices)
  const [caravans, setCaravans] = useState<CaravanHouse[]>(emptyCaravans)
  const [wharves, setWharves] = useState<WharfHouse[]>(emptyWharves)
  const [workshops, setWorkshops] = useState<WorkshopSite[]>(emptyWorkshops)
  const [shops, setShops] = useState<WorkshopSite[]>([])
  const [schools, setSchools] = useState<SchoolHouse[]>(emptySchools)
  const [grammars, setGrammars] = useState<GrammarSchool[]>(emptyGrammars)
  const activeTool = canBuild(settlement.structures, tool) ? tool : null
  useEffect(() => {
    if (tool && tool !== activeTool) setTool(null)
  }, [tool, activeTool])
  const [wages, setWages] = useState<PublicWages>(DEFAULT_WAGES)
  const [farms, setFarms] = useState(emptyFarms)
  const [town, setTown] = useState(emptyTown)
  const [treasuryBooks, setTreasuryBooks] = useState<TreasuryBooks>(EMPTY_TREASURY_BOOKS)
  const [foundingYear, setFoundingYear] = useState(1550)
  const [foundedYear, setFoundedYear] = useState(1)
  const [calendarMonth, setCalendarMonth] = useState(OPENING_MONTH)
  const [calendarYear, setCalendarYear] = useState(1)
  const mapRef = useRef<MapPaneHandle>(null)

  const homes = useMemo(
    () => householdHomes(settlement.structures, holdings.rows),
    [settlement.structures, holdings.rows],
  )
  const laborers = useMemo(() => laborerIds(offices), [offices])
  const teachers = useMemo(() => teacherIds(schools), [schools])
  const headmasters = useMemo(() => headmasterIds(grammars), [grammars])
  const teamsters = useMemo(() => {
    const ids = teamsterIds(caravans)
    for (const id of sailorIds(wharves)) ids.add(id)
    return ids
  }, [caravans, wharves])
  const housed = useMemo(
    () => (people ? assignOccupations(people, homes, classSession(schools, grammars, people), laborers, teamsters, teachers, headmasters) : null),
    [people, homes, schools, grammars, laborers, teamsters, teachers, headmasters],
  )
  const population = housed ? livingCount(housed) : 0
  const citizens = useMemo(() => (housed ? citizenCensus(housed) : null), [housed])
  const schooling = useMemo(() => (housed ? educationCensus(housed) : null), [housed])
  const economy = useMemo(() => (housed ? economyCensus(housed, homes) : null), [housed, homes])
  const residence = useMemo(() => (housed ? residenceCensus(housed, homes) : null), [housed, homes])
  const costs = useMemo(() => {
    if (!world) return { full: 0, member: 0 }
    const shelves = settlement.structures
      .filter((structure) => (structure.kind === "market" || structure.kind === "shop") && !structure.pending && !structure.removing)
      .filter((structure) => holdings.rows.some((row) => row.structureId === structure.id && row.owner >= 0))
      .map((structure) => structure.id)
    const lows = world.months.map((item) => item.low)
    const tile = yearlyUrbanTile(landSchedule)
    const asking = marketSale(farms, shelves)
    return livingCosts(town.prices, lows, tile, asking)
  }, [town, world, landSchedule, settlement.structures, holdings.rows, farms])
  const classes = useMemo(() => (housed ? classCensus(housed, costs.full, costs.member, homes) : null), [housed, costs, homes])
  const wellbeing = useMemo(() => (housed ? starvationCensus(housed, homes) : null), [housed, homes])
  const indices = useMemo(() => deriveClimate(latitude, months), [latitude, months])
  const weather = useMemo(
    () => monthWeather(seed.trim() || "0", calendarYear, calendarMonth, months[calendarMonth]),
    [seed, calendarYear, calendarMonth, months],
  )

  async function generate() {
    setGenerating(true)
    setError(null)
    setProgress(0.02)
    setStage("Reading the climate")
    try {
      const next = await runGeneration(
        {
          seed: seed.trim() || "0",
          size,
          relief,
          coast,
          latitude,
          months: months.map(sanitizeMonth),
        },
        (update) => {
          setProgress(update.fraction)
          setStage(update.stage)
        },
      )
      setWorld(next)
      setGeneration((value) => value + 1)
      setCell((current) =>
        current && current.x < next.size && current.y < next.size ? current : null,
      )
      const founder = founderById(founderId)
      setFoundedName(stateName.trim())
      setTreasury(founder.treasury)
      const founded = foundPeople(
        seed.trim() || "0",
        founder.id,
        founder.families,
        foundingYear,
        OPENING_MONTH,
        difficulty,
        lineages,
      )
      setPeople(assignOccupations(founded.people, []))
      setEpidemic(founded.epidemic)
      setEpidemicDismissed(null)
      setFertility(beginFertility(foundingYear, OPENING_MONTH, founded.people))
      setStarvation(beginStarvation(foundingYear))
      setLedger(null)
      setTool(null)
      setCategory("basic")
      setRoads(emptyRoads())
      setSettlement(emptySettlement())
      setLandSchedule(defaultLandSchedule())
      setHoldings(emptyHoldings())
      setOffices(emptyOffices())
      setCaravans(emptyCaravans())
      setWharves(emptyWharves())
      setWorkshops(emptyWorkshops())
      setShops([])
      setSchools(emptySchools())
      setGrammars(emptyGrammars())
      setWages(DEFAULT_WAGES)
      setFarms({ rows: [], founding: foundingHeads(founded.people), allotted: [], supplied: [], sawpitTools: false })
      setTown(emptyTown())
      setTreasuryBooks(EMPTY_TREASURY_BOOKS)
      setFoundedYear(foundingYear)
      setCalendarMonth(OPENING_MONTH)
      setCalendarYear(foundingYear)
      setCharterOpen(true)
      setScreen("play")
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "The generator failed."
      setError(`The map could not be generated. ${message}`)
    } finally {
      setGenerating(false)
    }
  }

  if (screen === "play" && world) {
    const notice = epidemicNotice(epidemic)
    const epidemicKey = `${calendarYear}-${calendarMonth}`
    const showEpidemic = notice !== null && epidemicDismissed !== epidemicKey
    const selected = cell ? structureAt(settlement, cell.y * world.size + cell.x) : null
    const selectedRoad = cell && !selected ? projectAt(roads, cell.y * world.size + cell.x) : null
    const roadOffice = selectedRoad?.officeId == null ? null : farms.rows.find((row) => row.structureId === selectedRoad.officeId) ?? null
    const roadReport = selectedRoad
      ? projectLines(roads, selectedRoad, offices, wages.e1, town.prices.wood ?? 0, roadOffice?.store.wood ?? 0, {
          lumber: roadOffice?.store.lumber ?? 0,
          parts: roadOffice?.store["iron-parts"] ?? 0,
          lumberPrice: town.prices.lumber ?? 0,
          partsPrice: town.prices["iron-parts"] ?? 0,
        })
      : null
    const officeJob = selected?.kind === "construction-office" ? projectOfOffice(roads, selected.id) : null
    const caravan = selected?.kind === "caravan-house" ? caravans.find((house) => house.structureId === selected.id) ?? null : null
    const workshop = selected?.kind === "workshop" ? workshops.find((site) => site.structureId === selected.id) ?? null : null
    const shop = selected?.kind === "shop" ? shops.find((site) => site.structureId === selected.id) ?? null : null
    const caravanLink = selected?.kind === "caravan-house" ? roadLinked(selected, roads, world.size) : false
    const caravanRow = caravan ? holdings.rows.find((row) => row.structureId === caravan.structureId && row.owner >= 0) : undefined
    const caravanOpen = !!(caravan && caravanRow && isOpen(caravan))
    const shipHouses = shipHousesNow(caravans, settlement.structures, holdings.rows, roads, world.size, wharves)
    const demand = demandRows(people, settlement.structures, holdings.rows, farms, town, caravans, shipHouses)
    const trade = tradeReport(
      town,
      settlement.structures,
      new Set(holdings.rows.filter((row) => row.owner >= 0).map((row) => row.structureId)),
      roads,
      world.terrain,
      seed.trim() || "0",
      wharves.some((house) => house.cog),
    )
    const buildNeeds = [
      ...supplyOrders(roads, farms, settlement.structures, calendarMonth, new Set(offices.filter((office) => office.crew.length > 0).map((office) => office.structureId))),
      ...materialOrders(caravans, holdings.rows),
      ...workshopOrders(workshops, holdings.rows),
      ...workshopOrders(shops, holdings.rows),
      ...schoolOrders(schools),
      ...grammarOrders(grammars),
    ]
    const property =
      selected && people
        ? [
            ...propertyLines(selected, holdings, people, world.terrain, world.feature, world.size, landSchedule),
            ...productionLines(selected, farms, people, world.terrain, world.feature),
            ...(selected.kind === "caravan-house" ? caravanLines(selected, caravan, caravanLink, wages.e1, caravanPursePrices(seed.trim() || "0", town.prices, reachedEdges(selected, roads, world.size), world.terrain, town.partnerFlow), world.feature) : []),
            ...(selected.kind === "wharf" ? wharfLines(selected, wharves.find((house) => house.structureId === selected.id) ?? null, wages.e1, wages.e2, town.prices, world.terrain, world.feature) : []),
            ...(selected.kind === "workshop" ? workshopLines(selected, workshop, wages.e1, town.prices, world.feature) : []),
            ...(selected.kind === "shop" ? shopLines(selected, shop, wages.e1, town.prices, world.feature) : []),
            ...(selected.kind === "schoolhouse" ? schoolLines(selected, schools.find((site) => site.structureId === selected.id) ?? null, people) : []),
            ...(selected.kind === "grammar-school" ? grammarLines(selected, grammars.find((site) => site.structureId === selected.id) ?? null, people) : []),
            ...tradeLines(selected, holdings, town, caravanOpen, settlement.structures, roads, world.terrain, seed.trim() || "0"),
            ...marketLines(selected, farms),
            ...(officeJob ? [{ label: "Project", value: `Cart path ${officeJob.id}` }] : []),
          ]
        : []
    return (
      <div className="flex h-dvh flex-col bg-background text-foreground">
        <header className="flex shrink-0 flex-wrap items-center gap-2 border-b px-2 py-1.5">
          <Button type="button" variant="outline" size="sm" onClick={() => setScreen("start")}>
            Menu
          </Button>
          <Tabs
            value={layer}
            onValueChange={(value) => {
              if (typeof value === "string") setLayer(value as LayerId)
            }}
          >
            <TabsList className="h-auto flex-wrap">
              {LAYERS.map((item) => (
                <TabsTrigger key={item.id} value={item.id}>
                  {item.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <div className="ml-auto flex items-center gap-3">
            <div className="flex items-center gap-2 border-r pr-3">
              <BarStat
                label="Population"
                value={population.toLocaleString("en-US")}
                pressed={ledger === "population"}
                onClick={() => setLedger((current) => (current === "population" ? null : "population"))}
              />
              <BarStat
                label="Education"
                value={literacyLabel(schooling)}
                pressed={ledger === "education"}
                onClick={() => setLedger((current) => (current === "education" ? null : "education"))}
              />
              <BarStat
                label="Economy"
                value={economy ? formatMoney(economy.total) : "—"}
                pressed={ledger === "economy"}
                onClick={() => setLedger((current) => (current === "economy" ? null : "economy"))}
              />
              <BarStat
                label="Treasury"
                value={formatMoney(treasury)}
                pressed={ledger === "treasury"}
                onClick={() => setLedger((current) => (current === "treasury" ? null : "treasury"))}
              />
              <BarStat
                label="Government"
                value={laborers.size.toLocaleString("en-US")}
                pressed={ledger === "government"}
                onClick={() => setLedger((current) => (current === "government" ? null : "government"))}
              />
              <BarStat
                label="Demand"
                value="—"
                meter={<DemandMeter groups={demand} />}
                described={`Demand. ${demandSummary(demand)}`}
                pressed={ledger === "demand"}
                onClick={() => setLedger((current) => (current === "demand" ? null : "demand"))}
              />
              <BarStat
                label="Trade"
                value={trade.bar}
                described={trade.described}
                pressed={ledger === "trade"}
                onClick={() => setLedger((current) => (current === "trade" ? null : "trade"))}
              />
            </div>
            <div className="flex items-center gap-1">
              <Button type="button" variant="outline" size="sm" onClick={() => mapRef.current?.zoomBy(1 / 1.2)}>
                −
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => mapRef.current?.zoomBy(1.2)}>
                +
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => mapRef.current?.fit()}>
                Fit
              </Button>
            </div>
            <div className="flex items-start gap-3">
              {foundedName ? (
                <div className="max-w-40 truncate pt-px text-sm font-medium" title={foundedName}>
                  {foundedName}
                </div>
              ) : null}
              <div className="w-40 shrink-0 text-right text-sm leading-tight whitespace-nowrap">
                <div className="font-medium">Founded {foundedYear}</div>
                <div>
                  {CALENDAR_MONTHS[calendarMonth]} {calendarYear}
                </div>
                <div className="mt-0.5 flex items-center justify-end gap-1">
                  <WeatherIcon sky={weather.sky} />
                  <span>
                    {weather.high}° / {weather.low}°
                  </span>
                </div>
              </div>
            </div>
          </div>
        </header>
        <div className="relative min-h-0 flex-1">
          <MapPane
            handle={mapRef}
            world={world}
            layer={layer}
            cell={cell}
            generation={generation}
            structures={settlement.structures}
            roads={roadCells(roads)}
            tool={activeTool}
            farmDraw={farmDraw}
            farmNorth={/^\d+$/.test(farmNorthText) ? Number(farmNorthText) : 0}
            farmEast={/^\d+$/.test(farmEastText) ? Number(farmEastText) : 0}
            onSelect={setCell}
            onBuild={(cells, mode, latch, allowNew) => {
              const blocked = (index: number) => settlement.structures.some((structure) => structure.tiles.includes(index))
              if (tool === "cart-path" || tool === "wooden-bridge") {
                setRoads((current) => paintRoad(current, cells, world.size, world.terrain, world.feature, blocked, offices, settlement.structures, tool === "wooden-bridge" ? "bridge" : "path"))
                return
              }
              const paved = new Set(roads.tiles.map((tile) => tile.index))
              setSettlement((current) =>
                applyBuild(current, tool, cells, world.terrain, world.feature, world.size, mode, latch, allowNew, paved, world.coast),
              )
              if (tool === "delete") {
                setRoads((current) => eraseRoad(current, cells, world.size, offices, settlement.structures))
              }
            }}
          />
          <div className="absolute top-2 right-2 bottom-2 z-10 flex w-72 flex-col items-end gap-2">
            {!inspectorOpen || !buildingOpen ? (
              <div className="flex justify-end gap-2">
                {!inspectorOpen ? (
                  <InspectorPanel
                    world={world}
                    cell={cell}
                    layer={layer}
                    structure={null}
                    open={false}
                    onToggle={() => setInspectorOpen(true)}
                  />
                ) : null}
                {!buildingOpen ? (
                  <BuildingInspector
                    structure={null}
                    chosen={false}
                    lines={[]}
                    office={null}
                    wage={wages.e1}
                    road={null}
                    open={false}
                    onToggle={() => setBuildingOpen(true)}
                    onWorkers={() => undefined}
                  />
                ) : null}
              </div>
            ) : null}
            <div
              className={cn(
                "flex w-full min-h-0 flex-col gap-2 overflow-auto",
                ledger ? "max-h-[46%]" : "max-h-full",
              )}
            >
              {inspectorOpen ? (
                <InspectorPanel
                  world={world}
                  cell={cell}
                  layer={layer}
                  structure={cell ? structureLabel(settlement, cell.y * world.size + cell.x) ?? (selectedRoad ? "Cart path" : null) : null}
                  open
                  onToggle={() => setInspectorOpen(false)}
                />
              ) : null}
              {buildingOpen ? (
                <BuildingInspector
                  structure={selected}
                  chosen={cell !== null}
                  lines={property}
                  office={selected ? offices.find((item) => item.structureId === selected.id) ?? null : null}
                  wage={wages.e1}
                  road={roadReport}
                  open
                  onToggle={() => setBuildingOpen(false)}
                  onWorkers={(structureId, target) => setOffices((current) => setOfficeTarget(current, structureId, target))}
                  school={
                    selected?.kind === "schoolhouse"
                      ? schools.find((site) => site.structureId === selected.id) ?? null
                      : selected?.kind === "grammar-school"
                        ? grammars.find((site) => site.structureId === selected.id) ?? null
                        : null
                  }
                  onTuition={(structureId, tuition) => {
                    if (selected?.kind === "grammar-school") setGrammars((current) => setGrammarTuition(current, structureId, tuition))
                    else setSchools((current) => setSchoolTuition(current, structureId, tuition))
                  }}
                />
              ) : null}
            </div>
            {ledger ? (
              <div className="min-h-0 w-full flex-1 overflow-auto">
                <LedgerPanel
                  kind={ledger}
                  population={population}
                  citizens={citizens}
                  cash={formatMoney(treasury)}
                  lastBirths={fertility?.lastBirths ?? null}
                  lastDeaths={fertility?.lastDeaths ?? null}
                  lastRate={fertility?.lastRate ?? null}
                  schooling={schooling}
                  economy={economy}
                  prices={townPriceRows(town, farms, settlement.structures, holdings, people, world.months[calendarMonth].low, world.terrain, world.feature, world.months.map((item) => item.low), seed.trim() || "0", calendarYear, yearlyUrbanTile(landSchedule), shipHouses, new Set([...closedWorkshops(workshops), ...closedWorkshops(shops)]), buildNeeds, foundedYear, calendarMonth, roads)}
                  living={costs.full}
                  classes={classes}
                  homelessFamilies={residence?.homelessFamilies ?? null}
                  homelessSingles={residence?.homelessSingles ?? null}
                  ongoingExpenses={yearTotal(treasuryBooks.salaries)}
                  capitalExpenses={yearTotal(treasuryBooks.capitalExpenses)}
                  capitalIncome={yearTotal(treasuryBooks.capitalIncome)}
                  land={landSchedule}
                  onLand={(type, patch) =>
                    setLandSchedule((current) => ({ ...current, [type]: { ...current[type], ...patch } }))
                  }
                  wages={wages}
                  onWage={(grade, amount) => setWages((current) => ({ ...current, [grade]: amount }))}
                  offices={offices}
                  structures={settlement.structures}
                  wellbeing={wellbeing}
                  lastStarvationDeaths={starvation.lastDeaths}
                  demand={demand}
                  trade={trade}
                  onClose={() => setLedger(null)}
                />
              </div>
            ) : null}
          </div>
          {charterOpen ? (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/40 p-4">
              <Card className="w-full max-w-lg shadow-lg">
                <CardHeader>
                  <CardTitle>{founderById(founderId).label}</CardTitle>
                  <CardAction>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="Close founding"
                      onClick={() => setCharterOpen(false)}
                    >
                      X
                    </Button>
                  </CardAction>
                </CardHeader>
                <CardContent className="grid gap-4">
                  <p className="leading-relaxed">
                    {foundingStory(founderId, foundedYear, lineages, nationalityName)}
                  </p>
                  <div className="flex justify-end">
                    <Button type="button" onClick={() => setCharterOpen(false)}>
                      Begin
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          ) : null}
          {showEpidemic && notice ? (
            <div className="absolute bottom-3 left-3 z-20 w-72">
              <Card size="sm" className="shadow-md">
                <CardHeader>
                  <CardTitle>Epidemic</CardTitle>
                  <CardAction>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="Dismiss epidemic notice"
                      onClick={() => setEpidemicDismissed(epidemicKey)}
                    >
                      X
                    </Button>
                  </CardAction>
                </CardHeader>
                <CardContent>
                  <p>{notice}</p>
                </CardContent>
              </Card>
            </div>
          ) : null}
        </div>
        <BuildInfoBar
          tool={activeTool}
          farmDraw={farmDraw}
          onFarmDraw={setFarmDraw}
          northSouth={farmNorthText}
          eastWest={farmEastText}
          onNorthSouth={setFarmNorthText}
          onEastWest={setFarmEastText}
        />
        <CategoryBar
          category={category}
          onCategory={(next) => {
            setCategory(next)
            setTool((current) => {
              if (!current || current === "delete") return current
              if (next === "basic" && current !== "cart-path" && current !== "wooden-bridge" && current !== "caravan-house" && current !== "workshop" && current !== "wharf") return current
              if (next === "infrastructure" && (current === "cart-path" || current === "wooden-bridge")) return current
              if (next === "production" && (current === "caravan-house" || current === "workshop" || current === "wharf")) return current
              if (next === "government" && (current === "schoolhouse" || current === "grammar-school")) return current
              return null
            })
          }}
          tool={tool}
          onTool={(next) => setTool((current) => (current === next ? null : next))}
        />
        <footer className="flex h-16 shrink-0 items-center gap-2 border-t px-3">
          <BuildingMenu category={category} tool={activeTool} structures={settlement.structures} onTool={(next) => setTool((current) => (current === next ? null : next))} />
          <Button
            type="button"
            className="shrink-0"
            onClick={() => {
              if (!people) return
              const nextMonth = calendarMonth === 11 ? 0 : calendarMonth + 1
              const nextYear = calendarMonth === 11 ? calendarYear + 1 : calendarYear
              const gameSeed = seed.trim() || "0"
              const step = advancePeople(people, nextYear, nextMonth, gameSeed, epidemic, classSession(schools, grammars, people), {
                holdings,
                adultCost: costs.full,
                memberCost: costs.member,
                salePrice: (structureId) => {
                  const structure = settlement.structures.find((item) => item.id === structureId)
                  if (!structure) return 0
                  return plotSalePrice(structure, world.terrain, world.feature, world.size, landSchedule)
                },
                keep: (payer) =>
                  householdSupplyBill(
                    people,
                    payer,
                    settlement.structures,
                    holdings,
                    farms,
                    town.prices,
                    world.months.map((item) => item.low),
                    costs.full,
                    costs.member,
                  ),
              })
              const committed = commitSettlement(settlement, world.terrain, world.feature, world.size)
              let roster = remapSchools(trackSchools(schools, committed.structures, world.feature), step.idMap, step.people)
              let grammarRoster = remapGrammars(trackGrammars(grammars, committed.structures, world.feature), step.idMap, step.people)
              let living = step.people
              let tuition = 0
              if (nextMonth === SCHOOL_ENROLL_MONTH) {
                const keep = (payer: number) =>
                  householdSupplyBill(
                    living,
                    payer,
                    committed.structures,
                    step.holdings ?? holdings,
                    farms,
                    town.prices,
                    world.months.map((item) => item.low),
                    costs.full,
                    costs.member,
                  )
                const homes = householdHomes(committed.structures, (step.holdings ?? holdings).rows)
                const enrolled = enrollSchools(roster, living, committed.structures, homes, keep)
                roster = enrolled.schools
                living = enrolled.people
                tuition = enrolled.paid
                const grammarEnrolled = enrollGrammars(grammarRoster, living, committed.structures, homes, keep)
                grammarRoster = grammarEnrolled.schools
                living = grammarEnrolled.people
                tuition += grammarEnrolled.paid
              }
              const openingNeeds = [
                ...supplyOrders(roads, farms, committed.structures, nextMonth, new Set(offices.filter((office) => office.crew.length > 0).map((office) => office.structureId))),
                ...materialOrders(caravans, holdings.rows),
                ...workshopOrders(workshops, holdings.rows),
                ...workshopOrders(shops, holdings.rows),
                ...schoolOrders(roster),
                ...grammarOrders(grammarRoster),
              ]
              const openingHouses = shipHousesNow(caravans, committed.structures, (step.holdings ?? holdings).rows, roads, world.size)
              const opening = workshopOpening(
                town,
                farms,
                committed.structures,
                step.holdings ?? holdings,
                living,
                world.months[nextMonth].low,
                world.terrain,
                world.feature,
                world.months.map((item) => item.low),
                gameSeed,
                nextYear,
                yearlyUrbanTile(landSchedule),
                openingHouses,
                closedWorkshops(workshops),
                openingNeeds,
                foundedYear,
                nextMonth,
              )
              const retailOpening = shopOpening(
                town,
                farms,
                committed.structures,
                step.holdings ?? holdings,
                living,
                world.months[nextMonth].low,
                world.months.map((item) => item.low),
                gameSeed,
                nextYear,
                yearlyUrbanTile(landSchedule),
                nextMonth,
              )
              const landStep = settleHoldings(
                step.holdings ?? holdings,
                committed.structures,
                living,
                world.terrain,
                world.feature,
                world.size,
                landSchedule,
                nextMonth,
                nextYear,
                gameSeed,
                costs.full,
                step.idMap,
                opening.length > 0,
                foundedYear,
                {
                  extra: (structure) => {
                    if (structure.kind === "caravan-house") return moveInCash(caravanPursePrices(gameSeed, town.prices, reachedEdges(structure, roads, world.size), world.terrain, town.partnerFlow), wages.e1, world.feature, structure.tiles)
                    if (structure.kind === "wharf") return wharfMoveInCash(town.prices, wages.e1, world.terrain, world.feature, structure.tiles)
                    if (structure.kind === "workshop") return workshopCash(town.prices, wages.e1, workshops.find((site) => site.structureId === structure.id) ?? null, world.feature, structure.tiles)
                    if (structure.kind === "shop") return shopCash(town.prices, wages.e1, shops.find((site) => site.structureId === structure.id) ?? null, world.feature, structure.tiles)
                    return 0
                  },
                  linked: (structure) => roadLinked(structure, roads, world.size),
                  labor: (structure) => {
                    if (structure.kind === "caravan-house") return laborBill(wages.e1, world.feature, structure.tiles)
                    if (structure.kind === "wharf") return wharfLabor(wages.e1, world.terrain, world.feature, structure.tiles)
                    if (structure.kind === "workshop" && !workshops.some((site) => site.structureId === structure.id)) return workshopLabor(wages.e1, world.feature, structure.tiles)
                    if (structure.kind === "shop" && !shops.some((site) => site.structureId === structure.id)) return shopLabor(wages.e1, world.feature, structure.tiles)
                    return 0
                  },
                },
                {
                  farmer: recordedProfit(town.farmerProfit),
                  trader: recordedProfit(town.traderProfit),
                  crafts: opening,
                  retail: retailOpening.map((choice) => ({ ...choice, fill: fillDollars(choice.id, town.prices) })),
                  build: (structure) => {
                    if (structure.kind === "caravan-house") return buildCash(caravanPursePrices(gameSeed, town.prices, reachedEdges(structure, roads, world.size), world.terrain, town.partnerFlow), wages.e1, world.feature, structure.tiles)
                    if (structure.kind === "wharf") return wharfBuildCash(town.prices, wages.e1, world.terrain, world.feature, structure.tiles)
                    if (structure.kind === "workshop") return workshopCash(town.prices, wages.e1, workshops.find((site) => site.structureId === structure.id) ?? null, world.feature, structure.tiles)
                    if (structure.kind === "shop") return shopCash(town.prices, wages.e1, shops.find((site) => site.structureId === structure.id) ?? null, world.feature, structure.tiles)
                    return 0
                  },
                },
              )
              const vacated = new Set(landStep.vacated)
              const placed = vacated.size === 0 ? committed : { ...committed, structures: committed.structures.map((structure) => vacated.has(structure.id) ? { ...structure, removing: true } : structure) }
              const tracked = trackWorkshops(workshops, placed.structures, landStep.holdings.rows, world.feature)
              const trackedShops = trackShops(shops, placed.structures, landStep.holdings.rows, world.feature)
              setCalendarMonth(nextMonth)
              setCalendarYear(nextYear)
              setEpidemic(step.epidemic)
              setSettlement(placed)
              const housedNow = assignOccupations(landStep.people, householdHomes(placed.structures, landStep.holdings.rows), classSession(roster, grammarRoster, landStep.people), laborerIds(offices), teamsters)
              const staffed = runConstruction(housedNow, offices, placed.structures, nextMonth, nextYear, step.idMap, wages.e1)
              const crewed = staffCaravans(staffed.people, caravans, placed.structures, landStep.holdings.rows, laborerIds(staffed.offices), nextMonth, nextYear, step.idMap, wages.e1, world.feature)
              const aboard = staffWharves(crewed.people, wharves, placed.structures, landStep.holdings.rows, new Set([...laborerIds(staffed.offices), ...teamsterIds(crewed.houses)]), nextMonth, nextYear, step.idMap, wages.e1, wages.e2, world.terrain, world.feature)
              const mastered = staffGrammars(aboard.people, grammarRoster, placed.structures, nextMonth, nextYear, wages.e3)
              const taught = staffSchools(mastered.people, roster, placed.structures, nextMonth, nextYear, wages.e2, headmasterIds(mastered.schools))
              setTreasury((cash) => cash + step.toTreasury + landStep.toTreasury + tuition - staffed.paid - taught.paid - mastered.paid)
              setOffices(staffed.offices)
              const worked = workFarms(
                farms,
                placed.structures,
                landStep.holdings.rows,
                world.terrain,
                world.feature,
                world.fertility,
                world.soilGain ?? new Uint8Array(world.fertility.length),
                presetId,
                nextMonth,
                nextYear,
                gameSeed,
                step.idMap,
                world.saltYield,
                opening,
                taught.people.wealth,
                (structureId) => materialReserve(tracked.find((site) => site.structureId === structureId) ?? trackedShops.find((site) => site.structureId === structureId) ?? null, town.prices),
                landStep.shops,
                costs.full,
              )
              const claimed = assignOffices(roads, staffed.offices, placed.structures)
              const caps = shipHousesNow(crewed.houses, placed.structures, landStep.holdings.rows, roads, world.size, aboard.houses)
              const traded = tradeMonth(
                taught.people,
                worked.farms,
                placed.structures,
                landStep.holdings,
                town,
                nextMonth,
                nextYear,
                world.months[nextMonth].low,
                gameSeed,
                world.months.map((item) => item.low),
                world.terrain,
                worked.changedLand ? worked.feature : world.feature,
                world.months[nextMonth].high,
                world.months[nextMonth].precip,
                yearlyUrbanTile(landSchedule),
                supplyOrders(claimed, worked.farms, placed.structures, nextMonth, new Set(staffed.offices.filter((office) => office.crew.length > 0).map((office) => office.structureId))),
                idleOffices(claimed, worked.farms),
                caps,
                [...workshopOrders(tracked, landStep.holdings.rows), ...workshopOrders(trackedShops, landStep.holdings.rows), ...schoolOrders(taught.schools), ...grammarOrders(mastered.schools)],
                new Set([...closedWorkshops(tracked), ...closedWorkshops(trackedShops)]),
                new Set(staffed.offices.filter((office) => office.crew.length > 0).map((office) => office.structureId)),
                roads,
                foundedYear,
                retailOpening,
                costs.full,
                aboard.houses,
                crewed.houses,
              )
              const ground = worked.changedLand ? worked.feature : world.feature
              const built = runRoads(claimed, traded.farms, ground, staffed.offices, placed.structures, nextMonth, nextYear, gameSeed)
              const raised = workCaravans(applyBought(crewed.houses, traded.bought), placed.structures, staffed.offices, claimed, traded.town.shipments, new Set(caps.map((cap) => cap.structureId)), world.size, applyWorkshopBought([...tracked, ...trackedShops], traded.bought), built.farms, built.changedLand ? built.feature : ground, applySchoolBought(taught.schools, traded.bought), applyGrammarBought(mastered.schools, traded.bought), haulSpread(traded.town.prices), traded.wharves)
              setCaravans(raised.houses)
              setWharves(raised.wharves)
              setWorkshops(raised.sites.filter((site) => site.role !== "shop"))
              setShops(raised.sites.filter((site) => site.role === "shop"))
              setSchools(raised.schools)
              setGrammars(raised.grammars)
              setPeople(assignOccupations(traded.people, householdHomes(placed.structures, landStep.holdings.rows), classSession(raised.schools, raised.grammars, traded.people), laborerIds(staffed.offices), new Set([...teamsterIds(raised.houses), ...sailorIds(raised.wharves)]), teacherIds(raised.schools), headmasterIds(raised.grammars)))
              setHoldings(landStep.holdings)
              setFarms(raised.farms)
              setTown(traded.town)
              setRoads(built.book)
              setTreasury((cash) => cash + traded.toTreasury)
              if (worked.changedLand || built.changedLand || raised.changedLand) {
                setWorld({ ...world, feature: raised.changedLand ? raised.feature : built.changedLand ? built.feature : ground, fertility: worked.changedLand ? worked.fertility : world.fertility, soilGain: worked.changedLand ? worked.soilGain : world.soilGain })
              }
              setTreasuryBooks((books) =>
                rememberTreasury(books, {
                  salaries: staffed.paid + taught.paid + mastered.paid,
                  capitalExpenses: traded.resourceSpent,
                  capitalIncome: landStep.toTreasury + traded.resourceReceived + tuition,
                }),
              )
              setFertility((current) =>
                current ? noteMonth(current, nextYear, nextMonth, step.people, step.deaths) : current,
              )
              setStarvation((current) => noteStarvation(current, nextYear, step.starvationDeaths))
            }}
          >
            Advance Month
          </Button>
        </footer>
      </div>
    )
  }

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <header className="shrink-0 border-b px-4 py-3">
        <h1 className="text-lg font-semibold tracking-tight">Found a city-state</h1>
        <p className="text-sm text-muted-foreground">
          Set the ground, the people, and the terms you start under.
        </p>
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] overflow-hidden lg:grid-cols-3 lg:grid-rows-[minmax(0,1fr)]">
        <section className="flex min-h-0 flex-col overflow-hidden border-b lg:border-r lg:border-b-0">
          <h2 className="shrink-0 px-4 pt-4 text-sm font-semibold">Climate and map</h2>
          <div className="min-h-0 flex-1">
            <SetupPanel
              presetId={presetId}
              latitude={latitude}
              latitudeDrivesTemp={latitudeDrivesTemp}
              months={months}
              indices={indices}
              seed={seed}
              size={size}
              relief={relief}
              coast={coast}
              onPreset={(id) => {
                const preset = presetById(id)
                setPresetId(preset.id)
                setLatitude(preset.latitude)
                setMonths(cloneMonths(preset.months))
              }}
              onLatitude={(next) => {
                setLatitude(next)
                if (!latitudeDrivesTemp) return
                setMonths((current) => temperaturesForLatitude(presetById(presetId), next, current))
              }}
              onLatitudeDrivesTemp={(drives) => {
                setLatitudeDrivesTemp(drives)
                if (!drives) return
                setMonths((current) => temperaturesForLatitude(presetById(presetId), latitude, current))
              }}
              onMonth={(index, key, value) => {
                setMonths((current) =>
                  current.map((month, monthIndex) =>
                    monthIndex === index ? sanitizeMonth({ ...month, [key]: value }) : month,
                  ),
                )
              }}
              onSeed={setSeed}
              onSize={setSize}
              onRelief={setRelief}
              onCoast={setCoast}
            />
          </div>
        </section>
        <section className="flex min-h-0 flex-col overflow-hidden border-b lg:border-r lg:border-b-0">
          <h2 className="shrink-0 px-4 pt-4 text-sm font-semibold">Demographics</h2>
          <div className="grid max-w-xs gap-4 px-4 py-3">
            <div className="grid gap-1.5">
              <Label htmlFor="nationality-name">Nationality name</Label>
              <Input
                id="nationality-name"
                value={nationalityName}
                maxLength={40}
                placeholder="Name your people"
                autoComplete="off"
                onChange={(event) => setNationalityName(event.target.value)}
              />
              <p className="text-sm leading-relaxed text-muted-foreground">
                The name associated with your people.
              </p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="lineage">Lineage</Label>
              <Select
                multiple
                value={lineages}
                onValueChange={(value) => {
                  if (value.length > 2) return
                  setLineages(value)
                }}
              >
                <SelectTrigger id="lineage" className="w-full">
                  <SelectValue placeholder="Choose up to 2">
                    {(value: Lineage[]) => (value.length > 0 ? value.join(", ") : "Choose up to 2")}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {LINEAGES.map((lineage) => (
                    <SelectItem
                      key={lineage}
                      value={lineage}
                      disabled={lineages.length >= 2 && !lineages.includes(lineage)}
                    >
                      {lineage}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Check up to two.
              </p>
            </div>
          </div>
        </section>
        <section className="flex min-h-0 flex-col overflow-hidden">
          <h2 className="shrink-0 px-4 pt-4 text-sm font-semibold">Game options</h2>
          <div className="grid max-w-xs gap-4 px-4 py-3">
            <div className="grid gap-1.5">
              <Label htmlFor="state-name">State name</Label>
              <Input
                id="state-name"
                value={stateName}
                maxLength={40}
                placeholder="Name your state"
                autoComplete="off"
                onChange={(event) => setStateName(event.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="founding-year">Founding year</Label>
            <Input
              id="founding-year"
              type="number"
              inputMode="numeric"
              step={1}
              min={-9999}
              max={9999}
              value={foundingYear}
              onChange={(event) => {
                const year = readYear(event.target.value)
                if (year !== null) setFoundingYear(year)
              }}
            />
            <p className="text-sm leading-relaxed text-muted-foreground">
              The calendar opens in July of this year.
            </p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="founder-type">Founder type</Label>
              <Select
                value={founderId}
                onValueChange={(value) => {
                  if (value) setFounderId(value as FounderId)
                }}
              >
                <SelectTrigger id="founder-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FOUNDERS.map((founder) => (
                    <SelectItem key={founder.id} value={founder.id}>
                      {founder.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Starts with {formatMoney(founderById(founderId).treasury)} and{" "}
                {founderById(founderId).families} families. Infrastructure and bonuses follow later.
              </p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="difficulty">Difficulty</Label>
              <Select
                value={DIFFICULTIES.find((option) => option.id === difficulty)?.label}
                onValueChange={(value) => {
                  const match = DIFFICULTIES.find((option) => option.label === value)
                  if (match) setDifficulty(match.id)
                }}
              >
                <SelectTrigger id="difficulty" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DIFFICULTIES.map((option) => (
                    <SelectItem key={option.id} value={option.label}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Most founders score 2. Easy shifts the rest toward 3, Hard toward 1.
              </p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="region">Region</Label>
              <Select
                value={region}
                onValueChange={(value) => {
                  if (value) setRegion(value as Region)
                }}
              >
                <SelectTrigger id="region" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REGIONS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </section>
      </div>
      <footer className="flex shrink-0 flex-col items-center gap-2 border-t px-4 py-3">
        <Button
          id="found-state"
          type="button"
          size="lg"
          disabled={generating}
          onClick={() => {
            void generate()
          }}
        >
          {generating ? "Founding…" : "Found New State"}
        </Button>
        {generating ? (
          <div className="grid w-full max-w-sm gap-1">
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full bg-primary transition-[width]"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>
            <p className="text-center text-xs text-muted-foreground">{stage}</p>
          </div>
        ) : null}
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
      </footer>
    </div>
  )
}

type DemandDraft = { name: string; profit: number | null; firms: number; saturation: string | null }

function yearMean(history: readonly number[] | undefined): number | null {
  if (!history || history.length < 12) return null
  return Math.round(history.reduce((sum, value) => sum + value, 0) / history.length)
}

/** One row keeps its own average. Several rows weight each ready specialty by its current firms. */
function groupProfit(rows: readonly DemandDraft[]): number | null {
  if (rows.length === 1) return rows[0].profit
  let weighted = 0
  let ready = 0
  for (const row of rows) {
    if (row.profit === null || row.firms <= 0) continue
    weighted += row.profit * row.firms
    ready += row.firms
  }
  return ready === 0 ? null : Math.round(weighted / ready)
}

function demandGroup(name: string, rows: readonly DemandDraft[]): DemandGroup {
  const profit = groupProfit(rows)
  return {
    name,
    profit: profit === null ? "—" : formatMoney(profit),
    amount: profit,
    firms: String(rows.reduce((sum, row) => sum + row.firms, 0)),
    rows: rows.map((row) => ({
      name: row.name,
      profit: row.profit === null ? "—" : formatMoney(row.profit),
      firms: String(row.firms),
      saturation: row.saturation,
    })),
  }
}

function demandRows(
  people: People | null,
  structures: readonly Structure[],
  rows: readonly Holding[],
  farms: { rows: { structureId: number; specialty?: string; retail?: string }[] },
  town: Parameters<typeof beerSoldYear>[0],
  caravans: readonly CaravanHouse[],
  ships: readonly ShipHouse[],
): DemandGroup[] {
  if (!people) return []
  const owned = new Set(rows.filter((row) => row.owner >= 0).map((row) => row.structureId))
  const standing = (kind: Structure["kind"]) => structures.filter((structure) => structure.kind === kind && !structure.pending && !structure.removing && owned.has(structure.id))
  const ofSpecialty = (kind: Structure["kind"], field: "specialty" | "retail", id: string) =>
    standing(kind).filter((structure) => farms.rows.some((row) => row.structureId === structure.id && row[field] === id))
  const crafts: { id: ShopSpecialty; name: string; firms: Structure[] }[] = [
    { id: "sawmill", name: "Sawmill", firms: [...ofSpecialty("workshop", "specialty", "sawmill"), ...standing("sawpit")] },
    { id: "blacksmith", name: "Blacksmith", firms: ofSpecialty("workshop", "specialty", "blacksmith") },
    { id: "smokehouse", name: "Smokehouse", firms: ofSpecialty("workshop", "specialty", "smokehouse") },
    { id: "creamery", name: "Creamery", firms: ofSpecialty("workshop", "specialty", "creamery") },
    { id: "brewer", name: "Brewing", firms: ofSpecialty("workshop", "specialty", "brewer") },
    { id: "cooper", name: "Cooper", firms: ofSpecialty("workshop", "specialty", "cooper") },
    { id: "tanner", name: "Tanner", firms: ofSpecialty("workshop", "specialty", "tanner") },
  ]
  const craftOwners = new Map(crafts.map((craft) => [craft.id, new Set(craft.firms.flatMap((structure) => {
    const owner = rows.find((row) => row.structureId === structure.id)?.owner
    return owner !== undefined && owner >= 0 ? [owner] : []
  }))]))
  const incomes = sectorIncomes(people, householdHomes(structures, rows), craftOwners)
  const beer = beerSoldYear(town)
  const expected = incomes.households * 0.3 * (beer.months / 12)
  const beerSaturation = beer.months === 0 || expected <= 0 ? "—" : `${Math.round((beer.tons / expected) * 100)}%`
  let exported = 0
  let capacity = 0
  for (const house of caravans) {
    const way = ships.find((ship) => ship.structureId === house.structureId)?.out ?? 0
    const recent = house.history.slice(-12)
    if (way <= 0 || recent.length === 0) continue
    exported += recent.reduce((sum, month) => sum + month.tons, 0)
    capacity += way * recent.length
  }
  const tradeSaturation = capacity <= 0 ? "—" : `${Math.round((exported / capacity) * 100)}%`
  const manufacturing: DemandDraft[] = crafts.map((craft) => ({
    name: craft.name,
    profit: yearMean(town.craftProfit?.[craft.id]),
    firms: craft.firms.length,
    saturation: craft.id === "brewer" ? beerSaturation : null,
  }))
  const retail: DemandDraft[] = RETAIL_ORDER.map((id) => ({
    name: RETAIL_NAME[id],
    profit: yearMean(town.retailProfit?.[id]),
    firms: ofSpecialty("shop", "retail", id).length,
    saturation: null,
  }))
  return [
    demandGroup("Extraction", [{ name: "Agriculture", profit: yearMean(town.farmerProfit), firms: standing("farmstead").length, saturation: null }]),
    demandGroup("Manufacturing", manufacturing),
    demandGroup("Retail", retail),
    demandGroup("Trade/Transport", [{ name: "Trade", profit: yearMean(town.traderProfit), firms: structures.filter((structure) => structure.kind === "trading-post" && !structure.pending && !structure.removing).length + standing("caravan-house").length + standing("wharf").length, saturation: tradeSaturation }]),
  ]
}

function shipHousesNow(
  houses: readonly CaravanHouse[],
  structures: readonly Structure[],
  rows: readonly Holding[],
  book: RoadBook,
  size: number,
  wharves: readonly WharfHouse[] = [],
): ShipHouse[] {
  const caravans = openCaps(houses, structures).flatMap((cap) => {
    const row = rows.find((item) => item.structureId === cap.structureId && item.owner >= 0)
    if (!row) return []
    return [{ structureId: cap.structureId, out: cap.eachWay, in: cap.eachWay, staff: cap.staff }]
  })
  const cogs = wharves.filter((house) => canSail(house)).flatMap((house) => {
    const row = rows.find((item) => item.structureId === house.structureId && item.owner >= 0)
    if (!row) return []
    return [{ structureId: house.structureId, out: WHARF_WAY, in: WHARF_WAY, staff: crewCount(house) }]
  })
  return [...caravans, ...cogs]
}
