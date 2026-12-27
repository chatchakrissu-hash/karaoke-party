// npm run windows          makes the installer: dist/windows/karaoke-party-<version>.exe
// npm run windows -- --app only the program's folder, dist/windows/app, to try without installing
//
// Needs Windows, and NSIS for the installer (winget install NSIS.NSIS). The window is compiled with the C# compiler
// that comes with Windows. What goes in: Node itself, the site as `next build` makes it, the database (PGlite) and the
// migrations. No keys: the values from .env.local are replaced before the build and looked for after it.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const root = path.join(import.meta.dirname, '..'), out = path.join(root, 'dist', 'windows'), app = path.join(out, 'app')
const at = (...p) => path.join(root, ...p)
const stop = (why) => { console.error('หยุด: ' + why); process.exit(1) }
const step = (what) => console.log('· ' + what)
const run = (exe, args, options = {}) => { try { execFileSync(exe, args, { cwd: root, stdio: 'inherit', ...options }) } catch { stop(path.basename(exe) + ' ไม่ผ่าน') } }
const files = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name))

if (process.platform !== 'win32') stop('ต้องสร้างบน Windows')
const { version } = JSON.parse(readFileSync(at('package.json'), 'utf8'))

// ── the site ──
step('สร้างเว็บ')
run(process.execPath, [at('node_modules', 'next', 'dist', 'bin', 'next'), 'build'], {
  env: { ...process.env, KARAOKE_PROGRAM: '1', NEXT_PUBLIC_SUPABASE_URL: '/', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'local-public', SUPABASE_SECRET_KEY: '', YOUTUBE_API_KEY: '', VERCEL_PROJECT_PRODUCTION_URL: '', NEXT_TELEMETRY_DISABLED: '1' },
})
rmSync(app, { recursive: true, force: true }); mkdirSync(app, { recursive: true })
const bare = at('.next', 'standalone'), site = path.join(app, 'site')
cpSync(path.join(bare, 'server.js'), path.join(site, 'server.js')); cpSync(path.join(bare, 'package.json'), path.join(site, 'package.json'))
for (const d of ['.next', 'node_modules']) cpSync(path.join(bare, d), path.join(site, d), { recursive: true, dereference: true })
cpSync(at('.next', 'static'), path.join(site, '.next', 'static'), { recursive: true })
cpSync(at('public'), path.join(site, 'public'), { recursive: true })
for (const d of ['sharp', '@img']) rmSync(path.join(site, 'node_modules', d), { recursive: true, force: true })      // resizes pictures on request, which this site never asks for

// ── the server and the database ──
step('รวมเซิร์ฟเวอร์กับฐานข้อมูล')
for (const f of ['windows/server.mjs', 'windows/online.mjs', 'windows/clock.mjs', 'scripts/local-backend.mjs', 'scripts/local-db.mjs', 'LICENSE']) cpSync(at(f), path.join(app, f))
cpSync(at('supabase', 'migrations'), path.join(app, 'supabase', 'migrations'), { recursive: true })
cpSync(at('windows', 'fonts'), path.join(app, 'windows', 'fonts'), { recursive: true })
cpSync(at('node_modules', 'ws'), path.join(app, 'node_modules', 'ws'), { recursive: true })
const lite = ['node_modules', '@electric-sql', 'pglite']
cpSync(at(...lite), path.join(app, ...lite), { recursive: true, filter: (f) => !/\.(tar\.gz|map|cts|cjs)$|\.d\.ts$/.test(f) })      // extensions that no migration uses, and files for other tools
cpSync(process.execPath, path.join(app, 'node.exe'))                       // the same Node this was built and tried with; its signature stays whole
writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name: 'karaoke-party', version, private: true, type: 'module' }))

// ── what the parts ask of whoever passes them on ──
const node = await fetch(`https://raw.githubusercontent.com/nodejs/node/${process.version}/LICENSE`).then((r) => (r.ok ? r.text() : null), () => null)
if (!node) stop('โหลดสัญญาอนุญาตของ Node.js ไม่ได้ ต่ออินเทอร์เน็ตแล้วลองใหม่')
const lock = JSON.parse(readFileSync(at('package-lock.json'), 'utf8')).packages
const parts = Object.entries(lock).filter(([p, v]) => p && !v.optional && (!v.dev || /\/(ws|pglite)$/.test(p)) && existsSync(at(p))).map(([p, v]) => {
  const text = readdirSync(at(p)).filter((f) => /^(licen[cs]e|copying|notice)/i.test(f) && statSync(at(p, f)).isFile()).map((f) => readFileSync(at(p, f), 'utf8').trim())
  return `${p.replace(/^.*node_modules\//, '')} ${v.version} · ${v.license ?? ''}\n\n${text.join('\n\n')}`
})
writeFileSync(path.join(app, 'THIRD-PARTY.txt'), ['คาราโอเกะปาร์ตี้ใช้ซอฟต์แวร์เหล่านี้ ขอบคุณทุกคนที่ทำ', `Node.js ${process.version}\n\n${node.trim()}`, ...parts].join('\n\n' + '─'.repeat(60) + '\n\n').replaceAll('\r', ''))

