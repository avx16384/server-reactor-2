function TreeSchedulerContent() {
  const [lane, setLane] = useQueryValue('treeLane', 'all', { trigger: true })
  const scheduler = useStore({ mode: 'balanced', ticks: 0, window: { start: 0, size: 12 }, changed: [] })
  const builder = useValue(() => new TreeBuilder(createSchedulerTasks(), {
    leafSize: 6,
    build: task => (
      <div class="tree-scheduler-row" data-tree-task={task.id} data-key={task.id}>
        <code>{task.id}</code>
        <strong>{task.owner}:{task.lane}</strong>
        <span>{task.status}</span>
        <span>{task.priority}</span>
        <span>r{task.revision}</span>
      </div>
    ),
  }))
  const audit = useValue([])

  const advanceBatch = async () => {
    scheduler.ticks += 1
    scheduler.mode = scheduler.mode === 'balanced' ? 'burst' : 'balanced'
    scheduler.window.start = (scheduler.window.start + 3) % builder.value.length
    const changed = builder.value.batch(draft => {
      for (let offset = 0; offset < 6; offset++) {
        const index = (scheduler.window.start + offset * 3) % draft.length
        draft[index].revision += 1
        draft[index].priority = (draft[index].priority + 11 + offset) % 100
        draft[index].status = draft[index].status === 'queued' ? 'running' : 'done'
      }
    })
    scheduler.changed = changed
    audit.value = [{ action: 'batch-proxy-mutation', changed: changed.join(',') }, ...audit.value]
  }

  return (
    <Partial path="/report/advanced/tree-scheduler">
      <button onClick={() => setLane(lane === 'all' ? 'render' : 'all')}>Switch lane</button>
      <button onClick={advanceBatch}>Batch mutate leaves</button>
      <strong data-tree-scheduler-mode>{scheduler.mode}</strong>
      <strong data-tree-scheduler-ticks>{scheduler.ticks}</strong>
      <ScriptVar name="treeSchedulerModel">
        <jsonobj>
          <jsonprop name="lane" value={lane} />
          <jsonprop name="mode" value={scheduler.mode} />
          <jsonprop name="tasks" value={builder.value.length} />
        </jsonobj>
      </ScriptVar>
      <div class="tree-scheduler-list">{builder.value.render()}</div>
      <DataGrid
        data={audit.value}
        rowKey="action"
        queryKey="treeSchedulerAudit"
        islandPath="/report/advanced/tree-scheduler/grid"
      />
    </Partial>
  )
}
