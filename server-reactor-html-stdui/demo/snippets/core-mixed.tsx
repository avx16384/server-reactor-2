function OrderSurface({ mode = 'html' }) {
  const css = useCSS(`
    .order-shell { display: grid; gap: .75rem; }
    .order-status { border: 1px solid #d8dee9; padding: .75rem; }
  `)
  const order = useValue({
    id: 'ord_42',
    status: 'waiting',
    received: 0,
  })

  const authorize = useServerEventHandler(async ({ amount }) => {
    order.value = {
      ...order.value,
      status: 'authorized',
      received: order.value.received + amount,
    }
    return { ok: true, order: order.value }
  })

  const [surface, setSurface] = useQueryValue('surface', mode, { trigger: true })
  const [tab, setTab] = useQueryValue('tab', 'summary', { trigger: true })
  const authorizeFromBrowser = useClientFunction(server$(async () => {
    const result = await authorize({ amount: 199 })
    console.log(result.order)
  }))

  if (surface === 'api') {
    return <OrderApiContract order={order.value} authorize={authorize} />
  }

  return <HtmlPage title="Order Console">
    {css.style}
    <ScriptVar name="boot" value={{ order: order.value, tab, surface }} />
    <Partial path="/orders/console">
      <CSSMappingProvider mapping={{ scopeId: css.scopeId, classes: css.classes }} id="order">
        <button onClick={() => setSurface('html')}>HTML</button>
        <button onClick={() => setSurface('mixed')}>Mixed</button>

        {(surface === 'mixed') && (
          <OrderApiContract order={order.value} authorize={authorize} />
        )}

        <section class={css.classes['order-status']}>
          <OrderTabs tab={tab} setTab={setTab} />
          <OrderActions onAuthorize={authorizeFromBrowser} />
          <OrderPanel tab={tab} order={order.value} />
          <OrderMappingNote />
        </section>
      </CSSMappingProvider>
    </Partial>
  </HtmlPage>
}

function OrderApiContract({ order, authorize }) {
  return <Json data={{ ok: true, mode: 'pure-api', order, serverFunction: authorize }} />
}

function OrderTabs({ tab, setTab }) {
  return <nav>
    <button aria-current={tab === 'summary'} onClick={() => setTab('summary')}>
      summary
    </button>
    <button aria-current={tab === 'events'} onClick={() => setTab('events')}>
      events
    </button>
  </nav>
}

function OrderActions({ onAuthorize }) {
  return <button onClick={onAuthorize}>authorize payment</button>
}

function OrderPanel({ tab, order }) {
  return tab === 'events'
    ? <pre>{JSON.stringify(order, null, 2)}</pre>
    : <section>
        <h3>{order.id}</h3>
        <p>{order.status}</p>
      </section>
}

function OrderMappingNote() {
  const parentClasses = useCSSClasses()
  const note = useCSS(`.mapping-note { color: #0f766e; }`, { scoped: true })
  return <p class={note.classes['mapping-note']}>
    {note.style}
    provider class: {parentClasses?.['order-status']}
  </p>
}
