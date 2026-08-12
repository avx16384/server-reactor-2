function ScriptDataBridgeDemo() {
  const [version, setVersion] = useQueryValue('scriptBridgeVersion', 1, { trigger: true })
  const model = {
    source: 'server hook',
    version,
    mode: Number(version) % 2 === 0 ? 'even-release' : 'odd-release',
  }

  return (
    <section>
      <ScriptVar name="scriptBridgeModel">
        <jsonobj>
          <jsonprop name="source" value={model.source} />
          <jsonprop name="version" value={model.version} />
          <jsonprop name="mode" value={model.mode} />
        </jsonobj>
      </ScriptVar>
      <script scope="scriptBridgeRuntime">
        {`exports.kind = 'scoped-script'
exports.read = function(){ return window.scriptBridgeModel }
return exports`}
      </script>
      <pre><code>{JSON.stringify(model, null, 2)}</code></pre>
      <button onClick={() => setVersion(Number(version) + 1)}>
        Bump hook model
      </button>
    </section>
  )
}
