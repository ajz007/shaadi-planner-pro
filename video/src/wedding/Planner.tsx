// Compositions the planner renders on Lambda for real weddings: the family's
// own invitation design, from the snapshot the Go app sends.
import { TemplateVideo } from './TemplateVideo'
import { emptyWebsite } from '../../../web/src/invitation/model'
import type { PlannerSnapshot } from './snapshot'

export const PlannerSaveTheDate = (snapshot: PlannerSnapshot) => <TemplateVideo snapshot={snapshot} kind="save-the-date" />
export const PlannerInvite = (snapshot: PlannerSnapshot) => <TemplateVideo snapshot={snapshot} kind="invite" />

// A fictional wedding so the planner compositions preview in the studio.
// Change templateId to preview another design.
export const sampleSnapshot: PlannerSnapshot = {
  weddingName: 'Aarav & Meera', heading: '', weddingDate: '2027-02-14', timeZone: 'Asia/Kolkata',
  templateId: 'royal-scroll', templateOptions: {}, language: 'english',
  content: {
    groom: { honorific: 'Chi.', name: 'Aarav Sharma', shortName: '', parentLabel: 'Son of', parents: 'Shri Rajesh & Smt. Sunita Sharma' },
    bride: { honorific: 'Sau. Ka.', name: 'Meera Iyer', shortName: '', parentLabel: 'Daughter of', parents: 'Shri Venkat & Smt. Lakshmi Iyer' },
    brideFirst: false, symbols: ['shri'], invocation: '|| Shri Ganeshaya Namah ||', shloka: '', blessingIntro: '', deity: '',
    eldersIntro: '', elders: '', eldersNote: '', intro: 'With the blessings of our elders, we invite you to celebrate the wedding of',
    title: '', events: {}, families: [], dressCode: '', rsvpBy: '2027-02-01',
    contacts: [{ name: 'Rohan Sharma', role: "Groom's brother", phone: '9800000000' }],
    closing: 'Looking forward to your presence', regardsIntro: '', hosts: 'Rajesh & Sunita Sharma',
    website: emptyWebsite(),
  },
  events: [
    { id: 'a', name: 'Haldi', startsAt: '2027-02-12T04:30:00Z', durationMinutes: 120, place: 'Lake Pichola Lawns', address: 'Udaipur', mapUrl: '' },
    { id: 'b', name: 'Sangeet', startsAt: '2027-02-13T13:30:00Z', durationMinutes: 180, place: 'The Courtyard, Leela Palace', address: 'Udaipur', mapUrl: '' },
    { id: 'c', name: 'Wedding Pheras', startsAt: '2027-02-14T15:00:00Z', durationMinutes: 120, place: 'Jag Mandir, Udaipur', address: 'Udaipur', mapUrl: '' },
  ],
}
