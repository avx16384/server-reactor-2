function ChannelLeaseControlContent() {
  const renderer = useRendererInfo()
  const registry = getChannelLeaseRegistry(renderer.centerId)
  registry.registerConnection({ transport: 'wss', connectionId: 'browser-shared-wss', state: 'open' })
  const [topic, setTopic] = useQueryValue('leaseTopic', 'ops.alerts', { trigger: true })
  const [mode, setMode] = useQueryValue('leaseMode', 'shared', { trigger: true })
  const audit = useValue([])

  const primaryLease = useChannelLease(topic, {
    ownerId: `advanced-channel-lease:${renderer.centerId}:primary`,
    direction: 'bidirectional',
    transport: 'wss',
    applyMode: mode,
    meta: { lane: 'primary', topic },
  })
  const observerLease = useChannelLease(`${topic}.observer`, {
    ownerId: `advanced-channel-lease:${renderer.centerId}:observer`,
    direction: 'server-to-client',
    transport: 'wss',
    applyMode: 'shared',
    connectionId: 'browser-shared-wss',
  })

  const recordSnapshot = async () => {
    audit.value = [{
      topic,
      mode,
      lease: primaryLease.id,
      connection: primaryLease.connectionId,
      requiresConnection: primaryLease.requiresConnection,
    }, ...audit.value]
  }

  return (
    <Partial path="/report/advanced/channel-lease">
      <button onClick={() => setTopic(topic === 'ops.alerts' ? 'runtime.health' : 'ops.alerts')}>Rotate topic</button>
      <button onClick={() => setMode(mode === 'shared' ? 'fastest' : 'shared')}>Toggle lease mode</button>
      <button onClick={recordSnapshot}>Record registry snapshot</button>
      <strong data-channel-lease-topic-value>{topic}</strong>
      <strong data-channel-lease-mode-value>{mode}</strong>
      <strong data-channel-lease-primary>{primaryLease.id}</strong>
      <strong data-channel-lease-connection>{primaryLease.connectionId}</strong>
      <ScriptVar name="channelLeaseModel">
        <jsonobj>
          <jsonprop name="topic" value={topic} />
          <jsonprop name="mode" value={mode} />
          <jsonprop name="primaryLease" value={primaryLease.id} />
          <jsonprop name="observerLease" value={observerLease.id} />
        </jsonobj>
      </ScriptVar>
      <DataGrid
        data={registry.listConnections().flatMap(connection => connection.topics)}
        rowKey="topic"
        queryKey="channelLeaseRows"
        islandPath="/report/advanced/channel-lease/grid"
      />
    </Partial>
  )
}
