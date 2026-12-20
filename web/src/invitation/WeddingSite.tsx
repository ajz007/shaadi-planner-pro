import type { CSSProperties } from 'react'
import type { OptionValues, TemplateManifest, Website } from './model'
import './wedding-site.css'

// The wedding website: sections every design shares, shown below the
// invitation. They take the colours of the chosen palette, so no design needs
// its own code for them.
export type SiteSection = 'story' | 'travel' | 'questions'

// Palette swatches list [background, accent, third colour]. The third is
// usually a dark ink but not always (rose gold, say), so text takes whichever
// swatch colour reads well on the background, or near-black or near-white.
const fallback = ['#fbf7f1', '#9b3a22', '#1d140e']
function luminance(hex: string) {
  const value = parseInt(hex.slice(1), 16)
  const channel = (shift: number) => {
    const c = ((value >> shift) & 255) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0)
}
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}
const hex = /^#[0-9a-f]{6}$/i

export function siteColours(manifest: TemplateManifest, options: OptionValues) {
  const palette = manifest.options.find(option => option.key === 'palette')
  const swatch = palette?.type === 'choice' ? palette.choices.find(choice => choice.value === options.palette)?.swatch : undefined
  const [background, accent, third] = swatch?.length === 3 && swatch.every(colour => hex.test(colour)) ? swatch : fallback
  const ink = [third, accent].find(colour => contrast(colour, background) >= 7)
    ?? (luminance(background) > 0.18 ? '#1d1712' : '#f8f5ef')
  return { background, accent, ink }
}

function colours(manifest: TemplateManifest, options: OptionValues) {
  const { background, accent, ink } = siteColours(manifest, options)
  return { '--site-bg': background, '--site-accent': accent, '--site-ink': ink } as CSSProperties
}

export const telLink = (phone: string) => 'tel:' + phone.replace(/[^\d+]/g, '')

export function siteSections(website: Website): [SiteSection, string][] {
  const sections: [SiteSection, string][] = []
  if (website.story) sections.push(['story', website.storyTitle || 'Our story'])
  if (website.travel || website.stays.length) sections.push(['travel', 'Travel & stay'])
  if (website.questions.length) sections.push(['questions', 'Questions'])
  return sections
}

export function WeddingSite({ website, manifest, options }: { website?: Website; manifest: TemplateManifest; options: OptionValues }) {
  const sections = website ? siteSections(website) : []
  if (!website || !sections.length) return null
  return <div className="wedding-site" style={colours(manifest, options)}>
    {sections.length > 1 && <nav className="wedding-site-nav" aria-label="Wedding information">
      <ul>{sections.map(([key, label]) => <li key={key}><a href={'#site-' + key}>{label}</a></li>)}</ul>
    </nav>}
    {website.story && <section id="site-story" data-section="story" aria-labelledby="site-story-title">
      <h2 id="site-story-title">{website.storyTitle || 'Our story'}</h2>
      <p className="wedding-site-text">{website.story}</p>
    </section>}
    {(website.travel || website.stays.length > 0) && <section id="site-travel" data-section="travel" aria-labelledby="site-travel-title">
      <h2 id="site-travel-title">Travel & stay</h2>
      {website.travel && <p className="wedding-site-text">{website.travel}</p>}
      {website.stays.length > 0 && <ul className="wedding-site-stays">{website.stays.map((stay, index) => <li key={index}>
        <h3>{stay.name}</h3>
        {stay.address && <p>{stay.address}</p>}
        {stay.note && <p className="wedding-site-note">{stay.note}</p>}
        {(stay.mapUrl || stay.phone) && <p className="wedding-site-actions">
          {stay.mapUrl && <a href={stay.mapUrl} target="_blank" rel="noreferrer">Open map</a>}
          {stay.phone && <a href={telLink(stay.phone)}>Call {stay.phone}</a>}
        </p>}
      </li>)}</ul>}
    </section>}
    {website.questions.length > 0 && <section id="site-questions" data-section="questions" aria-labelledby="site-questions-title">
      <h2 id="site-questions-title">Questions</h2>
      {website.questions.map((item, index) => <details key={index}>
        <summary>{item.question}</summary>
        <p className="wedding-site-text">{item.answer}</p>
      </details>)}
    </section>}
  </div>
}
