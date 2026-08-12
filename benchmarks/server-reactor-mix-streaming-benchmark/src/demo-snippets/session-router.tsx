function SessionRouterContent() {
  const renderer = useRendererInfo()
  const [sessionId, setSessionId] = useQueryValue('routerSession', 'desk-a', { trigger: true })
  const inbox = useValue({ paneA: 0, paneB: 0 })
  const audit = useValue([])

  const paneAHandler = useCrossSessionEventHandler(sessionId, async args => {
    inbox.value = { ...inbox.value, paneA: inbox.value.paneA + 1 }
    audit.value = [{ surface: 'pane-a', session: sessionId, args, accepted: 'yes' }, ...audit.value]
  }, [sessionId, inbox.value.paneA, audit.value.length], {
    debounceMs: 180,
    meta: { target: 'pane-a', runtime: 'dynamic-dispatch' },
  })

  const paneBHandler = useCrossSessionEventHandler(sessionId, async args => {
    inbox.value = { ...inbox.value, paneB: inbox.value.paneB + 1 }
    audit.value = [{ surface: 'pane-b', session: sessionId, args, accepted: 'yes' }, ...audit.value]
  }, [sessionId, inbox.value.paneB, audit.value.length], {
    debounceMs: 180,
    meta: { target: 'pane-b', runtime: 'dynamic-dispatch' },
  })

  const sendToPaneB = async () => {
    await getSidecarRegistry(renderer.centerId).execute(paneBHandler.id, {
      sessionId,
      from: 'pane-a',
      intent: 'open-related-panel',
    })
  }

  return (
    <Partial path="/report/advanced/session-router">
      <button onClick={() => setSessionId(sessionId === 'desk-a' ? 'desk-b' : 'desk-a')}>Switch session</button>
      <button onClick={sendToPaneB}>Pane A calls pane B</button>
      <strong data-session-router-session>{sessionId}</strong>
      <strong data-session-router-pane-a>{inbox.value.paneA}</strong>
      <strong data-session-router-pane-b>{inbox.value.paneB}</strong>
      <code>{paneAHandler.link?.url}</code>
      <code>{paneBHandler.link?.url}</code>
      <ScriptVar name="sessionRouterModel">
        <jsonobj>
          <jsonprop name="sessionId" value={sessionId} />
          <jsonprop name="paneAHandler" value={paneAHandler.id} />
          <jsonprop name="paneBHandler" value={paneBHandler.id} />
        </jsonobj>
      </ScriptVar>
      <DataGrid
        data={audit.value}
        rowKey="surface"
        queryKey="sessionRouterAudit"
        islandPath="/report/advanced/session-router/grid"
      />
    </Partial>
  )
}
