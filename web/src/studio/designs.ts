import type { TemplateManifest } from '../invitation/model'

// Shared by the studio gallery and the public invitations page.
// Each template folder ships a phone screenshot of the opened invitation.
// WebP thumbnails, about a sixth of the PNG sources' size (scripts/preview-webp.mjs).
const thumbnails = import.meta.glob<string>('../invitation/templates/*/preview.webp', { eager: true, query: '?url', import: 'default' })
export const thumbnailFor = (id: string) => thumbnails['../invitation/templates/' + id + '/preview.webp']

export const moodLabels: Record<string, string> = {
  festive: 'Festive', royal: 'Royal', minimal: 'Minimal', romantic: 'Romantic', serene: 'Serene',
  playful: 'Playful', glamorous: 'Glamorous', heritage: 'Heritage',
}
export const regionLabels: Record<string, string> = { 'all-india': 'All of India', north: 'North', south: 'South', east: 'East', west: 'West' }
export const timeLabels: Record<string, string> = { day: 'Daytime', night: 'Evening', any: 'Day or evening' }

export const palettesOf = (template: TemplateManifest) => {
  const option = template.options.find(option => option.key === 'palette')
  return option?.type === 'choice' ? option.choices : []
}
