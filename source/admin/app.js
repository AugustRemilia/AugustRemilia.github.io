(() => {
  'use strict';

  const OWNER = 'AugustRemilia';
  const REPO = 'AugustRemilia.github.io';
  const BRANCH = 'main';
  const API = `https://api.github.com/repos/${OWNER}/${REPO}`;
  const TOKEN_KEY = 'shiyue_admin_token';

  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');

  let token = localStorage.getItem(TOKEN_KEY) || '';
  let posts = [];
  let current = null;
  let activeQuill = null;
  let sourceMode = false;
  let selectedTax = { categories: [], tags: [] };
  let search = '';
  let toastTimer = null;

  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));

  function authHeaders() {
    return {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
  }

  function toast(msg, kind) {
    toastEl.textContent = msg;
    toastEl.className = 'show' + (kind === 'err' ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.className = ''; }, 3200);
  }

  async function gh(path, opts = {}) {
    const res = await fetch(API + path, {
      method: opts.method || 'GET',
      body: opts.body,
      headers: { ...authHeaders(), ...(opts.headers || {}) }
    });
    if (res.status === 401) {
      logout();
      throw new Error('令牌无效或已过期，请重新登录');
    }
    if (res.status === 403) {
      const j = await res.json().catch(() => ({}));
      throw new Error(j.message || '没有权限，检查令牌是否勾了 Contents 读写');
    }
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw new Error(j.message || `请求失败（${res.status}）`);
    }
    return res.status === 204 ? null : res.json();
  }

  async function gql(query) {
    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ query })
    });
    if (res.status === 401) {
      logout();
      throw new Error('令牌无效或已过期，请重新登录');
    }
    const json = await res.json();
    if (json.errors && json.errors.length) throw new Error(json.errors[0].message);
    return json.data;
  }

  async function loadPosts() {
    const query = `query {
      repository(owner: "${OWNER}", name: "${REPO}") {
        object(expression: "${BRANCH}:source/_posts") {
          ... on Tree {
            entries {
              name
              type
              oid
              object { ... on Blob { text } }
            }
          }
        }
      }
    }`;

    const data = await gql(query);
    const entries = (data && data.repository && data.repository.object && data.repository.object.entries) || [];

    posts = entries
      .filter((e) => e.type === 'blob' && /\.md$/.test(e.name))
      .map((e) => {
        const parsed = parseFront(e.object && e.object.text ? e.object.text : '');
        return {
          name: e.name,
          path: `source/_posts/${e.name}`,
          sha: e.oid,
          text: (e.object && e.object.text) || '',
          fm: parsed.fm,
          body: parsed.body,
          date: String(parsed.fm.date || '').slice(0, 10),
          title: parsed.fm.title || e.name.replace(/\.md$/, '')
        };
      })
      .sort((a, b) => String(b.date || b.name).localeCompare(String(a.date || a.name)));
  }

  function parseFront(text) {
    const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
    if (!m) return { fm: {}, body: text };

    const fm = {};
    let key = null;

    for (const raw of m[1].split(/\r?\n/)) {
      if (!raw.trim() || /^\s*#/.test(raw)) continue;

      const listItem = raw.match(/^\s*-\s+(.*)$/);
      if (listItem && key) {
        if (!Array.isArray(fm[key])) fm[key] = [];
        fm[key].push(scalar(listItem[1]));
        continue;
      }

      const kv = raw.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
      if (!kv) continue;

      key = kv[1];
      const value = kv[2].trim();

      if (!value) {
        fm[key] = [];
      } else if (value.startsWith('[') && value.endsWith(']')) {
        fm[key] = value.slice(1, -1).split(',').map((x) => scalar(x.trim())).filter(Boolean);
      } else {
        fm[key] = scalar(value);
      }
    }

    return { fm, body: text.slice(m[0].length) };
  }

  function scalar(s) {
    const v = String(s).trim();
    if (v.length > 1 && v[0] === '"' && v[v.length - 1] === '"') {
      try { return JSON.parse(v); } catch (_) { return v.slice(1, -1); }
    }
    if (v.length > 1 && v[0] === "'" && v[v.length - 1] === "'") {
      return v.slice(1, -1).replace(/''/g, "'");
    }
    return v;
  }

  function toArr(v) {
    if (Array.isArray(v)) return v.filter(Boolean);
    if (v === undefined || v === null || v === '') return [];
    return [String(v)];
  }

  function yamlVal(v) {
    return JSON.stringify(String(v));
  }

  function serialize(fm, body) {
    const lines = ['---'];
    lines.push(`title: ${yamlVal(fm.title)}`);
    lines.push(`date: ${fm.date}`);

    for (const key of ['tags', 'categories']) {
      if (fm[key].length) {
        lines.push(`${key}:`);
        fm[key].forEach((x) => lines.push(`  - ${yamlVal(x)}`));
      }
    }

    if (fm.description) lines.push(`description: ${yamlVal(fm.description)}`);
    if (fm.cover) lines.push(`cover: ${yamlVal(fm.cover)}`);

    lines.push('---', '');
    return lines.join('\n') + body.replace(/\s+$/, '') + '\n';
  }

  function pad(n) { return String(n).padStart(2, '0'); }

  function nowInput() {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function toInputDate(v) {
    const m = String(v || '').match(/(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
    if (!m) return nowInput();
    return `${m[1]}-${m[2]}-${m[3]}T${m[4] || '00'}:${m[5] || '00'}`;
  }

  function fromInputDate(v) {
    if (!v) return nowInput().replace('T', ' ') + ':00';
    return v.replace('T', ' ') + ':00';
  }

  function splitList(v) {
    return String(v || '')
      .split(/[,，]/)
      .map((x) => x.trim())
      .filter(Boolean);
  }

  function b64Encode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function safeName(name) {
    return String(name).replace(/[^\w.\-\u4e00-\u9fa5]/g, '-').replace(/-+/g, '-');
  }

  function newPath(date, title) {
    const day = String(date).slice(0, 10);
    const slug = safeName(title.trim().replace(/\s+/g, '-')).slice(0, 60) || 'post';
    return `source/_posts/${day}-${slug}.md`;
  }

  function sanitize(html) {
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    tpl.content.querySelectorAll('script, iframe, object, embed, link, meta, style').forEach((n) => n.remove());
    tpl.content.querySelectorAll('*').forEach((n) => {
      for (const attr of Array.from(n.attributes)) {
        if (/^on/i.test(attr.name)) n.removeAttribute(attr.name);
        if ((attr.name === 'href' || attr.name === 'src') && /^\s*javascript:/i.test(attr.value)) {
          n.removeAttribute(attr.name);
        }
      }
    });
    return tpl.innerHTML;
  }

  function cleanQuill(html) {
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    tpl.content.querySelectorAll('.ql-ui').forEach((n) => n.remove());
    tpl.content.querySelectorAll('ol').forEach((ol) => {
      const items = Array.from(ol.children).filter((el) => el.tagName === 'LI');
      if (items.length && items.every((li) => li.getAttribute('data-list') === 'bullet')) {
        const ul = document.createElement('ul');
        while (ol.firstChild) ul.appendChild(ol.firstChild);
        ol.replaceWith(ul);
      }
    });
    tpl.content.querySelectorAll('li[data-list]').forEach((li) => li.removeAttribute('data-list'));
    tpl.content.querySelectorAll('.ql-code-block-container').forEach((box) => {
      const lines = Array.from(box.querySelectorAll('.ql-code-block')).map((d) => d.textContent);
      const pre = document.createElement('pre');
      const code = document.createElement('code');
      code.textContent = lines.join('\n');
      pre.appendChild(code);
      box.replaceWith(pre);
    });
    return tpl.innerHTML;
  }

  function renderLogin(message) {
    app.innerHTML = `
      <div class="login">
        <div class="login-card">
          <img src="/img/avatar.svg" alt="" />
          <h1>写作后台</h1>
          <p>只有站长本人的 GitHub 账号可以发布。</p>
          <label for="token">GitHub 访问令牌</label>
          <input id="token" type="password" autocomplete="off" spellcheck="false" placeholder="github_pat_... 或 ghp_..." />
          <button id="login-btn" class="btn primary">登录</button>
          <div id="login-error" class="error">${message ? esc(message) : ''}</div>
          <p class="hint">
            没有令牌？<a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">去 GitHub 生成</a>：<br />
            仓库只选 <b>${OWNER}/${REPO}</b>，权限只给 <b>Contents: Read and write</b>。<br />
            令牌只保存在这台设备的浏览器里。
          </p>
        </div>
      </div>`;

    const input = document.getElementById('token');
    const btn = document.getElementById('login-btn');
    const error = document.getElementById('login-error');

    async function submit() {
      const value = input.value.trim();
      if (!value) return;
      btn.disabled = true;
      btn.textContent = '登录中…';
      error.textContent = '';
      try {
        token = value;
        const res = await fetch('https://api.github.com/user', { headers: authHeaders() });
        if (!res.ok) throw new Error('令牌无效或已过期');
        const user = await res.json();
        if (String(user.login).toLowerCase() !== OWNER.toLowerCase()) {
          token = '';
          throw new Error(`这个后台只允许 ${OWNER} 账号登录`);
        }
        const repoRes = await fetch(API, { headers: authHeaders() });
        if (!repoRes.ok) throw new Error('这个令牌没有该仓库的访问权限');
        localStorage.setItem(TOKEN_KEY, token);
        await loadPosts();
        renderList();
      } catch (e) {
        token = '';
        localStorage.removeItem(TOKEN_KEY);
        error.textContent = e.message;
        btn.disabled = false;
        btn.textContent = '登录';
      }
    }

    btn.addEventListener('click', submit);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    input.focus();
  }

  function logout() {
    token = '';
    localStorage.removeItem(TOKEN_KEY);
    current = null;
    renderLogin();
  }

  function renderList() {
    const filtered = posts.filter((p) => {
      if (!search) return true;
      const hay = `${p.title} ${toArr(p.fm.tags).join(' ')}`.toLowerCase();
      return hay.includes(search.toLowerCase());
    });

    app.innerHTML = `
      <header class="topbar">
        <div class="brand"><img src="/img/avatar.svg" alt="" /><span>拾页 · 写作后台</span></div>
        <div class="spacer"></div>
        <button class="btn" id="logout">退出</button>
      </header>
      <main class="wrap">
        <div class="list-head">
          <h1>文章 <span class="count">${posts.length}</span></h1>
          <div class="spacer"></div>
          <button class="btn primary" id="new">新建文章</button>
        </div>
        <input class="search" id="search" placeholder="搜索标题或标签" value="${esc(search)}" />
        <div id="list">
          ${filtered.length ? filtered.map(card).join('') : '<p class="empty">还没有文章，点右上角新建。</p>'}
        </div>
      </main>`;

    document.getElementById('logout').addEventListener('click', logout);
    document.getElementById('new').addEventListener('click', newPost);

    const searchEl = document.getElementById('search');
    searchEl.addEventListener('input', () => {
      search = searchEl.value;
      const filteredNow = posts.filter((p) => {
        if (!search) return true;
        const hay = `${p.title} ${toArr(p.fm.tags).join(' ')}`.toLowerCase();
        return hay.includes(search.toLowerCase());
      });
      document.getElementById('list').innerHTML = filteredNow.length
        ? filteredNow.map(card).join('')
        : '<p class="empty">没有匹配的文章。</p>';
    });

    document.getElementById('list').addEventListener('click', (e) => {
      const cardEl = e.target.closest('.post');
      if (!cardEl) return;
      const post = posts.find((p) => p.name === cardEl.dataset.name);
      if (post) openPost(post);
    });
  }

  function card(p) {
    const tags = toArr(p.fm.tags).map((t) => `<span class="tag">${esc(t)}</span>`).join('');
    const desc = p.fm.description ? `<p class="desc">${esc(p.fm.description)}</p>` : '';
    return `<button class="post" data-name="${esc(p.name)}">
      <div class="post-main">
        <h2>${esc(p.title)}</h2>
        <p class="meta">${esc(p.date || '')}${tags}</p>
        ${desc}
      </div>
      <span class="chev">›</span>
    </button>`;
  }

  function taxonomyCounts(key) {
    const map = new Map();
    for (const p of posts) {
      for (const raw of toArr(p.fm[key])) {
        const value = String(raw).trim();
        if (value) map.set(value, (map.get(value) || 0) + 1);
      }
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'));
  }

  function initPicker(key) {
    const root = document.getElementById(`pick-${key}`);
    const chips = document.getElementById(`chips-${key}`);
    const input = document.getElementById(`input-${key}`);
    const menu = document.getElementById(`menu-${key}`);
    if (!root || !chips || !input || !menu) return;

    const all = taxonomyCounts(key);

    const drawChips = () => {
      chips.innerHTML = selectedTax[key]
        .map((v) => `<span class="chip">${esc(v)}<button type="button" data-value="${esc(v)}" aria-label="移除">×</button></span>`)
        .join('');
      chips.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedTax[key] = selectedTax[key].filter((x) => x !== btn.dataset.value);
          drawChips();
          drawMenu();
        });
      });
    };

    const drawMenu = () => {
      const q = input.value.trim();
      const lower = q.toLowerCase();
      const available = all.filter(
        ([v]) => !selectedTax[key].includes(v) && (!q || v.toLowerCase().includes(lower))
      );
      let html = available
        .map(([v, c]) => `<button type="button" data-value="${esc(v)}"><span>${esc(v)}</span><span class="count">${c}</span></button>`)
        .join('');
      if (q && !all.some(([v]) => v.toLowerCase() === lower) && !selectedTax[key].some((v) => v.toLowerCase() === lower)) {
        html = `<button type="button" data-new="1"><span>新建「${esc(q)}」</span></button>` + html;
      }
      if (!html) html = '<div class="empty">没有可选项，输入新名称后按回车</div>';
      menu.innerHTML = html;
      menu.hidden = false;
      menu.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          const value = btn.dataset.new ? input.value.trim() : btn.dataset.value;
          if (!value) return;
          if (!selectedTax[key].includes(value)) selectedTax[key].push(value);
          input.value = '';
          drawChips();
          menu.hidden = true;
          input.focus();
        });
      });
    };

    input.addEventListener('focus', drawMenu);
    input.addEventListener('input', drawMenu);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const value = input.value.trim();
        if (value && !selectedTax[key].includes(value)) selectedTax[key].push(value);
        input.value = '';
        drawChips();
        menu.hidden = true;
      } else if (e.key === 'Backspace' && !input.value && selectedTax[key].length) {
        selectedTax[key].pop();
        drawChips();
        drawMenu();
      } else if (e.key === 'Escape') {
        menu.hidden = true;
      }
    });
    input.addEventListener('blur', () => setTimeout(() => { menu.hidden = true; }, 180));
    menu.addEventListener('mousedown', (e) => e.preventDefault());

    drawChips();
  }

  function updateArchiveHint() {
    const el = document.getElementById('archive-hint');
    const dateEl = document.getElementById('f-date');
    if (!el || !dateEl) return;
    const m = String(dateEl.value || '').match(/^(\d{4})-(\d{2})/);
    el.textContent = m ? `归档：${m[1]} 年 ${Number(m[2])} 月` : '';
  }

  function newPost() {
    current = { path: null, sha: null, fm: {}, body: '' };
    renderEditor();
  }

  function openPost(post) {
    current = { ...post, fm: { ...post.fm } };
    renderEditor();
  }

  function renderEditor() {
    sourceMode = false;
    const fm = current.fm || {};
    selectedTax = {
      categories: toArr(fm.categories).slice(),
      tags: toArr(fm.tags).slice()
    };
    const isEdit = Boolean(current.sha);
    const dateVal = toInputDate(fm.date);

    app.innerHTML = `
      <header class="topbar">
        <button class="btn" id="back">← 返回</button>
        <div class="spacer"></div>
        ${isEdit ? '<button class="btn danger" id="del">删除</button>' : ''}
        <button class="btn primary" id="save">发布</button>
      </header>
      <main class="wrap editor">
        <h1>${isEdit ? '编辑文章' : '新文章'}</h1>
        <div class="grid">
          <label class="field span2">标题
            <input id="f-title" value="${esc(fm.title || '')}" placeholder="文章标题" />
          </label>
          <label class="field">日期
            <input id="f-date" type="datetime-local" value="${dateVal}" />
            <span class="archive-hint" id="archive-hint"></span>
          </label>
          <div class="field">标签
            <div class="picker" id="pick-tags">
              <div class="chips" id="chips-tags"></div>
              <input id="input-tags" class="picker-input" placeholder="选择已有标签，或输入新标签" autocomplete="off" />
              <div class="picker-menu" id="menu-tags" hidden></div>
            </div>
          </div>
          <div class="field">分类
            <div class="picker" id="pick-categories">
              <div class="chips" id="chips-categories"></div>
              <input id="input-categories" class="picker-input" placeholder="选择已有分类，或输入新分类" autocomplete="off" />
              <div class="picker-menu" id="menu-categories" hidden></div>
            </div>
          </div>
          <label class="field">封面
            <input id="f-cover" value="${esc(fm.cover || '')}" placeholder="/img/cover-1.svg" />
          </label>
          <label class="field span2">摘要
            <textarea id="f-desc" rows="2" placeholder="列表页显示的一句话">${esc(fm.description || '')}</textarea>
          </label>
        </div>

        <div class="editor-bar">
          <span class="muted">正文</span>
          <div class="spacer"></div>
          <button class="btn" id="source-toggle">HTML</button>
          <button class="btn" id="upload">插入图片</button>
          <input type="file" id="file" accept="image/*" hidden />
        </div>

        <div id="editor"></div>
        <textarea id="html-source" spellcheck="false" hidden></textarea>
      </main>`;

    initPicker('tags');
    initPicker('categories');
    document.getElementById('f-date').addEventListener('input', updateArchiveHint);
    updateArchiveHint();

    const initialHtml = /^\s*</.test(String(current.body || ''))
      ? current.body
      : marked.parse(current.body || '');

    activeQuill = new Quill('#editor', {
      theme: 'snow',
      placeholder: '开始写…',
      modules: {
        toolbar: [
          [{ font: ['serif', 'monospace', false] }, { size: ['small', false, 'large', 'huge'] }],
          [{ header: [1, 2, 3, false] }],
          ['bold', 'italic', 'underline', 'strike'],
          [{ color: [] }, { background: [] }],
          [{ list: 'ordered' }, { list: 'bullet' }],
          [{ align: [] }],
          ['blockquote', 'code-block'],
          ['link', 'image'],
          ['clean']
        ]
      }
    });

    const hasTable = /<table[\s>]/i.test(initialHtml || '');
    if (initialHtml && initialHtml.trim() && !hasTable) {
      activeQuill.clipboard.dangerouslyPasteHTML(initialHtml, 'silent');
    }

    const sourceEl = document.getElementById('html-source');
    const sourceBtn = document.getElementById('source-toggle');
    const toolbarEl = activeQuill.getModule('toolbar').container;

    function currentHtml() {
      return typeof activeQuill.getSemanticHTML === 'function'
        ? activeQuill.getSemanticHTML()
        : cleanQuill(activeQuill.root.innerHTML);
    }

    function showSource() {
      sourceMode = true;
      sourceEl.value = currentHtml();
      sourceEl.hidden = false;
      document.getElementById('editor').hidden = true;
      toolbarEl.style.display = 'none';
      sourceBtn.textContent = '富文本';
    }

    function hideSource() {
      sourceMode = false;
      activeQuill.clipboard.dangerouslyPasteHTML(sourceEl.value || '<p><br></p>', 'silent');
      sourceEl.hidden = true;
      document.getElementById('editor').hidden = false;
      toolbarEl.style.display = '';
      sourceBtn.textContent = 'HTML';
    }

    sourceBtn.addEventListener('click', () => {
      if (sourceMode) hideSource();
      else showSource();
    });

    if (hasTable) {
      showSource();
      sourceEl.value = initialHtml;
      toast('这篇含表格，已用 HTML 模式打开');
    }

    activeQuill.getModule('toolbar').addHandler('image', () => {
      document.getElementById('file').click();
    });

    const tips = {
      'ql-bold': '加粗',
      'ql-italic': '斜体',
      'ql-underline': '下划线',
      'ql-strike': '删除线',
      'ql-blockquote': '引用',
      'ql-code-block': '代码块',
      'ql-link': '链接',
      'ql-image': '图片',
      'ql-clean': '清除格式',
      'ql-list': '列表',
      'ql-align': '对齐',
      'ql-color': '文字颜色',
      'ql-background': '背景色',
      'ql-font': '字体',
      'ql-size': '字号',
      'ql-header': '标题级别'
    };
    activeQuill.getModule('toolbar').container.querySelectorAll('button, .ql-picker').forEach((node) => {
      const key = Array.from(node.classList).find((c) => tips[c]);
      if (key) node.title = tips[key];
    });

    document.getElementById('back').addEventListener('click', () => { activeQuill = null; renderList(); });
    document.getElementById('save').addEventListener('click', save);
    document.getElementById('upload').addEventListener('click', () => document.getElementById('file').click());
    document.getElementById('file').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) uploadImage(file);
      e.target.value = '';
    });

    const del = document.getElementById('del');
    if (del) del.addEventListener('click', removePost);
  }

  function readForm() {
    const get = (id) => (document.getElementById(id) ? document.getElementById(id).value : '');
    return {
      title: get('f-title').trim(),
      date: fromInputDate(get('f-date')),
      tags: selectedTax.tags.slice(),
      categories: selectedTax.categories.slice(),
      description: get('f-desc').trim(),
      cover: get('f-cover').trim()
    };
  }

  async function save() {
    const form = readForm();
    if (!form.title) return toast('标题不能为空', 'err');

    const bodyHtml = sourceMode
      ? document.getElementById('html-source').value
      : (activeQuill
          ? (typeof activeQuill.getSemanticHTML === 'function'
              ? activeQuill.getSemanticHTML()
              : cleanQuill(activeQuill.root.innerHTML))
          : '');

    const btn = document.getElementById('save');
    btn.disabled = true;
    btn.textContent = '发布中…';

    try {
      const path = current.path || newPath(form.date, form.title);
      const text = serialize(form, bodyHtml);
      const payload = {
        message: `${current.sha ? 'update' : 'post'}: ${form.title}`,
        content: b64Encode(text),
        branch: BRANCH
      };
      if (current.sha) payload.sha = current.sha;

      try {
        const res = await gh(`/contents/${encodeURI(path)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        current = { ...current, path, sha: res.content.sha };
      } catch (e) {
        if (!current.sha && /sha/i.test(e.message)) {
          const p2 = path.replace(/\.md$/, `-${Date.now().toString().slice(-4)}.md`);
          const res2 = await gh(`/contents/${encodeURI(p2)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...payload, content: b64Encode(text) })
          });
          current = { ...current, path: p2, sha: res2.content.sha };
        } else {
          throw e;
        }
      }

      await loadPosts();
      toast('已提交，约一分钟后上线');
      renderList();
    } catch (e) {
      toast(e.message, 'err');
      btn.disabled = false;
      btn.textContent = '发布';
    }
  }

  async function removePost() {
    if (!current || !current.sha) return;
    if (!window.confirm(`确定删除《${current.fm.title || current.name}》？`)) return;
    try {
      await gh(`/contents/${encodeURI(current.path)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: `delete: ${current.fm.title || current.name}`, sha: current.sha, branch: BRANCH })
      });
      current = null;
      await loadPosts();
      toast('已删除');
      renderList();
    } catch (e) {
      toast(e.message, 'err');
    }
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function uploadImage(file) {
    if (file.size > 8 * 1024 * 1024) return toast('图片太大，控制在 8MB 以内', 'err');
    try {
      toast('正在上传图片…');
      const b64 = await fileToBase64(file);
      const name = `${Date.now()}-${safeName(file.name)}`;
      const path = `source/img/uploads/${name}`;
      await gh(`/contents/${encodeURI(path)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: `upload: ${name}`, content: b64, branch: BRANCH })
      });

      const url = `/img/uploads/${encodeURIComponent(name)}`;
      if (sourceMode) {
        const src = document.getElementById('html-source');
        const snippet = `<img src="${url}" alt="图片">`;
        const start = src.selectionStart;
        const end = src.selectionEnd;
        src.value = src.value.slice(0, start) + snippet + src.value.slice(end);
        src.focus();
        src.selectionStart = src.selectionEnd = start + snippet.length;
      } else if (activeQuill) {
        const range = activeQuill.getSelection(true) || { index: activeQuill.getLength() };
        activeQuill.insertEmbed(range.index, 'image', url, 'user');
        activeQuill.setSelection(range.index + 1, 0, 'silent');
      }
      toast('图片已上传，发布后生效');
    } catch (e) {
      toast(e.message, 'err');
    }
  }

  if (token) {
    app.innerHTML = '<div class="login"><p class="muted">加载中…</p></div>';
    loadPosts()
      .then(renderList)
      .catch((e) => {
        renderLogin(e.message);
      });
  } else {
    renderLogin();
  }
})();
