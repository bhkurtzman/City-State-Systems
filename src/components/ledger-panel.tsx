"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { OfficeCrew, PublicWages } from "@/lib/construction"
import type { Structure } from "@/lib/buildings"
import { LAND_LABEL, LAND_TYPES, type LandRate, type LandSchedule, type LandType } from "@/lib/land"
import type { CitizenCensus, ClassCensus, EconomyCensus, EducationCensus } from "@/lib/people"
import type { TradeView } from "@/lib/trade"
import { cn } from "@/lib/utils"

export type LedgerId = "population" | "treasury" | "education" | "economy" | "government" | "demand" | "trade"

export type DemandSector = {
  name: string
  profit: string
  firms: string
  saturation: string | null
}

export type DemandGroup = {
  name: string
  profit: string
  /** Twelve-month average, or null when the menu shows a dash. */
  amount: number | null
  firms: string
  rows: DemandSector[]
}

const BLANK = "—"

const TITLES: Record<LedgerId, string> = {
  population: "Population",
  education: "Education",
  treasury: "Treasury",
  economy: "Economy",
  government: "Government",
  demand: "Demand",
  trade: "Trade",
}

type Row = {
  label: string
  value: string
  note?: string
  sub?: string
  detail?: boolean
}

export function LedgerPanel({
  kind,
  population,
  citizens,
  cash,
  lastBirths,
  lastDeaths,
  lastRate,
  schooling,
  economy,
  prices,
  living,
  classes,
  homelessFamilies,
  homelessSingles,
  ongoingExpenses,
  capitalExpenses,
  capitalIncome,
  land,
  onLand,
  wages,
  onWage,
  offices,
  structures,
  wellbeing,
  lastStarvationDeaths,
  demand,
  trade,
  onClose,
}: {
  kind: LedgerId
  population: number
  citizens: CitizenCensus | null
  cash: string
  lastBirths: number | null
  lastDeaths: number | null
  lastRate: number | null
  schooling: EducationCensus | null
  economy: EconomyCensus | null
  prices: { label: string; value: string; note?: string; sub?: string }[]
  /** One adult's yearly cost of living, in whole dollars. */
  living: number | null
  classes: ClassCensus | null
  homelessFamilies: number | null
  homelessSingles: number | null
  /** Construction-office salaries over the last twelve months, or null before the first month. */
  ongoingExpenses: number | null
  /** Treasury resource purchases over the last twelve months, or null before the first month. */
  capitalExpenses: number | null
  /** Land receipts and resource sales over the last twelve months, or null before the first month. */
  capitalIncome: number | null
  land: LandSchedule
  onLand: (type: LandType, patch: Partial<LandRate>) => void
  wages: PublicWages
  onWage: (grade: keyof PublicWages, amount: number) => void
  offices: readonly OfficeCrew[]
  structures: readonly Structure[]
  wellbeing: { households: number; adults: number; children: number } | null
  lastStarvationDeaths: number | null
  demand: DemandGroup[]
  trade: TradeView
  onClose: () => void
}) {
  const rows =
    kind === "population"
      ? populationRows(population, citizens, lastBirths, lastDeaths, lastRate, homelessFamilies, homelessSingles)
      : kind === "education"
        ? educationRows(schooling)
        : kind === "economy"
          ? economyRows(economy, living, classes)
          : treasuryRows(cash, ongoingExpenses, capitalExpenses, capitalIncome)
  if (kind === "treasury") {
    return (
      <TreasuryPanel rows={rows} land={land} onLand={onLand} onClose={onClose} />
    )
  }
  if (kind === "economy") {
    return <EconomyPanel rows={rows} prices={prices} classes={classes} onClose={onClose} />
  }
  if (kind === "demand") {
    return <DemandPanel groups={demand} onClose={onClose} />
  }
  if (kind === "trade") {
    return <TradePanel trade={trade} onClose={onClose} />
  }
  if (kind === "population") {
    return (
      <PopulationPanel
        rows={rows}
        wellbeing={wellbeingRows(wellbeing, lastStarvationDeaths)}
        onClose={onClose}
      />
    )
  }
  if (kind === "government") {
    return (
      <GovernmentPanel
        wages={wages}
        onWage={onWage}
        offices={offices}
        structures={structures}
        living={living}
        median={classes?.incomeMedian ?? null}
        onClose={onClose}
      />
    )
  }
  return (
    <Card className="w-full shadow-md">
      <CardHeader>
        <CardTitle>{TITLES[kind]}</CardTitle>
        <CardAction>
          <Button type="button" variant="outline" size="sm" aria-label="Close" onClick={onClose}>
            X
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-2.5 text-sm">
          {rows.map((row, index) => (
            <div
              key={`${row.label}-${index}`}
              className={cn(
                "grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3",
                row.detail && "text-xs text-muted-foreground",
              )}
            >
              <dt className={row.detail ? "pl-3" : undefined}>
                <div>{row.label}</div>
                {row.note ? <div className="text-xs leading-snug text-muted-foreground">{row.note}</div> : null}
              </dt>
              <dd className={cn("tabular-nums", !row.detail && "font-medium")}>{row.value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  )
}

function wellbeingRows(
  wellbeing: { households: number; adults: number; children: number } | null,
  lastStarvationDeaths: number | null,
): Row[] {
  return [
    {
      label: "Households starving",
      note: "A household that missed a food bid.",
      value: countOf(wellbeing ? wellbeing.households : null),
    },
    { label: "Adults (18+)", value: countOf(wellbeing ? wellbeing.adults : null), detail: true },
    { label: "Children (0–17)", value: countOf(wellbeing ? wellbeing.children : null), detail: true },
    {
      label: "Last year's deaths of starvation",
      note: "Closed each January.",
      value: lastStarvationDeaths === null ? BLANK : lastStarvationDeaths.toLocaleString("en-US"),
    },
  ]
}

function PopulationPanel({
  rows,
  wellbeing,
  onClose,
}: {
  rows: Row[]
  wellbeing: Row[]
  onClose: () => void
}) {
  const [tab, setTab] = useState("overview")
  return (
    <Card className="w-full shadow-md">
      <CardHeader>
        <CardTitle>Population</CardTitle>
        <CardAction>
          <Button type="button" variant="outline" size="sm" aria-label="Close" onClick={onClose}>
            X
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (typeof value === "string") setTab(value)
          }}
        >
          <TabsList className="h-auto w-full flex-wrap justify-start">
            <TabsTrigger value="overview" className="px-1.5 text-xs">Overview</TabsTrigger>
            <TabsTrigger value="wellbeing" className="px-1.5 text-xs">Wellbeing</TabsTrigger>
          </TabsList>
          <TabsContent value="overview">
            <RowList rows={rows} />
          </TabsContent>
          <TabsContent value="wellbeing">
            <RowList rows={wellbeing} />
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  )
}

function populationRows(
  population: number,
  citizens: CitizenCensus | null,
  lastBirths: number | null,
  lastDeaths: number | null,
  lastRate: number | null,
  homelessFamilies: number | null,
  homelessSingles: number | null,
): Row[] {
  const age =
    citizens === null
      ? BLANK
      : citizens.averageAge.toLocaleString("en-US", {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        })
  return [
    {
      label: "Citizens",
      note: `Average age ${age}`,
      value: population.toLocaleString("en-US"),
    },
    { label: "Children (0–17)", value: band(citizens?.children, population) },
    { label: "Infants (0–5)", value: band(citizens?.infants, population), detail: true },
    { label: "Kids (6–12)", value: band(citizens?.kids, population), detail: true },
    { label: "Teens (13–17)", value: band(citizens?.teens, population), detail: true },
    { label: "Adults (18–64)", value: band(citizens?.adults, population) },
    { label: "Youth (18–26)", value: band(citizens?.youth, population), detail: true },
    { label: "Young adults (27–40)", value: band(citizens?.youngAdults, population), detail: true },
    { label: "Mature adults (41–64)", value: band(citizens?.matureAdults, population), detail: true },
    { label: "Elderly (65+)", value: band(citizens?.elderly, population) },
    {
      label: "Homeless families",
      note: "Couples who do not own a house.",
      value: countOf(homelessFamilies),
    },
    {
      label: "Homeless single adults",
      note: "Unmarried people 18 and older with no house of their own. Students are not counted.",
      value: countOf(homelessSingles),
    },
    { label: "Average vigor", value: score(citizens?.averageVigor) },
    { label: "Average intellect", value: score(citizens?.averageIntellect) },
    { label: "Average willpower", value: score(citizens?.averageWillpower) },
    { label: "Foreign workers", value: BLANK },
    { label: "Foreign visitors", value: BLANK },
    {
      label: "Last year's fertility rate",
      note: "Children per woman at those rates.",
      value: lastRate === null ? BLANK : score(lastRate),
    },
    {
      label: "Last year's births",
      value: lastBirths === null ? BLANK : lastBirths.toLocaleString("en-US"),
    },
    {
      label: "Last year's deaths",
      value: lastDeaths === null ? BLANK : lastDeaths.toLocaleString("en-US"),
    },
    { label: "Last year's emigrants", value: BLANK },
    { label: "Last year's immigrants", value: BLANK },
  ]
}

function economyRows(economy: EconomyCensus | null, living: number | null, classes: ClassCensus | null): Row[] {
  return [
    { label: "Total Household Wealth", value: money(economy?.total ?? null, true) },
    {
      label: "Avg. Family Wealth",
      note: "A living couple and their children under 18.",
      value: money(economy?.familyAverage ?? null),
    },
    { label: "Median", value: money(economy?.familyMedian ?? null), detail: true },
    {
      label: "Avg. Single Wealth",
      note: "People 18 and older with no living spouse.",
      value: money(economy?.singleAverage ?? null),
    },
    { label: "Median", value: money(economy?.singleMedian ?? null), detail: true },
    {
      label: "Avg. Income",
      note: "Household income minus business expenses.",
      value: money(classes?.incomeAverage ?? null),
    },
    { label: "Median", value: money(classes?.incomeMedian ?? null), detail: true },
    { label: "Unemployed", value: economy ? economy.unemployed.toLocaleString("en-US") : BLANK },
    {
      label: "Unemployment rate",
      note: "Share of people 18 and older who are not students.",
      value: unemployment(economy),
    },
    {
      label: "Cost of living",
      note: "Food, working-class clothing and shoes, a year of fuel, and two urban tiles.",
      value: money(living, true),
    },
  ]
}

function countOf(value: number | null): string {
  return value === null ? BLANK : value.toLocaleString("en-US")
}

function unemployment(economy: EconomyCensus | null): string {
  if (economy === null || economy.unemploymentRate === null) return BLANK
  return (
    (economy.unemploymentRate * 100).toLocaleString("en-US", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }) + "%"
  )
}

function money(value: number | null, whole = false): string {
  if (value === null) return BLANK
  const digits = whole || Number.isInteger(value) ? 0 : 1
  return (
    "$" +
    value.toLocaleString("en-US", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })
  )
}

