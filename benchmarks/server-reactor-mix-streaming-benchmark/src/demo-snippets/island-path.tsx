function IslandPathContent() {
  const [step, setStep] = useQueryValue('islandPathStep', 0, { trigger: true })

  return (
    <div>
      <pre><code>{JSON.stringify({
        path: '/report/advanced/stable-island-path',
        identity: 'component responder url key',
        state: { islandPathStep: step },
      }, null, 2)}</code></pre>
      <button onClick={() => setStep(Number(step) + 1)}>
        Patch this island
      </button>
    </div>
  )
}

function IslandPathContractDemo() {
  return (
    <Partial path="/report/advanced/stable-island-path">
      <IslandPathContent />
    </Partial>
  )
}
