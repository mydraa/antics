import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// Exercise the real close handlers with minimal elements and hooks. This keeps
// the regression in the Node test suite without adding a DOM dependency.
test('dismissing a focused toast hands off focus without disturbing the host', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'antics-toast-'))
  try {
    const file = join(temp, 'render.cjs')
    const root = fileURLToPath(new URL('..', import.meta.url))
    const core = fileURLToPath(new URL('../src/core/index.ts', import.meta.url))
    await build({
      absWorkingDir: root,
      stdin: {
        contents: `
          import { ToastTossDismiss } from './src/components/toast-toss-dismiss/index.tsx'
          import { layouts } from 'toast-test-hooks'
          export function fixture(count) {
            // No animation frames are needed to check the synchronous handoff,
            // including when the outgoing card is still present in the stack.
            globalThis.requestAnimationFrame = () => 1
            layouts.length = 0
            const doc = { activeElement: null }
            const el = (name) => ({ name, ownerDocument: doc, focus() { doc.activeElement = this } })
            const cards = Array.from({ length: count }, (_, id) => {
              const button = el('dismiss-' + id)
              return Object.assign(el('card-' + id), {
                button, style: {}, offsetTop: id * 70,
                contains(target) { return target === this || target === button },
                querySelector(selector) { return selector === ':scope > button' ? button : null },
              })
            })
            const region = Object.assign(el('region'), { querySelectorAll: () => cards })
            const host = el('host')
            const view = ToastTossDismiss({ toasts: cards.map((_, id) => ({ id, title: 'Toast ' + id })), onDismiss() {} })
            const layer = view.props.children[1]
            layer.props.ref.current = region
            for (const run of layouts) run()
            return {
              cards, region, host, doc, tabIndex: layer.props.tabIndex,
              close(id) { layer.props.children[id].props.children[2].props.onClick() },
            }
          }
        `,
        sourcefile: 'render.tsx',
        resolveDir: root,
        loader: 'tsx',
      },
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node22',
      jsx: 'automatic',
      outfile: file,
      plugins: [{
        name: 'capture-toast-layout',
        setup(plugin) {
          plugin.onResolve({ filter: /^(react|toast-test-hooks)$/ }, (args) => {
            if (args.path === 'toast-test-hooks' || args.importer.includes('toast-toss-dismiss/index.tsx')) {
              return { path: 'hooks', namespace: 'test' }
            }
          })
          plugin.onResolve({ filter: /^\.\.\/\.\.\/core$/ }, () => ({ path: 'core', namespace: 'test' }))
          plugin.onLoad({ filter: /^hooks$/, namespace: 'test' }, () => ({
            contents: `export const layouts = [];
              export const useRef = current => ({ current });
              export const useCallback = fn => fn;
              export const useEffect = () => {};
              export const useLayoutEffect = fn => layouts.push(fn);`,
            loader: 'js',
          }))
          plugin.onLoad({ filter: /^core$/, namespace: 'test' }, () => ({
            contents: `export * from ${JSON.stringify(core)}; export const useEnabled = () => true; export const useReducedMotion = () => false`,
            resolveDir: root,
            loader: 'js',
          }))
        },
      }],
    })
    const { default: { fixture } } = await import(pathToFileURL(file).href)
    const stack = fixture(3)
    stack.cards[1].button.focus()
    stack.close(1)
    assert.equal(stack.doc.activeElement, stack.cards[2].button)
    // The dismissed middle toast still exists until the animation finishes.
    stack.close(2)
    assert.equal(stack.doc.activeElement, stack.cards[0].button)
    stack.close(0)
    assert.equal(stack.doc.activeElement, stack.region)
    assert.equal(stack.tabIndex, -1)

    const outside = fixture(1)
    outside.host.focus()
    outside.close(0)
    assert.equal(outside.doc.activeElement, outside.host)
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
})
