#!/usr/bin/env node
// Genera secrets criptográficos para Personal Memory OS.
// Ejecuta en local: node scripts/generate-secrets.js
// Guarda la salida en tu gestor de contraseñas (Bitwarden) y NUNCA la subas al repo.

function generateBase64Url(length = 32) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

console.log('# Secrets generados el ' + new Date().toISOString());
console.log('# Guárdalos en Bitwarden ahora.');
console.log('');
console.log('ENCRYPTION_KEY=' + generateBase64Url(32));
console.log('SEARCH_HMAC_KEY=' + generateBase64Url(32));
console.log('JWT_SECRET=' + generateBase64Url(32));
