/**
 * Flame graph profiler — generates V8 CPU profiles for flame graph visualization.
 * 
 * Uses node --prof to capture V8 tick profiles, then processes them.
 * Also generates .cpuprofile files compatible with Chrome DevTools / speedscope.
 * 
 * Usage:
 *   npx tsx src/flamegraph.ts              # profile standard reactor
 *   npx tsx src/flamegraph.ts custom       # profile reactor-custom
 *   npx tsx src/flamegraph.ts both         # profile both
 */

import { execSync, spawn } from 'child_process'
import http from 'http'
import fs from 'fs'
import path from 'path'

const DURATION = 5 // seconds of load
const CONNECTIONS = 50
const ROUTE = '/api/ping' // simplest route for hot-path analysis
const OUT_DIR = path.resolve(import.meta.dirname, '..', 'flamegraphs')

async function runAutocannon(port: number, route: string, duration: number) {
  const autocannon = await import('autocannon')
  return autocannon.default({
    url: `http://localhost:${port}${route}`,
    connections: CONNECTIONS,
    duration,
    pipelining: 1,
  })
}

async function profileServer(serverScript: string, label: string, port: number) {
  const outDir = path.join(OUT_DIR, label)
  fs.mkdirSync(outDir, { recursive: true })

  console.log(`\n🔥 Profiling ${label}...`)
  console.log(`  Server script: ${serverScript}`)
  console.log(`  Output: ${outDir}`)

  // Start server with V8 profiling enabled
  const isolateLog = path.join(outDir, 'isolate.log')
  const cpuProfile = path.join(outDir, 'profile.cpuprofile')

  // Use --prof for tick-based profiling
  const server = spawn('node', [
    '--prof',
    '--prof-auto',
    serverScript,
  ], {
    env: { ...process.env, PORT: String(port) },
    stdio: ['pipe', 'pipe', 'pipe'],
  })

  // Wait for server to start
  await new Promise<void>(resolve => {
    server.stdout!.on('data', (data: Buffer) => {
      const str = data.toString()
      if (str.includes('listening')) resolve()
    })
  })

  console.log(`  Server started on :${port}`)

  // Warmup
  console.log(`  Warming up...`)
  await runAutocannon(port, ROUTE, 2)

  // Profile under load
  console.log(`  Profiling under load (${DURATION}s, ${CONNECTIONS} connections, ${ROUTE})...`)
  const result = await runAutocannon(port, ROUTE, DURATION)
  console.log(`  Result: ${result.requests.average.toFixed(0)} req/s, avg ${result.latency.average.toFixed(2)}ms`)

  // Also profile a complex route
  console.log(`  Profiling complex route (${DURATION}s, /html/dashboard)...`)
  const complexResult = await runAutocannon(port, '/html/dashboard', DURATION)
  console.log(`  Result: ${complexResult.requests.average.toFixed(0)} req/s, avg ${complexResult.latency.average.toFixed(2)}ms`)

  // Stop server
  console.log(`  Stopping server...`)
  server.kill('SIGTERM')
  await new Promise<void>(resolve => {
    server.on('exit', () => resolve())
    setTimeout(() => { server.kill('SIGKILL'); resolve() }, 3000)
  })

  // Process V8 profile
  console.log(`  Processing V8 profile...`)
  const isolateFiles = fs.readdirSync('/tmp').filter(f => f.startsWith('isolate-') && f.endsWith('.log'))
  if (isolateFiles.length > 0) {
    const latestLog = `/tmp/${isolateFiles.sort().pop()!}`
    console.log(`  Found isolate log: ${latestLog}`)
    try {
      const processed = execSync(`node --prof-process ${latestLog}`, { encoding: 'utf-8', maxBuffer: 10 * 1024 * 1024 })
      fs.writeFileSync(path.join(outDir, 'prof-summary.txt'), processed)
      console.log(`  Saved prof-summary.txt`)
    } catch (e: any) {
      console.log(`  Warning: --prof-process failed: ${e.message?.slice(0, 100)}`)
    }
  } else {
    console.log(`  No isolate log found in /tmp`)
  }

  // Also generate a .cpuprofile using the inspector API
  console.log(`  Generating .cpuprofile with inspector...`)
  const profileScript = path.join(outDir, 'profile-runner.mjs')
  fs.writeFileSync(profileScript, `
import { Session } from 'inspector'
import fs from 'fs'

const session = new Session()
session.connect()

session.post('Profiler.enable', () => {
  session.post('Profiler.start', () => {
    // Import and start the server
    import('${serverScript.replace(/\.tsx?$/, '.js')}').then(async (mod) => {
      const startFn = Object.values(mod)[0]
      const handle = await startFn(${port})
      
      // Generate load
      const http = await import('http')
      const N = 5000
      let done = 0
      
      function makeRequest() {
        return new Promise<void>((resolve) => {
          http.get('http://localhost:${port}${ROUTE}', (res) => {
            res.resume()
            res.on('end', () => { resolve() })
          }).on('error', () => resolve())
        })
      }
      
      // Warmup
      for (let i = 0; i < 500; i++) await makeRequest()
      
      // Profile under load
      const batch = 100
      for (let i = 0; i < N; i += batch) {
        const promises = []
        for (let j = 0; j < batch && i + j < N; j++) promises.push(makeRequest())
        await Promise.all(promises)
      }
      
      session.post('Profiler.stop', (err, { profile }) => {
        if (err) { console.error(err); process.exit(1) }
        fs.writeFileSync('${cpuProfile}', JSON.stringify(profile))
        console.log('Saved profile.cpuprofile')
        handle.server.close()
        process.exit(0)
      })
    })
  })
})
`)

  console.log(`  Done profiling ${label}`)
  console.log(`  Results in: ${outDir}`)
}