function educationRows(schooling: EducationCensus | null): Row[] {
  const primary = schooling?.primaryStudents ?? 0
  const secondary = schooling?.secondaryStudents ?? 0
  const enrolled = primary + secondary
  return [
    { label: "Students enrolled", value: enrolled.toLocaleString("en-US") },
    { label: "Primary", value: primary.toLocaleString("en-US"), detail: true },
    { label: "Secondary", value: secondary.toLocaleString("en-US"), detail: true },
    {
      label: "Adult literacy",
      note: "Share of people 18 and older with at least basic schooling.",
      value: literacy(schooling),
    },
    {
      label: "Adults with at least secondary",
      value: band(schooling?.secondaryAdults, schooling?.adults ?? 0),
    },
  ]
}

function literacy(schooling: EducationCensus | null): string {
  if (schooling === null || schooling.adults <= 0) return BLANK
  const share = (schooling.literateAdults / schooling.adults) * 100
  return share.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%"
}

function score(value: number | undefined): string {
  if (value === undefined) return BLANK
  return value.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

function band(count: number | undefined, total: number): string {
  if (count === undefined || total <= 0) return BLANK
  const share = (count / total) * 100
  const percent = share.toLocaleString("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })
  return `${count.toLocaleString("en-US")} (${percent}%)`
}

function treasuryMoney(amount: number | null): string {
  if (amount === null) return BLANK
  return `$${amount.toLocaleString("en-US")}`
}

function treasuryRows(cash: string, ongoingExpenses: number | null, capitalExpenses: number | null, capitalIncome: number | null): Row[] {
  return [
    { label: "Cash", value: cash },
    {
      label: "Ongoing expenses",
      note: "Last year. Salaries.",
      value: treasuryMoney(ongoingExpenses),
    },
    {
      label: "Capital expenses",
      note: "Last year. Purchases of resources.",
      value: treasuryMoney(capitalExpenses),
    },
    { label: "Tax income", note: "Last year.", value: BLANK },
    {
      label: "Capital income",
      note: "Last year. Sales of land and resources, and school and grammar school fees.",
      value: treasuryMoney(capitalIncome),
    },
    { label: "Debt", value: BLANK },
    { label: "Interest rate", value: BLANK },
  ]
}

function demandStatRows(profit: string, firms: string, saturation: string | null = null): Row[] {
  return [
    { label: "Avg. Profit", value: profit },
    { label: "No. Firms", value: firms },
    ...(saturation === null ? [] : [{ label: "Market Saturation", value: saturation }]),
  ]
}

function DemandPanel({ groups, onClose }: { groups: DemandGroup[]; onClose: () => void }) {
  const [tab, setTab] = useState("overview")
  return (
    <Card className="w-full shadow-md">
      <CardHeader>
        <CardTitle>Demand</CardTitle>
        <CardAction>
          <Button type="button" variant="outline" size="sm" aria-label="Close" onClick={onClose}>
            X
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (typeof value === "string") setTab(value)
          }}
        >
          <TabsList className="h-auto w-full flex-wrap justify-start">
            <TabsTrigger value="overview" className="px-1.5 text-xs">Overview</TabsTrigger>
            <TabsTrigger value="sectors" className="px-1.5 text-xs">Sectors</TabsTrigger>
          </TabsList>
          <TabsContent value="overview">
            {groups.map((group) => (
              <section key={group.name} className="mt-4 rounded-md border p-3 first:mt-0">
                <h3 className="text-sm font-medium">{group.name}</h3>
                <div className="mt-2">
                  <RowList rows={demandStatRows(group.profit, group.firms)} />
                </div>
              </section>
            ))}
          </TabsContent>
          <TabsContent value="sectors">
            {groups.map((group) => (
              <section key={group.name} className="mt-4 rounded-md border p-3 first:mt-0">
                <h3 className="text-sm font-medium">{group.name}</h3>
                {group.rows.map((sector) => (
                  <div key={sector.name} className="mt-4">
                    <h4 className="text-sm font-medium">{sector.name}</h4>
                    <div className="mt-2">
                      <RowList rows={demandStatRows(sector.profit, sector.firms, sector.saturation)} />
                    </div>
                  </div>
                ))}
              </section>
            ))}
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  )
}

