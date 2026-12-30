import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const appDir = path.resolve(here, '..')
const wallPub = path.resolve(appDir, '../../wall/public')
const outDir = path.join(appDir, 'www')

fs.rmSync(outDir, { recursive: true, force: true })
fs.mkdirSync(outDir, { recursive: true })

const SKIP = new Set(['sw.js', 'manifest.webmanifest'])

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true })
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue
    if (entry.name.startsWith('pad.') || SKIP.has(entry.name)) continue
    const s = path.join(src, entry.name)
    const d = path.join(dst, entry.name)
    if (entry.isDirectory()) copyDir(s, d)
    else fs.copyFileSync(s, d)
  }
}

copyDir(wallPub, outDir)

// Bundle public Supabase Realtime + API URLs for Cat Derby on the projector (never secret keys).
function readEnvFile(filePath) {
  const out = {}
  if (!fs.existsSync(filePath)) return out
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line)
    if (!m) continue
    out[m[1]] = m[2].replace(/^['"]|['"]$/g, '')
  }
  return out
}

const { version } = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'))
const webEnv = readEnvFile(path.resolve(appDir, '../web/.env.local'))
const supabaseUrl = process.env.KENNKO_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || webEnv.NEXT_PUBLIC_SUPABASE_URL || null
const supabaseAnonKey =
  process.env.KENNKO_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || webEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY || null
const apiUrl = process.env.KENNKO_API_URL || webEnv.KENNKO_API_URL || 'https://kennko-api.vercel.app'
const webUrl = (process.env.KENNKO_WEB_URL || process.env.NEXT_PUBLIC_SITE_URL || webEnv.NEXT_PUBLIC_SITE_URL || 'https://kennkokape.com').replace(/\/+$/, '')

if (supabaseUrl && supabaseAnonKey) {
  fs.writeFileSync(
    path.join(outDir, 'derby-config.json'),
    JSON.stringify({ version, supabaseUrl, supabaseAnonKey, apiUrl, webUrl }, null, 2),
  )
  console.log('Wrote apps/wall-app/www/derby-config.json (Realtime + Wall TV enabled)')
} else {
  fs.writeFileSync(
    path.join(outDir, 'derby-config.json'),
    JSON.stringify({ version, apiUrl, webUrl }, null, 2),
  )
  console.log('Wrote apps/wall-app/www/derby-config.json (Wall TV enabled; no Supabase Realtime keys)')
}

console.log('Copied wall/public to apps/wall-app/www')
