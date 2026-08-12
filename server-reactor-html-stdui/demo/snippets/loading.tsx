<Button onClick={async () => {
  await slowServerWork()
  setDone(done + 1)
}}>
  Run slow server action
</Button>

// sidecar sets data-reactor-loading + aria-busy during fetch