const RESOURCE_GROUPS: { name: string; goods: readonly string[] }[] = [
  { name: "Produce", goods: ["Grain", "Vegetables", "Fruit", "Meat", "Fish", "Dairy", "Livestock"] },
  { name: "Raw Materials", goods: ["Raw Fiber", "Hides", "Wax", "Lime", "Wood", "Coal", "Salt"] },
  { name: "Processed Foods", goods: ["Dried fruit", "Spices", "Cheese", "Beer", "Cured fish", "Cured meat"] },
  { name: "Manufactured Goods", goods: ["Lumber", "Barrels", "Leather", "Spun Thread", "Textiles", "Clothing", "Shoes", "Iron rods", "Iron parts", "Iron tools", "Wagon parts"] },
]

function TradePanel({ trade, onClose }: { trade: TradeView; onClose: () => void }) {
  const [tab, setTab] = useState("town")
  const townRows: Row[] = [
    { label: "Exports this month", note: "Tons, and the dollars the town was paid.", value: trade.outMonth },
    { label: "Imports this month", note: "Tons, and the dollars the town paid.", value: trade.inMonth },
    { label: "Exports, last twelve", note: "The months on record, including this one.", value: trade.outYear },
    { label: "Imports, last twelve", note: "The months on record, including this one.", value: trade.inYear },
  ]
  return (
    <Card className="w-full shadow-md">
      <CardHeader>
        <CardTitle>Trade</CardTitle>
        <CardAction>
          <Button type="button" variant="outline" size="sm" aria-label="Close" onClick={onClose}>
            X
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (typeof value === "string") setTab(value)
          }}
        >
          <TabsList className="h-auto w-full flex-wrap justify-start">
            <TabsTrigger value="town" className="px-1.5 text-xs">Town</TabsTrigger>
            {trade.partners.map((partner) => (
              <TabsTrigger key={partner.id} value={partner.id} className="px-1.5 text-xs">
                {partner.title}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="town">
            <RowList rows={townRows} />
            {trade.note ? <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{trade.note}</p> : null}
            {trade.goods.map((good) => (
              <section key={good.label} className="mt-4">
                <h3 className="text-sm font-medium">{good.label}</h3>
                <div className="mt-2">
                  <RowList
                    rows={[
                      { label: "Out, this month", value: good.outMonth, detail: true },
                      { label: "In, this month", value: good.inMonth, detail: true },
                      { label: "Out, last twelve", value: good.outYear, detail: true },
                      { label: "In, last twelve", value: good.inYear, detail: true },
                    ]}
                  />
                </div>
              </section>
            ))}
          </TabsContent>
          {trade.partners.map((partner) => (
            <TabsContent key={partner.id} value={partner.id}>
              <p className="text-xs leading-relaxed text-muted-foreground">{partner.note} The price includes this month's tons. Out and in are this month, then the last twelve.</p>
              {partner.groups.map((group) => (
                <section key={group.name} className="mt-4">
                  <h3 className="text-sm font-medium">{group.name}</h3>
                  {group.goods.map((good) => (
                    <div key={good.label} className="mt-3">
                      <h4 className="text-sm">{good.label}</h4>
                      <div className="mt-1">
                        <RowList
                          rows={[
                            { label: "Base", value: good.base, detail: true },
                            { label: "Price", value: good.price, detail: true },
                            { label: "Buys", value: good.appetite, detail: true },
                            { label: "Sells", value: good.selling, detail: true },
                            { label: "Elasticity", value: good.elasticity, detail: true },
                            { label: "Out", value: good.out, detail: true },
                            { label: "In", value: good.inn, detail: true },
                          ]}
                        />
                      </div>
                    </div>
                  ))}
                </section>
              ))}
            </TabsContent>
          ))}
        </Tabs>
      </CardContent>
    </Card>
  )
}

function EconomyPanel({
  rows,
  prices,
  classes,
  onClose,
}: {
  rows: Row[]
  prices: { label: string; value: string; note?: string; sub?: string }[]
  classes: ClassCensus | null
  onClose: () => void
}) {
  const [tab, setTab] = useState("overview")
  const resources: Row[] = prices.map((row) => ({ label: row.label, value: row.value, note: row.note, sub: row.sub }))
  return (
    <Card className="w-full shadow-md">
      <CardHeader>
        <CardTitle>Economy</CardTitle>
        <CardAction>
          <Button type="button" variant="outline" size="sm" aria-label="Close" onClick={onClose}>
            X
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (typeof value === "string") setTab(value)
          }}
        >
          <TabsList className="h-auto w-full flex-wrap justify-start">
            <TabsTrigger value="overview" className="px-1.5 text-xs">Overview</TabsTrigger>
            <TabsTrigger value="resources" className="px-1.5 text-xs">Resources</TabsTrigger>
            <TabsTrigger value="classes" className="px-1.5 text-xs">Classes</TabsTrigger>
          </TabsList>
          <TabsContent value="overview">
            <RowList rows={rows} />
          </TabsContent>
          <TabsContent value="resources">
            {RESOURCE_GROUPS.map((group) => {
              const lines = group.goods.flatMap((label) => resources.filter((row) => row.label === label))
              if (lines.length === 0) return null
              return (
                <section key={group.name} className="mt-4 rounded-md border p-3 first:mt-0">
                  <h3 className="text-sm font-medium">{group.name}</h3>
                  <div className="mt-2">
                    <RowList rows={lines} />
                  </div>
                </section>
              )
            })}
          </TabsContent>
          <TabsContent value="classes">
            <RowList rows={classRows(classes)} />
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              Each household pays the full cost once. Every other person adds food, clothing, and shoes at three quarters of the adult rate. A higher band wins when income or wealth reaches it. Savings alone can hold the working class.
            </p>
            <h3 className="mt-5 text-sm font-medium">Income Percentiles</h3>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Median Personal Income and 1/30th of Wealth</p>
            <div className="mt-3">
              <RowList rows={percentileRows(classes)} />
            </div>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  )
}

