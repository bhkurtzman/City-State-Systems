import { PRESETS, deriveClimate } from "../src/lib/climate"
import { generateDetailed, generateWorld } from "../src/lib/generate"
import { Bedrock, Feature, Resource, Terrain, type GenerateRequest, type MapSize, type World } from "../src/lib/types"

const failures: string[] = []

function check(condition: boolean, message: string) {
  if (!condition) failures.push(message)
}

function request(id: string, size: MapSize = 512, coast: GenerateRequest["coast"] = "none"): GenerateRequest {
  const preset = PRESETS.find((item) => item.id === id)
  if (!preset) throw new Error(`Missing preset ${id}`)
  return {
    seed: "cistern-4",
    size,
    relief: 48,
    coast,
    latitude: preset.latitude,
    months: preset.months,
  }
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

function sameWorld(a: World, b: World): boolean {
  return (
    sameBytes(a.terrain, b.terrain) &&
    sameBytes(a.bedrock, b.bedrock) &&
    sameBytes(a.feature, b.feature) &&
    sameBytes(a.fertility, b.fertility) &&
    sameBytes(a.soilGain, b.soilGain) &&
    sameBytes(a.groundwater, b.groundwater) &&
    sameBytes(a.resourceType, b.resourceType) &&
    sameBytes(a.resourceAmount, b.resourceAmount)
  )
}

function freshDistance(terrain: Uint8Array, width: number): Int16Array {
  const count = terrain.length
  const dist = new Int16Array(count).fill(999)
  let current: number[] = []
  for (let i = 0; i < count; i++) {
    if (terrain[i] === Terrain.Fresh) {
      dist[i] = 0
      current.push(i)
    }
  }
  const dx = [1, -1, 0, 0, 1, 1, -1, -1]
  const dy = [0, 0, 1, -1, 1, -1, 1, -1]
  while (current.length) {
    const next: number[] = []
    for (const index of current) {
      const x = index % width
      const y = (index / width) | 0
      const step = dist[index] + 1
      if (step > 4) continue
      for (let k = 0; k < 8; k++) {
        const nx = x + dx[k]
        const ny = y + dy[k]
        if (nx < 0 || ny < 0 || nx >= width || ny >= width) continue
        const neighbor = ny * width + nx
        if (dist[neighbor] <= step) continue
        dist[neighbor] = step
        next.push(neighbor)
      }
    }
    current = next
  }
  return dist
}

function hostOk(ore: number, rock: number): boolean {
  if (ore === Resource.None) return true
  if (ore === Resource.Iron) return rock === Bedrock.Basalt || rock === Bedrock.Schist
  if (ore === Resource.Coal) return rock === Bedrock.Shale || rock === Bedrock.Sandstone
  if (ore === Resource.Copper) {
    return (
      rock === Bedrock.Granite ||
      rock === Bedrock.Schist ||
      rock === Bedrock.Shale ||
      rock === Bedrock.Sandstone ||
      rock === Bedrock.Limestone
    )
  }
  if (ore === Resource.Bauxite) return rock === Bedrock.Basalt
  if (ore === Resource.Oil) return rock === Bedrock.Sandstone || rock === Bedrock.Limestone
  if (ore === Resource.Gold) return rock === Bedrock.Granite || rock === Bedrock.Schist
  if (ore === Resource.RareEarth) return rock === Bedrock.Granite
  return false
}

function geologyStats(world: World) {
  const rocks = [0, 0, 0, 0, 0, 0, 0, 0]
  const ores = [0, 0, 0, 0, 0, 0, 0, 0]
  let missing = 0
  let badHost = 0
  let quartziteMisplaced = 0
  let bareAmount = 0
  let emptyAmount = 0
  for (let i = 0; i < world.bedrock.length; i++) {
    const rock = world.bedrock[i]
    if (rock < 1 || rock > 7) missing++
    else rocks[rock]++
    const terrain = world.terrain[i]
    if (rock === Bedrock.Quartzite && terrain !== Terrain.Mountain && terrain !== Terrain.Fresh) quartziteMisplaced++
    const ore = world.resourceType[i]
    if (ore) ores[ore]++
    if (ore && !world.resourceAmount[i]) emptyAmount++
    if (!ore && world.resourceAmount[i]) bareAmount++
    if (!hostOk(ore, rock)) badHost++
  }
  const kinds = rocks.filter((count) => count > 0).length
  return { rocks, ores, missing, badHost, quartziteMisplaced, bareAmount, emptyAmount, kinds }
}

function coverStats(world: World) {
  const dist = freshDistance(world.terrain, world.size)
  let flat = 0
  let flatBarren = 0
  let flatPrairie = 0
  let hill = 0
  let hillForest = 0
  let wetNear = 0
  let wetFar = 0
  let freshFertility = 0
  let seaGroundwater = 0
  let freshGroundwater = 0
  const count = world.size * world.size
  for (let i = 0; i < count; i++) {
    if (world.terrain[i] === Terrain.Flat) {
      flat++
      if (world.feature[i] === Feature.Barren) flatBarren++
      if (world.feature[i] === Feature.Prairie) flatPrairie++
    }
    if (world.terrain[i] === Terrain.Hill) {
      hill++
      if (world.feature[i] === Feature.Forest) hillForest++
    }
    if (world.feature[i] === Feature.Wetland) {
      if (dist[i] <= 2) wetNear++
      else wetFar++
    }
    if (world.terrain[i] === Terrain.Fresh && world.fertility[i] !== 0) freshFertility++
    if (world.terrain[i] === Terrain.Sea && world.groundwater[i] !== 0) seaGroundwater++
    if (world.terrain[i] === Terrain.Fresh && world.groundwater[i] !== 100) freshGroundwater++
  }
  return { flat, flatBarren, flatPrairie, hill, hillForest, wetNear, wetFar, freshFertility, seaGroundwater, freshGroundwater }
}

const mediterranean = PRESETS.find((preset) => preset.id === "mediterranean")!
const med = deriveClimate(mediterranean.latitude, mediterranean.months)
check(Math.round(med.annualPrecip) === 804, `Mediterranean rain ${med.annualPrecip}`)
check(Math.abs(med.meanTemp - 15.7) < 0.15, `Mediterranean mean ${med.meanTemp}`)
check(med.frostMonths === 1 && med.growingMonths === 11, "Mediterranean frost and growing season")
check(med.aridity > 0.9 && med.aridity < 1.05, `Mediterranean aridity ${med.aridity}`)

const desertPreset = PRESETS.find((preset) => preset.id === "hot-desert")!
const desertClimate = deriveClimate(desertPreset.latitude, desertPreset.months)
check(desertClimate.aridity < 0.1, `Hot desert aridity ${desertClimate.aridity}`)

const humidPreset = PRESETS.find((preset) => preset.id === "humid-subtropical")!
const humidClimate = deriveClimate(humidPreset.latitude, humidPreset.months)
check(humidClimate.aridity >= 0.95, `Humid subtropical aridity ${humidClimate.aridity}`)

const continental = PRESETS.find((preset) => preset.id === "humid-continental")!
const continentalClimate = deriveClimate(continental.latitude, continental.months)
check(
  continentalClimate.frostMonths >= 2 && continentalClimate.summerHigh > 25,
  "Humid continental summer frost bonus",
)

const desertRun = generateDetailed(request("hot-desert"))
const humidRun = generateDetailed(request("humid-subtropical"))
const desertAgain = generateWorld(request("hot-desert"))
check(sameWorld(desertRun.world, desertAgain), "Same seed and settings are not deterministic")

const otherSeed = generateWorld({ ...request("hot-desert"), seed: "other-seed" })
check(!sameWorld(desertRun.world, otherSeed), "A different seed produced the same map")

const desertCover = coverStats(desertRun.world)
const humidCover = coverStats(humidRun.world)
console.log("desert", desertRun.diagnostics, desertCover)
console.log("humid", humidRun.diagnostics, humidCover)

check(desertRun.diagnostics.lakeCells < 160, `Desert lakes ${desertRun.diagnostics.lakeCells}`)
check(desertCover.flat > 0 && desertCover.flatBarren / desertCover.flat >= 0.7, "Desert flats are not mostly barren")
check(desertCover.wetFar === 0, "Desert wetlands are not limited to river banks")
check(humidRun.diagnostics.lakeBasins >= 1 && humidRun.diagnostics.lakeCells > 320, "Humid map has no lakes")
check(humidCover.hill > 0 && humidCover.hillForest / humidCover.hill >= 0.7, "Humid hills are not forested")
check(humidCover.flatPrairie > 3200, `Humid prairie ${humidCover.flatPrairie}`)
check(humidCover.wetFar > 160, `Humid sink wetlands ${humidCover.wetFar}`)
const desertMountains = desertRun.diagnostics.terrain[Terrain.Mountain]
check(
  desertMountains > 0 && desertMountains < 20000,
  `Desert mountain cells ${desertMountains}`,
)
check(
  desertRun.diagnostics.maxMountainSpan >= 8,
  `Mountain span ${desertRun.diagnostics.maxMountainSpan}`,
)

const deposits = geologyStats(desertRun.world)
const humidGeology = geologyStats(humidRun.world)
console.log("deposits", deposits)
console.log("humid geology", humidGeology)
check(deposits.missing === 0 && humidGeology.missing === 0, "A cell has no bedrock")
check(deposits.kinds >= 2 && humidGeology.kinds >= 2, "A map has fewer than two rocks")
check(deposits.badHost === 0 && humidGeology.badHost === 0, "A deposit sits in the wrong rock")
check(deposits.quartziteMisplaced === 0 && humidGeology.quartziteMisplaced === 0, "Quartzite is off a crest")
check(deposits.bareAmount === 0 && deposits.emptyAmount === 0, "A grade is missing or left on empty ground")
check(deposits.ores[Resource.Bauxite] === 0, "A dry map grew bauxite")
check(desertCover.freshFertility === 0 && desertCover.seaGroundwater === 0, "Water fertility or sea groundwater")
check(humidCover.freshGroundwater === 0, "Open water groundwater is not full")

const coast = generateDetailed(request("hot-desert", 512, "west"))
const coastSize = coast.world.size
let sea = 0
let shoreMin = coastSize
let shoreMax = 0
for (let y = 0; y < coastSize; y++) {
  for (let x = 0; x < coastSize; x++) {
    if (coast.world.terrain[y * coastSize + x] !== Terrain.Sea) continue
    sea++
    if (x < shoreMin) shoreMin = x
    if (x > shoreMax) shoreMax = x
  }
}
check(sea > 16000 && sea < 160000, `Coast sea cells ${sea}`)
check(shoreMax - shoreMin > 60, "Coast is not a rough shoreline")
const coastGeology = geologyStats(coast.world)
check(coastGeology.missing === 0 && coastGeology.badHost === 0, "The coastal map broke the rock rules")
check(coastGeology.quartziteMisplaced === 0, "Coastal quartzite left the crests")

const medium = generateWorld(request("humid-subtropical", 1024))
check(medium.terrain.length === 1024 * 1024, "Medium map has the wrong length")

if (failures.length) {
  console.error(failures.join("\n"))
  process.exit(1)
}
console.log("verify ok")
