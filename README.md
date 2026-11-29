# Site web BIGAGRI (FR / AR / EN)

Site vitrine trilingue avec catalogue produits administrable, pour **bigagri-dz.com**.

- **Site** : pages statiques générées par `src/build.mjs` (Node, aucune dépendance), très rapides et sans base de données à pirater.
- **Tableau de bord** : [Decap CMS](https://decapcms.org) (open source, gratuit) sur `/admin` : produits, catégories, catalogues PDF, fiches techniques, actualités, textes des pages et coordonnées, sans écrire de code.
- **Hébergement** : Cloudflare Pages (gratuit : visites illimitées, 500 mises à jour/mois, CDN mondial). Formulaire de contact par une Cloudflare Function (`functions/api/contact.js`) : e-mail via Resend, anti-spam honeypot + Cloudflare Turnstile (optionnel), archive des messages (KV, optionnel).
- **Aucune licence payante.** Chaque modification faite dans le tableau de bord est un commit Git : historique complet et sauvegarde automatique.

## Arborescence

```
content/            contenu modifiable depuis /admin (JSON, une entrée = un fichier)
  products/         produits (FR + AR + EN dans le même fichier)
  categories/       catégories
  catalogs/         catalogues PDF
  news/             actualités
  pages/            accueil, à propos, mentions légales
  settings/site.json  téléphone, WhatsApp, email, adresse, réseaux sociaux
static/             copié tel quel : assets/ (CSS, JS, logo), uploads/ (photos, PDF), admin/ (Decap)
src/build.mjs       générateur  ·  src/i18n.mjs  textes de l'interface (menus, boutons)
functions/          Cloudflare Pages Functions : index.js (langue du navigateur), api/contact.js (formulaire),
                    api/auth.js + api/callback.js (connexion GitHub du tableau de bord)
static/_headers     en-têtes de sécurité et cache  ·  .node-version  version de Node pour le build
```

Pages générées pour chaque langue (`/fr/`, `/ar/` en RTL, `/en/`) : accueil, à propos, produits (filtre par catégorie, disponibilité et recherche), fiche produit, catalogues, actualités, article, contact, mentions légales. Plus `sitemap.xml` (avec hreflang), `robots.txt`, `404.html`.

## Commandes

```bash
node src/build.mjs            # génère dist/
node src/serve.mjs            # http://localhost:8080
npx decap-server              # (autre terminal) tableau de bord en local sur http://localhost:8080/admin/
node src/build.mjs --preview  # + page de démo du tableau de bord (admin/demo.html), sans sauvegarde
```

## Mise en ligne sur Cloudflare Pages (une seule fois)

1. **GitHub** : créer un dépôt privé `bigagri-site` et y pousser ce dossier. Remplacer `OWNER/bigagri-site` dans `static/admin/config.yml` par `<compte>/bigagri-site`.
2. **Cloudflare** (compte gratuit) : *Workers & Pages → Create → Pages → Connect to Git*, choisir le dépôt.
   - Build command : `node src/build.mjs` · Build output directory : `dist` · Framework : *None*.
   - Variables (Settings → Variables and Secrets) : `SITE_URL=https://bigagri-dz.com`.
   Le site est en ligne sur `https://<projet>.pages.dev`.
3. **Connexion au tableau de bord** : sur GitHub, *Settings → Developer settings → OAuth Apps → New* :
   Homepage `https://<projet>.pages.dev` (puis le domaine), callback `https://<projet>.pages.dev/api/callback`.
   Dans Cloudflare, ajouter les secrets `GITHUB_CLIENT_ID` et `GITHUB_CLIENT_SECRET`. Après passage sur le domaine, changer la callback en `https://bigagri-dz.com/api/callback`.
4. **Formulaire de contact** : créer un compte gratuit sur resend.com, vérifier le domaine `bigagri-dz.com` (enregistrements DNS indiqués par Resend, à ajouter dans le DNS du domaine – Cloudflare après l'étape 5), créer une clé API.
   Secrets Cloudflare : `RESEND_API_KEY`, `CONTACT_TO=contact@bigagri-dz.com`, `CONTACT_FROM=Site BIGAGRI <site@bigagri-dz.com>`.
   Optionnel : archive de tous les messages : créer un KV namespace et le lier sous le nom `MESSAGES` (Settings → Bindings).
   Optionnel : anti-robot Turnstile : créer un widget (Cloudflare → Turnstile), variable `TURNSTILE_SITEKEY` (clé publique) et secret `TURNSTILE_SECRET`.
   Redéployer après avoir ajouté les variables.
5. **Domaine** : Cloudflare Pages n'accepte le domaine principal (`bigagri-dz.com` sans www) que si ses DNS sont gérés par Cloudflare (gratuit).
   - Cloudflare → *Add a domain* → `bigagri-dz.com` (offre Free). Cloudflare importe les enregistrements existants : **vérifier que les MX (e-mails) et autres enregistrements de LocalhostDZ sont bien recopiés**.
   - Chez LocalhostDZ (espace client du domaine), remplacer les serveurs de noms par les deux indiqués par Cloudflare. Le domaine et les e-mails restent chez LocalhostDZ ; seuls les DNS passent chez Cloudflare.
   - Puis Cloudflare Pages → *Custom domains* : ajouter `bigagri-dz.com` et `www.bigagri-dz.com`. HTTPS automatique.
6. Chaque utilisateur BIGAGRI crée un compte GitHub gratuit et est ajouté comme collaborateur du dépôt. Il se connecte ensuite sur `https://bigagri-dz.com/admin/`.

Après chaque « Publier » dans le tableau de bord, Cloudflare reconstruit le site en environ 1 minute.
Limites gratuites utiles : visites et bande passante illimitées, 500 builds/mois, 100 000 appels de fonctions/jour, Resend 3 000 e-mails/mois (100/jour).

**Transfert vers les comptes BIGAGRI** : GitHub → *Settings → Transfer ownership* du dépôt ; puis reconnecter le dépôt depuis le compte Cloudflare de BIGAGRI (étapes 2 à 5) et recréer l'OAuth App sur leur compte GitHub.

## Guide rapide pour l'équipe BIGAGRI

- **Ajouter un produit** : Produits → *Nouveau Produit*. Remplir le nom, la catégorie, la disponibilité, la photo (carrée, ~1000 px), le résumé, la composition, les doses et la fiche PDF. Compléter les colonnes AR et EN (si vide, le texte français est affiché). Cliquer *Publier*.
- **Changer une disponibilité** : ouvrir le produit → Disponibilité → Disponible / Sur commande / Rupture temporaire → *Publier*.
- **Ajouter un catalogue** : Catalogues PDF → *Nouveau* → téléverser le PDF.
- **Publier une actualité** : Actualités → *Nouvelle* → titre, date, image, texte.
- **Changer le téléphone / WhatsApp / adresse** : Coordonnées & réglages.

## Évolutions prévues

La structure accepte facilement : demande de devis multi-produits (panier de devis), espace professionnel B2B, gestion de stock avancée. Le formulaire de contact propose déjà « Demande de devis » et « Demande de disponibilité » avec le produit pré-rempli depuis chaque fiche.
