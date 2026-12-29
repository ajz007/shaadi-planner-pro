import { useEffect, useState } from 'react'
import { workspaceRequest } from './WorkspaceData'
import { analyticsChoice, trackStorefrontEvent } from './shopAnalytics'
import { captureProfessionalCampaign } from './ProfessionalCampaign'

export const supportEmail = import.meta.env.VITE_SUPPORT_EMAIL?.trim() || 'support@shaadiplannerpro.com'
export const professionalPilotEmail = 'mailto:' + supportEmail + '?subject=' + encodeURIComponent('Wedding planner enquiry')
export function measureProfessional(event: string, placement: string) {
  if (analyticsChoice() === 'yes') trackStorefrontEvent(event, { placement })
}
export function useProfessionalPublic() {
  const [session, setSession] = useState<{ professionalOnboarding?: boolean; professionalURL?: string }>()
  useEffect(() => {
    const controller = new AbortController()
    void workspaceRequest<{ professionalOnboarding?: boolean; professionalURL?: string }>('/session', undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) { setSession(result); if (result.professionalOnboarding) captureProfessionalCampaign() } }).catch(() => {})
    return () => controller.abort()
  }, [])
  return session
}
type Offer = { published: boolean; onSale: boolean; packs: { quantity: number; amount: number }[] }
export const rupees = (paise: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(paise / 100)
export function useProfessionalOffer() {
  const [offer, setOffer] = useState<Offer>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/professional-pricing', { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error('Pricing unavailable')
      return response.json() as Promise<Offer>
    }).then(result => { if (!controller.signal.aborted) setOffer(result) }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [])
  return { offer, failed }
}
// Email is only for when requests are closed. Until the session answers, or if it can't
// be read, the agency page is the way in: it explains itself and can try again.
export const pilotRequestsOpen = (session: ReturnType<typeof useProfessionalPublic>) => !session || !!session.professionalOnboarding
export function ProfessionalPublicCTA({ session, placement }: { session: ReturnType<typeof useProfessionalPublic>; placement: string }) {
  const enabled = pilotRequestsOpen(session)
  return <a className="public-primary" href={enabled ? session?.professionalURL || '/#professional' : professionalPilotEmail}
    onClick={() => { if (enabled) captureProfessionalCampaign(); measureProfessional(enabled ? 'planner_pilot_open_click' : 'planner_pilot_contact_click', placement) }}>
    {enabled ? 'Start free' : 'Email us to start'}
  </a>
}
