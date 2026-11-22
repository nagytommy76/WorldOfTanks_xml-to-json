import fs from 'fs'
import path from 'path'

import ReadXML from '@/Classes/ReadXML'
import vehicleDifferences from './VehicleDiff'

import type { ITankData } from '@Types/Modules'
import type { NationType } from '@Types/Vehicle'
import type { VehiclePayload } from '@Types/VehicleSync'

const SIEGE_MODE_SUFFIX = '_siege_mode'

export interface CurrentVehicle {
   baseName: string
   jsonPath: string
   siegeModeJsonPath: string | null
}

/**
 * @description Newest modification time of the nation's shared files (list.xml, components/*.xml).
 * They also end up in every vehicle JSON, so a JSON older than them is stale too.
 */
function newestSharedXMLTime(nationXMLDir: string): number {
   const componentsDir = path.join(nationXMLDir, 'components')
   const components = fs.existsSync(componentsDir)
      ? fs.readdirSync(componentsDir).map((file) => path.join(componentsDir, file))
      : []
   return Math.max(0, ...[path.join(nationXMLDir, 'list.xml'), ...components].map((file) => fs.statSync(file).mtimeMs))
}

function assertFreshJSON(xmlPath: string, jsonPath: string, sharedXMLTime: number) {
   if (!fs.existsSync(jsonPath)) {
      throw new Error(`${jsonPath} is missing. Run Main() to convert the XML files first.`)
   }
   const newestSource = Math.max(fs.statSync(xmlPath).mtimeMs, sharedXMLTime)
   if (fs.statSync(jsonPath).mtimeMs < newestSource) {
      throw new Error(`${jsonPath} is older than its XML files. Run Main() again after extracting a new patch.`)
   }
}

/**
 * @description The XML files are the source of truth for which vehicles exist in the current patch,
 * so JSON files left over from removed vehicles are ignored.
 * @throws if a vehicle's JSON is missing or older than its XML
 */
export function listCurrentVehicles(nation: NationType): CurrentVehicle[] {
   const readXml = new ReadXML(nation)
   const xmlDir = readXml.nationSourceXMLDirectory
   const jsonDir = readXml.nationOutputJSONDirectory
   const baseNames = readXml.returnNationXMLFiles().map((file) => path.basename(file, '.xml'))
   const sharedXMLTime = newestSharedXMLTime(xmlDir)

   for (const baseName of baseNames) {
      assertFreshJSON(path.join(xmlDir, `${baseName}.xml`), path.join(jsonDir, `${baseName}.json`), sharedXMLTime)
   }

   return baseNames
      .filter((baseName) => !baseName.includes('siege_mode'))
      .map((baseName) => ({
         baseName,
         jsonPath: path.join(jsonDir, `${baseName}.json`),
         siegeModeJsonPath: baseNames.includes(baseName + SIEGE_MODE_SUFFIX)
            ? path.join(jsonDir, `${baseName}${SIEGE_MODE_SUFFIX}.json`)
            : null,
      }))
}

/**
 * @description Builds the document UploadDB stores for one vehicle.
 * Siege mode is stored only as the difference from the normal vehicle.
 */
export function buildVehiclePayload(vehicle: CurrentVehicle): VehiclePayload {
   const normalVehicle = JSON.parse(fs.readFileSync(vehicle.jsonPath, 'utf-8')) as ITankData

   if (!normalVehicle.xmlId) {
      throw new Error(`${vehicle.jsonPath} has no xmlId. Is ${vehicle.baseName} missing from list.xml?`)
   }

   let siegeMode = null
   if (vehicle.siegeModeJsonPath) {
      const siegeVehicle = JSON.parse(fs.readFileSync(vehicle.siegeModeJsonPath, 'utf-8'))
      siegeMode = vehicleDifferences(normalVehicle, siegeVehicle)?.stats
   }

   return {
      id: normalVehicle.id,
      price: normalVehicle.price,
      xmlId: normalVehicle.xmlId,
      name: normalVehicle.name,
      nation: normalVehicle.nation,
      tags: normalVehicle.tags,
      notInShop: normalVehicle.notInShop,
      tier: normalVehicle.tier,
      type: normalVehicle.type,

      tankDetails: normalVehicle.tankDetails || null,
      crew: normalVehicle.crew,
      siegeMode: siegeMode || null,
      mechanics: normalVehicle.mechanics || null,
      supplySlotCategory: normalVehicle.supplySlotCategory || null,
      customRoleSlotOptions: normalVehicle.customRoleSlotOptions || null,

      stats: {
         camo: normalVehicle.stats.camo,
         chassis: normalVehicle.stats.chassis,
         engines: normalVehicle.stats.engines,
         fuelTank: normalVehicle.stats.fuelTank,
         hull: normalVehicle.stats.hull,
         radios: normalVehicle.stats.radios,
         speedLimit: normalVehicle.stats.speedLimit,
         turrets: normalVehicle.stats.turrets,
         hydropneumatic: normalVehicle.stats.hydropneumatic || null,
         siegeMode: normalVehicle.stats.siegeMode || null,
         rocketAcceleration: normalVehicle.stats.rocketAcceleration || null,
      },
   }
}
