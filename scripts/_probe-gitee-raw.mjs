const r = await fetch('https://gitee.com/api/v5/repos/oschina/mcp-gitee/issues?per_page=2&state=all')
const raw = await r.json()
const i = raw[0]
console.log('keys:', Object.keys(i).join(', '))
console.log('number:', i.number, 'id:', i.id, 'index?:', i.index, 'iid?', i.iid, 'identifier:', i.ident, 'url:', i.url, 'html_url:', i.html_url)
console.log('full:', JSON.stringify(i).slice(0, 1500))
