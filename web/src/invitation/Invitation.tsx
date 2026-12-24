import { lazy, Suspense } from 'react'
import type { ComponentType, LazyExoticComponent, ReactNode } from 'react'
import { defaultTemplateId, optionsFor, templateFor } from './model'
import type { TemplateProps } from './types'
import { Watermark } from './Watermark'

export type { InvitationPage } from './types'

// Every folder in ./templates with a Template.tsx is a design. Each one is
// its own code chunk, so a guest downloads only the design they were sent.
const modules = import.meta.glob<{ default: ComponentType<TemplateProps> }>('./templates/*/Template.tsx')
const loaded = new Map<string, LazyExoticComponent<ComponentType<TemplateProps>>>()

function component(id: string) {
  const load = modules['./templates/' + id + '/Template.tsx'] ?? modules['./templates/' + defaultTemplateId + '/Template.tsx']
  if (!loaded.has(id)) loaded.set(id, lazy(load))
  return loaded.get(id)!
}

// source tags visits from the "Made with" footer, so the invitations funnel
// can tell a household's link from a forwarded share link.
// below goes between the design and that footer.
export function Invitation({ source = 'wedding_invitation', below, ...props }: Omit<TemplateProps, 'manifest' | 'options'> & { source?: string; below?: ReactNode }) {
  const manifest = templateFor(props.invitation.template?.id)
  const Template = component(manifest.id)
  // A watermark replaces the photo in the design's own frame.
  const watermark = props.invitation.content.couplePhotoStyle === 'watermark'
  const page = watermark ? { ...props.page, design: { ...props.page.design, coverPhoto: undefined, coverPhotoUrl: undefined } } : props.page
  return <Suspense fallback={<p className="guest-wedding-page" role="status">Opening your invitation…</p>}>
    <Template {...props} page={page} manifest={manifest} options={optionsFor(manifest, props.invitation.template?.options)} />
    <Watermark content={props.invitation.content} />
    {below}
    {!props.preview && <footer className="inv-brand-footer">
      <a href={'/invitations?utm_source=' + source} referrerPolicy="no-referrer">Made with Shaadi Planner Pro</a>
    </footer>}
  </Suspense>
}
