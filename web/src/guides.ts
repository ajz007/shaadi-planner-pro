import { analyticsChoice, guideSource, pauseAnalytics, rememberAnalytics, trackStorefrontEvent, trackStorefrontPage } from './shopAnalytics'
import { rememberBudget } from './guideBudget'

const path = new URL(document.querySelector<HTMLLinkElement>('link[rel=canonical]')!.href).pathname
const choice = document.querySelector<HTMLButtonElement>('#analytics')!
let measuring = false
function event(name: string) {
  if (measuring && analyticsChoice() === 'yes') trackStorefrontEvent(name, { guide_path: path })
}
async function measure() {
  const response = await fetch('/api/storefront-analytics')
  if (response.status !== 200) return
  const id = (await response.json())?.measurementID
  if (typeof id !== 'string' || !/^G-[A-Z0-9]+$/.test(id)) return
  function sync() {
    const enabled = analyticsChoice() === 'yes'
    choice.textContent = enabled ? 'Turn off site analytics' : 'Turn on site analytics'
    if (measuring === enabled) return
    measuring = enabled
    if (!enabled) return pauseAnalytics()
    guideSource(path)
    trackStorefrontPage(id, path)
    event('blog_view')
  }
  choice.hidden = false
  choice.onclick = () => { rememberAnalytics(analyticsChoice() !== 'yes'); sync() }
  window.addEventListener('storage',sync)
  window.addEventListener('pageshow',sync)
  sync()
}
measure().catch(() => { /* Guides work without analytics. */ })
document.querySelectorAll('[data-action]').forEach(a=>a.addEventListener('click',()=>event('blog_cta_click')))
document.querySelector('.share')?.addEventListener('click', () => event('blog_share'))
const article = document.querySelector('article')!
function depth() {
  if (article.getBoundingClientRect().top + article.offsetHeight * .75 <= innerHeight) {
    event('blog_scroll_75')
    window.removeEventListener('scroll',depth)
  }
}
if (path !== '/blog/') {
  window.addEventListener('scroll',depth,{passive:true})
  setTimeout(()=>{ if (!document.hidden) event('blog_engaged') },30000)
}

const calculator = document.querySelector<HTMLFormElement>('#calculator')
if (calculator) {
  calculator.hidden = false
  const output = calculator.querySelector('output')!
  const download = calculator.querySelector('a')!
  const carry = document.createElement('button')
  carry.type = 'button'
  carry.textContent = 'Take estimate to my planner'
  carry.hidden = true
  download.after(carry)
  const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
  calculator.oninput = () => { output.value = ''; download.hidden = carry.hidden = true }
  calculator.onsubmit = e => {
    e.preventDefault()
    const data = new FormData(calculator)
    const get = (key:string) => Number(data.get(key))
    const reserve = Math.ceil(get('budget') * get('reserve') / 100)
    const costs = {Venue:get('Venue'),Rooms:get('rate')*get('nights'),Decor:get('Decor'),Photography:get('Photography'),Other:get('Other'),Reserve:reserve}
    const left = get('budget') - Object.values(costs).reduce((a,b)=>a+b,0)
    const values = {...costs,Food:Math.max(0,left)}
    output.value = left < 0 ? 'Over budget by ' + rupees.format(-left) + ' before meals.'
      : 'Rooms ' + rupees.format(costs.Rooms) + '. Reserve ' + rupees.format(reserve) + '. Available for food ' +
        rupees.format(left) + '. Limit per plate ' + rupees.format(Math.floor(left/get('plates'))) + ' including taxes.'
    download.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent('Category,INR\r\n'+Object.entries(values).map(r=>r.join(',')).join('\r\n'))
    download.hidden = carry.hidden = left < 0
    carry.onclick = () => {
      if (rememberBudget(values)) location.assign('/#workspace')
      else output.value = 'Tab storage unavailable. Download the CSV to keep your figures.'
    }
    event('budget_calculated')
  }
}
const filter = document.querySelector<HTMLLabelElement>('#filter')
if (filter) {
  filter.hidden = false
  const select = filter.querySelector('select')!
  select.onchange = () => document.querySelectorAll<HTMLElement>('.card').forEach(el=>{
    el.hidden = Boolean(select.value && select.value !== el.dataset.category)
  })
}
document.querySelectorAll<HTMLButtonElement>('[data-copy]').forEach(button=>{
  button.hidden = false
  button.onclick = async () => {
    const span = button.previousElementSibling!
    try {
      await navigator.clipboard.writeText(span.textContent || '')
      button.textContent = 'Copied'
      event('blog_template_copy')
    } catch {
      window.getSelection()?.selectAllChildren(span)
      button.textContent = 'Select and copy manually'
    }
  }
})
const tasks = document.querySelector<HTMLElement>('#tasks')
if (tasks) {
  const key = 'spp-checks:'+path
  const boxes = Array.from(document.querySelectorAll<HTMLInputElement>('.task input'))
  const label = (box:HTMLInputElement) => box.parentElement!.textContent!
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]')
    boxes.forEach(box=>box.checked = Array.isArray(saved) && saved.includes(label(box)))
  } catch { /* still works on this page */ }
  tasks.hidden = false
  function update() {
    const done = boxes.filter(box=>box.checked).map(label)
    let note = ' · saved on this browser'
    try {
      if (done.length) localStorage.setItem(key,JSON.stringify(done))
      else localStorage.removeItem(key)
    } catch { note = ' · this page only' }
    tasks!.querySelector('output')!.value = done.length+' of '+boxes.length+' complete'+note
  }
  boxes.forEach(box=>box.onchange=update)
  tasks.querySelector('button')!.onclick = () => {
    if (!confirm('Clear your completed items on this browser?')) return
    boxes.forEach(box=>box.checked=false)
    update()
  }
  update()
}
