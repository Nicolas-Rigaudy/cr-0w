import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ScreenBoundary } from './ScreenBoundary'

// No DOM in the test env: drive the boundary's own lifecycle by hand (item_464).
describe('ScreenBoundary (item_464)', () => {
  it('renders its screen while nothing throws', () => {
    expect(renderToStaticMarkup(<ScreenBoundary name="Ops"><p>ops body</p></ScreenBoundary>)).toContain('ops body')
  })
  it('turns a render throw into a readable card with a way home', () => {
    const b = new ScreenBoundary({ name: 'Ops', children: <p>ops body</p> })
    b.state = ScreenBoundary.getDerivedStateFromError(new Error('lanes is undefined'))
    const html = renderToStaticMarkup(<>{b.render()}</>)
    expect(html).toContain('Ops hit an error')
    expect(html).toContain('lanes is undefined')
    expect(html).toContain('href="/"')
    expect(html).toContain('Try again')
    expect(html).not.toContain('ops body')
  })
  it('drops the way home when Home itself failed', () => {
    const b = new ScreenBoundary({ name: 'Home', home: true, children: null })
    b.state = ScreenBoundary.getDerivedStateFromError(new Error('boom'))
    expect(renderToStaticMarkup(<>{b.render()}</>)).not.toContain('Back to Home')
  })
})
