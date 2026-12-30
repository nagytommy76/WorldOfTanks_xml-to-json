import { readdir } from 'fs/promises'
import parseXMLFile from '@/src/VehicleEquipments/ParseXMLFile'

import FieldModPrice from '../FieldModPrice.helper'
import {
   T11_STEP_TYPES,
   type RawT11Features,
   type RawT11Modifications,
   type RawT11Step,
   type RawT11TreeFile,
   type T11ModificationTree,
   type T11Position,
   type T11Step,
} from './T11Modification.types'
import loadT11Texts from './T11Texts.helper'
import parseT11Action, { type T11ActionSources } from './parseT11Action.helper'
import parseT11Connections from './parseT11Connections.helper'
import { parseNumber, parseOneOf, splitList } from './parseT11Values.helper'

const POST_PROGRESSION_FOLDER = './XML/common/post_progression'
const CONFIG_FOLDER = `${POST_PROGRESSION_FOLDER}/veh_skill_configs`
const VEHICLE_TIER = 11

interface T11StepSources extends T11ActionSources {
   prices: Map<string, number>
}

/** Price key → tier 11 XP, e.g. "Modification10000xp" → 10000 */
async function loadPrices(): Promise<Map<string, number>> {
   const prices = new Map<string, number>()
   for (const { key, prices: tierPrices } of await FieldModPrice()) {
      const price = tierPrices.find(({ tier, currency }) => tier === VEHICLE_TIER && currency === 'xp')
      if (price) prices.set(key, price.amount)
   }
   return prices
}

function parsePosition(position: string, context: string): T11Position {
   const coordinates = splitList(position)
   if (coordinates.length !== 2) throw new Error(`${context}: expected "x y", found "${position}"`)

   const [x, y] = coordinates.map((coordinate) => parseNumber(coordinate, `${context} position`))
   return { x, y }
}

function parseStep(rawStep: RawT11Step, treeId: number, sources: T11StepSources, treeContext: string): T11Step {
   const context = `${treeContext} step ${rawStep.id}`
   const xp = sources.prices.get(rawStep.price)
   if (xp === undefined) {
      throw new Error(`${context}: no tier ${VEHICLE_TIER} XP price for "${rawStep.price}" in prices.xml`)
   }

   return {
      id: parseNumber(rawStep.id, `${context} id`),
      type: parseOneOf(rawStep.type, T11_STEP_TYPES, `${context} type`),
      level: parseNumber(rawStep.level, `${context} level`),
      xp,
      position: parsePosition(rawStep.position, context),
      unlocks: splitList(rawStep.unlocks).map((unlock) => parseNumber(unlock, `${context} unlocks`)),
      // An empty marker tag: only its presence matters
      unlockStrategy: rawStep.unlockStrategyAny === undefined ? 'all' : 'any',
      action: parseT11Action(rawStep, treeId, sources, context),
   }
}

async function parseVehicleTree(
   vehicleXmlId: string,
   commonSources: Omit<T11StepSources, 'modifications'>,
): Promise<T11ModificationTree> {
   const treeFile = await parseXMLFile<RawT11TreeFile>(`${CONFIG_FOLDER}/${vehicleXmlId}_tree.xml`)
   const modifications = await parseXMLFile<RawT11Modifications>(
      `${CONFIG_FOLDER}/${vehicleXmlId}_modifications.xml`,
   )

   // The tree's own name is not used: it can differ from the vehicle's xmlId (GB152_AT_FV230_Breaker)
   const rawTrees = Object.values(treeFile)
   if (rawTrees.length !== 1) {
      throw new Error(`${vehicleXmlId}: expected 1 tree in the file, found ${rawTrees.length}`)
   }
   const [rawTree] = rawTrees
   const rawSteps = rawTree.steps.step
   const treeId = parseNumber(rawTree.id, `${vehicleXmlId} tree id`)
   const sources = { ...commonSources, modifications }

   const steps = rawSteps.map((rawStep) => parseStep(rawStep, treeId, sources, vehicleXmlId))
   const rootStep = parseNumber(rawTree.rootStep, `${vehicleXmlId} rootStep`)
   if (!steps.some(({ id }) => id === rootStep)) {
      throw new Error(`${vehicleXmlId}: root step ${rootStep} doesn't exist`)
   }

   return {
      vehicleXmlId,
      xmlId: treeId,
      rootStep,
      steps,
      connections: parseT11Connections(rawSteps, vehicleXmlId),
   }
}

/** Builds the upgrade tree of every tier 11 vehicle in the veh_skill_configs folder */
export default async function T11Trees(): Promise<T11ModificationTree[]> {
   console.log('\n🌳 Parsing the tier 11 upgrade trees...')
   const [fileNames, features, texts, prices] = await Promise.all([
      readdir(CONFIG_FOLDER),
      parseXMLFile<RawT11Features>(`${POST_PROGRESSION_FOLDER}/features.xml`),
      loadT11Texts(),
      loadPrices(),
   ])

   // Every vehicle has a _tree and a _modifications file. If one is missing, reading it throws
   const vehicleXmlIds = new Set(
      fileNames.map((fileName) => fileName.replace(/_(tree|modifications)\.xml$/, '')),
   )
   return Promise.all(
      [...vehicleXmlIds].map((vehicleXmlId) => parseVehicleTree(vehicleXmlId, { features, texts, prices })),
   )
}
