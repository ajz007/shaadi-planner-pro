// Publishes the video compositions to AWS Lambda for the planner's WhatsApp
// videos. Used by .github/workflows/video-lambda.yml; can also be run by hand
// with the deploy identity's credentials in the environment:
//
//   AWS_REGION=us-west-1 npm run deploy:lambda
//
// Every resource is named with the "spp-" prefix so it stays apart from
// other projects in the same AWS account (see video/aws/README.md):
//   bucket    spp-video-<account>-<region>
//   function  spp-video-render-<remotion version>
//   role      spp-video-lambda-role (created once by hand)
//   site      spp-video (the uploaded compositions)
//
// 1. Creates the bucket if needed and (re)applies its settings: no ACLs,
//    compositions under sites/ readable by the render's browser, sample
//    videos under samples/ readable by anyone, renders/ private and deleted
//    after 30 days.
// 2. Deploys the render function (reused if it already exists).
// 3. Uploads the compositions over the previous upload, so new designs go
//    live without an app deploy.
// Prints the SHAADI_VIDEO_* values the app needs.
import { appendFileSync } from 'node:fs'
import path from 'node:path'
import {
  CreateBucketCommand, HeadBucketCommand, PutBucketLifecycleConfigurationCommand, PutBucketOwnershipControlsCommand,
  PutBucketPolicyCommand, PutBucketTaggingCommand, PutPublicAccessBlockCommand, S3Client,
} from '@aws-sdk/client-s3'
import { deleteFunction, deployFunction, deploySite, getFunctionInfo } from '@remotion/lambda'
import { webpackOverride } from '../webpack-override.mjs'
import { videoResources } from './aws-names.mjs'

const { region, account, bucketName, roleName, siteName, functionName } = await videoResources()
// How long finished videos are kept. The app treats older files as gone.
const keepDays = 30
const tags = [{ Key: 'project', Value: 'spp' }, { Key: 'purpose', Value: 'whatsapp-video' }]

const s3 = new S3Client({ region })
try {
  await s3.send(new HeadBucketCommand({ Bucket: bucketName }))
} catch (error) {
  if (error?.$metadata?.httpStatusCode !== 404) throw error
  await s3.send(new CreateBucketCommand({ Bucket: bucketName,
    ...(region === 'us-east-1' ? {} : { CreateBucketConfiguration: { LocationConstraint: region } }) }))
  console.log(`created bucket ${bucketName}`)
}
await s3.send(new PutBucketOwnershipControlsCommand({ Bucket: bucketName,
  OwnershipControls: { Rules: [{ ObjectOwnership: 'BucketOwnerEnforced' }] } }))
// ACLs stay blocked; the bucket policy below is the only public access.
await s3.send(new PutPublicAccessBlockCommand({ Bucket: bucketName, PublicAccessBlockConfiguration: {
  BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: false, RestrictPublicBuckets: false } }))
// The render's headless browser loads the compositions over HTTPS, and the
// public pages play the sample videos (scripts/render-samples.mjs), so
// sites/ and samples/ are public. Neither holds family data: the samples are
// the fictional Aarav & Meera wedding.
await s3.send(new PutBucketPolicyCommand({ Bucket: bucketName, Policy: JSON.stringify({
  Version: '2012-10-17',
  Statement: [
    { Sid: 'PublicVideoTemplates', Effect: 'Allow', Principal: '*', Action: 's3:GetObject',
      Resource: `arn:aws:s3:::${bucketName}/sites/*` },
    { Sid: 'PublicSampleVideos', Effect: 'Allow', Principal: '*', Action: 's3:GetObject',
      Resource: `arn:aws:s3:::${bucketName}/samples/*` },
  ],
}) }))
await s3.send(new PutBucketLifecycleConfigurationCommand({ Bucket: bucketName, LifecycleConfiguration: { Rules: [
  { ID: 'expire-renders', Status: 'Enabled', Filter: { Prefix: 'renders/' }, Expiration: { Days: keepDays },
    AbortIncompleteMultipartUpload: { DaysAfterInitiation: 1 } },
] } }))
await s3.send(new PutBucketTaggingCommand({ Bucket: bucketName, Tagging: { TagSet: tags } }))
console.log(`bucket ready: ${bucketName}`)

// 3 GB memory and 2 GB disk per invocation. A render is split across several
// invocations; the heaviest designs' invites ran past a 4-minute limit, so
// each may take up to 15 minutes (Lambda's maximum). Only time used is billed.
const settings = { memorySizeInMb: 3008, diskSizeInMb: 2048, timeoutInSeconds: 900 }

// Remotion won't redeploy over a function of the same name with other
// settings, and the deploy user may not edit one. Replace it under the same
// name, so the app's SHAADI_VIDEO_LAMBDA_FUNCTION stays right. Renders that
// start in the few seconds between fail and can be made again.
// (getFunctions lists only remotion-render-* names, so look ours up by name.)
const existing = await getFunctionInfo({ region, functionName }).catch(error => {
  if (error?.name === 'ResourceNotFoundException') return undefined
  throw error
})
if (existing && Object.entries(settings).some(([key, value]) => existing[key] !== value)) {
  await deleteFunction({ region, functionName })
  console.log(`replacing ${functionName}: its memory, disk or time limit changed`)
}

const { alreadyExisted } = await deployFunction({
  region,
  functionName,
  customRoleArn: `arn:aws:iam::${account}:role/${roleName}`,
  ...settings,
  createCloudWatchLogGroup: true,
  cloudWatchLogRetentionPeriodInDays: 14,
})
console.log(alreadyExisted ? `function already deployed: ${functionName}` : `deployed function: ${functionName}`)

const { serveUrl } = await deploySite({
  entryPoint: path.resolve('src/index.ts'),
  bucketName,
  region,
  siteName,
  // ACLs are disabled on the bucket; the bucket policy makes sites/ readable.
  privacy: 'no-acl',
  options: { webpackOverride, bypassBucketNameValidation: true },
})
console.log(`uploaded site: ${serveUrl}`)

const env = [`SHAADI_VIDEO_LAMBDA_FUNCTION=${functionName}`, `SHAADI_VIDEO_SERVE_URL=${serveUrl}`,
  `SHAADI_VIDEO_BUCKET=${bucketName}`, `SHAADI_VIDEO_REGION=${region}`]
console.log('\nSet these on the app if they changed:\n' + env.join('\n'))
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, ['### WhatsApp video renderer deployed', '',
    'Set these on the app (Railway) if they changed:', '', '```', ...env, '```', ''].join('\n'))
}
