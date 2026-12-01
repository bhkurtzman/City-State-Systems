import { coverClear, type Structure } from "@/lib/buildings"
import type { Hire } from "@/lib/construction"
import type { PropertyLine } from "@/lib/land"
import { householdHeads, noteOperatingIncome, OCCUPATION, Sex, type HouseholdHome, type People, type SchoolSession } from "@/lib/people"
import { formatTons, GOOD_LABEL, type Good } from "@/lib/produce"

/** Man-hours to raise a grammar school. The treasury buys the materials. */
export const GRAMMAR_HOURS = 700
export const GRAMMAR_SEATS = 30
/** Quality of a year when a headmaster is employed that June. */
export const GRAMMAR_QUALITY = 50
/** Quality of a year when the headmaster's seat is empty. */
export const GRAMMAR_EMPTY_QUALITY = 0
/** Calendar month 8. Boys are enrolled for the year that ends the following June. */
export const GRAMMAR_ENROLL_MONTH = 8
const DECEMBER = 11
const HIRE_MIN_AGE = 21
const HIRE_MAX_AGE = 65
const BOY_MIN_AGE = 13
const BOY_MAX_AGE = 17
/** July, August, and September. A 17-year-old born in one of these has not sat the exam yet. */
const EXAM_STILL_AHEAD = new Set([6, 7, 8])

const BUILD: readonly { good: Good; hundredths: number }[] = [
  { good: "lumber", hundredths: 1600 },
  { good: "steel-parts", hundredths: 10 },
]

export type GrammarSchool = {
  structureId: number
  /** Dollars per boy per year. */
  tuition: number
  headmaster: Hire | null
  /** Boys enrolled for the September–June year. */
  students: number[]
  spent: number
  needs: { good: Good; hundredths: number }[]
  officeId: number | null
  clearHours: number
  clearWood: number
  cleared: boolean
}

export function emptyGrammars(): GrammarSchool[] {
  return []
}

export function grammarGoal(school: GrammarSchool): number {
  return GRAMMAR_HOURS + (school.clearHours ?? 0)
}

export function isGrammarOpen(school: GrammarSchool): boolean {
  return school.spent >= grammarGoal(school) && school.needs.every((need) => need.hundredths <= 0)
}

export function headmasterIds(schools: readonly GrammarSchool[]): Set<number> {
  const ids = new Set<number>()
  for (const school of schools) if (school.headmaster && isGrammarOpen(school)) ids.add(school.headmaster.id)
  return ids
}

/** Seats for the June credit. An open school teaches whether or not a headmaster was hired. */
export function grammarSession(schools: readonly GrammarSchool[], people: People): SchoolSession {
  const secondary: { student: number; quality: number }[] = []
  for (const school of schools) {
    if (!isGrammarOpen(school)) continue
    const quality = school.headmaster ? GRAMMAR_QUALITY : GRAMMAR_EMPTY_QUALITY
    for (const student of livingStudents(school, people)) secondary.push({ student, quality })
  }
  return { primary: [], secondary }
}

export function setGrammarTuition(schools: readonly GrammarSchool[], structureId: number, tuition: number): GrammarSchool[] {
  const next = Math.max(0, Math.floor(tuition))
  return schools.map((school) => (school.structureId === structureId ? { ...copySchool(school), tuition: next } : school))
}

/** January purge. Student and headmaster ids move with the people table. */
export function remapGrammars(schools: readonly GrammarSchool[], idMap: Int32Array | null, people: People): GrammarSchool[] {
  if (!idMap) return schools.map(copySchool)
  return schools.map((school) => {
    const copy = copySchool(school)
    const headmaster = remapHire(copy.headmaster, idMap)
    copy.headmaster = headmaster && headmaster.id < people.alive.length && people.alive[headmaster.id] !== 0 ? headmaster : null
    copy.students = copy.students.flatMap((id) => {
      const moved = remapId(id, idMap)
      return moved >= 0 && moved < people.alive.length && people.alive[moved] !== 0 ? [moved] : []
    })
    return copy
  })
}

