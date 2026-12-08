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
Après le code d'accès, l'app s'ouvre sur un menu de tuiles (`/`) : Objets trouvés, Inventaire, Bons Cadeaux. Chaque module a un bouton **Accueil** (icône grille, en haut à gauche) pour revenir au menu.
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
```

## Charte graphique
`#bddad5` mint · `#7db8b4` sage · `#2a7e74` teal (boutons) · `#014c45` pine (titres) · `#002f29` forest (texte, header) — définies dans `app/globals.css` (`@theme`).
