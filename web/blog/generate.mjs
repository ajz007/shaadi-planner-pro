import { readFileSync, readdirSync } from 'node:fs'

const base = 'https://shaadiplannerpro.com'
const read = file => readFileSync(new URL(file, import.meta.url), 'utf8')
import {escape, parsePost, pictures, routes, todayIST} from './content.mjs'
export {parsePost}
const actions = {
  Invitations: ['/invitations', 'Preview an invitation'],
  Family: ['/#demo', 'Explore the family planner'],
  Professionals: ['/for-wedding-planners', 'Explore the planner workspace'],
}

export function pages(posts, script, today = todayIST()) {
  if (new Set(posts.map(p => p.slug)).size !== posts.length) throw Error('Duplicate guide')
  const live = posts.filter(p => p.status === 'published' || (p.status === 'scheduled' && p.date <= today))
    .sort((a,b) => b.date.localeCompare(a.date))
  for (const p of live) {
    for (const link of p.links) {
      if (!routes.has(link) && !live.some(q=>q.path===link)) throw Error(p.slug+' broken link '+link)
    }
    if (!routes.has(actions[p.category][0])) throw Error('Unknown product route')
  }
  const home = { title: 'Indian wedding guides', description: 'Plan your guest list, write a WhatsApp invitation or work out a budget for your wedding.', path: '/blog/' }
  const output = new Map()
  for (const p of [home, ...live]) {
    const url = base + p.path
    const image = base + (p.image || (p.category === 'Professionals' ? '/blog/media/agency.jpg' : '/blog/media/designs.jpg'))
    const action = p.slug === 'wedding-website-rsvp' ? ['/shop/wedding-pass','See Family Pass pricing and RSVPs'] : actions[p.category]
    const download = p.slug === 'wedding-planner-client-onboarding'
      ? '<a href="/blog/client-onboarding.csv" download>Download the onboarding workbook (CSV)</a>' : ''
    const title = escape(p.title), desc = escape(p.description)
    const schema = { '@context':'https://schema.org', '@type': p === home ? 'CollectionPage' : 'BlogPosting',
      headline:p.title, description:p.description, url, datePublished:p.date,
      image, inLanguage:p.lang || 'en-IN', dateModified:p.reviewed, author:{ '@type':p.author && p.author !== 'Shaadi Planner Pro' ? 'Person':'Organization', name:p.author || 'Shaadi Planner Pro', url:base } }
    const cards = live.filter(other => other !== p).sort((a,b) =>
      Number(b.category === p.category) - Number(a.category === p.category))
      .slice(0, p === home ? live.length : 2).map(other =>
      `<a class="card" data-category="${other.category}" lang="${other.lang}" href="${other.path}"><small>${other.category}</small>
      <h3>${escape(other.title)}</h3>${escape(other.description)}<b>Read guide →</b></a>`).join('')
    output.set(p.path, `<!doctype html>
<html lang="${p.lang || 'en-IN'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} | Shaadi Planner Pro</title><meta name="description" content="${desc}">
<link rel="canonical" href="${url}"><link rel="alternate" type="application/rss+xml" href="/blog/feed.xml">
<meta property="og:image" content="${image}"><meta name="twitter:card" content="summary_large_image">
<meta property="og:title" content="${title}"><meta property="og:description" content="${desc}">
<meta property="og:url" content="${url}"><meta property="og:type" content="${p === home ? 'website':'article'}">
<script type="application/ld+json">${JSON.stringify(schema).replaceAll('<','\\u003c')}</script>
<style>${read('style.css')}</style><script type="module" src="${script}"></script></head>
<body><header><a href="/">Shaadi Planner Pro</a><div role="navigation" aria-label="Site"><a href="/invitations">Invitations</a><a href="/shop">Shop</a><a href="/blog/"${p === home ? ' aria-current="page"' : ''}>Guides</a><a class="account" href="/#workspace">Sign in</a></div></header>
<main><article><small>${p.category || 'The planning library'}</small><h1>${title}</h1><p class="intro">${desc}</p>
${p === home ? '<a class="button" href="/blog/wedding-budget/#calculator">Try the budget calculator →</a>' :
`<aside>${escape(p.author)} · Published <time datetime="${p.date}">${p.date}</time>${p.reviewed ? " · Reviewed "+p.reviewed : ""}</aside>${download}
${p.body}<a class="button" data-action href="${action[0]}">${action[1]} →</a>
<a class="share" rel="noreferrer" href="https://wa.me/?text=${encodeURIComponent(url)}">Share on WhatsApp</a><details><summary>About the author</summary><p>${escape(p.author)} · ${p.category === "Professionals" ? "Guides to agency workflows using fictional projects from the Shaadi Planner Pro demo." : "Practical guides for families using Shaadi Planner Pro. Examples use illustrative budgets and fictional guests."}</p></details>`}
</article>${cards ? `<h2>${p === home ? 'Browse all guides' : 'Keep planning'}</h2>${p === home ? '<label id="filter" hidden>Show guides <select><option value="">All topics</option><option>Invitations</option><option>Family</option><option>Professionals</option></select></label>' : ''}<section>${cards}</section>` : ''}
</main><footer><a href="/">Home</a> · <a href="/privacy">Privacy</a> · <a href="/blog/feed.xml">RSS</a>
<button id="analytics" hidden></button></footer></body></html>`)
  }
  output.set('/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', '/shop', '/invitations', '/for-wedding-planners', ...output.keys()].map(path =>
    '<url><loc>' + base + path + '</loc></url>').join('')}</urlset>`)
  output.set('/blog/feed.xml', `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Shaadi Planner Pro</title><link>${base}/blog/</link><description>Wedding guides</description>
