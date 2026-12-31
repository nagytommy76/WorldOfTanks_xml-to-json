# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A TypeScript (ts-node) CLI that converts World of Tanks game XML files (decompiled from the game client, see README) into JSON and seeds a MongoDB database with vehicles, equipment, devices, crew skills and field modifications. Data is enriched from the Wargaming public API (`api.worldoftanks.eu`).

## Context Files

Read the following to get the full context of the project:

- @Context/ai-interactions.md
- @Context/coding-standards.md

## Commands

- `npm install`: install dependencies.
- `npm run start`: runs `ts-node xml-to-json.ts`. This is the only entry point.
- `npx tsc --noEmit`: type-check. This is the only automated check; there are no tests and no linter.

`.env` (gitignored) must define `WOT_APP_ID` (Wargaming API application id) and `MONGO_CONNECTION_STRING`.

## Selecting which pipeline runs

`xml-to-json.ts` holds several independent pipelines. You pick one by commenting or uncommenting the calls at the bottom of the file. Only one is usually active (currently `FieldMods()`). There are no CLI flags. To run a different job, change which call is uncommented and don't add a new entry file.

| Pipeline                 | Entry                                                           | Input                                                                                              | Output                                                         |
| ------------------------ | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Vehicle XML → JSON       | `Main()` in `xml-to-json.ts`                                    | `XML/<nation>/*.xml` + WG API                                                                      | `JSON/<nation>/<xmlId>.json`                                   |
| Vehicles → DB            | `src/UploadDB.ts`                                               | `JSON/<nation>/*.json` (only vehicles whose XML exists in `XML/<nation>/`)                         | `Vehicles` collection + `JSON/_changelog/*.json` report        |
| Equipment → DB           | `src/VehicleEquipments/GetEquipments.ts`                        | `XML/common/equipments/vehicle_equipments.xml` + WG API                                            | `EquipmentModel`                                               |
| Devices/boosters → DB    | `src/VehicleEquipments/ReturnDeluxeDevices.ts`                  | `XML/common/optional_devices/*.xml`, `battle_boosters.xml` + WG API                                | `DevicesModel`                                                 |
| Crew skills → DB         | `CrewSkills/UploadCrewSkills.ts`                                | `XML/common/tankmen.xml` + WG API                                                                  | `CrewSkillModel`                                               |
| Field modifications → DB | `FieldModifications/FieldMods.ts`                               | `XML/common/post_progression/{field_modifications,field_modifications_trees,prices}.xml`           | `fieldModifications` (base/pair discriminators), trees, prices |
| Tier 11 upgrades → DB    | `FieldModifications/T11Modifications/UploadT11Modifications.ts` | `XML/common/post_progression/{veh_skill_configs/*,features,prices}.xml` + `XML/veh_skill_tree.xml` | `t11ModificationTrees` (one tree per vehicle)                  |

The vehicle flow has two stages: first convert XML to JSON with `Main()`, then upload the JSON with `UploadDB()`.

After a game patch:

1. Extract and decompile the new XML into a clean `XML/`, so vehicles removed from the game really disappear. This also removes `XML/veh_skill_tree.xml`, so export it again from the client's `veh_skill_tree.mo`. Without it `UploadT11Modifications` throws.
2. Run `Main()`. `UploadDB` throws if a vehicle's JSON is missing or older than its XML, `list.xml` or `components/*.xml`.
3. Run `UploadDB({ dryRun: true })` and review the report in `JSON/_changelog/`. It lists new vehicles, changed vehicles with every changed value as `{ path, old, new }`, and vehicles that are in the DB but no longer in the XML. A dry run only reads the DB.
4. Run `UploadDB()` to write the new and changed vehicles.
5. Run `UploadT11Modifications()` to update the tier 11 upgrade trees.

`Main()` itself stays a full conversion. A vehicle's JSON also depends on the shared component files, `list.xml` and WG API data, so changes can only be detected reliably on the final JSON.

The `XML/` and `JSON/` directories are gitignored. `XML/` has to be extracted by hand from the game client. Its layout is `XML/<nation>/` for vehicle files plus `list.xml`, `XML/<nation>/components/` for shared component definitions, and `XML/common/` for files that apply to all nations. `XML/veh_skill_tree.xml` holds the in-game titles and descriptions of the tier 11 upgrades. Its root element is `<translations>`, so `parseXMLFile` can't load it.

## Architecture notes

**XML parsing.** All parsing goes through the shared `fast-xml-parser` instance in [src/utils/xmlParser.ts](src/utils/xmlParser.ts). It is configured with `parseTagValue: false`, so every value comes back as a string, and with `attributeNamePrefix: '@_'`. Convert values with the helpers in [src/utils/xmlHelper.ts](src/utils/xmlHelper.ts) (`toNumber`, `toNumberArray`, `toStringArray`). These also handle space-separated lists and mixed `{ value: ... }` nodes. When a tag has both text and child markers, its text ends up under `#text`.

**The parsed root key is the file name.** The decompiled XML files use the file name as their root element, so a parsed document looks like `parsed['R19_IS-3.xml']`. [src/VehicleEquipments/ParseXMLFile.ts](src/VehicleEquipments/ParseXMLFile.ts) (`parseXMLFile<T>(path)`) unwraps this root and is the preferred loader for `XML/common/*` files.

