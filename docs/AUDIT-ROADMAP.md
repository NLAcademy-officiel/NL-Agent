# NL-Agent — Audit initial et feuille de route

Date de l'audit : 2026-12-02
Branche de travail : `feature/nl-agent-evolution`
Périmètre : inspection statique des fichiers accessibles dans le dépôt. Aucun test d'exécution, audit des secrets, accès à la base de production ou test d'intrusion n'a été effectué.

## Direction produit validée

NL-Agent sera un assistant hybride :
- **NL-Agent Assistant** : assistant généraliste pour les questions, la rédaction, le programmation, l'analyse de fichiers et la recherche.
- **NL-Agent Business** : outils spécialisés pour les entreprises (agents, base de connaissances, CRM, prospects, canaux et automatisations).
- Les deux expériences partageront une couche d'identité, de mémoire, de modèles IA, d'outils, de quotas et de sécurité.

Modèle économique envisagé : accès gratuit avec quota limité pour découvrir l'assistant ; capacités avancées et fonctionnalités Business dans des offres payantes. Les quotas et prix restent à définir.

## Éléments existants confirmés

- Next.js 14.2.5, React 18.3.1, TypeScript.
- Prisma 5.18 et PostgreSQL.
- Authentification par JWT signé avec `jose`, cookie HTTP-only et mots de passe hachés avec bcryptjs.
- Modèles Prisma pour utilisateurs, organisations, agents, canaux, contacts, conversations, messages, prospects, connaissances, abonnements, paiements et usage.
- Routes de conversations et messages qui vérifient la session et filtrent les conversations par organisation.
- Route de chat public avec intégration OpenAI, base de connaissances d'agent et persistance des messages.
- Projet Vercel `nl-agent` associé au dépôt GitHub ; domaine `nl-agent.vercel.app`.

## Constats classés par priorité

### P0 — Sécurité avant ouverture

1. **Rôle administrateur global attribué à tout nouvel inscrit**
   - `app/api/auth/register/route.ts` crée chaque compte avec le rôle `OWNER`.
   - `app/admin/page.tsx` autorise l'accès global lorsque `session.role === "OWNER"`.
   - Le tableau d'administration interroge des données globales (organisations, utilisateurs, conversations, prospects, agents et paiements).
   - Le type `UserRole` dans `prisma/schema.prisma` ne distingue pas un propriétaire d'organisation d'un administrateur de plateforme.
   - Correction requise : introduire un rôle distinct `PLATFORM_ADMIN`, réserver l'administration globale à ce rôle, conserver `OWNER` pour l'organisation du client et prévoir une procédure contrôlée de promotion du compte administrateur initial. Ne pas déployer cette correction sans plan de migration et de promotion du compte initial.

2. **Protection contre les abus des routes d'authentification et du chat public à vérifier**
   - Les fichiers inspectés ne montrent pas de rate limiting local dans les handlers login, register et public-chat.
   - Vérifier aussi les protections globales éventuelles (middleware, WAF, plateforme) avant de conclure qu'elles sont absentes.
   - Ajouter des limites par IP, compte, widget et organisation, ainsi que des plafonds de taille de requête et de consommation.

3. **Durée et révocation des sessions**
   - `lib/auth/session.ts` émet des JWT valables 7 jours.
   - Aucun mécanisme de révocation ou de rotation n'est visible dans ce module.
   - Évaluer un identifiant de session révocable, la rotation et la révocation à la déconnexion ou au changement de mot de passe.

### P1 — Fiabilité et expérience Assistant

4. **Historique public : sélection des 20 premiers messages**
   - Dans `app/api/public-chat/route.ts`, l'historique est demandé avec `orderBy: createdAt asc` et `take: 20`.
   - Cette combinaison renvoie les 20 plus anciens messages, et non les 20 derniers, lorsque la conversation dépasse 20 messages.
   - Correction : prendre les 20 plus récents en ordre descendant, puis les remettre en ordre chronologique avant l'appel au modèle.

5. **Streaming conversationnel**
   - Le chat public utilise actuellement `chat.completions.create` sans `stream: true`.
   - Concevoir un endpoint streaming avec persistance sûre de la réponse finale, gestion d'annulation et retours d'erreur.

6. **Dashboard encore incomplet**
   - `app/dashboard/page.tsx` affiche des valeurs « — » et indique que les statistiques et la configuration de l'agent seront intégrées ultérieurement.
   - Brancher les indicateurs sur des agrégations réelles et présenter des états vides explicites.

7. **Historique et gestion des conversations**
   - Vérifier pagination, recherche, renommage, archivage, suppression, chargement progressif et isolation multi-organisation.
   - Éviter de charger l'intégralité des messages d'une conversation sans pagination.

8. **Gestion des erreurs et validation**
   - Uniformiser les schémas de validation des entrées, limites de longueur, types de contenu, erreurs API et identifiants de corrélation.

### P1 — Base de données et déploiement

9. **Synchronisation Prisma pendant le build**
   - `package.json` définit `build` comme `prisma db push && next build`.
   - Risque : le build de déploiement modifie directement le schéma de la base.
   - Préférer des migrations versionnées, relues et appliquées explicitement via `prisma migrate deploy`, après vérification de l'historique de migration existant et de l'état réel de la base.

10. **Vérifications de livraison**
    - Ajouter/valider lint, typecheck, tests unitaires et tests d'intégration dans CI.
    - Tester les autorisations entre deux organisations distinctes et les parcours de connexion/inscription.

