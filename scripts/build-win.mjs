// Gera o BingoLAN.exe (Single Executable Application do Node) e o instalador do Windows.
// Funciona no Linux/WSL e no Windows. Saída em release/:
//   release/BingoLAN/            pasta portátil (BingoLAN.exe + dist/)
//   release/BingoLAN-Setup-X.exe instalador (se o NSIS/makensis estiver disponível)
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import * as esbuild from 'esbuild'
import * as ResEdit from 'resedit'
import { inject } from 'postject'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const NODE_VERSION = process.version // o blob SEA precisa da mesma versão do node.exe
const CACHE = path.join(root, '.cache')
const RELEASE = path.join(root, 'release')
const WORK = path.join(RELEASE, '.work')
const APP_DIR = path.join(RELEASE, 'BingoLAN')
const ICON = path.join(root, 'installer', 'bingo-lan.ico')
const SEA_FUSE = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2'

function step(message) {
  console.log(`\n▸ ${message}`)
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', ...options })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${command} saiu com código ${result.status}`)
}

async function download(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Falha ao baixar ${url}: HTTP ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

// Baixa o node.exe oficial (win-x64) da mesma versão e confere o SHA-256.
async function getWindowsNode() {
  const file = path.join(CACHE, `node-${NODE_VERSION}-win-x64.exe`)
  if (fs.existsSync(file)) return file
  const base = `https://nodejs.org/dist/${NODE_VERSION}`
  console.log(`  baixando node.exe ${NODE_VERSION} (win-x64)...`)
  const [exe, sums] = await Promise.all([download(`${base}/win-x64/node.exe`), download(`${base}/SHASUMS256.txt`)])
  const expected = sums
    .toString('utf8')
    .split('\n')
    .find((line) => line.trim().endsWith(' win-x64/node.exe'))
    ?.split(/\s+/)[0]
  const actual = crypto.createHash('sha256').update(exe).digest('hex')
  if (!expected || expected !== actual) throw new Error('SHA-256 do node.exe não confere com SHASUMS256.txt')
  fs.mkdirSync(CACHE, { recursive: true })
  fs.writeFileSync(file, exe)
  return file
}

// Troca ícone e informações de versão e remove a assinatura da Node.js Foundation
// (ela deixaria de ser válida depois da injeção do app).
function brandExecutable(exeFile) {
  const exe = ResEdit.NtExecutable.from(fs.readFileSync(exeFile), { ignoreCert: true })
  const res = ResEdit.NtExecutableResource.from(exe)

  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(ICON))
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries)
  const target = groups[0] ?? { id: 1, lang: 1033 }
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    target.id,
    target.lang,
    iconFile.icons.map((icon) => icon.data),
  )

  const [versionInfo] = ResEdit.Resource.VersionInfo.fromEntries(res.entries)
  const [major, minor, patch] = pkg.version.split('.').map(Number)
  const strings = {
    CompanyName: 'Bingo LAN',
    FileDescription: 'Bingo LAN — servidor do bingo na rede local',
    ProductName: 'Bingo LAN',
    InternalName: 'BingoLAN',
    OriginalFilename: 'BingoLAN.exe',
    LegalCopyright: `Bingo LAN ${new Date().getFullYear()} (inclui Node.js ${NODE_VERSION}, licença MIT)`,
    FileVersion: pkg.version,
    ProductVersion: pkg.version,
  }
  for (const lang of versionInfo.getAllLanguagesForStringValues()) {
    versionInfo.setStringValues(lang, strings)
  }
  for (const { lang } of versionInfo.getAllLanguagesForStringValues()) {
    versionInfo.setFileVersion(major, minor, patch, 0, lang)
    versionInfo.setProductVersion(major, minor, patch, 0, lang)
  }
  versionInfo.outputToResourceEntries(res.entries)

  res.outputResource(exe)
  return Buffer.from(exe.generate())
}