/** Keep a record for every grammar school that is already in place. */
export function trackGrammars(schools: readonly GrammarSchool[], structures: readonly Structure[], feature: Uint8Array): GrammarSchool[] {
  const standing = new Map(
    structures.filter((structure) => structure.kind === "grammar-school" && !structure.pending && !structure.removing).map((structure) => [structure.id, structure]),
  )
  const next = schools.filter((school) => standing.has(school.structureId)).map(copySchool)
  for (const [id, structure] of standing) {
    if (next.some((school) => school.structureId === id)) continue
    const cover = coverClear(feature, structure.tiles)
    next.push({
      structureId: id,
      tuition: 0,
      headmaster: null,
      students: [],
      spent: 0,
      needs: BUILD.map((item) => ({ ...item })),
      officeId: null,
      clearHours: cover.hours,
      clearWood: cover.wood,
      cleared: cover.hours === 0,
    })
  }
  next.sort((a, b) => a.structureId - b.structureId)
  return next
}

export function grammarOrders(schools: readonly GrammarSchool[]): { structureId: number; buyer: number; good: Good; hundredths: number }[] {
  const orders: { structureId: number; buyer: number; good: Good; hundredths: number }[] = []
  for (const school of schools) {
    if (isGrammarOpen(school)) continue
    for (const need of school.needs) {
      if (need.hundredths > 0) orders.push({ structureId: school.structureId, buyer: -1, good: need.good, hundredths: need.hundredths })
    }
  }
  return orders
}

export function applyGrammarBought(
  schools: readonly GrammarSchool[],
  bought: readonly { structureId: number; good: Good; taken: number }[],
): GrammarSchool[] {
  if (bought.length === 0) return schools.map(copySchool)
  return schools.map((school) => {
    const mine = bought.filter((item) => item.structureId === school.structureId && item.taken > 0)
    if (mine.length === 0) return school
    return {
      ...copySchool(school),
      needs: school.needs.map((need) => {
        const taken = mine.filter((item) => item.good === need.good).reduce((sum, item) => sum + item.taken, 0)
        return taken > 0 ? { ...need, hundredths: Math.max(0, need.hundredths - taken) } : need
      }),
    }
  })
}

export function grammarLines(structure: Structure, school: GrammarSchool | null, people: People | null): PropertyLine[] {
  if (structure.kind !== "grammar-school") return []
  if (!school || isGrammarOpen(school)) {
    if (school && isGrammarOpen(school)) {
      const headmaster = school.headmaster ? "Hired" : "None"
      const boys = people ? livingStudents(school, people).length : school.students.length
      return [
        { label: "Headmaster", value: headmaster },
        { label: "Students", value: `${boys} of ${GRAMMAR_SEATS}` },
        { label: "Tuition", value: `${money(school.tuition)} a boy each September` },
      ]
    }
    const bill = BUILD.map((item) => `${formatTons(item.hundredths)} ${GOOD_LABEL[item.good].toLowerCase()}`).join(", ")
    return [{ label: "Build", value: `${GRAMMAR_HOURS.toLocaleString("en-US")} man-hours, ${bill}. The treasury pays.` }]
  }
  const left = Math.max(0, grammarGoal(school) - school.spent)
  const waiting = school.needs.filter((need) => need.hundredths > 0)
  const lines: PropertyLine[] = [
    { label: "Construction", value: left > 0 ? `${left.toLocaleString("en-US")} man-hours left` : "Waiting on materials" },
    { label: "Materials", value: waiting.length > 0 ? waiting.map((need) => `${formatTons(need.hundredths)} ${GOOD_LABEL[need.good].toLowerCase()}`).join(", ") : "Bought" },
    { label: "Office", value: school.officeId === null ? "None" : `Office ${school.officeId}` },
    { label: "Tuition", value: `${money(school.tuition)} a boy each September` },
  ]
  if (!school.cleared && school.clearWood > 0) lines.push({ label: "Clearing", value: `${formatTons(school.clearWood)} wood into the office pantry` })
  return lines
}

