import { useId } from 'react'
import type { EventStyle, InvitationContent, SectionKey } from './model'
import './extras.css'

// Sections every template shows the same way: Our story after the couple and
// the monogram at the end, plus the attire line in each function's card. Each
// appears only when the family has added it, and takes its colours and fonts
// from the template around it.
//
// Family photos stay out of these sections: plain photos looked pasted onto
// the painted designs. Gallery, story and function photos the content may
// still hold are not shown, and the server leaves them out for guests.

// What to wear, shown in a function's card under its subtitle.
export function FunctionDetails({ style }: { style?: EventStyle }) {
  if (!style?.attire) return null
  return <div className="inv-x-function">
    <p className="inv-x-attire"><span>Attire</span> {style.attire}</p>
  </div>
}

function Story({ chapters }: { chapters: NonNullable<InvitationContent['story']> }) {
  const heading = useId()
  return <section className="inv-x-section inv-x-story" aria-labelledby={heading}>
    <h2 id={heading}>Our story</h2>
    <ol>
      {chapters.map((chapter, i) => <li key={i}>
        {(chapter.when || chapter.place) && <p className="inv-x-when">{[chapter.when, chapter.place].filter(Boolean).join(' · ')}</p>}
        {chapter.text && <p className="inv-x-text">{chapter.text}</p>}
      </li>)}
    </ol>
  </section>
}

// Rendered after each section of a template. Our story follows the couple
// (or the first section) and the monogram ends the invitation.
export function ExtraSections({ after, order, content }: { after: SectionKey; order: SectionKey[]; content: InvitationContent }) {
  const story = content.story?.filter(chapter => chapter.text || chapter.when || chapter.place) ?? []
  const monogram = content.monogram?.trim()
  if (!story.length && !monogram) return null
  const closing = order.indexOf('closing')
  const storyAfter = order.includes('couple') ? 'couple' : order[0]
  const last = closing >= 0 ? 'closing' : order[order.length - 1]
  return <>
    {after === storyAfter && story.length > 0 && <Story chapters={story} />}
    {after === last && monogram && <div className="inv-x-monogram" role="img" aria-label={'Monogram ' + monogram}>
      <span aria-hidden="true">{monogram}</span>
    </div>}
  </>
}
