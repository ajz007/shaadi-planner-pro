import { useEffect, useRef, useState } from 'react'

const groups = [
  { label: 'Wedding plan', pages: ['Wedding Day', 'Functions & Events', 'Wedding Timeline', 'Schedule Board', 'Family Responsibilities', 'Places'] },
  { label: 'Guests & logistics', pages: ['Guest List', 'RSVP', 'Digital Invitation', 'Couple Page', 'Accommodation', 'Transportation'] },
  { label: 'Budget & vendors', pages: ['Budget vs Actual', 'Vendors', 'Settle Up'] },
  { label: 'Final details', pages: ['Outfits & Jewellery', 'Gifts', 'Emergency Contacts'] },
  { label: 'Workspace', pages: ['Settings'] },
]

// Pages that share one link in the list. Each keeps its own address, and a row of tabs on it leads to the others.
const shared: { label: string; pages: [page: string, tab: string][] }[] = [
  { label: 'RSVP', pages: [['Guest RSVP', 'Links & replies'], ['RSVP Follow-up', 'Follow-up']] },
  { label: 'Vendors', pages: [['Vendor Comparison', 'Compare'], ['Vendor Payments', 'Payments'], ['Vendor Contacts', 'Contacts & call sheets']] },
  { label: 'Settings', pages: [['Settings', 'Wedding'], ['Invitations', 'People & access'], ['Import history', 'Import history']] },
]

// On a narrow phone the current page's link can start past the edge of its row.
function useCurrentInView(section?: string) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const row = ref.current
    const link = row?.querySelector<HTMLElement>('[aria-current]')
    if (row && link) row.scrollLeft += link.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - link.offsetWidth) / 2
  }, [section])
  return ref
}

/** The tabs of a page that shares its link, for those someone may open. */
export function PageTabs({ section, href, canSee }: { section?: string; href: (page?: string) => string; canSee: (page: string) => boolean }) {
  const row = useCurrentInView(section)
  const group = shared.find(item => item.pages.some(([page]) => page === section))
  const pages = group?.pages.filter(([page]) => canSee(page)) ?? []
  if (!group || pages.length < 2) return null
  // On a phone the Guests tab already has a row with these pages.
  const inBar = tabs.some(tab => section !== undefined && tab.pages.includes(section))
  return <nav ref={row} className={'page-tabs' + (inBar ? ' is-in-bar' : '')} aria-label={group.label + ' tabs'}>
    {pages.map(([page, tab]) => <a href={href(page)} key={page} aria-current={page === section ? 'page' : undefined}>{tab}</a>)}
  </nav>
}

// The phone bar's sections. Pages that belong together share one tab and a row of links between them.
const tabs = [
  { label: 'Guests', pages: ['Guest List', 'Guest RSVP', 'RSVP Follow-up'], icon: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5c2.2.8 3.5 2.8 3.5 5.5' },
  { label: 'Schedule', pages: ['Schedule Board', 'Wedding Day', 'Functions & Events', 'Wedding Timeline'], icon: 'M4 6h16v14H4ZM4 10.5h16M8.5 3v5M15.5 3v5' },
  { label: 'Tasks', pages: ['Family Responsibilities'], icon: 'M4 4h16v16H4ZM8 12l3 3 5-6' },
]
const homeIcon = 'M4 11l8-7 8 7v9h-5.5v-6h-5v6H4Z'
const moreIcon = 'M4 7h16M4 12h16M4 17h16'

function TabIcon({ path }: { path: string }) {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>
}

export function WeddingNavigation({ section, href, canSee, overviewLabel, labelFor }: {
  section?: string; href: (page?: string) => string; canSee: (page: string) => boolean; overviewLabel: string; labelFor: (page: string) => string
}) {
  const [open, setOpen] = useState(false)
  // Back and forward change the section without a tap on a link here.
  useEffect(() => setOpen(false), [section])
  const list = useRef<HTMLElement>(null)
  const more = useRef<HTMLButtonElement>(null)
  // The invitation studio has its own steps at the bottom of the screen, and
  // invitation-only weddings have too few pages for a bar; both keep the Sections button.
  const bar = section !== 'Digital Invitation' && canSee('Family Responsibilities')
  const shownTabs = tabs.map(tab => ({ ...tab, pages: tab.pages.filter(canSee) })).filter(tab => tab.pages.length > 0)
  const activeTab = shownTabs.find(tab => section !== undefined && tab.pages.includes(section))
  // The open list covers the page, so the keyboard and screen readers go to it.
  useEffect(() => { if (open && bar) list.current?.focus() }, [open, bar])
  const tabPages = useCurrentInView(section)
  return <aside className={'planner-sidebar wedding-sidebar' + (bar ? ' has-tabs' : '')} onKeyDown={event => {
    if (event.key !== 'Escape' || !open) return
    setOpen(false)
    if (bar) more.current?.focus()
  }}>
    <div className="planner-brand">
      <a href={href()} onClick={() => setOpen(false)}>Shaadi Planner <span>PRO</span></a>
      <button type="button" className="planner-menu" aria-expanded={open} aria-controls="wedding-sections"
        onClick={() => setOpen(value => !value)}>{open ? 'Close sections' : 'Sections'}</button>
    </div>
    <nav id="wedding-sections" ref={list} tabIndex={-1} className={'planner-nav' + (open ? ' is-open' : '')} aria-label="Wedding planning pages">
      <div className="nav-group">
        <a href={href()} aria-current={section === undefined ? 'page' : undefined} onClick={() => setOpen(false)}>{overviewLabel}</a>
      </div>
      {groups.map(group => {
        // Someone who may open only one page of a shared link sees that page's own name.
        const pages = group.pages.flatMap(name => {
          const found = shared.find(item => item.label === name)
          const open = found ? found.pages.map(([page]) => page).filter(canSee) : [name].filter(canSee)
          return open.length ? [{ label: found && open.length > 1 ? name : labelFor(open[0]), open }] : []
        })
        return pages.length > 0 && <div className="nav-group" key={group.label}>
          <p>{group.label}</p>
          {pages.map(({ label, open }) => <a href={href(open[0])} key={label}
            aria-current={section === open[0] ? 'page' : section !== undefined && open.includes(section) ? 'true' : undefined}
            onClick={() => setOpen(false)}>{label}</a>)}
        </div>
      })}
    </nav>
    {bar && activeTab && activeTab.pages.length > 1 && <nav className="wedding-tab-pages" ref={tabPages} aria-label={activeTab.label + ' pages'}>
      {activeTab.pages.map(page => <a href={href(page)} key={page} aria-current={section === page ? 'page' : undefined}>{labelFor(page)}</a>)}
    </nav>}
    {bar && <nav className="wedding-tabs" aria-label="Main sections">
      <a href={href()} aria-current={!open && section === undefined ? 'page' : undefined} onClick={() => setOpen(false)}><TabIcon path={homeIcon} />Home</a>
      {shownTabs.map(tab => <a href={href(tab.pages[0])} key={tab.label} onClick={() => setOpen(false)}
        aria-current={!open && tab === activeTab ? section === tab.pages[0] ? 'page' : 'true' : undefined}><TabIcon path={tab.icon} />{tab.label}</a>)}
      <button type="button" ref={more} aria-expanded={open} aria-controls="wedding-sections"
        className={open || (section !== undefined && !activeTab) ? 'is-active' : undefined}
        onClick={() => setOpen(value => !value)}><TabIcon path={moreIcon} />More</button>
    </nav>}
  </aside>
}
