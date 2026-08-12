function OperationsConsoleContent({ report }) {
  const [runtime, setRuntime] = useQueryValue('opsRuntime', 'spidermonkey', { trigger: true })
  const [stage, setStage] = useQueryValue('opsStage', 'observe', { trigger: true })
  const [slo, setSlo] = useQueryValue('opsSlo', 8000, { trigger: true })
  const incidents = useValue([])

  const rows = report.results.filter(row => row.framework === runtime)
  const avgReq = average(rows.map(row => row.requestsPerSec))
  const p99 = average(rows.map(row => row.latencyP99))
  const riskRows = rows
    .filter(row => row.requestsPerSec < Number(slo) || row.latencyP99 > 100)
    .slice(0, 8)

  const promote = async () => {
    setStage(stage === 'observe' ? 'mitigate' : stage === 'mitigate' ? 'verify' : 'observe')
    incidents.value = [{ stage, runtime, at: Date.now(), risks: riskRows.length }, ...incidents.value].slice(0, 5)
  }

  return (
    <Partial path="/report/advanced/operations-console">
      <ScriptVar name="operationsConsoleModel">
        <jsonobj>
          <jsonprop name="runtime" value={runtime} />
          <jsonprop name="stage" value={stage} />
          <jsonprop name="riskCount" value={riskRows.length} />
        </jsonobj>
      </ScriptVar>
      <section data-operations-console="runtime-control-plane">
        <button onClick={promote}>Promote stage</button>
        <button onClick={() => setSlo(Number(slo) === 8000 ? 12000 : 8000)}>Toggle SLO</button>
        <DataGrid data={riskRows} rowKey="route" queryKey="opsRisk" />
      </section>
    </Partial>
  )
}
