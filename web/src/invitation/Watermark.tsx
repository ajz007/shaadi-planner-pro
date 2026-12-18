import type { InvitationContent } from './model'
import { photoUrl } from './photos'
import './watermark.css'

// The couple photo as a watermark over the first screen of any design. It is
// drawn in black and white and blended with soft-light, so it takes on the
// colours of the design beneath it, and its edges fade out, so it reads as
// part of the art rather than a photo on top. It never takes clicks.
export function Watermark({ content }: { content: InvitationContent }) {
  const photo = content.couplePhoto
  if (!photo || content.couplePhotoStyle !== 'watermark') return null
  return <div className="inv-watermark" aria-hidden="true">
    <img src={photoUrl(photo.name)} alt="" decoding="async" style={{ objectPosition: photo.focusX + '% ' + photo.focusY + '%' }} />
  </div>
}
