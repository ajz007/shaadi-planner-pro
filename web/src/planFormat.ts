// How the planner writes amounts and dates, so every page reads the same.

const whole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const exact = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
// Paise show only when there are some.
export const inr = (paise: number) => (Math.round(paise) % 100 ? exact : whole).format(paise / 100)

const day = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' })
export const displayDay = (value: string) => day.format(new Date(value + 'T00:00:00Z'))
// A guest's room, pickup or follow-up from the server starts with a date or a stay: "2027-01-12 – 2027-01-15 · Confirmed", "2027-01-18 13:00".
export const displayDetail = (detail: string) => detail
  .replace(/^\d{4}-\d\d-\d\d(?: – \d{4}-\d\d-\d\d)?(?= |$)/, dates => dates.replace(/\d{4}-\d\d-\d\d/g, date => Number.isNaN(Date.parse(date)) ? date : displayDay(date)))
  .replace(/^(\d+ \S+ \d{4}) (?=\d\d:\d\d$)/, '$1 · ')
// A saved record's value is only rewritten when it is nothing but a date, so a typed note stays as it is.
export const displayValue = (value: string) => /^\d{4}-\d\d-\d\d(?: (?:· )?\d\d:\d\d)?$/.test(value) ? displayDetail(value) : value

export const dayAndTime = (timeZone: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23', timeZone })
