// Renders a sample save-the-date and invite video for every invitation
// design, from the fictional Aarav & Meera wedding (sampleSnapshot), for the
// public /invitations and home pages. Runs in the deploy workflow after the
// compositions are uploaded; can also be run by hand with the deploy
// identity's credentials:
//
//   AWS_REGION=us-west-1 npm run render:samples
//
// Each video goes to samples/<design>/v<version>/<kind>.mp4, which the bucket
// policy makes public. A video that already exists is skipped, so a run only
// renders new designs and designs whose manifest version went up. To render
// them all again after an art change that kept the version, set
// SPP_RERENDER_SAMPLES=1. A sample that fails to render is reported as a
// warning and does not fail the run.
//
// The samples are 540 × 960 (scale 1.5), small enough to play on a landing
// page over mobile data; families' own videos stay 1080 × 1920.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { CopyObjectCommand, HeadObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getRenderProgress, renderMediaOnLambda } from '@remotion/lambda'
import { videoResources } from './aws-names.mjs'

const designsFolder = path.resolve('../web/src/invitation/templates')
const kinds = [
  { composition: 'template-save-the-date', file: 'save-the-date.mp4' },
  { composition: 'template-invite', file: 'invite.mp4' },
]
const rerender = process.env.SPP_RERENDER_SAMPLES === '1'

const { region, bucketName, functionName, serveUrl } = await videoResources()
const s3 = new S3Client({ region })

const designs = readdirSync(designsFolder)
  .filter(id => existsSync(path.join(designsFolder, id, 'Template.tsx')))
  .map(id => JSON.parse(readFileSync(path.join(designsFolder, id, 'manifest.json'), 'utf8')))
  .map(manifest => ({ id: manifest.id, version: manifest.version }))

async function exists(key) {
  try {
    await s3.send(new HeadObjectCommand({ Bucket: bucketName, Key: key }))
    return true
  } catch (error) {
    if (error?.$metadata?.httpStatusCode === 404) return false
    throw error
  }
}

async function render(composition, templateId, key) {
  const { renderId } = await renderMediaOnLambda({
    region, functionName, serveUrl, composition,
    inputProps: { templateId },
    codec: 'h264', imageFormat: 'jpeg', crf: 27, x264Preset: 'medium', scale: 1.5,
    // The bucket has ACLs disabled; the bucket policy makes samples/ public.
    privacy: 'no-acl',
    // The account's Lambda limit is shared with families' renders, so a
    // sample uses fewer functions than the app does (5).
    concurrency: 4,
    logLevel: 'warn',
    forceBucketName: bucketName,
    outName: { bucketName, key },
  })
  const deadline = Date.now() + 8 * 60 * 1000
  for (;;) {
    await new Promise(resolve => setTimeout(resolve, 3000))
    const progress = await getRenderProgress({ renderId, bucketName, functionName, region })
    if (progress.fatalErrorEncountered) throw new Error(progress.errors[0]?.message ?? 'render failed')
    if (progress.done) return progress.outputSizeInBytes ?? 0
    if (Date.now() > deadline) throw new Error('render took longer than 8 minutes')
  }
}

const failed = []
let rendered = 0
for (const design of designs) {
  for (const kind of kinds) {
    const key = `samples/${design.id}/v${design.version}/${kind.file}`
    if (!rerender && await exists(key)) continue
    try {
      const bytes = await render(kind.composition, design.id, key)
      // The key changes with the design's version, so browsers may keep it.
      await s3.send(new CopyObjectCommand({ Bucket: bucketName, Key: key, CopySource: `${bucketName}/${key}`,
        MetadataDirective: 'REPLACE', ContentType: 'video/mp4', CacheControl: 'public, max-age=31536000, immutable' }))
      rendered++
      console.log(`rendered ${key} (${Math.round(bytes / 1024)} KB)`)
    } catch (error) {
      failed.push(key)
      console.error(`failed ${key}: ${error.message}`)
    }
  }
}
console.log(`${rendered} sample videos rendered, ${designs.length * kinds.length - rendered - failed.length} already up to date`)
// Samples are for the public pages, not for families' videos, so one that
// fails is a warning on the run, not a failure: a failed check here would
// stop Railway deploying the app (it waits for CI). A failed sample is
// missing from S3, so the next run tries it again.
if (failed.length) {
  console.error(`${failed.length} failed: ${failed.join(', ')}`)
  for (const key of failed) console.log(`::warning title=Sample video not rendered::${key} failed; the next deploy will try it again`)
}
