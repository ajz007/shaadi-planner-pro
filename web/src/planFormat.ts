// How the planner writes amounts and dates, so every page reads the same.

const whole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const exact = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
// Paise show only when there are some.
export const inr = (paise: number) => (Math.round(paise) % 100 ? exact : whole).format(paise / 100)

const day = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' })
export const displayDay = (value: string) => day.format(new Date(value + 'T00:00:00Z'))
// Saved records and details from the server hold dates as 2027-01-18. Anything else, a typed note included, stays as it is.
export const displayValue = (value: string) => /^\d{4}-\d\d-\d\d(?: (?:· )?\d\d:\d\d)?$/.test(value) && !Number.isNaN(Date.parse(value.slice(0, 10)))
  ? displayDay(value.slice(0, 10)) + value.slice(10).replace(/^ (?!·)/, ' · ') : value

export const dayAndTime = (timeZone: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23', timeZone })
