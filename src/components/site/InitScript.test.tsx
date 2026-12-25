import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { InitScript } from './InitScript'

describe('InitScript on the server', () => {
  it('ships the code as a script the browser runs while parsing', () => {
    const html = renderToStaticMarkup(<InitScript code="window.x=1" />)
    expect(html).toBe('<script>window.x=1</script>')
  })
})
