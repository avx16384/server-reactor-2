center.register(['request:http'], AppPage)
center.register(['request:http', '/api/status'], () => (
  <Json data={{ ok: true, framework: 'server-reactor' }} />
))

function AppPage() {
  const req = useSimpleRequest()
  return <HtmlPage title="Demo">{req.path}</HtmlPage>
}
