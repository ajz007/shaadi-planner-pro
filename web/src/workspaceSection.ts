import { focusSection } from './FocusPages'

// The wedding page an address names.
export const workspaceSection = (key: string) => key === 'guests' ? 'Guest List' : key === 'import-history' ? 'Import history'
  : key === 'invitations' ? 'Invitations' : key === 'places' ? 'Places' : key === 'guest-rsvp' ? 'Guest RSVP' : key === 'digital-invitation' ? 'Digital Invitation' : key === 'couple-page' ? 'Couple Page' : key === 'settle-up' ? 'Settle Up' : key === 'vendor-contacts' ? 'Vendor Contacts' : key === 'wedding-day' ? 'Wedding Day' : focusSection(key)
