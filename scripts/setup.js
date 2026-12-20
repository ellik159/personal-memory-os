#!/usr/bin/env node
// One-command setup for Personal Memory OS.
// Creates the Wrangler config, KV namespace, secrets, deploys the Worker,
// and applies database migrations.
//
// You must still manually create:
//   1. A TiDB Cloud Serverless cluster (free tier) and database user.
//   2. A GitHub OAuth App and note the Client ID / Secret.
//   3. Your GitHub numeric user ID.
//
// Usage: node scripts/setup.js

import { execSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const ROOT = resolve(__dirname, '..');

const rl = createInterface({ input: process.stdin, output: process.stdout });

function generateBase64Url(length = 32) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function log(message) {
  console.log(`\x1b[36m[setup]\x1b[0m ${message}`);
}

function run(command, options = {}) {
  log(`Running: ${command}`);
  return execSync(command, { cwd: ROOT, stdio: 'inherit', ...options });
}

function runCapture(command) {
  return execSync(command, { cwd: ROOT, encoding: 'utf8' }).trim();
}

async function question(prompt, defaultValue) {
  const text = defaultValue !== undefined ? `${prompt} (${defaultValue}): ` : `${prompt}: `;
  const answer = await rl.question(text);
  return answer.trim() || defaultValue;
}

async function questionSecret(prompt) {
  return rl.question(`${prompt}: `);
}

function checkPrerequisites() {
  try {
    runCapture('node --version');
  } catch {
    throw new Error('Node.js is required. Install Node >= 20.');
  }
  try {
    runCapture('npx wrangler --version');
  } catch {
    throw new Error('Wrangler is required. Run: npm install');
  }
}

function ensureWranglerLogin() {
  try {
    runCapture('npx wrangler whoami');
  } catch {
    throw new Error('Not logged in to Wrangler. Run: npx wrangler login');
  }
}

function copyWranglerExample() {
  const target = resolve(ROOT, 'wrangler.toml');
  if (existsSync(target)) {
    log('wrangler.toml already exists. Skipping copy.');
    return;
  }
  const example = resolve(ROOT, 'wrangler.toml.example');
  writeFileSync(target, readFileSync(example, 'utf8'));
  log('Created wrangler.toml from example.');
}

function updateWranglerToml(workerName, kvId, appName) {
  const path = resolve(ROOT, 'wrangler.toml');
  let content = readFileSync(path, 'utf8');
  content = content.replace(/^name = "<your-worker-name>"/m, `name = "${workerName}"`);
  content = content.replace(/^id = "<your-kv-namespace-id>"/m, `id = "${kvId}"`);
  content = content.replace(/^APP_NAME = ".+"/m, `APP_NAME = "${appName}"`);
  writeFileSync(path, content);
  log('Updated wrangler.toml.');
}

function createKvNamespace(workerName) {
  const output = runCapture(`npx wrangler kv:namespace create AUTH_KV`);
  const match = output.match(/id = "([a-f0-9]+)"/);
  if (!match) {
    throw new Error('Could not extract KV namespace ID from Wrangler output.');
  }
  return match[1];
}

async function setSecrets(env) {
  for (const [key, value] of Object.entries(env)) {
    if (!value) {
      log(`Skipping empty secret ${key}`);
      continue;
    }
    log(`Setting secret ${key}...`);
    await new Promise((resolve, reject) => {
      const proc = spawn('npx', ['wrangler', 'secret', 'put', key], {
        cwd: ROOT,
        stdio: ['pipe', 'inherit', 'inherit'],
      });
      proc.stdin.write(value);
      proc.stdin.end();
      proc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`wrangler secret put ${key} exited with code ${code}`));
      });
    });
  }
}

async function main() {
  console.log('\n🧠 Personal Memory OS — automated setup\n');

  checkPrerequisites();
  ensureWranglerLogin();

  const workerName = await question('Worker name', 'personal-memory-os');
  const appName = await question('App name', 'personal-memory-os');
  copyWranglerExample();

  log('Creating KV namespace AUTH_KV...');
  const kvId = createKvNamespace(workerName);
  log(`KV namespace created: ${kvId}`);

  updateWranglerToml(workerName, kvId, appName);

  log('\n--- Cryptographic secrets ---');
  const encryptionKey = generateBase64Url(32);
  const searchHmacKey = generateBase64Url(32);
  const jwtSecret = generateBase64Url(32);
  log('Generated ENCRYPTION_KEY, SEARCH_HMAC_KEY, JWT_SECRET.');
  log('\x1b[33mSave these in your password manager. They are being uploaded to Wrangler now.\x1b[0m');

  log('\n--- TiDB Cloud database ---');
  console.log(
    'Create a TiDB Cloud Serverless cluster (free tier), database personal_memory_os, and an application user.',
  );
  const databaseUrl = await questionSecret('DATABASE_URL (mysql://user:password@host:4000/personal_memory_os)');

  log('\n--- GitHub OAuth App ---');
  console.log(
    `Create a GitHub OAuth App with callback: https://${workerName}.<your-subdomain>.workers.dev/auth/github/callback`,
  );
  const githubClientId = await questionSecret('GitHub Client ID');
  const githubClientSecret = await questionSecret('GitHub Client Secret');
  const allowedUserId = await questionSecret('Your GitHub numeric user ID');

  await setSecrets({
    DATABASE_URL: databaseUrl,
    ENCRYPTION_KEY: encryptionKey,
    SEARCH_HMAC_KEY: searchHmacKey,
    JWT_SECRET: jwtSecret,
    GITHUB_CLIENT_ID: githubClientId,
    GITHUB_CLIENT_SECRET: githubClientSecret,
    ALLOWED_GITHUB_USER_ID: allowedUserId,
  });

  log('\n--- Deploying Worker ---');
  run('npm run deploy');

  log('\n--- Applying database migrations ---');
  run('npm run db:migrate');

  console.log('\n✅ Setup complete.');
  console.log(`Worker: https://${workerName}.<your-subdomain>.workers.dev`);
  console.log(`Web panel: https://${workerName}.<your-subdomain>.workers.dev/web`);
  console.log(`MCP endpoint: https://${workerName}.<your-subdomain>.workers.dev/mcp`);
  console.log('\nNext steps:');
  console.log('1. Sign in to the web panel with GitHub.');
  console.log('2. Create an agent/client and generate a token.');
  console.log('3. Configure your MCP client (ChatGPT, Claude, etc.).');

  process.exit(0);
}

main().catch((err) => {
  console.error('\n❌ Setup failed:', err.message);
  process.exit(1);
});
