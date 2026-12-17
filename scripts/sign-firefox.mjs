import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const ROOT_DIR = process.cwd();
const SOURCE_DIR = path.join(ROOT_DIR, '.output', 'firefox-mv2');
const ARTIFACTS_DIR = path.join(ROOT_DIR, '.output', 'signed');

/**
 * Loads key=value pairs from `.env.local` / `.env` without overriding existing process.env.
 */
function loadLocalEnvFiles() {
  for (const filename of ['.env.local', '.env']) {
    const filePath = path.join(ROOT_DIR, filename);
    if (!fs.existsSync(filePath)) continue;

    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;

      const key = line.slice(0, eqIdx).trim();
      let value = line.slice(eqIdx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = value;
      }
    }
  }
}

function resolveBin(name) {
  const ext = process.platform === 'win32' ? '.cmd' : '';
  const localBin = path.join(ROOT_DIR, 'node_modules', '.bin', `${name}${ext}`);
  return fs.existsSync(localBin) ? localBin : `${name}${ext}`;
}

function runStep(bin, args, label) {
  const result = spawnSync(bin, args, {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.error) {
    console.error(`[sign:firefox] ${label} failed:`, result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

loadLocalEnvFiles();

const issuer = process.env.AMO_JWT_ISSUER?.trim();
const secret = process.env.AMO_JWT_SECRET?.trim();
const channel = process.env.AMO_CHANNEL?.trim() || 'unlisted';
const skipBuild = process.argv.includes('--skip-build');

if (!issuer || !secret) {
  console.error(
    [
      '',
      '❌ 缺少 Mozilla AMO 签名密钥（AMO_JWT_ISSUER / AMO_JWT_SECRET）。',
      '   请前往 https://addons.mozilla.org/developers/addon/api/key/ 生成 JWT issuer 与 JWT secret，',
      '   然后参考 .env.example 在本地创建 .env.local（不会被 Git 提交）或设置环境变量后再运行。',
      '',
    ].join('\n'),
  );
  process.exit(1);
}

if (channel !== 'unlisted' && channel !== 'listed') {
  console.error(
    `❌ 无效的 AMO_CHANNEL="${channel}"，仅支持 "unlisted"（自行分发免审）或 "listed"（公开发布）。`,
  );
  process.exit(1);
}

if (!skipBuild || !fs.existsSync(path.join(SOURCE_DIR, 'manifest.json'))) {
  console.log('🔨 Building Firefox extension (.output/firefox-mv2)...');
  runStep(resolveBin('wxt'), ['build', '-b', 'firefox'], 'wxt build -b firefox');
}

fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

console.log(`🔏 Signing Firefox extension via Mozilla AMO (channel: ${channel})...`);
runStep(
  resolveBin('web-ext'),
  [
    'sign',
    '--source-dir',
    SOURCE_DIR,
    '--artifacts-dir',
    ARTIFACTS_DIR,
    '--channel',
    channel,
    '--api-key',
    issuer,
    '--api-secret',
    secret,
    '--approval-timeout',
    '300000',
  ],
  'web-ext sign',
);

const xpiFiles = fs
  .readdirSync(ARTIFACTS_DIR)
  .filter((file) => file.endsWith('.xpi'))
  .sort();

if (xpiFiles.length > 0) {
  console.log('\n✅ 签名完成！可直接安装到 Firefox 桌面端与 Android 手机端：');
  for (const file of xpiFiles) {
    console.log(`   - ${path.join('.output', 'signed', file)}`);
  }
}
