import fs from 'fs'
import path from 'path'
import xmlParser from '@Utils/xmlParser'

import fetchMetaData from '@Utils/fetchMetaData'

import { fileNameStartsWithByNations } from '@Utils/consts'

import type { NationType } from '@Types/Vehicle'

import ReturnSingleVehicle from '@/src/ReturnSingleVehicle'
import UploadDB from './src/UploadDB'
// import Equipments from '@/src/VehicleEquipments/GetEquipments'
// import ReturnDevices from '@/src/VehicleEquipments/ReturnDeluxeDevices'
// import UploadCrewSkills from './CrewSkills/UploadCrewSkills'
// import FieldMods from './FieldModifications/FieldMods'
import T11Trees from './FieldModifications/T11Modifications/T11Trees.helper'
import UploadT11Modifications from './FieldModifications/T11Modifications/UploadT11Modifications'

import ReadXML from '@/Classes/ReadXML'

const startTime = performance.now()
async function Main() {
   for (const nation of Object.keys(fileNameStartsWithByNations)) {
      console.log(
         `\x1b[33mThe \x1b[32m${nation.toUpperCase()} \x1b[33mnation \x1b[33mhas \x1b[33mbeen \x1b[33mstarted \x1b[33mto \x1b[33mprocess \x1b[32m---------------------------\x1b[0m`,
      )

      const fetchedJSONByNation = await fetchMetaData(nation)
      const readXml = new ReadXML(nation as NationType)
      const nationXmlFiles = readXml.returnNationXMLFiles()

      for (const file of nationXmlFiles) {
         const filePath = path.join(readXml.nationSourceXMLDirectory, file)
         const xmlString = fs.readFileSync(filePath, 'utf-8')
         const fileName = path.basename(filePath)

         const convertedRawJSON = xmlParser.parse(xmlString)

         const baseName = path.basename(fileName, '.xml') // "R19_IS-3"
         const parts = baseName.split('_') // ["R19", "IS-3"]
         // To get tank details -> REMOVE _siege_mode
         const withoutSiegeModeBaseName = parts
            .filter((name) => name !== 'siege' && name !== 'mode')
            .join('_')

         const vehicle = await ReturnSingleVehicle(
            convertedRawJSON,
            fileName,
            withoutSiegeModeBaseName,
            nation,
            readXml.nationSourceXMLDirectory,
            fetchedJSONByNation,
         )
         fs.writeFileSync(
            `${readXml.nationOutputJSONDirectory}/${baseName}.json`,
            JSON.stringify(vehicle, null, 2),
            'utf8',
         )
         console.log(`Wrote ${vehicle.name} tank to ${baseName}.json`)
      }
   }
}

// Main().then(() => {
//    const endTime = performance.now()
//    console.log(
//       `The XML -> JSON conversion has been ended in: ${((endTime - startTime) / 1000).toFixed(
//          3,
//       )} seconds, and ${((endTime - startTime) / 1000 / 60).toFixed(3)} minutes`,
//    )
// })

// FieldMods().then(() => {
//    const endTime = performance.now()
//    console.log(
//       `Field Modification DB upload process has been ended in: ${((endTime - startTime) / 1000).toFixed(
//          3,
//       )} seconds seconds, and ${((endTime - startTime) / 1000 / 60).toFixed(3)} minutes`,
//    )
// })

T11Trees().then((t11Trees) => {
   UploadT11Modifications()
})

// UploadT11Modifications().then(() => {
//    console.log('Tier 11 modifications have been uploaded to DB')
// })

// dryRun: true only writes the changelog to JSON/_changelog.
// Review it, then set dryRun: false to write to MongoDB.
// UploadDB({ dryRun: false }).then(() => {
//    const endTime = performance.now()
//    console.log(
//       `DB upload process has been ended in: ${((endTime - startTime) / 1000).toFixed(
//          3,
//       )} seconds seconds, and ${((endTime - startTime) / 1000 / 60).toFixed(3)} minutes`,
//    )
// })

// Equipments().then(() => {
//    console.log('Equipments have been uploaded to DB')
// })

// ReturnDevices().then(() => {
//    console.log('Deluxe devices have been uploaded to DB')
// })

// UploadCrewSkills()
//    .then(() => {
//       console.log('Crew skills have been uploaded to DB')
//    })
//    .catch((error) => console.error(error))
