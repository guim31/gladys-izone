# iZone

Cette intégration relie Gladys à une climatisation gainable **iZone**
(régulation par zones et pilotage de l'unité, fabriquée par Airstream
Components en Australie) par son **pont iZone**, sur votre réseau local :
pas de cloud, pas de compte.

> **Développée sans le matériel : vos retours sont les bienvenus.** Elle
> suit le document de l'interface Ethernet iZone et l'API locale utilisée
> par l'intégration Home Assistant (python-izone), et a été testée contre une
> simulation fidèle d'un pont (les deux générations d'API, recherche UDP,
> coupures). Dites-nous comment elle fonctionne chez vous sur
> [GitHub](https://github.com/guim31/gladys-izone/issues).

Sans lien avec iZone ni Airstream Components.

## Ce que vous obtenez

### Le climatiseur

Un appareil pour le système (`iZone 000012345`, l'identifiant du pont) :

- **Marche/arrêt** ;
- **Mode** : Auto, Froid, Chaud, Déshumidification, Ventilation ;
- **Consigne** : la température visée par l'unité, par pas de 0,5 °C (15 à
  30 °C, ou les limites du verrouillage éco) ;
- **Ventilation** : Basse, Moyenne, Haute, Maximale ou Auto, selon ce que
  propose votre système ;
- **Température d'air repris** et **Température de soufflage** : l'air qui
  revient à l'unité et l'air qu'elle souffle dans les gaines ;
- **Alertes** : les alertes en cours en clair, ou « Aucune alerte ».

Sur beaucoup de systèmes, l'unité suit la température d'une zone (l'écran
tactile l'affiche comme zone de contrôle) : la consigne affichée sur l'unité
est alors celle de cette zone, et se change sur la zone. La changer sur
l'unité affiche un message qui nomme la zone.

### Les zones

Un appareil par zone, au nom de la zone (`Séjour (iZone)`) :

- **Mode de la zone** : **Ouverte**, **Fermée** ou **Auto (température)** :
  le volet de la zone est ouvert, fermé, ou régulé sur la consigne de la
  zone. Une zone sans sonde de température (zone ouvrir/fermer ou zone
  constante) n'est qu'Ouverte ou Fermée ;
- **Consigne** et **Température** : pour une zone régulée en température.

Les alertes sont **Filtre à nettoyer** (l'avertissement filtre du système),
**Défaut de l'unité** (avec le code de défaut donné par l'unité) et
**Pont injoignable** (trois lectures de suite en échec).

## Prérequis

- Un système iZone avec un pont iZone (le module « CB ») branché sur votre
  réseau. Une adresse IP fixe est préférable (une réservation DHCP dans
  votre box).
- Gladys 5.2 ou plus récent.

## Configuration

1. Installez l'intégration : **Intégrations → Installer depuis GitHub**,
   adresse `https://github.com/guim31/gladys-izone`.
2. **Adresse IP du pont** : laissez-la vide, et Gladys cherche le pont sur
   votre réseau (la requête qu'envoie l'application iZone, via le cœur de
   Gladys). Si rien n'est trouvé, saisissez l'adresse : votre box l'affiche,
   et l'écran tactile la montre dans ses réglages réseau.
3. **Intervalle de rafraîchissement** : fréquence de lecture du pont,
   30 secondes par défaut.
4. **Autoriser Gladys à piloter la climatisation** : activé par défaut.
   Désactivé, Gladys ne fait que lire.
5. **Langue des noms des appareils** : la langue des noms de
   fonctionnalités, des options et des textes d'alerte (français par
   défaut). Les noms sont donnés à l'ajout d'un appareil : changez-la avant
   d'ajouter les appareils.
6. Enregistrez, puis ajoutez le système et les zones voulues depuis l'onglet
   **Découverte**.

## Actions

- **Vérifier la connexion** : lit le pont maintenant (en le cherchant de
  nouveau si l'adresse est vide) et indique ses zones, sa génération d'API et
  ses alertes.

Les commandes s'appliquent tout de suite ; le pont est relu trois secondes
après pour afficher ce que le système a appliqué.

## Scènes

L'intégration ajoute ses propres cartes à l'éditeur de scènes, dans la
catégorie **Intégrations** :

- **Alerte du système iZone** (déclencheur) : une nouvelle alerte, une fois
  par alerte. Choisissez les types d'alertes, ou laissez vide pour toutes.
  Les actions suivantes peuvent utiliser `{{triggerEvent.data.message}}`
  (un message prêt à envoyer), `{{triggerEvent.data.kind}}` (`filter`,
  `ac_error`, `unreachable`) et `{{triggerEvent.data.code}}` (le code de
  défaut). Les alertes déjà présentes au démarrage de l'intégration sont
  affichées sur l'appareil du système, sans déclencher.
- **Changer le mode de toutes les zones** (action) : toutes les zones
  Ouverte, Fermée ou Auto (température) en une fois : toutes fermées en
  partant, toutes en Auto au retour. Auto laisse telles quelles les zones
  sans régulation de température. Elle renvoie le nombre de zones
  concernées.

Marche/arrêt, mode, consigne et ventilation de l'unité, mode et consigne
d'une zone, sont les actions habituelles « Contrôler un appareil » de
Gladys. Toute commande exige **Autoriser Gladys à piloter la
climatisation**.

## Tableau de bord

Ajoutez le widget **Zones iZone** : l'unité en première ligne (mode,
température d'air repris → consigne, ventilation), puis chaque zone avec sa
température, sa consigne et son mode ; puis les alertes en cours. Au-delà
de dix zones, la dernière ligne compte les autres.

- **Afficher les alertes** : activé par défaut.
- **Afficher le bouton marche/arrêt** : activé par défaut, allume ou éteint
  l'unité.
- **Afficher les boutons pour toutes les zones** : désactivé par défaut.
  Trois boutons mettent toutes les zones Ouvertes, Fermées ou en Auto ; le
  choix en cours porte une coche.

Les boutons n'apparaissent que si le pilotage est autorisé.

## Limites

- La recherche passe par le cœur de Gladys (Gladys 5.2 ou plus récent). Si
  votre pont répond à un port fixe plutôt qu'à l'émetteur, rien ne revient :
  saisissez son adresse.
- Le pont annonce aussi ses changements en diffusion UDP : l'intégration ne
  peut pas les entendre depuis son conteneur, et lit le pont à l'intervalle
  choisi.
- Non pris en charge : minuterie de sommeil, favoris et programmes, Free Air
  (affiché par Home Assistant comme préréglage éco), débits d'air minimum et
  maximum des zones, le compteur d'énergie iZone.
- Un pont récent parle l'API « V2 », un plus ancien l'API « V1 » : les deux
  sont prises en charge, choisies automatiquement. Les codes de la V2
  viennent de la documentation du fabricant et de python-izone, sans pont
  pour les confirmer ici.

## Dépannage

- « Aucun pont iZone trouvé sur le réseau » : saisissez son adresse dans la
  configuration. Vérifiez-la en ouvrant `http://<adresse>/SystemSettings`
  dans un navigateur du même réseau : un pont ancien affiche un document
  JSON (un récent peut ne rien répondre à cette adresse, c'est normal).
- « Le pont iZone ne répond pas » : vérifiez son adresse IP et son câble
  réseau.
- « Le système iZone a refusé la commande » : le système est peut-être
  verrouillé sur l'écran tactile, ou l'unité ne prend pas en charge cette
  commande (certaines n'acceptent que marche/arrêt).
- Les logs de l'intégration sont dans **Intégrations → iZone → Logs** ;
  `LOG_LEVEL=debug` montre chaque lecture.

## Crédits

S'appuie sur le document de l'interface Ethernet iZone (AC-DOC-1401-11) et
sur le travail de
l'[intégration Home Assistant](https://www.home-assistant.io/integrations/izone/)
(Apache 2.0) et de la bibliothèque
[python-izone](https://github.com/Swamp-Ig/pizone) de Swamp-Ig (GPL-3.0, lue
pour le protocole, aucun code copié).