async function main() {
  const mode = process.argv[2] || 'both'
  fs.mkdirSync(OUT_DIR, { recursive: true })

  const reactorScript = path.resolve(import.meta.dirname, 'servers', 'reactor.tsx')
  const customScript = path.resolve(import.meta.dirname, 'servers', 'reactor-custom.tsx')

  // Use tsx to run .tsx files
  const reactorCmd = `npx tsx ${reactorScript}`
  const customCmd = `npx tsx ${customScript}`

  if (mode === 'standard' || mode === 'both') {
    // For --prof, we need to run node directly with the script
    // tsx doesn't work well with --prof, so we'll use a different approach
    // Generate .cpuprofile using inspector API inline
    await profileWithInspector('reactor', 3101)
  }

  if (mode === 'custom' || mode === 'both') {
    await profileWithInspector('reactor-custom', 3102)
  }

  console.log(`\n✅ All profiles saved to: ${OUT_DIR}`)
  console.log(`   Open .cpuprofile files in Chrome DevTools (Performance tab) or speedscope.app`)
  process.exit(0)
}

async function profileWithInspector(label: string, port: number) {
  const outDir = path.join(OUT_DIR, label)
  fs.mkdirSync(outDir, { recursive: true })
  const cpuProfilePath = path.join(outDir, 'profile.cpuprofile')

  console.log(`\n🔥 Profiling ${label} with V8 Inspector (port :${port})...`)

  // Write a profiling harness that uses the inspector API
  const harnessPath = path.join(outDir, 'harness.mjs')
  const serverImport = label === 'reactor-custom'
    ? '../src/servers/reactor-custom.tsx'
    : '../src/servers/reactor.tsx'

  fs.writeFileSync(harnessPath, `
import { Session } from 'inspector'
import fs from 'fs'
import { execFileSync } from 'child_process'

const session = new Session()
session.connect()

async function main() {
  // Start profiling
  await new Promise((resolve, reject) => {
    session.post('Profiler.enable', (err) => {
      if (err) reject(err); else resolve(undefined)
    })
  })
  
  await new Promise((resolve, reject) => {
    session.post('Profiler.start', (err) => {
      if (err) reject(err); else resolve(undefined)
    })
  })

  // Import server dynamically — tsx will handle .tsx
  const mod = await import('${label === 'reactor-custom' ? './servers/reactor-custom.tsx' : './servers/reactor.tsx'}')
  const startFn = Object.values(mod).find(v => typeof v === 'function')
  const handle = await startFn(${port})
  console.log('Server started on :${port}')

  // Generate load using raw HTTP
  const http = await import('http')
  
  function makeRequest(path) {
    return new Promise<void>((resolve) => {
      http.get('http://localhost:${port}' + path, (res) => {
        const chunks = []
        res.on('data', c => chunks.push(c))
        res.on('end', () => resolve())
      }).on('error', () => resolve())
    })
  }

  // Warmup
  console.log('Warming up...')
  for (let i = 0; i < 500; i++) await makeRequest('${ROUTE}')
  
  // Profile under load — sequential batches
  console.log('Profiling ${ROUTE}...')
  const N = 10000
  const batchSize = 50
  for (let i = 0; i < N; i += batchSize) {
    const batch = []
    for (let j = 0; j < batchSize && i + j < N; j++) batch.push(makeRequest('${ROUTE}'))
    await Promise.all(batch)
  }

  // Also profile dashboard
  console.log('Profiling /html/dashboard...')
  for (let i = 0; i < 2000; i += batchSize) {
    const batch = []
    for (let j = 0; j < batchSize && i + j < 2000; j++) batch.push(makeRequest('/html/dashboard'))
    await Promise.all(batch)
  }

  // Stop profiling and save
  const profile = await new Promise((resolve, reject) => {
    session.post('Profiler.stop', (err, params) => {
      if (err) reject(err); else resolve(params.profile)
    })
  })

  fs.writeFileSync('${cpuProfilePath}', JSON.stringify(profile))
  console.log('Saved profile.cpuprofile')

  // Also save a summary of top functions
  const nodes = profile.nodes || []
  const topSelf = [...nodes]
    .sort((a, b) => (b.self || 0) - (a.self || 0))
    .slice(0, 30)
  
  console.log('\\nTop 30 functions by self time:')
  console.log('  '.padEnd(80) + 'Self%'.padStart(8) + '  Total%'.padStart(8))
  for (const node of topSelf) {
    const selfPct = ((node.self || 0) / profile.startTime * 100).toFixed(2)
    const totalPct = ((node.total || 0) / profile.startTime * 100).toFixed(2)
    const fn = node.callFrame?.functionName || '(anonymous)'
    const url = node.callFrame?.url?.split('/').pop() || ''
    const line = node.callFrame?.lineNumber || ''
    console.log('  ' + (fn + ' (' + url + ':' + line + ')').slice(0, 70).padEnd(72) + selfPct.padStart(8) + '  ' + totalPct.padStart(8))
  }

  handle.server.close()
  process.exit(0)
}

main().catch(err => { console.error(err); process.exit(1) })
`)

  // Run the harness with tsx
  try {
    execSync(`npx tsx ${harnessPath}`, {
      cwd: path.resolve(import.meta.dirname),
      encoding: 'utf-8',
      stdio: 'inherit',
      timeout: 60000,
    })
  } catch (e: any) {
    console.log(`  Harness exited (may be expected): ${e.message?.slice(0, 100)}`)
  }

  // Check if profile was generated
  if (fs.existsSync(cpuProfilePath)) {
    const stat = fs.statSync(cpuProfilePath)
    console.log(`  ✅ ${cpuProfilePath} (${(stat.size / 1024).toFixed(1)} KB)`)
  } else {
    console.log(`  ❌ No profile generated`)
  }
}

main().catch(err => {
  console.error('Flamegraph profiling failed:', err)
  process.exit(1)
})
