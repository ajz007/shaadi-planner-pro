import { readFileSync, readdirSync } from 'node:fs'

const base = 'https://shaadiplannerpro.com'
const read = file => readFileSync(new URL(file, import.meta.url), 'utf8')
const escape = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const actions = {
  Invitations: ['/invitations', 'Preview an invitation'],
  Family: ['/#demo', 'Explore the family planner'],
  Professionals: ['/for-wedding-planners', 'Explore the planner workspace'],
}

// A deliberately small Markdown subset. Never interpolate raw author HTML.
export function parsePost(file, source) {
  const slug = file.slice(0, -3)
  const [header, ...blocks] = source.trim().split(/\r?\n\s*\r?\n/)
  const { title, description, category, date, status } = JSON.parse(header)
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) ||
      ![title, description, date].every(x => typeof x === 'string' && x.trim()) ||
      !Object.hasOwn(actions, category) || typeof category !== 'string' ||
      !['published','draft'].includes(status) || !blocks.length ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date).toISOString().slice(0,10) !== date)
    throw Error('Invalid guide: ' + file)
  const body = blocks.map(block => {
    const s = escape(block)
    if (s.startsWith('## ')) return '<h2>' + s.slice(3) + '</h2>'
    if (s.startsWith('&gt; ')) return '<blockquote>' + s.slice(5) + '</blockquote>'
    if (s.startsWith('- ')) return '<ul>' + s.split(/\r?\n/).map(line => '<li>' + line.slice(2) + '</li>').join('') + '</ul>'
    if (s === '[budget]') return read('budget.html')
    return '<p>' + s + '</p>'
  }).join('\n')
  return { slug, title, description, category, date, status, body, path: '/blog/' + slug + '/' }
}

export function pages(posts, script) {
  const live = posts.filter(p => p.status === 'published').sort((a,b) => b.date.localeCompare(a.date))
  if (new Set(live.map(p => p.slug)).size !== live.length) throw Error('Duplicate guide')
  const home = { title: 'Indian wedding guides', description: 'Plan your guest list, write a WhatsApp invitation or work out a budget for your wedding.', path: '/blog/' }
  const output = new Map()
  for (const p of [home, ...live]) {
    const url = base + p.path
    const title = escape(p.title), desc = escape(p.description)
    const schema = { '@context':'https://schema.org', '@type': p === home ? 'CollectionPage' : 'BlogPosting',
      headline:p.title, description:p.description, url, datePublished:p.date,
      author:{ '@type':'Organization', name:'Shaadi Planner Pro', url:base } }
    const cards = live.filter(other => other !== p).sort((a,b) =>
      Number(b.category === p.category) - Number(a.category === p.category))
      .slice(0, p === home ? live.length : 2).map(other =>
      `<a class="card" href="${other.path}"><small>${other.category}</small>
      <h3>${escape(other.title)}</h3>${escape(other.description)}<b>Read guide →</b></a>`).join('')
    output.set(p.path, `<!doctype html>
<html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} | Shaadi Planner Pro</title><meta name="description" content="${desc}">
<link rel="canonical" href="${url}"><link rel="alternate" type="application/rss+xml" href="/blog/feed.xml">
<meta property="og:title" content="${title}"><meta property="og:description" content="${desc}">
<meta property="og:url" content="${url}"><meta property="og:type" content="${p === home ? 'website':'article'}">
<script type="application/ld+json">${JSON.stringify(schema).replaceAll('<','\\u003c')}</script>
<style>${read('style.css')}</style><script type="module" src="${script}"></script></head>
<body><header><a href="/">Shaadi Planner Pro</a><a href="/blog/">Wedding guides</a></header>
<main><article><small>${p.category || 'The planning library'}</small><h1>${title}</h1><p class="intro">${desc}</p>
${p === home ? '<a class="button" href="/blog/wedding-budget/#calculator">Try the budget calculator →</a>' :
`<aside>Shaadi Planner Pro · <time datetime="${p.date}">${p.date}</time></aside>
${p.body}<a class="button" data-action href="${actions[p.category][0]}">${actions[p.category][1]} →</a>
<a class="share" rel="noreferrer" href="https://wa.me/?text=${encodeURIComponent(url)}">Share on WhatsApp</a>`}
</article>${cards ? `<h2>${p === home ? 'Browse all guides' : 'Keep planning'}</h2><section>${cards}</section>` : ''}
</main><footer><a href="/">Home</a> · <a href="/privacy">Privacy</a> · <a href="/blog/feed.xml">RSS</a>
<button id="analytics" hidden></button></footer></body></html>`)
  }
  output.set('/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', '/shop', '/invitations', ...output.keys()].map(path =>
    '<url><loc>' + base + path + '</loc></url>').join('')}</urlset>`)
  output.set('/blog/feed.xml', `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Shaadi Planner Pro</title><link>${base}/blog/</link><description>Wedding guides</description>
${live.map(p => `<item><title>${escape(p.title)}</title><description>${escape(p.description)}</description><link>${base+p.path}</link><guid>${base+p.path}</guid><pubDate>${new Date(p.date).toUTCString()}</pubDate></item>`).join('')}
</channel></rss>`)
  return output
}

function generate(script) {
  const files = readdirSync(new URL('posts/', import.meta.url)).filter(f => f.endsWith('.md')).sort()
  const posts = files.map(f => parsePost(f, read('posts/' + f)))
  if (!posts.some(p => p.slug === 'wedding-budget' && p.status === 'published' && p.body.includes('id="calculator"')))
    throw Error('Missing featured calculator')
  return pages(posts, script)
}

export function weddingGuides() {
  let client
  return {
    name: 'wedding-guides',
    apply: 'build',
    buildStart() {
      client = this.emitFile({ type: 'chunk', id: 'src/guides.ts' })
    },
    generateBundle() {
      for (const [path, source] of generate('/' + this.getFileName(client))) {
        const fileName = path.slice(1) + (path.endsWith('/') ? 'index.html' : '')
        this.emitFile({ type: 'asset', fileName, source })
      }
    },
  }
}
