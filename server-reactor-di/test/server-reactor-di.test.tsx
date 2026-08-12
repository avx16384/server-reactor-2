import { describe, expect, it } from 'vitest'
import { createReactorCenter, executeWriterAsync } from 'server-reactor'
import {
  ContainerProvider,
  classProvider,
  createServerReactorDi,
  useDi,
  useOptionalService,
  useService,
} from '../src/index'

async function render(component: () => any): Promise<string> {
  const center = createReactorCenter(`di-system-${Math.random()}`)
  center.register(['request:http'], component)
  const writers = await center.dispatch({
    type: 'request:http',
    timestamp: Date.now(),
    source: 'test',
    data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
  })
  const result = await executeWriterAsync(writers[0], {})
  return result.html
}

describe('server-reactor-di', () => {
  it('injects a di-system container through the server-reactor provider stack', async () => {
    class Config {
      readonly name = 'main'
    }
    class Service {
      constructor(readonly config: Config) {}
      label() { return `service:${this.config.name}` }
    }

    const container = createServerReactorDi({
      providers: [
        Config,
        classProvider(Service, { deps: [Config] }),
      ],
    })

    function Child() {
      return <span>{useService(Service).label()}</span>
    }

    function Page() {
      return (
        <ContainerProvider container={container}>
          <Child />
        </ContainerProvider>
      )
    }

    await expect(render(Page)).resolves.toContain('service:main')
  })

  it('can read the injected container directly', async () => {
    class Service {
      label() { return 'direct-container' }
    }
    const container = createServerReactorDi({ providers: [Service] })

    function Child() {
      const di = useDi()
      return <b>{di.resolve(Service).label()}</b>
    }

    function Page() {
      return <ContainerProvider container={container}><Child /></ContainerProvider>
    }

    await expect(render(Page)).resolves.toContain('direct-container')
  })

  it('supports optional service lookup', async () => {
    class Missing {}

    function Child() {
      const value = useOptionalService(Missing)
      return <span>{value ? 'present' : 'missing'}</span>
    }

    function Page() {
      return <ContainerProvider providers={[]}><Child /></ContainerProvider>
    }

    await expect(render(Page)).resolves.toContain('missing')
  })
})
