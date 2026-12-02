(() => {
  'use strict';

  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

  const etat = {
    vue: 'scan',
    identite: JSON.parse(localStorage.getItem('pool-identite') || 'null'),
    materiel: [],
    membres: [],
    scanner: null,
    scanActif: false,
    materielScanne: null
  };

  const fmtDate = (d) => {
    if (!d) return '—';
    const [date, heure] = d.split(' ');
    return heure ? `${date.split('-').reverse().join('/')} ${heure.slice(0, 5)}` : date.split('-').reverse().join('/');
  };
  const aujourdhui = () => new Date().toISOString().slice(0, 10);
  const echapper = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let toastTimer;
  function toast(message, type = 'info') {
    const el = $('#toast');
    el.textContent = message;
    el.className = `toast ${type}`;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3500);
  }

  async function api(url, options = {}) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...options
    });
    if (res.status === 204) return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.erreur || `Erreur ${res.status}`);
    return data;
  }

  // ---------- Navigation ----------
  function afficherVue(vue) {
    etat.vue = vue;
    $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.view === vue));
    $$('.view').forEach(v => v.classList.toggle('active', v.id === `view-${vue}`));
    if (vue !== 'scan') arreterScan();
    if (vue === 'recap') chargerRecap();
    if (vue === 'materiel') chargerMateriel();
    if (vue === 'equipe') chargerEquipe();
    if (vue === 'historique') chargerHistorique();
    if (vue === 'etiquettes') chargerEtiquettes();
  }

  $$('.tab').forEach(t => t.addEventListener('click', () => afficherVue(t.dataset.view)));

  // ---------- Identité ----------
  function majBoutonIdentite() {
    const btn = $('#btn-identite');
    btn.textContent = etat.identite ? `👤 ${etat.identite.nom}` : '👤 Non identifié';
    btn.classList.toggle('non-identifie', !etat.identite);
  }

  async function ouvrirIdentite() {
    etat.membres = await api('/api/membres');
    const ul = $('#choix-membres');
    if (!etat.membres.length) {
      ul.innerHTML = '<li class="hint">Aucun membre. Ajoutez d\'abord les membres dans l\'onglet « Équipe ».</li>';
    } else {
      ul.innerHTML = etat.membres.map(m => `
        <li class="${etat.identite?.id === m.id ? 'choisi' : ''}">
          <button type="button" class="btn small ${etat.identite?.id === m.id ? 'primary' : ''}" data-membre-id="${m.id}">${echapper(m.nom)}</button>
        </li>`).join('');
      $$('button[data-membre-id]', ul).forEach(b => b.addEventListener('click', () => {
        etat.identite = etat.membres.find(m => m.id === Number(b.dataset.membreId));
        localStorage.setItem('pool-identite', JSON.stringify(etat.identite));
        majBoutonIdentite();
        $('#dialog-identite').close();
        toast(`Identifié comme ${etat.identite.nom}`, 'succes');
      }));
    }
    $('#dialog-identite').showModal();
  }

  $('#btn-identite').addEventListener('click', ouvrirIdentite);

  // ---------- Scanner ----------
  function arreterScan() {
    if (etat.scanActif && etat.scanner) {
      etat.scanner.stop().catch(() => {});
      etat.scanActif = false;
      $('#btn-scan-start').hidden = false;
      $('#btn-scan-stop').hidden = true;
      $('#reader').innerHTML = '';
    }
  }

  function demarrerScan() {
    if (!etat.identite) {
      toast('Identifiez-vous d\'abord pour emprunter.', 'erreur');
      ouvrirIdentite();
      return;
    }
    etat.scanner = new Html5Qrcode('reader');
    etat.scanActif = true;
    $('#btn-scan-start').hidden = true;
    $('#btn-scan-stop').hidden = false;
    etat.scanner.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 240, height: 240 } },
      (texte) => {
        const code = extraireCode(texte);
        if (code) {
          arreterScan();
          ouvrirFicheScan(code);
        }
      },
      () => {}
    ).catch((err) => {
      etat.scanActif = false;
      $('#btn-scan-start').hidden = false;
      $('#btn-scan-stop').hidden = true;
      toast('Impossible d\'accéder à la caméra : ' + err, 'erreur');
    });
  }

  function extraireCode(texte) {
    try {
      const url = new URL(texte);
      const c = url.searchParams.get('c');
      if (c) return c;
    } catch (_) {}
    const m = texte.match(/PM-\d+/);
    return m ? m[0] : texte.trim() || null;
  }

  $('#btn-scan-start').addEventListener('click', demarrerScan);
  $('#btn-scan-stop').addEventListener('click', arreterScan);

  $('#form-code-manuel').addEventListener('submit', (e) => {
    e.preventDefault();
    const code = $('#input-code-manuel').value.trim();
    if (code) ouvrirFicheScan(extraireCode(code));
    $('#input-code-manuel').value = '';
  });

  async function ouvrirFicheScan(code) {
    afficherVue('scan');
    try {
      const { materiel, emprunt } = await api(`/api/scan/${encodeURIComponent(code)}`);
      etat.materielScanne = { materiel, emprunt };
      afficherPanneauAction();
    } catch (err) {
      toast(err.message, 'erreur');
    }
  }

  function afficherPanneauAction() {
    const { materiel, emprunt } = etat.materielScanne;
    const panneau = $('#panneau-action');
    let contenu;
    if (emprunt) {
      const badgeRetard = emprunt.en_retard ? '<span class="badge retard">En retard</span>' : '';
      contenu = `
        <div class="fiche-materiel">
          <h3>${echapper(materiel.nom)} ${badgeRetard}</h3>
          <div class="code">${echapper(materiel.code)} · ${echapper(materiel.categorie || 'Sans catégorie')}</div>
          ${materiel.description ? `<p class="desc">${echapper(materiel.description)}</p>` : ''}
          <p>Actuellement emprunté par <strong>${echapper(emprunt.membre_nom)}</strong><br>
             Sorti le ${fmtDate(emprunt.sorti_le)} · Retour prévu le ${fmtDate(emprunt.retour_prevue)}</p>
          <div class="row">
            <button class="btn primary" id="btn-retour">✅ Confirmer le retour</button>
          </div>
        </div>`;
    } else {
      const options = etat.membres.map(m =>
        `<option value="${m.id}" ${etat.identite?.id === m.id ? 'selected' : ''}>${echapper(m.nom)}</option>`).join('');
      contenu = `
        <div class="fiche-materiel">
          <h3>${echapper(materiel.nom)}</h3>
          <div class="code">${echapper(materiel.code)} · ${echapper(materiel.categorie || 'Sans catégorie')}</div>
          ${materiel.description ? `<p class="desc">${echapper(materiel.description)}</p>` : ''}
          <p><span class="badge disponible">Disponible</span></p>
          <form id="form-emprunt" class="form-row">
            <select name="membreId" required>${options}</select>
            <input name="retourPrevue" type="date" min="${aujourdhui()}">
            <button class="btn primary" type="submit">📤 Emprunter</button>
          </form>
        </div>`;
    }
    panneau.innerHTML = contenu;
    panneau.hidden = false;
    panneau.scrollIntoView({ behavior: 'smooth' });

    if (emprunt) {
      $('#btn-retour').addEventListener('click', async () => {
        await api(`/api/emprunts/${emprunt.id}/retour`, { method: 'POST' });
        toast(`« ${materiel.nom} » rendu. Merci !`, 'succes');
        panneau.hidden = true;
      });
    } else {
      $('#form-emprunt').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        await api('/api/emprunts', {
          method: 'POST',
          body: JSON.stringify({
            materielId: materiel.id,
            membreId: Number(f.get('membreId')),
            retourPrevue: f.get('retourPrevue') || null
          })
        });
        toast(`« ${materiel.nom} » emprunté.`, 'succes');
        panneau.hidden = true;
      });
    }
  }

  // ---------- Récapitulatif / Tournée ----------
  async function chargerRecap() {
    [etat.materiel, etat.membres] = await Promise.all([api('/api/materiel'), api('/api/membres')]);
    const empruntes = etat.materiel.filter(m => m.statut === 'emprunte');
    const retards = empruntes.filter(m => m.en_retard);
    const disponibles = etat.materiel.length - empruntes.length;

    $('#recap-stats').innerHTML = `
      <div class="stat"><div class="valeur">${etat.materiel.length}</div><div class="libelle">Matériels</div></div>
      <div class="stat"><div class="valeur">${empruntes.length}</div><div class="libelle">Sortis</div></div>
      <div class="stat"><div class="valeur">${disponibles}</div><div class="libelle">Disponibles</div></div>
      <div class="stat alerte"><div class="valeur">${retards.length}</div><div class="libelle">En retard</div></div>`;

    $('#table-recap tbody').innerHTML = etat.materiel.map(m => `
      <tr>
        <td><strong>${echapper(m.nom)}</strong><br><small class="hint">${echapper(m.code)}</small></td>
        <td>${echapper(m.categorie || '—')}</td>
        <td>${m.statut === 'emprunte'
          ? (m.en_retard ? '<span class="badge retard">En retard</span>' : '<span class="badge emprunte">Sorti</span>')
          : '<span class="badge disponible">Disponible</span>'}</td>
        <td>${m.membre_nom ? echapper(m.membre_nom) : '—'}</td>
        <td>${m.sorti_le ? fmtDate(m.sorti_le) : '—'}</td>
        <td>${m.retour_prevue ? fmtDate(m.retour_prevue) : '—'}</td>
        <td>${m.emprunt_id ? `<button class="btn small" data-retour="${m.emprunt_id}">Rendre</button>` : ''}</td>
      </tr>`).join('') || '<tr><td colspan="7" class="hint">Aucun matériel. Ajoutez-en dans l\'onglet « Matériel ».</td></tr>';

    $$('#table-recap [data-retour]').forEach(b => b.addEventListener('click', async () => {
      await api(`/api/emprunts/${b.dataset.retour}/retour`, { method: 'POST' });
      toast('Retour enregistré.', 'succes');
      chargerRecap();
    }));
  }

  // ---------- Matériel ----------
  async function chargerMateriel() {
    etat.materiel = await api('/api/materiel');
    $('#table-materiel tbody').innerHTML = etat.materiel.map(m => `
      <tr>
        <td><code>${echapper(m.code)}</code></td>
        <td><strong>${echapper(m.nom)}</strong>${m.description ? `<br><small class="hint">${echapper(m.description)}</small>` : ''}</td>
        <td>${echapper(m.categorie || '—')}</td>
        <td>${m.statut === 'emprunte'
          ? `<span class="badge ${m.en_retard ? 'retard' : 'emprunte'}">${m.en_retard ? 'En retard' : 'Sorti'} · ${echapper(m.membre_nom)}</span>`
          : '<span class="badge disponible">Disponible</span>'}</td>
        <td><button class="btn small danger" data-suppr="${m.id}">Supprimer</button></td>
      </tr>`).join('') || '<tr><td colspan="5" class="hint">Aucun matériel.</td></tr>';

    $$('#table-materiel [data-suppr]').forEach(b => b.addEventListener('click', async () => {
      if (!confirm('Supprimer ce matériel ? (son historique est conservé)')) return;
      await api(`/api/materiel/${b.dataset.suppr}`, { method: 'DELETE' });
      toast('Matériel supprimé.', 'succes');
      chargerMateriel();
    }));
  }

  $('#form-materiel').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const nouveau = await api('/api/materiel', {
      method: 'POST',
      body: JSON.stringify({
        nom: f.get('nom'),
        categorie: f.get('categorie'),
        description: f.get('description')
      })
    });
    toast(`« ${nouveau.nom} » ajouté (code ${nouveau.code}). Imprimez son étiquette !`, 'succes');
    e.target.reset();
    chargerMateriel();
  });

  // ---------- Équipe ----------
  async function chargerEquipe() {
    etat.membres = await api('/api/membres');
    $('#liste-membres').innerHTML = etat.membres.map(m => `
      <li class="${etat.identite?.id === m.id ? 'choisi' : ''}">
        <span>${echapper(m.nom)}${etat.identite?.id === m.id ? ' ← vous' : ''}</span>
        <button class="btn small danger" data-suppr="${m.id}">Retirer</button>
      </li>`).join('') || '<li class="hint">Aucun membre.</li>';

    $$('#liste-membres [data-suppr]').forEach(b => b.addEventListener('click', async () => {
      if (!confirm('Retirer ce membre de l\'équipe ?')) return;
      await api(`/api/membres/${b.dataset.suppr}`, { method: 'DELETE' });
      if (etat.identite?.id === Number(b.dataset.suppr)) {
        etat.identite = null;
        localStorage.removeItem('pool-identite');
        majBoutonIdentite();
      }
      toast('Membre retiré.', 'succes');
      chargerEquipe();
    }));
  }

  $('#form-membre').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    await api('/api/membres', { method: 'POST', body: JSON.stringify({ nom: f.get('nom') }) });
    toast('Membre ajouté.', 'succes');
    e.target.reset();
    chargerEquipe();
  });

  // ---------- Historique ----------
  async function chargerHistorique() {
    const filtre = $('#filtre-historique').value;
    const lignes = await api(`/api/emprunts?filtre=${filtre}`);
    $('#table-historique tbody').innerHTML = lignes.map(e => `
      <tr>
        <td><strong>${echapper(e.materiel_nom)}</strong></td>
        <td><code>${echapper(e.materiel_code)}</code></td>
        <td>${echapper(e.membre_nom)}</td>
        <td>${fmtDate(e.sorti_le)}</td>
        <td>${e.retour_prevue ? fmtDate(e.retour_prevue) : '—'}</td>
        <td>${e.rendu_le ? fmtDate(e.rendu_le) : (e.en_retard ? '<span class="badge retard">En retard</span>' : '<span class="badge emprunte">En cours</span>')}</td>
      </tr>`).join('') || '<tr><td colspan="6" class="hint">Aucun emprunt.</td></tr>';
  }

  $('#filtre-historique').addEventListener('change', chargerHistorique);

  // ---------- Étiquettes ----------
  async function chargerEtiquettes() {
    etat.materiel = await api('/api/materiel');
    $('#grille-etiquettes').innerHTML = etat.materiel.map(m => `
      <div class="etiquette">
        <img src="/qr/${encodeURIComponent(m.code)}.png" alt="QR ${echapper(m.code)}" loading="lazy">
        <div class="nom">${echapper(m.nom)}</div>
        <div class="code">${echapper(m.code)}</div>
      </div>`).join('') || '<p class="hint">Aucun matériel : ajoutez-en d\'abord dans l\'onglet « Matériel ».</p>';
  }

  $('#btn-imprimer').addEventListener('click', () => window.print());

  // ---------- Démarrage ----------
  majBoutonIdentite();
  afficherVue('scan');
  chargerEquipeMini();
  enregistrerSW();
  gererParametreScan();

  async function chargerEquipeMini() {
    try { etat.membres = await api('/api/membres'); } catch (_) {}
  }

  function enregistrerSW() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }

  function gererParametreScan() {
    const c = new URLSearchParams(location.search).get('c');
    if (c) {
      history.replaceState(null, '', '/');
      ouvrirFicheScan(c);
    }
  }
})();
