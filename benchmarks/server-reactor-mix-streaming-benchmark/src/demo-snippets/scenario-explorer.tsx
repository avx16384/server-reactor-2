const [groupId, setGroupId] = useQueryValue('scenarioGroup', REPORT_SCENARIO_GROUPS[0].group, { trigger: true })
const scenario = REPORT_SCENARIO_GROUPS.find(row => row.group === groupId) || REPORT_SCENARIO_GROUPS[0]
const results = filterResults(report, scenario.categories)
const contracts = filterResponseContracts(report, scenario.categories)

<button type="button" onClick={() => setGroupId(group.group)}>
  {group.label}
</button>

<Metric label="Rows" value={String(results.length)} />
<Metric label="Avg req/s" value={fmt(average(results.map(row => row.requestsPerSec)))} />
<Metric label="Contracts" value={String(contracts.length)} />
