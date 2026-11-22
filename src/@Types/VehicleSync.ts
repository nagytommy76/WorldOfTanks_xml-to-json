import type { ITankData } from '@Types/Modules'

/**
 * @description Exactly what UploadDB writes for one vehicle (before `contentHash` is added)
 */
export type VehiclePayload = Omit<ITankData, 'role' | 'shortName'>

/**
 * @description One changed value between the stored vehicle and the new patch's vehicle.
 * `old: null` means the value is new, `new: null` means it was removed.
 * @example { path: 'stats.turrets[IS-3].guns[122 mm D-25T].reloadTime', old: 11.5, new: 11.2 }
 */
export interface VehicleChange {
   path: string
   old: unknown
   new: unknown
}

export interface ChangedVehicle {
   xmlId: string
   name: string
   changes: VehicleChange[]
}

export interface VehicleSyncSummary {
   new: number
   changed: number
   /**
    * @description Rewritten only to store a missing/outdated `contentHash`, no visible difference
    */
   baseline: number
   unchanged: number
   removed: number
}

export interface NationSyncResult {
   summary: VehicleSyncSummary
   new: string[]
   changed: ChangedVehicle[]
   /**
    * @description In the DB but not in the current XML files. Reported only, never deleted.
    */
   removed: string[]
}

export interface VehicleSyncReport extends NationSyncResult {
   generatedAt: string
   dryRun: boolean
}
