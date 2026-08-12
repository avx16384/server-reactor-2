function PersistenceControlContent() {
  const [tenant, setTenant] = useQueryValue('persistTenant', 'core-team', { trigger: true })
  const [view, setView] = useQueryValue('persistView', 'overview', { trigger: true })
  const [density, setDensity] = useCookieValue('persist_density', 'compact', { trigger: true, sameSite: 'lax' })
  const [panel, setPanel] = useLocalStorageValue('persist.panel', 'timeline', { trigger: true })
  const patchQuery = useTriggerQueryPatch()
  const history = useValue([])

  const rotatePolicy = async () => {
    const nextTenant = tenant === 'core-team' ? 'edge-team' : 'core-team'
    const nextView = view === 'overview' ? 'budget' : 'overview'
    const nextDensity = density === 'compact' ? 'normal' : 'compact'
    const nextPanel = panel === 'timeline' ? 'ledger' : 'timeline'
    setTenant(nextTenant)
    patchQuery({ persistView: nextView, persistAudit: `${nextTenant}:${nextView}` })
    setDensity(nextDensity)
    setPanel(nextPanel)
    history.value = [{ tenant: nextTenant, view: nextView, density: nextDensity, panel: nextPanel }, ...history.value]
  }

  return (
    <Partial path="/report/advanced/persistence-control">
      <button onClick={rotatePolicy}>Rotate all state</button>
      <button onClick={() => setDensity(null)}>Reset cookie</button>
      <strong data-persistence-tenant>{tenant}</strong>
      <strong data-persistence-view>{view}</strong>
      <strong data-persistence-density>{density}</strong>
      <strong data-persistence-panel>{panel}</strong>
      <DataGrid data={history.value} rowKey="tenant" queryKey="persistPolicy" />
    </Partial>
  )
}
