'use strict';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const PRODUITS = window.PRODUITS || [];
const CATEGORIES = ['alimentaire', 'menage', 'l3trar'];
const TITRES = { alimentaire: 'Alimentaire', menage: 'Ménage', l3trar: 'L3trar' };

// quantites : pièces, ou grammes pour les produits au kilo
let quantites = {};
let persos = [];
let onglet = 'courses';
let filtre = 'tout';

/* ---------- Enregistrement (IndexedDB) ---------- */
let base;
function ouvrirBase() {
  return new Promise((ok, non) => {
    const r = indexedDB.open('qoffa', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('etat');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => non(r.error);
  });
}
function lire(cle) {
  return new Promise((ok, non) => {
    const r = base.transaction('etat').objectStore('etat').get(cle);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => non(r.error);
  });
}
function ecrire(cle, valeur) {
  const erreur = () => dire("Attention : impossible d'enregistrer.");
  try {
    const t = base.transaction('etat', 'readwrite');
    t.objectStore('etat').put(valeur, cle);
    t.onabort = erreur;
  } catch { erreur(); }
}

/* ---------- Outils ---------- */
function el(balise, attributs = {}, ...enfants) {
  const n = document.createElement(balise);
  for (const [k, v] of Object.entries(attributs)) {
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...enfants.filter((e) => e != null && e !== false));
  return n;
}

let minuterie;
function dire(texte) {
  const m = $('#message');
  // le message doit rester visible au-dessus d'une fenêtre ouverte
  ($('dialog[open]') || document.body).append(m);
  m.textContent = texte;
  m.classList.add('visible');
  clearTimeout(minuterie);
  minuterie = setTimeout(() => m.classList.remove('visible'), 2600);
}

function suivant(q, unite) {
  if (unite !== 'kg') return Math.min(q + 1, 99);
  if (q < 100) return q + 50;
  if (q < 250) return 250;
  return Math.min(q + 250, 50000);
}
function precedent(q, unite) {
  if (unite !== 'kg') return Math.max(q - 1, 0);
  if (q <= 100) return Math.max(q - 50, 0);
  if (q <= 250) return 100;
  return q - 250;
}
function afficher(q, unite) {
  if (unite !== 'kg') return String(q);
  if (q < 1000) return q + ' g';
  return (q / 1000).toLocaleString('fr-FR') + ' kg';
}
const pourTexte = (q, unite) => (unite === 'kg' ? afficher(q, unite) : '× ' + q);

const tous = () => [...PRODUITS, ...persos];
const choisis = () => tous().filter((p) => quantites[p.id] > 0)
  .sort((a, b) => CATEGORIES.indexOf(a.categorie) - CATEGORIES.indexOf(b.categorie));

function vignette(p) {
  return p.photo
    ? el('img', { src: p.photo, alt: '' })
    : el('span', { class: 'vignette', 'aria-hidden': true }, p.nom.charAt(0).toUpperCase());
}

/* ---------- Grille ---------- */
function carte(p) {
  const q = quantites[p.id] || 0;
  const perso = persos.includes(p);
  const changer = (fn, classe) => () => {
    quantites[p.id] = fn(quantites[p.id] || 0, p.unite);
    if (!quantites[p.id]) delete quantites[p.id];
    ecrire('quantites', quantites);
    majCarte(p, classe);
  };
  return el('article', { class: 'carte' + (q ? ' choisie' : ''), 'data-id': p.id },
    el('div', { class: 'arche' },
      p.photo ? el('img', { src: p.photo, alt: '', loading: 'lazy' })
        : el('span', { class: 'initiale', 'aria-hidden': true }, p.nom.charAt(0).toUpperCase()),
      q ? el('span', { class: 'coche', 'aria-hidden': true }, '✓') : null,
      perso ? el('button', { class: 'modifier', 'aria-label': 'Modifier ' + p.nom, onclick: () => ouvrirProduit(p) }, '✎') : null),
    el('div', { class: 'nom' }, p.nom),
    p.detail ? el('div', { class: 'detail' }, p.detail) : null,
    el('div', { class: 'quantite' },
      el('button', { class: 'moins', 'aria-label': 'Moins de ' + p.nom, disabled: !q, onclick: changer(precedent, '.moins') }, '−'),
      el('output', {}, afficher(q, p.unite)),
      el('button', { class: 'plus', 'aria-label': 'Plus de ' + p.nom, onclick: changer(suivant, '.plus') }, '+')));
}

// on remplace seulement la carte touchée, pour ne pas faire sauter la page
function majCarte(p, bouton) {
  const ancienne = $(`.carte[data-id="${CSS.escape(p.id)}"]`);
  if (filtre === 'choisis' && !quantites[p.id]) return dessiner();
  const neuve = carte(p);
  ancienne.replaceWith(neuve);
  const b = neuve.querySelector(bouton);
  if (!b.disabled) b.focus({ preventScroll: true });
  majBarre();
}

function dessiner() {
  $$('[data-onglet]').forEach((b) => b.setAttribute('aria-selected', b.dataset.onglet === onglet));
  $$('[data-filtre]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.filtre === filtre));
  $('#filtres').hidden = onglet !== 'courses';

  const liste = tous().filter((p) => {
    if (onglet === 'l3trar') return p.categorie === 'l3trar';
    if (p.categorie === 'l3trar') return false;
    if (filtre === 'choisis') return quantites[p.id] > 0;
    return filtre === 'tout' || p.categorie === filtre;
  });
  const ajouter = el('button', { class: 'carte ajout', onclick: () => ouvrirProduit(null) },
    el('span', {}, el('b', { 'aria-hidden': true }, '+'), 'Ajouter un produit'));
  $('#grille').replaceChildren(...liste.map(carte), ajouter);

  const vide = $('#vide');
  vide.hidden = liste.length > 0;
  vide.textContent = filtre === 'choisis' && onglet === 'courses'
    ? "La qoffa est vide pour l'instant."
    : onglet === 'l3trar'
      ? "Rien chez L3trar pour l'instant. Ajoute ton premier produit."
      : "Aucun produit ici pour l'instant.";
  majBarre();
}

function majBarre() {
  const n = choisis().length;
  $('#nombre').textContent = n;
  $('#nombreTexte').textContent = (n > 1 ? 'produits' : 'produit') + ' dans la qoffa';
  $('#btnTermine').disabled = !n;
}

/* ---------- Lien et Notes ---------- */
const octetsVers64 = (o) => btoa(Array.from(o, (c) => String.fromCharCode(c)).join(''))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const depuis64 = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const passer = async (octets, flux) =>
  new Uint8Array(await new Response(new Blob([octets]).stream().pipeThrough(flux)).arrayBuffer());

async function encoder(donnees) {
  let octets = new TextEncoder().encode(JSON.stringify(donnees));
  if (!window.CompressionStream) return 'p' + octetsVers64(octets);
  octets = await passer(octets, new CompressionStream('deflate-raw'));
  return 'z' + octetsVers64(octets);
}
async function decoder(texte) {
  let octets = depuis64(texte.slice(1));
  if (texte[0] === 'z') octets = await passer(octets, new DecompressionStream('deflate-raw'));
  return JSON.parse(new TextDecoder().decode(octets));
}

// les articles de la liste, sans les photos personnelles (trop lourdes pour un lien)
const articles = () => choisis().map((p) => ({
  id: PRODUITS.includes(p) ? p.id : '',
  nom: p.nom, detail: p.detail || '', categorie: p.categorie, unite: p.unite, q: quantites[p.id],
}));

function enTexte(liste) {
  const lignes = [];
  for (const c of CATEGORIES) {
    const groupe = liste.filter((a) => a.categorie === c);
    if (!groupe.length) continue;
    if (lignes.length) lignes.push('');
    lignes.push(TITRES[c].toUpperCase());
    for (const a of groupe) lignes.push(`${a.nom}${a.detail ? ' (' + a.detail + ')' : ''} ${pourTexte(a.q, a.unite)}`);
  }
  return lignes.join('\n');
}

async function copier(texte) {
  try {
    await navigator.clipboard.writeText(texte);
    return true;
  } catch { return false; }
}

async function partager(donnees, secours) {
  if (navigator.share) {
    try { await navigator.share(donnees); } catch (e) { if (e.name !== 'AbortError') await secours(); }
  } else await secours();
}

async function versNotes(texte) {
  await partager({ title: 'Courses', text: texte }, async () => {
    dire(await copier(texte) ? 'Liste copiée : colle-la dans Notes.' : 'Impossible de copier la liste.');
  });
}

// le lien est préparé à l'ouverture : iOS exige que partage et copie suivent le toucher sans attendre
let lien = '';
async function terminer() {
  const liste = articles();
  $('#resume').replaceChildren(...choisis().map((p) => el('li', {},
    vignette(p),
    el('span', { class: 'texte-ligne' }, p.nom),
    el('b', {}, pourTexte(quantites[p.id], p.unite)))));
  $('#champLien').hidden = true;
  const donnees = { d: Date.now(), a: liste.map((a) => [a.id, a.nom, a.detail, CATEGORIES.indexOf(a.categorie), a.unite === 'kg' ? 1 : 0, a.q]) };
  lien = location.href.split('#')[0] + '#liste=' + await encoder(donnees);
  $('#dlgTermine').showModal();
}

function montrerLien() {
  const c = $('#champLien');
  c.value = lien;
  c.hidden = false;
  c.select();
  dire('Appuie longuement sur le lien pour le copier.');
}

/* ---------- Liste reçue ---------- */
async function afficherRecu(code) {
  $('#recu').hidden = false;
  let donnees, liste;
  try {
    donnees = await decoder(code);
    liste = donnees.a.map(([id, nom, detail, c, u, q]) => ({
      id: String(id), nom: String(nom), detail: String(detail), categorie: CATEGORIES[c] || 'alimentaire',
      unite: u ? 'kg' : 'piece', q: Number(q) || 0,
    }));
  } catch {
    $('#recuInfo').textContent = "Ce lien est incomplet. Demande qu'on te le renvoie.";
    $('#recuNotes').hidden = true;
    return;
  }
  $('#recuInfo').textContent = 'Préparée le ' + new Date(donnees.d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

  const cle = 'coches:' + donnees.d;
  let coches = [];
  try { coches = JSON.parse(localStorage.getItem(cle)) || []; } catch { /* rien */ }

  const blocs = [];
  for (const c of CATEGORIES) {
    const groupe = liste.map((a, i) => [a, i]).filter(([a]) => a.categorie === c);
    if (!groupe.length) continue;
    blocs.push(el('h3', {}, TITRES[c]));
    for (const [a, i] of groupe) {
      const connu = PRODUITS.find((p) => p.id === a.id);
      const boite = el('input', { type: 'checkbox', checked: coches.includes(i), onchange: (e) => {
        coches = coches.filter((x) => x !== i);
        if (e.target.checked) coches.push(i);
        localStorage.setItem(cle, JSON.stringify(coches));
      } });
      blocs.push(el('label', { class: 'ligne' }, boite,
        connu && connu.photo ? el('img', { src: connu.photo, alt: '' }) : null,
        el('span', { class: 'texte-ligne' }, a.nom, a.detail ? el('small', {}, a.detail) : null),
        el('b', {}, pourTexte(a.q, a.unite))));
    }
  }
  $('#recuListe').replaceChildren(...blocs);
  $('#recuNotes').onclick = () => versNotes(enTexte(liste));
}

/* ---------- Ajouter / modifier ---------- */
let enCours = null;   // produit en cours de modification
let photo = null;     // photo choisie (data URL)

function montrerPhoto() {
  $('#apercu').hidden = !photo;
  $('#photoTexte').hidden = !!photo;
  if (photo) $('#apercu').src = photo; else $('#apercu').removeAttribute('src');
}

function ouvrirProduit(p) {
  enCours = p;
  const f = $('#formProduit');
  f.reset();
  $('#titreProduit').textContent = p ? 'Modifier le produit' : 'Nouveau produit';
  $('#champProduit').value = p ? p.nom : '';
  $('#champDetail').value = p ? p.detail : '';
  const categorie = p ? p.categorie : onglet === 'l3trar' ? 'l3trar' : filtre === 'menage' ? 'menage' : 'alimentaire';
  $('#blocCategorie').hidden = categorie === 'l3trar';
  f.dataset.categorie = categorie;
  if (categorie !== 'l3trar') f.elements.categorie.value = categorie;
  f.elements.unite.value = p ? p.unite : 'piece';
  photo = p ? p.photo : null;
  montrerPhoto();
  $('#btnSupprimer').hidden = !p;
  $('#dlgProduit').showModal();
}

// réduit la photo pour qu'elle prenne peu de place
async function reduire(fichier) {
  const url = URL.createObjectURL(fichier);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const echelle = Math.min(1, 600 / Math.max(img.width, img.height));
    const toile = el('canvas', {});
    toile.width = Math.round(img.width * echelle);
    toile.height = Math.round(img.height * echelle);
    const ctx = toile.getContext('2d');
    ctx.drawImage(img, 0, 0, toile.width, toile.height);
    const pixels = ctx.getImageData(0, 0, toile.width, toile.height).data;
    let transparent = false;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] < 250) { transparent = true; break; }
    return transparent ? toile.toDataURL('image/png') : toile.toDataURL('image/jpeg', 0.85);
  } finally { URL.revokeObjectURL(url); }
}

