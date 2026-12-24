// A function that starts in the small hours belongs to the night before, so an arrival
// later than its start is on the evening before. Any other arrival is on the function's own day.
export const arrivesDayBefore = (starts: string, arrive: string) => starts < '06:00' && arrive > starts
