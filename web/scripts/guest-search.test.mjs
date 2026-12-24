import { test } from 'node:test'
import assert from 'node:assert/strict'
import { matchesGuestSearch, whatsappDigits } from '../src/GuestSearch.ts'

const guest = { name: 'Rahul Sample', household: 'Sample family', workbookId: 'G012', phone: '+91 98100 00123' }
const finds = (search, phone = guest.phone) => matchesGuestSearch({ ...guest, phone }, search)

test('name, household and workbook ID still match, trimmed and in any case', () => {
  for (const search of ['', '  RAHUL ', 'sample fam', 'g012']) assert.ok(finds(search), search)
  assert.ok(!finds('Priya'))
  assert.ok(finds('Rahul', ''))
})
test('a phone number matches however it is written', () => {
  for (const phone of ['+91 98100 00123', '9810000123', '09810000123', '919810000123', '0091-98100-00123']) {
    for (const search of ['9810000123', '+91 98100 00123', '+9198100', '09810000123', '919810000123', '98100-00123', '0123']) {
      assert.ok(finds(search, phone), search + ' in ' + phone)
    }
  }
})
test('other numbers, one or two digits, and text with digits do not match a phone', () => {
  for (const search of ['9810000124', '98', '+91', 'Room 981']) assert.ok(!finds(search), search)
  assert.ok(!finds('981', ''))
})
test('WhatsApp opens a chat only when the country is clear', () => {
  for (const phone of ['+91 98100 00123', '98100-00123', '09810000123', '919810000123', '0091 98100 00123', '+91 098100 00123']) assert.equal(whatsappDigits(phone), '919810000123', phone)
  assert.equal(whatsappDigits('+1 (415) 555-0123'), '14155550123')
  assert.equal(whatsappDigits('+44 (0)20 7946 0958'), '442079460958')
  for (const phone of ['', undefined, '4155550123', '022 2345 6789', '98100', 'ask her brother', '9810000123 / 9810000456']) assert.equal(whatsappDigits(phone), '', String(phone))
})
