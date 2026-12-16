import type { CSSProperties } from 'react'

// A family photo in the invitation: its name in photo storage and the point
// to keep in view when a frame crops it, as percentages from left and top.
export type InvitationPhoto = { name: string; focusX: number; focusY: number }
export type PhotoFocus = { x: number; y: number }

export const photoUrl = (name: string) => '/media/photos/' + name + '.jpg'

// The couple photo's address for an <img>. A photo the family has just picked
// on the RSVP page is still base64, and so is the photo the video render
// fetches; a saved one is served from /media/photos/.
export function coverPhotoSrc(design: { coverPhoto?: string; coverPhotoUrl?: string }) {
  return design.coverPhoto ? 'data:image/jpeg;base64,' + design.coverPhoto : design.coverPhotoUrl || undefined
}

// Keeps the chosen point, usually the faces, in view in every frame.
export function coverPhotoStyle(design: { coverPhotoFocus?: PhotoFocus }): CSSProperties | undefined {
  const focus = design.coverPhotoFocus
  return focus && { objectPosition: focus.x + '% ' + focus.y + '%' }
}
