// Resolve pastas do app tanto no modo projeto (node server/index.js) quanto no
// executável do Windows (BingoLAN.exe, Single Executable Application do Node).
import path from 'node:path'
import os from 'node:os'
import { isSea } from 'node:sea'
import { fileURLToPath } from 'node:url'

/** true quando rodando empacotado como BingoLAN.exe. */
export const IS_PACKAGED = isSea()

function projectRoot() {
  // No executável, import.meta.url não existe: os arquivos ficam ao lado do .exe.
  if (IS_PACKAGED) return path.dirname(process.execPath)
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
}

export const ROOT = projectRoot()
export const DIST_DIR = path.join(ROOT, 'dist')

function defaultDataDir() {
  if (process.env.BINGO_DATA_DIR) return path.resolve(process.env.BINGO_DATA_DIR)
  if (IS_PACKAGED) {
    // A pasta de instalação (Arquivos de Programas) não é gravável: usa o perfil do usuário.
    const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
    return path.join(base, 'BingoLAN', 'data')
  }
  return path.join(ROOT, 'data')
}

export const DATA_DIR = defaultDataDir()
