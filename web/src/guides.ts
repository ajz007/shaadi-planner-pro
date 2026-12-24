import { analyticsChoice, pauseAnalytics, rememberAnalytics, trackStorefrontEvent, trackStorefrontPage } from './shopAnalytics'

const path = location.pathname
const choice = document.querySelector<HTMLButtonElement>('#analytics')!
let enabled = analyticsChoice() === 'yes'
function event(name: string) {
  if (enabled) trackStorefrontEvent(name, { guide_path: path })
}

const calculator = document.querySelector<HTMLFormElement>('#calculator')
if (calculator) {
  calculator.hidden = false
  const output = calculator.querySelector('output')!
  const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
  calculator.oninput = () => { output.value = '' }
  calculator.onsubmit = e => {
    e.preventDefault()
    const data = new FormData(calculator)
    const budget = Number(data.get('budget'))
    const reserve = Math.ceil(budget * Number(data.get('reserve')) / 100)
    const left = budget - reserve - Number(data.get('fixed'))
    output.value = left < 0 ? 'Over budget by ' + rupees.format(-left) + ' before meals.'
      : `Reserve ${rupees.format(reserve)}. Available for food ${rupees.format(left)}. Limit per plate ${rupees.format(Math.floor(left / Number(data.get('plates'))))} including taxes.`
    event('budget_calculated')
  }
}

function label() {
  choice.textContent = enabled ? 'Turn off site analytics' : 'Turn on site analytics'
}
async function measure() {
  const response = await fetch('/api/storefront-analytics')
  if (response.status !== 200) return
  const id = (await response.json())?.measurementID
  if (typeof id !== 'string' || !/^G-[A-Z0-9]+$/.test(id)) return
  choice.hidden = false
  label()
  choice.onclick = () => {
    enabled = !enabled
    rememberAnalytics(enabled)
    label()
    if (enabled) trackStorefrontPage(id, path)
    else pauseAnalytics()
  }
  if (enabled && analyticsChoice() === 'yes') trackStorefrontPage(id, path)
}
document.querySelector('[data-action]')?.addEventListener('click', () => event('blog_cta_click'))
document.querySelector('.share')?.addEventListener('click', () => event('blog_share'))
measure().catch(() => { /* Guides work without analytics. */ })
