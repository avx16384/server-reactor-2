function CallbackTransferApi() {
  const renderer = useRendererInfo()
  const deliveries = useValue([])

  const onPartnerCallback = useEventHandler((payload) => {
    deliveries.value = [{ at: Date.now(), payload }, ...deliveries.value].slice(0, 5)
  }, [], { channel: 'ws-fallback' })

  const callbackId = onPartnerCallback.__sidecarId
  const callback = getSidecarRegistry(renderer.centerId)
    .getBypassLink(callbackId, { baseUrl: 'https://merchant.example' })

  const apiResponse = {
    orderId: 'ord_42',
    status: 'waiting-for-partner',
    callback: {
      method: callback.method,
      url: callback.url,
      channel: callback.channel,
      args: { event: 'payment.authorized', txId: 'tx_10086' },
    },
    state: { receivedCallbacks: deliveries.value.length },
  }

  return (
    <section>
      <pre><code>{JSON.stringify(apiResponse, null, 2)}</code></pre>
      <ScriptVar name="callbackTransferState">
        <jsonobj>
          <jsonprop name="surface" value="HTML island" />
          <jsonprop name="hook" value="useValue" />
          <jsonprop name="renderedCallbacks" value={deliveries.value.length} />
        </jsonobj>
      </ScriptVar>
      <script scope="callbackTransferRuntime">
        {`exports.feature = 'json-html-hooks-mix'
exports.readState = function(){ return window.callbackTransferState }
return exports`}
      </script>
    </section>
  )
}
