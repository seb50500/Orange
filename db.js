const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(path.join(dataDir, 'pool.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS membres (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nom TEXT NOT NULL UNIQUE,
  actif INTEGER NOT NULL DEFAULT 1,
  cree_le TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS materiel (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  nom TEXT NOT NULL,
  categorie TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  actif INTEGER NOT NULL DEFAULT 1,
  cree_le TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS emprunts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  materiel_id INTEGER NOT NULL REFERENCES materiel(id),
  membre_id INTEGER NOT NULL REFERENCES membres(id),
  sorti_le TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  retour_prevue TEXT,
  rendu_le TEXT
);

CREATE INDEX IF NOT EXISTS idx_emprunts_materiel ON emprunts(materiel_id);
CREATE INDEX IF NOT EXISTS idx_emprunts_actifs ON emprunts(rendu_le);
`);

function nouveauCodeMateriel() {
  const row = db.prepare('SELECT MAX(id) AS maxId FROM materiel').get();
  const next = (row.maxId || 0) + 1;
  return 'PM-' + String(next).padStart(4, '0');
}

module.exports = { db, nouveauCodeMateriel };
