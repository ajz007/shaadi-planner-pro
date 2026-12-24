type Traveller = { id: string; arrivalDate: string; departureDate?: string; transportRequired: string; rsvp: string }
type Ride = { date: string; status: string; passengers: { id: string }[] }

// Legacy rides have no direction. Match each passenger separately, including on shared rides.
// When the arrival is unknown, retain the assignment unless it is a known departure.
export function missingArrivals<T extends Traveller>(guests: T[], rides: Ride[]) {
  const dates = new Map<string, Set<string>>()
  for (const ride of rides) {
    if (ride.status === 'Cancelled') continue
    for (const passenger of ride.passengers) {
      const assigned = dates.get(passenger.id) ?? new Set<string>()
      assigned.add(ride.date)
      dates.set(passenger.id, assigned)
    }
  }
  return guests.filter(guest => {
    if (guest.transportRequired !== 'Yes' || guest.rsvp === 'Declined') return false
    const assigned = dates.get(guest.id)
    if (!assigned) return true
    if (guest.arrivalDate) return !assigned.has(guest.arrivalDate)
    return Boolean(guest.departureDate && assigned.size === 1 && assigned.has(guest.departureDate))
  })
}

export function weddingDays(today: string, wedding: string, events: { date: string }[], rides: { date: string }[],
  guests: { arrivalDate: string; departureDate?: string }[], tasks: { due: string | null }[]) {
  return [...new Set([today, wedding, ...events.map(event => event.date), ...rides.map(ride => ride.date),
    ...guests.flatMap(guest => [guest.arrivalDate, guest.departureDate]), ...tasks.map(task => task.due)]
    .filter((date): date is string => !!date))].sort()
}
