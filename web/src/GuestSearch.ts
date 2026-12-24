type SearchableGuest = { name: string; household: string; workbookId: string; phone?: string }

const digitsOf = (value: string) => value.replace(/\D/g, '')

// Indian numbers are written with +91, 0091, 91 or 0 in front, or with nothing.
function localNumber(value: string) {
  const digits = digitsOf(value)
  if (/^\s*(\+\s*91|0091)/.test(value)) return digits.replace(/^(00)?91/, '')
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2)
  return digits.replace(/^0/, '')
}

// Finds a guest by name, household, workbook ID, or any three or more digits
// of their phone number, however either one is spaced or prefixed.
export function matchesGuestSearch(guest: SearchableGuest, search: string) {
  const query = search.trim().toLowerCase()
  if (!query || [guest.name, guest.household, guest.workbookId].some(value => value.toLowerCase().includes(query))) return true
  if (!guest.phone || !/^[+\d\s().-]+$/.test(query)) return false
  const local = localNumber(query)
  return [[guest.phone, digitsOf(query)], [localNumber(guest.phone), local]]
    .some(([phone, digits]) => digits.length >= 3 && digitsOf(phone).includes(digits))
}

// The digits WhatsApp needs to open someone's chat, country code first. Empty when the
// country isn't clear, because a guess could send a private link to a stranger.
export function whatsappDigits(phone = '') {
  const value = phone.replace('(0)', '').trim(), digits = digitsOf(value)
  // A zero kept after India's code is dropped, as in +91 098100 00123.
  const abroad = (value.startsWith('+') ? digits : digits.startsWith('00') ? digits.slice(2) : '').replace(/^910(?=[6-9]\d{9}$)/, '91')
  if (abroad) return abroad.length >= 8 && abroad.length <= 15 ? abroad : ''
  // Indian mobile numbers are ten digits starting with 6 to 9.
  const local = localNumber(value)
  return /^[6-9]\d{9}$/.test(local) ? '91' + local : ''
}
