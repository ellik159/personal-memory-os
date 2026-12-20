import { Hono } from 'hono';
import { AppEnv } from './types';

const HTML = `<!DOCTYPE html>
<html lang="en">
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
      <a onclick="showSection('memories')">Memories</a>
      <a onclick="showSection('clients')">Agents</a>
      <a onclick="showSection('audit')">Audit</a>
      <a onclick="showSection('docs')">Connect</a>
      <a href="/auth/github/login">Sign in</a>
      <a onclick="logout()">Sign out</a>
    </nav>
  </header>
  <main>
    <div id="loginPrompt" class="card">
      <p>You are not signed in. <a href="/auth/github/login">Sign in with GitHub</a> to manage your memory.</p>
    </div>

    <section id="memories" class="hidden">
      <div class="card">
        <h2>Search</h2>
        <div class="grid">
          <div><label>Namespace</label><input id="searchNamespace" placeholder="personal"></div>
          <div><label>Category</label><input id="searchCategory" placeholder="career"></div>
          <div><label>Subcategory</label><input id="searchSubcategory" placeholder=""></div>
          <div><label>Key</label><input id="searchKey" placeholder=""></div>
          <div><label>Sensitivity</label>
            <select id="searchSensitivity"><option value="">Any</option><option>low</option><option>medium</option><option>high</option><option>critical</option></select>
          </div>
          <div><label>Status</label>
            <select id="searchStatus"><option value="">Any</option><option>active</option><option>archived</option><option>forgotten</option></select>
          </div>
        </div>
        <div class="row" style="margin-top:0.75rem">
          <button onclick="loadMemories()">Search</button>
          <button class="secondary" onclick="openEditor()">New memory</button>
        </div>
      </div>
      <div id="memoryList" class="card"></div>
    </section>

    <section id="editor" class="hidden">
      <div class="card">
        <h2 id="editorTitle">New memory</h2>
        <input type="hidden" id="editId">
        <div class="grid">
          <div><label>Namespace *</label><input id="editNamespace" value="personal"></div>
          <div><label>Category *</label><input id="editCategory" value="preferences"></div>
          <div><label>Subcategory *</label><input id="editSubcategory" value="general"></div>
          <div><label>Logical key *</label><input id="editLogicalKey" placeholder="favorite-color"></div>
          <div><label>Title *</label><input id="editTitle" placeholder="Favorite color"></div>
          <div><label>Source</label><input id="editSource" placeholder="user"></div>
          <div><label>Sensitivity</label>
            <select id="editSensitivity"><option value="low">low</option><option value="medium" selected>medium</option><option value="high">high</option><option value="critical">critical</option></select>
          </div>
          <div><label>Confidence (0-1)</label><input id="editConfidence" type="number" min="0" max="1" step="0.1" value="1"></div>
          <div><label>Valid until</label><input id="editValidUntil" type="datetime-local"></div>
        </div>
        <label>Tags (comma separated)</label>
        <input id="editTags" placeholder="preference, color">
        <label>Content (text or JSON) *</label>
        <textarea id="editContent" placeholder='{"hex":"#3b82f6"}'></textarea>
        <div class="row" style="margin-top:0.75rem">
          <button onclick="saveMemory()">Save</button>
          <button class="secondary" onclick="showSection('memories')">Cancel</button>
          <button class="danger" id="btnDelete" onclick="deleteMemory()">Delete</button>
        </div>
        <p id="editorError" class="error"></p>
      </div>
    </section>

    <section id="detail" class="hidden">
      <div class="card">
        <h2>Detail</h2>
        <pre id="detailJson"></pre>
        <div class="row">
          <button onclick="editCurrent()">Edit</button>
          <button class="secondary" onclick="loadVersions()">History</button>
          <button class="secondary" onclick="showSection('memories')">Back</button>
        </div>
        <div id="versionList"></div>
      </div>
    </section>

    <section id="clients" class="hidden">
      <div class="card">
        <h2>Authorized agents</h2>
        <div class="grid">
          <div><label>Name *</label><input id="clientName" placeholder="Claude Desktop"></div>
          <div><label>Description</label><input id="clientDescription" placeholder="Personal client"></div>
          <div><label>Scopes (comma)</label><input id="clientScopes" value="memory:read,memory:write"></div>
          <div><label>Max sensitivity</label>
            <select id="clientMaxSensitivity"><option value="low">low</option><option value="medium" selected>medium</option><option value="high">high</option><option value="critical">critical</option></select>
          </div>
          <div><label>Redirect URIs (comma, for OAuth)</label><input id="clientRedirectUris" placeholder="https://chatgpt.com/auth/callback"></div>
        </div>
        <button onclick="createClient()" style="margin-top:0.75rem">Create client</button>
      </div>
      <div id="clientList" class="card"></div>
    </section>

    <section id="audit" class="hidden">
      <div class="card">
        <h2>Audit</h2>
        <p>Audit logs are automatically purged after the configured retention period.</p>
        <div class="row">
          <button onclick="loadAudit()">Reload</button>
          <button class="danger" onclick="purgeAudit()">Purge old logs</button>
        </div>
        <p id="auditPurgeResult" class="error"></p>
        <pre id="auditList"></pre>
      </div>
    </section>

    <section id="docs" class="hidden">
      <div class="card">
        <h2>Connect MCP clients</h2>
        <p>Remote MCP endpoint:</p>
        <pre id="mcpUrl"></pre>
        <p>Requires a JWT token in the <code>Authorization: Bearer &lt;token&gt;</code> header. Create a client in the Agents tab and use its token.</p>
        <p>ChatGPT / Claude web configuration: use the custom connector with the URL above.</p>
        <p>Claude Code / Codex / local clients: configure a remote MCP server pointing to the same URL.</p>
      </div>
    </section>
  </main>

  <script>
    let currentMemory = null;
    let token = localStorage.getItem('pmos_token') || '';
    const memoryCache = {};

    function api(path, opts = {}) {
      const headers = { ...opts.headers, 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = 'Bearer ' + token;
      return fetch(path, { ...opts, credentials: 'same-origin', headers });
    }

    function showSection(id) {
      document.querySelectorAll('section').forEach(s => s.classList.add('hidden'));
      document.getElementById(id).classList.remove('hidden');
      if (id === 'memories') loadMemories();
      if (id === 'clients') loadClients();
      if (id === 'audit') loadAudit();
    }

    function consumeSessionToken() {
      try {
        const params = new URLSearchParams(location.search);
        const session = params.get('session');
        if (session) {
          localStorage.setItem('pmos_token', session);
          token = session;
          params.delete('session');
          const newUrl = location.pathname + (params.toString() ? '?' + params.toString() : '') + location.hash;
          history.replaceState(null, '', newUrl);
        }
      } catch (e) {
        console.error('Failed to consume session token', e);
      }
    }

    async function checkAuth() {
      const loginPrompt = document.getElementById('loginPrompt');
      try {
        const res = await api('/api/v1/me');
        if (res.ok) {
          loginPrompt.classList.add('hidden');
          document.getElementById('mcpUrl').textContent = location.origin + '/mcp';
          showSection('memories');
          return;
        }
        if (res.status === 401 || res.status === 403) {
          localStorage.removeItem('pmos_token');
          token = '';
        }
        loginPrompt.classList.remove('hidden');
        const p = loginPrompt.querySelector('p');
        if (p) {
          p.textContent = 'You are not signed in. ' + (res.status === 401 ? 'Session expired. ' : '') + 'Sign in with GitHub to manage your memory.';
        }
      } catch (e) {
        console.error('Auth check failed', e);
        loginPrompt.classList.remove('hidden');
        const p = loginPrompt.querySelector('p');
        if (p) p.textContent = 'Network error. Please reload and try again.';
      }
    }

    function logout() {
      localStorage.removeItem('pmos_token');
      token = '';
      fetch('/auth/logout', { method: 'POST' }).then(() => location.reload());
    }

    async function loadMemories() {
      const list = document.getElementById('memoryList');
      try {
        const params = new URLSearchParams();
        ['Namespace','Category','Subcategory','Key'].forEach(k => {
          const v = document.getElementById('search' + k).value;
          if (v) params.set(k.toLowerCase().replace('namespace','namespace').replace('key','logicalKey'), v);
        });
        const s = document.getElementById('searchSensitivity').value; if (s) params.set('sensitivityLevel', s);
        const st = document.getElementById('searchStatus').value; if (st) params.set('status', st);
        const res = await api('/api/v1/memories?' + params.toString());
        const data = await res.json();
        if (!res.ok) {
          list.innerHTML = '<p class="error">' + escapeHtml(data.error || 'Error loading memories') + '</p>';
          return;
        }
        const items = data.items || [];
        for (const m of items) memoryCache[m.id] = m;
        list.innerHTML = '';
        if (items.length === 0) {
          list.innerHTML = '<p>No results</p>';
          return;
        }
        for (const m of items) {
          const div = document.createElement('div');
          div.className = 'memory-item';
          div.addEventListener('click', () => showDetailId(m.id));

          const row = document.createElement('div');
          row.className = 'row';
          const title = document.createElement('strong');
          title.textContent = m.title;
          row.appendChild(title);
          const sens = document.createElement('span');
          sens.className = 'sensitivity-' + (m.sensitivityLevel || 'medium');
          sens.textContent = m.sensitivityLevel || 'medium';
          row.appendChild(sens);
          div.appendChild(row);

          const meta = document.createElement('div');
          meta.textContent = [m.namespace, m.category, m.subcategory, m.logicalKey].map(x => x || '').join(' / ');
          div.appendChild(meta);

          const tags = document.createElement('div');
          for (const t of m.tags || []) {
            const span = document.createElement('span');
            span.className = 'tag';
            span.textContent = t;
            tags.appendChild(span);
          }
          div.appendChild(tags);

          list.appendChild(div);
        }
      } catch (e) {
        console.error('loadMemories failed', e);
        list.innerHTML = '<p class="error">Network error loading memories</p>';
      }
    }

    function showDetailId(id) {
      const memory = memoryCache[id];
      if (!memory) return;
      showDetail(memory);
    }

    function showDetail(memory) {
      currentMemory = memory;
      document.getElementById('detailJson').textContent = JSON.stringify(memory, null, 2);
      showSection('detail');
    }

    function openEditor() {
      currentMemory = null;
      document.getElementById('editorTitle').textContent = 'New memory';
      document.getElementById('editId').value = '';
      document.getElementById('btnDelete').classList.add('hidden');
      ['Namespace','Category','Subcategory','LogicalKey','Title','Source','Tags','Content'].forEach(k => document.getElementById('edit' + k).value = '');
      showSection('editor');
    }

    function editCurrent() {
      if (!currentMemory) return;
      document.getElementById('editorTitle').textContent = 'Edit memory';
      document.getElementById('editId').value = currentMemory.id || '';
      document.getElementById('editNamespace').value = currentMemory.namespace || '';
      document.getElementById('editCategory').value = currentMemory.category || '';
      document.getElementById('editSubcategory').value = currentMemory.subcategory || '';
      document.getElementById('editLogicalKey').value = currentMemory.logicalKey || '';
      document.getElementById('editTitle').value = currentMemory.title || '';
      document.getElementById('editSource').value = currentMemory.source || '';
      document.getElementById('editSensitivity').value = currentMemory.sensitivityLevel || 'medium';
      document.getElementById('editConfidence').value = currentMemory.confidenceLevel == null ? 1 : currentMemory.confidenceLevel;
      document.getElementById('editTags').value = (currentMemory.tags || []).join(', ');
      document.getElementById('editContent').value = typeof currentMemory.content === 'string' ? currentMemory.content : JSON.stringify(currentMemory.content, null, 2);
      document.getElementById('btnDelete').classList.remove('hidden');
      showSection('editor');
    }

    async function saveMemory() {
      const id = document.getElementById('editId').value;
      const title = document.getElementById('editTitle').value.trim();
      const namespace = document.getElementById('editNamespace').value.trim();
      const category = document.getElementById('editCategory').value.trim();
      const subcategory = document.getElementById('editSubcategory').value.trim();
      const logicalKey = document.getElementById('editLogicalKey').value.trim();
      const contentRaw = document.getElementById('editContent').value;
      if (!namespace || !category || !subcategory || !logicalKey || !title || !contentRaw) {
        document.getElementById('editorError').textContent = 'Please fill all required fields';
        return;
      }
      let content = contentRaw;
      try { content = JSON.parse(contentRaw); } catch {}
      const body = {
        namespace,
        category,
        subcategory,
        logicalKey,
        title,
        source: document.getElementById('editSource').value.trim(),
        sensitivityLevel: document.getElementById('editSensitivity').value,
        confidenceLevel: parseFloat(document.getElementById('editConfidence').value),
        tags: document.getElementById('editTags').value.split(',').map(t => t.trim()).filter(Boolean),
        content,
      };
      const url = id ? '/api/v1/memories/' + id : '/api/v1/memories';
      const method = id ? 'PATCH' : 'POST';
      try {
        const res = await api(url, { method, body: JSON.stringify(body) });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          document.getElementById('editorError').textContent = err.error || 'Error saving';
          return;
        }
        document.getElementById('editorError').textContent = '';
        showSection('memories');
        loadMemories();
      } catch (e) {
        console.error('saveMemory failed', e);
        document.getElementById('editorError').textContent = 'Network error saving memory';
      }
    }

    async function deleteMemory() {
      const id = document.getElementById('editId').value;
      if (!id || !confirm('Mark as forgotten?')) return;
      try {
        const res = await api('/api/v1/memories/' + id, { method: 'DELETE' });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          alert('Error deleting memory: ' + (err.error || res.status));
          return;
        }
        showSection('memories');
        loadMemories();
      } catch (e) {
        console.error('deleteMemory failed', e);
        alert('Network error deleting memory');
      }
    }

    async function loadVersions() {
      if (!currentMemory) return;
      const container = document.getElementById('versionList');
      try {
        const res = await api('/api/v1/memories/' + currentMemory.id + '/versions');
        const data = await res.json();
        container.innerHTML = '';
        const heading = document.createElement('h3');
        heading.textContent = 'Version history';
        container.appendChild(heading);
        const pre = document.createElement('pre');
        pre.textContent = JSON.stringify(data.versions, null, 2);
        container.appendChild(pre);
      } catch (e) {
        console.error('loadVersions failed', e);
        container.innerHTML = '<p class="error">Network error loading versions</p>';
      }
    }

    async function loadClients() {
      const list = document.getElementById('clientList');
      try {
        const res = await api('/api/v1/clients');
        const data = await res.json();
        list.innerHTML = '';
        if (!res.ok) {
          list.innerHTML = '<p class="error">' + escapeHtml(data.error || 'Error loading clients') + '</p>';
          return;
        }
        if (!data.clients || data.clients.length === 0) {
          list.innerHTML = '<p>No clients</p>';
          return;
        }
        const active = data.clients.filter((c) => !c.revokedAt);
        const revoked = data.clients.filter((c) => c.revokedAt);

        function renderClient(c, actions) {
          const div = document.createElement('div');
          div.className = 'memory-item';
          div.innerHTML = '<strong>' + escapeHtml(c.name) + '</strong> — ' + escapeHtml((c.scopes || []).join(', ')) + ' — max ' + escapeHtml(c.maxSensitivity) + '<br><div style="font-size:0.8rem;color:var(--muted)">' + escapeHtml(c.id) + '</div>';
          if (actions) {
            const tokenBtn = document.createElement('button');
            tokenBtn.textContent = 'Token';
            tokenBtn.onclick = () => generateClientToken(c.id);
            div.appendChild(tokenBtn);
            const revokeBtn = document.createElement('button');
            revokeBtn.className = 'danger';
            revokeBtn.textContent = 'Revoke';
            revokeBtn.onclick = () => revokeClient(c.id);
            div.appendChild(revokeBtn);

            const oauthDiv = document.createElement('div');
            oauthDiv.style.marginTop = '0.5rem';
            oauthDiv.innerHTML = '<label style="font-size:0.75rem;color:var(--muted)">Redirect URIs (OAuth)</label>' +
              '<input id="redirect-' + escapeHtml(c.id) + '" value="' + escapeHtml((c.redirectUris || []).join(', ')) + '" placeholder="https://chatgpt.com/auth/callback">';
            const saveBtn = document.createElement('button');
            saveBtn.textContent = 'Save URIs';
            saveBtn.onclick = () => updateClientOAuth(c.id);
            oauthDiv.appendChild(saveBtn);
            const secretBtn = document.createElement('button');
            secretBtn.textContent = 'Generate secret';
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
          sep.textContent = 'Revoked';
          sep.style.marginTop = '1.5rem';
          sep.style.color = 'var(--muted)';
          list.appendChild(sep);
          for (const c of revoked) {
            list.appendChild(renderClient(c, false));
          }
        }
      } catch (e) {
        console.error('loadClients failed', e);
        list.innerHTML = '<p class="error">Network error loading clients</p>';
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
        el.textContent = 'Error: ' + (data.error || 'unknown');
        el.style.display = 'block';
      }
    }

    async function createClient() {
      const name = document.getElementById('clientName').value.trim();
      const scopes = document.getElementById('clientScopes').value.split(',').map(s => s.trim()).filter(Boolean);
      if (!name) { alert('Client name is required'); return; }
      if (scopes.length === 0) { alert('At least one scope is required'); return; }
      const body = {
        name,
        description: document.getElementById('clientDescription').value,
        scopes,
        maxSensitivity: document.getElementById('clientMaxSensitivity').value,
        redirectUris: document.getElementById('clientRedirectUris').value.split(',').map(s => s.trim()).filter(Boolean),
      };
      const res = await api('/api/v1/clients', { method: 'POST', body: JSON.stringify(body) });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        alert('Error creating client: ' + (data.error || res.status));
        return;
      }
      document.getElementById('clientName').value = '';
      document.getElementById('clientDescription').value = '';
      document.getElementById('clientRedirectUris').value = '';
      loadClients();
    }

    async function updateClientOAuth(id) {
      const input = document.getElementById('redirect-' + id);
      if (!input) return;
      const uris = input.value.split(',').map(s => s.trim()).filter(Boolean);
      const res = await api('/api/v1/clients/' + id + '/oauth', { method: 'PATCH', body: JSON.stringify({ redirectUris: uris }) });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        alert('Error saving URIs: ' + (data.error || res.status));
        return;
      }
      loadClients();
    }

    async function generateClientSecret(id) {
      const el = document.getElementById('token-' + id);
      try {
        const res = await api('/api/v1/clients/' + id + '/secret', { method: 'POST' });
        const data = await res.json();
        if (data.clientSecret) {
          el.textContent = 'Client ID: ' + data.clientId + '\\nClient Secret: ' + data.clientSecret;
        } else {
          el.textContent = 'Error: ' + (data.error || 'unknown');
        }
        el.style.display = 'block';
      } catch (e) {
        console.error('generateClientSecret failed', e);
        el.textContent = 'Network error generating secret';
        el.style.display = 'block';
      }
    }

    async function revokeClient(id) {
      if (!confirm('Revoke access?')) return;
      try {
        await api('/api/v1/clients/' + id + '/revoke', { method: 'POST' });
        loadClients();
      } catch (e) {
        console.error('revokeClient failed', e);
        alert('Network error revoking client');
      }
    }

    async function loadAudit() {
      const el = document.getElementById('auditList');
      try {
        const res = await api('/api/v1/audit');
        const data = await res.json();
        el.textContent = JSON.stringify(data.logs, null, 2);
      } catch (e) {
        console.error('loadAudit failed', e);
        el.textContent = 'Network error loading audit logs';
      }
    }

    async function purgeAudit() {
      if (!confirm('Permanently delete audit logs older than the retention period?')) return;
      const res = await api('/api/v1/audit/purge', { method: 'POST' });
      const data = await res.json();
      const el = document.getElementById('auditPurgeResult');
      if (res.ok) {
        el.textContent = 'Purged ' + data.deleted + ' logs older than ' + data.retentionDays + ' days.';
        el.classList.remove('error');
      } else {
        el.textContent = data.error || 'Error purging logs';
        el.classList.add('error');
      }
      loadAudit();
    }

    consumeSessionToken();
    checkAuth();
  </script>
</body>
</html>`;

export function createWebApp(): Hono<{ Bindings: AppEnv }> {
  const app = new Hono<{ Bindings: AppEnv }>();

  app.get('/', (c) => c.redirect('/web'));
  app.get('/web', (c) => c.html(HTML, { headers: { 'Cache-Control': 'no-store, max-age=0, must-revalidate' } }));
  app.get('/web/index.html', (c) => c.html(HTML, { headers: { 'Cache-Control': 'no-store, max-age=0, must-revalidate' } }));

  return app;
}
