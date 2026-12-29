// Runs against the production frontend built by Vite and the local Go server.
// Public routes use real handlers. Authenticated cases use fictional API
// fixtures, never live Google authentication, customer data or Razorpay.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:8080'
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
const problems = []
const ready = async (locator) => locator.waitFor({ state: 'visible' })
const overflow = async (page, label) => {
  const pixels = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  assert.ok(pixels <= 1, label + ': horizontal overflow ' + pixels)
}
try {
  for (const [name,width,height] of [['mobile',390,844],['desktop',1440,900]]) {
    const page = await browser.newPage({ viewport:{width,height} })
    page.on('pageerror',error=>problems.push(name+': '+error.message))
    const writes=[]
    page.on('request',request=>{if(request.method()==='POST' && request.url().includes('/api/workspace/')) writes.push(request.url())})
    await page.goto(base+'/for-wedding-planners')
    await ready(page.getByRole('heading',{name:'Manage every client wedding from one workspace.'}))
    assert.match(await page.getByRole('link',{name:'Watch how it works'}).getAttribute('href'),/^https:\/\/youtu\.be\//)
    await overflow(page,name+' planner page')
    await page.getByRole('link',{name:'Explore sample agency'}).click()
    await ready(page.getByRole('heading',{name:'Explore a wedding planning agency'}))
    await ready(page.getByRole('heading',{name:'Jasmine Events'}))
    await page.getByRole('button',{name:/Rohan & Nisha/}).click()
    await ready(page.getByRole('heading',{name:'Rohan & Nisha'}))
    for(const [tab,heading] of [['Dashboard','Across upcoming weddings'],['Templates','Reusable planning templates'],['Clients','Private client progress'],['Team','Team assignments'],['Projects','Wedding portfolio']]){
      await page.getByRole('button',{name:tab,exact:true}).click()
      await ready(page.getByRole('heading',{name:heading,exact:true}))
      await overflow(page,name+' '+tab)
    }
    assert.equal(writes.length,0,'sample should not write to real workspace')
    await page.getByRole('link',{name:'View pricing'}).click()
    await ready(page.getByRole('heading',{name:'Pay for your client weddings, not every month.'}))
    await ready(page.getByText('Credit package pricing is not publicly available yet.',{exact:false}))
    await overflow(page,name+' pilot pricing')
    await page.route('**/api/professional-pricing',route=>route.fulfill({json:{published:true,onSale:false,packs:[{quantity:5,amount:749900}]}}))
    await page.reload()
    await ready(page.getByRole('heading',{name:'5 wedding credits'}))
    await ready(page.getByText('Online payment isn’t open yet',{exact:false}))
    assert.equal(await page.getByRole('button',{name:/checkout|buy/i}).count(),0,'public pricing must not create orders')
    await overflow(page,name+' published pricing')
    await page.close()
  }
  // Same-tab campaign journey, with real UI and fake signed-in API responses.
  // The server security and database behavior are tested independently in Go.
  const page=await browser.newPage({viewport:{width:390,height:844}})
  page.on('pageerror',error=>problems.push('onboarding: '+error.message))
  let signedIn=false
  const captured=[]
  await page.route('**/api/workspace/session',route=>route.fulfill({json:{configured:true,professionalOnboarding:true,...(signedIn?{name:'Sample planner',professionalPilot:true}:{})}}))
  await page.route('**/api/workspace/professional',route=>route.fulfill({json:{canCreate:false,organizations:[],invitations:[]}}))
  await page.route('**/api/workspace/professional/campaign',route=>{
    captured.push(route.request().postDataJSON());return route.fulfill({status:204})
  })
  await page.goto(base+'/for-wedding-planners?utm_source=google&utm_medium=cpc&utm_campaign=planner-pilot&gclid=discard-me')
  await ready(page.getByRole('link',{name:'Get started with the pilot'}))
  signedIn=true
  await page.getByRole('link',{name:'Get started with the pilot'}).click()
  await ready(page.getByRole('heading',{name:'Request professional pilot access'}))
  await page.waitForFunction(()=>sessionStorage.getItem('spp-professional-campaign-v1')===null)
  assert.deepEqual(captured,[{source:'google',medium:'cpc',campaign:'planner-pilot'}])
  await overflow(page,'mobile application')
  await page.close()
  const optOut=await browser.newPage({viewport:{width:390,height:844}})
  await optOut.addInitScript(()=>localStorage.setItem('spp-google-analytics','no'))
  await optOut.route('**/api/workspace/session',route=>route.fulfill({json:{configured:true,professionalOnboarding:true}}))
  await optOut.goto(base+'/for-wedding-planners?utm_source=google')
  await ready(optOut.getByRole('link',{name:'Get started with the pilot'}))
  assert.equal(await optOut.evaluate(()=>sessionStorage.getItem('spp-professional-campaign-v1')),null)
  await optOut.close()
  // A slow or failed session check must not leave email as the only way in.
  for(const [mode,answer] of [['slow',()=>{}],['failed',route=>route.abort()]]){
    const waiting=await browser.newPage({viewport:{width:390,height:844}})
    await waiting.route('**/api/workspace/session',answer)
    for(const [path,count] of [['',2],['/pricing',3],['/demo',2]]){
      await waiting.goto(base+'/for-wedding-planners'+path)
      const actions=waiting.locator('main .public-primary, main .professional-contact')
      await ready(actions.first())
      await waiting.waitForTimeout(300)
      const links=await actions.evaluateAll(items=>items.map(item=>item.getAttribute('href')))
      assert.ok(links.length>=count && links.every(link=>link==='/#professional'),mode+path+': '+links)
    }
    await waiting.close()
  }
  // An agency from before the free wedding was automatic adds it without an email.
  const agency=await browser.newPage({viewport:{width:390,height:844}})
  agency.on('pageerror',error=>problems.push('free wedding: '+error.message))
  let claimed=false
  await agency.route('**/api/workspace/session',route=>route.fulfill({json:{configured:true,accountId:'a1',name:'Sample planner',professionalPilot:true,professionalOnboarding:true}}))
  await agency.route('**/api/workspace/professional',route=>route.fulfill({json:{canCreate:true,organizations:[{id:'o1',name:'Jasmine Events',role:'owner'}],invitations:[]}}))
  await agency.route('**/api/workspace/professional/organizations/o1/credit-packs',route=>route.fulfill({json:{onSale:false,packs:null,orders:[]}}))
  await agency.route('**/api/workspace/professional/organizations/o1',route=>route.fulfill({json:{organization:{id:'o1',name:'Jasmine Events',role:'owner'},staff:[],invitations:[],weddings:[],
    passRequired:true,passAvailable:false,activation:{hasGuests:false,hasPublishedPortal:false},credits:{available:claimed?1:0,used:0,revoked:0,freeWedding:!claimed,grants:[]}}}))
  await agency.route('**/api/workspace/professional/organizations/o1/free-wedding',route=>{claimed=true;return route.fulfill({status:204})})
  await agency.goto(base+'/#professional')
  const add=agency.getByRole('button',{name:'Add my free wedding'})
  await ready(add.first())
  assert.equal(await agency.getByRole('link',{name:'Email us for a credit'}).count(),0)
  await overflow(agency,'free wedding')
  if(process.env.SHOT) await agency.screenshot({path:process.env.SHOT,fullPage:true})
  await add.first().click()
  await ready(agency.getByText('Your free wedding is added.',{exact:false}))
  await ready(agency.getByText('1 wedding credit available',{exact:true}))
  assert.equal(await add.count(),0)
  await agency.close()
  // A client sees when the planner last saved, in the wedding's time zone.
  const client=await browser.newPage({viewport:{width:390,height:844}})
  client.on('pageerror',error=>problems.push('client portal: '+error.message))
  await client.route('**/api/workspace/session',route=>route.fulfill({json:{configured:true,name:'Sample client',professionalPilot:true}}))
  await client.route('**/api/workspace/client-portals',route=>route.fulfill({json:[{id:'p1',inviteId:'i1',title:'Sample wedding',organization:'Jasmine Events',accepted:true,expiresAt:''}]}))
  await client.route('**/api/workspace/client-portals/p1',route=>route.fulfill({json:{title:'Sample wedding',organization:'Jasmine Events',date:'2027-02-10',
    timeZone:'Asia/Kolkata',update:'Rooms are nearly done.',updatedAt:'2026-12-20T20:00:00Z',milestones:[],events:[]}}))
  await client.goto(base+'/#client-portal')
  await ready(client.getByText(/Page last updated by your planner: 21 Dec 2026, 1:30\sam/i))
  await overflow(client,'mobile client portal')
  await client.close()
  assert.deepEqual(problems,[])
  console.log('Professional public routes, sample interactions, pricing gates, consented attribution, desktop and mobile overflow: PASS')
} finally { await browser.close() }
