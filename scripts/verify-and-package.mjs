import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = process.cwd();
const distDir = path.join(root, 'dist');
const releaseDir = path.join(root, 'release');

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// 1. Validate MV3 manifest & required built assets
const manifestPath = path.join(distDir, 'manifest.json');
assert(fs.existsSync(manifestPath), 'Missing dist/manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

assert(manifest.manifest_version === 3, 'manifest_version must be 3');
assert(manifest.version, 'Missing manifest.version');
assert(manifest.default_locale === 'vi', 'default_locale must be vi');

const requiredFiles = [
  'offscreen.html',
  manifest.action?.default_popup,
  manifest.side_panel?.default_path,
  manifest.background?.service_worker,
  ...Object.values(manifest.icons || {}),
  ...(manifest.content_scripts || []).flatMap((cs) => cs.js || []),
  ...(manifest.web_accessible_resources || []).flatMap((w) => w.resources || []),
  ...(manifest.declarative_net_request?.rule_resources || []).map((r) => r.path),
].filter(Boolean);

const uniqueFiles = [...new Set(requiredFiles)];
for (const rel of uniqueFiles) {
  const full = path.join(distDir, rel);
  assert(fs.existsSync(full), `Missing built file referenced by manifest: ${rel}`);
  assert(fs.statSync(full).size > 0, `Built file is empty: ${rel}`);
}
console.log(`Manifest & assets verified: ${uniqueFiles.length} entries`);

// 2. Validate __MSG_ keys in vi and en _locales
for (const loc of ['vi', 'en']) {
  const locPath = path.join(distDir, `_locales/${loc}/messages.json`);
  assert(fs.existsSync(locPath), `Missing _locales/${loc}/messages.json`);
  const locJson = JSON.parse(fs.readFileSync(locPath, 'utf8'));
  for (const field of [manifest.name, manifest.description, manifest.action?.default_title]) {
    const m = /^__MSG_([a-zA-Z0-9_]+)__$/.exec(field || '');
    if (m) {
      assert(
        typeof locJson[m[1]]?.message === 'string' && locJson[m[1]].message.trim().length > 0,
        `Missing _locales/${loc} message for key: ${m[1]}`
      );
      if (m[1] === 'extDescription') {
        assert(
          locJson[m[1]].message.length <= 132,
          `_locales/${loc} extDescription exceeds 132 chars (${locJson[m[1]].message.length})`
        );
      }
      if (m[1] === 'extName') {
        assert(
          locJson[m[1]].message.length <= 75,
          `_locales/${loc} extName exceeds 75 chars (${locJson[m[1]].message.length})`
        );
      }
    }
  }
}
console.log('Locales (_locales/vi & _locales/en) verified.');

// 3. Ensure dist/ has no sourcemaps, test artifacts, dev URLs, or dynamic code execution
function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

const distFiles = walkFiles(distDir);
for (const full of distFiles) {
  const rel = path.relative(distDir, full).replace(/\\/g, '/');
  assert(!rel.endsWith('.map'), `Source map not allowed in CWS bundle: ${rel}`);
  if (rel.endsWith('.js') || rel.endsWith('.html')) {
    const text = fs.readFileSync(full, 'utf8');
    assert(!text.includes('127.0.0.1:9222'), `Dev CDP URL found in ${rel}`);
    assert(!/\beval\s*\(/.test(text), `Prohibited eval() call found in ${rel}`);
  }
}
console.log(`Security & cleanliness scan passed across ${distFiles.length} dist files.`);

// 4. Create deterministic POSIX-path Chrome Web Store ZIP (release/thong-ke-sop-pe-v<version>.zip)
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const compressed = zlib.deflateRawSync(data, { level: 9 });
    const useDeflate = compressed.length < data.length;
    const payload = useDeflate ? compressed : data;
    const method = useDeflate ? 8 : 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x5421, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0x5421, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(payload.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);

    localParts.push(local, nameBuf, payload);
    centralParts.push(cd, nameBuf);
    offset += local.length + nameBuf.length + payload.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

fs.mkdirSync(releaseDir, { recursive: true });
const entries = distFiles
  .map((full) => ({
    name: path.relative(distDir, full).replace(/\\/g, '/'),
    data: fs.readFileSync(full),
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

const zipName = `thong-ke-sop-pe-v${manifest.version}.zip`;
const zipPath = path.join(releaseDir, zipName);
const zipBuffer = buildZip(entries);
fs.writeFileSync(zipPath, zipBuffer);

console.log(
  `Chrome Web Store package ready: release/${zipName} (${(zipBuffer.length / 1024).toFixed(1)} KB, ${entries.length} files)`
);
