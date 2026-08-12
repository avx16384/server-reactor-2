function ReverseChannelContent() {
  const renderer = useRendererInfo()
  const [topic, setTopic] = useQueryValue('reverseTopic', 'latency-alert', { trigger: true })
  const calls = useValue([])

  const clientAck = useServerCallableClientFunction(function () {
    const payload = arguments[0] || {}
    document.querySelector('[data-reverse-client-last]').textContent = `${payload.topic}:${payload.sequence}`
    return { ok: true, observed: payload.topic, sequence: payload.sequence }
  }, { topic })

  const connection = useClientFunctionConnection('advanced-reverse-channel', clientAck, {
    channel: 'ws-fallback',
    meta: { topic },
    invoke: async request => ({
      ok: true,
      observed: request.args?.topic,
      sequence: request.args?.sequence,
      clientFnId: request.clientFnId,
    }),
  })

  const sendProbe = async () => {
    const sequence = calls.value.length + 1
    const result = await getSidecarRegistry(renderer.centerId).callClientFunction(connection.id, { topic, sequence })
    calls.value = [{ id: sequence, channel: connection.channel, payload: `${topic}:${sequence}`, result }, ...calls.value]
  }

  return (
    <Partial path="/report/advanced/reverse-channel">
      <button onClick={() => setTopic(topic === 'latency-alert' ? 'runtime-health' : 'latency-alert')}>Switch topic</button>
      <button onClick={sendProbe}>Server calls client</button>
      <strong data-reverse-client-last>not-called</strong>
      <DataGrid data={calls.value} rowKey="id" queryKey="reverseCalls" />
    </Partial>
  )
}
