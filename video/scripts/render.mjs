// Renders wedding videos to MP4.
//
//   npm run render                              all sample compositions
//   npm run render -- invite-hindi              one composition
//   npm run render -- invite-english --photo ~/couple.jpg --props my-wedding.json
//   npm run render -- --stills                  key frames as PNGs, for checking layouts
//   npm run render -- template-invite --template kerala-kasavu --stills
//   npm run render -- template-invite --template all --stills --frames 0,300,890
//
// --props takes a JSON file with props to override (WeddingVideoProps for the
// sample designs, a planner snapshot for template-*).
// --photo uses a local couple photo. --template picks the planner design;
// --template all renders every design.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { bundle } from '@remotion/bundler'
import { renderMedia, renderStill, selectComposition, getCompositions } from '@remotion/renderer'
import { webpackOverride } from '../webpack-override.mjs'

const args = process.argv.slice(2)
const option = name => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : undefined }
const flag = name => { const i = args.indexOf(name); return i >= 0 ? (args.splice(i, 1), true) : false }

const stills = flag('--stills')
const frameList = option('--frames')?.split(',').map(Number)
const propsFile = option('--props')
const photo = option('--photo')
const template = option('--template')
const overrides = propsFile ? JSON.parse(readFileSync(propsFile, 'utf8')) : {}
const designsFolder = '../web/src/invitation/templates'
const designs = template === 'all'
  ? readdirSync(designsFolder).filter(id => existsSync(path.join(designsFolder, id, 'Template.tsx')))
  : [template]
// The planner compositions take the photo inline, as the app's one-time link would.
const photoData = photo && `data:image/jpeg;base64,${readFileSync(photo).toString('base64')}`
if (photo) {
  const name = 'local-photo' + path.extname(photo).toLowerCase()
  copyFileSync(photo, path.join('public', name))
  overrides.photo = name
}

mkdirSync('out', { recursive: true })
const serveUrl = await bundle({ entryPoint: path.resolve('src/index.ts'), webpackOverride })
const all = await getCompositions(serveUrl, { inputProps: overrides })
const wanted = args.length ? all.filter(c => args.includes(c.id)) : all
if (!wanted.length) throw new Error('No composition matches. Available: ' + all.map(c => c.id).join(', '))

const jobs = wanted.flatMap(({ id }) => id.startsWith('template-') ? designs.map(design => ({ id, design })) : [{ id }])
for (const { id, design } of jobs) {
  const planner = id.startsWith('template-')
  // The component receives the props resolved here, so every override goes in.
  const jobProps = { ...overrides, ...(design ? { templateId: design } : {}), ...(planner && photoData ? { photo: photoData } : {}) }
  const composition = await selectComposition({ serveUrl, id, inputProps: jobProps })
  const inputProps = { ...composition.defaultProps, ...jobProps }
  // The planner compositions are phone-sized (360 × 640) and render at 3×.
  const scale = planner ? 3 : 1
  if (stills) {
    const frames = frameList ?? (planner
      ? (id.includes('invite') ? [0, 80, 120, 250, 400, 550, 700, 800, 890] : [0, 50, 90, 200, 300, 400])
      : id.includes('invite') ? [60, 250, 470, 690, 860] : [70, 230, 420])
    for (const frame of frames) {
      const output = `out/${id}${design ? '-' + design : ''}-${frame}.png`
      await renderStill({ composition, serveUrl, output, frame, inputProps, scale })
      console.log('wrote', output)
    }
    continue
  }
  const output = `out/${id}${design ? '-' + design : ''}.mp4`
  const started = Date.now()
  let shown = -1
  await renderMedia({
    composition, serveUrl, codec: 'h264', outputLocation: output, inputProps, scale,
    // WhatsApp re-encodes anything large; a moderate CRF keeps files small
    // while staying sharp on phones.
    crf: 23, pixelFormat: 'yuv420p', x264Preset: 'medium',
    onProgress: ({ progress }) => {
      const tenth = Math.floor(progress * 10)
      if (tenth > shown) { shown = tenth; process.stdout.write(`${id} ${tenth * 10}%\n`) }
    },
  })
  console.log(`wrote ${output} in ${((Date.now() - started) / 1000).toFixed(1)}s`)
}
