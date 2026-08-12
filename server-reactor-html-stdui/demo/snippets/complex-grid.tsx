<DataGrid
  columns={columns}
  data={rows}
  queryKey="complexGrid"
  pageSizeOptions={[5, 10]}
  densityOptions={['compact', 'normal', 'comfortable']}
  fixedLeftColumns={1}
  fixedRightColumns={1}
  fixedTopRows={1}
  stickyHeader
  selectable
  selectionMode={['row', 'column', 'cell']}
  rowNumbers
  columnLetters
  toolbar
  quickFilter
  columnChooser
  summaryRow
  activeCell
  expandableRows
  bordered
  striped
  hover
  maxHeight="320px"
/>
