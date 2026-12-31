import connectDB from '@/Config/connectDB'
import { T11ModificationTreeModel } from '@Models/FieldMods/T11ModificationTree.model'

import T11Trees from './T11Trees.helper'

/**
 * Upserts the upgrade tree of every tier 11 vehicle by vehicleXmlId, so it is safe to re-run.
 * Trees of vehicles that left the game are not deleted.
 */
export default async function UploadT11Modifications() {
   // Parse first: if the XML is broken, the DB is never touched
   const trees = await T11Trees()
   await connectDB()

   const ops = trees.map((tree) => ({
      replaceOne: {
         filter: { vehicleXmlId: tree.vehicleXmlId },
         replacement: tree,
         upsert: true,
      },
   }))

   // Don't set ordered: false here. Mongoose would silently skip the invalid trees,
   // the default validates all of them before the first write and throws.
   const result = await T11ModificationTreeModel.bulkWrite(ops)
   console.log(
      `   ✅ Tier 11 trees → inserted: ${result.upsertedCount}, updated: ${result.modifiedCount}, total: ${trees.length}`,
   )
}
