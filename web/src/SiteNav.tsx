import { useEffect, useState } from 'react'
import { PlannerExploreLink } from './PlannerExploreLink'
import { plannerGuide } from './PlannerVideoLink'
import './public.css'

type Account = { href: string; label: string; signedIn: boolean }

const signIn: Account = { href: '/#workspace', label: 'Sign in', signedIn: false }

// Remember the answer for this page load so every nav on the page agrees.
let known: Promise<Account> | undefined

function account(): Promise<Account> {
  known ??= fetch('/api/workspace/session')
    .then(result => result.ok ? result.json() : {})
    .then((session: { name?: string; workspaceURL?: string }) => session.workspaceURL
      ? { href: session.workspaceURL, label: 'Sign in', signedIn: false }
      : session.name ? { href: '/#workspace', label: 'My weddings', signedIn: true } : signIn)
    .catch(() => signIn)
  return known
}

export function useAccountLink() {
  const [link, setLink] = useState(signIn)
  useEffect(() => {
    let live = true
    void account().then(found => { if (live) setLink(found) })
    return () => { live = false }
  }, [])
  return link
}

export function SiteNav({ shop = false, plannerDemoHref, planner = false }: { shop?: boolean; plannerDemoHref?: string; planner?: boolean }) {
  const link = useAccountLink()
  // Wedding planners get their own demo, prices and sign-in, not the family ones.
  if (planner) return <nav className="site-nav" aria-label="Site">
    <a className="site-brand" href="/for-wedding-planners">Shaadi Planner Pro</a>
    <div>
      <a href="/for-wedding-planners/demo">Demo</a>
      <a className="site-nav-optional" href="/for-wedding-planners/pricing">Prices</a>
      <a className="site-nav-wide" href={plannerGuide}>How to start</a>
      <a className="site-account" href="/#professional">{link.signedIn ? 'Your agency' : 'Sign in'}</a>
    </div>
  </nav>
  return <nav className="site-nav" aria-label="Site">
    <a className="site-brand" href="/">Shaadi Planner Pro</a>
    <div>
      <a href="/invitations">Invitations</a>
      <a href="/shop">Shop</a>
      {!shop && <a href="/blog/">Guides</a>}
      {shop ? <a href="/shop/purchase">Find a purchase</a> : plannerDemoHref
        ? <PlannerExploreLink className="site-nav-optional" href={plannerDemoHref}>Demo</PlannerExploreLink>
        : <a className="site-nav-optional" href="/#demo">Demo</a>}
      <a className="site-account" href={link.href}>{link.label}</a>
    </div>
  </nav>
}
