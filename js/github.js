// Запис на промени директно в GitHub хранилището (Git Data API, един commit).
// Ключът (token) се пази само в този браузър (localStorage).
const GH = (() => {
  const KEY = 'recepti.gh';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const save = (cfg) => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch {} };

  function settings(defaults = {}) {
    const s = load();
    return { owner: s.owner || defaults.owner || '', repo: s.repo || defaults.repo || '',
             branch: s.branch || defaults.branch || 'main', token: s.token || '' };
  }

  async function api(cfg, path, opts = {}) {
    const res = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}${path}`, {
      ...opts,
      headers: { 'Authorization': `Bearer ${cfg.token}`, 'Accept': 'application/vnd.github+json',
                 'Content-Type': 'application/json', ...(opts.headers || {}) },
    });
    if (!res.ok) {
      let msg = res.status + ' ' + res.statusText;
      try { msg += ': ' + (await res.json()).message; } catch {}
      throw new Error(msg);
    }
    return res.json();
  }

  const utf8ToB64 = (str) => {
    const bytes = new TextEncoder().encode(str);
    let bin = ''; const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return btoa(bin);
  };

  // Чете файл от хранилището (най-новата версия), за да не презапишем чужди промени.
  async function readText(cfg, path) {
    const r = await api(cfg, `/contents/${encodeURI(path)}?ref=${cfg.branch}`);
    if (r.content) return new TextDecoder().decode(Uint8Array.from(atob(r.content.replace(/\n/g, '')), c => c.charCodeAt(0)));
    const blob = await api(cfg, `/git/blobs/${r.sha}`);
    return new TextDecoder().decode(Uint8Array.from(atob(blob.content.replace(/\n/g, '')), c => c.charCodeAt(0)));
  }

  // files: [{path, text}] или [{path, base64}]
  async function commit(cfg, files, message) {
    if (!cfg.token) throw new Error('Липсва GitHub ключ. Въведи го в Настройки.');
    const ref = await api(cfg, `/git/ref/heads/${cfg.branch}`);
    const baseSha = ref.object.sha;
    const baseCommit = await api(cfg, `/git/commits/${baseSha}`);
    const tree = [];
    for (const f of files) {
      const blob = await api(cfg, '/git/blobs', { method: 'POST',
        body: JSON.stringify({ content: f.base64 ?? utf8ToB64(f.text), encoding: 'base64' }) });
      tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    const newTree = await api(cfg, '/git/trees', { method: 'POST',
      body: JSON.stringify({ base_tree: baseCommit.tree.sha, tree }) });
    const newCommit = await api(cfg, '/git/commits', { method: 'POST',
      body: JSON.stringify({ message, tree: newTree.sha, parents: [baseSha] }) });
    await api(cfg, `/git/refs/heads/${cfg.branch}`, { method: 'PATCH',
      body: JSON.stringify({ sha: newCommit.sha }) });
    return newCommit.sha;
  }

  async function test(cfg) { return api(cfg, ''); }

  return { settings, save, commit, readText, test };
})();
