import { WeddingWorkspace } from './Workspace'
import type { WeddingLayout } from './Workspace'
import { WorkspacePreview } from './WorkspaceData'
import { needsReply } from './WorkspaceGuests'
import { sampleWedding } from './sampleWedding'
import workbook from './workbook-demo.json'

const weddingId = 'sample-wedding'
const prefix = '/api/workspace/weddings/' + weddingId + '/'
const { plan, guests, pickups, records } = sampleWedding(weddingId, workbook.tables)

export const sampleOverview = {
  name: plan.wedding.name,
  date: plan.wedding.date,
  awaitingReplies: guests.filter(needsReply).length,
  pickupsToConfirm: pickups.filter(pickup => pickup.driverConfirmed === 'No').length,
  sangeet: plan.functions.find(event => event.name === 'Sangeet')!,
  timeZone: plan.wedding.timeZone,
}

async function sampleFetch(url: string, options?: RequestInit) {
  options?.signal?.throwIfAborted()
  if (options?.method && options.method !== 'GET') {
    return Response.json({ error: 'Open your own wedding to save changes.' }, { status: 403 })
  }
  const data = url.startsWith(prefix) ? records.get(url.slice(prefix.length)) : undefined
  return data === undefined ? Response.json({ error: 'This record is unavailable in the sample wedding.' }, { status: 404 })
    : Response.json(data)
}

export function WorkspaceDemo({ section, layout, guestSearch, awaitingReply }: {
  section?: string; layout?: WeddingLayout; guestSearch: string; awaitingReply: boolean
}) {
  return <WorkspacePreview.Provider value={sampleFetch}>
    <WeddingWorkspace plan={plan} refresh={async () => undefined} section={section} layout={layout}
      guestSearch={guestSearch} awaitingReply={awaitingReply} />
  </WorkspacePreview.Provider>
}
