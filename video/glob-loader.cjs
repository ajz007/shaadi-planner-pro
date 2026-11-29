// The planner is built with Vite, and web/src/invitation/model.ts lists the
// template manifests with Vite's import.meta.glob. Remotion bundles with
// webpack, which has no such call, so this loader rewrites each eager glob
// into webpack's require.context. Only the eager form is supported; the
// video never imports the lazy template loader (Invitation.tsx).
const glob = /import\.meta\.glob(?:<[^>()]*>)?\(\s*(['"])([^'"]+)\1\s*,\s*(\{[^}]*\})\s*\)/g

module.exports = function globLoader(source) {
  return source.replace(glob, (call, _quote, pattern, options) => {
    if (!/eager\s*:\s*true/.test(options)) throw new Error(`glob-loader: only eager import.meta.glob is supported (${call})`)
    // './templates/*/manifest.json' -> directory './templates', files '*/manifest.json'.
    const star = pattern.indexOf('*')
    const directory = pattern.slice(0, pattern.lastIndexOf('/', star))
    const rest = pattern.slice(directory.length + 1)
    const regex = '^\\.\\/' + rest.split('*').map(part => part.replace(/[.+?^${}()|[\]\\/]/g, '\\$&')).join('[^/]+') + '$'
    const useDefault = /import\s*:\s*['"]default['"]/.test(options)
    return `(() => { const context = require.context(${JSON.stringify(directory)}, true, /${regex}/);
      return Object.fromEntries(context.keys().filter(key => key.startsWith('./')).map(key => {
        const loaded = context(key);
        return [${JSON.stringify(directory)} + key.slice(1), ${useDefault ? 'loaded && loaded.__esModule ? loaded.default : loaded' : 'loaded'}];
      })); })()`
  })
}
