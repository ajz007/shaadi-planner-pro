// A function that starts in the small hours belongs to the night before, so an afternoon or evening
// arrival for it is on the day before. Any other arrival is on the function's own day.
export const arrivesDayBefore = (starts: string, arrive: string) => starts < '06:00' && arrive >= '12:00'
