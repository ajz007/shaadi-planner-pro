// The couple photo's address for an <img>. A photo the family has just picked
// in the studio is still base64 on the page, and so is the photo the video
// render fetches; a saved one is served from /media/photos/.
export function coverPhotoSrc(design: { coverPhoto?: string; coverPhotoUrl?: string }) {
  return design.coverPhoto ? 'data:image/jpeg;base64,' + design.coverPhoto : design.coverPhotoUrl || undefined
}