function enregistrerProduit(e) {
  e.preventDefault();
  const f = e.target;
  const nom = $('#champProduit').value.trim();
  if (!nom) return dire('Écris quel est le produit.');
  const categorie = f.dataset.categorie === 'l3trar' ? 'l3trar' : f.elements.categorie.value;
  const unite = f.elements.unite.value;
  const infos = { nom, detail: $('#champDetail').value.trim(), categorie, unite, photo };
  if (enCours) {
    // changer d'unité remet une quantité de départ cohérente
    if (enCours.unite !== unite && quantites[enCours.id]) quantites[enCours.id] = unite === 'kg' ? 250 : 1;
    Object.assign(enCours, infos);
  } else {
    const id = 'perso-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    persos.push({ id, ...infos });
    quantites[id] = unite === 'kg' ? 250 : 1;   // un produit ajouté va directement dans la qoffa
    if (categorie !== 'l3trar' && filtre !== 'tout' && filtre !== 'choisis') filtre = categorie;
  }
  ecrire('persos', persos);
  ecrire('quantites', quantites);
  $('#dlgProduit').close();
  dessiner();
  dire('Enregistré');
}

function confirmer(titre, texte, oui, action) {
  $('#confirmeTitre').textContent = titre;
  $('#confirmeTexte').textContent = texte;
  $('#confirmeOui').textContent = oui;
  $('#confirmeOui').onclick = () => { $('#dlgConfirme').close(); action(); };
  $('#dlgConfirme').showModal();
}

