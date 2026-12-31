import test from 'node:test'
import assert from 'node:assert/strict'
import { pages, parsePost } from './generate.mjs'

const meta = { title: 'Food & rooms', description: 'Sample', category: 'Family', date: '2026-12-25', status: 'published' }
function post(name, fields = {}) {
  return parsePost(name + '.md', JSON.stringify({...meta, ...fields}) + '\n\n## Example\n\n<iframe>\n\n- One\n- Two')
}

test('only published guides are discoverable and articles work without JS', () => {
  const built = pages([post('one'), post('hidden', {status:'draft', title:'Secret'})], '/guide.js')
  assert.deepEqual([...built.keys()], ['/blog/','/blog/one/','/sitemap.xml','/blog/feed.xml'])
  for (const html of built.values()) {
    assert.doesNotMatch(html, /Secret|\/hidden\//)
    assert.match(html, /\/blog\/one\//)
  }
  const article = built.get('/blog/one/')
  assert.match(article, /<h2 id="part-1">Example<\/h2>/)
  assert.match(article, /<li>Two<\/li>/)
  assert.match(article, /&lt;iframe&gt;/)
  assert.match(built.get('/blog/feed.xml'), /Food &amp; rooms/)
})

test('guides link to the products and the sitemap lists the planners page', () => {
  const built = pages([post('one')], '/guide.js')
  for (const path of ['/blog/','/blog/one/'])
    for (const href of ['/invitations','/shop','/blog/','/#workspace'])
      assert.ok(built.get(path).match(/<header>.*<\/header>/)[0].includes('href="'+href+'"'), path+' '+href)
  assert.match(built.get('/sitemap.xml'), /<loc>https:\/\/shaadiplannerpro\.com\/for-wedding-planners<\/loc>/)
})

test('malformed metadata fails closed and titles cannot break JSON-LD', () => {
  assert.throws(() => post('../escape'))
  for (const invalid of [{category:'unknown'}, {date:'2026-02-30'}, {status:'typo'}, {title:''}])
    assert.throws(() => post('example', invalid))
  assert.throws(() => pages([post('one'),post('one')], '/guide.js'))
  const title = '</script><script>alert(1)</script>'
  const html = pages([post('sample',{title})], '/guide.js').get('/blog/sample/')
  assert.ok(!html.includes(title))
  assert.equal(JSON.parse(html.match(/application\/ld\+json">(.+?)<\/script>/)[1]).headline, title)
})

test('scheduled articles stay out of cards, feed and sitemap until the IST publication date', async () => {
  const { todayIST } = await import('./content.mjs')
  const midnight = Date.parse('2027-01-02T18:30:00Z')
  assert.equal(todayIST(midnight-1),'2027-01-02')
  assert.equal(todayIST(midnight),'2027-01-03')
  const future = post('scheduled-guide',{status:'scheduled',date:'2027-01-03'})
  const before = pages([future],'/client.js',todayIST(midnight-1))
  for (const html of before.values()) assert.ok(!html.includes('scheduled-guide'))
  assert.ok(pages([future],'/client.js',todayIST(midnight)).has(future.path))
})

test('reject unsafe destinations, broken references and missing image alt text',()=>{
  const parse = body => parsePost('article.md',JSON.stringify(meta)+'\n\n'+body)
  for (const invalid of ['[test](javascript:alert)','[test](//external)','![](designs.jpg)','![x](missing.jpg)','[test](/shop/unknown)'])
    assert.throws(()=>parse(invalid))
  assert.throws(()=>pages([parse('[Draft](/blog/draft/)'),post('draft',{status:'draft'})],'/client.js'))
  assert.match(parse('![Gallery](designs.jpg)').body,/alt="Gallery"/)
  assert.match(parse('> Try this').body,/data-copy/)
})

test('approved article photos and demo route render safely with original social image', () => {
  const parse = body => parsePost('article.md',JSON.stringify(meta)+'\n\n'+body)
  const article = parse('![Guest pickup](wedding-guest-pickup.jpg)\n\n![Pickup plan](wedding-pickup-plan.jpg)\n\n![Demo](wedding-transport-demo.jpg)\n\n[Transportation demo](/#demo/transportation)')
  const html = pages([article],'/client.js').get(article.path)
  for (const image of ['wedding-guest-pickup','wedding-pickup-plan','wedding-transport-demo'])
    assert.match(html, new RegExp('src="/blog/media/'+image+'\\.jpg"'))
  assert.match(html, /property="og:image" content="https:\/\/shaadiplannerpro\.com\/blog\/media\/wedding-guest-pickup\.jpg"/)
  assert.equal(JSON.parse(html.match(/application\/ld\+json">(.+?)<\/script>/)[1]).image,
    'https://shaadiplannerpro.com/blog/media/wedding-guest-pickup.jpg')
  assert.match(html, /data-action href="\/#demo\/transportation"/)
  for (const invalid of ['![x](unapproved-photo.jpg)','![x](../wedding-guest-pickup.jpg)','![](wedding-guest-pickup.jpg)'])
    assert.throws(()=>parse(invalid))
})
