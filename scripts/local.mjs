// npm run local           the whole app on this computer without a Supabase project (see local-backend.mjs)
// npm run local -- --built the same, but built the way Vercel builds it: what the browser tests use
import { spawn, spawnSync } from 'node:child_process'
import path from 'node:path'
import { startBackend, localEnv } from './local-backend.mjs'

const root = path.join(import.meta.dirname, '..')
const bin = path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next')
const built = process.argv.includes('--built')

const backend = await startBackend()
const options = { cwd: root, stdio: 'inherit', env: { ...process.env, ...localEnv(backend.url) } }
if (built && spawnSync(process.execPath, [bin, 'build'], options).status !== 0) process.exit(1)
const next = spawn(process.execPath, [bin, built ? 'start' : 'dev', '-p', '4800'], options)
next.on('exit', (code) => { void backend.close(); process.exit(code ?? 0) })
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => next.kill())
