// Connects the page to the shared plan (/api) and asks for the password.
(() => {
  let rev = '', plan = {}, queue = null, gate = null, turn = 0;
  const watching = {};
  const fail = (status, message) => Object.assign(new Error(message || 'Request failed'), { code: String(status) });

  async function call(path, body) {
    const r = await fetch(path, body
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
      : { cache: 'no-store' });
    if (r.status === 204) return null;
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw fail(r.status, j.error);
    return j;
  }
  const show = (c) => watching[c]?.({
    docs: Object.entries(plan[c] || {}).map(([id, d]) => ({ id, data: () => d })),
    metadata: { fromCache: false },
  });
  function take(j) {
    if (!j) return;
    const old = plan;
    plan = j.plan; rev = j.rev;
    for (const c in watching) if (JSON.stringify(old[c]) !== JSON.stringify(plan[c])) show(c);
  }

  // Password box. Resolves once the plan has loaded.
  function askPassword(note) {
    return gate ??= new Promise((done) => {
      const d = document.createElement('dialog');
      d.id = 'gate';
      d.innerHTML = '<form><h2>ATD NYE Content Command Centre</h2><label>Password<input type="password" autocomplete="current-password" required></label><p role="alert"></p><button class="main">Open</button></form>';
      const say = d.querySelector('p'), input = d.querySelector('input'), button = d.querySelector('button');
      say.textContent = note || '';
      d.addEventListener('cancel', (e) => e.preventDefault());
      d.addEventListener('submit', async (e) => {
        e.preventDefault(); e.stopPropagation();
        button.disabled = true; say.textContent = '';
        try {
          await call('/api/login', { password: input.value });
          take(await call('/api/data'));
          d.close(); d.remove(); gate = null; done();
        } catch (x) {
          say.textContent = x.code ? x.message : 'Could not connect. Check your internet and try again.';
          input.select();
        }
        button.disabled = false;
      });
      document.body.append(d); d.showModal();
    });
  }

  async function first() {
    try { take(await call('/api/data')); }
    catch (x) { await askPassword(x.code === '401' ? '' : x.code ? x.message : 'Could not connect. Check your internet and try again.'); }
  }
  async function refresh() {
    if (document.hidden || gate || queue) return;
    const mine = turn; // ignore an answer that a newer save has overtaken
    try { const j = await call('/api/data?rev=' + encodeURIComponent(rev)); if (mine === turn) take(j); }
    catch (x) { if (x.code === '401') askPassword('Please enter the password again.'); }
  }

  // Changes made together are sent together, so they are saved all at once or not at all.
  let sending = Promise.resolve();
  function send(op) {
    if (!queue) {
      const q = queue = { ops: [] };
      q.done = new Promise((ok) => setTimeout(ok)).then(() => {
        const job = sending.then(async () => {
          if (queue === q) queue = null;
          try { turn++; const j = await call('/api/data', { ops: q.ops }); turn++; take(j); }
          catch (x) { if (x.code === '401') askPassword('Please enter the password again, then save once more.'); throw x; }
        });
        sending = job.catch(() => {});
        return job;
      });
    }
    queue.ops.push(op);
    return queue.done;
  }

  const db = {
    collection: (c) => ({ limit: () => ({ onSnapshot: (f) => { watching[c] = f; show(c); } }) }),
    doc: (path) => ({
      set: (data) => send({ op: 'set', path, data }),
      update: (data) => send({ op: 'update', path, data }),
      delete: () => send({ op: 'delete', path }),
    }),
  };
  const downloads = {
    async save({ filename, data }) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(data); a.download = filename;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    },
  };
  let begun;
  window.nye = {
    async use(what) {
      if (what === 'downloads') return downloads;
      await (begun ??= first().then(() => {
        setInterval(refresh, 10000);
        document.addEventListener('visibilitychange', refresh);
      }));
      return db;
    },
  };
})();
