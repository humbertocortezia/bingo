// Persistência em JSON com escrita atômica (tmp + rename). Zero dependências externas.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_FILE = path.resolve(__dirname, '..', 'data', 'state.json')
const MAX_HISTORY = 100

function emptyState() {
  return { current: null, history: [] }
}

export function createStore(file = process.env.BINGO_DATA_DIR ? path.join(path.resolve(process.env.BINGO_DATA_DIR), 'state.json') : DEFAULT_FILE) {
  const state = loadState(file)

  function save() {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const tmp = `${file}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(state), 'utf8')
    fs.renameSync(tmp, file)
  }

  return {
    file,
    getState: () => state,
    getCurrent: () => state.current,
    setCurrent(session) {
      state.current = session
    },
    // Arquiva a sessão ativa no topo do histórico e limpa current.
    archiveCurrent(archived) {
      if (!state.current) return
      state.history.unshift(archived)
      if (state.history.length > MAX_HISTORY) state.history.length = MAX_HISTORY
      state.current = null
    },
    save,
  }
}

function loadState(file) {
  if (!fs.existsSync(file)) return emptyState()
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!parsed || typeof parsed !== 'object') throw new Error('Formato inválido')
    return {
      current: parsed.current && typeof parsed.current === 'object' ? parsed.current : null,
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, MAX_HISTORY) : [],
    }
  } catch (err) {
    // Não derruba o servidor por arquivo corrompido: guarda uma cópia e começa limpo.
    const backup = `${file}.corrupt-${Date.now()}`
    try {
      fs.renameSync(file, backup)
      console.warn(`[store] state.json inválido (${err.message}). Cópia em ${backup}; iniciando estado vazio.`)
    } catch {
      console.warn(`[store] state.json inválido e não foi possível criar backup: ${err.message}`)
    }
    return emptyState()
  }
}