function classRows(classes: ClassCensus | null): Row[] {
  const total = classes?.units ?? 0
  return [
    { label: "Poor", note: "Income and wealth are both below the household cost.", value: band(classes?.poor, total) },
    { label: "Working class", note: "Income or wealth covers the household cost.", value: band(classes?.working, total) },
    { label: "Middle class", note: "Income is at least half again the cost, or wealth is at least 5 times.", value: band(classes?.middle, total) },
    { label: "Upper-middle class", note: "Income is over 3 times the cost, or wealth is at least 15 times.", value: band(classes?.upper, total) },
    { label: "Wealthy", note: "Income is over 20 times the cost, or wealth is over 100 times.", value: band(classes?.wealthy, total) },
  ]
}

const PERCENTILE_LABELS = ["Bottom 2%", "3–20%", "21–50%", "51–79%", "80–98%", "Top 2%"]

function percentileRows(classes: ClassCensus | null): Row[] {
  return PERCENTILE_LABELS.map((label, index) => ({
    label,
    value: money(classes?.incomeBands?.[index] ?? null, true),
  }))
}

function TreasuryPanel({
  rows,
  land,
  onLand,
  onClose,
}: {
  rows: Row[]
  land: LandSchedule
  onLand: (type: LandType, patch: Partial<LandRate>) => void
  onClose: () => void
}) {
  const [tab, setTab] = useState("overview")
  return (
    <Card className="w-full shadow-md">
      <CardHeader>
        <CardTitle>Treasury</CardTitle>
        <CardAction>
          <Button type="button" variant="outline" size="sm" aria-label="Close" onClick={onClose}>
            X
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (typeof value === "string") setTab(value)
          }}
        >
          <TabsList className="h-auto w-full flex-wrap justify-start">
            <TabsTrigger value="overview" className="px-1.5 text-xs">Overview</TabsTrigger>
            <TabsTrigger value="taxation" className="px-1.5 text-xs">Taxation</TabsTrigger>
            <TabsTrigger value="land" className="px-1.5 text-xs">Land</TabsTrigger>
            <TabsTrigger value="expenses" className="px-1.5 text-xs">Expenses</TabsTrigger>
          </TabsList>
          <TabsContent value="overview">
            <RowList rows={rows} />
          </TabsContent>
          <TabsContent value="taxation">
            <RowList rows={rows.filter((row) => row.label === "Tax income")} />
          </TabsContent>
          <TabsContent value="expenses">
            <RowList rows={rows.filter((row) => row.label.endsWith("expenses"))} />
          </TabsContent>
          <TabsContent value="land">
            <LandTable land={land} onLand={onLand} />
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  )
}