### P2 — Capacités produit

11. Créer l'espace Assistant avec conversations persistantes, nouveau chat, titres, recherche, archivage et export.
12. Ajouter une mémoire explicite et contrôlable par utilisateur, séparée de l'historique brut.
13. Ajouter l'import de documents, extraction de texte, stockage privé, indexation et recherche dans les connaissances.
14. Ajouter recherche Web et outils avec autorisations, limites, confirmations pour actions sensibles et journalisation.
15. Ajouter sélection de modèle selon tâche, coût, latence et disponibilité.
16. Faire évoluer NL-Agent Business : gestion des agents, connaissances, CRM, prospects, widget, WhatsApp et automatisations.

### P3 — Commercialisation

17. Quotas gratuits, compteurs d'usage et limites par modèle.
18. Offres payantes, intégration Chariow et gestion des abonnements après définition des règles commerciales.
19. Observabilité : coût par conversation, tokens, latence, erreurs et taux de réussite.
20. Tests de charge, sauvegardes et procédures de restauration.

## Administrateur initial désigné

- Adresse désignée par le propriétaire du projet : `melchiorfogue@gmail.com`.
- Rôle cible : `PLATFORM_ADMIN`.
- Cette adresse ne doit pas être promue automatiquement sur la seule base d'une inscription ou d'une valeur e-mail fournie par le navigateur.
- Procédure requise : confirmer que le compte existe et que son propriétaire contrôle bien cette boîte, puis promouvoir le compte via une opération serveur authentifiée ou une migration/commande d'administration contrôlée. Ne jamais exposer de secret de bootstrap dans le client.
- Tant que cette opération n'est pas réalisée et vérifiée, l'accès à l'administration globale n'est pas considéré comme configuré.

## Plan d'exécution proposé

1. Terminer l'inventaire des routes, composants, middleware, dépendances et workflows CI.
2. Établir les tests de sécurité et les critères d'acceptation.
3. Corriger la séparation `PLATFORM_ADMIN` / `OWNER` avec migration et procédure de bootstrap.
4. Corriger l'historique du chat et ajouter protections d'abus.
5. Remplacer le `db push` du build par une stratégie de migrations vérifiée.
6. Construire le socle conversationnel Assistant (streaming, historique, mémoire, quotas).
7. Développer fichiers, recherche et outils.
8. Finaliser les fonctionnalités Business et la monétisation.

## Garde-fous de livraison

- Ne pas modifier directement `main`.
- Travailler sur `feature/nl-agent-evolution`.
- Ne pas exécuter de migration sur la base de production sans inspection et validation.
- Ne pas exposer ni recopier de secrets.
- Préserver les parcours existants ; ajouter des tests de non-régression.
- Ouvrir une Pull Request et ne fusionner qu'après validation.

## Limites de cet audit initial

Cet audit est statique et partiel. Il ne constitue pas une certification de sécurité. Les variables Vercel, les journaux détaillés, la base PostgreSQL, les dépendances transitives, l'ensemble des composants et tous les handlers doivent encore être inspectés. Les mesures de protection configurées au niveau de Vercel ou d'un proxy doivent être vérifiées avant de qualifier un risque d'absence de protection.


## Récupération du mot de passe — implémentation initiale

Sur la branche `feature/nl-agent-evolution`, les éléments suivants ont été ajoutés :

- Lien « Mot de passe oublié ? » sur la page de connexion.
- Pages `/auth/forgot-password` et `/auth/reset-password`.
- Routes POST `/api/auth/forgot-password` et `/api/auth/reset-password`.
- Jeton aléatoire de 256 bits, stocké sous forme de SHA-256, expiration de 30 minutes et usage unique.
- Réponse générique à la demande afin de limiter l'énumération des comptes.
- Modèle Prisma `PasswordResetToken`, lié à l'utilisateur avec suppression en cascade.

### Configuration nécessaire avant utilisation

Configurer dans l'environnement Vercel Preview (et ultérieurement Production après validation) :

- `APP_URL` : URL exacte de l'environnement ciblé (URL Preview pour Preview, domaine officiel pour Production).
- `RESEND_API_KEY` : clé API Resend, conservée exclusivement côté serveur.
- `RESEND_FROM_EMAIL` : adresse d'expédition vérifiée auprès de Resend.

Le modèle Prisma doit être appliqué à la base de données de l'environnement de preview avant le test. **Ne pas appliquer de migration ni lancer `prisma db push` sur la base de production pour cette étape.** Le script de build actuel exécute encore `prisma db push`; vérifier la configuration Vercel et la séparation des bases Preview/Production avant tout déploiement de branche.

### Contrôles encore requis avant de déclarer la fonctionnalité prête

- Ajouter une limitation de débit distribuée sur les demandes de récupération et les tentatives de validation.
- Ajouter une protection contre les abus de l'envoi d'e-mails et un nettoyage périodique des jetons expirés.
- Révoquer les sessions existantes après changement du mot de passe (non implémenté dans cette première version).
- Exécuter typecheck, lint, tests API et test réel de réception e-mail en Preview.
- Confirmer le fonctionnement du fournisseur d'e-mail et l'authenticité du domaine expéditeur.

**Statut : code ajouté sur la branche de travail ; fonctionnalité non encore validée en environnement, non déclarée opérationnelle et non fusionnée dans `main`.**
