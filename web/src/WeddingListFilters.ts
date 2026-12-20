export type WeddingListType = 'all' | 'family' | 'invitation'
export type WeddingListSort = 'default' | 'earliest' | 'latest'

type WeddingListEntry = { name: string; date: string; plan?: 'family' | 'invitation' }

export function filterWeddingList<T extends WeddingListEntry>(weddings: readonly T[], filters: {
  search: string; type: WeddingListType; sort: WeddingListSort
}): T[] {
  const query = filters.search.trim().toLocaleLowerCase()
  const visible = weddings.filter(wedding =>
    (!query || wedding.name.toLocaleLowerCase().includes(query)) &&
    (filters.type === 'all' ||
      (filters.type === 'invitation' ? wedding.plan === 'invitation' : wedding.plan !== 'invitation')))
  if (filters.sort !== 'default') {
    // The API supplies wedding dates as YYYY-MM-DD; compare the calendar
    // dates directly rather than shifting them into the browser's timezone.
    visible.sort((a, b) => {
      if (!a.date || !b.date) return Number(!a.date) - Number(!b.date)
      return filters.sort === 'earliest' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)
    })
  }
  return visible
}