/**
 * September. A boy already enrolled keeps his seat when the household can pay
 * and still keep this year's supplies. Open seats then go to the wealthiest
 * household, and the lowest boy id breaks a tie. Each grammar school fills
 * before the next. A boy sits in only one. A 17-year-old who has already sat
 * the exam is left out.
 */
export function enrollGrammars(
  schools: readonly GrammarSchool[],
  people: People,
  structures: readonly Structure[],
  homes: readonly HouseholdHome[],
  keep: (head: number) => number,
): { schools: GrammarSchool[]; people: People; paid: number } {
  const wealth = new Int32Array(people.wealth)
  const headOf = householdHeads(people, homes)
  const reserve = new Map<number, number>()
  const costOf = (head: number) => {
    const saved = reserve.get(head)
    if (saved !== undefined) return saved
    const bill = Math.max(0, Math.floor(keep(head)))
    reserve.set(head, bill)
    return bill
  }
  const canPay = (boy: number, tuition: number) => {
    const head = headOf[boy] ?? -1
    if (head < 0 || head >= wealth.length) return false
    return wealth[head] >= tuition + costOf(head)
  }
  const charge = (boy: number, tuition: number) => {
    const head = headOf[boy]
    wealth[head] -= tuition
  }
  const seated = new Set<number>()
  let paid = 0
  const next = schools.map(copySchool).sort((a, b) => a.structureId - b.structureId)
  const standing = new Set(structures.filter((structure) => structure.kind === "grammar-school" && !structure.pending && !structure.removing).map((structure) => structure.id))
  for (const school of next) {
    if (!standing.has(school.structureId) || !isGrammarOpen(school)) {
      school.students = []
      continue
    }
    const kept: number[] = []
    for (const boy of [...school.students].sort((a, b) => a - b)) {
      if (seated.has(boy) || !eligible(people, boy) || !canPay(boy, school.tuition)) continue
      charge(boy, school.tuition)
      paid += school.tuition
      seated.add(boy)
      kept.push(boy)
    }
    school.students = kept
  }
  const candidates: number[] = []
  for (let id = 0; id < people.age.length; id++) {
    if (seated.has(id) || !eligible(people, id)) continue
    candidates.push(id)
  }
  for (const school of next) {
    if (!standing.has(school.structureId) || !isGrammarOpen(school)) continue
    while (school.students.length < GRAMMAR_SEATS) {
      let best = -1
      let bestWealth = -1
      for (const boy of candidates) {
        if (seated.has(boy) || !canPay(boy, school.tuition)) continue
        const head = headOf[boy]
        const purse = wealth[head] ?? 0
        if (best < 0 || purse > bestWealth || (purse === bestWealth && boy < best)) {
          best = boy
          bestWealth = purse
        }
      }
      if (best < 0) break
      charge(best, school.tuition)
      paid += school.tuition
      seated.add(best)
      school.students.push(best)
    }
    school.students.sort((a, b) => a - b)
  }
  return { schools: next, people: { ...people, wealth }, paid }
}

/**
 * Drop a headmaster who died, retired, or took a household job. Fill an open
 * grammar school from unemployed men aged 21–65 with education 2 or higher,
 * lowest id first. Someone already hired may stay past 65. In December the
 * treasury pays the E3 wage.
 */
