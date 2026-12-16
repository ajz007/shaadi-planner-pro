import { useId } from 'react'
import type { EventStyle, InvitationContent, SectionKey } from './model'
import { photoUrl } from './photos'
import type { InvitationPhoto } from './photos'
import './extras.css'

// Sections every template shows the same way, from the family's own photos
// and story: Our story after the couple, the gallery before the closing, and
// the monogram at the end. Each appears only when the family has added it,
// and takes its colours and fonts from the template around it.

type Frame = 'arch' | 'polaroid' | 'oval'

function FramedPhoto({ photo, frame, caption }: { photo: InvitationPhoto; frame: Frame; caption?: string }) {
  return <figure className={'inv-x-frame is-' + frame}>
    <img src={photoUrl(photo.name)} alt="" loading="lazy" decoding="async"
      style={{ objectPosition: photo.focusX + '% ' + photo.focusY + '%' }} />
    {caption && <figcaption>{caption}</figcaption>}
  </figure>
}

// What to wear and a photo, shown in a function's card under its subtitle.
export function FunctionDetails({ style }: { style?: EventStyle }) {
  if (!style?.attire && !style?.photo) return null
  return <div className="inv-x-function">
    {style.photo && <FramedPhoto photo={style.photo} frame="arch" />}
    {style.attire && <p className="inv-x-attire"><span>Attire</span> {style.attire}</p>}
  </div>
}

function Story({ chapters }: { chapters: NonNullable<InvitationContent['story']> }) {
  const heading = useId()
  return <section className="inv-x-section inv-x-story" aria-labelledby={heading}>
    <h2 id={heading}>Our story</h2>
    <ol>
      {chapters.map((chapter, i) => <li key={i}>
        {chapter.photo && <FramedPhoto photo={chapter.photo} frame={i % 2 ? 'oval' : 'polaroid'} />}
        <div>
          {(chapter.when || chapter.place) && <p className="inv-x-when">{[chapter.when, chapter.place].filter(Boolean).join(' · ')}</p>}
          {chapter.text && <p className="inv-x-text">{chapter.text}</p>}
        </div>
      </li>)}
    </ol>
  </section>
}

function Gallery({ photos }: { photos: InvitationPhoto[] }) {
  const heading = useId()
  return <section className="inv-x-section inv-x-gallery" aria-labelledby={heading}>
    <h2 id={heading}>Moments</h2>
    <ul>
      {photos.map((photo, i) => <li key={photo.name + i}>
        <a href={photoUrl(photo.name)} target="_blank" rel="noopener" aria-label={'Open photo ' + (i + 1) + ' of ' + photos.length}>
          <img src={photoUrl(photo.name)} alt="" loading="lazy" decoding="async"
            style={{ objectPosition: photo.focusX + '% ' + photo.focusY + '%' }} />
        </a>
      </li>)}
    </ul>
  </section>
}

// Rendered after each section of a template. Our story follows the couple
// (or the first section), the gallery comes just before the closing, and
// the monogram ends the invitation.
export function ExtraSections({ after, order, content }: { after: SectionKey; order: SectionKey[]; content: InvitationContent }) {
  const story = content.story?.filter(chapter => chapter.text || chapter.photo || chapter.when || chapter.place) ?? []
  const gallery = content.gallery ?? []
  const monogram = content.monogram?.trim()
  if (!story.length && !gallery.length && !monogram) return null
  const closing = order.indexOf('closing')
  const storyAfter = order.includes('couple') ? 'couple' : order[0]
  const galleryAfter = closing > 0 ? order[closing - 1] : order[order.length - 1]
  const last = closing >= 0 ? 'closing' : order[order.length - 1]
  return <>
    {after === storyAfter && story.length > 0 && <Story chapters={story} />}
    {after === galleryAfter && gallery.length > 0 && <Gallery photos={gallery} />}
    {after === last && monogram && <div className="inv-x-monogram" role="img" aria-label={'Monogram ' + monogram}>
      <span aria-hidden="true">{monogram}</span>
    </div>}
  </>
}
