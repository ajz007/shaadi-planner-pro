import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icons'

type Slots = { action: HTMLElement | null; menu: HTMLElement | null }
const HeaderSlots = createContext<Slots | undefined>(undefined)

function intoSlot(slots: Slots | undefined, slot: keyof Slots, children: ReactNode) {
  // Outside a wedding there is no header to put it in, so it stays where it was written.
  if (!slots) return children
  return slots[slot] && createPortal(children, slots[slot])
}

/** The page's main button, shown at the top of the page beside its title. */
export function PageAction({ children }: { children: ReactNode }) {
  return <>{intoSlot(useContext(HeaderSlots), 'action', children)}</>
}

/** What the page offers less often, first in the header's menu. */
export function PageMenu({ children }: { children: ReactNode }) {
  return <>{intoSlot(useContext(HeaderSlots), 'menu', children)}</>
}

/** Closes the menu an item is in and returns the button that opens it, which is where focus goes back to. */
export function closeMenu(item: HTMLElement) {
  const menu = item.closest('details')
  if (menu) menu.open = false
  return menu?.querySelector('summary') ?? null
}

/** A menu of lesser actions. Its button shows three dots, after a word when it has one. */
export function HeaderMenu({ children, slot, word, label = 'More actions' }: {
  children: ReactNode; slot?: (element: HTMLElement | null) => void; word?: string; label?: string
}) {
  const menu = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [])
  return <details className="wedding-tools header-menu" ref={menu} onKeyDown={event => {
    if (event.key === 'Escape' && menu.current?.open) closeMenu(menu.current)?.focus()
  }}>
    <summary className="focus-secondary" aria-label={label} title={label}>{word && <span>{word}</span>}<Icon name="more" /></summary>
    <div onClick={event => { if ((event.target as HTMLElement).closest('a')) closeMenu(event.currentTarget) }}>
      {slot && <div className="header-menu-page" ref={slot} />}
      {children}
    </div>
  </details>
}

export function WeddingHeader({ title, subtitle, back, actions, menu, children }: {
  title: ReactNode; subtitle: ReactNode; back?: { href: string; label: string; onClick?: () => void }
  actions?: ReactNode; menu?: ReactNode; children: ReactNode
}) {
  const [action, setAction] = useState<HTMLElement | null>(null)
  const [menuSlot, setMenuSlot] = useState<HTMLElement | null>(null)
  return <HeaderSlots.Provider value={{ action, menu: menuSlot }}>
    <header className="wedding-hero">
      {back && <a className="wedding-back" href={back.href} onClick={back.onClick} aria-label={'Back to ' + back.label} title={'Back to ' + back.label}><Icon name="back" /></a>}
      <div className="wedding-hero-title">{title}<p>{subtitle}</p></div>
      <div className="focus-actions">
        <div className="focus-actions" ref={setAction} />
        {actions}
        {menu && <HeaderMenu slot={setMenuSlot}>{menu}</HeaderMenu>}
      </div>
    </header>
    {children}
  </HeaderSlots.Provider>
}
