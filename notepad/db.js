/**
 * Thin zero-dependency Turso HTTP API client (/v2/pipeline)
 * Uses credentials stored in localStorage ('turso_url' and 'turso_token').
 */
window.TursoDB = (() => {
  const LS_URL_KEY = 'turso_url';
  const LS_TOKEN_KEY = 'turso_token';

  function normalizeUrl(rawUrl) {
    return String(rawUrl || '')
      .trim()
      .replace(/^(libsql|turso):\/\//i, 'https://')
      .replace(/\/+$/, '');
  }

  function getCredentials() {
    const url = localStorage.getItem(LS_URL_KEY);
    const token = localStorage.getItem(LS_TOKEN_KEY);
    if (!url || !token) return null;
    return { url: normalizeUrl(url), token };
  }

  function saveCredentials(url, token) {
    localStorage.setItem(LS_URL_KEY, normalizeUrl(url));
    localStorage.setItem(LS_TOKEN_KEY, String(token).trim());
  }

  function clearCredentials() {
    localStorage.removeItem(LS_URL_KEY);
    localStorage.removeItem(LS_TOKEN_KEY);
  }

  function encodeArg(v) {
    if (v === null || v === undefined) {
      return { type: 'null' };
    }
    if (typeof v === 'number') {
      return {
        type: Number.isInteger(v) ? 'integer' : 'float',
        value: String(v)
      };
    }
    if (typeof v === 'boolean') {
      return { type: 'integer', value: v ? '1' : '0' };
    }
    return { type: 'text', value: String(v) };
  }

  function decodeCell(cell) {
    if (!cell || cell.type === 'null') return null;
    if (cell.type === 'integer') return parseInt(cell.value, 10);
    if (cell.type === 'float') return parseFloat(cell.value);
    return cell.value;
  }

  function parseResult(resultObj) {
    const cols = (resultObj.cols || []).map(c => c.name);
    const rows = (resultObj.rows || []).map(row => {
      const obj = {};
      cols.forEach((colName, idx) => {
        obj[colName] = decodeCell(row[idx]);
      });
      return obj;
    });
    return {
      rows,
      affectedRowCount: resultObj.affected_row_count || 0
    };
  }

  async function executeBatch(statements, overrideCreds = null) {
    const creds = overrideCreds
      ? { url: normalizeUrl(overrideCreds.url), token: String(overrideCreds.token).trim() }
      : getCredentials();

    if (!creds || !creds.url || !creds.token) {
      throw new Error('Missing Turso credentials.');
    }

    const requests = statements.map(({ sql, args = [] }) => ({
      type: 'execute',
      stmt: {
        sql,
        args: args.map(encodeArg)
      }
    }));
    requests.push({ type: 'close' });

    const response = await fetch(`${creds.url}/v2/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${creds.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ requests })
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Turso HTTP ${response.status}${errText ? `: ${errText}` : ''}`);
    }

    const payload = await response.json();
    const results = [];

    for (let i = 0; i < statements.length; i++) {
      const item = payload.results?.[i];
      if (!item) continue;
      if (item.type === 'error') {
        throw new Error(item.error?.message || 'SQL execution error');
      }
      if (item.response?.type === 'execute') {
        results.push(parseResult(item.response.result));
      }
    }
    return results;
  }

  async function query(sql, args = [], overrideCreds = null) {
    const [res] = await executeBatch([{ sql, args }], overrideCreds);
    return res;
  }

  async function initSchema(overrideCreds = null) {
    const statements = [
      { sql: 'PRAGMA foreign_keys = ON;' },
      {
        sql: `CREATE TABLE IF NOT EXISTS vault_meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );`
      },
      {
        sql: `CREATE TABLE IF NOT EXISTS notes (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL UNIQUE,
          folder TEXT NOT NULL DEFAULT '',
          mode TEXT NOT NULL DEFAULT 'doc',
          content TEXT NOT NULL DEFAULT '',
          is_journal INTEGER NOT NULL DEFAULT 0,
          journal_date TEXT,
          updated_at INTEGER NOT NULL
        );`
      },
      {
        sql: `CREATE TABLE IF NOT EXISTS blocks (
          id TEXT PRIMARY KEY,
          note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
          parent_id TEXT,
          sort_order REAL NOT NULL,
          content TEXT NOT NULL DEFAULT '',
          collapsed INTEGER NOT NULL DEFAULT 0,
          task_state TEXT
        );`
      },
      {
        sql: `CREATE INDEX IF NOT EXISTS idx_blocks_note
              ON blocks(note_id, parent_id, sort_order);`
      }
    ];
    await executeBatch(statements, overrideCreds);
  }

  async function getAllMeta() {
    const { rows } = await query('SELECT key, value FROM vault_meta;');
    const map = {};
    rows.forEach(r => {
      map[r.key] = r.value;
    });
    return map;
  }

  async function setMeta(key, value) {
    await query(
      `INSERT INTO vault_meta (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
      [key, typeof value === 'string' ? value : JSON.stringify(value)]
    );
  }

  async function getAllNotes() {
    const { rows } = await query(
      'SELECT id, title, folder, mode, content, is_journal, journal_date, updated_at FROM notes ORDER BY updated_at DESC;'
    );
    return rows;
  }

  async function upsertNote(note) {
    await query(
      `INSERT INTO notes (id, title, folder, mode, content, is_journal, journal_date, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         title = excluded.title,
         folder = excluded.folder,
         mode = excluded.mode,
         content = excluded.content,
         is_journal = excluded.is_journal,
         journal_date = excluded.journal_date,
         updated_at = excluded.updated_at;`,
      [
        note.id,
        note.title,
        note.folder || '',
        note.mode || 'doc',
        note.content || '',
        note.is_journal ? 1 : 0,
        note.journal_date || null,
        note.updated_at || Date.now()
      ]
    );
  }

  async function deleteNotes(noteIds) {
    const ids = [...new Set(noteIds.filter(id => typeof id === 'string' && id.length > 0))];
    for (let offset = 0; offset < ids.length; offset += 80) {
      const batch = ids.slice(offset, offset + 80);
      const placeholders = batch.map(() => '?').join(', ');
      await executeBatch([
        { sql: `DELETE FROM blocks WHERE note_id IN (${placeholders});`, args: batch },
        { sql: `DELETE FROM notes WHERE id IN (${placeholders});`, args: batch }
      ]);
    }
  }

  async function deleteNote(noteId) {
    await deleteNotes([noteId]);
  }

  async function getBlocks(noteId) {
    const { rows } = await query(
      `SELECT id, note_id, parent_id, sort_order, content, collapsed, task_state
       FROM blocks WHERE note_id = ? ORDER BY sort_order ASC;`,
      [noteId]
    );
    return rows;
  }

  async function syncNoteBlocks(noteId, blocks, serializedMarkdown, updatedAt) {
    const statements = [
      { sql: 'DELETE FROM blocks WHERE note_id = ?;', args: [noteId] }
    ];

    for (const b of blocks) {
      statements.push({
        sql: `INSERT INTO blocks (id, note_id, parent_id, sort_order, content, collapsed, task_state)
              VALUES (?, ?, ?, ?, ?, ?, ?);`,
        args: [
          b.id,
          noteId,
          b.parent_id || null,
          b.sort_order,
          b.content || '',
          b.collapsed ? 1 : 0,
          b.task_state || null
        ]
      });
    }

    statements.push({
      sql: 'UPDATE notes SET content = ?, updated_at = ? WHERE id = ?;',
      args: [serializedMarkdown, updatedAt, noteId]
    });

    await executeBatch(statements);
  }

  return {
    normalizeUrl,
    getCredentials,
    saveCredentials,
    clearCredentials,
    executeBatch,
    query,
    initSchema,
    getAllMeta,
    setMeta,
    getAllNotes,
    upsertNote,
    deleteNotes,
    deleteNote,
    getBlocks,
    syncNoteBlocks
  };
})();