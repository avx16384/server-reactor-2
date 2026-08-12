const [modal, setModal] = useQueryValue('demoDetail', new DetailModalQuery(), { trigger: true })
const rows = diverseDetailModalRows(report)

const openDetail = async (id: string) => {
  setModal(new DetailModalQuery(id))
}
const closeDetail = async () => {
  setModal(null)
}

<ul>
  {rows.map(row => (
    <li>
      <strong>{row.framework}</strong>
      <span>{row.category}</span>
      <button type="button" onClick={() => openDetail(getBenchmarkResultId(row))}>
        Open detail
      </button>
    </li>
  ))}
</ul>
<Modal
  title="Benchmark Result Detail"
  open={Boolean(modal.id)}
  onClose={closeDetail}
  closeQueryParam="demoDetail"
  draggable
  dragPersist="localStorage"
  dragStorageKey="demoModalPos"
>
  <ResultDetailContent row={row} detail={detail} />
</Modal>
