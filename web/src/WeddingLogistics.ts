type Traveller = { id: string; arrivalDate: string; arrivalTime?: string; departureDate?: string; transportRequired: string; rsvp: string }
type Ride = { date: string; time?: string; status: string; passengers: { id: string }[] }

// Compare local wedding times without converting through the device time zone.
function overnight(guest: Traveller, ride: Ride) {
  if (!guest.arrivalTime || !ride.time || !ride.date || ride.date <= guest.arrivalDate) return false
  const delay = Date.parse(ride.date + 'T' + ride.time + 'Z') - Date.parse(guest.arrivalDate + 'T' + guest.arrivalTime + 'Z')
  return delay >= 0 && delay <= 6 * 60 * 60 * 1000
}

// Existing rides have no direction. Never treat an ambiguous ride as proof of coverage.
export function arrivalCoverage<T extends Traveller>(guests: T[], rides: Ride[]) {
  const byPassenger = new Map<string, Ride[]>()
  for (const ride of rides) {
    if (ride.status === 'Cancelled') continue
    for (const passenger of ride.passengers) {
      const assigned = byPassenger.get(passenger.id) ?? []
      assigned.push(ride)
      byPassenger.set(passenger.id, assigned)
    }
  }
  const missing: T[] = []
  const review: T[] = []
  for (const guest of guests) {
    if (guest.transportRequired !== 'Yes' || guest.rsvp === 'Declined') continue
    const assigned = byPassenger.get(guest.id) ?? []
    if (!guest.arrivalDate) {
      if (!assigned.length || assigned.every(ride => ride.date && ride.date === guest.departureDate)) missing.push(guest)
      continue
    }
    const matches = assigned.filter(ride => ride.date === guest.arrivalDate || overnight(guest, ride))
    if (!matches.length) missing.push(guest)
    else if (matches.every(ride => ride.date === guest.departureDate)) review.push(guest)
  }
  return { missing, review }
}

export function weddingDays(today: string, wedding: string, events: { date: string }[], rides: { date: string }[],
  guests: { arrivalDate: string; departureDate?: string }[], tasks: { due: string | null }[]) {
  return [...new Set([today, wedding, ...events.map(event => event.date), ...rides.map(ride => ride.date),
    ...guests.flatMap(guest => [guest.arrivalDate, guest.departureDate]), ...tasks.map(task => task.due)]
    .filter((date): date is string => !!date))].sort()
}
