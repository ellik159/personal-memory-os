import { Hono } from 'hono';
import { AppEnv } from './types';

const HTML = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Personal Memory OS</title>
  <style>
    :root { --bg: #0f172a; --panel: #1e293b; --text: #e2e8f0; --muted: #94a3b8; --accent: #38bdf8; --danger: #f87171; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--text); line-height: 1.5; }
    header { padding: 1rem 2rem; background: var(--panel); display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #334155; }
    header h1 { margin: 0; font-size: 1.25rem; }
    main { max-width: 1200px; margin: 0 auto; padding: 1.5rem; }
    .card { background: var(--panel); border-radius: 0.75rem; padding: 1rem; margin-bottom: 1rem; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 1rem; }
    label { display: block; font-size: 0.875rem; color: var(--muted); margin: 0.5rem 0 0.25rem; }
    input, select, textarea { width: 100%; padding: 0.5rem; border-radius: 0.375rem; border: 1px solid #334155; background: #0f172a; color: var(--text); }
    textarea { min-height: 120px; font-family: monospace; }
    button { padding: 0.5rem 1rem; border-radius: 0.375rem; border: none; background: var(--accent); color: #0f172a; cursor: pointer; font-weight: 600; }
    button.secondary { background: #334155; color: var(--text); }
    button.danger { background: var(--danger); color: white; }
    .row { display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap; }
    .memory-item { border: 1px solid #334155; border-radius: 0.5rem; padding: 0.75rem; margin-bottom: 0.5rem; cursor: pointer; }
    .memory-item:hover { border-color: var(--accent); }
    .tag { display: inline-block; background: #334155; padding: 0.125rem 0.5rem; border-radius: 999px; font-size: 0.75rem; margin-right: 0.25rem; }
    .sensitivity-low { color: #4ade80; }
    .sensitivity-medium { color: #facc15; }
    .sensitivity-high { color: #fb923c; }
    .sensitivity-critical { color: #f87171; }
    .hidden { display: none; }
    .error { color: var(--danger); }
    nav { display: flex; gap: 1rem; }
    nav a { color: var(--accent); text-decoration: none; cursor: pointer; }
    pre { background: #0f172a; padding: 0.75rem; border-radius: 0.375rem; overflow: auto; font-size: 0.875rem; }
  </style>
</head>
<body>
  <header>
    <h1>Personal Memory OS</h1>
    <nav>
      <a onclick="showSection('memories')">Memorias</a>
      <a onclick="showSection('clients')">Agentes</a>
      <a onclick="showSection('audit')">Auditoría</a>
      <a onclick="showSection('docs')">Conexión</a>
      <a href="/auth/github/login">Iniciar sesión</a>
      <a onclick="logout()">Cerrar sesión</a>
    </nav>
  </header>
  <main>
    <div id="loginPrompt" class="card">
      <p>No has iniciado sesión. <a href="/auth/github/login">Inicia sesión con GitHub</a> para gestionar tu memoria.</p>
    </div>

    <section id="memories" class="hidden">
      <div class="card">
        <h2>Buscar</h2>
        <div class="grid">
          <div><label>Namespace</label><input id="searchNamespace" placeholder="personal"></div>
          <div><label>Categoría</label><input id="searchCategory" placeholder="career"></div>
          <div><label>Subcategoría</label><input id="searchSubcategory" placeholder=""></div>
          <div><label>Key</label><input id="searchKey" placeholder=""></div>
          <div><label>Sensibilidad</label>
            <select id="searchSensitivity"><option value="">Cualquiera</option><option>low</option><option>medium</option><option>high</option><option>critical</option></select>
          </div>
          <div><label>Estado</label>
            <select id="searchStatus"><option value="">Cualquiera</option><option>active</option><option>archived</option><option>forgotten</option></select>
          </div>
        </div>
        <div class="row" style="margin-top:0.75rem">
          <button onclick="loadMemories()">Buscar</button>
          <button class="secondary" onclick="openEditor()">Nueva memoria</button>
        </div>
      </div>
      <div id="memoryList" class="card"></div>
    </section>

    <section id="editor" class="hidden">
      <div class="card">
        <h2 id="editorTitle">Nueva memoria</h2>
        <input type="hidden" id="editId">
        <div class="grid">
          <div><label>Namespace *</label><input id="editNamespace" value="personal"></div>
          <div><label>Categoría *</label><input id="editCategory" value="preferences"></div>
          <div><label>Subcategoría *</label><input id="editSubcategory" value="general"></div>
          <div><label>Key lógica *</label><input id="editLogicalKey" placeholder="favorite-color"></div>
          <div><label>Título *</label><input id="editTitle" placeholder="Color favorito"></div>
          <div><label>Fuente</label><input id="editSource" placeholder="user"></div>
          <div><label>Sensibilidad</label>
            <select id="editSensitivity"><option value="low">low</option><option value="medium" selected>medium</option><option value="high">high</option><option value="critical">critical</option></select>
          </div>
          <div><label>Confianza (0-1)</label><input id="editConfidence" type="number" min="0" max="1" step="0.1" value="1"></div>
          <div><label>Válido hasta</label><input id="editValidUntil" type="datetime-local"></div>
        </div>
        <label>Etiquetas (separadas por coma)</label>
        <input id="editTags" placeholder="preferencia, color">
        <label>Contenido (texto o JSON) *</label>
        <textarea id="editContent" placeholder='{"hex":"#3b82f6"}'></textarea>
        <div class="row" style="margin-top:0.75rem">
          <button onclick="saveMemory()">Guardar</button>
          <button class="secondary" onclick="showSection('memories')">Cancelar</button>
          <button class="danger" id="btnDelete" onclick="deleteMemory()">Eliminar</button>
        </div>
        <p id="editorError" class="error"></p>
      </div>
    </section>

    <section id="detail" class="hidden">
      <div class="card">
        <h2>Detalle</h2>
        <pre id="detailJson"></pre>
        <div class="row">
          <button onclick="editCurrent()">Editar</button>
          <button class="secondary" onclick="loadVersions()">Historial</button>
          <button class="secondary" onclick="showSection('memories')">Volver</button>
        </div>
        <div id="versionList"></div>
      </div>
    </section>

    <section id="clients" class="hidden">
      <div class="card">
        <h2>Agentes autorizados</h2>
        <div class="grid">
          <div><label>Nombre *</label><input id="clientName" placeholder="Claude Desktop"></div>
          <div><label>Descripción</label><input id="clientDescription" placeholder="Cliente personal"></div>
          <div><label>Scopes (comma)</label><input id="clientScopes" value="memory:read,memory:write"></div>
          <div><label>Max sensibilidad</label>
            <select id="clientMaxSensitivity"><option value="low">low</option><option value="medium" selected>medium</option><option value="high">high</option><option value="critical">critical</option></select>
          </div>
          <div><label>Redirect URIs (comma, para OAuth)</label><input id="clientRedirectUris" placeholder="https://chatgpt.com/auth/callback"></div>
        </div>
        <button onclick="createClient()" style="margin-top:0.75rem">Crear cliente</button>
      </div>
      <div id="clientList" class="card"></div>
    </section>

    <section id="audit" class="hidden">
      <div class="card">
        <h2>Auditoría</h2>
        <button onclick="loadAudit()">Recargar</button>
        <pre id="auditList"></pre>
      </div>
    </section>

    <section id="docs" class="hidden">
      <div class="card">
        <h2>Conectar clientes MCP</h2>
        <p>Endpoint MCP remoto:</p>
        <pre id="mcpUrl"></pre>
        <p>Requiere un token JWT en el header <code>Authorization: Bearer &lt;token&gt;</code>. Genera un cliente en la pestaña Agentes y usa su token.</p>
        <p>Configuración ChatGPT / Claude web: usa el conector personalizado con la URL de arriba.</p>
        <p>Claude Code / Codex / clientes locales: configura un servidor MCP remoto apuntando a la misma URL.</p>
      </div>
    </section>
  </main>

  <script>
    let currentMemory = null;
    let token = localStorage.getItem('pmos_token') || '';

    function api(path, opts = {}) {
      return fetch(path, { ...opts, headers: { ...opts.headers, 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' } });
    }

    function showSection(id) {
      document.querySelectorAll('section').forEach(s => s.classList.add('hidden'));
      document.getElementById(id).classList.remove('hidden');
      if (id === 'memories') loadMemories();
      if (id === 'clients') loadClients();
      if (id === 'audit') loadAudit();
    }

    async function checkAuth() {
      const res = await api('/api/v1/me');
      if (res.ok) {
        document.getElementById('loginPrompt').classList.add('hidden');
        document.getElementById('mcpUrl').textContent = location.origin + '/mcp';
        showSection('memories');
      } else {
        document.getElementById('loginPrompt').classList.remove('hidden');
      }
    }

    function logout() {
      localStorage.removeItem('pmos_token');
      token = '';
      fetch('/auth/logout', { method: 'POST' }).then(() => location.reload());
    }

    async function loadMemories() {
      const params = new URLSearchParams();
      ['Namespace','Category','Subcategory','Key'].forEach(k => {
        const v = document.getElementById('search' + k).value;
        if (v) params.set(k.toLowerCase().replace('namespace','namespace').replace('key','logicalKey'), v);
      });
      const s = document.getElementById('searchSensitivity').value; if (s) params.set('sensitivityLevel', s);
      const st = document.getElementById('searchStatus').value; if (st) params.set('status', st);
      const res = await api('/api/v1/memories?' + params.toString());
      const data = await res.json();
      const list = document.getElementById('memoryList');
      list.innerHTML = (data.items || []).map(m => \`
        <div class="memory-item" onclick='showDetail(\${JSON.stringify(m).replace(/'/g,"&#39;")})'>
          <div class="row"><strong>\${m.title}</strong><span class="sensitivity-\${m.sensitivityLevel}">\${m.sensitivityLevel}</span></div>
          <div>\${m.namespace} / \${m.category} / \${m.subcategory} / \${m.logicalKey}</div>
          <div>\${(m.tags || []).map(t => '<span class="tag">'+t+'</span>').join('')}</div>
        </div>
      \`).join('') || '<p>No hay resultados</p>';
    }

    function showDetail(memory) {
      currentMemory = memory;
      document.getElementById('detailJson').textContent = JSON.stringify(memory, null, 2);
      showSection('detail');
    }

    function openEditor() {
      currentMemory = null;
      document.getElementById('editorTitle').textContent = 'Nueva memoria';
      document.getElementById('editId').value = '';
      document.getElementById('btnDelete').classList.add('hidden');
      ['Namespace','Category','Subcategory','LogicalKey','Title','Source','Tags','Content'].forEach(k => document.getElementById('edit' + k).value = '');
      showSection('editor');
    }

    function editCurrent() {
      if (!currentMemory) return;
      document.getElementById('editorTitle').textContent = 'Editar memoria';
      document.getElementById('editId').value = currentMemory.id;
      document.getElementById('editNamespace').value = currentMemory.namespace;
      document.getElementById('editCategory').value = currentMemory.category;
      document.getElementById('editSubcategory').value = currentMemory.subcategory;
      document.getElementById('editLogicalKey').value = currentMemory.logicalKey;
      document.getElementById('editTitle').value = currentMemory.title;
      document.getElementById('editSource').value = currentMemory.source || '';
      document.getElementById('editSensitivity').value = currentMemory.sensitivityLevel;
      document.getElementById('editConfidence').value = currentMemory.confidenceLevel;
      document.getElementById('editTags').value = (currentMemory.tags || []).join(', ');
      document.getElementById('editContent').value = typeof currentMemory.content === 'string' ? currentMemory.content : JSON.stringify(currentMemory.content, null, 2);
      document.getElementById('btnDelete').classList.remove('hidden');
      showSection('editor');
    }

    async function saveMemory() {
      const id = document.getElementById('editId').value;
      let content = document.getElementById('editContent').value;
      try { content = JSON.parse(content); } catch {}
      const body = {
        namespace: document.getElementById('editNamespace').value,
        category: document.getElementById('editCategory').value,
        subcategory: document.getElementById('editSubcategory').value,
        logicalKey: document.getElementById('editLogicalKey').value,
        title: document.getElementById('editTitle').value,
        source: document.getElementById('editSource').value,
        sensitivityLevel: document.getElementById('editSensitivity').value,
        confidenceLevel: parseFloat(document.getElementById('editConfidence').value),
        tags: document.getElementById('editTags').value.split(',').map(t => t.trim()).filter(Boolean),
        content,
      };
      const url = id ? '/api/v1/memories/' + id : '/api/v1/memories';
      const method = id ? 'PATCH' : 'POST';
      const res = await api(url, { method, body: JSON.stringify(body) });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        document.getElementById('editorError').textContent = err.error || 'Error al guardar';
        return;
      }
      document.getElementById('editorError').textContent = '';
      showSection('memories');
      loadMemories();
    }

    async function deleteMemory() {
      const id = document.getElementById('editId').value;
      if (!id || !confirm('¿Marcar como olvidada?')) return;
      await api('/api/v1/memories/' + id, { method: 'DELETE' });
      showSection('memories');
      loadMemories();
    }

    async function loadVersions() {
      if (!currentMemory) return;
      const res = await api('/api/v1/memories/' + currentMemory.id + '/versions');
      const data = await res.json();
      document.getElementById('versionList').innerHTML = '<h3>Historial de versiones</h3><pre>' + JSON.stringify(data.versions, null, 2) + '</pre>';
    }

    async function loadClients() {
      const res = await api('/api/v1/clients');
      const data = await res.json();
      const list = document.getElementById('clientList');
      list.innerHTML = '';
      if (!data.clients || data.clients.length === 0) {
        list.innerHTML = '<p>No hay clientes</p>';
        return;
      }
      const active = data.clients.filter((c) => !c.revokedAt);
      const revoked = data.clients.filter((c) => c.revokedAt);

      function renderClient(c, actions) {
        const div = document.createElement('div');
        div.className = 'memory-item';
        div.innerHTML = '<strong>' + escapeHtml(c.name) + '</strong> — ' + c.scopes.join(', ') + ' — max ' + c.maxSensitivity + '<br><div style="font-size:0.8rem;color:var(--muted)">' + c.id + '</div>';
        if (actions) {
          const tokenBtn = document.createElement('button');
          tokenBtn.textContent = 'Token';
          tokenBtn.onclick = () => generateClientToken(c.id);
          div.appendChild(tokenBtn);
          const revokeBtn = document.createElement('button');
          revokeBtn.className = 'danger';
          revokeBtn.textContent = 'Revocar';
          revokeBtn.onclick = () => revokeClient(c.id);
          div.appendChild(revokeBtn);

          const oauthDiv = document.createElement('div');
          oauthDiv.style.marginTop = '0.5rem';
          oauthDiv.innerHTML = '<label style="font-size:0.75rem;color:var(--muted)">Redirect URIs (OAuth)</label>' +
            '<input id="redirect-' + c.id + '" value="' + escapeHtml((c.redirectUris || []).join(', ')) + '" placeholder="https://chatgpt.com/auth/callback">';
          const saveBtn = document.createElement('button');
          saveBtn.textContent = 'Guardar URIs';
          saveBtn.onclick = () => updateClientOAuth(c.id);
          oauthDiv.appendChild(saveBtn);
          const secretBtn = document.createElement('button');
          secretBtn.textContent = 'Generar secret';
          secretBtn.onclick = () => generateClientSecret(c.id);
          oauthDiv.appendChild(secretBtn);
          div.appendChild(oauthDiv);

          const pre = document.createElement('pre');
          pre.id = 'token-' + c.id;
          pre.style.display = 'none';
          pre.style.wordBreak = 'break-all';
          pre.style.fontSize = '0.75rem';
          pre.style.background = '#0f172a';
          pre.style.color = '#e2e8f0';
          pre.style.padding = '0.5rem';
          pre.style.borderRadius = '0.375rem';
          pre.style.marginTop = '0.5rem';
          div.appendChild(pre);
        } else {
          const span = document.createElement('span');
          span.className = 'tag';
          span.textContent = 'REVOKED';
          div.appendChild(span);
        }
        return div;
      }

      for (const c of active) {
        list.appendChild(renderClient(c, true));
      }
      if (revoked.length > 0) {
        const sep = document.createElement('h3');
        sep.textContent = 'Revocados';
        sep.style.marginTop = '1.5rem';
        sep.style.color = 'var(--muted)';
        list.appendChild(sep);
        for (const c of revoked) {
          list.appendChild(renderClient(c, false));
        }
      }
    }

    function escapeHtml(text) {
      const div = document.createElement('div');
      div.textContent = text;
      return div.innerHTML;
    }

    async function generateClientToken(id) {
      const res = await api('/api/v1/clients/' + id + '/token', { method: 'POST' });
      const data = await res.json();
      const el = document.getElementById('token-' + id);
      if (data.token) {
        el.textContent = data.token;
        el.style.display = 'block';
      } else {
        el.textContent = 'Error: ' + (data.error || 'desconocido');
        el.style.display = 'block';
      }
    }

    async function createClient() {
      const body = {
        name: document.getElementById('clientName').value,
        description: document.getElementById('clientDescription').value,
        scopes: document.getElementById('clientScopes').value.split(',').map(s => s.trim()).filter(Boolean),
        maxSensitivity: document.getElementById('clientMaxSensitivity').value,
        redirectUris: document.getElementById('clientRedirectUris').value.split(',').map(s => s.trim()).filter(Boolean),
      };
      await api('/api/v1/clients', { method: 'POST', body: JSON.stringify(body) });
      loadClients();
    }

    async function updateClientOAuth(id) {
      const uris = document.getElementById('redirect-' + id).value.split(',').map(s => s.trim()).filter(Boolean);
      const res = await api('/api/v1/clients/' + id + '/oauth', { method: 'PATCH', body: JSON.stringify({ redirectUris: uris }) });
      if (!res.ok) { alert('Error guardando URIs'); return; }
      loadClients();
    }

    async function generateClientSecret(id) {
      const res = await api('/api/v1/clients/' + id + '/secret', { method: 'POST' });
      const data = await res.json();
      const el = document.getElementById('token-' + id);
      if (data.clientSecret) {
        el.textContent = 'Client ID: ' + data.clientId + '\\nClient Secret: ' + data.clientSecret;
      } else {
        el.textContent = 'Error: ' + (data.error || 'desconocido');
      }
      el.style.display = 'block';
    }

    async function revokeClient(id) {
      if (!confirm('¿Revocar acceso?')) return;
      await api('/api/v1/clients/' + id + '/revoke', { method: 'POST' });
      loadClients();
    }

    async function loadAudit() {
      const res = await api('/api/v1/audit');
      const data = await res.json();
      document.getElementById('auditList').textContent = JSON.stringify(data.logs, null, 2);
    }

    checkAuth();
  </script>
</body>
</html>`;

export function createWebApp(): Hono<{ Bindings: AppEnv }> {
  const app = new Hono<{ Bindings: AppEnv }>();

  app.get('/', (c) => c.redirect('/web'));
  app.get('/web', (c) => c.html(HTML));
  app.get('/web/index.html', (c) => c.html(HTML));

  return app;
}
