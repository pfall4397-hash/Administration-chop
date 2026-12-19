# CHOP CONNECT ADMIN — Guide de déploiement indépendant

Ce projet est une application d'administration **indépendante** destinée au dépôt GitHub :
`CHOP-CONNECT-ADMIN`

Il se connecte directement aux services existants de **CHOP CONNECT** sans créer de nouvelle base de données :
- **Firebase Project** : `gen-lang-client-0631129888`
- **Firestore Database ID** : `ai-studio-4d3573c0-6341-4a8f-80c4-0c8ac1e40474`
- **Supabase Storage Project** : `qctnusdxyhpzolubnjkf` (bucket `shopconnect-media`)
- **Super-Admin Bootstrap** : `pfall4397@gmail.com` (e-mail vérifié requis)

## 1. Créer le dépôt indépendant `CHOP-CONNECT-ADMIN`

```bash
git init
git add .
git commit -m "feat: initial CHOP CONNECT ADMIN platform"
git branch -M main
git remote add origin https://github.com/pfall4397-hash/CHOP-CONNECT-ADMIN.git
git push -u origin main
```

Ne modifiez ni n'écrasez le dépôt principal `CHOP-CONNECT`.

## 2. Variables d'environnement serveur

Configurez les secrets sur votre hébergeur Node.js (Cloud Run, Render, Railway ou VPS) à partir de `.env.example` :
- `FIREBASE_PROJECT_ID=gen-lang-client-0631129888`
- `FIREBASE_DATABASE_ID=ai-studio-4d3573c0-6341-4a8f-80c4-0c8ac1e40474`
- `FIREBASE_SERVICE_ACCOUNT_JSON` (JSON de compte de service Firebase — **jamais** dans le frontend)
- `ADMIN_BOOTSTRAP_EMAIL=pfall4397@gmail.com`
- `SUPABASE_URL=https://qctnusdxyhpzolubnjkf.supabase.co`
- `SUPABASE_SERVICE_ROLE_KEY` (clé serveur Supabase — **jamais** exposée au navigateur)
- `SUPABASE_STORAGE_BUCKET=shopconnect-media`
- `CORS_ORIGIN=https://votre-domaine-admin.com`

## 3. Autoriser le domaine dans Firebase Authentication

Dans la console Firebase → **Authentication → Settings → Authorized domains**, ajoutez le domaine où est hébergé `CHOP CONNECT ADMIN`.

## 4. Règles Firestore optionnelles

Consultez `firestore.rules.admin-recommended` pour ajouter de façon non destructive les collections `auditLogs`, `adminRoles` et `categoriesMeta` aux règles existantes de `CHOP-CONNECT`.

## 5. Build & lancement production

```bash
npm install
npm run build
npm start
```
