import type { InvitationContent, StoryChapter } from '../invitation/model'
import { photoUrl } from '../invitation/photos'
import { Field } from './fields'
import { PhotoField } from './PhotoField'

const maxChapters = 5
const maxGallery = 8

// Our story: up to five moments, each a when, a where, a line or two and a
// photo. Shown after the couple, only once a chapter has something in it.
export function StoryEditor({ path, story, onChange }: { path: string; story: StoryChapter[]; onChange: (story: StoryChapter[]) => void }) {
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
      <PhotoField path={path} label="Photo (optional)" hint="Shown beside this chapter." note={i === 0}
        photo={chapter.photo} onChange={photo => update(i, { ...chapter, photo })} />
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

// The gallery (up to eight photos, before the closing) and the monogram
// (at the end). Each shows only once the family adds it.
export function GalleryEditor({ path, content, onChange }: {
  path: string; content: InvitationContent; onChange: (patch: Partial<InvitationContent>) => void
}) {
  const gallery = content.gallery ?? []
  const suggested = initials(content)
  return <>
    <fieldset className="inv-editor-box">
      <legend>Gallery ({gallery.length} of {maxGallery})</legend>
      <p className="inv-editor-hint">Pre-wedding shoot or favourite photos, shown as a grid before the closing.</p>
      {gallery.length > 0 && <ul className="inv-gallery-editor">
        {gallery.map((photo, i) => <li key={photo.name + i}>
          <img src={photoUrl(photo.name)} alt={'Gallery photo ' + (i + 1)} />
          <div className="focus-actions">
            {i > 0 && <button type="button" className="focus-secondary" aria-label={'Move photo ' + (i + 1) + ' earlier'}
              onClick={() => onChange({ gallery: gallery.map((item, j) => j === i - 1 ? gallery[i] : j === i ? gallery[i - 1] : item) })}>←</button>}
            <button type="button" className="focus-secondary" onClick={() => onChange({ gallery: gallery.filter((_, j) => j !== i) })}>Remove</button>
          </div>
        </li>)}
      </ul>}
      {gallery.length < maxGallery && <PhotoField path={path} label="Add a photo" hint="Each photo uploads straight away; it reaches guests when you publish."
        onChange={photo => photo && onChange({ gallery: [...gallery, photo] })} />}
    </fieldset>
    <fieldset className="inv-editor-box">
      <legend>Monogram</legend>
      <p className="inv-editor-hint">Your initials in a ring at the end of the invitation. Leave it empty to skip it.</p>
      <div className="inv-editor-grid">
        <Field label="Monogram" value={content.monogram ?? ''} onChange={monogram => onChange({ monogram })} max={8} placeholder={suggested || 'A & M'} />
      </div>
      {suggested && content.monogram !== suggested && <div className="focus-actions">
        <button type="button" className="focus-secondary" onClick={() => onChange({ monogram: suggested })}>Use {suggested}</button>
      </div>}
    </fieldset>
  </>
}