// ── the window ──
step('สร้างหน้าต่างโปรแกรม')
const art = at('public', 'art', 'icon-512.png'), made = path.join(out, 'made')
mkdirSync(made, { recursive: true })
const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256], shots = await Promise.all(sizes.map((s) => sharp(art).resize(s, s).png().toBuffer()))
const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4)
let from = head.length
shots.forEach((b, i) => { const p = 6 + 16 * i, s = sizes[i] % 256; head.writeUInt8(s, p); head.writeUInt8(s, p + 1); head.writeUInt16LE(1, p + 4); head.writeUInt16LE(32, p + 6); head.writeUInt32LE(b.length, p + 8); head.writeUInt32LE(from, p + 12); from += b.length })
writeFileSync(path.join(made, 'icon.ico'), Buffer.concat([head, ...shots]))
writeFileSync(path.join(made, 'icon.png'), shots[sizes.indexOf(256)])
await sharp(at('public', 'art', 'kp-logo.webp')).png().toFile(path.join(made, 'logo.png'))
// the picture beside the installer's first and last page, in the shape those pages have with this font. NSIS takes only BMP: rows from the bottom up, blue first
const W = 328, H = 820, mic = await sharp(at('public', 'art', 'mic-garland.webp')).resize({ height: 580 }).toBuffer({ resolveWithObject: true })
const { data } = await sharp(at('public', 'art', 'stage-bg.webp')).resize(W, H, { position: 'left' }).composite([{ input: mic.data, left: Math.round((W - mic.info.width) / 2), top: 130 }]).flatten().removeAlpha().raw().toBuffer({ resolveWithObject: true })
const bmp = Buffer.alloc(54 + W * H * 3)                                   // a row of 328 dots is 984 bytes, which is a multiple of 4 as BMP wants
bmp.write('BM'); bmp.writeUInt32LE(bmp.length, 2); bmp.writeUInt32LE(54, 10); bmp.writeUInt32LE(40, 14); bmp.writeInt32LE(W, 18); bmp.writeInt32LE(H, 22); bmp.writeUInt16LE(1, 26); bmp.writeUInt16LE(24, 28); bmp.writeUInt32LE(W * H * 3, 34)
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) bmp[54 + ((H - 1 - y) * W + x) * 3 + c] = data[(y * W + x) * 3 + 2 - c]
writeFileSync(path.join(made, 'side.bmp'), bmp)
writeFileSync(path.join(made, 'Version.cs'), `namespace Karaoke { static class Build { public const string Version = "${version}.0"; } }\n`)
const csc = path.join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe')
if (!existsSync(csc)) stop('ไม่พบ csc.exe ของ .NET Framework 4')
run(csc, ['/nologo', '/codepage:65001', '/target:winexe', '/platform:x64', '/optimize+', '/warnaserror+', `/out:${path.join(app, 'Karaoke.exe')}`, `/win32icon:${path.join(made, 'icon.ico')}`, `/win32manifest:${at('windows', 'app.manifest')}`, `/resource:${path.join(made, 'icon.png')},icon.png`, `/resource:${path.join(made, 'logo.png')},logo.png`,
  '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', '/r:System.Web.Extensions.dll', path.join(made, 'Version.cs'), at('windows', 'Karaoke.cs')])

// ── nothing of the builder's may be inside ──
const inside = files(app), secret = [/\b[a-z]{20}\.supabase\.co/, /sb_(secret|publishable)_[A-Za-z0-9_-]{10,}/, /sbp_[a-f0-9]{30,}/, /AIza[A-Za-z0-9_-]{30,}/]
for (const f of inside) {
  if (/^\.env/.test(path.basename(f))) stop('มีไฟล์ค่าลับติดมา: ' + path.relative(app, f))
  if (!f.startsWith(path.join(site, '.next')) || /\.(png|jpg|webp|woff2)$/.test(f)) continue
  const text = readFileSync(f, 'utf8')
  if (secret.some((s) => s.test(text))) stop('พบสิ่งที่เหมือนค่าลับใน ' + path.relative(app, f))
}
step(`โฟลเดอร์โปรแกรม ${inside.length} ไฟล์ ${Math.round(inside.reduce((n, f) => n + statSync(f).size, 0) / 1048576)} MB`)
if (process.argv.includes('--app')) process.exit(0)

// ── the installer ──
const nsis = [process.env.MAKENSIS, ...[process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean).map((d) => path.join(d, 'NSIS', 'makensis.exe'))].find((f) => f && existsSync(f))
if (!nsis) stop('ยังไม่มี NSIS ติดตั้งด้วย winget install NSIS.NSIS แล้วรันใหม่ หรือบอกที่อยู่ของ makensis.exe ผ่านตัวแปร MAKENSIS')
// Songs read through the YouTube API may be used by whoever read them, but their terms do not let one project hand them on.
const own = JSON.parse(readFileSync(at('data', 'songs.json'), 'utf8')).some((s) => !s.genre)
const setup = path.join(out, `karaoke-party-${version}${own ? '-own-use' : ''}.exe`)
step('บีบอัดเป็นไฟล์ติดตั้ง')
run(nsis, ['/V2', '/INPUTCHARSET', 'UTF8', `/DVERSION=${version}`, `/DAPP=${app}`, `/DICON=${path.join(made, 'icon.ico')}`, `/DSIDE=${path.join(made, 'side.bmp')}`, `/DFONTS=${at('windows', 'fonts')}`, `/DOUT=${setup}`, at('windows', 'installer.nsi')])
console.log(`เสร็จแล้ว ${path.relative(root, setup)} (${(statSync(setup).size / 1048576).toFixed(1)} MB)`)
if (own) console.log('ในไฟล์นี้มีรายชื่อเพลงที่ดึงผ่าน YouTube API ใช้เองได้ แต่ห้ามแจกต่อ')
