const rows = filterResponseContracts(report).map(row => ({
  ...row,
  id: `${row.category}:${row.route}`,
  bodyBytesRange: `${fmtBytes(row.bodyBytesMin)} - ${fmtBytes(row.bodyBytesMax)}`,
}))

<DataGrid
  columns={columns}
  data={rows}
  rowKey="id"
  queryKey="demoContracts"
  islandPath="/report/demos/contract-grid/effect"
  pageSize={6}
  pageSizeOptions={[6, 12, 24]}
  densityOptions={['compact', 'normal', 'comfortable']}
  selectable
  selectionMode={['row', 'column', 'cell']}
  rowNumbers
  columnLetters
  toolbar
  quickFilter
  columnChooser
  columnOrdering
  hideableColumns={['expectedKinds', 'bodyHashesEqual', 'contractsEqual', 'semanticContractsEqual', 'bodyBytesRange', 'frameworks']}
  summaryRow
  summaryScope="filtered"
  activeCell
  expandableRows
  renderExpandedRow={row => <ContractExpandedRow row={row} />}
  stickyHeader
  fixedLeftColumns={1}
  fixedTopRows={1}
  tableLayout="fixed"
/>
