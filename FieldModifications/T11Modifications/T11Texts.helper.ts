import { readFile } from 'fs/promises'
import xmlParser from '@Utils/xmlParser'

import type { RawT11TranslationFile } from './T11Modification.types'

const TRANSLATIONS_PATH = './XML/veh_skill_tree.xml'

/** Translation key → text, e.g. "tooltips/title/g187_mechanic_1" → "Auxiliary Gun Rammer" */
export type T11Texts = Map<string, string>

/**
 * "by {colorTagOpen}{value}%{colorTagClose}." → "by {value}%."
 * The file contains "&amp;nbsp;", which the parser turns into a literal "&nbsp;"
 */
function cleanText(text: string): string {
   return text.replace(/\{colorTag(?:Open|Close)\}/g, '').replaceAll('&nbsp;', '\u00A0')
}

/** parseXMLFile can't load this file: its root tag is <translations>, not the file name */
export default async function loadT11Texts(): Promise<T11Texts> {
   const xml = await readFile(TRANSLATIONS_PATH, 'utf-8')
   const { translations } = xmlParser.parse(xml) as RawT11TranslationFile
   if (!translations) {
      throw new Error(`${TRANSLATIONS_PATH}: missing <translations> root tag`)
   }

   const texts: T11Texts = new Map()
   for (const { '@_key': key, '#text': text } of translations.entry) {
      if (text === undefined) continue
      texts.set(key, cleanText(text))
   }
   return texts
}
