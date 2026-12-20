// Sobe servidor (3000) e Vite (5173) juntos, sem depender de shell Unix.
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function run(label, args) {
  const child = spawn(process.execPath, args, {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, FORCE_COLOR: '1' },
  })
  child.on('exit', (code) => {
    if (code && code !== 0) {
      console.error(`[${label}] saiu com código ${code}`)
      shutdown(code)
    }
  })
  return child
}

const children = []
let closing = false

function shutdown(code = 0) {
  if (closing) return
  closing = true
  for (const child of children) {
    if (!child.killed) child.kill()
  }
  process.exit(code)
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

children.push(run('server', [path.join(root, 'server', 'index.js')]))
children.push(run('vite', [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js')]))
