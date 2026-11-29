/**
 * @description Name segments that mark special-mode / training vehicle files.
 * A file is excluded when one of its `_`-separated name segments equals a token exactly,
 * e.g. `LE` excludes `It13_Progetto_M35_mod_46_LE` but not `F137_LEOX`.
 */
export const notToIncludeFileNames = [
   'bob',
   'Dummy',
   'MapsTraining',
   '7x7',
   'IGR',
   'FL',
   'FR',
   'CN',
   'NewOnBoarding',
   'StoryModeStealth',
   'StoryModeHard',
   'StoryMode',
   'fallout',
   'GrandFinal',
   'SH',
   'SHXXI',
   'LE',
   'CO',
   'CFE',
   'Pillbox',
   'Bomber',
   'cl',
]

/**
 * @description Key value pair of file name starts with and nation
 * @param key nation
 * @param value file name starts with the letter in XML folder
 */
export const fileNameStartsWithByNations = {
   germany: 'G',
   ussr: 'R',
   usa: 'A',
   france: 'F',
   uk: 'GB',
   china: 'Ch',
   japan: 'J',
   czech: 'Cz',
   poland: 'Pl',
   sweden: 'S',
   italy: 'It',
}
