function SettlementWorkbenchContent() {
  const [selected, setSelected] = useQueryValue('settlementOrder', 'ord-1001', { trigger: true })
  const [mode, setMode] = useQueryValue('settlementMode', 'net30', { trigger: true })
  const orders = useValue(initialOrders)
  const audits = useValue([])

  const authorizeSettlement = async (args) => {
    const id = String(args?.id || selected)
    const amount = Number(args?.amount || 0)
    const status = amount > 1000 || mode === 'manual' ? 'review' : 'authorized'
    orders.value = orders.value.map(order => order.id === id ? { ...order, status, amount } : order)
    audits.value = [{ id: audits.value.length + 1, source: args?.source, orderId: id, status, amount }, ...audits.value]
    return { ok: true, id, status, mode, amount, source: args?.source }
  }

  const authorizeRemote = useServerEventHandler(authorizeSettlement)

  const clientAuthorize = useClientFunction(async function () {
    const result = await __deps.authorize(__deps.payload)
    document.querySelector('[data-settlement-client-result]').textContent = `${result.id}:${result.status}:${result.source}`
  }, { authorize: authorizeRemote, payload: { id: selected, source: 'client-caller' } })

  return (
    <Partial path="/report/advanced/settlement-workbench">
      <button onClick={() => authorizeSettlement({ id: selected, source: 'server-event' })}>Server event authorize</button>
      <button onClick={clientAuthorize}>Client caller authorize</button>
      <button onClick={() => setMode(mode === 'net30' ? 'manual' : 'net30')}>Toggle mode</button>
      <DataGrid data={orders.value} rowKey="id" queryKey="settlementOrders" />
    </Partial>
  )
}