/* ---------- Démarrage ---------- */
function brancher() {
  $$('[data-onglet]').forEach((b) => b.onclick = () => { onglet = b.dataset.onglet; dessiner(); });
  $$('[data-filtre]').forEach((b) => b.onclick = () => { filtre = b.dataset.filtre; dessiner(); });
  $$('[data-fermer]').forEach((b) => b.onclick = () => b.closest('dialog').close());

  $('#btnTermine').onclick = terminer;
  $('#btnPartager').onclick = () => partager({ title: 'Liste de courses', url: lien }, async () => {
    if (await copier(lien)) dire('Lien copié'); else montrerLien();
  });
  $('#btnCopier').onclick = async () => { if (await copier(lien)) dire('Lien copié'); else montrerLien(); };
  $('#btnNotes').onclick = () => versNotes(enTexte(articles()));

  $('#btnFait').onclick = () => confirmer('Les courses sont faites ?',
    'Toutes les quantités reviennent à zéro. Tes produits restent dans l’application.',
    'Oui, tout remettre à zéro', () => {
      quantites = {};
      ecrire('quantites', quantites);
      filtre = 'tout';
      dessiner();
      dire('La qoffa est vide. Bravo !');
    });

  $('#formProduit').onsubmit = enregistrerProduit;
  $('#champPhoto').onchange = async (e) => {
    const fichier = e.target.files[0];
    if (!fichier) return;
    try { photo = await reduire(fichier); montrerPhoto(); }
    catch { dire('Cette photo ne peut pas être lue.'); }
  };
  $('#btnSupprimer').onclick = () => confirmer('Supprimer ?', `« ${enCours.nom} » sera retiré de l’application.`, 'Oui, supprimer', () => {
    persos = persos.filter((p) => p !== enCours);
    delete quantites[enCours.id];
    ecrire('persos', persos);
    ecrire('quantites', quantites);
    $('#dlgProduit').close();
    dessiner();
  });
}

async function demarrer() {
  addEventListener('hashchange', () => location.reload());
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (location.hash.startsWith('#liste=')) return afficherRecu(location.hash.slice(7));

  $('#appli').hidden = false;
  try {
    base = await ouvrirBase();
    quantites = (await lire('quantites')) || {};
    persos = (await lire('persos')) || [];
  } catch {
    dire("Attention : l'enregistrement ne marche pas (navigation privée ?).");
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  brancher();
  dessiner();
}
demarrer();
