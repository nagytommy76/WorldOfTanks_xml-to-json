import mongoose, { Schema } from 'mongoose'
import {
   T11_CATEGORIES,
   T11_SIDES,
   T11_STEP_TYPES,
   T11_UNLOCK_STRATEGIES,
   type T11ActionBase,
   type T11Connection,
   type T11ModificationTree,
   type T11ModifierOp,
   type T11Position,
   type T11Step,
   type T11StepAction,
} from '@/FieldModifications/T11Modifications/T11Modification.types'

// Mongoose turns a missing array into [], so required: true alone never fails
const notEmpty = {
   validator: (items: unknown[]) => items.length > 0,
   message: '{PATH} must not be empty.',
}

const modifierOpSchema = new Schema<T11ModifierOp>(
   {
      operation: { type: String, enum: ['mul', 'add'], required: true },
      name: { type: String, required: true },
      value: { type: Number, required: true },
      filter: { type: String }, // missing = the modifier always applies
   },
   { _id: false },
)

// Shared fields only: 'modification' adds its values below, 'feature' has none
const actionSchema = new Schema<T11ActionBase & Pick<T11StepAction, 'type'>>(
   {
      type: { type: String, enum: ['modification', 'feature'] as T11StepAction['type'][], required: true },
      key: { type: String, required: true },
      xmlId: { type: Number, required: true },
      imgName: { type: String, required: true },
      locName: { type: String, required: true },
      displayName: { type: String, required: true },
      description: { type: String, default: null },
      category: { type: String, enum: T11_CATEGORIES, required: true },
   },
   { _id: false, discriminatorKey: 'type' },
)

const positionSchema = new Schema<T11Position>(
   {
      x: { type: Number, required: true },
      y: { type: Number, required: true },
   },
   { _id: false },
)

const stepSchema = new Schema<T11Step>(
   {
      id: { type: Number, required: true },
      type: { type: String, enum: T11_STEP_TYPES, required: true },
      level: { type: Number, required: true },
      xp: { type: Number, required: true, min: 0 },
      position: { type: positionSchema, required: true },
      unlocks: { type: [Number], default: [] },
      unlockStrategy: { type: String, enum: T11_UNLOCK_STRATEGIES, required: true },
      action: { type: actionSchema, required: true },
   },
   { _id: false }, // steps are always read as part of their tree
)

// Without the discriminator, Mongoose would add empty modifiers and kpi arrays to the features
const stepAction = stepSchema.path<Schema.Types.Subdocument>('action')
stepAction.discriminator(
   'modification',
   new Schema(
      {
         modifiers: { type: [modifierOpSchema], required: true, validate: notEmpty },
         kpi: { type: [modifierOpSchema], required: true, validate: notEmpty },
      },
      { _id: false },
   ),
)
stepAction.discriminator('feature', new Schema({}, { _id: false }))

const connectionSchema = new Schema<T11Connection>(
   {
      from: { type: Number, required: true },
      to: { type: Number, required: true },
      fromSide: { type: String, enum: T11_SIDES, required: true },
      toSide: { type: String, enum: T11_SIDES, required: true },
   },
   { _id: false },
)

const t11ModificationTreeSchema = new Schema<T11ModificationTree>(
   {
      // unique: true also creates the index for the vehicle page's findOne({ vehicleXmlId })
      vehicleXmlId: { type: String, required: true, unique: true },
      xmlId: { type: Number, required: true },
      rootStep: { type: Number, required: true },
      steps: { type: [stepSchema], required: true, validate: notEmpty },
      connections: { type: [connectionSchema], required: true, validate: notEmpty },
   },
   { collection: 't11ModificationTrees' },
)

export const T11ModificationTreeModel = mongoose.model<T11ModificationTree>(
   'T11ModificationTree',
   t11ModificationTreeSchema,
)
