(() => {
  const HEADING_LEVELS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

  function makeDefaultHeadingStyle() {
    return {
      font: '',
      color: '',
      borderTop: { enabled: false, width: '1px', style: 'solid', matchTextColor: true, color: '#586e75' },
      borderBottom: { enabled: false, width: '1px', style: 'solid', matchTextColor: true, color: '#586e75' }
    };
  }

  function createDefaultStyleConfig(baseTheme = 'solarized-dark') {
    const headings = {};
    HEADING_LEVELS.forEach(h => {
      headings[h] = makeDefaultHeadingStyle();
    });
    return {
      version: 1,
      baseTheme,
      googleFonts: [],
      fonts: {
        body: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        heading: '',
        mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
      },
      linter: {
        autoLintOnSave: false,
        trimTrailingWhitespace: true,
        collapseBlankLines: true,
        finalNewline: true,
        headingSpace: true
      },
      editor: { lineNumbers: false },
      headings
    };
  }

  const state = {
    meta: {
      vault_name: 'My Vault',
      default_mode: 'doc'
    },
    styleConfig: createDefaultStyleConfig('solarized-dark'),
    draftStyleConfig: null,
    activeHeadingTab: 'h1',
    notes: new Map(), // id -> note object
    activeView: 'empty', // 'empty' | 'note' | 'journals' | 'graph'
    activeNoteId: null,
    docLayout: 'split', // 'edit' | 'split' | 'live' | 'preview'
    liveSourceMode: false,
    activeTagFilter: null,
    sidebarFilterText: '',
    // Outliner state for active note
    blocks: [],
    editingBlockId: null,
    zoomBlockId: null,
    // Timers & UI helpers
    docSaveTimer: null,
    outlinerSaveTimer: null,
    dirtyDocSinceOutliner: false,
    autocomplete: { open: false, startIdx: -1, items: [], selectedIdx: 0 },
    quickSearch: { items: [], selectedIdx: 0 }
  };

  const $ = id => document.getElementById(id);

  /* ========================================================================
     Utilities
     ======================================================================== */

  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  function todayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function showToast(msg, duration = 2600) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.add('hidden'), duration);
  }

  function setSaveStatus(status, text) {
    const el = $('save-status');
    el.className = `save-status ${status}`;
    el.textContent = text;
  }

  function downloadFile(filename, content, mimeType = 'application/json') {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function cloneDeep(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function findNoteByTitle(title) {
    const lower = title.trim().toLowerCase();
    for (const note of state.notes.values()) {
      if (note.title.trim().toLowerCase() === lower) return note;
    }
    return null;
  }

  function extractWikilinks(text) {
    const links = [];
    const regex = /\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g;
    let m;
    while ((m = regex.exec(text || '')) !== null) {
      const target = m[1].trim();
      if (target && !links.includes(target)) links.push(target);
    }
    return links;
  }

  function extractTags(text) {
    const tags = new Set();
    const cleaned = (text || '').replace(/```[\s\S]*?```/g, '').replace(/`[^`]+`/g, '');
    const regex = /(?:^|\s)#([a-zA-Z0-9][a-zA-Z0-9/_-]*)/g;
    let m;
    while ((m = regex.exec(cleaned)) !== null) {
      tags.add(m[1].toLowerCase());
    }
    return [...tags];
  }

  /* ========================================================================
     Markdown Rendering (Marked + DOMPurify + Wikilink/Tag Post-Processing)
     ======================================================================== */

  function renderMarkdownToElement(markdown, containerEl) {
    const rawHtml = window.marked ? window.marked.parse(markdown || '', { breaks: true, gfm: true }) : markdown || '';
    const safeHtml = window.DOMPurify
      ? window.DOMPurify.sanitize(rawHtml, {
          ADD_ATTR: ['data-wikilink', 'data-tag']
        })
      : rawHtml;

    const template = document.createElement('template');
    template.innerHTML = safeHtml;

    const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    let node;
    while ((node = walker.nextNode())) {
      const parentTag = node.parentElement?.tagName;
      if (parentTag === 'CODE' || parentTag === 'PRE' || parentTag === 'A') continue;
      if (node.nodeValue && (node.nodeValue.includes('[[') || node.nodeValue.includes('#'))) {
        textNodes.push(node);
      }
    }

    const tokenRegex = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|(?:^|(\s))#([a-zA-Z0-9][a-zA-Z0-9/_-]*)/g;
    for (const tNode of textNodes) {
      const text = tNode.nodeValue;
      let lastIdx = 0;
      let match;
      let replaced = false;
      const frag = document.createDocumentFragment();

      tokenRegex.lastIndex = 0;
      while ((match = tokenRegex.exec(text)) !== null) {
        replaced = true;
        if (match.index > lastIdx) {
          frag.appendChild(document.createTextNode(text.slice(lastIdx, match.index)));
        }

        if (match[1]) {
          // [[Target|Alias]]
          const target = match[1].trim();
          const label = (match[2] || target).trim();
          const exists = !!findNoteByTitle(target);
          const a = document.createElement('a');
          a.href = '#';
          a.textContent = label;
          a.dataset.wikilink = target;
          if (!exists) a.classList.add('wikilink-ghost');
          frag.appendChild(a);
        } else if (match[4]) {
          // #tag
          if (match[3]) frag.appendChild(document.createTextNode(match[3]));
          const tag = match[4].toLowerCase();
          const span = document.createElement('a');
          span.href = '#';
          span.className = 'tag-pill';
          span.textContent = `#${tag}`;
          span.dataset.tag = tag;
          frag.appendChild(span);
        }
        lastIdx = tokenRegex.lastIndex;
      }

      if (replaced) {
        if (lastIdx < text.length) {
          frag.appendChild(document.createTextNode(text.slice(lastIdx)));
        }
        tNode.parentNode.replaceChild(frag, tNode);
      }
    }

    template.content.querySelectorAll('pre').forEach(pre => {
      const code = pre.querySelector('code');
      const languageClass = [...(code?.classList || [])].find(className => className.startsWith('language-'));
      const language = languageClass ? languageClass.slice('language-'.length) : 'text';
      const wrapper = document.createElement('div');
      wrapper.className = 'code-block-container';
      const toolbar = document.createElement('div');
      toolbar.className = 'code-block-toolbar';
      toolbar.setAttribute('contenteditable', 'false');
      const label = document.createElement('span');
      label.textContent = language;
      const copyButton = document.createElement('button');
      copyButton.type = 'button';
      copyButton.dataset.copyCode = 'true';
      copyButton.textContent = 'Copy';
      toolbar.append(label, copyButton);

      pre.parentNode.insertBefore(wrapper, pre);
      wrapper.append(toolbar, pre);
    });

    containerEl.innerHTML = '';
    containerEl.appendChild(template.content);
  }

  function serializeLiveInline(node) {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || '';
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    if (node.matches('.code-block-toolbar, button')) return '';
    if (node.tagName === 'BR') return '\n';
    if (node.tagName === 'CODE') return `\`${node.textContent.replace(/`/g, '\\`')}\``;
    if (node.tagName === 'IMG') return `![${node.alt || ''}](${node.getAttribute('src') || ''})`;
    if (node.tagName === 'INPUT' && node.type === 'checkbox') return node.checked ? '[x] ' : '[ ] ';
    if (node.tagName === 'A') {
      if (node.dataset.wikilink) {
        const target = node.dataset.wikilink;
        const label = node.textContent.trim();
        return label && label !== target ? `[[${target}|${label}]]` : `[[${target}]]`;
      }
      if (node.dataset.tag) return `#${node.dataset.tag}`;
      return `[${node.textContent}](${node.getAttribute('href') || ''})`;
    }

    const text = [...node.childNodes].map(serializeLiveInline).join('');
    if (['STRONG', 'B'].includes(node.tagName)) return `**${text}**`;
    if (['EM', 'I'].includes(node.tagName)) return `*${text}*`;
    if (node.tagName === 'DEL') return `~~${text}~~`;
    return text;
  }

  function serializeLiveBlock(node, depth = 0) {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue.trim() ? node.nodeValue : '';
    if (node.nodeType !== Node.ELEMENT_NODE || node.matches('.code-block-toolbar, button')) return '';
    if (node.matches('.code-block-container')) {
      const pre = node.querySelector('pre');
      if (!pre) return '';
      const code = pre.querySelector('code');
      const languageClass = [...(code?.classList || [])].find(className => className.startsWith('language-'));
      const language = languageClass ? languageClass.slice('language-'.length) : '';
      const text = (code || pre).textContent.replace(/\n+$/, '');
      return `\`\`\`${language}\n${text}\n\`\`\``;
    }
    if (node.tagName === 'PRE') {
      const code = node.querySelector('code');
      const languageClass = [...(code?.classList || [])].find(className => className.startsWith('language-'));
      const language = languageClass ? languageClass.slice('language-'.length) : '';
      return `\`\`\`${language}\n${(code || node).textContent.replace(/\n+$/, '')}\n\`\`\``;
    }
    if (/^H[1-6]$/.test(node.tagName)) {
      return `${'#'.repeat(Number(node.tagName[1]))} ${[...node.childNodes].map(serializeLiveInline).join('').trim()}`;
    }
    if (node.tagName === 'P') {
      return [...node.childNodes].map(serializeLiveInline).join('');
    }
    if (node.tagName === 'TABLE') {
      const rows = [...node.querySelectorAll('tr')].map(row =>
        [...row.children].map(cell => serializeLiveInline(cell).trim().replace(/\|/g, '\\|').replace(/\n/g, ' '))
      );
      if (!rows.length) return '';
      const separator = rows[0].map(() => '---');
      return [
        `| ${rows[0].join(' | ')} |`,
        `| ${separator.join(' | ')} |`,
        ...rows.slice(1).map(row => `| ${row.join(' | ')} |`)
      ].join('\n');
    }
    if (node.tagName === 'BLOCKQUOTE') {
      return [...node.children].map(child => serializeLiveBlock(child, depth)).join('\n').split('\n').map(line => `> ${line}`).join('\n');
    }
    if (node.tagName === 'UL' || node.tagName === 'OL') {
      return [...node.children].filter(child => child.tagName === 'LI').map((item, index) => {
        const marker = node.tagName === 'OL' ? `${index + 1}. ` : '- ';
        const indent = '  '.repeat(depth);
        const inlineNodes = [...item.childNodes].filter(child => !(child.nodeType === Node.ELEMENT_NODE && ['UL', 'OL'].includes(child.tagName)));
        const text = inlineNodes.map(serializeLiveInline).join('').trim();
        const nested = [...item.children]
          .filter(child => child.tagName === 'UL' || child.tagName === 'OL')
          .map(child => serializeLiveBlock(child, depth + 1));
        return `${indent}${marker}${text}${nested.length ? `\n${nested.join('\n')}` : ''}`;
      }).join('\n');
    }
    if (node.tagName === 'LI') return [...node.childNodes].map(serializeLiveInline).join('').trim();
    if (node.tagName === 'HR') return '---';

    if (['STRONG', 'B', 'EM', 'I', 'DEL', 'A', 'CODE', 'SPAN', 'BR', 'IMG', 'INPUT'].includes(node.tagName)) {
      return serializeLiveInline(node);
    }

    const hasBlockChildren = [...node.children].some(child =>
      child.matches('p, div, h1, h2, h3, h4, h5, h6, ul, ol, blockquote, pre, table, hr, .code-block-container')
    );
    if (!hasBlockChildren) {
      return [...node.childNodes].map(serializeLiveInline).join('');
    }

    const children = [...node.childNodes].map(child => serializeLiveBlock(child, depth)).filter(value => value !== '');
    return children.join('\n');
  }

  function serializeLiveEditor(editor) {
    return [...editor.childNodes]
      .map(node => serializeLiveBlock(node))
      .filter(value => value !== '')
      .join('\n\n')
      .replace(/\n{3,}/g, '\n\n');
  }

  function lintMarkdown(markdown, config) {
    let result = markdown;
    if (config.trimTrailingWhitespace) result = result.replace(/[ \t]+$/gm, '');
    if (config.headingSpace) result = result.replace(/^(#{1,6})(?=\S)/gm, '$1 ');
    if (config.collapseBlankLines) result = result.replace(/\n{3,}/g, '\n\n');
    if (config.finalNewline && result.length > 0) result = `${result.replace(/\n+$/, '')}\n`;
    return result;
  }

  /* ========================================================================
     Theming, Google Fonts & Per-Heading Styling Engine
     ======================================================================== */

  function sanitizeStyleConfig(raw) {
    const baseTheme = raw?.baseTheme === 'solarized-light' ? 'solarized-light' : 'solarized-dark';
    const def = createDefaultStyleConfig(baseTheme);

    const googleFonts = Array.isArray(raw?.googleFonts)
      ? raw.googleFonts.filter(u => typeof u === 'string' && u.startsWith('https://fonts.googleapis.com/css'))
      : [];

    const fonts = {
      body: typeof raw?.fonts?.body === 'string' && raw.fonts.body.trim() ? raw.fonts.body.trim() : def.fonts.body,
      heading: typeof raw?.fonts?.heading === 'string' ? raw.fonts.heading.trim() : '',
      mono: typeof raw?.fonts?.mono === 'string' && raw.fonts.mono.trim() ? raw.fonts.mono.trim() : def.fonts.mono
    };

    const headings = {};
    for (const h of HEADING_LEVELS) {
      const src = raw?.headings?.[h] || {};
      const bt = src.borderTop || {};
      const bb = src.borderBottom || {};
      headings[h] = {
        font: typeof src.font === 'string' ? src.font.trim() : '',
        color: typeof src.color === 'string' ? src.color.trim() : '',
        borderTop: {
          enabled: !!bt.enabled,
          width: bt.width || '1px',
          style: bt.style || 'solid',
          matchTextColor: bt.matchTextColor !== false,
          color: bt.color || '#586e75'
        },
        borderBottom: {
          enabled: !!bb.enabled,
          width: bb.width || '1px',
          style: bb.style || 'solid',
          matchTextColor: bb.matchTextColor !== false,
          color: bb.color || '#586e75'
        }
      };
    }

    const linter = {
      autoLintOnSave: !!raw?.linter?.autoLintOnSave,
      trimTrailingWhitespace: raw?.linter?.trimTrailingWhitespace !== false,
      collapseBlankLines: raw?.linter?.collapseBlankLines !== false,
      finalNewline: raw?.linter?.finalNewline !== false,
      headingSpace: raw?.linter?.headingSpace !== false
    };

    const editor = { lineNumbers: !!raw?.editor?.lineNumbers };
    return { version: 1, baseTheme, googleFonts, fonts, headings, linter, editor };
  }

  function extractFontFamiliesFromGoogleUrls(urls) {
    const families = new Set();
    for (const urlStr of urls) {
      try {
        const u = new URL(urlStr);
        const params = u.searchParams.getAll('family');
        params.forEach(p => {
          const name = p.split(':')[0].replace(/\+/g, ' ').trim();
          if (name) families.add(`'${name}', sans-serif`);
        });
      } catch {
        // Ignore malformed URL
      }
    }
    return [...families];
  }

  function applyStyleConfig(cfg) {
    const root = document.documentElement;
    root.setAttribute('data-theme', cfg.baseTheme);

    // Sync Google Fonts <link> elements
    document.querySelectorAll('link[data-custom-font="true"]').forEach(el => el.remove());
    for (const href of cfg.googleFonts) {
      if (!href.startsWith('https://fonts.googleapis.com/css')) continue;
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.dataset.customFont = 'true';
      document.head.appendChild(link);
    }

    // Global Fonts
    root.style.setProperty('--font-body', cfg.fonts.body || 'system-ui, sans-serif');
    root.style.setProperty('--font-heading', cfg.fonts.heading || 'var(--font-body)');
    root.style.setProperty('--font-mono', cfg.fonts.mono || 'ui-monospace, monospace');

    // Per-Level Headings
    for (const h of HEADING_LEVELS) {
      const hCfg = cfg.headings[h] || makeDefaultHeadingStyle();
      root.style.setProperty(`--${h}-font`, hCfg.font || 'var(--font-heading)');
      root.style.setProperty(`--${h}-color`, hCfg.color || 'var(--text-emphasis)');

      if (hCfg.borderTop?.enabled) {
        const bColor = hCfg.borderTop.matchTextColor ? 'currentColor' : (hCfg.borderTop.color || 'var(--border-color)');
        root.style.setProperty(`--${h}-border-top`, `${hCfg.borderTop.width || '1px'} ${hCfg.borderTop.style || 'solid'} ${bColor}`);
        root.style.setProperty(`--${h}-pad-top`, '0.35em');
      } else {
        root.style.setProperty(`--${h}-border-top`, 'none');
        root.style.setProperty(`--${h}-pad-top`, '0');
      }

      if (hCfg.borderBottom?.enabled) {
        const bColor = hCfg.borderBottom.matchTextColor ? 'currentColor' : (hCfg.borderBottom.color || 'var(--border-color)');
        root.style.setProperty(`--${h}-border-bottom`, `${hCfg.borderBottom.width || '1px'} ${hCfg.borderBottom.style || 'solid'} ${bColor}`);
        root.style.setProperty(`--${h}-pad-bottom`, '0.28em');
      } else {
        root.style.setProperty(`--${h}-border-bottom`, 'none');
        root.style.setProperty(`--${h}-pad-bottom`, '0');
      }
    }

    $('btn-toggle-theme').textContent = cfg.baseTheme === 'solarized-dark' ? '☀️' : '🌙';
    updateLineNumbers();
  }

  /* ========================================================================
     Vault Bootstrap & Connection Flow
     ======================================================================== */

  async function loadVault() {
    setSaveStatus('saving', 'Loading...');
    await window.TursoDB.initSchema();

    const [meta, notes] = await Promise.all([
      window.TursoDB.getAllMeta(),
      window.TursoDB.getAllNotes()
    ]);

    state.meta.vault_name = meta.vault_name || 'My Vault';
    state.meta.default_mode = meta.default_mode === 'outliner' ? 'outliner' : 'doc';

    if (meta.style_config) {
      try {
        state.styleConfig = sanitizeStyleConfig(JSON.parse(meta.style_config));
      } catch {
        state.styleConfig = createDefaultStyleConfig('solarized-dark');
      }
    } else {
      state.styleConfig = createDefaultStyleConfig('solarized-dark');
    }

    applyStyleConfig(state.styleConfig);
    $('vault-name-input').value = state.meta.vault_name;
    document.title = state.meta.vault_name;
    $('select-default-mode').value = state.meta.default_mode;

    state.notes.clear();
    for (const n of notes) {
      state.notes.set(n.id, n);
    }

    renderSidebar();
    setSaveStatus('', 'Synced');
    handleHashRoute();
  }

  function showConnectModal() {
    $('modal-connect').classList.remove('hidden');
    $('connect-error').classList.add('hidden');
  }

  async function connectWithCredentials(url, token) {
    const errEl = $('connect-error');
    errEl.classList.add('hidden');
    $('btn-connect-submit').disabled = true;
    $('btn-connect-submit').textContent = 'Connecting...';

    try {
      const normalized = window.TursoDB.normalizeUrl(url);
      if (!normalized.startsWith('http://') && !normalized.startsWith('https://')) {
        throw new Error('URL must start with libsql://, turso://, or https://');
      }
      await window.TursoDB.query('SELECT 1 AS ok;', [], { url: normalized, token });
      window.TursoDB.saveCredentials(normalized, token);
      $('modal-connect').classList.add('hidden');
      await loadVault();
      showToast('Connected to Turso database');
    } catch (err) {
      errEl.textContent = err.message || 'Connection failed.';
      errEl.classList.remove('hidden');
    } finally {
      $('btn-connect-submit').disabled = false;
      $('btn-connect-submit').textContent = 'Connect & Initialize';
    }
  }

  function handleConnectionJsonFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const url = parsed.url || parsed.tursoUrl || parsed.TURSO_DATABASE_URL;
        const token = parsed.token || parsed.authToken || parsed.TURSO_AUTH_TOKEN;
        if (!url || !token) throw new Error('JSON must contain "url" and "token" fields.');
        $('input-turso-url').value = url;
        $('input-turso-token').value = token;
        connectWithCredentials(url, token);
      } catch (err) {
        $('connect-error').textContent = err.message;
        $('connect-error').classList.remove('hidden');
      }
    };
    reader.readAsText(file);
  }

  /* ========================================================================
     Sidebar Rendering (Notes Tree, Folders, Tags)
     ======================================================================== */

  function renderSidebar() {
    const notesArr = [...state.notes.values()].sort((a, b) => b.updated_at - a.updated_at);
    const filter = state.sidebarFilterText.trim().toLowerCase();

    // Populate folder datalist
    const foldersSet = new Set();
    notesArr.forEach(n => {
      if (n.folder) foldersSet.add(n.folder);
    });
    const datalist = $('folder-datalist');
    datalist.innerHTML = '';
    [...foldersSet].sort().forEach(f => {
      const opt = document.createElement('option');
      opt.value = f;
      datalist.appendChild(opt);
    });

    // Filter notes
    const filtered = notesArr.filter(n => {
      if (state.activeTagFilter) {
        const tags = extractTags(n.content);
        if (!tags.includes(state.activeTagFilter)) return false;
      }
      if (filter) {
        return (
          n.title.toLowerCase().includes(filter) ||
          (n.content || '').toLowerCase().includes(filter) ||
          (n.folder || '').toLowerCase().includes(filter)
        );
      }
      return true;
    });

    // Group by folder
    const grouped = new Map();
    for (const note of filtered) {
      const folder = note.folder ? note.folder.trim() : '';
      if (!grouped.has(folder)) grouped.set(folder, []);
      grouped.get(folder).push(note);
    }

    const treeEl = $('note-tree');
    treeEl.innerHTML = '';

    const sortedFolders = [...grouped.keys()].sort((a, b) => {
      if (a === '') return -1;
      if (b === '') return 1;
      return a.localeCompare(b);
    });

    if (filtered.length === 0) {
      treeEl.innerHTML = '<div class="muted small" style="padding:6px;">No matching notes.</div>';
    } else {
      for (const folder of sortedFolders) {
        const list = grouped.get(folder);
        if (folder === '') {
          list.forEach(n => treeEl.appendChild(createNoteListItem(n)));
        } else {
          const groupDiv = document.createElement('div');
          groupDiv.className = 'folder-group';

          const label = document.createElement('div');
          label.className = 'folder-label';
          label.textContent = `📁 ${folder}`;

          const childrenDiv = document.createElement('div');
          childrenDiv.className = 'folder-children';
          list.forEach(n => childrenDiv.appendChild(createNoteListItem(n)));

          label.addEventListener('click', () => childrenDiv.classList.toggle('hidden'));
          groupDiv.appendChild(label);
          groupDiv.appendChild(childrenDiv);
          treeEl.appendChild(groupDiv);
        }
      }
    }

    // Render global tags
    const tagCounts = new Map();
    for (const n of notesArr) {
      for (const t of extractTags(n.content)) {
        tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
      }
    }

    const tagListEl = $('tag-list');
    tagListEl.innerHTML = '';
    const sortedTags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]);

    if (sortedTags.length === 0) {
      tagListEl.innerHTML = '<span class="muted small">No #tags yet</span>';
    } else {
      for (const [tag, count] of sortedTags) {
        const btn = document.createElement('button');
        btn.className = `tag-pill${state.activeTagFilter === tag ? ' active' : ''}`;
        btn.textContent = `#${tag} (${count})`;
        btn.addEventListener('click', () => {
          state.activeTagFilter = state.activeTagFilter === tag ? null : tag;
          renderSidebar();
        });
        tagListEl.appendChild(btn);
      }
    }
  }

  function createNoteListItem(note) {
    const btn = document.createElement('button');
    btn.className = `note-item${state.activeView === 'note' && state.activeNoteId === note.id ? ' active' : ''}`;
    const titleSpan = document.createElement('span');
    titleSpan.textContent = note.is_journal ? `📅 ${note.title}` : note.title;
    titleSpan.style.overflow = 'hidden';
    titleSpan.style.textOverflow = 'ellipsis';

    const badge = document.createElement('span');
    badge.className = 'note-mode-badge';
    badge.textContent = note.mode === 'outliner' ? '•' : '¶';
    badge.title = note.mode === 'outliner' ? 'Outliner Mode' : 'Document Mode';

    btn.appendChild(titleSpan);
    btn.appendChild(badge);
    btn.addEventListener('click', () => {
      openNote(note.id);
      if (window.innerWidth <= 768) $('left-sidebar').classList.add('collapsed');
    });
    return btn;
  }

  /* ========================================================================
     Right Sidebar: Backlinks & Outgoing Links
     ======================================================================== */

  function renderConnections() {
    const backlinksEl = $('backlinks-list');
    const outgoingEl = $('outgoing-list');
    backlinksEl.innerHTML = '';
    outgoingEl.innerHTML = '';

    const note = state.notes.get(state.activeNoteId);
    if (!note || state.activeView !== 'note') {
      $('backlinks-count').textContent = '0';
      $('outgoing-count').textContent = '0';
      return;
    }

    // Backlinks
    const targetLower = note.title.trim().toLowerCase();
    const backlinks = [];

    for (const other of state.notes.values()) {
      if (other.id === note.id) continue;
      const links = extractWikilinks(other.content).map(l => l.toLowerCase());
      if (links.includes(targetLower)) {
        const lines = (other.content || '').split('\n');
        const snippet = lines.find(l => l.toLowerCase().includes(`[[${targetLower}`)) || other.content.slice(0, 100);
        backlinks.push({ note: other, snippet });
      }
    }

    $('backlinks-count').textContent = String(backlinks.length);
    if (backlinks.length === 0) {
      backlinksEl.innerHTML = '<div class="muted small">No backlinks yet.</div>';
    } else {
      for (const bl of backlinks) {
        const card = document.createElement('div');
        card.className = 'backlink-card';
        card.innerHTML = `<div class="backlink-title"></div><div class="backlink-snippet"></div>`;
        card.querySelector('.backlink-title').textContent = bl.note.title;
        card.querySelector('.backlink-snippet').textContent = bl.snippet.trim();
        card.addEventListener('click', () => openNote(bl.note.id));
        backlinksEl.appendChild(card);
      }
    }

    // Outgoing Links
    const outgoing = extractWikilinks(note.content);
    $('outgoing-count').textContent = String(outgoing.length);
    if (outgoing.length === 0) {
      outgoingEl.innerHTML = '<div class="muted small">No outgoing [[links]].</div>';
    } else {
      for (const title of outgoing) {
        const existing = findNoteByTitle(title);
        const card = document.createElement('div');
        card.className = 'backlink-card';
        const titleDiv = document.createElement('div');
        titleDiv.className = 'backlink-title';
        titleDiv.textContent = existing ? existing.title : `${title} (create)`;
        if (!existing) titleDiv.style.color = 'var(--accent-orange)';
        card.appendChild(titleDiv);
        card.addEventListener('click', () => openOrCreateNoteByTitle(title));
        outgoingEl.appendChild(card);
      }
    }
  }

  /* ========================================================================
     View Management & CRUD
     ======================================================================== */

  function setVisibleView(viewName) {
    state.activeView = viewName;
    $('view-empty').classList.toggle('hidden', viewName !== 'empty');
    $('view-doc').classList.toggle('hidden', !(viewName === 'note' && getCurrentNote()?.mode === 'doc'));
    $('view-outliner').classList.toggle('hidden', !(viewName === 'note' && getCurrentNote()?.mode === 'outliner'));
    $('view-journals').classList.toggle('hidden', viewName !== 'journals');
    $('view-graph').classList.toggle('hidden', viewName !== 'graph');

    const isNote = viewName === 'note';
    $('note-title-input').classList.toggle('hidden', !isNote);
    $('note-folder-input').classList.toggle('hidden', !isNote);
    $('mode-switch').classList.toggle('hidden', !isNote);
    $('btn-copy-note').classList.toggle('hidden', !isNote);
    $('btn-delete-note').classList.toggle('hidden', !isNote);
    $('doc-view-switch').classList.toggle('hidden', !(isNote && getCurrentNote()?.mode === 'doc'));

    $('btn-journals-view').classList.toggle('active', viewName === 'journals');
    $('btn-graph-view').classList.toggle('active', viewName === 'graph');
  }

  function getCurrentNote() {
    return state.activeNoteId ? state.notes.get(state.activeNoteId) : null;
  }

  async function createNote({ title, folder = '', mode = null, content = '', is_journal = 0, journal_date = null } = {}) {
    let finalTitle = (title || 'Untitled Note').trim();
    let suffix = 2;
    while (findNoteByTitle(finalTitle)) {
      finalTitle = `${(title || 'Untitled Note').trim()} ${suffix++}`;
    }

    const note = {
      id: uuid(),
      title: finalTitle,
      folder,
      mode: mode || state.meta.default_mode || 'doc',
      content,
      is_journal: is_journal ? 1 : 0,
      journal_date,
      updated_at: Date.now()
    };

    state.notes.set(note.id, note);
    renderSidebar();
    setSaveStatus('saving', 'Saving...');
    try {
      await window.TursoDB.upsertNote(note);
      setSaveStatus('', 'Saved');
    } catch (err) {
      setSaveStatus('error', 'Save failed');
      showToast(`Error creating note: ${err.message}`);
    }
    await openNote(note.id);
    return note;
  }

  async function openOrCreateNoteByTitle(title) {
    const existing = findNoteByTitle(title);
    if (existing) {
      await openNote(existing.id);
    } else {
      await createNote({ title });
      showToast(`Created "${title}"`);
    }
  }

  async function openTodayJournal() {
    const dateStr = todayISO();
    const existing = findNoteByTitle(dateStr);
    if (existing) {
      await openNote(existing.id);
      return;
    }
    await createNote({
      title: dateStr,
      folder: 'Journals',
      mode: 'outliner',
      content: '',
      is_journal: 1,
      journal_date: dateStr
    });
  }

  async function openNote(noteId, pushHash = true) {
    const note = state.notes.get(noteId);
    if (!note) {
      setVisibleView('empty');
      return;
    }

    state.activeNoteId = note.id;
    state.zoomBlockId = null;
    state.editingBlockId = null;
    state.dirtyDocSinceOutliner = false;

    if (pushHash && location.hash !== `#note/${note.id}`) {
      history.replaceState(null, '', `#note/${note.id}`);
    }

    $('note-title-input').value = note.title;
    $('note-folder-input').value = note.folder || '';
    updateModeSwitchUI(note.mode);
    setVisibleView('note');
    renderSidebar();
    renderConnections();

    if (note.mode === 'doc') {
      $('doc-textarea').value = note.content || '';
      renderDocPreview();
      updateLineNumbers();
      if (state.docLayout === 'live') renderLiveEditor();
    } else {
      await loadOutlinerForNote(note);
    }
  }

  function updateModeSwitchUI(mode) {
    $('btn-mode-doc').classList.toggle('active', mode === 'doc');
    $('btn-mode-outliner').classList.toggle('active', mode === 'outliner');
    $('doc-view-switch').classList.toggle('hidden', mode !== 'doc');
    $('btn-live-source').classList.toggle('hidden', mode !== 'doc' || state.docLayout !== 'live');
    $('btn-lint-note').classList.toggle('hidden', mode !== 'doc');
  }

  async function switchActiveNoteMode(newMode) {
    const note = getCurrentNote();
    if (!note || note.mode === newMode) return;

    // Flush pending edits first
    clearTimeout(state.docSaveTimer);
    clearTimeout(state.outlinerSaveTimer);

    note.mode = newMode;
    note.updated_at = Date.now();
    updateModeSwitchUI(newMode);
    setVisibleView('note');
    renderSidebar();

    try {
      setSaveStatus('saving', 'Switching...');
      await window.TursoDB.upsertNote(note);

      if (newMode === 'outliner') {
        await loadOutlinerForNote(note, state.dirtyDocSinceOutliner);
        state.dirtyDocSinceOutliner = false;
      } else {
        $('doc-textarea').value = note.content || '';
        renderDocPreview();
        updateLineNumbers();
        if (state.docLayout === 'live') renderLiveEditor();
      }
      setSaveStatus('', 'Saved');
    } catch (err) {
      setSaveStatus('error', 'Sync error');
      showToast(err.message);
    }
  }

  async function deleteActiveNote() {
    const note = getCurrentNote();
    if (!note) return;
    if (!confirm(`Delete "${note.title}"? This cannot be undone.`)) return;

    state.notes.delete(note.id);
    state.activeNoteId = null;
    setVisibleView('empty');
    renderSidebar();
    renderConnections();

    try {
      await window.TursoDB.deleteNote(note.id);
      showToast(`Deleted "${note.title}"`);
    } catch (err) {
      showToast(`Delete failed: ${err.message}`);
    }
  }

  /* ========================================================================
     Document Mode (Obsidian-Like Editor + Wikilink Autocomplete)
     ======================================================================== */

  function renderDocPreview() {
    const note = getCurrentNote();
    if (!note) return;
    renderMarkdownToElement(note.content || '', $('doc-preview'));
  }

  function renderLiveEditor() {
    const note = getCurrentNote();
    if (!note) return;
    renderMarkdownToElement(note.content || '', $('doc-live-preview'));
    $('doc-live-preview').classList.toggle('source-mode', state.liveSourceMode);
  }

  function updateLineNumbers(enabled = state.styleConfig.editor.lineNumbers) {
    const textarea = $('doc-textarea');
    const gutter = $('doc-line-numbers');
    const visible = enabled && ['edit', 'split'].includes(state.docLayout);
    gutter.classList.toggle('hidden', !visible);
    $('view-doc').querySelector('.doc-editor-pane').classList.toggle('has-line-numbers', visible);
    if (!visible) return;
    const lineCount = textarea.value.split('\n').length;
    gutter.textContent = Array.from({ length: lineCount }, (_, index) => index + 1).join('\n');
    gutter.scrollTop = textarea.scrollTop;
  }

  function setDocLayout(layout) {
    state.docLayout = layout;
    $('view-doc').setAttribute('data-layout', layout);
    $('doc-live-preview').classList.toggle('hidden', layout !== 'live');
    $('btn-live-source').classList.toggle('hidden', layout !== 'live');
    $('btn-live-source').classList.toggle('active', state.liveSourceMode);
    $('doc-view-switch').querySelectorAll('[data-docview]').forEach(button => {
      button.classList.toggle('active', button.dataset.docview === layout);
    });
    if (layout === 'live') renderLiveEditor();
    else renderDocPreview();
    updateLineNumbers();
  }

  function applyLintToCurrentNote(showMessage = true) {
    const note = getCurrentNote();
    if (!note) return;
    const cleaned = lintMarkdown(note.content || '', state.styleConfig.linter);
    if (cleaned === note.content) {
      if (showMessage) showToast('No lint changes needed');
      return;
    }

    note.content = cleaned;
    $('doc-textarea').value = cleaned;
    renderDocPreview();
    if (state.docLayout === 'live') renderLiveEditor();
    updateLineNumbers();
    state.dirtyDocSinceOutliner = true;
    scheduleDocSave();
    if (showMessage) showToast('Markdown lint rules applied');
  }

  function scheduleDocSave() {
    const note = getCurrentNote();
    if (!note) return;
    setSaveStatus('saving', 'Saving...');
    clearTimeout(state.docSaveTimer);
    state.docSaveTimer = setTimeout(async () => {
      const docTextarea = $('doc-textarea');
      const liveEditor = $('doc-live-preview');
      if (state.styleConfig.linter.autoLintOnSave &&
          document.activeElement !== docTextarea &&
          document.activeElement !== liveEditor) {
        const cleaned = lintMarkdown(note.content || '', state.styleConfig.linter);
        if (cleaned !== note.content) {
          note.content = cleaned;
          docTextarea.value = cleaned;
          renderDocPreview();
          if (state.docLayout === 'live') renderLiveEditor();
        }
      }
      note.updated_at = Date.now();
      try {
        await window.TursoDB.upsertNote(note);
        setSaveStatus('', 'Saved');
        renderSidebar();
        renderConnections();
      } catch (err) {
        setSaveStatus('error', 'Error');
        showToast(`Save failed: ${err.message}`);
      }
    }, 600);
  }

  function updateWikilinkAutocomplete() {
    const ta = $('doc-textarea');
    const pos = ta.selectionStart;
    const before = ta.value.slice(0, pos);
    const match = before.match(/\[\[([^\]\n]*)$/);
    const menu = $('wikilink-autocomplete');

    if (!match) {
      state.autocomplete.open = false;
      menu.classList.add('hidden');
      return;
    }

    const query = match[1].toLowerCase();
    const matches = [...state.notes.values()]
      .map(n => n.title)
      .filter(t => t.toLowerCase().includes(query))
      .slice(0, 8);

    if (matches.length === 0) {
      state.autocomplete.open = false;
      menu.classList.add('hidden');
      return;
    }

    state.autocomplete = {
      open: true,
      startIdx: pos - match[1].length,
      items: matches,
      selectedIdx: 0
    };
    renderAutocompleteMenu();
  }

  function renderAutocompleteMenu() {
    const menu = $('wikilink-autocomplete');
    menu.innerHTML = '';
    state.autocomplete.items.forEach((title, idx) => {
      const div = document.createElement('div');
      div.className = `autocomplete-item${idx === state.autocomplete.selectedIdx ? ' selected' : ''}`;
      div.textContent = title;
      div.addEventListener('mousedown', e => {
        e.preventDefault();
        insertAutocompleteSelection(title);
      });
      menu.appendChild(div);
    });
    menu.classList.remove('hidden');
  }

  function insertAutocompleteSelection(title) {
    const ta = $('doc-textarea');
    const pos = ta.selectionStart;
    const before = ta.value.slice(0, state.autocomplete.startIdx);
    const after = ta.value.slice(pos);
    const closing = after.startsWith(']]') ? '' : ']]';
    ta.value = `${before}${title}${closing}${after}`;
    const nextPos = before.length + title.length + 2;
    ta.setSelectionRange(nextPos, nextPos);

    state.autocomplete.open = false;
    $('wikilink-autocomplete').classList.add('hidden');

    const note = getCurrentNote();
    if (note) {
      note.content = ta.value;
      state.dirtyDocSinceOutliner = true;
      renderDocPreview();
      if (state.docLayout === 'live') renderLiveEditor();
      scheduleDocSave();
    }
  }

  function replaceTextareaRange(textarea, start, end, replacement, selectionStart, selectionEnd = selectionStart) {
    textarea.value = `${textarea.value.slice(0, start)}${replacement}${textarea.value.slice(end)}`;
    textarea.setSelectionRange(selectionStart, selectionEnd);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function handleTextareaPairing(event, textarea) {
    const pairs = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'", '`': '`' };
    const closing = pairs[event.key];
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    if (event.key === "'" && start === end && start > 0 && !/\s/.test(textarea.value[start - 1])) {
      return false;
    }

    if (start === end && (Object.values(pairs).includes(event.key)) && textarea.value[start] === event.key) {
      event.preventDefault();
      textarea.setSelectionRange(start + 1, start + 1);
      return true;
    }

    if (closing) {
      const selected = textarea.value.slice(start, end);
      event.preventDefault();
      if (selected) {
        replaceTextareaRange(textarea, start, end, `${event.key}${selected}${closing}`, start + 1, end + 1);
      } else if (textarea.value[start] === closing) {
        replaceTextareaRange(textarea, start, end, event.key, start + 1);
      } else {
        replaceTextareaRange(textarea, start, end, `${event.key}${closing}`, start + 1);
      }
      return true;
    }
    return false;
  }

  function handleTextareaListEnter(event, textarea) {
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const lineStart = textarea.value.lastIndexOf('\n', start - 1) + 1;
    const lineEndIndex = textarea.value.indexOf('\n', end);
    const lineEnd = lineEndIndex === -1 ? textarea.value.length : lineEndIndex;
    const line = textarea.value.slice(lineStart, lineEnd);
    const match = line.match(/^([ \t]*)([-+*]|(\d+)([.)]))[ \t]+(.*)$/);
    if (!match) return false;

    event.preventDefault();
    const [, indent, marker, number, orderedPunctuation, itemText] = match;
    const taskMatch = itemText.match(/^\[([ xX])\][ \t]*/);
    const itemContent = taskMatch ? itemText.slice(taskMatch[0].length) : itemText;
    const isEmpty = !itemContent.trim();

    if (isEmpty) {
      const indentWidth = indent.replace(/\t/g, '  ').length;
      const previousLines = textarea.value.slice(0, lineStart).split('\n').reverse();
      const parent = previousLines
        .map(previousLine => previousLine.match(/^([ \t]*)([-+*]|\d+[.)])[ \t]+/))
        .find(previousMatch => previousMatch && previousMatch[1].replace(/\t/g, '  ').length < indentWidth);
      let replacement = '';
      if (parent) {
        replacement = `${parent[1]}${parent[2]} `;
      } else if (indentWidth > 0) {
        const outdent = indent.slice(0, Math.max(0, indent.length - 2));
        replacement = `${outdent}${marker} `;
      }
      replaceTextareaRange(textarea, lineStart, lineEnd, replacement, lineStart + replacement.length);
      return true;
    }

    const nextMarker = number ? `${Number(number) + 1}${orderedPunctuation}` : marker;
    const taskPrefix = taskMatch ? ' [ ]' : '';
    const prefix = `\n${indent}${nextMarker}${taskPrefix} `;
    replaceTextareaRange(textarea, start, end, prefix, start + prefix.length);
    return true;
  }

  function handleTextareaListIndent(event, textarea) {
    const start = textarea.selectionStart;
    const lineStart = textarea.value.lastIndexOf('\n', start - 1) + 1;
    const lineEndIndex = textarea.value.indexOf('\n', start);
    const lineEnd = lineEndIndex === -1 ? textarea.value.length : lineEndIndex;
    const line = textarea.value.slice(lineStart, lineEnd);
    const listMatch = line.match(/^([ \t]*)([-+*]|\d+[.)])[ \t]+/);
    if (!listMatch) return false;

    event.preventDefault();
    const indent = listMatch[1];
    if (event.shiftKey) {
      const removeLength = indent.endsWith('\t') ? 1 : Math.min(2, indent.length);
      if (!removeLength) return true;
      const removedBeforeCaret = Math.min(removeLength, Math.max(0, start - lineStart));
      textarea.value = `${textarea.value.slice(0, lineStart)}${indent.slice(removeLength)}${textarea.value.slice(lineStart + indent.length)}`;
      const next = Math.max(lineStart, start - removedBeforeCaret);
      textarea.setSelectionRange(next, next);
    } else {
      textarea.value = `${textarea.value.slice(0, lineStart)}  ${textarea.value.slice(lineStart)}`;
      textarea.setSelectionRange(start + 2, start + 2);
    }
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  function handleLiveEditorPairing(event, editor) {
    const pairs = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'", '`': '`' };
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return false;
    const range = selection.getRangeAt(0);
    if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return false;
    const nextCharacter = range.startContainer.nodeType === Node.TEXT_NODE
      ? range.startContainer.nodeValue[range.startOffset]
      : range.startContainer.childNodes[range.startOffset]?.textContent?.[0];
    if (range.collapsed && Object.values(pairs).includes(event.key) && nextCharacter === event.key) {
      event.preventDefault();
      range.setStart(range.startContainer, range.startOffset + 1);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
      return true;
    }

    const closing = pairs[event.key];
    if (event.key === "'" && range.collapsed) {
      const previousCharacter = range.startContainer.nodeType === Node.TEXT_NODE
        ? range.startContainer.nodeValue[range.startOffset - 1]
        : '';
      if (previousCharacter && !/\s/.test(previousCharacter)) return false;
    }

    if (closing) {
      event.preventDefault();
      const hadSelection = !range.collapsed;
      const selected = range.toString();
      range.deleteContents();
      const addClosing = hadSelection || nextCharacter !== closing;
      const content = document.createTextNode(`${event.key}${selected}${addClosing ? closing : ''}`);
      range.insertNode(content);
      range.setStart(content, selected.length + 1);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }
    return false;
  }

  function handleLiveEditorListIndent(event, editor) {
    if (event.key !== 'Tab') return false;
    const selection = window.getSelection();
    const anchor = selection?.anchorNode;
    const item = anchor?.nodeType === Node.ELEMENT_NODE
      ? anchor.closest('li')
      : anchor?.parentElement?.closest('li');
    if (!item || !editor.contains(item)) return false;

    event.preventDefault();
    const list = item.parentElement;
    if (event.shiftKey) {
      const parentItem = list.parentElement?.closest('li');
      if (!parentItem) return true;
      const parentList = parentItem.parentElement;
      parentList.insertBefore(item, parentItem.nextSibling);
      if (!list.children.length) list.remove();
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }

    const previousItem = item.previousElementSibling;
    if (!previousItem || previousItem.tagName !== 'LI') return true;
    let nestedList = [...previousItem.children].find(child => child.tagName === list.tagName);
    if (!nestedList) {
      nestedList = document.createElement(list.tagName.toLowerCase());
      previousItem.appendChild(nestedList);
    }
    nestedList.appendChild(item);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  /* ========================================================================
     Outliner Mode (Logseq-Like Hierarchical Block Tree)
     ======================================================================== */

  function parseMarkdownToBlocks(noteId, markdown) {
    const lines = (markdown || '').replace(/\r\n/g, '\n').split('\n');
    const blocks = [];
    const stack = []; // { indent, id }
    const siblingCounters = new Map(); // parentId|'root' -> count

    for (const rawLine of lines) {
      if (!rawLine.trim()) continue;
      const indentMatch = rawLine.match(/^(\s*)/);
      const indent = indentMatch ? indentMatch[1].replace(/\t/g, '  ').length : 0;
      let text = rawLine.trim();

      // Strip leading bullet markers
      text = text.replace(/^[-*+]\s+/, '');

      // Parse task prefix
      let task_state = null;
      if (/^\[ \]\s+/.test(text) || /^TODO\s+/.test(text)) {
        task_state = 'TODO';
        text = text.replace(/^(\[ \]|TODO)\s+/, '');
      } else if (/^\[x\]\s+/i.test(text) || /^DONE\s+/.test(text)) {
        task_state = 'DONE';
        text = text.replace(/^(\[x\]|DONE)\s+/i, '');
      }

      while (stack.length > 0 && stack[stack.length - 1].indent >= indent) {
        stack.pop();
      }
      const parent_id = stack.length > 0 ? stack[stack.length - 1].id : null;
      const key = parent_id || 'root';
      const order = ((siblingCounters.get(key) || 0) + 1) * 1000;
      siblingCounters.set(key, (siblingCounters.get(key) || 0) + 1);

      const id = uuid();
      blocks.push({
        id,
        note_id: noteId,
        parent_id,
        sort_order: order,
        content: text,
        collapsed: 0,
        task_state
      });
      stack.push({ indent, id });
    }

    if (blocks.length === 0) {
      blocks.push({
        id: uuid(),
        note_id: noteId,
        parent_id: null,
        sort_order: 1000,
        content: '',
        collapsed: 0,
        task_state: null
      });
    }
    return blocks;
  }

  function serializeBlocksToMarkdown(blocks) {
    const byParent = new Map();
    for (const b of blocks) {
      const k = b.parent_id || null;
      if (!byParent.has(k)) byParent.set(k, []);
      byParent.get(k).push(b);
    }
    for (const arr of byParent.values()) {
      arr.sort((a, b) => a.sort_order - b.sort_order);
    }

    const lines = [];
    function walk(parentId, depth) {
      const children = byParent.get(parentId) || [];
      for (const b of children) {
        const prefix = '  '.repeat(depth) + '- ';
        const taskPrefix = b.task_state === 'TODO' ? '[ ] ' : b.task_state === 'DONE' ? '[x] ' : '';
        const text = (b.content || '').replace(/\n/g, `\n${'  '.repeat(depth + 1)}`);
        lines.push(`${prefix}${taskPrefix}${text}`);
        walk(b.id, depth + 1);
      }
    }
    walk(null, 0);
    return lines.join('\n');
  }

  async function loadOutlinerForNote(note, forceReparseFromDoc = false) {
    $('outliner-tree').innerHTML = '<div class="muted small">Loading blocks...</div>';
    let blocks = forceReparseFromDoc ? [] : await window.TursoDB.getBlocks(note.id);

    if (blocks.length === 0) {
      blocks = parseMarkdownToBlocks(note.id, note.content);
      const md = serializeBlocksToMarkdown(blocks);
      note.content = md;
      await window.TursoDB.syncNoteBlocks(note.id, blocks, md, Date.now());
    }

    state.blocks = blocks;
    renderOutliner();
  }

  function getChildren(parentId) {
    return state.blocks
      .filter(b => (b.parent_id || null) === (parentId || null))
      .sort((a, b) => a.sort_order - b.sort_order);
  }

  function getBlockById(id) {
    return state.blocks.find(b => b.id === id) || null;
  }

  function getVisibleBlocksFlat(rootParentId = state.zoomBlockId) {
    const out = [];
    function walk(pid) {
      for (const b of getChildren(pid)) {
        out.push(b);
        if (!b.collapsed) walk(b.id);
      }
    }
    if (rootParentId) {
      const rootBlock = getBlockById(rootParentId);
      if (rootBlock) out.push(rootBlock);
    }
    walk(rootParentId || null);
    return out;
  }

  function scheduleOutlinerSave() {
    const note = getCurrentNote();
    if (!note) return;
    const md = serializeBlocksToMarkdown(state.blocks);
    note.content = md;
    setSaveStatus('saving', 'Saving...');
    clearTimeout(state.outlinerSaveTimer);
    state.outlinerSaveTimer = setTimeout(async () => {
      note.updated_at = Date.now();
      try {
        await window.TursoDB.syncNoteBlocks(note.id, state.blocks, md, note.updated_at);
        setSaveStatus('', 'Saved');
        renderSidebar();
        renderConnections();
      } catch (err) {
        setSaveStatus('error', 'Error');
        showToast(`Sync failed: ${err.message}`);
      }
    }, 600);
  }

  function renderOutlinerBreadcrumbs() {
    const bcEl = $('outliner-breadcrumbs');
    if (!state.zoomBlockId) {
      bcEl.classList.add('hidden');
      return;
    }
    const note = getCurrentNote();
    const chain = [];
    let curr = getBlockById(state.zoomBlockId);
    while (curr) {
      chain.unshift(curr);
      curr = curr.parent_id ? getBlockById(curr.parent_id) : null;
    }

    bcEl.innerHTML = '';
    const rootBtn = document.createElement('button');
    rootBtn.className = 'breadcrumb-btn';
    rootBtn.textContent = note ? note.title : 'Note';
    rootBtn.addEventListener('click', () => {
      state.zoomBlockId = null;
      renderOutliner();
    });
    bcEl.appendChild(rootBtn);

    chain.forEach((b, idx) => {
      const sep = document.createElement('span');
      sep.textContent = ' / ';
      sep.className = 'muted';
      bcEl.appendChild(sep);

      const btn = document.createElement('button');
      btn.className = 'breadcrumb-btn';
      btn.textContent = (b.content || 'Empty block').slice(0, 32);
      if (idx < chain.length - 1) {
        btn.addEventListener('click', () => {
          state.zoomBlockId = b.id;
          renderOutliner();
        });
      }
      bcEl.appendChild(btn);
    });

    bcEl.classList.remove('hidden');
  }

  function renderOutliner() {
    renderOutlinerBreadcrumbs();
    const container = $('outliner-tree');
    container.innerHTML = '';

    const ul = document.createElement('ul');
    ul.className = 'outliner-list';

    if (state.zoomBlockId) {
      const zoomed = getBlockById(state.zoomBlockId);
      if (zoomed) {
        ul.appendChild(buildBlockElement(zoomed, true));
      } else {
        state.zoomBlockId = null;
        getChildren(null).forEach(b => ul.appendChild(buildBlockElement(b)));
      }
    } else {
      getChildren(null).forEach(b => ul.appendChild(buildBlockElement(b)));
    }

    container.appendChild(ul);

    if (state.editingBlockId) {
      const activeInput = container.querySelector(`textarea[data-block-id="${state.editingBlockId}"]`);
      if (activeInput) {
        autoSizeTextarea(activeInput);
        activeInput.focus();
      }
    }
  }

  function autoSizeTextarea(ta) {
    ta.style.height = 'auto';
    ta.style.height = `${Math.max(28, ta.scrollHeight)}px`;
  }

  function buildBlockElement(block, isZoomRoot = false) {
    const li = document.createElement('li');
    const children = getChildren(block.id);

    const row = document.createElement('div');
    row.className = 'block-row';

    // Collapse Caret
    const caret = document.createElement('button');
    caret.className = `block-caret${children.length === 0 ? ' invisible' : ''}`;
    caret.textContent = block.collapsed && !isZoomRoot ? '▶' : '▼';
    caret.title = 'Collapse / Expand';
    caret.addEventListener('click', () => {
      block.collapsed = block.collapsed ? 0 : 1;
      scheduleOutlinerSave();
      renderOutliner();
    });
    row.appendChild(caret);

    // Bullet dot (click to zoom)
    const bulletBtn = document.createElement('button');
    bulletBtn.className = `block-bullet-btn${block.collapsed && children.length > 0 ? ' has-collapsed' : ''}`;
    bulletBtn.title = 'Click to focus (zoom) into this block';
    bulletBtn.innerHTML = '<span class="block-bullet-dot"></span>';
    bulletBtn.addEventListener('click', () => {
      state.zoomBlockId = state.zoomBlockId === block.id ? null : block.id;
      renderOutliner();
    });
    row.appendChild(bulletBtn);

    // Optional Task Checkbox
    if (block.task_state) {
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.className = 'block-task-box';
      cb.checked = block.task_state === 'DONE';
      cb.addEventListener('change', () => {
        block.task_state = cb.checked ? 'DONE' : 'TODO';
        scheduleOutlinerSave();
        renderOutliner();
      });
      row.appendChild(cb);
    }

    // Content Wrapper
    const contentWrap = document.createElement('div');
    contentWrap.className = 'block-content-wrap';

    if (state.editingBlockId === block.id) {
      const ta = document.createElement('textarea');
      ta.className = 'block-textarea';
      ta.dataset.blockId = block.id;
      ta.rows = 1;
      ta.value = block.content || '';
      ta.addEventListener('input', () => {
        block.content = ta.value;
        autoSizeTextarea(ta);
        scheduleOutlinerSave();
      });
      ta.addEventListener('keydown', e => handleBlockKeydown(e, block, ta));
      ta.addEventListener('blur', () => {
        setTimeout(() => {
          if (state.editingBlockId === block.id && document.activeElement?.dataset?.blockId !== block.id) {
            state.editingBlockId = null;
            renderOutliner();
          }
        }, 120);
      });
      contentWrap.appendChild(ta);
    } else {
      const disp = document.createElement('div');
      disp.className = `block-display markdown-body${block.task_state === 'DONE' ? ' is-done' : ''}`;
      if (block.content && block.content.trim()) {
        renderMarkdownToElement(block.content, disp);
      } else {
        disp.innerHTML = '<span class="muted small">Click to type...</span>';
      }
      disp.addEventListener('click', e => {
        if (e.target.closest('a[data-wikilink]') || e.target.closest('a[data-tag]')) return;
        state.editingBlockId = block.id;
        renderOutliner();
      });
      contentWrap.appendChild(disp);
    }

    row.appendChild(contentWrap);
    li.appendChild(row);

    if (children.length > 0 && (!block.collapsed || isZoomRoot)) {
      const childUl = document.createElement('ul');
      childUl.className = 'outliner-children';
      children.forEach(c => childUl.appendChild(buildBlockElement(c)));
      li.appendChild(childUl);
    }

    return li;
  }

  function indentBlock(block) {
    const siblings = getChildren(block.parent_id);
    const idx = siblings.findIndex(b => b.id === block.id);
    if (idx <= 0) return;
    const prevSibling = siblings[idx - 1];
    const targetChildren = getChildren(prevSibling.id);
    const lastOrder = targetChildren.length > 0 ? targetChildren[targetChildren.length - 1].sort_order : 0;

    block.parent_id = prevSibling.id;
    block.sort_order = lastOrder + 1000;
    prevSibling.collapsed = 0;
    scheduleOutlinerSave();
    renderOutliner();
  }

  function outdentBlock(block) {
    if (!block.parent_id) return;
    const parent = getBlockById(block.parent_id);
    if (!parent) return;

    const grandSiblings = getChildren(parent.parent_id);
    const pIdx = grandSiblings.findIndex(b => b.id === parent.id);
    const nextGrand = grandSiblings[pIdx + 1];
    const newOrder = nextGrand ? (parent.sort_order + nextGrand.sort_order) / 2 : parent.sort_order + 1000;

    block.parent_id = parent.parent_id || null;
    block.sort_order = newOrder;
    scheduleOutlinerSave();
    renderOutliner();
  }

  function moveBlockVertical(block, direction) {
    const siblings = getChildren(block.parent_id);
    const idx = siblings.findIndex(b => b.id === block.id);
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= siblings.length) return;

    const other = siblings[targetIdx];
    const temp = block.sort_order;
    block.sort_order = other.sort_order;
    other.sort_order = temp;
    scheduleOutlinerSave();
    renderOutliner();
  }

  function cycleBlockTask(block) {
    if (!block.task_state) block.task_state = 'TODO';
    else if (block.task_state === 'TODO') block.task_state = 'DONE';
    else block.task_state = null;
    scheduleOutlinerSave();
    renderOutliner();
  }

  function handleBlockKeydown(e, block, ta) {
    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) outdentBlock(block);
      else indentBlock(block);
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      cycleBlockTask(block);
      return;
    }

    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      moveBlockVertical(block, e.key === 'ArrowUp' ? -1 : 1);
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const pos = ta.selectionStart;
      const before = ta.value.slice(0, pos);
      const after = ta.value.slice(pos);
      block.content = before;

      const siblings = getChildren(block.parent_id);
      const idx = siblings.findIndex(b => b.id === block.id);
      const nextSib = siblings[idx + 1];
      const newOrder = nextSib ? (block.sort_order + nextSib.sort_order) / 2 : block.sort_order + 1000;

      const newBlock = {
        id: uuid(),
        note_id: block.note_id,
        parent_id: block.parent_id || null,
        sort_order: newOrder,
        content: after,
        collapsed: 0,
        task_state: block.task_state ? 'TODO' : null
      };
      state.blocks.push(newBlock);
      state.editingBlockId = newBlock.id;
      scheduleOutlinerSave();
      renderOutliner();
      return;
    }

    if (e.key === 'Backspace' && ta.selectionStart === 0 && ta.selectionEnd === 0) {
      const children = getChildren(block.id);
      if (children.length > 0 || state.blocks.length <= 1) return;

      const flat = getVisibleBlocksFlat();
      const idx = flat.findIndex(b => b.id === block.id);
      if (idx > 0) {
        e.preventDefault();
        const prev = flat[idx - 1];
        const prevLen = (prev.content || '').length;
        prev.content = (prev.content || '') + (block.content || '');
        state.blocks = state.blocks.filter(b => b.id !== block.id);
        state.editingBlockId = prev.id;
        scheduleOutlinerSave();
        renderOutliner();
        const nextTa = $('outliner-tree').querySelector(`textarea[data-block-id="${prev.id}"]`);
        if (nextTa) nextTa.setSelectionRange(prevLen, prevLen);
      }
      return;
    }

    if (e.key === 'ArrowUp' && ta.selectionStart === 0) {
      const flat = getVisibleBlocksFlat();
      const idx = flat.findIndex(b => b.id === block.id);
      if (idx > 0) {
        e.preventDefault();
        state.editingBlockId = flat[idx - 1].id;
        renderOutliner();
      }
    } else if (e.key === 'ArrowDown' && ta.selectionStart === ta.value.length) {
      const flat = getVisibleBlocksFlat();
      const idx = flat.findIndex(b => b.id === block.id);
      if (idx >= 0 && idx < flat.length - 1) {
        e.preventDefault();
        state.editingBlockId = flat[idx + 1].id;
        renderOutliner();
      }
    }
  }

  /* ========================================================================
     Journals Feed View
     ======================================================================== */

  function openJournalsView(pushHash = true) {
    if (pushHash) history.replaceState(null, '', '#journals');
    setVisibleView('journals');
    renderSidebar();
    renderConnections();

    const listEl = $('journals-list');
    listEl.innerHTML = '';

    const journals = [...state.notes.values()]
      .filter(n => n.is_journal)
      .sort((a, b) => (b.journal_date || b.title).localeCompare(a.journal_date || a.title));

    if (journals.length === 0) {
      listEl.innerHTML = '<div class="muted">No journal entries yet. Click "+ Open Today" to start.</div>';
      return;
    }

    for (const j of journals) {
      const card = document.createElement('article');
      card.className = 'journal-card';

      const header = document.createElement('div');
      header.className = 'journal-card-header';

      const title = document.createElement('span');
      title.className = 'journal-card-title';
      title.textContent = j.title;
      title.addEventListener('click', () => openNote(j.id));

      const editBtn = document.createElement('button');
      editBtn.className = 'btn btn-sm';
      editBtn.textContent = 'Edit';
      editBtn.addEventListener('click', () => openNote(j.id));

      header.appendChild(title);
      header.appendChild(editBtn);

      const body = document.createElement('div');
      body.className = 'markdown-body';
      renderMarkdownToElement(j.content || '_Empty journal entry_', body);

      card.appendChild(header);
      card.appendChild(body);
      listEl.appendChild(card);
    }
  }

  /* ========================================================================
     D3 Interactive Knowledge Graph View
     ======================================================================== */

  let graphZoomBehavior = null;

  function openGraphView(pushHash = true) {
    if (pushHash) history.replaceState(null, '', '#graph');
    setVisibleView('graph');
    renderSidebar();
    renderConnections();

    const svgEl = $('graph-svg');
    if (!window.d3) {
      svgEl.innerHTML = '';
      return;
    }

    const d3 = window.d3;
    const width = svgEl.clientWidth || 800;
    const height = svgEl.clientHeight || 550;

    const nodesMap = new Map();
    const links = [];

    for (const note of state.notes.values()) {
      nodesMap.set(note.title.toLowerCase(), {
        id: note.title.toLowerCase(),
        noteId: note.id,
        label: note.title,
        ghost: false
      });
    }

    for (const note of state.notes.values()) {
      const srcKey = note.title.toLowerCase();
      for (const targetTitle of extractWikilinks(note.content)) {
        const tgtKey = targetTitle.toLowerCase();
        if (!nodesMap.has(tgtKey)) {
          nodesMap.set(tgtKey, {
            id: tgtKey,
            noteId: null,
            label: targetTitle,
            ghost: true
          });
        }
        links.push({ source: srcKey, target: tgtKey });
      }
    }

    const nodes = [...nodesMap.values()];
    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const g = svg.append('g');
    graphZoomBehavior = d3.zoom().scaleExtent([0.2, 4]).on('zoom', e => g.attr('transform', e.transform));
    svg.call(graphZoomBehavior);

    const styles = getComputedStyle(document.documentElement);
    const linkColor = styles.getPropertyValue('--border-color').trim() || '#586e75';
    const nodeColor = styles.getPropertyValue('--accent-blue').trim() || '#268bd2';
    const ghostColor = styles.getPropertyValue('--accent-orange').trim() || '#cb4b16';
    const textColor = styles.getPropertyValue('--text-emphasis').trim() || '#93a1a1';

    const simulation = d3
      .forceSimulation(nodes)
      .force('link', d3.forceLink(links).id(d => d.id).distance(95))
      .force('charge', d3.forceManyBody().strength(-240))
      .force('center', d3.forceCenter(width / 2, height / 2))
      .force('collide', d3.forceCollide(26));

    const link = g
      .append('g')
      .attr('stroke', linkColor)
      .attr('stroke-opacity', 0.55)
      .selectAll('line')
      .data(links)
      .join('line')
      .attr('stroke-width', 1.4);

    const node = g
      .append('g')
      .selectAll('g')
      .data(nodes)
      .join('g')
      .style('cursor', 'pointer')
      .call(
        d3
          .drag()
          .on('start', (event, d) => {
            if (!event.active) simulation.alphaTarget(0.3).restart();
            d.fx = d.x;
            d.fy = d.y;
          })
          .on('drag', (event, d) => {
            d.fx = event.x;
            d.fy = event.y;
          })
          .on('end', (event, d) => {
            if (!event.active) simulation.alphaTarget(0);
            d.fx = null;
            d.fy = null;
          })
      );

    node
      .append('circle')
      .attr('r', d => (d.ghost ? 6 : 8))
      .attr('fill', d => (d.ghost ? ghostColor : nodeColor))
      .on('click', (_, d) => {
        if (d.noteId) openNote(d.noteId);
        else openOrCreateNoteByTitle(d.label);
      });

    node
      .append('text')
      .text(d => d.label)
      .attr('x', 12)
      .attr('y', 4)
      .attr('fill', textColor)
      .attr('font-size', '12px');

    simulation.on('tick', () => {
      link
        .attr('x1', d => d.source.x)
        .attr('y1', d => d.source.y)
        .attr('x2', d => d.target.x)
        .attr('y2', d => d.target.y);
      node.attr('transform', d => `translate(${d.x},${d.y})`);
    });
  }

  /* ========================================================================
     Quick Search Modal (Ctrl+K)
     ======================================================================== */

  function openQuickSearch() {
    $('modal-search').classList.remove('hidden');
    const inp = $('quick-search-input');
    inp.value = '';
    renderQuickSearchResults('');
    setTimeout(() => inp.focus(), 20);
  }

  function renderQuickSearchResults(query) {
    const q = query.trim().toLowerCase();
    const matches = [...state.notes.values()]
      .filter(n => !q || n.title.toLowerCase().includes(q) || (n.content || '').toLowerCase().includes(q))
      .sort((a, b) => b.updated_at - a.updated_at)
      .slice(0, 12);

    state.quickSearch = { items: matches, selectedIdx: 0 };
    const listEl = $('quick-search-results');
    listEl.innerHTML = '';

    if (matches.length === 0 && q) {
      const createItem = document.createElement('div');
      createItem.className = 'quick-result-item selected';
      createItem.textContent = `+ Create note "${query.trim()}"`;
      createItem.addEventListener('click', () => {
        $('modal-search').classList.add('hidden');
        createNote({ title: query.trim() });
      });
      listEl.appendChild(createItem);
      return;
    }

    matches.forEach((n, idx) => {
      const div = document.createElement('div');
      div.className = `quick-result-item${idx === state.quickSearch.selectedIdx ? ' selected' : ''}`;
      div.innerHTML = `<span></span><span class="muted small"></span>`;
      div.children[0].textContent = n.title;
      div.children[1].textContent = n.folder || (n.mode === 'outliner' ? 'Outliner' : 'Document');
      div.addEventListener('click', () => {
        $('modal-search').classList.add('hidden');
        openNote(n.id);
      });
      listEl.appendChild(div);
    });
  }

  /* ========================================================================
     Appearance Modal UI Logic (Fonts, Per-Heading Borders/Colors, Import/Export)
     ======================================================================== */

  function openAppearanceModal() {
    state.draftStyleConfig = cloneDeep(state.styleConfig);
    state.activeHeadingTab = 'h1';
    populateAppearanceUI();
    $('modal-appearance').classList.remove('hidden');
  }

  function populateFontSuggestions(cfg) {
    const dl = $('font-family-suggestions');
    dl.innerHTML = '';
    const suggestions = [
      ...extractFontFamiliesFromGoogleUrls(cfg.googleFonts),
      'system-ui, -apple-system, sans-serif',
      'Georgia, serif',
      '"Palatino Linotype", Palatino, serif',
      'ui-monospace, SFMono-Regular, Menlo, monospace'
    ];
    [...new Set(suggestions)].forEach(f => {
      const opt = document.createElement('option');
      opt.value = f;
      dl.appendChild(opt);
    });
  }

  function populateAppearanceUI() {
    const cfg = state.draftStyleConfig;

    // Base theme buttons
    $('btn-theme-dark').classList.toggle('active', cfg.baseTheme === 'solarized-dark');
    $('btn-theme-light').classList.toggle('active', cfg.baseTheme === 'solarized-light');

    // Google Fonts list
    const gList = $('gfont-list');
    gList.innerHTML = '';
    cfg.googleFonts.forEach((url, idx) => {
      const li = document.createElement('li');
      li.className = 'gfont-item';
      const span = document.createElement('span');
      span.className = 'gfont-url-text';
      span.textContent = url;
      span.title = url;

      const del = document.createElement('button');
      del.className = 'btn btn-sm';
      del.type = 'button';
      del.textContent = 'Remove';
      del.addEventListener('click', () => {
        cfg.googleFonts.splice(idx, 1);
        applyStyleConfig(cfg);
        populateAppearanceUI();
      });

      li.appendChild(span);
      li.appendChild(del);
      gList.appendChild(li);
    });

    populateFontSuggestions(cfg);

    // Global fonts
    $('input-font-body').value = cfg.fonts.body || '';
    $('input-font-heading').value = cfg.fonts.heading || '';
    $('input-font-mono').value = cfg.fonts.mono || '';

    $('lint-auto').checked = cfg.linter.autoLintOnSave;
    $('lint-trailing-whitespace').checked = cfg.linter.trimTrailingWhitespace;
    $('lint-collapse-blank-lines').checked = cfg.linter.collapseBlankLines;
    $('lint-final-newline').checked = cfg.linter.finalNewline;
    $('lint-heading-space').checked = cfg.linter.headingSpace;
    $('editor-line-numbers').checked = cfg.editor.lineNumbers;

    populateHeadingLevelControls();
  }

  function populateHeadingLevelControls() {
    const cfg = state.draftStyleConfig;
    const h = state.activeHeadingTab;
    const hCfg = cfg.headings[h];

    $('heading-level-tabs').querySelectorAll('[data-hlevel]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.hlevel === h);
    });

    $('h-input-font').value = hCfg.font || '';
    $('h-input-color-hex').value = hCfg.color || '';
    $('h-input-color').value = /^#[0-9a-f]{6}$/i.test(hCfg.color) ? hCfg.color : '#93a1a1';

    // Top border
    $('h-btop-enabled').checked = !!hCfg.borderTop.enabled;
    $('h-btop-width').value = hCfg.borderTop.width || '1px';
    $('h-btop-style').value = hCfg.borderTop.style || 'solid';
    $('h-btop-match').checked = hCfg.borderTop.matchTextColor !== false;
    $('h-btop-color').value = /^#[0-9a-f]{6}$/i.test(hCfg.borderTop.color) ? hCfg.borderTop.color : '#586e75';
    $('h-btop-color').disabled = $('h-btop-match').checked;

    // Bottom border
    $('h-bbot-enabled').checked = !!hCfg.borderBottom.enabled;
    $('h-bbot-width').value = hCfg.borderBottom.width || '1px';
    $('h-bbot-style').value = hCfg.borderBottom.style || 'solid';
    $('h-bbot-match').checked = hCfg.borderBottom.matchTextColor !== false;
    $('h-bbot-color').value = /^#[0-9a-f]{6}$/i.test(hCfg.borderBottom.color) ? hCfg.borderBottom.color : '#586e75';
    $('h-bbot-color').disabled = $('h-bbot-match').checked;
  }

  function syncDraftHeadingFromInputs() {
    const cfg = state.draftStyleConfig;
    const hCfg = cfg.headings[state.activeHeadingTab];

    hCfg.font = $('h-input-font').value.trim();
    hCfg.color = $('h-input-color-hex').value.trim();

    hCfg.borderTop = {
      enabled: $('h-btop-enabled').checked,
      width: $('h-btop-width').value,
      style: $('h-btop-style').value,
      matchTextColor: $('h-btop-match').checked,
      color: $('h-btop-color').value
    };
    $('h-btop-color').disabled = hCfg.borderTop.matchTextColor;

    hCfg.borderBottom = {
      enabled: $('h-bbot-enabled').checked,
      width: $('h-bbot-width').value,
      style: $('h-bbot-style').value,
      matchTextColor: $('h-bbot-match').checked,
      color: $('h-bbot-color').value
    };
    $('h-bbot-color').disabled = hCfg.borderBottom.matchTextColor;

    applyStyleConfig(cfg);
  }

  async function saveStyleConfigToDB(cfg) {
    state.styleConfig = sanitizeStyleConfig(cfg);
    applyStyleConfig(state.styleConfig);
    setSaveStatus('saving', 'Saving...');
    try {
      await window.TursoDB.setMeta('style_config', JSON.stringify(state.styleConfig));
      setSaveStatus('', 'Saved');
      showToast('Style preferences saved to Turso');
    } catch (err) {
      setSaveStatus('error', 'Error');
      showToast(`Failed to save styles: ${err.message}`);
    }
  }

  /* ========================================================================
     Export Vault as Markdown .zip
     ======================================================================== */

  async function exportVaultZip() {
    if (!window.JSZip) {
      showToast('JSZip library not loaded');
      return;
    }
    const zip = new window.JSZip();
    for (const note of state.notes.values()) {
      const safeTitle = note.title.replace(/[<>:"/\\|?*]+/g, '_');
      const folderPrefix = note.folder ? `${note.folder.replace(/^\/+|\/+$/g, '')}/` : '';
      zip.file(`${folderPrefix}${safeTitle}.md`, note.content || '');
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${state.meta.vault_name.replace(/\s+/g, '-').toLowerCase()}-notes.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Vault exported as .zip');
  }

  /* ========================================================================
     Routing & Global Event Bindings
     ======================================================================== */

  function handleHashRoute() {
    const hash = location.hash || '';
    if (hash === '#journals') {
      openJournalsView(false);
    } else if (hash === '#graph') {
      openGraphView(false);
    } else if (hash.startsWith('#note/')) {
      const id = hash.slice(6);
      if (state.notes.has(id)) openNote(id, false);
      else setVisibleView('empty');
    } else if (state.notes.size > 0) {
      const first = [...state.notes.values()].sort((a, b) => b.updated_at - a.updated_at)[0];
      openNote(first.id, true);
    } else {
      setVisibleView('empty');
    }
  }

  function bindEvents() {
    window.addEventListener('hashchange', handleHashRoute);

    // Global delegated clicks for wikilinks & #tags inside rendered Markdown
    document.addEventListener('click', e => {
      const wl = e.target.closest('a[data-wikilink]');
      if (wl) {
        e.preventDefault();
        openOrCreateNoteByTitle(wl.dataset.wikilink);
        return;
      }
      const tagLink = e.target.closest('a[data-tag]');
      if (tagLink) {
        e.preventDefault();
        const tag = tagLink.dataset.tag;
        state.activeTagFilter = state.activeTagFilter === tag ? null : tag;
        renderSidebar();
        showToast(state.activeTagFilter ? `Filtered by #${tag}` : 'Cleared tag filter');
      }
    });

    // Close modals
    document.querySelectorAll('[data-close-modal]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.closeModal;
        $(id).classList.add('hidden');
        if (id === 'modal-appearance') {
          applyStyleConfig(state.styleConfig); // Revert unsaved live preview
        }
      });
    });

    // Connection Modal
    $('connect-form').addEventListener('submit', e => {
      e.preventDefault();
      connectWithCredentials($('input-turso-url').value, $('input-turso-token').value);
    });
    $('connect-file-input').addEventListener('change', e => handleConnectionJsonFile(e.target.files[0]));
    const dz = $('connect-dropzone');
    dz.addEventListener('dragover', e => {
      e.preventDefault();
      dz.classList.add('dragover');
    });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', e => {
      e.preventDefault();
      dz.classList.remove('dragover');
      handleConnectionJsonFile(e.dataTransfer.files[0]);
    });

    // Vault Name Rename (persists in vault_meta)
    $('vault-name-input').addEventListener('change', async e => {
      const name = e.target.value.trim() || 'My Vault';
      state.meta.vault_name = name;
      e.target.value = name;
      document.title = name;
      await window.TursoDB.setMeta('vault_name', name);
      showToast('Vault renamed');
    });

    // Sidebar Controls
    $('btn-new-note').addEventListener('click', () => createNote());
    $('btn-empty-new').addEventListener('click', () => createNote());
    $('btn-today').addEventListener('click', openTodayJournal);
    $('btn-empty-today').addEventListener('click', openTodayJournal);
    $('btn-journals-today').addEventListener('click', openTodayJournal);
    $('btn-journals-view').addEventListener('click', () => openJournalsView(true));
    $('btn-graph-view').addEventListener('click', () => openGraphView(true));
    $('btn-quick-search').addEventListener('click', openQuickSearch);

    $('sidebar-filter').addEventListener('input', e => {
      state.sidebarFilterText = e.target.value;
      renderSidebar();
    });

    $('btn-toggle-left').addEventListener('click', () => $('left-sidebar').classList.toggle('collapsed'));
    $('btn-close-left').addEventListener('click', () => $('left-sidebar').classList.add('collapsed'));
    $('btn-toggle-right').addEventListener('click', () => $('right-sidebar').classList.toggle('collapsed'));
    $('btn-close-right').addEventListener('click', () => $('right-sidebar').classList.add('collapsed'));

    // Quick Solarized Light/Dark Toggle
    $('btn-toggle-theme').addEventListener('click', () => {
      const next = state.styleConfig.baseTheme === 'solarized-dark' ? 'solarized-light' : 'solarized-dark';
      const updated = cloneDeep(state.styleConfig);
      updated.baseTheme = next;
      saveStyleConfigToDB(updated);
    });

    // Topbar Note Header Controls
    $('note-title-input').addEventListener('change', async e => {
      const note = getCurrentNote();
      if (!note) return;
      const newTitle = e.target.value.trim();
      if (!newTitle) {
        e.target.value = note.title;
        return;
      }
      const conflict = findNoteByTitle(newTitle);
      if (conflict && conflict.id !== note.id) {
        showToast('A note with that title already exists.');
        e.target.value = note.title;
        return;
      }
      note.title = newTitle;
      note.updated_at = Date.now();
      await window.TursoDB.upsertNote(note);
      renderSidebar();
      renderConnections();
    });

    $('note-folder-input').addEventListener('change', async e => {
      const note = getCurrentNote();
      if (!note) return;
      note.folder = e.target.value.trim();
      note.updated_at = Date.now();
      await window.TursoDB.upsertNote(note);
      renderSidebar();
    });

    $('btn-mode-doc').addEventListener('click', () => switchActiveNoteMode('doc'));
    $('btn-mode-outliner').addEventListener('click', () => switchActiveNoteMode('outliner'));
    $('btn-delete-note').addEventListener('click', deleteActiveNote);
    $('btn-copy-note').addEventListener('click', async () => {
      const note = getCurrentNote();
      if (!note) return;
      try {
        await navigator.clipboard.writeText(note.content || '');
        showToast('Note copied to clipboard');
      } catch (err) {
        showToast(`Could not copy note: ${err.message || 'Clipboard access denied'}`);
      }
    });

    // Document Sub-View Toggle (Edit / Split / Preview)
    $('doc-view-switch').querySelectorAll('[data-docview]').forEach(btn => {
      btn.addEventListener('click', () => {
        setDocLayout(btn.dataset.docview);
      });
    });
    $('btn-lint-note').addEventListener('click', () => applyLintToCurrentNote());

    // Document Editor Textarea
    const docTa = $('doc-textarea');
    const liveEditor = $('doc-live-preview');
    docTa.addEventListener('input', () => {
      const note = getCurrentNote();
      if (!note) return;
      note.content = docTa.value;
      state.dirtyDocSinceOutliner = true;
      renderDocPreview();
      updateLineNumbers();
      updateWikilinkAutocomplete();
      scheduleDocSave();
    });

    docTa.addEventListener('keydown', e => {
      if (state.autocomplete.open) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          state.autocomplete.selectedIdx = (state.autocomplete.selectedIdx + 1) % state.autocomplete.items.length;
          renderAutocompleteMenu();
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          state.autocomplete.selectedIdx =
            (state.autocomplete.selectedIdx - 1 + state.autocomplete.items.length) % state.autocomplete.items.length;
          renderAutocompleteMenu();
          return;
        }
        if (e.key === 'Enter' || e.key === 'Tab') {
          e.preventDefault();
          insertAutocompleteSelection(state.autocomplete.items[state.autocomplete.selectedIdx]);
          return;
        }
        if (e.key === 'Escape') {
          state.autocomplete.open = false;
          $('wikilink-autocomplete').classList.add('hidden');
          return;
        }
      }

      if ((e.metaKey || e.ctrlKey) && ['b', 'i'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        const marker = e.key.toLowerCase() === 'b' ? '**' : '*';
        const start = docTa.selectionStart;
        const end = docTa.selectionEnd;
        const selected = docTa.value.slice(start, end);
        const replacement = selected ? `${marker}${selected}${marker}` : `${marker}${marker}`;
        replaceTextareaRange(docTa, start, end, replacement, start + marker.length, start + marker.length + selected.length);
        return;
      }

      if (handleTextareaPairing(e, docTa)) return;
      if (e.key === 'Enter' && handleTextareaListEnter(e, docTa)) return;

      if (e.key === 'Tab') {
        if (handleTextareaListIndent(e, docTa)) return;
        e.preventDefault();
        if (e.shiftKey) return;
        const start = docTa.selectionStart;
        const end = docTa.selectionEnd;
        docTa.value = docTa.value.slice(0, start) + '  ' + docTa.value.slice(end);
        docTa.setSelectionRange(start + 2, start + 2);
        docTa.dispatchEvent(new Event('input'));
      }
    });
    docTa.addEventListener('blur', () => scheduleDocSave());
    docTa.addEventListener('scroll', () => {
      $('doc-line-numbers').scrollTop = docTa.scrollTop;
    });

    liveEditor.addEventListener('input', () => {
      const note = getCurrentNote();
      if (!note) return;
      note.content = serializeLiveEditor(liveEditor);
      docTa.value = note.content;
      state.dirtyDocSinceOutliner = true;
      scheduleDocSave();
    });
    liveEditor.addEventListener('blur', () => scheduleDocSave());

    liveEditor.addEventListener('keydown', e => {
      if (handleLiveEditorListIndent(e, liveEditor)) return;
      handleLiveEditorPairing(e, liveEditor);
    });
    $('btn-live-source').addEventListener('click', () => {
      state.liveSourceMode = !state.liveSourceMode;
      liveEditor.classList.toggle('source-mode', state.liveSourceMode);
      $('btn-live-source').setAttribute('aria-pressed', String(state.liveSourceMode));
    });

    document.addEventListener('click', async e => {
      const button = e.target.closest('[data-copy-code]');
      if (!button) return;
      const code = button.closest('.code-block-container')?.querySelector('pre code');
      if (!code) return;
      try {
        await navigator.clipboard.writeText(code.textContent);
        showToast('Code copied to clipboard');
      } catch (err) {
        showToast(`Could not copy code: ${err.message || 'Clipboard access denied'}`);
      }
    });

    // Outliner Toolbar Buttons (for mouse & mobile users)
    const activeBlock = () => getBlockById(state.editingBlockId) || state.blocks[0];
    $('btn-out-indent').addEventListener('mousedown', e => {
      e.preventDefault();
      const b = activeBlock();
      if (b) indentBlock(b);
    });
    $('btn-out-outdent').addEventListener('mousedown', e => {
      e.preventDefault();
      const b = activeBlock();
      if (b) outdentBlock(b);
    });
    $('btn-out-up').addEventListener('mousedown', e => {
      e.preventDefault();
      const b = activeBlock();
      if (b) moveBlockVertical(b, -1);
    });
    $('btn-out-down').addEventListener('mousedown', e => {
      e.preventDefault();
      const b = activeBlock();
      if (b) moveBlockVertical(b, 1);
    });
    $('btn-out-task').addEventListener('mousedown', e => {
      e.preventDefault();
      const b = activeBlock();
      if (b) cycleBlockTask(b);
    });
    $('btn-out-add').addEventListener('click', () => {
      const note = getCurrentNote();
      if (!note) return;
      const siblings = getChildren(state.zoomBlockId || null);
      const lastOrder = siblings.length > 0 ? siblings[siblings.length - 1].sort_order : 0;
      const nb = {
        id: uuid(),
        note_id: note.id,
        parent_id: state.zoomBlockId || null,
        sort_order: lastOrder + 1000,
        content: '',
        collapsed: 0,
        task_state: null
      };
      state.blocks.push(nb);
      state.editingBlockId = nb.id;
      scheduleOutlinerSave();
      renderOutliner();
    });

    // Graph Reset Zoom
    $('btn-graph-reset').addEventListener('click', () => {
      if (window.d3 && graphZoomBehavior) {
        window.d3.select('#graph-svg').transition().duration(300).call(graphZoomBehavior.transform, window.d3.zoomIdentity);
      }
    });

    // Quick Search Modal Events
    $('modal-search').addEventListener('click', e => {
      if (e.target === $('modal-search')) $('modal-search').classList.add('hidden');
    });
    $('quick-search-input').addEventListener('input', e => renderQuickSearchResults(e.target.value));
    $('quick-search-input').addEventListener('keydown', e => {
      const items = state.quickSearch.items;
      if (e.key === 'Escape') {
        $('modal-search').classList.add('hidden');
      } else if (e.key === 'ArrowDown' && items.length) {
        e.preventDefault();
        state.quickSearch.selectedIdx = (state.quickSearch.selectedIdx + 1) % items.length;
        renderQuickSearchResults(e.target.value);
      } else if (e.key === 'ArrowUp' && items.length) {
        e.preventDefault();
        state.quickSearch.selectedIdx = (state.quickSearch.selectedIdx - 1 + items.length) % items.length;
        renderQuickSearchResults(e.target.value);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        $('modal-search').classList.add('hidden');
        if (items.length) openNote(items[state.quickSearch.selectedIdx].id);
        else if (e.target.value.trim()) createNote({ title: e.target.value.trim() });
      }
    });

    // Global Keyboard Shortcuts
    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openQuickSearch();
      }
    });

    // Appearance Modal Events
    $('btn-appearance').addEventListener('click', openAppearanceModal);

    $('btn-theme-dark').addEventListener('click', () => {
      state.draftStyleConfig.baseTheme = 'solarized-dark';
      applyStyleConfig(state.draftStyleConfig);
      populateAppearanceUI();
    });
    $('btn-theme-light').addEventListener('click', () => {
      state.draftStyleConfig.baseTheme = 'solarized-light';
      applyStyleConfig(state.draftStyleConfig);
      populateAppearanceUI();
    });

    $('btn-add-gfont').addEventListener('click', () => {
      const url = $('input-gfont-url').value.trim();
      if (url.length > 500) {
        showToast('Google Fonts URLs must be 500 characters or fewer');
        return;
      }
      if (!url.startsWith('https://fonts.googleapis.com/css')) {
        showToast('URL must start with https://fonts.googleapis.com/css');
        return;
      }
      if (!state.draftStyleConfig.googleFonts.includes(url)) {
        state.draftStyleConfig.googleFonts.push(url);
      }
      $('input-gfont-url').value = '';
      applyStyleConfig(state.draftStyleConfig);
      populateAppearanceUI();
    });

    [
      ['lint-auto', 'autoLintOnSave'],
      ['lint-trailing-whitespace', 'trimTrailingWhitespace'],
      ['lint-collapse-blank-lines', 'collapseBlankLines'],
      ['lint-final-newline', 'finalNewline'],
      ['lint-heading-space', 'headingSpace']
    ].forEach(([id, key]) => {
      $(id).addEventListener('change', e => {
        state.draftStyleConfig.linter[key] = e.target.checked;
      });
    });

    $('editor-line-numbers').addEventListener('change', e => {
      state.draftStyleConfig.editor.lineNumbers = e.target.checked;
      updateLineNumbers(e.target.checked);
    });

    $('input-font-body').addEventListener('input', e => {
      state.draftStyleConfig.fonts.body = e.target.value.trim();
      applyStyleConfig(state.draftStyleConfig);
    });
    $('input-font-heading').addEventListener('input', e => {
      state.draftStyleConfig.fonts.heading = e.target.value.trim();
      applyStyleConfig(state.draftStyleConfig);
    });
    $('input-font-mono').addEventListener('input', e => {
      state.draftStyleConfig.fonts.mono = e.target.value.trim();
      applyStyleConfig(state.draftStyleConfig);
    });

    $('heading-level-tabs').querySelectorAll('[data-hlevel]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeHeadingTab = btn.dataset.hlevel;
        populateHeadingLevelControls();
      });
    });

    $('h-input-color').addEventListener('input', e => {
      $('h-input-color-hex').value = e.target.value;
      syncDraftHeadingFromInputs();
    });
    $('h-btn-clear-color').addEventListener('click', () => {
      $('h-input-color-hex').value = '';
      syncDraftHeadingFromInputs();
    });

    [
      'h-input-font',
      'h-input-color-hex',
      'h-btop-enabled',
      'h-btop-width',
      'h-btop-style',
      'h-btop-match',
      'h-btop-color',
      'h-bbot-enabled',
      'h-bbot-width',
      'h-bbot-style',
      'h-bbot-match',
      'h-bbot-color'
    ].forEach(id => {
      $(id).addEventListener('input', syncDraftHeadingFromInputs);
      $(id).addEventListener('change', syncDraftHeadingFromInputs);
    });

    $('btn-export-style').addEventListener('click', () => {
      downloadFile('style-theme.json', JSON.stringify(state.draftStyleConfig, null, 2));
      showToast('Exported style-theme.json');
    });

    $('input-import-style').addEventListener('change', e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          state.draftStyleConfig = sanitizeStyleConfig(parsed);
          applyStyleConfig(state.draftStyleConfig);
          populateAppearanceUI();
          showToast('Imported style JSON (click Save to Vault to persist)');
        } catch (err) {
          showToast(`Invalid style JSON: ${err.message}`);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    $('btn-reset-style').addEventListener('click', () => {
      const currentBase = state.draftStyleConfig.baseTheme;
      state.draftStyleConfig = createDefaultStyleConfig(currentBase);
      applyStyleConfig(state.draftStyleConfig);
      populateAppearanceUI();
      showToast('Reset to Solarized defaults');
    });

    $('btn-save-style').addEventListener('click', async () => {
      await saveStyleConfigToDB(state.draftStyleConfig);
      $('modal-appearance').classList.add('hidden');
    });

    // Settings Modal Events
    $('btn-settings').addEventListener('click', () => {
      const creds = window.TursoDB.getCredentials();
      $('settings-db-url').textContent = creds ? `Connected to: ${creds.url}` : '';
      $('modal-settings').classList.remove('hidden');
    });

    $('select-default-mode').addEventListener('change', async e => {
      state.meta.default_mode = e.target.value === 'outliner' ? 'outliner' : 'doc';
      await window.TursoDB.setMeta('default_mode', state.meta.default_mode);
      showToast('Default note mode updated');
    });

    $('btn-export-vault').addEventListener('click', exportVaultZip);

    $('btn-export-creds').addEventListener('click', () => {
      const creds = window.TursoDB.getCredentials();
      if (!creds) return;
      downloadFile('turso-connection.json', JSON.stringify({ url: creds.url, token: creds.token }, null, 2));
      showToast('Downloaded turso-connection.json');
    });

    $('btn-disconnect').addEventListener('click', () => {
      if (!confirm('Disconnect and remove your Turso credentials from this browser?')) return;
      window.TursoDB.clearCredentials();
      location.reload();
    });
  }

  /* ========================================================================
     Startup
     ======================================================================== */

  async function init() {
    bindEvents();
    if (window.innerWidth <= 768) {
      $('left-sidebar').classList.add('collapsed');
      $('right-sidebar').classList.add('collapsed');
    }

    const creds = window.TursoDB.getCredentials();
    if (!creds) {
      showConnectModal();
      return;
    }

    try {
      await loadVault();
    } catch (err) {
      showToast(`Connection error: ${err.message}`);
      $('input-turso-url').value = creds.url;
      $('input-turso-token').value = creds.token;
      showConnectModal();
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();