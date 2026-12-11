# App interne - Magic Parc

Application d'inventaire mobile (PWA) pour l'équipe de Magic Parc, Rennaz (VD).
Next.js 15 (App Router) · TypeScript · Tailwind CSS 4 · Postgres (Neon via Vercel) · Vercel Blob.

## Fonctionnalités
- **Liste** : cartes avec photo, nom, marque, département, quantité · filtre par département · recherche (nom/marque, sans accents) · boutons − / + et saisie directe de la quantité.
- **Ajout** (`/ajouter`) : nom*, département*, marque, quantité*, photo (appareil photo ou galerie). La photo est compressée sur le téléphone (1600 px, JPEG) puis envoyée sur Vercel Blob.
- **Fiche** (`/article/[id]`) : photo en grand, ajustement de quantité, modification de tous les champs (y compris la photo), suppression avec confirmation. L'ancienne photo est supprimée du stockage quand elle est remplacée ou quand l'article est supprimé.
- **Temps réel** : la liste se rafraîchit à chaque retour sur l'app et toutes les 20 s. Les + / − sont des ajustements atomiques en base (`quantity = quantity + 1`) : deux employés qui comptent en même temps ne s'écrasent pas.
- **PWA** : installable sur l'écran d'accueil (Android et iPhone), s'ouvre même avec un réseau faible.

## Déploiement sur Vercel (≈ 10 min)

1. **Code sur GitHub** : créez un dépôt `inventaire_MagicParc` et poussez ce dossier.
   ```bash
   git init && git add . && git commit -m "Inventaire Magic Parc"
   git branch -M main
   git remote add origin https://github.com/<compte>/inventaire_MagicParc.git
   git push -u origin main
   ```
2. **Projet Vercel** : vercel.com → *Add New → Project* → importez le dépôt.
   Nom du projet : `inventaire-magicparc` (Vercel n'accepte que des minuscules, chiffres et `-`, `_`, `.` ; `inventaire_magicparc` fonctionne aussi). Framework : Next.js, aucun réglage à changer.
3. **Base de données** : dans le projet → *Storage* → *Create Database* → **Neon (Postgres)** → région **Frankfurt (eu-central-1)** → *Connect* au projet. La variable `DATABASE_URL` est ajoutée automatiquement.
4. **Photos** : *Storage* → *Create* → **Blob** → *Connect* au projet. La variable `BLOB_READ_WRITE_TOKEN` est ajoutée automatiquement.
5. **Redéployer** : *Deployments* → ⋯ → *Redeploy* (pour prendre en compte les variables).

La table `items` est créée automatiquement au premier appel. Pour la créer à la main : `npm run db:migrate` (schéma dans `db/schema.sql`).

Ensuite, chaque `git push` sur `main` redéploie automatiquement.

## Installer l'app sur le téléphone
- **iPhone (Safari)** : ouvrir l'URL → bouton Partager → *Sur l'écran d'accueil*.
- **Android (Chrome)** : ouvrir l'URL → menu ⋮ → *Installer l'application*.

## Accès : lien + code secret
L'app est protégée par un **code d'accès commun** à l'équipe. Sans le code, toutes les pages renvoient vers `/connexion` et les API répondent 401.

- Le code est défini dans Vercel → *Settings → Environment Variables* → `ACCESS_CODE` (Production + Preview), puis *Redeploy*. Il n'est jamais écrit dans le code source (le dépôt est public).
- Une fois le code saisi, l'accès dure **jusqu'à la fermeture de l'app ou de l'onglet** (cookie de session signé `httpOnly` + marqueur `sessionStorage` vérifié par `components/AccessGuard.tsx`). À la réouverture, le code est redemandé.
- **Changer le code** dans Vercel (+ redéploiement) déconnecte immédiatement tous les appareils.
- Tant que `ACCESS_CODE` n'est pas défini, personne ne peut entrer (l'app reste fermée).

Le mécanisme est dans `lib/auth.ts` + `middleware.ts` + `app/api/acces/route.ts`.

## Menu d'applications (accueil)
Après le code d'accès, l'app s'ouvre sur un menu de tuiles (`/`) : Objets trouvés, Inventaire, Bons Cadeaux, Gestion des Stocks F&B. Chaque module a un bouton **Accueil** (icône grille, en haut à gauche) pour revenir au menu.
- Les modules sont déclarés dans `lib/modules.ts` (nom, icône, couleur, adresse). Pour en ajouter un : une entrée dans ce fichier + une page `app/<adresse>/page.tsx`.
- L'inventaire est à l'adresse `/inventaire`.

