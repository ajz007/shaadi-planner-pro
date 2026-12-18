import type { InvitationContent, StoryChapter } from '../invitation/model'
import { Field } from './fields'

const maxChapters = 5

// Our story: up to five moments, each a when, a where and a
// line or two. Shown after the couple, only once a chapter has something in it.
export function StoryEditor({ story, onChange }: { story: StoryChapter[]; onChange: (story: StoryChapter[]) => void }) {
  const update = (index: number, chapter: StoryChapter) => onChange(story.map((item, i) => i === index ? chapter : item))
  return <>
    <p>Tell guests how you met, the proposal, a favourite trip. Keep each chapter to a line or two.</p>
    {story.map((chapter, i) => <fieldset className="inv-editor-box" key={i}>
      <legend>Chapter {i + 1}</legend>
      <div className="inv-editor-grid">
        <Field label="When" value={chapter.when} onChange={when => update(i, { ...chapter, when })} max={40} placeholder="March 2019" />
        <Field label="Where" value={chapter.place} onChange={place => update(i, { ...chapter, place })} max={60} placeholder="Pune" />
      </div>
      <Field label="What happened" rows={2} value={chapter.text} onChange={text => update(i, { ...chapter, text })} max={240}
        placeholder="We met at a friend’s Diwali party and talked until the lamps went out." />
      <div className="focus-actions">
        <button type="button" className="focus-secondary" onClick={() => onChange(story.filter((_, index) => index !== i))}>Remove chapter</button>
      </div>
    </fieldset>)}
    {story.length < maxChapters && <div className="focus-actions">
      <button type="button" className="focus-secondary" onClick={() => onChange([...story, { when: '', place: '', text: '' }])}>
        {story.length ? 'Add another chapter' : 'Add the first chapter'}</button>
    </div>}
  </>
}

// Initials such as "A & M" from the couple's names, in the order shown.
function initials(content: InvitationContent) {
  const first = (name: string) => name.trim().charAt(0).toUpperCase()
  const [a, b] = content.brideFirst ? [content.bride.name, content.groom.name] : [content.groom.name, content.bride.name]
  return first(a) && first(b) ? first(a) + ' & ' + first(b) : ''
}

// The monogram, a ring with the couple's initials at the end of the
// invitation. It shows only once the family adds it.
export function MonogramEditor({ content, onChange }: { content: InvitationContent; onChange: (patch: Partial<InvitationContent>) => void }) {
  const suggested = initials(content)
  return <fieldset className="inv-editor-box">
    <legend>Monogram</legend>
    <p className="inv-editor-hint">Your initials in a ring at the end of the invitation. Leave it empty to skip it.</p>
    <div className="inv-editor-grid">
      <Field label="Monogram" value={content.monogram ?? ''} onChange={monogram => onChange({ monogram })} max={8} placeholder={suggested || 'A & M'} />
    </div>
    {suggested && content.monogram !== suggested && <div className="focus-actions">
      <button type="button" className="focus-secondary" onClick={() => onChange({ monogram: suggested })}>Use {suggested}</button>
    </div>}
  </fieldset>
}
