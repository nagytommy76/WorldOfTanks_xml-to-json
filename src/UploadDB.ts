import fs from 'fs'
import path from 'path'
import connectDB from '@/Config/connectDB'
import { VehicleModel } from '@Models/TankModel'

import { buildVehiclePayload, listCurrentVehicles } from './VehiclePayload'
import { diffStoredVehicle } from './VehicleChanges'

import { contentHash } from '@Utils/contentHash'
import { fileNameStartsWithByNations } from '@Utils/consts'
import type { NationType } from '@Types/Vehicle'
import type { NationSyncResult, VehiclePayload, VehicleSyncReport } from '@Types/VehicleSync'

const CHANGELOG_DIR = path.resolve('./JSON/_changelog')

interface UploadDBOptions {
   /**
    * @description true: only write the changelog report, don't touch the DB
    */
   dryRun?: boolean
}

interface HashedVehicle {
   payload: VehiclePayload
   hash: string
}

type StoredVehicle = VehiclePayload & { contentHash: string }

function emptyResult(): NationSyncResult {
   return {
      summary: { new: 0, changed: 0, baseline: 0, unchanged: 0, removed: 0 },
      new: [],
      changed: [],
      removed: [],
   }
}

/**
 * @throws if the same xmlId is stored more than once (left over from the old insert-only UploadDB)
 */
async function loadStoredHashes(): Promise<Map<string, string | null>> {
   const docs = await VehicleModel.find({}, { xmlId: 1, contentHash: 1 }).lean()
   const storedHashes = new Map(docs.map((doc) => [doc.xmlId, doc.contentHash ?? null]))

   if (storedHashes.size !== docs.length) {
      const counts = new Map<string, number>()
      docs.forEach((doc) => counts.set(doc.xmlId, (counts.get(doc.xmlId) ?? 0) + 1))
      const duplicates = [...counts].filter(([, count]) => count > 1).map(([xmlId]) => xmlId)
      throw new Error(
         `The Vehicles collection has duplicate xmlIds: ${duplicates.join(', ')}. ` +
            'Remove the duplicates (or clear the collection) and run again.',
      )
   }
   return storedHashes
}

async function ensureUniqueXmlIdIndex() {
   try {
      await VehicleModel.createIndexes()
   } catch (error) {
      throw new Error('Could not create the unique xmlId index on the Vehicles collection.', { cause: error })
   }
}

async function writeVehicles(vehicles: HashedVehicle[]) {
   if (vehicles.length === 0) {
      return
   }
   const ops = vehicles.map(({ payload, hash }) => ({
      replaceOne: {
         filter: { xmlId: payload.xmlId },
         replacement: { ...payload, contentHash: hash },
         upsert: true,
      },
   }))
   const result = await VehicleModel.bulkWrite<StoredVehicle>(ops, { ordered: false })
   console.log(`      DB → inserted: ${result.upsertedCount}, replaced: ${result.modifiedCount}`)
}

/**
 * @description Sorts the nation's vehicles into new / changed / baseline / unchanged
 * and writes the new and changed ones to the DB (unless dryRun).
 */
async function syncNation(nation: NationType, storedHashes: Map<string, string | null>, dryRun: boolean) {
   const vehicles: HashedVehicle[] = listCurrentVehicles(nation).map((vehicle) => {
      const payload = buildVehiclePayload(vehicle)
      return { payload, hash: contentHash(payload) }
   })
   const toWrite = vehicles.filter(({ payload, hash }) => storedHashes.get(payload.xmlId) !== hash)

   const storedIds = toWrite.map(({ payload }) => payload.xmlId).filter((xmlId) => storedHashes.has(xmlId))
   const storedDocs = await VehicleModel.find({ xmlId: { $in: storedIds } }).lean()
   const storedById = new Map(storedDocs.map((doc) => [doc.xmlId, doc]))

   const result = emptyResult()
   result.summary.unchanged = vehicles.length - toWrite.length

   for (const { payload } of toWrite) {
      const storedDoc = storedById.get(payload.xmlId)
      if (!storedDoc) {
         result.new.push(payload.xmlId)
         continue
      }
      const changes = diffStoredVehicle(storedDoc, payload)
      if (changes.length > 0) {
         result.changed.push({ xmlId: payload.xmlId, name: payload.name, changes })
      } else {
         result.summary.baseline += 1
      }
   }
   result.summary.new = result.new.length
   result.summary.changed = result.changed.length

   if (!dryRun) {
      await writeVehicles(toWrite)
   }
   return { result, currentIds: vehicles.map(({ payload }) => payload.xmlId) }
}

function addResult(total: NationSyncResult, result: NationSyncResult) {
   total.new.push(...result.new)
   total.changed.push(...result.changed)
   total.summary.new += result.summary.new
   total.summary.changed += result.summary.changed
   total.summary.baseline += result.summary.baseline
   total.summary.unchanged += result.summary.unchanged
}

function writeReport(report: VehicleSyncReport): string {
   fs.mkdirSync(CHANGELOG_DIR, { recursive: true })
   const stamp = report.generatedAt.slice(0, 19).replace('T', '_').replaceAll(':', '-')
   const filePath = path.join(CHANGELOG_DIR, `vehicles-${stamp}${report.dryRun ? '-dry-run' : ''}.json`)
   fs.writeFileSync(filePath, JSON.stringify(report, null, 2), 'utf8')
   return filePath
}

/**
 * @description Upserts the vehicles from JSON/<nation>/*.json by xmlId. Only new vehicles and
 * vehicles whose data changed since the last upload are written, so it is safe to re-run.
 * Every run writes a changelog (buffs / nerfs as old → new values) to JSON/_changelog.
 * Vehicles that are in the DB but no longer in the XML files are reported, never deleted.
 */
export default async function UploadDB({ dryRun = false }: UploadDBOptions = {}) {
   await connectDB()
   const storedHashes = await loadStoredHashes()
   if (!dryRun) {
      await ensureUniqueXmlIdIndex()
   }

   const total = emptyResult()
   const currentIds = new Set<string>()

   for (const nation of Object.keys(fileNameStartsWithByNations) as NationType[]) {
      const { result, currentIds: nationIds } = await syncNation(nation, storedHashes, dryRun)
      nationIds.forEach((xmlId) => currentIds.add(xmlId))
      addResult(total, result)

      const { summary } = result
      console.log(
         `   ${nation.toUpperCase()} → new: ${summary.new}, changed: ${summary.changed}, ` +
            `baseline: ${summary.baseline}, unchanged: ${summary.unchanged}`,
      )
   }

   total.removed = [...storedHashes.keys()].filter((xmlId) => !currentIds.has(xmlId))
   total.summary.removed = total.removed.length
   if (total.removed.length > 0) {
      console.log(`   ⚠️ In the DB but not in the XML files (not deleted): ${total.removed.join(', ')}`)
   }

   const reportPath = writeReport({ generatedAt: new Date().toISOString(), dryRun, ...total })
   console.log(`   Changelog written to ${reportPath}${dryRun ? ' (dry run, DB not modified)' : ''}`)
}