## Onglet « Objets trouvés »
Onglet `/objets-trouves`, accessible avec le code d'équipe. Chaque fiche : photo (appareil photo ou galerie), nom de l'objet, date où il a été trouvé, employé qui l'a trouvé (obligatoire), date de récupération, prénom, nom et téléphone de la personne venue le récupérer (sélecteurs de date natifs du téléphone).
- Case « Nous avons été contactés par le propriétaire de l'objet » : si cochée, section Prénom / Nom / Téléphone du propriétaire (enregistrée seulement si la case est cochée).
- Case « L'objet a été récupéré » : si cochée, section Récupération (date — aujourd'hui par défaut —, prénom, nom, téléphone) ; décochée, rien n'est enregistré pour la récupération.
- Carte **rouge** tant qu'aucune date de récupération n'est saisie, **verte** dès qu'elle l'est.
- Filtres Tous / Perdus / Récupérés, recherche par objet ou par personne.
- Données en base (table `lost_items`), photos sur Vercel Blob.

## Onglet « Bons Cadeaux » (administrateur)
Onglet séparé (`/bons-cadeaux`) pour gérer les bons cadeaux : nom, nombre, valeur unitaire en CHF, emplacement de stockage, notes. Totaux (nombre de bons, valeur totale) en haut de page. Données en base (table `gift_cards`), partagées entre tous les appareils.

- Protégé par un **mot de passe administrateur distinct** : variable `ADMIN_CODE` dans Vercel (le code d'équipe `ACCESS_CODE` ne l'ouvre pas).
- Vérifié côté serveur à chaque appel (`lib/admin-guard.ts`) : sans mot de passe admin, l'API répond 403.
- Se reverrouille en quittant l'onglet, avec le bouton « Verrouiller » et à la fermeture de l'app.
- Pour changer le mot de passe : modifier `ADMIN_CODE` dans Vercel puis redéployer.

## Module « Gestion des Stocks F&B » (administrateur)
Module `/stocks-fnb` pour la direction F&B : on dépose un **bon de livraison fournisseur** (PDF, photo ou Excel), Claude en extrait les lignes, l'app les rapproche des produits Odoo, puis **un humain valide** avant que la réception (`stock.picking`) soit créée sur `magicparc.odoo.com`. Les modifications après coup (bon corrigé, erreur de comptage) sont suivies par versions et répercutées dans Odoo (mise à jour de la réception, ajustement d'inventaire ou réception complémentaire).

**Accès réservé aux administrateurs** — une personne qui n'a que le code d'équipe ne peut ni voir les bons ni appeler l'API :
- Mot de passe : `FNB_ADMIN_CODE` dans Vercel ; si cette variable est vide, c'est `ADMIN_CODE` (le même que les Bons Cadeaux) qui s'applique. Conseil : définir un `FNB_ADMIN_CODE` distinct si les personnes autorisées ne sont pas les mêmes.
- Déverrouiller les Bons Cadeaux **n'ouvre pas** ce module (cookie séparé `imp_admin_fnb`, signé HMAC).
- Double contrôle côté serveur : `middleware.ts` refuse toute requête `/api/fnb/*` sans le cookie admin F&B (403), et chaque route le revérifie (`lib/fnb/guard.ts`). Odoo et Claude ne sont jamais appelés depuis le navigateur.
- Se reverrouille en quittant le module, avec le bouton « Verrouiller » et à la fermeture de l'app. Mauvais mot de passe : réponse ralentie (800 ms).

