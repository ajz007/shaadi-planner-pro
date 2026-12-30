import type { ReactNode } from 'react'

// The videos for wedding planners. A video is linked only once it has its YouTube
// address here, so to publish one, upload it and paste its address. The how-to's
// address is also in workspace_professional_approved_mail.go, for the approval email.
export const plannerVideos = {
  howTo: 'https://youtu.be/5IhZUaCd4yc',
  request: '',
  app: '',
  excel: '',
  clash: '',
  staff: '',
  rsvp: '',
  rooms: '',
  vendors: '',
  late: '',
  client: '',
  template: '',
}
export type PlannerVideo = keyof typeof plannerVideos

export const plannerGuide = '/for-wedding-planners/getting-started'

export function PlannerVideoLink({ className }: { className?: string }) {
  return <a className={className} href={plannerVideos.howTo} target="_blank" rel="noreferrer">Watch how it works (2 min)</a>
}

// Inside the app the guide opens in its own tab, so nothing typed is lost.
export function PlannerGuideLink({ children = 'Step-by-step guide' }: { children?: ReactNode }) {
  return <a href={plannerGuide} target="_blank" rel="noreferrer">{children}</a>
}
