# Connexion à PMS via iStep

Voici comment nous comprenons le parcours de connexion et les échanges entre PMS et iStep, à valider ensemble.

```mermaid
sequenceDiagram
    actor U as Utilisateur (navigateur)
    participant F as Interface PMS
    participant A as Serveur PMS
    participant I as iStep (service OAuth2)

    U->>F: Clique sur « Connect »
    F->>A: Démarre la connexion
    A-->>U: Redirige le navigateur vers la page de connexion iStep
    U->>I: Saisit ses identifiants sur la page iStep
    Note over I: Seul iStep reçoit et vérifie les identifiants
    I-->>U: Redirige le navigateur vers PMS avec un code à usage unique
    U->>A: Le navigateur transmet le code au serveur
    A->>I: Échange le code contre des jetons, de serveur à serveur
    I-->>A: Renvoie les jetons, qui ne sont pas envoyés au navigateur
    A-->>U: Crée la session et renvoie le navigateur vers l’interface PMS avec un cookie de session
    F->>A: Demande le profil avec le cookie de session
    A-->>F: Renvoie le profil
    F-->>U: Affiche le profil de l’utilisateur connecté
```
