# NL-Agent — sécurité de la fondation

Date de l'audit initial : 2026-12-06  
Branche de travail : `security/secure-existing-foundation`

## Mesures de préservation

- La branche `main` n'est pas modifiée par cette phase.
- Une sauvegarde de l'état initial existe dans `backup/pre-ai-workforce-2026-12-06`.
- Les changements sont isolés dans une branche de travail et devront être relus avant fusion.

## Mesures ajoutées dans cette branche

- En-têtes HTTP de sécurité : anti-MIME-sniffing, politique de référent, restriction d'intégration en iframe au même site, permissions navigateur minimales et HSTS.
- Désactivation de l'en-tête `X-Powered-By`.
- Ignorer tous les fichiers d'environnement locaux tout en conservant `.env.example`.
- Contrôles automatisés de lint, de types et de validation Prisma sur les push et pull requests.
- Mises à jour automatisées hebdomadaires des dépendances npm et GitHub Actions via Dependabot.

## Points à traiter avant ouverture publique de fonctionnalités autonomes

Ces points n'ont pas été modifiés ni déclarés résolus par cette première étape :

1. Ajouter une limitation de débit robuste aux routes de connexion, inscription, chat public et récupération de mot de passe.
2. Auditer chaque route API pour vérifier l'authentification, le rôle et le cloisonnement par organisation (prévention IDOR).
3. Vérifier la validation des entrées et les limites de taille des corps de requête.
4. Vérifier les webhooks SasPay et Chariow : signature, anti-rejeu, idempotence et journalisation sans données sensibles.
5. Réduire la durée de session si le modèle de risque le demande et prévoir révocation/rotation des sessions.
6. Vérifier les politiques CORS/CSRF des routes qui modifient des données.
7. Activer la protection de la branche principale et exiger une revue + contrôles CI avant fusion.
8. Configurer les secrets uniquement dans l'environnement de déploiement ; ne jamais les committer.
9. Exécuter une analyse des dépendances et traiter les alertes pertinentes après examen de compatibilité.

## Limites de la CI

Le script `npm run build` exécute actuellement `prisma db push`, ce qui nécessite une base de données. La CI initiale ne lance donc pas ce script : elle valide les dépendances, Prisma, ESLint et TypeScript sans toucher à une base réelle. Un build de production complet sera ajouté avec une base de test isolée.

## Règles pour les futurs agents IA

- Aucun agent ne reçoit de secret brut dans son prompt ou ses journaux.
- Les outils sont limités au strict nécessaire (principe du moindre privilège).
- Toute action financière, suppression, publication externe ou modification de production exige une validation humaine explicite.
- Les agents ne peuvent ni modifier leurs propres permissions, ni désactiver les contrôles de sécurité.
- Toute action est journalisée avec l'identité de l'agent, la mission, le résultat et l'horodatage.
