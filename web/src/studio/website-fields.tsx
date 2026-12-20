// Editors for the wedding website: the sections shown below the invitation.
import type { Question, Stay, Website } from '../invitation/model'
import { Field, phonePattern } from './fields'

type Props = { website: Website; onChange: (website: Website) => void }

export const blankStay = (stay: Stay) => !(stay.name.trim() || stay.address.trim() || stay.mapUrl.trim() || stay.phone.trim() || stay.note.trim())
export const blankQuestion = (item: Question) => !(item.question.trim() || item.answer.trim())

// Drops empty rows before saving, and names the first incomplete one.
export function cleanWebsite(website: Website): Website {
  const stays = website.stays.filter(stay => !blankStay(stay))
  const questions = website.questions.filter(item => !blankQuestion(item))
  if (stays.some(stay => !stay.name.trim())) throw new Error('Each place to stay needs a name (Travel & stay).')
  if (stays.some(stay => stay.mapUrl.trim() && !/^https:\/\/[^\s/@]+/i.test(stay.mapUrl.trim())))
    throw new Error('Map links must start with https:// (Travel & stay).')
  if (questions.some(item => !item.question.trim() || !item.answer.trim())) throw new Error('Each question needs an answer (Questions).')
  return { ...website, stays, questions }
}

export function StoryEditor({ website, onChange }: Props) {
  return <>
    <p>A few lines about how you met, for guests who know only one of you. Leave it empty to skip this section.</p>
    <Field label="Heading" value={website.storyTitle} onChange={storyTitle => onChange({ ...website, storyTitle })} max={60} placeholder="Our story" />
    <Field label="Your story" rows={8} value={website.story} onChange={story => onChange({ ...website, story })} max={1500}
      placeholder="We met at a friend’s Diwali party in Pune…" hint="Up to 1,500 characters. Each line shows on its own line." />
  </>
}

export function TravelEditor({ website, onChange }: Props) {
  const stays = website.stays
  const update = (index: number, stay: Stay) => onChange({ ...website, stays: stays.map((item, i) => i === index ? stay : item) })
  return <>
    <Field label="Getting there" rows={4} value={website.travel} onChange={travel => onChange({ ...website, travel })} max={1000}
      placeholder="Nearest airport: Udaipur (UDR), 25 km. We’ll pick up guests arriving on 12 and 13 December."
      hint="Airports, stations, pickups and parking. Up to 1,000 characters." />
    {stays.map((stay, i) => <fieldset className="inv-editor-box" key={i}>
      <legend>Place to stay {i + 1}</legend>
      <div className="inv-editor-grid">
        <Field label="Name" value={stay.name} onChange={name => update(i, { ...stay, name })} max={100} placeholder="Hotel Lake View" />
        <Field label="Phone" type="tel" pattern={phonePattern} value={stay.phone} onChange={phone => update(i, { ...stay, phone })} max={20} placeholder="+91 294 XXX XXXX" />
      </div>
      <Field label="Address" value={stay.address} onChange={address => update(i, { ...stay, address })} max={300} />
      <Field label="Map link" type="url" value={stay.mapUrl} onChange={mapUrl => update(i, { ...stay, mapUrl })} max={2048}
        placeholder="https://maps.app.goo.gl/…" hint="Paste the Share link from Google Maps." />
      <Field label="Note" value={stay.note} onChange={note => update(i, { ...stay, note })} max={200} placeholder="Rooms held for our guests: mention the Sharma wedding" />
      <div className="focus-actions">
        <button type="button" className="focus-secondary" onClick={() => onChange({ ...website, stays: stays.filter((_, index) => index !== i) })}>Remove</button>
      </div>
    </fieldset>)}
    {stays.length < 6 && <div className="focus-actions">
      <button type="button" className="focus-secondary" onClick={() => onChange({ ...website, stays: [...stays, { name: '', address: '', mapUrl: '', phone: '', note: '' }] })}>
        Add a place to stay</button>
    </div>}
  </>
}

const sampleQuestions = ['Is there parking at the venue?', 'Are children welcome?', 'What should I wear?']

export function QuestionsEditor({ website, onChange }: Props) {
  const questions = website.questions
  const update = (index: number, item: Question) => onChange({ ...website, questions: questions.map((current, i) => i === index ? item : current) })
  return <>
    <p>Answer what guests usually ask, so fewer of them need to call. Up to eight questions.</p>
    {questions.map((item, i) => <fieldset className="inv-editor-box" key={i}>
      <legend>Question {i + 1}</legend>
      <Field label="Question" value={item.question} onChange={question => update(i, { ...item, question })} max={150}
        placeholder={sampleQuestions[i % sampleQuestions.length]} />
      <Field label="Answer" rows={3} value={item.answer} onChange={answer => update(i, { ...item, answer })} max={600} />
      <div className="focus-actions">
        <button type="button" className="focus-secondary" onClick={() => onChange({ ...website, questions: questions.filter((_, index) => index !== i) })}>Remove</button>
      </div>
    </fieldset>)}
    {questions.length < 8 && <div className="focus-actions">
      <button type="button" className="focus-secondary" onClick={() => onChange({ ...website, questions: [...questions, { question: '', answer: '' }] })}>Add a question</button>
    </div>}
  </>
}
