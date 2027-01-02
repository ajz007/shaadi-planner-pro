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
    await page.goto(base+'/for-wedding-planners/getting-started')
    await ready(page.getByRole('heading',{name:'Get started, step by step'}))
    assert.equal(await page.locator('.getting-started-steps li').count(),13)
    for(const link of await page.locator('.getting-started-video').all()) assert.match(await link.getAttribute('href'),/^https:\/\/(youtu\.be|(www\.)?youtube\.com)\/\S+$/)
    await overflow(page,name+' getting started')
    // Every sample link opens a real page of the demo.
    for(const href of new Set(await page.locator('.getting-started-steps a[href*="/demo#"]').evaluateAll(items=>items.map(item=>item.getAttribute('href'))))){
      await page.goto('about:blank')
      await page.goto(base+href)
      await ready(page.getByRole('navigation',{name:'Demo view'}))
      await page.waitForTimeout(150)
      assert.equal(await page.getByRole('alert').count(),0,name+' '+href)
      assert.equal(await page.getByText('This page is unavailable for your role.',{exact:false}).count(),0,name+' '+href)
    }
    await page.goto('about:blank')
    await page.goto(base+'/for-wedding-planners')
    await ready(page.getByRole('heading',{name:'Run every client wedding from one place'}))
    assert.match(await page.getByRole('link',{name:'Watch how it works'}).getAttribute('href'),/^https:\/\/youtu\.be\//)
    for(const link of await page.locator('main a[href*="wa.me"]').all()) assert.match(await link.getAttribute('href'),/^https:\/\/wa\.me\/919653176548\?text=/)
    assert.equal(await page.locator('main a[href*="wa.me"]').count(),2)
    await overflow(page,name+' planner page')
    await page.getByRole('link',{name:'Try the demo',exact:true}).click()
    await ready(page.getByRole('heading',{name:'Explore a wedding planning agency'}))
    await overflow(page,name+' demo choices')
    const view=page.getByRole('navigation',{name:'Demo view'})
    const see=async role=>{await view.getByRole('link',{name:role,exact:true}).click();await page.waitForURL('**#'+role.toLowerCase())}
    const heading=text=>page.getByRole('heading',{name:text,exact:true})
    // The owner sees every wedding, its money and each section of the agency.
    await page.getByRole('link',{name:/Open as owner/}).click()
    await page.getByText('Owner · Jasmine Kaur').waitFor({state:'attached'})
    assert.equal(await page.getByRole('heading',{level:1}).innerText(),'Jasmine Events')
    await ready(heading('Vendor payments due'))
    assert.equal(await page.getByRole('link',{name:'Open wedding',exact:true}).count(),3)
    assert.equal(await page.getByRole('link',{name:'My weddings'}).count(),0,'the demo should not lead into a real account')
    const tabs=page.getByRole('navigation',{name:'Agency sections'})
    for(const [tab,title] of [['Projects','Wedding projects'],['Vendors','Agency vendors'],['Templates','Reusable wedding templates'],['Clients','Client portals'],['Team','Team'],['Brand','Your brand'],['Dashboard','Dashboard']]){
      await tabs.getByRole('button',{name:tab,exact:true}).click()
      await ready(heading(title))
      await overflow(page,name+' owner '+tab)
    }
    // Staff see their own tasks and weddings, and no money.
    await see('Staff')
    await page.getByText('Staff member · Ananya Rao').waitFor({state:'attached'})
    await ready(heading('My work'))
    assert.equal(await tabs.getByRole('button',{name:'Team',exact:true}).count(),0)
    await page.getByRole('button',{name:'Mark done Finalize room allocation'}).first().click()
    await ready(page.getByRole('button',{name:'Undo Finalize room allocation'}).first())
    await tabs.getByRole('button',{name:'Dashboard',exact:true}).click()
    await ready(heading('Active weddings'))
    assert.equal(await heading('Vendor payments due').count(),0,'staff must not see vendor payments')
    assert.equal(await page.getByRole('link',{name:'Rohan & Nisha Wedding'}).count(),0,'staff must not see a wedding they are not on')
    for(const [path,title] of [['','Overview'],['/guests','Guest List'],['/family-responsibilities','Tasks & assignments'],['/wedding-timeline','Wedding Timeline'],['/accommodation','Accommodation'],['/vendor-contacts','Vendor contacts & call sheets']]){
      await page.evaluate(hash=>{location.hash=hash},'#staff/aarav-meera'+path)
      await ready(page.locator('.wedding-hero').getByRole('heading',{name:title,exact:true}))
      await page.waitForTimeout(150)
      assert.equal(await page.getByRole('alert').count(),0,name+' staff '+path)
      await overflow(page,name+' staff wedding '+path)
    }
    await page.evaluate(()=>{location.hash='#staff/aarav-meera/budget-vs-actual'})
    await ready(page.getByText('This page is unavailable for your role.',{exact:false}))
    // What staff finished shows on the client's page, and the owner is asked about the message.
    await see('Client')
    await ready(page.getByText('Signed in as Meera Dubey'))
    await ready(page.getByRole('listitem').filter({hasText:'Hotel rooms allotted to guests'}).getByText('Complete',{exact:true}))
    await overflow(page,name+' client')
    await see('Owner')
    await tabs.getByRole('button',{name:'Clients',exact:true}).click()
    await page.locator('.client-admin select').first().selectOption({label:'Aarav & Meera Wedding'})
    await ready(heading('Does your message still read right?'))
    await page.getByLabel('Message from the planner').fill('Every room is ready.')
    await page.getByLabel(/checked the preview/).check()
    await page.getByRole('button',{name:'Save published update'}).click()
    await ready(page.getByText('Client portal published.'))
    await see('Client')
    await ready(page.locator('.client-portal .client-update').getByText('Every room is ready.',{exact:true}))
    for(const [path,title] of [['','Overview'],['/budget-vs-actual','Budget vs Actual'],['/vendor-payments?show=due','Vendor Payments'],['/transportation','Transportation'],['/schedule-board','Schedule Board'],['/wedding-day','Wedding Day'],['/settings','Settings']]){
      await page.evaluate(hash=>{location.hash=hash},'#owner/rohan-nisha'+path)
      await ready(page.locator('.wedding-hero').getByRole('heading',{name:title,exact:true}))
      await page.waitForTimeout(150)
      assert.equal(await page.getByRole('alert').count(),0,name+' owner '+path)
      await overflow(page,name+' owner wedding '+path)
    }
    assert.equal(writes.length,0,'sample should not write to real workspace')
    await view.getByRole('link',{name:'Demo',exact:true}).click()
    await ready(page.getByRole('heading',{name:'Explore a wedding planning agency'}))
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
  await ready(page.getByRole('link',{name:'Start free'}).first())
  signedIn=true
  await page.getByRole('link',{name:'Start free'}).first().click()
  await ready(page.getByRole('heading',{name:'Tell us about your business'}))
  await page.waitForFunction(()=>sessionStorage.getItem('spp-professional-campaign-v1')===null)
  assert.deepEqual(captured,[{source:'google',medium:'cpc',campaign:'planner-pilot'}])
  await overflow(page,'mobile application')
  await page.close()
  const optOut=await browser.newPage({viewport:{width:390,height:844}})
  await optOut.addInitScript(()=>localStorage.setItem('spp-google-analytics','no'))
  await optOut.route('**/api/workspace/session',route=>route.fulfill({json:{configured:true,professionalOnboarding:true}}))
  await optOut.goto(base+'/for-wedding-planners?utm_source=google')
  await ready(optOut.getByRole('link',{name:'Start free'}).first())
  assert.equal(await optOut.evaluate(()=>sessionStorage.getItem('spp-professional-campaign-v1')),null)
  await optOut.close()
  // A slow or failed session check must not leave email as the only way in.
  for(const [mode,answer] of [['slow',()=>{}],['failed',route=>route.abort()]]){
    const waiting=await browser.newPage({viewport:{width:390,height:844}})
    await waiting.route('**/api/workspace/session',answer)
    for(const [path,count] of [['',2],['/pricing',3],['/demo',1]]){
      await waiting.goto(base+'/for-wedding-planners'+path)
      const actions=waiting.locator('main .public-primary')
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
  await ready(agency.getByText('1 wedding credit',{exact:true}))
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
