// The published invitation as the Go app sends it with each render
// (videoSnapshot in internal/workspace/workspace_video.go). The planner
// compositions mount the family's own template with it.
import type { InvitationContent, InvitationEvent } from '../../../web/src/invitation/model'
import { iconFor } from '../../../web/src/invitation/names'
import { labels } from './labels'

export type VideoLanguage = keyof typeof labels

export type PlannerSnapshot = {
  weddingName: string
  // The guest page heading, which templates fall back to for the couple's names.
  heading?: string
  // ISO date of the wedding, e.g. "2027-02-14".
  weddingDate: string
  timeZone: string
  templateId: string
  templateOptions: Record<string, unknown>
  content: InvitationContent
  // Guest-visible functions, in date order.
  events: InvitationEvent[]
  // A one-time URL (or a data: URL) of the couple photo, if there is one.
  photo?: string
  // Language of the closing card. The invitation itself appears as typed.
  language: VideoLanguage
  // When the render was requested (Unix ms): the countdown counts from it.
  renderedAt?: number
  // Previews made before the family has paid carry a visible preview mark.
  watermark?: boolean
  // The invitation's public link, for invitation-only weddings: the invite
  // video ends with it and a QR code, as there are no household RSVP links.
  shareUrl?: string
}

export const locales: Record<VideoLanguage, string> = { english: 'en-IN', hindi: 'hi-IN', tamil: 'ta-IN', telugu: 'te-IN' }

// The ceremony venue, or the last function's, stands in for the city.
export function mainPlace(snapshot: PlannerSnapshot) {
  const main = snapshot.events.find(event => iconFor(event, snapshot.content.events[event.id]) === 'pheras')
  return (main ?? snapshot.events[snapshot.events.length - 1])?.place ?? ''
}