function LandTable({
  land,
  onLand,
}: {
  land: LandSchedule
  onLand: (type: LandType, patch: Partial<LandRate>) => void
}) {
  return (
    <div className="grid gap-3">
      {LAND_TYPES.map((type) => {
        const rate = land[type]
        return (
          <div key={type} className="grid gap-1">
            <div className="text-sm font-medium">{LAND_LABEL[type]}</div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="sm"
                variant={rate.tenure === "sale" ? "secondary" : "outline"}
                aria-pressed={rate.tenure === "sale"}
                onClick={() => onLand(type, { tenure: "sale" })}
              >
                Sell
              </Button>
              <Button
                type="button"
                size="sm"
                variant={rate.tenure === "lease" ? "secondary" : "outline"}
                aria-pressed={rate.tenure === "lease"}
                onClick={() => onLand(type, { tenure: "lease" })}
              >
                Lease
              </Button>
              <Input
                type="number"
                min={0}
                step={1}
                aria-label={`${LAND_LABEL[type]} dollars per tile`}
                className="h-7 w-20 tabular-nums"
                value={rate.price}
                onChange={(event) => {
                  const next = Math.floor(Number(event.target.value))
                  onLand(type, { price: Number.isFinite(next) ? Math.max(0, next) : 0 })
                }}
              />
            </div>
          </div>
        )
      })}
      <p className="text-xs leading-relaxed text-muted-foreground">
        Dollars per tile. A farmstead follows the farmland switch. A tile set the other way converts at 20 to 1.
        Businesses use urban land.
      </p>
    </div>
  )
}

