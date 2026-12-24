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
  assert.match(article, /<h2>Example<\/h2>/)
  assert.match(article, /<li>Two<\/li>/)
  assert.match(article, /&lt;iframe&gt;/)
  assert.match(built.get('/blog/feed.xml'), /Food &amp; rooms/)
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
