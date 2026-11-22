import { VehicleModel } from '@Models/TankModel'
import { stableStringify } from '@Utils/contentHash'

import type { VehicleChange, VehiclePayload } from '@Types/VehicleSync'

type PlainObject = Record<string, unknown>

/**
 * @description Fields that only exist in MongoDB and say nothing about the vehicle itself
 */
const DB_ONLY_KEYS = new Set(['_id', '__v', 'contentHash'])

function isPlainObject(value: unknown): value is PlainObject {
   return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * @description Recursively removes DB-only fields and undefined values, so a stored document
 * and a freshly built one can be compared.
 */
export function toComparable(value: unknown): unknown {
   if (Array.isArray(value)) {
      return value.map(toComparable)
   }
   if (!isPlainObject(value)) {
      return value
   }
   const result: PlainObject = {}
   for (const [key, child] of Object.entries(value)) {
      if (!DB_ONLY_KEYS.has(key) && child !== undefined) {
         result[key] = toComparable(child)
      }
   }
   return result
}

/**
 * @returns The items keyed by `name`, or null when an item has no name or a name repeats
 */
function itemsByName(items: unknown[]): Map<string, unknown> | null {
   const byName = new Map<string, unknown>()
   for (const item of items) {
      if (!isPlainObject(item) || typeof item.name !== 'string' || byName.has(item.name)) {
         return null
      }
      byName.set(item.name, item)
   }
   return byName
}

function listArrayChanges(oldItems: unknown[], newItems: unknown[], path: string): VehicleChange[] {
   const isPrimitiveArray = [...oldItems, ...newItems].every((item) => item === null || typeof item !== 'object')
   if (isPrimitiveArray) {
      return stableStringify(oldItems) === stableStringify(newItems) ? [] : [{ path, old: oldItems, new: newItems }]
   }

   const oldByName = itemsByName(oldItems)
   const newByName = itemsByName(newItems)
   if (oldByName && newByName) {
      const names = new Set([...oldByName.keys(), ...newByName.keys()])
      return [...names].flatMap((name) =>
         listVehicleChanges(oldByName.get(name), newByName.get(name), `${path}[${name}]`),
      )
   }

   const length = Math.max(oldItems.length, newItems.length)
   return Array.from({ length }, (_, index) =>
      listVehicleChanges(oldItems[index], newItems[index], `${path}[${index}]`),
   ).flat()
}

/**
 * @description Lists every value that differs between two vehicles as `{ path, old, new }`.
 * Arrays of named items (turrets, guns, shells, engines...) are matched by `name`, otherwise by index.
 * Arrays of primitives (armor, terrain resistance...) are reported as a whole.
 */
export function listVehicleChanges(oldValue: unknown, newValue: unknown, path = ''): VehicleChange[] {
   if (Array.isArray(oldValue) && Array.isArray(newValue)) {
      return listArrayChanges(oldValue, newValue, path)
   }
   if (isPlainObject(oldValue) && isPlainObject(newValue)) {
      const keys = new Set([...Object.keys(oldValue), ...Object.keys(newValue)])
      return [...keys].flatMap((key) =>
         listVehicleChanges(oldValue[key], newValue[key], path ? `${path}.${key}` : key),
      )
   }
   const oldOrNull = oldValue ?? null
   const newOrNull = newValue ?? null
   return Object.is(oldOrNull, newOrNull) ? [] : [{ path, old: oldOrNull, new: newOrNull }]
}

/**
 * @description Compares a stored vehicle (lean document) with the payload about to replace it.
 * The payload goes through the schema first, so defaults are applied the same way as in the DB.
 */
export function diffStoredVehicle(storedDoc: unknown, payload: VehiclePayload): VehicleChange[] {
   const castPayload = new VehicleModel(payload).toObject({ flattenMaps: true, versionKey: false })
   return listVehicleChanges(toComparable(storedDoc), toComparable(castPayload))
}
