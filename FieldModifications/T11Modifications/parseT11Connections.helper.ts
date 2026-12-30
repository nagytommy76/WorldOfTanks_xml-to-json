import type { RawT11Step, T11Connection, T11Side } from './T11Modification.types'
import { parseNumber, splitList } from './parseT11Values.helper'

const HIDDEN_DIRECTION = 'hidden'

// "r2b" = leaves on the right, arrives at the bottom
const DIRECTION_PATTERN = /^([lrtb])2([lrtb])$/

const SIDES: Record<string, T11Side> = { l: 'left', r: 'right', t: 'top', b: 'bottom' }

function parseDirection(direction: string, context: string): Pick<T11Connection, 'fromSide' | 'toSide'> {
   const match = DIRECTION_PATTERN.exec(direction)
   if (!match) throw new Error(`${context}: unknown direction "${direction}"`)

   return { fromSide: SIDES[match[1]], toSide: SIDES[match[2]] }
}

/** The visible lines that start from one step */
function parseStepConnections(rawStep: RawT11Step, stepIds: Set<number>, context: string): T11Connection[] {
   const from = parseNumber(rawStep.id, `${context} step id`)
   const stepContext = `${context} step ${from}`
   const unlocks = splitList(rawStep.unlocks)
   const directions = splitList(rawStep.directions)

   if (unlocks.length !== directions.length) {
      throw new Error(`${stepContext}: ${unlocks.length} unlocks, but ${directions.length} directions`)
   }

   return unlocks.flatMap((unlock, index) => {
      const to = parseNumber(unlock, `${stepContext} unlocks`)
      if (!stepIds.has(to)) throw new Error(`${stepContext}: unlocks step ${to}, which doesn't exist`)
      if (directions[index] === HIDDEN_DIRECTION) return []

      return [{ from, to, ...parseDirection(directions[index], stepContext) }]
   })
}

/**
 * Collects the visible lines of a tree. The XML lists most lines from both ends
 * (3 → 6 "r2l" and 6 → 3 "l2r"), here each one is kept once.
 */
export default function parseT11Connections(rawSteps: RawT11Step[], context: string): T11Connection[] {
   const stepIds = new Set(rawSteps.map(({ id }) => Number(id)))
   const connections = new Map<string, T11Connection>()

   for (const rawStep of rawSteps) {
      for (const connection of parseStepConnections(rawStep, stepIds, context)) {
         const { from, to, fromSide, toSide } = connection
         const opposite = connections.get(`${to}-${from}`)

         if (!opposite) {
            connections.set(`${from}-${to}`, connection)
         } else if (opposite.fromSide !== toSide || opposite.toSide !== fromSide) {
            throw new Error(`${context}: steps ${from} and ${to} describe the line between them differently`)
         }
      }
   }
   return [...connections.values()]
}
