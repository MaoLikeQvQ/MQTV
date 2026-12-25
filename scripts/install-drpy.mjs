import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = path.join(root, '.runtime/drpy');
const revision = '295f2b7047e14122d542a7736cb931e81abcf85c';
// Dockerfile.drpy 中固定的 MQTV c80aa30 镜像的引擎层。裸机安装仅需这一层。
const repository = 'maolikeqvq/mqtv-drpy';
const layerDigest = 'a910e39abd3c15d50fcf9b7fa495aac5aef6bb6da8915afe593efc07dddfb1c6';
const artifacts = [
  ['libs/localDsCore.bundled.js', '52131f413d263f151a184abf5b2b618ac598e8206736888b58cc736de6f5e7e2'],
  ['libs/node-sqlite3-wasm.wasm', '4603de9d79f4fa3ed837f0d3658ddd2f20f27159e47ef120cb36c3dc4d1ca18d'],
];

function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

function downloadLayer() {
  const curl = [
    '-q', '--fail', '--location', '--http1.1', '--proto', '=https', '--proto-redir', '=https',
    '--retry', '2', '--retry-all-errors', '--retry-delay', '1', '--silent', '--show-error',
    '--connect-timeout', '15', '--max-time', '90',
  ];
  const auth = execFileSync('curl', [...curl, `https://ghcr.io/token?service=ghcr.io&scope=repository:${repository}:pull`]);
  const { token } = JSON.parse(auth);
  if (typeof token !== 'string' || !token || /[\r\n]/.test(token)) throw new Error('无法获取 GHCR 公开镜像的拉取令牌');
  // 匿名拉取令牌通过 stdin 传入，不写进命令行或临时文件。
  const layer = execFileSync('curl', [...curl, '--header', '@-', `https://ghcr.io/v2/${repository}/blobs/sha256:${layerDigest}`], {
    input: `Authorization: Bearer ${token}\n`,
    maxBuffer: 6 * 1024 * 1024,
  });
  if (sha256(layer) !== layerDigest) throw new Error('drpy 引擎层 SHA-256 校验失败');
  return layer;
}

async function installMissing(missing) {
  const layer = downloadLayer();
  const staging = await mkdtemp(path.join(target, '.install-'));
  try {
    // 只读取已知的两个文件。全部校验通过后，再替换缺失或不完整的缓存。
    for (const [local, expected] of missing) {
      const content = execFileSync('tar', ['-xOzf', '-', `app/.runtime/drpy/${local}`], {
        input: layer, maxBuffer: 16 * 1024 * 1024,
      });
      if (sha256(content) !== expected) throw new Error(`drpy checksum mismatch: ${local}`);
      await writeFile(path.join(staging, path.basename(local)), content);
    }
    for (const [local] of missing) {
      await rename(path.join(staging, path.basename(local)), path.join(target, local));
      console.info(`[drpy] installed ${local}`);
    }
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

await mkdir(path.join(target, 'libs'), { recursive: true });
const missing = [];
for (const artifact of artifacts) {
  const [local, expected] = artifact;
  try {
    if (sha256(await readFile(path.join(target, local))) === expected) {
      console.info(`[drpy] verified ${local}`);
      continue;
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (process.argv.includes('--verify-only')) throw new Error(`drpy file missing or checksum mismatch: ${local}`);
  missing.push(artifact);
}
if (missing.length) await installMissing(missing);
await writeFile(path.join(target, 'package.json'), '{"type":"module"}\n');
console.info(`[drpy] pinned upstream ${revision}; run npm run drpy:start`);
