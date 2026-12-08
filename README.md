# Inventaire Magic Parc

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

## Comptes et connexion
Chaque personne crée son compte avec son **email + mot de passe** (8 caractères minimum) sur `/inscription`, puis se connecte sur `/connexion`. Sans session, toutes les pages redirigent vers la connexion et les API répondent 401.

| Fonction | Où |
|---|---|
| Créer un compte | `/inscription` |
| Se connecter | `/connexion` (session de 30 jours) |
| Se déconnecter / changer de mot de passe | icône 👤 en haut à droite → `/compte` |
| Mot de passe oublié | `/mot-de-passe-oublie` → lien par email, valable 1 h, usage unique |

Sécurité : mots de passe hachés (scrypt), cookie `httpOnly`, blocage 15 min après 8 essais ratés, 3 demandes de réinitialisation max par heure, toutes les sessions fermées après une réinitialisation.

**Emails de réinitialisation** : à configurer dans Vercel → *Settings → Environment Variables* (voir `.env.example`) :
- soit `RESEND_API_KEY` + `EMAIL_FROM` (resend.com, domaine vérifié),
- soit `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` + `EMAIL_FROM` (votre boîte mail existante).

Optionnel : `ALLOWED_EMAIL_DOMAINS=magicparc.ch` pour réserver l'inscription aux adresses de l'entreprise.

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
