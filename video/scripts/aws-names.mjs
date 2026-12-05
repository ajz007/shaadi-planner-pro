// The names of this project's video resources in AWS, shared by the deploy
// and sample scripts. Everything starts with "spp-video" (see video/aws/README.md).
import { GetCallerIdentityCommand, STSClient } from '@aws-sdk/client-sts'
import { VERSION } from 'remotion/version'

export const prefix = 'spp-video'

export async function videoResources() {
  const region = process.env.AWS_VIDEO_REGION || process.env.AWS_REGION
  if (!region) throw new Error('Set AWS_REGION (the shop bucket region, for example us-west-1).')
  const { Account: account } = await new STSClient({ region }).send(new GetCallerIdentityCommand({}))
  const bucketName = `${prefix}-${account}-${region}`
  return {
    region, account, bucketName,
    roleName: `${prefix}-lambda-role`,
    siteName: prefix,
    functionName: `${prefix}-render-${VERSION.replaceAll('.', '-')}`,
    // Where deploySite puts the compositions for siteName.
    serveUrl: `https://${bucketName}.s3.${region}.amazonaws.com/sites/${prefix}/index.html`,
  }
}
