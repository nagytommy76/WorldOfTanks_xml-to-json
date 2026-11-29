import crypto from 'crypto'

function sortKeys(value: unknown): unknown {
   if (Array.isArray(value)) {
      return value.map(sortKeys)
   }
   if (value !== null && typeof value === 'object') {
      const source = value as Record<string, unknown>
      const sorted: Record<string, unknown> = {}
      for (const key of Object.keys(source).sort()) {
         sorted[key] = sortKeys(source[key])
      }
      return sorted
   }
   return value
}

/**
 * @description JSON.stringify with object keys sorted recursively, so the output
 * does not depend on the order the vehicle object was built in. Arrays keep their order.
 */
export function stableStringify(value: unknown): string {
   return JSON.stringify(sortKeys(value)) ?? 'undefined'
}

/**
 * @returns sha256 hex digest of the key-sorted JSON of `value`
 */
export function contentHash(value: unknown): string {
   return crypto.createHash('sha256').update(stableStringify(value)).digest('hex')
}
