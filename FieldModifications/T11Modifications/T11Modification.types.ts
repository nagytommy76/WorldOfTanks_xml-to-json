import type { IModifierOp } from '@Models/FieldMods/FieldModificationTypes'
import type { MulXMLModifier, RawAction } from '../FieldMod.types'

// ─────────────────────────────────────────────────────────────────────────────
// RAW XML TYPES
// Every value is a string (parseTagValue: false)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @param filter The vehicle state in which the modifier applies, e.g. "siege", "wheeledDash".
 *  "default" = the normal state only. Missing = always applies.
 */
export interface RawT11Modifier extends MulXMLModifier {
   filter?: string
}

/** One entry of features.xml, also the common part of a modification */
export interface RawT11Feature {
   /** An array when the XML has two <id> tags (Cz46_Vz_63P: cz46_node23) */
   id: string | string[]
   imgName: string
   locName: string
   categories: string
}

/** One entry of <vehicle>_modifications.xml */
export interface RawT11Modification extends RawT11Feature {
   modifiers: {
      mul?: RawT11Modifier | RawT11Modifier[]
      add?: RawT11Modifier | RawT11Modifier[]
   }
   kpi: {
      mul?: MulXMLModifier | MulXMLModifier[]
      add?: MulXMLModifier | MulXMLModifier[]
   }
}

/** features.xml: feature name → feature */
export type RawT11Features = Record<string, RawT11Feature>

/** <vehicle>_modifications.xml: node name (e.g. "g187_node1") → modification */
export type RawT11Modifications = Record<string, RawT11Modification>

/**
 * @param price Key in prices.xml, e.g. "Modification10000xp"
 * @param position "x y", e.g. "11 36"
 * @param unlocks Neighbouring step ids, e.g. "22 3 4". Empty string on the final step
 * @param directions One entry per unlock, in the same order, e.g. "hidden r2b r2t".
 *  "r2b" = leaves this step on the right, enters the other one at the bottom. "hidden" = no line
 * @param unlockStrategyAny Marker tag: it is parsed as '', so check that it exists, not that it is truthy
 */
export interface RawT11Step {
   id: string
   price: string
   action: RawAction
   position: string
   unlocks: string
   directions: string
   unlockStrategyAny?: ''
   level: string
   type: string
}

export interface RawT11Tree {
   id: string
   rootStep: string
   steps: {
      step: RawT11Step[]
   }
}

/**
 * <vehicle>_tree.xml: tree name → tree (always one).
 * The tree name can differ from the file name:
 * GB152_AT_FV230_Breaker_tree.xml contains <GB152_FV230_Breaker>
 */
export type RawT11TreeFile = Record<string, RawT11Tree>

/**
 * veh_skill_tree.xml, exported from the client's veh_skill_tree.mo.
 * Entries with plural forms have no #text.
 */
export interface RawT11TranslationFile {
   translations?: {
      entry: { '@_key': string; '#text'?: string }[]
   }
}

// ─────────────────────────────────────────────────────────────────────────────
// DB TYPES
// ─────────────────────────────────────────────────────────────────────────────

/** Decides the size and shape of the node: common and special = circle, major and final = diamond */
export const T11_STEP_TYPES = ['common', 'major', 'special', 'final'] as const
export type T11StepType = (typeof T11_STEP_TYPES)[number]

export const T11_CATEGORIES = [
   'firepower',
   'survivability',
   'mobility',
   'spotting',
   'concealment',
   'mechanics',
   'special',
] as const
export type T11Category = (typeof T11_CATEGORIES)[number]

export const T11_SIDES = ['left', 'right', 'top', 'bottom'] as const
export type T11Side = (typeof T11_SIDES)[number]

/** 'any' = one researched neighbour is enough, 'all' = every step that points here is needed (final step) */
export const T11_UNLOCK_STRATEGIES = ['any', 'all'] as const
export type T11UnlockStrategy = (typeof T11_UNLOCK_STRATEGIES)[number]

/** @param filter See RawT11Modifier. Without it a siege-only bonus would look like a permanent one */
export interface T11ModifierOp extends IModifierOp {
   filter?: string
}

/**
 * @param key XML tag name, e.g. "g187_node1" or "roleSlot"
 * @param xmlId Numeric id from the XML file
 * @param imgName Icon key
 * @param locName Localization key. Not unique inside a tree: "hitPoints" can appear twice
 * @param displayName In-game title, e.g. "Auxiliary Gun Rammer"
 * @param description In-game text with its placeholders kept, the frontend fills in the numbers:
 *  "Reduces reload time of auxiliary guns by {value}%."
 *  {value} or {value0} = kpi[0], {value1} = kpi[1], ...
 *
 *  Only mechanics have placeholders. null = the game has no description for it
 */
export interface T11ActionBase {
   key: string
   xmlId: number
   imgName: string
   locName: string
   displayName: string
   description: string | null
   category: T11Category
}

/**
 * @param modifiers Engine values, for calculating the vehicle's stats
 * @param kpi Display values. They can differ from the modifiers, and mechanics often use the generic name "value"
 */
export interface T11ModificationAction extends T11ActionBase {
   type: 'modification'
   modifiers: T11ModifierOp[]
   kpi: IModifierOp[]
}

/** Slot and loadout features from features.xml: they have no modifiers */
export interface T11FeatureAction extends T11ActionBase {
   type: 'feature'
}

export type T11StepAction = T11ModificationAction | T11FeatureAction

/** Center of the node in tree units, not pixels. The y axis points down */
export interface T11Position {
   x: number
   y: number
}

/**
 * @param id Step id, local to this tree
 * @param xp Tier 11 price from prices.xml
 * @param unlocks Neighbouring step ids, including the hidden link to the final step
 */
export interface T11Step {
   id: number
   type: T11StepType
   level: number
   xp: number
   position: T11Position
   unlocks: number[]
   unlockStrategy: T11UnlockStrategy
   action: T11StepAction
}

/** One visible line. The XML lists most of them from both ends, here each one is stored once */
export interface T11Connection {
   from: number
   to: number
   fromSide: T11Side
   toSide: T11Side
}

/**
 * @description
 * Upgrade tree of one tier 11 vehicle, one document per vehicle.
 *
 * Join with vehicle: vehicle.xmlId === tree.vehicleXmlId
 *
 * @param vehicleXmlId The config file's base name, e.g. "G187_Taschenratte"
 * @param xmlId Numeric id from the XML file, e.g. 10100
 * @param rootStep Id of the step where the tree starts
 */
export interface T11ModificationTree {
   vehicleXmlId: string
   xmlId: number
   rootStep: number
   steps: T11Step[]
   connections: T11Connection[]
}
