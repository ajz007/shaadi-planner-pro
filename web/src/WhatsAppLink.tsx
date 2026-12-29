import type { ReactNode } from 'react'

// The WhatsApp business number shown to the public.
const number = '919653176548'
export const whatsAppDisplay = '+91 96531 76548'

export function WhatsAppLink({ message, className, onClick, children }: { message?: string; className?: string; onClick?: () => void; children: ReactNode }) {
  return <a className={className} href={'https://wa.me/' + number + (message ? '?text=' + encodeURIComponent(message) : '')} target="_blank" rel="noreferrer" onClick={onClick}>{children}</a>
}
