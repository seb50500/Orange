const path = require('path');
const express = require('express');
const QRCode = require('qrcode');
const { db, nouveauCodeMateriel } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h', setHeaders(res, filePath) {
  if (filePath.endsWith('index.html') || filePath.endsWith('app.js')) res.setHeader('Cache-Control', 'no-cache');
}}));

const estEnRetard = (e) => !e.rendu_le && e.retour_prevue && e.retour_prevue < new Date().toISOString().slice(0, 10);

function materielAvecEmprunt() {
  const rows = db.prepare(`
    SELECT m.*, e.id AS emprunt_id, e.membre_id, e.sorti_le, e.retour_prevue, e.rendu_le,
           mb.nom AS membre_nom
    FROM materiel m
    LEFT JOIN emprunts e ON e.materiel_id = m.id AND e.rendu_le IS NULL
    LEFT JOIN membres mb ON mb.id = e.membre_id
    WHERE m.actif = 1
    ORDER BY m.categorie, m.nom
  `).all();
  return rows.map(r => ({
    ...r,
    statut: r.emprunt_id ? 'emprunte' : 'disponible',
    en_retard: estEnRetard(r)
  }));
}

app.get('/api/materiel', (req, res) => {
  res.json(materielAvecEmprunt());
});

app.post('/api/materiel', (req, res) => {
  const { nom, categorie = '', description = '' } = req.body || {};
  if (!nom || !String(nom).trim()) return res.status(400).json({ erreur: 'Le nom du matériel est requis.' });
  const code = nouveauCodeMateriel();
  const info = db.prepare('INSERT INTO materiel (code, nom, categorie, description) VALUES (?, ?, ?, ?)')
    .run(code, String(nom).trim(), String(categorie).trim(), String(description).trim());
  res.status(201).json(db.prepare('SELECT * FROM materiel WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/materiel/:id', (req, res) => {
  const { nom, categorie, description } = req.body || {};
  const item = db.prepare('SELECT * FROM materiel WHERE id = ? AND actif = 1').get(req.params.id);
  if (!item) return res.status(404).json({ erreur: 'Matériel introuvable.' });
  db.prepare('UPDATE materiel SET nom = ?, categorie = ?, description = ? WHERE id = ?')
    .run(nom ? String(nom).trim() : item.nom,
         categorie !== undefined ? String(categorie).trim() : item.categorie,
         description !== undefined ? String(description).trim() : item.description,
         item.id);
  res.json(db.prepare('SELECT * FROM materiel WHERE id = ?').get(item.id));
});

app.delete('/api/materiel/:id', (req, res) => {
  const empruntActif = db.prepare('SELECT id FROM emprunts WHERE materiel_id = ? AND rendu_le IS NULL').get(req.params.id);
  if (empruntActif) return res.status(409).json({ erreur: 'Ce matériel est actuellement emprunté : effectuez le retour avant suppression.' });
  db.prepare('UPDATE materiel SET actif = 0 WHERE id = ?').run(req.params.id);
  res.status(204).end();
});

app.get('/api/membres', (req, res) => {
  res.json(db.prepare('SELECT * FROM membres WHERE actif = 1 ORDER BY nom').all());
});

app.post('/api/membres', (req, res) => {
  const { nom } = req.body || {};
  if (!nom || !String(nom).trim()) return res.status(400).json({ erreur: 'Le nom du membre est requis.' });
  try {
    const info = db.prepare('INSERT INTO membres (nom) VALUES (?)').run(String(nom).trim());
    res.status(201).json(db.prepare('SELECT * FROM membres WHERE id = ?').get(info.lastInsertRowid));
  } catch (e) {
    res.status(409).json({ erreur: 'Ce membre existe déjà.' });
  }
});

app.delete('/api/membres/:id', (req, res) => {
  const empruntActif = db.prepare('SELECT id FROM emprunts WHERE membre_id = ? AND rendu_le IS NULL').get(req.params.id);
  if (empruntActif) return res.status(409).json({ erreur: 'Ce membre a du matériel en cours : effectuez les retours avant suppression.' });
  db.prepare('UPDATE membres SET actif = 0 WHERE id = ?').run(req.params.id);
  res.status(204).end();
});

app.get('/api/scan/:code', (req, res) => {
  const item = db.prepare('SELECT * FROM materiel WHERE code = ? AND actif = 1').get(req.params.code);
  if (!item) return res.status(404).json({ erreur: `Aucun matériel ne correspond au code « ${req.params.code} ».` });
  const emprunt = db.prepare(`
    SELECT e.*, mb.nom AS membre_nom FROM emprunts e
    JOIN membres mb ON mb.id = e.membre_id
    WHERE e.materiel_id = ? AND e.rendu_le IS NULL
  `).get(item.id);
  res.json({
    materiel: item,
    emprunt: emprunt ? { ...emprunt, en_retard: estEnRetard(emprunt) } : null
  });
});

app.post('/api/emprunts', (req, res) => {
  const { materielId, membreId, retourPrevue } = req.body || {};
  if (!materielId || !membreId) return res.status(400).json({ erreur: 'Matériel et membre sont requis.' });
  const item = db.prepare('SELECT * FROM materiel WHERE id = ? AND actif = 1').get(materielId);
  if (!item) return res.status(404).json({ erreur: 'Matériel introuvable.' });
  const enCours = db.prepare('SELECT id FROM emprunts WHERE materiel_id = ? AND rendu_le IS NULL').get(materielId);
  if (enCours) return res.status(409).json({ erreur: 'Ce matériel est déjà emprunté.' });
  if (retourPrevue && !/^\d{4}-\d{2}-\d{2}$/.test(retourPrevue)) return res.status(400).json({ erreur: 'Date de retour invalide.' });
  const info = db.prepare('INSERT INTO emprunts (materiel_id, membre_id, retour_prevue) VALUES (?, ?, ?)')
    .run(materielId, membreId, retourPrevue || null);
  res.status(201).json(db.prepare('SELECT * FROM emprunts WHERE id = ?').get(info.lastInsertRowid));
});

app.post('/api/emprunts/:id/retour', (req, res) => {
  const emprunt = db.prepare('SELECT * FROM emprunts WHERE id = ? AND rendu_le IS NULL').get(req.params.id);
  if (!emprunt) return res.status(404).json({ erreur: 'Emprunt introuvable ou déjà rendu.' });
  db.prepare("UPDATE emprunts SET rendu_le = datetime('now', 'localtime') WHERE id = ?").run(emprunt.id);
  res.json(db.prepare('SELECT * FROM emprunts WHERE id = ?').get(emprunt.id));
});

app.get('/api/emprunts', (req, res) => {
  const { filtre } = req.query;
  let where = '';
  if (filtre === 'actifs') where = 'WHERE e.rendu_le IS NULL';
  else if (filtre === 'retards') where = "WHERE e.rendu_le IS NULL AND e.retour_prevue IS NOT NULL AND e.retour_prevue < date('now', 'localtime')";
  const rows = db.prepare(`
    SELECT e.id, e.materiel_id, e.membre_id, e.sorti_le, e.retour_prevue, e.rendu_le,
           m.nom AS materiel_nom, m.code AS materiel_code, m.categorie AS materiel_categorie,
           mb.nom AS membre_nom
    FROM emprunts e
    JOIN materiel m ON m.id = e.materiel_id
    JOIN membres mb ON mb.id = e.membre_id
    ${where}
    ORDER BY e.sorti_le DESC
    LIMIT 500
  `).all();
  res.json(rows.map(r => ({ ...r, en_retard: estEnRetard(r) })));
});

app.get('/api/export.csv', (req, res) => {
  const rows = db.prepare(`
    SELECT e.id, m.code, m.nom AS materiel, m.categorie, mb.nom AS membre,
           e.sorti_le, e.retour_prevue, COALESCE(e.rendu_le, 'En cours') AS rendu_le
    FROM emprunts e
    JOIN materiel m ON m.id = e.materiel_id
    JOIN membres mb ON mb.id = e.membre_id
    ORDER BY e.sorti_le DESC
  `).all();
  const echapper = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const entetes = ['Emprunt', 'Code', 'Matériel', 'Catégorie', 'Emprunté par', 'Sorti le', 'Retour prévu', 'Rendu le'];
  const csv = '\uFEFF' + [entetes, ...rows.map(r => [r.id, r.code, r.materiel, r.categorie, r.membre, r.sorti_le, r.retour_prevue || '', r.rendu_le].map(echapper))]
    .map(l => l.join(';')).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="emprunts-pool-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(csv);
});

app.get('/qr/:code.png', async (req, res) => {
  const item = db.prepare('SELECT code FROM materiel WHERE code = ?').get(req.params.code);
  if (!item) return res.status(404).end();
  const url = `${req.protocol}://${req.get('host')}/#/scan?c=${encodeURIComponent(item.code)}`;
  const png = await QRCode.toBuffer(url, { width: 512, margin: 2, errorCorrectionLevel: 'M' });
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(png);
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Pool Matériel démarré sur http://localhost:${PORT}`);
});
