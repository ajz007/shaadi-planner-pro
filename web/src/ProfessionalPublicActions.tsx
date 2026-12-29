import { useEffect, useState } from 'react'
import { workspaceRequest } from './WorkspaceData'
import { analyticsChoice, trackStorefrontEvent } from './shopAnalytics'
import { captureProfessionalCampaign } from './ProfessionalCampaign'

const supportEmail = import.meta.env.VITE_SUPPORT_EMAIL?.trim() || 'support@shaadiplannerpro.com'
export const professionalPilotEmail = 'mailto:' + supportEmail + '?subject=' + encodeURIComponent('Wedding planner pilot enquiry')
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
// Email is only for when requests are closed. Until the session answers, or if it can't
// be read, the agency page is the way in: it explains itself and can try again.
export const pilotRequestsOpen = (session: ReturnType<typeof useProfessionalPublic>) => !session || !!session.professionalOnboarding
export function ProfessionalPublicCTA({ session, placement }: { session: ReturnType<typeof useProfessionalPublic>; placement: string }) {
  const enabled = pilotRequestsOpen(session)
  return <a className="public-primary" href={enabled ? session?.professionalURL || '/#professional' : professionalPilotEmail}
    onClick={() => { if (enabled) captureProfessionalCampaign(); measureProfessional(enabled ? 'planner_pilot_open_click' : 'planner_pilot_contact_click', placement) }}>
    {enabled ? 'Request pilot access' : 'Enquire about the pilot'}
  </a>
}