${live.map(p => `<item><title>${escape(p.title)}</title><description>${escape(p.description)}</description><link>${base+p.path}</link><guid>${base+p.path}</guid><pubDate>${new Date(p.date).toUTCString()}</pubDate></item>`).join('')}
</channel></rss>`)
  return output
}

function loadPosts() {
  const files = readdirSync(new URL('posts/', import.meta.url)).filter(f => f.endsWith('.md')).sort()
  return files.map(f => parsePost(f, read('posts/' + f)))
}

function generate(script) {
  const posts = loadPosts()
  if (!posts.some(p => p.slug === 'wedding-budget' && p.status === 'published' && p.body.includes('id="calculator"')))
    throw Error('Missing featured calculator')
  const out = pages(posts,script)
  for (const pic of pictures) out.set('/blog/media/'+pic+'.jpg',readFileSync(new URL('media/'+pic+'.jpg',import.meta.url)))
  out.set('/blog/client-onboarding.csv',read('client-onboarding.csv'))
  return out
}

export function weddingGuides() {
  let client, isBuild
  return {
    name: 'wedding-guides',
    configureServer(server) {
      server.watcher.on('all', (_, file) => {
        if (file.replaceAll('\\','/').includes('/blog/')) server.ws.send({type:'full-reload'})
      })
      server.middlewares.use((req,res,next)=>{
        const path = req.url?.split('?')[0] || ''
        if (path !== '/sitemap.xml' && path !== '/blog' && !path.startsWith('/blog/')) return next()
        if (path === '/blog/editor/') {
          res.setHeader('Content-Type','text/html; charset=utf-8')
          const rows = loadPosts().map(p => '<tr><td>'+escape(p.title)+'</td><td>'+p.status+'</td><td>'+p.date+'</td><td>'+p.lang+'</td><td>'+p.slug+'.md</td></tr>')
          return res.end('<!doctype html><meta name="robots" content="noindex"><title>Editorial queue</title><style>'+read('style.css')+'</style><h1>Editorial queue</h1><p>Development only. Edit Markdown in web/blog/posts and submit changes by PR.</p><table><tr><th>Guide</th><th>Status</th><th>Date</th><th>Language</th><th>File</th></tr>'+rows.join('')+'</table>')
        }
        const files = generate('/src/guides.ts')
        if (files.has(path+'/')) {
          res.writeHead(302,{Location:path+'/'})
          return res.end()
        }
        const source = files.get(path)
        if (!source) { res.writeHead(404); return res.end() }
        res.setHeader('Content-Type',path.endsWith('.jpg')?'image/jpeg':path.endsWith('.csv')?'text/csv':path.endsWith('.xml')?'application/xml':'text/html; charset=utf-8')
        // Vite's client reloads the document on content changes.
        res.end(path.endsWith('/') ? source.replace('</head>','<script type="module" src="/@vite/client"></script></head>') : source)
      })
    },
    configResolved(config) { isBuild = config.command === 'build' },
    buildStart() {
      if (isBuild) client = this.emitFile({ type: 'chunk', id: 'src/guides.ts' })
    },
    generateBundle() {
      for (const [path, source] of generate('/' + this.getFileName(client))) {
        const fileName = path.slice(1) + (path.endsWith('/') ? 'index.html' : '')
        this.emitFile({ type: 'asset', fileName, source })
      }
    },
  }
}
