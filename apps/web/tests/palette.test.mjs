import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { transform } from 'esbuild'

const source = await readFile(new URL('../src/ui.tsx', import.meta.url), 'utf8')
const { code } = await transform(source + '\nexport { Palette }\n', { loader: 'tsx', jsx: 'automatic', format: 'cjs' })

// Exercise the real palette effects and event handlers in the Node suite,
// with minimal DOM elements and hooks. Browser focus behaviour is checked separately.
function mount() {
  const fixtures = ['first', 'second'].map(slug => ({ slug, title: slug, momentTitle: 'Moments', tags: [] }))
  const state = [], refs = [], opened = [], navigated = []
  const opener = {}, doc = { activeElement: opener, body: {} }
  let stateIndex, refIndex, layouts, effects, cleanups = [], closed = 0
  const modal = {
    showModal() { opened.push('show'); this.previouslyFocused = doc.activeElement },
    close() { opened.push('close'); doc.activeElement = this.previouslyFocused },
  }
  const input = { focus() { doc.activeElement = this } }
  const list = { querySelector: () => null }
  const jsx = (type, props) => ({ type, props })
  const mocks = {
    react: {
      Component: class {},
      useState: initial => {
        const i = stateIndex++
        state[i] ??= initial
        return [state[i], value => { state[i] = typeof value === 'function' ? value(state[i]) : value }]
      },
      useRef: current => refs[refIndex++] ??= { current },
      useMemo: fn => fn(),
      useId: () => 'search-id',
      useEffect: effect => effects.push(effect),
      useLayoutEffect: effect => layouts.push(effect),
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-dom': { createPortal: element => element },
    'react-router-dom': { useNavigate: () => to => navigated.push(to) },
    './registry': { ANTICS: fixtures, IN_SEASON: fixtures, NEW: [], GROUPS: [], search: q => q === 'snow' ? fixtures : [] },
    './likes': {}, './moments': {}, './release': {}, './tweak': {},
  }
  const module = {}
  runInNewContext(code, { module, require: id => mocks[id], document: doc })

  const flatten = node => !node ? [] : Array.isArray(node)
    ? node.flatMap(flatten)
    : typeof node === 'object' && node.props
      ? [node, ...flatten(node.props.children)]
      : []
  let view, nodes
  function render(first = false) {
    stateIndex = refIndex = 0
    layouts = []; effects = []
    view = module.exports.Palette({ onClose: () => closed++ })
    nodes = flatten(view)
    for (const [node, target] of [
      [view, modal], [nodes.find(el => el.type === 'input'), input],
      [nodes.find(el => el.props.className === 'palette-list'), list],
    ]) if (node.props.ref) node.props.ref.current = target
    if (first) cleanups = layouts.map(fn => fn())
    effects.forEach(fn => fn())
  }
  render(true)
  return {
    render, get dialog() { return view }, get inputProps() { return nodes.find(el => el.type === 'input').props },
    get listbox() { return nodes.find(el => el.props.role === 'listbox').props },
    get options() { return nodes.filter(el => el.props.role === 'option').map(el => el.props) },
    get closed() { return closed }, opened, navigated, doc, opener, input,
    unmount() { cleanups.forEach(fn => fn?.()) },
  }
}

test('the palette opens a native modal and restores focus on cleanup', () => {
  const f = mount()
  assert.equal(f.dialog.type, 'dialog')
  assert.deepEqual(f.opened, ['show'])
  assert.equal(f.doc.activeElement, f.input)
  let prevented = false
  f.dialog.props.onKeyDown({ key: 'Tab', shiftKey: true, preventDefault: () => { prevented = true } })
  assert.equal(prevented, true)
  assert.equal(f.doc.activeElement, f.input)
  // Inside clicks do not dismiss the modal; the surrounding backdrop does.
  prevented = false
  f.dialog.props.onMouseDown({ target: {}, currentTarget: f.dialog, preventDefault: () => { prevented = true } })
  assert.equal(f.closed, 0)
  assert.equal(prevented, false)
  f.dialog.props.onMouseDown({ target: f.dialog, currentTarget: f.dialog, preventDefault: () => { prevented = true } })
  assert.equal(f.closed, 1)
  assert.equal(prevented, true)
  prevented = false
  f.dialog.props.onCancel({ preventDefault: () => { prevented = true } })
  assert.equal(prevented, true)
  assert.equal(f.closed, 2)
  f.unmount()
  assert.deepEqual(f.opened, ['show', 'close'])
  assert.equal(f.doc.activeElement, f.opener)
})

test('the combobox references its current option, including after filtering', () => {
  const f = mount()
  const checkActive = i => {
    assert.equal(f.inputProps.role, 'combobox')
    assert.equal(f.inputProps['aria-expanded'], true)
    assert.equal(f.inputProps['aria-controls'], f.listbox.id)
    assert.equal(f.inputProps['aria-activedescendant'], f.options[i].id)
    assert.equal(f.options.filter(option => option['aria-selected']).length, 1)
    assert.equal(f.options[i]['aria-selected'], true)
  }
  const key = key => { f.inputProps.onKeyDown({ key, preventDefault() {} }); f.render() }
  const query = value => { f.inputProps.onChange({ target: { value } }); f.render() }
  checkActive(0)
  key('ArrowDown'); checkActive(1)
  key('ArrowDown'); checkActive(1)
  key('ArrowUp'); checkActive(0)
  f.options[1].onMouseMove(); f.render(); checkActive(1)
  query('missing')
  assert.equal(f.options.length, 0)
  assert.equal(f.inputProps['aria-activedescendant'], undefined)
  key('ArrowDown'); key('Enter')
  assert.equal(f.navigated.length, 0)
  query('snow'); checkActive(0)
  key('Enter')
  assert.deepEqual(f.navigated, ['/discover/first'])
  assert.equal(f.closed, 1)
})