Fonctionnement :
- **Nouveau bon** (`/stocks-fnb/nouveau`) : PDF, photo (réduite automatiquement dans le navigateur) ou Excel, **4,4 Mo max** (limite Vercel de 4,5 Mo par requête) — au-delà, message clair invitant à compresser ou découper le fichier. Un Excel contenant plusieurs livraisons crée un bon par livraison.
- **Rapprochement** : code-barres → référence interne → référence fournisseur → **mémoire** (désignation déjà validée sur un bon précédent, même fournisseur d'abord) → nom (Claude départage les 5 meilleurs candidats) → **reconnaissance IA sur tout le catalogue Odoo** pour les désignations éloignées (« coca 33cl » → « Coca-Cola Classic »), avec refus des pièges de format (bouteille 1L ≠ cocktail ou dose servie). Le nom importé dans Odoo est toujours le nom officiel Odoo. Couleurs : vert ≥ 85 %, jaune = produit proposé à vérifier, rouge = aucun produit. **Proposition par défaut** : dès 35 % de confiance, le meilleur produit Odoo est présélectionné (jaune, « Proposition automatique ») : on corrige les rares erreurs au lieu de tout choisir à la main ; la simulation liste les propositions à confiance faible. Produit introuvable : bouton « Créer le produit » sur la ligne, avec résumé avant confirmation — nom du bon (nettoyé), prix d'achat = prix unitaire du bon, prix de vente 0, suivi de l'inventaire activé, ni point de vente ni commande autonome (champs ignorés si ces modules sont absents). **Le produit n'est créé dans Odoo qu'au moment de l'import** du bon (badge « À créer » d'ici là ; aucun doublon si l'import est relancé). Après création, la case « Disponible en commande autonome » est réécrite à non et vérifiée, car Odoo la coche d'office. Un produit créé est **un produit d'achat uniquement** : case Achat cochée, case Vente décochée (jamais destiné à la revente par défaut), fournisseur du bon dans l'onglet Achat.
- **Onglet Achat / onglet Vente** (à chaque import) : on ne part jamais du principe qu'un produit est vendu. La case Vente et l'onglet Vente ne sont jamais modifiés par l'app : seule la fiche Odoo existante dit si le produit est revendu (une bouteille de gin pour les cocktails reste non vendable). Onglet Achat : case Achat cochée si besoin, fournisseur du bon ajouté s'il manque (`product.supplierinfo`), prix d'achat fournisseur mis à jour avec le prix du bon quand il est dans l'unité du produit Odoo. La simulation annonce ces changements ; un fournisseur introuvable dans Odoo est signalé (rien n'est créé côté contacts).
- **Bons dans une autre langue** (allemand, italien, anglais…) : la désignation est gardée telle qu'écrite et l'IA en donne une traduction française (affichée « FR : … » sous la ligne), utilisée pour chercher et rapprocher les produits du catalogue Odoo en français et pour préremplir le nom d'un produit à créer.
- **Suivi systématique** : à l'import d'un bon, le suivi de l'inventaire est activé sur tous les produits du bon qui ne l'avaient pas (annoncé à la simulation ; un refus d'Odoo sur un produit est signalé sans bloquer l'import).
- **Mémoire** : chaque choix manuel et chaque import validé enregistre « désignation fournisseur → produit Odoo » (table `fnb_product_aliases`), reconnu d'office aux bons suivants.
- **Stock en direct** (onglet *Stock*) : quantités lues dans Odoo (lecture seule), actualisées toutes les 30 s, alerte entre 1 et 29 unités — un produit à 0 n'est jamais en alerte (suivi pas encore initialisé ou volontairement non utilisé) — (seuil modifiable à l'écran, ou `FNB_STOCK_ALERT_THRESHOLD`), compteur rouge sur l'onglet et notification navigateur optionnelle. Seuls les produits avec « Suivre l'inventaire » ont une quantité ; les produits reçus sans suivi sont signalés. Colonnes **Catégorie PdV** (`pos_categ_ids`, si le Point de vente est installé) et **Catégorie de produit** (`categ_id`), avec un filtre déroulant pour chacune et un tri par catégorie.
- **Import** : simulation (dry-run) par défaut, puis création de la réception en brouillon/confirmée ; la **validation** dans Odoo demande une double confirmation. Origine `AI-BL-<n° du bon>`.
- Historique, statuts, vue avant/après des versions, bouton « Marquer comme modifié ».

Décisions MVP : Odoo **16 à 19** (Magic Parc : Odoo Online 19 ; l'API JSON-RPC y est dépréciée mais fonctionne — le mode JSON-2, `ODOO_API_MODE=json2`, est à finaliser avant sa suppression par Odoo) (JSON-RPC, plan **Custom** requis pour l'API) · quantités dans l'**unité Odoo du produit**, avec avertissement si l'unité du bon diffère (conversion par conditionnement en V2) · **pas de prix** sur les mouvements · réceptions **libres** (sans bon de commande) · un seul entrepôt, type « Réceptions » détecté automatiquement · utilisateur Odoo technique *Inventaire : Administrateur* + *Achats : Utilisateur*.

### Configuration (Vercel → Settings → Environment Variables, Production + Preview)
| Variable | Rôle |
|---|---|
| `FNB_ADMIN_CODE` | Mot de passe du module (facultatif : `ADMIN_CODE` sinon) |
| `ODOO_URL` | `https://magicparc.odoo.com` |
| `ODOO_DB` | Nom de la base (généralement `magicparc`) |
| `ODOO_USERNAME` | Identifiant du compte bot Odoo |
| `ODOO_API_KEY` | Clé API du compte bot |
| `RECEIPTS_PICKING_TYPE_ID` | Facultatif : id du type « Réceptions » (détecté sinon) |
| `ANTHROPIC_API_KEY` | Clé API Claude (platform.claude.com) |
| `CLAUDE_MODEL` | Facultatif (défaut `claude-sonnet-5-5`) |
| `ODOO_DEBUG` | Facultatif : `1` pour journaliser chaque appel Odoo |

Les bons sont stockés dans la même base Neon que le reste (table `fnb_sessions`, créée automatiquement). L'extraction peut durer jusqu'à 300 s (`maxDuration`, plan Vercel Pro).

### Préparer Odoo
1. *Paramètres → Utilisateurs → Nouveau* : `Stock AI Bot`, utilisateur interne, droits **Inventaire : Administrateur** (nécessaire pour les ajustements d'inventaire) et **Achats : Utilisateur**.
2. Se connecter avec ce compte → *Préférences → Sécurité du compte → Nouvelle clé API* → copier la clé dans `ODOO_API_KEY` (noter la date d'expiration).
3. Vérifier : `npm run fnb:odoo-check` (avec un `.env.local` rempli) affiche la version, les droits du bot et les types de réception ; dans l'app, le bandeau en haut de la liste des bons fait le même test.
4. Pour un bon rapprochement : codes-barres / références internes renseignés sur les produits, références fournisseur dans l'onglet *Achats*.
5. **Suivi du stock** : l'app coche elle-même « Suivre l'inventaire » sur chaque produit d'un bon importé. Les réceptions importées avant ce réglage ne sont pas comptées : saisir le stock de départ (inventaire physique) dans Odoo. Le bot Odoo doit pouvoir modifier les produits (droits Inventaire administrateur).
6. Le module Achats est facultatif : sans lui, l'étape « référence fournisseur » du rapprochement est simplement sautée.

### Tester sans Odoo ni vrais bons
```bash
npm run fnb:mock-odoo        # faux Odoo sur http://localhost:8069 (MOCK_ODOO_VERSION=saas~19.2+e, 16.0… ; MOCK_ODOO_DB, MOCK_ODOO_NO_PURCHASE=1, MOCK_ODOO_MOVE_UOM=product_uom_id)
npm run fnb:samples          # régénère les bons d'exemple fictifs dans samples/fnb/
npm test                     # tests du calcul des écarts entre versions
```
Puis `ODOO_URL=http://localhost:8069` (base, identifiant et clé quelconques) dans `.env.local`.

Détails techniques : `docs/stocks-fnb-architecture.md`.

## Développement local
```bash
npm install
npx vercel link && npx vercel env pull .env.local   # récupère DATABASE_URL et BLOB_READ_WRITE_TOKEN
npm run dev                                          # http://localhost:3000
```

## Structure
```
app/
  page.tsx                 Liste d'inventaire
  ajouter/page.tsx         Ajout d'un article
  article/[id]/page.tsx    Fiche / édition / suppression
  api/items/route.ts       GET (liste) · POST (création)
  api/items/[id]/route.ts  GET · PATCH (champs ou {delta}) · DELETE
  api/upload/route.ts      Upload photo → Vercel Blob
  manifest.ts              Manifest PWA
components/                Carte, formulaire, sélecteur photo, compteur, toasts
lib/                       Base de données, validation, départements, auth, compression image
public/sw.js               Service worker
db/schema.sql              Schéma Postgres
app/stocks-fnb/            Module Gestion des Stocks F&B (layout = verrou admin)
app/api/fnb/               API du module (admin, extract, match, import, sessions, odoo/*)
lib/fnb/                   Odoo, Claude, rapprochement, réceptions, versions, stockage
components/fnb/            Écrans du module (+ ui/ : boutons, badges, dialogues)
scripts/fnb-*.mjs          Vérification Odoo, faux Odoo, génération d'exemples
```

## Charte graphique
`#bddad5` mint · `#7db8b4` sage · `#2a7e74` teal (boutons) · `#014c45` pine (titres) · `#002f29` forest (texte, header) — définies dans `app/globals.css` (`@theme`).
