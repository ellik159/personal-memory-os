#!/usr/bin/env node
// Generates cryptographic secrets for Personal Memory OS.
// Run locally: node scripts/generate-secrets.js
// Save the output in your password manager (Bitwarden) and NEVER commit it to the repo.

function generateBase64Url(length = 32) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

console.log('# Secrets generated on ' + new Date().toISOString());
console.log('# Save them in your password manager now.');
console.log('');
console.log('ENCRYPTION_KEY=' + generateBase64Url(32));
console.log('SEARCH_HMAC_KEY=' + generateBase64Url(32));
console.log('JWT_SECRET=' + generateBase64Url(32));
