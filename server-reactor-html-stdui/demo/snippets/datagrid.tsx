<DataGrid
  columns={columns}
  data={rows}
  queryKey="users"
  pageSizeOptions={[5, 10, 20]}
  densityOptions={['compact', 'normal', 'comfortable']}
  fixedLeftColumns={1}
  rowNumbers
  columnLetters
  toolbar
  quickFilter
  columnChooser
  summaryRow
  activeCell
  expandableRows
  stickyHeader
/>