function RowList({ rows }: { rows: Row[] }) {
  return (
    <dl className="grid gap-2.5 text-sm">
      {rows.map((row, index) => (
        <div
          key={`${row.label}-${index}`}
          className={cn(
            "grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3",
            row.detail && "text-xs text-muted-foreground",
          )}
        >
          <dt className={row.detail ? "pl-3" : undefined}>
            <div>{row.label}</div>
            {row.note ? <div className="text-xs leading-snug text-muted-foreground">{row.note}</div> : null}
          </dt>
          <dd className="text-right tabular-nums">
            <div className={cn(!row.detail && "font-medium")}>{row.value}</div>
            {row.sub ? <div className="text-xs text-muted-foreground">{row.sub}</div> : null}
          </dd>
        </div>
      ))}
    </dl>
  )
}

const WAGE_GRADES: { id: keyof PublicWages; label: string; note?: string }[] = [
  { id: "e1", label: "E1", note: "Laborer" },
  { id: "e2", label: "E2" },
  { id: "e3", label: "E3" },
]

function GovernmentPanel({
  wages,
  onWage,
  offices,
  structures,
  living,
  median,
  onClose,
}: {
  wages: PublicWages
  onWage: (grade: keyof PublicWages, amount: number) => void
  offices: readonly OfficeCrew[]
  structures: readonly Structure[]
  living: number | null
  median: number | null
  onClose: () => void
}) {
  const [tab, setTab] = useState("employees")
  const sites = structures.filter((structure) => structure.kind === "construction-office" && !structure.removing)
  return (
    <Card className="w-full shadow-md">
      <CardHeader>
        <CardTitle>Government</CardTitle>
        <CardAction>
          <Button type="button" variant="outline" size="sm" aria-label="Close" onClick={onClose}>
            X
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (typeof value === "string") setTab(value)
          }}
        >
          <TabsList className="h-auto w-full flex-wrap justify-start">
            <TabsTrigger value="employees" className="px-1.5 text-xs">Public Employees</TabsTrigger>
            <TabsTrigger value="construction" className="px-1.5 text-xs">Construction</TabsTrigger>
          </TabsList>
          <TabsContent value="employees">
            <div className="grid gap-3">
              {WAGE_GRADES.map((grade) => (
                <label key={grade.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2 text-sm">
                  <span>
                    {grade.label}
                    {grade.note ? <span className="block text-xs text-muted-foreground">{grade.note}</span> : null}
                  </span>
                  <Input
                    type="number"
                    min={0}
                    step={1}
                    aria-label={`${grade.label} yearly wage`}
                    value={wages[grade.id]}
                    onChange={(event) => onWage(grade.id, Math.max(0, Math.floor(Number(event.target.value) || 0)))}
                  />
                </label>
              ))}
            </div>
            <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
              Cost of living {money(living, true)}. Median income {money(median)}.
            </p>
          </TabsContent>
          <TabsContent value="construction">
            {sites.length === 0 ? (
              <p className="text-sm text-muted-foreground">No construction offices.</p>
            ) : (
              <ul className="grid gap-3 text-sm">
                {sites.map((structure) => {
                  const office = offices.find((item) => item.structureId === structure.id)
                  const target = office?.target ?? 0
                  const crew = office?.crew.length ?? 0
                  const leaving = Math.max(0, crew - target)
                  return (
                    <li key={structure.id}>
                      <div className="font-medium">{structure.pending ? "Planned office" : `Office ${structure.id}`}</div>
                      <div className="text-xs text-muted-foreground">
                        {crew} of {target} laborers
                        {leaving > 0 ? `. ${leaving} leave in January` : ""}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  )
}