export function staffGrammars(
  people: People,
  schools: readonly GrammarSchool[],
  structures: readonly Structure[],
  month: number,
  year: number,
  wage: number,
): { people: People; schools: GrammarSchool[]; paid: number } {
  const standing = new Set(structures.filter((structure) => structure.kind === "grammar-school" && !structure.pending && !structure.removing).map((structure) => structure.id))
  const taken = new Set<number>()
  const next = schools.filter((school) => standing.has(school.structureId)).map(copySchool).sort((a, b) => a.structureId - b.structureId)
  for (const school of next) {
    const headmaster = school.headmaster
    school.headmaster = null
    school.students = school.students.filter((id) => id < people.alive.length && people.alive[id] !== 0)
    if (!headmaster || !keepsJob(people, headmaster.id) || taken.has(headmaster.id)) continue
    taken.add(headmaster.id)
    school.headmaster = headmaster
  }
  for (const school of next) {
    if (!isGrammarOpen(school) || school.headmaster) continue
    const id = seekHeadmaster(people, taken)
    if (id < 0) continue
    taken.add(id)
    school.headmaster = { id, year, month }
  }
  const wealth = new Int32Array(people.wealth)
  const income = new Int32Array(people.income ?? people.age.length)
  const incomeLog = new Int32Array(people.incomeLog ?? people.age.length * 12)
  let paid = 0
  if (month === DECEMBER) {
    const yearly = Math.max(0, Math.floor(wage))
    for (const school of next) {
      if (!isGrammarOpen(school) || !school.headmaster) continue
      const id = school.headmaster.id
      if (id < 0 || id >= wealth.length) continue
      wealth[id] += yearly
      noteOperatingIncome(income, incomeLog, id, yearly, month)
      paid += yearly
    }
  }
  return { people: { ...people, wealth, income, incomeLog }, schools: next, paid }
}

function eligible(people: People, id: number): boolean {
  if (id < 0 || id >= people.age.length || people.alive[id] === 0) return false
  if (people.sex[id] !== Sex.Male) return false
  if (people.age[id] < BOY_MIN_AGE || people.age[id] > BOY_MAX_AGE) return false
  if ((people.education[id] ?? 0) !== 1) return false
  if ((people.retired?.[id] ?? 0) !== 0) return false
  if (people.age[id] === 17 && !EXAM_STILL_AHEAD.has(people.birthMonth[id] ?? 0)) return false
  return true
}

function livingStudents(school: GrammarSchool, people: People): number[] {
  return school.students.filter((id) => id >= 0 && id < people.alive.length && people.alive[id] !== 0)
}

function keepsJob(people: People, id: number): boolean {
  if (id < 0 || id >= people.alive.length || people.alive[id] === 0) return false
  if (people.sex[id] !== Sex.Male) return false
  if ((people.retired?.[id] ?? 0) !== 0) return false
  if ((people.education[id] ?? 0) < 2) return false
  const job = people.occupation?.[id] ?? OCCUPATION.unemployed
  return job === OCCUPATION.unemployed || job === OCCUPATION.headmaster
}

function seekHeadmaster(people: People, taken: ReadonlySet<number>): number {
  for (let id = 0; id < people.age.length; id++) {
    if (taken.has(id) || people.alive[id] === 0) continue
    if (people.sex[id] !== Sex.Male) continue
    if ((people.education[id] ?? 0) < 2) continue
    if (people.age[id] < HIRE_MIN_AGE || people.age[id] > HIRE_MAX_AGE) continue
    if ((people.retired?.[id] ?? 0) !== 0) continue
    if ((people.occupation?.[id] ?? OCCUPATION.unemployed) !== OCCUPATION.unemployed) continue
    return id
  }
  return -1
}

function remapId(id: number, idMap: Int32Array | null): number {
  if (!idMap) return id
  return id >= 0 && id < idMap.length ? idMap[id] : -1
}

function remapHire(hire: Hire | null, idMap: Int32Array | null): Hire | null {
  if (!hire) return null
  const id = remapId(hire.id, idMap)
  if (id < 0) return null
  return { ...hire, id }
}

function copySchool(school: GrammarSchool): GrammarSchool {
  const clearHours = school.clearHours ?? 0
  return {
    ...school,
    headmaster: school.headmaster ? { ...school.headmaster } : null,
    students: [...school.students],
    needs: school.needs.map((need) => ({ ...need })),
    clearHours,
    clearWood: school.clearWood ?? 0,
    cleared: school.cleared ?? clearHours === 0,
  }
}

function money(dollars: number): string {
  return `$${Math.round(dollars).toLocaleString("en-US")}`
}
