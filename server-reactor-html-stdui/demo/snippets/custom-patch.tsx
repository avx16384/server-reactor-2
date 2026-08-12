const merge = useDefaultTreePatchMerge({ itemSelector: '[data-move-id]' })

<Partial path="/custom-patch" patch onmerge={merge}>
  {items.map(item => <span data-move-id={item.id}>{item.label}</span>)}
</Partial>
