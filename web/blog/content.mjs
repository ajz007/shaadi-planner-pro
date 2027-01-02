import {readFileSync} from 'node:fs'

export const escape = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export const routes = new Set(['/invitations','/shop/wedding-pass','/for-wedding-planners','/for-wedding-planners/demo','/#demo','/#demo/guest-list','/#demo/transportation','/#workspace','/shop','/shop/message-pack'])
export const pictures = ['agency','designs','wedding-guest-pickup','wedding-pickup-plan','wedding-transport-demo','whatsapp-wedding-video','wedding-video-sharing-plan']
const slug = /^[a-z0-9]+(-[a-z0-9]+)*$/
export const todayIST = (now = Date.now()) => new Date(now + 19800000).toISOString().slice(0,10)
const validDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().startsWith(s)
const fail = (file, reason) => { throw Error(file + ': ' + reason) }

export function parsePost(file, source) {
  const id = file.slice(0,-3)
  const [header,...blocks] = source.trim().replaceAll('\r\n','\n').split(/\n\s*\n/)
  const {title,description,category,date,status,lang='en-IN',author='Shaadi Planner Pro',reviewed} = JSON.parse(header)
  if (!slug.test(id) || ![title,description,author].every(x => typeof x === 'string' && x.trim()) ||
      !['Invitations','Family','Professionals'].includes(category) ||
      !['draft','scheduled','published'].includes(status) || !['en-IN','hi','gu'].includes(lang) ||
      !validDay(date) || (reviewed !== undefined && (!validDay(reviewed) || reviewed < date)) || !blocks.length)
    fail(file,'invalid metadata or empty article')
  const links = [], headings = [], tasks = new Set()
  const inline = text => escape(text).replace(/\[([^\]]+)\]\(([^)]*)\)/g, (_,label,href) => {
    if (!routes.has(href) && !/^\/blog\/[a-z0-9-]+\/$/.test(href)) fail(file,'invalid destination '+href)
    links.push(href)
    return '<a '+(routes.has(href)?'data-action ':'')+'href="'+href+'">'+label+'</a>'
  })
  let image
  const body = blocks.map(block=>{
    if (block.startsWith('## ')) {
      headings.push(escape(block.slice(3)))
      return '<h2 id="part-'+headings.length+'">'+headings.at(-1)+'</h2>'
    }
    if (block.startsWith('![')) {
      const match = block.match(/^!\[([^\]]+)\]\(([a-z0-9]+(?:-[a-z0-9]+)*)\.jpg\)$/)
      if (!match || !match[1].trim() || !pictures.includes(match[2])) fail(file,'unknown image or missing alt')
      const src = '/blog/media/'+match[2]+'.jpg'
      image ??= src
      return '<figure><img loading="lazy" width="958" height="625" src="'+src+'" alt="'+escape(match[1])+'"></figure>'
    }
    if (block.startsWith('> ')) {
      const quote = block.slice(2)
      return '<blockquote><span'+(/[\u0900-\u097F]/.test(quote)?' lang="hi"':'')+'>'+escape(quote)+'</span><button hidden data-copy>Copy message</button></blockquote>'
    }
    if (block.startsWith('|')) {
      const rows = block.split('\n').map(line=>line.slice(1,-1).split('|').map(s=>s.trim()))
      const [head,border,...data] = rows
      if (!data.length || !border.every(c=>/^-{3,}$/.test(c)) || rows.some(r=>r.length!==head.length)) fail(file,'invalid table')
      return '<div class="scroll" tabindex="0" role="region" aria-label="Comparison"><table><thead><tr>'+
        head.map(c=>'<th scope="col">'+inline(c)+'</th>').join('')+'</tr></thead><tbody>'+
        data.map(row=>'<tr>'+row.map(c=>'<td>'+inline(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
    }
    if (block.startsWith('- ')) return '<ul>'+block.split('\n').map(line=>{
      if (!line.startsWith('- ')) fail(file,'invalid list item')
      if (!line.startsWith('- [ ] ')) return '<li>'+inline(line.slice(2))+'</li>'
      const task = line.slice(6)
      if (!task.trim() || tasks.has(task)) fail(file,'invalid or repeated task')
      tasks.add(task)
      return '<li class="task"><label><input type="checkbox">'+escape(task)+'</label></li>'
    }).join('')+'</ul>'
    if (block === '[budget]') {
      if (id !== 'wedding-budget') fail(file,'calculator reserved for wedding-budget')
      return readFileSync(new URL('budget.html',import.meta.url),'utf8')
    }
    return '<p>'+inline(block)+'</p>'
  }).join('\n')
  const toc = headings.length>1 ? '<nav aria-label="Contents"><strong>In this guide</strong><ol>'+headings.map((h,i)=>'<li><a href="#part-'+(i+1)+'">'+h+'</a></li>').join('')+'</ol></nav>' : ''
  const controls = tasks.size ? '<div class="tools" hidden id="tasks"><output></output><button type="button">Clear checklist</button></div>' : ''
  return {slug:id,title,description,category,date,status,lang,author,reviewed,links,image,body:toc+controls+body,path:'/blog/'+id+'/'}
}
