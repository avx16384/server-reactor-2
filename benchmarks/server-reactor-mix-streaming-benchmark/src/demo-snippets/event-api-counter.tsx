function EventApiCounterContent() {
  const count = useValue(0)
  const lastResponse = useValue({
    ok: true,
    route: '/api/counter/increment',
    count: 0,
    source: 'initial render',
  })

  const counterApi = {
    increment() {
      count.value = Number(count.value || 0) + 1
      const response = {
        ok: true,
        route: '/api/counter/increment',
        count: count.value,
        source: 'event handler -> API-like function',
      }
      lastResponse.value = response
      return response
    },
  }

  const callApiFromEvent = async () => {
    counterApi.increment()
  }

  return (
    <div>
      <strong data-api-counter-value>{count.value}</strong>
      <pre><code>{JSON.stringify(lastResponse.value, null, 2)}</code></pre>
      <button data-api-counter-button onClick={callApiFromEvent}>
        Call API and increment
      </button>
    </div>
  )
}

function EventApiCounterDemo() {
  return (
    <Partial path="/report/advanced/event-api-counter">
      <EventApiCounterContent />
    </Partial>
  )
}
