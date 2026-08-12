function StateModeContent() {
  const [density, setDensity] = useLocalStorageValue('demo.commonDensity', 'comfortable', {
    trigger: true,
    storageKey: 'demo.commonDensity',
  })

  const nextDensity = async () => {
    setDensity(density === 'comfortable' ? 'compact' : 'comfortable')
  }

  return (
    <div>
      <strong data-hash-state-value>hash: idle</strong>
      <strong data-common-state-value>{density}</strong>
      <button data-hash-state-button>Write pure hash state</button>
      <button data-common-state-button onClick={nextDensity}>
        Server writes common value
      </button>
      <script>
        {`// Pure client state: refresh-persistent, CDN-friendly, not transferred.
const params = new URLSearchParams(location.hash.slice(1))
params.set('demoDensity', params.get('demoDensity') === 'wide' ? 'compact' : 'wide')
history.replaceState(null, '', location.pathname + location.search + '#' + params)`}
      </script>
    </div>
  )
}

function StateModeDemo() {
  return (
    <Partial path="/report/advanced/state-modes">
      <StateModeContent />
    </Partial>
  )
}
