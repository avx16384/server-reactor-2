const moveListMerge = usePatchMoveMerge()

function AnimationMoveIslandContent(): WriterNode {
  const [orderValue, setOrderValue] = useQueryValue('animOrder', INITIAL_MOVE_ORDER, { trigger: true })
  const items = moveItemsFromOrder(orderValue)
  const rotate = async () => {
    const order = normalizeMoveOrder(orderValue)
    setOrderValue([order[order.length - 1], ...order.slice(0, -1)].join(','))
  }

  return (
    <seq>
      <button type="button" onClick={rotate}>Rotate</button>
      <ul class="move-list" data-query-order={orderValue}>
        {items.map((item, index) => (
          <li class="move-card" data-move-id={item.id} data-key={item.id}>
            <span class="move-rank">{index + 1}</span>
            <strong>{item.label}</strong>
            <span class="move-metric">{item.metric}</span>
          </li>
        ))}
      </ul>
    </seq>
  )
}

function AnimationBoard({ moveListMerge }: { moveListMerge: any }): WriterNode {
  return (
    <div class="animation-demo" data-animation-demo="server-event-patch">
      <Partial path="/report/animation/move-list" patch onmerge={moveListMerge}>
        <AnimationMoveIslandContent />
      </Partial>
    </div>
  )
}
