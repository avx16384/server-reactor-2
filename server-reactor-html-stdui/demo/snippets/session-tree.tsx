<session id="tasks">
  <TaskTree />
</session>

function TaskTree() {
  const builder = useValue(() => new TreeBuilder(rows, {
    leafSize: 4,
    build: row => <TaskRow row={row} />
  }))
  const patchOne = () => builder.value.set(3, nextRow)
  return <Partial path="/tasks" patch>{builder.value.render()}</Partial>
}
