// Fallback fonts for Indian scripts in the planner's videos.
//
// Templates style text with Latin display fonts and load an Indic font only
// for a few elements (the shloka). A function or name typed in Hindi, Tamil
// and so on falls back to the system's fonts, which phones have but the
// render's minimal Linux doesn't: it would draw empty boxes. So the video
// loads Noto fonts for the scripts a wedding actually uses and appends them
// to every text element's font stack, after the design's own fonts.
import { loadFont as bengali } from '@remotion/google-fonts/NotoSerifBengali'
import { loadFont as devanagari } from '@remotion/google-fonts/NotoSerifDevanagari'
import { loadFont as gujarati } from '@remotion/google-fonts/NotoSerifGujarati'
import { loadFont as gurmukhi } from '@remotion/google-fonts/NotoSerifGurmukhi'
import { loadFont as kannada } from '@remotion/google-fonts/NotoSerifKannada'
import { loadFont as malayalam } from '@remotion/google-fonts/NotoSerifMalayalam'
import { loadFont as tamil } from '@remotion/google-fonts/NotoSerifTamil'
import { loadFont as telugu } from '@remotion/google-fonts/NotoSerifTelugu'

const weights: ('500' | '700')[] = ['500', '700']
const scripts = [
  { range: /[\u0900-\u097F]/, load: () => devanagari('normal', { weights, subsets: ['devanagari'] }) },
  { range: /[\u0980-\u09FF]/, load: () => bengali('normal', { weights, subsets: ['bengali'] }) },
  { range: /[\u0A00-\u0A7F]/, load: () => gurmukhi('normal', { weights, subsets: ['gurmukhi'] }) },
  { range: /[\u0A80-\u0AFF]/, load: () => gujarati('normal', { weights, subsets: ['gujarati'] }) },
  { range: /[\u0B80-\u0BFF]/, load: () => tamil('normal', { weights, subsets: ['tamil'] }) },
  { range: /[\u0C00-\u0C7F]/, load: () => telugu('normal', { weights, subsets: ['telugu'] }) },
  { range: /[\u0C80-\u0CFF]/, load: () => kannada('normal', { weights, subsets: ['kannada'] }) },
  { range: /[\u0D00-\u0D7F]/, load: () => malayalam('normal', { weights, subsets: ['malayalam'] }) },
]

// Loads the fonts for every script in the text and returns the stack to
// append, e.g. "'Noto Serif Devanagari', 'Noto Serif Tamil'".
export async function loadIndicFonts(text: string) {
  const fonts = scripts.filter(script => script.range.test(text)).map(script => script.load())
  await Promise.all(fonts.map(font => font.waitUntilDone()))
  return fonts.map(font => `'${font.fontFamily}'`).join(', ')
}

// Appends the fallback stack to each element that draws text. Reads every
// style first, then writes, so the page lays out once.
export function addIndicFallback(root: Element, stack: string) {
  if (!stack) return
  const elements = [root, ...root.querySelectorAll('*')].filter(element =>
    element instanceof HTMLElement || element instanceof SVGElement)
  const families = elements.map(element => getComputedStyle(element).fontFamily)
  elements.forEach((element, i) => {
    if (!families[i].includes(stack)) (element as HTMLElement | SVGElement).style.fontFamily = `${families[i]}, ${stack}`
  })
}
