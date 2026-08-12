function Counter() {
  const [count, setCount] = useQueryValue('basicCount', 0, { trigger: true })
  return <Partial path="/counter">
    <Button onClick={() => setCount(count - 1)}>-</Button>
    <strong>{count}</strong>
    <Button onClick={() => setCount(count + 1)}>+</Button>
  </Partial>
}
