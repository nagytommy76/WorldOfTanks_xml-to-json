import type { IModifierOp } from '@Models/FieldMods/FieldModificationTypes'
import {
   T11_CATEGORIES,
   type RawT11Feature,
   type RawT11Features,
   type RawT11Modification,
   type RawT11Modifications,
   type RawT11Step,
   type T11ActionBase,
   type T11ModifierOp,
   type T11StepAction,
} from './T11Modification.types'
import type { T11Texts } from './T11Texts.helper'
import { parseNumber, parseOneOf } from './parseT11Values.helper'

const MODIFIER_OPERATIONS = ['mul', 'add'] as const

export interface T11ActionSources {
   modifications: RawT11Modifications
   features: RawT11Features
   texts: T11Texts
}

/**
 * Same job as parseKpiModifiers, but it keeps <filter>: without it a bonus
 * that only works in siege mode would look like a permanent one.
 */
function parseModifierOps(section: RawT11Modification['modifiers'], context: string): T11ModifierOp[] {
   return Object.entries(section).flatMap(([tag, rawModifiers]) => {
      const operation = parseOneOf(tag, MODIFIER_OPERATIONS, `${context} operation`)
      const modifiers = Array.isArray(rawModifiers) ? rawModifiers : [rawModifiers]

      return modifiers.map(({ name, value, filter }) => ({
         operation,
         name,
         value: parseNumber(value, `${context} ${name}`),
         ...(filter !== undefined && { filter }),
      }))
   })
}

/**
 * cz46_node23 has two <id> tags: its own and one that belongs to another vehicle.
 * A modification's own id is always tree id + step id.
 */
function parseActionId(id: string | string[], ownId: number, context: string): number {
   if (!Array.isArray(id)) return parseNumber(id, `${context} id`)

   if (!id.some((candidate) => Number(candidate) === ownId)) {
      throw new Error(`${context}: none of the ids [${id.join(', ')}] is ${ownId}`)
   }
   return ownId
}

function parseActionBase(
   key: string,
   raw: RawT11Feature,
   ownId: number,
   texts: T11Texts,
   context: string,
): T11ActionBase {
   const displayName = texts.get(`tooltips/title/${raw.locName}`)
   if (displayName === undefined) {
      throw new Error(`${context}: no title for "${raw.locName}", is XML/veh_skill_tree.xml up to date?`)
   }

   return {
      key,
      xmlId: parseActionId(raw.id, ownId, context),
      imgName: raw.imgName,
      locName: raw.locName,
      displayName,
      description: texts.get(`tooltips/description/${raw.locName}`) ?? null,
      category: parseOneOf(raw.categories, T11_CATEGORIES, `${context} category`),
   }
}

/** The frontend fills {value}, {value0}, {value1}... from the kpi by index, so the two have to match */
function checkDescription({ category, description }: T11ActionBase, kpi: IModifierOp[], context: string) {
   if (description === null) {
      // The kpi of a mechanic is just called "value", only the description explains it
      if (category === 'mechanics') throw new Error(`${context}: mechanic without a description`)
      return
   }

   // {value} has no index: Number('') is 0
   const indexes = [...description.matchAll(/\{value(\d*)\}/g)].map((match) => Number(match[1]))
   if (indexes.length === 0) return

   if (indexes.length !== kpi.length || indexes.some((index) => index >= kpi.length)) {
      throw new Error(`${context}: ${kpi.length} kpi values don't fit the description "${description}"`)
   }
   // The XML parser groups <mul> and <add>, so the original order of a mixed list is lost
   if (new Set(kpi.map(({ operation }) => operation)).size > 1) {
      throw new Error(`${context}: mixed mul and add kpi values can't be matched to the description`)
   }
}

export default function parseT11Action(
   { id, action }: RawT11Step,
   treeId: number,
   { modifications, features, texts }: T11ActionSources,
   stepContext: string,
): T11StepAction {
   const key = String(action.value)
   const context = `${stepContext} (${key})`
   const ownId = treeId + Number(id)

   if (action.type === 'modification') {
      const modification = modifications[key]
      if (!modification) throw new Error(`${context}: missing from the modifications file`)

      const base = parseActionBase(key, modification, ownId, texts, context)
      const kpi = parseModifierOps(modification.kpi, `${context} kpi`)
      checkDescription(base, kpi, context)

      return {
         type: 'modification',
         ...base,
         modifiers: parseModifierOps(modification.modifiers, `${context} modifiers`),
         kpi,
      }
   }

   if (action.type === 'feature') {
      const feature = features[key]
      if (!feature) throw new Error(`${context}: missing from features.xml`)

      return { type: 'feature', ...parseActionBase(key, feature, ownId, texts, context) }
   }

   throw new Error(`${context}: unknown action type "${action.type}"`)
}
