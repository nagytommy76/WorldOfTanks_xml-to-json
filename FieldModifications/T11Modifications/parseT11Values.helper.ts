/**
 * Strict value parsers: anything unexpected throws, so a game patch that changes the format
 * stops the seed instead of writing wrong data.
 *
 * @param context Where the value comes from, for the error message, e.g. "G187_Taschenratte step 1"
 */
export function parseNumber(value: string | undefined, context: string): number {
   // Number('') is 0, so an empty tag has to be checked separately
   if (value === undefined || value === '' || Number.isNaN(Number(value))) {
      throw new Error(`${context}: expected a number, found "${value}"`)
   }
   return Number(value)
}

/** "22 3 4" → ['22', '3', '4'], '' → [] */
export function splitList(value: string): string[] {
   return value.split(/\s+/).filter(Boolean)
}

/** Narrows a plain string to one of the allowed values */
export function parseOneOf<T extends string>(value: string, allowed: readonly T[], context: string): T {
   const match = allowed.find((allowedValue) => allowedValue === value)
   if (match === undefined) {
      throw new Error(`${context}: unknown value "${value}", expected one of [${allowed.join(', ')}]`)
   }
   return match
}