**Vehicle assembly.** [src/ReturnSingleVehicle.ts](src/ReturnSingleVehicle.ts) builds one `ITankData` (defined in `src/@Types/Modules.ts`) from the per-part functions in `src/VehicleParts/*` (hull, chassis, turrets → guns → shells, engines, radios, camo, siege mode, rocket boosters, roles, mechanics, and so on). Its inputs are:

- the vehicle's own XML;
- shared component files from `XML/<nation>/components/{guns,turrets,shells,radios,fuelTanks,engines,chassis}.xml`, loaded with `src/utils/convertedJson.ts`;
- `XML/<nation>/list.xml`, which supplies price, tier, tags and type (`VehicleParts/Other/OtherData.ts`);
- WG API data.

**WG API enrichment.** `fetchMetaData(nation)` fetches the encyclopedia data for a whole nation once. A vehicle is matched to it when the API `tag` equals the XML file's base name. Human-readable module names (guns, turrets, engines, radios, suspensions) come from `vehicleprofile` calls in the `Return*Names.ts` helpers, with one HTTP request per module. That is why a full conversion takes minutes. If the API has no entry for a vehicle, the module name falls back to its XML key.

**Siege mode.** A vehicle with siege mode has a separate `<name>_siege_mode.xml` file. It is converted on its own into its own JSON, after stripping `siege`/`mode` from the name for metadata lookups. At upload time, `UploadDB` stores only the _difference_ between the siege JSON and the normal JSON as `siegeMode`, using [src/VehicleDiff.ts](src/VehicleDiff.ts).

**File filtering.** Each nation's XML files are selected by name prefix (`fileNameStartsWithByNations` in [src/utils/consts.ts](src/utils/consts.ts), e.g. `ussr: 'R'`, `uk: 'GB'`). Special-mode and training vehicles are dropped when one of the file name's `_`-separated segments equals a token in `notToIncludeFileNames` exactly, so `LE` excludes `It13_Progetto_M35_mod_46_LE` but not `F137_LEOX`. A new special-mode suffix needs its exact segment added to the list, because a longer variant is not covered by a shorter token (`StoryModeHard` is listed separately from `StoryMode`).

**Hardcoded lists.** These lists are maintained by hand and need updating when the game adds content:

- `VEHICLES_WITH_MECHANICS` in `ReturnSingleVehicle.ts`
- the skip lists in the equipment, device and crew-skill uploaders
- `FieldModifications/FieldModNames.tsx`, which maps each pair option's `imgName` to its in-game display name, keyed by pair prefix

**Idempotency differs by uploader.** `FieldMods` upserts with `bulkWrite` on `key`/`role`, `UploadDB` upserts with `bulkWrite` `replaceOne` on `xmlId` (unique index), and `UploadT11Modifications` does the same on `vehicleXmlId`, so all three are safe to re-run. `UploadDB` stores a `contentHash` (sha256 of the key-sorted upload payload, [src/utils/contentHash.ts](src/utils/contentHash.ts)) on every vehicle and only rewrites vehicles whose hash changed. The payload is built in [src/VehiclePayload.ts](src/VehiclePayload.ts) and the old/new value diff in [src/VehicleChanges.ts](src/VehicleChanges.ts). It never deletes vehicles that left the game, it only reports them. `Equipments`, `UploadDevices` and `UploadCrewSkills` call `new Model(...).save()`, so re-running them creates duplicate documents unless the collection is cleared first.

**Fail loudly on XML structure changes.** The field-modification parsers deliberately `throw` when the XML has an unexpected shape, for example a pair without exactly 2 options or a price tag without exactly one currency marker. The goal is that a game patch which changes the format stops the seed instead of writing wrong data. Follow the same approach in new parsers.

**Layers.** Domain and raw-XML types live in `src/@Types/` and `FieldModifications/FieldMod.types.ts`. Mongoose schemas live in `src/models/`; field-mod input and DB types sit next to their schemas in `src/models/FieldMods/`. The tier 11 upgrades are the exception: their raw and DB types are both in `FieldModifications/T11Modifications/T11Modification.types.ts`. `src/Classes/` holds small builder classes (`BaseEquipment`, `Equipment`, `Devices`, `CrewSkills`) that normalize XML modifiers before they are saved.

## Path aliases

The aliases are defined in `tsconfig.json` and resolved at runtime by `tsconfig-paths/register`, which is set in the `ts-node.require` field of `tsconfig.json`:

| Alias             | Resolves to                           |
| ----------------- | ------------------------------------- |
| `@/*`             | repo root (so `@/src/...` also works) |
| `@Utils/*`        | `src/utils`                           |
| `@Types/*`        | `src/@Types`                          |
| `@Models/*`       | `src/models`                          |
| `@VehicleParts/*` | `src/VehicleParts`                    |
| `@/Classes/*`     | `src/Classes`                         |
| `@/Config/*`      | `src/config`                          |
| `@XML/*`          | `XML`                                 |

## Code style

Code uses 3-space indentation, no semicolons, single quotes and trailing commas. Commit messages are short imperative sentences ("Add …", "Create …", "Fix …").

## Testing

- Tests live in `__tests__/` and mirror the feature layout.