function findMakensis() {
  const candidates = [
    process.env.MAKENSIS,
    path.join(CACHE, 'nsis', 'usr', 'bin', 'makensis'),
    'C:\\Program Files (x86)\\NSIS\\makensis.exe',
    'C:\\Program Files\\NSIS\\makensis.exe',
  ].filter(Boolean)
  for (const candidate of candidates) if (fs.existsSync(candidate)) return candidate
  const probe = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['makensis'], { encoding: 'utf8' })
  return probe.status === 0 ? probe.stdout.split(/\r?\n/)[0].trim() : null
}

function makensisEnv(makensis) {
  // NSIS extraído do pacote .deb (sem sudo) precisa saber onde estão os plugins.
  const bundled = path.join(CACHE, 'nsis', 'usr', 'share', 'nsis')
  if (makensis.startsWith(path.join(CACHE, 'nsis')) && fs.existsSync(bundled)) {
    return { ...process.env, NSISDIR: bundled }
  }
  return process.env
}

async function main() {
  step('Compilando o front (vite build)')
  run(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'])

  fs.rmSync(RELEASE, { recursive: true, force: true })
  fs.mkdirSync(WORK, { recursive: true })

  step('Empacotando o servidor em um arquivo (esbuild)')
  const bundle = path.join(WORK, 'server.cjs')
  await esbuild.build({
    entryPoints: [path.join(root, 'server', 'index.js')],
    outfile: bundle,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: `node${process.versions.node.split('.')[0]}`,
    // import.meta.url só é lido fora do executável (ver server/paths.js).
    define: { 'import.meta.url': 'undefined' },
    logLevel: 'warning',
  })

  step('Gerando o blob da aplicação (Node SEA)')
  const blob = path.join(WORK, 'sea-prep.blob')
  const seaConfig = path.join(WORK, 'sea-config.json')
  fs.writeFileSync(
    seaConfig,
    JSON.stringify({ main: bundle, output: blob, disableExperimentalSEAWarning: true, useSnapshot: false, useCodeCache: false }),
  )
  run(process.execPath, ['--experimental-sea-config', seaConfig])

  step('Montando o BingoLAN.exe')
  const nodeExe = await getWindowsNode()
  fs.mkdirSync(APP_DIR, { recursive: true })
  const exePath = path.join(APP_DIR, 'BingoLAN.exe')
  // Injeta primeiro e só depois troca ícone/versão: o postject não aceita o PE reescrito
  // pelo resedit, mas o resedit preserva o recurso NODE_SEA_BLOB.
  fs.copyFileSync(nodeExe, exePath)
  await inject(exePath, 'NODE_SEA_BLOB', fs.readFileSync(blob), { sentinelFuse: SEA_FUSE })
  fs.writeFileSync(exePath, brandExecutable(exePath))
  fs.cpSync(path.join(root, 'dist'), path.join(APP_DIR, 'dist'), { recursive: true })
  fs.copyFileSync(ICON, path.join(APP_DIR, 'bingo-lan.ico'))

  step('Gerando o instalador (NSIS)')
  const makensis = findMakensis()
  if (!makensis) {
    console.warn('  makensis não encontrado: instale o NSIS (https://nsis.sourceforge.io) ou defina MAKENSIS.')
    console.warn(`  A pasta portátil está pronta em ${path.relative(root, APP_DIR)}.`)
  } else {
    run(
      makensis,
      ['-V2', '-INPUTCHARSET', 'UTF8', `-DVERSION=${pkg.version}`, `-DAPP_DIR=${APP_DIR}`, `-DOUT_DIR=${RELEASE}`, path.join(root, 'installer', 'bingo-lan.nsi')],
      { env: makensisEnv(makensis) },
    )
  }

  fs.rmSync(WORK, { recursive: true, force: true })
  step('Pronto!')
  for (const entry of fs.readdirSync(RELEASE)) console.log(`  release/${entry}`)
}

main().catch((err) => {
  console.error(`\nFalha no build do Windows: ${err.message}`)
  process.exit(1)
})
