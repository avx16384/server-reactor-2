const rows = filterResponseContracts(report)
const [selectedId, setSelectedId] = useQueryValue('inspectContract', rows[0].id, { trigger: true })
const selected = rows.find(row => row.id === selectedId) || rows[0]

<button type="button" onClick={() => setSelectedId(row.id)}>View contract</button>

<ContractCheckCell equal={selected.bodyHashesEqual} hashes={selected.bodyHashes} />
<ContractCheckCell equal={selected.contractsEqual} hashes={selected.contractHashes} />
<ContractCheckCell equal={selected.semanticContractsEqual} hashes={selected.semanticContractHashes} />
