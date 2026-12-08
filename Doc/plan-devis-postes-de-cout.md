# Plan technique : devis par postes de coût, échéancier, en-tête commun des documents

**Date** : 2026-12-08
**Statut** : plan validé sur maquette, pas encore implémenté
**Maquette** : https://claude.ai/artifact/WRCYhDjxwJrftbUsgtCLSt
**Étend** : `Doc/module-cout-production-analyse.md` (coût machine × heure, juillet 2026). Ce plan en reprend le moteur et l'élargit à tous les postes de coût.

## 1. Objectif

Chiffrer un travail comme sur le terrain (postes de coût → coût de revient → marge → prix), puis transmettre ce prix sans ressaisie ni recalcul à la proforma, la commande, l'encaissement et, en phase 2, aux achats.

```
Catalogue (existe) → Devis (nouveau) → Proforma (existe + échéancier) → Commande (existe + échéances) → Achats (phase 2)
```

## 2. Décisions prises avec le métier

| Sujet | Décision |
|---|---|
| TVA | 19,25 %, calculée une seule fois sur le devis, reprise telle quelle ensuite |
| Prix | Le commercial saisit la **marge %** ; prix HT = coût unitaire × (1 + marge) ; TTC arrondi au franc supérieur ; marge réelle après arrondi affichée |
| Fourchette de marge | Celle de `CommercialParams` (min, max, `enforceMarginBlock`), inchangée |
| Postes de coût | Liste **libre** : création, renommage, désactivation ; code facultatif et libre |
| Tarifs | **Par filiale** |
| Modèles de devis | Aucun ; on **copie un devis existant** |
| Gâche | Saisie **par ligne matière**, variable selon le travail et le format |
| Rames, cartons | Conditionnements de l'article (`ItemPackagingUnit`), jamais codés en dur |
| Échéancier | Lignes libellé, déclencheur, %, montant TTC ; total = 100 % |
| En-tête et pied de page | Ceux de la proforma de référence, sur **tous** les documents imprimés (vente, achat, paie, comptabilité, RACI) |
| Achats | Prix moyen lu au devis ; besoins, réservation et proposition d'achat à la commande, en phase 2 |

## 3. Principe : une donnée, une source

| Donnée | Source unique (existante sauf mention) | Usage dans le devis |
|---|---|---|
| Service, options, unité | `Item` (SERVICE), `ProductSpecification`, `baseUnit` | Choix du client affichés ; unité de la quantité |
| Matières | `Item` (STOCK_PRODUCT), `ItemPackagingUnit`, `ItemStock.averageCost` | Poste MATIÈRE : unité, conversion, prix proposé |
| Machines | `Equipment` + `EquipementCostConfig.hourlyRate` | Poste MACHINE : heures × taux |
| Prestations pièce, unité, forfait | **Nouveau** `CostPost` + `CostPostRate` | Postes PIÈCE, UNITÉ, FORFAIT |
| Workflow de production | `ProductionWorkflow` | Précharge les postes MACHINE, comme aujourd'hui |
| Marge min/max | `CommercialParams` | Bornes de la saisie |
| Prix par paliers | `ProductPricingTier` | Non utilisé : reste pour la boutique et les ventes simples |
| Demande de devis boutique | `QuoteRequest` | Point de départ possible d'un devis |

**Un seul moteur de calcul.** Aujourd'hui, le coût machine est saisi à deux endroits : dans `NewOrder.tsx` (commande directe → `OrderItemProductionStep` + `OrderItemProductionSummary`) et dans la proforma (`ProformaItem.productionStepsJson`). Après ce plan, ces deux chemins utilisent le même éditeur de postes et la même fonction de calcul (`quote-pricing.ts`). Les tables `OrderItemProductionStep` et `OrderItemProductionSummary` restent : elles sont alimentées depuis le devis, pour que le contrôle de marge, la production et les statistiques existantes continuent de fonctionner sans changement.

## 4. Découpage en lots

Une branche `git flow feature` par lot, finie dans `develop` après lint, tests, typecheck et vérification des écrans.

| Lot | Branche | Contenu | Dépend de |
|---|---|---|---|
| 0 | `feature/document-letterhead` | En-tête et pied de page communs, champs filiale | — |
| 1 | `feature/cost-posts` | Postes de coût et tarifs par filiale | — |
| 2 | `feature/quotes` | Fiche de devis, export PDF et Excel, copie, commande directe sur le même moteur | 0, 1 |
| 3 | `feature/quote-to-proforma-installments` | Proforma depuis devis, échéancier | 2 |
| 4 | `feature/order-installments` | Échéances sur commande, imputation des encaissements | 3 |
| 5 | `feature/material-needs` (phase 2) | Besoins matières, réservation, proposition d'achat, coût réel | 4 |

---

## Lot 0 : en-tête et pied de page communs

### Schéma
`Subsidiary`, colonnes nullables (migration additive) :
- `legalName` : raison sociale (« CAAP-GROUPE SARL ») ;
- `activityLine1`, `activityLine2` : ligne d'activité sur deux lignes ;
- `brandName` : marque du pied de page (« CaapMedia »).

Repli sur `subsidiaryName` si `legalName` est vide.

### Backend (PDF pdfkit)
- Nouveau `src/common/pdf/letterhead.ts` : `drawLetterhead(doc, subsidiary)` et `drawFooter(doc, subsidiary)`, rejoués à chaque nouvelle page. Couleurs, marges et polices en constantes partagées.
- Modèle visuel : logo, raison sociale en vert, activité, bandeau lime en haut à droite, ville, téléphone et e-mail, filet lime ; pied : filet lime, « raison sociale · marque · NIU ».
- Appliqué aux 7 services PDF : `proforma-pdf`, `invoice-pdf`, `credit-note-pdf`, `order-receipt-pdf`, `payslip-pdf`, `payroll-transfer-order-pdf`, `raci-pdf`. Chacun supprime son en-tête local.

### Frontend (impression navigateur)
- `components/common/DocumentHeader.tsx` et `PrintHeader.tsx` remplacés par un seul `DocumentLetterhead` et un `DocumentFooter`, alimentés par la filiale active.
- Les 15 écrans qui les utilisent basculent dessus : `BonDeCommande`, `BonDeLivraison`, `BonEntree`, `InvoiceModal`, `ProformaTemplateModal`, `PurchaseOrderDetailsModal`, `PayrollDetailsModal`, `TaxDeclarationModal`, `TreasuryStatementModal`, `BalanceGenerale`, `ChartOfAccounts`, `GrandLivre`, `JournalCentralisateur`, `JournalEntries`, `SyscohadaStatements`.
- Paramètres › Filiale : saisie des nouveaux champs.

### Tests
- Spec de `letterhead.ts` : repli sur `subsidiaryName`, nettoyage des caractères de contrôle.
- Specs existantes des services PDF vertes ; contrôle visuel de chaque document dans le navigateur.

---

## Lot 1 : postes de coût

### Schéma
```prisma
enum CostPostKind { MATERIAL  PER_PIECE  PER_UNIT  FLAT  MACHINE }

// Catalogue de groupe, liste libre.
model CostPost {
  id             String       @id
  code           String?      @unique   // facultatif, libre
  label          String
  kind           CostPostKind
  unitLabel      String?                 // « plaque », « couleur »…
  materialItemId String?                 // MATERIAL : article proposé par défaut
  equipmentId    String?                 // MACHINE
  displayOrder   Int
  isActive       Boolean      @default(true)
}

// Tarif par filiale, pour PER_PIECE, PER_UNIT et FLAT.
model CostPostRate {
  id           String  @id
  costPostId   String
  subsidiaryId String
  rate         Decimal @db.Decimal(15, 4)
  @@unique([costPostId, subsidiaryId])
}
```
- MATERIAL : aucun tarif stocké ; prix proposé = `ItemStock.averageCost` de la filiale.
- MACHINE : aucun tarif stocké ; taux = `EquipementCostConfig.hourlyRate`.
- Identifiants via `generate-id.util`, avec un préfixe dédié comme les autres modèles.

### Backend
- Module `src/ecommerce/cost-posts/` : CRUD des postes (ADMIN, SUPER_ADMIN) ; CRUD des tarifs scopé par filiale (`SubsidiaryGuard`) ; DTO class-validator.
- Un poste déjà utilisé dans un devis se désactive, il ne se supprime pas.

### Frontend
- `services/apiE-commerce/apiCostPosts.ts`.
- Paramètres › Postes de coût : liste triable, tarif de la filiale active, textes fr/en.

### Données
Seeder facultatif reprenant les postes de la feuille terrain, sans tarif imposé.

---

## Lot 2 : fiche de devis

### Schéma
```prisma
enum QuoteStatus { DRAFT  VALIDATED  CONVERTED  CANCELLED }

model Quote {
  id, quoteNumber (record-number), subsidiaryId,
  leadId?, opportunityId?, contactId?, quoteRequestId?,
  serviceItemId, specValues Json?, specSnapshot Json?, quantity Int,
  marginPercent Decimal(5,2),
  unitCost Decimal(15,4), unitPriceHt Decimal(15,4), unitPriceTtc Decimal(15,2),
  totalCost, totalHt, taxAmount, totalTtc Decimal(15,2), taxRate Decimal(5,2),
  status QuoteStatus, copiedFromId?, notes?, createdBy, createdAt, updatedAt
}

model QuoteCostLine {
  id, quoteId, costPostId?, label, kind CostPostKind, order Int,
  materialItemId?, packagingUnitId?,               // MATERIAL
  piecesPerSheet Decimal?, wastePercent Decimal?,  // aide au calcul matière
  equipmentId?, hours Decimal?,                    // MACHINE
  quantity Decimal(15,4), multiplier Decimal(15,4) @default(1),
  rate Decimal(15,4), amount Decimal(15,2)
}
```
Un devis porte **un service**. Libellés et tarifs sont copiés dans les lignes : modifier le paramétrage ensuite ne change pas un devis.

### Calcul : `src/crm/quotes/quote-pricing.ts` (fonctions pures)
- Montant de ligne : FLAT = rate ; PER_UNIT = quantity × rate ; PER_PIECE = quantity × multiplier × rate ; MACHINE = hours × rate ; MATERIAL = quantity × rate.
- Aide matière : feuilles = ceil(pièces ÷ poses × (1 + gâche)) ; quantité = ceil(feuilles ÷ facteur du conditionnement choisi). Valeur écrasable.
- Totaux : coût = Σ montants ; coût unitaire = coût ÷ quantité ; HT = coût unitaire × (1 + marge) ; TTC unitaire = ceil(HT × 1,1925) ; HT réel = TTC ÷ 1,1925 ; marge réelle affichée.
- Marge hors `CommercialParams` : refus si `enforceMarginBlock`, sinon avertissement.
- Le serveur recalcule tout à chaque enregistrement ; le front n'envoie que les saisies.

### Backend
- Module `src/crm/quotes/` : create, update (DRAFT seulement), validate, copy, cancel, liste paginée, scoping filiale.
- Création depuis une `QuoteRequest` de la boutique : client, service, options et quantité préremplis.
- Export PDF interne (en-tête du lot 0) et export Excel. Vérifier les CVE de la bibliothèque Excel avant de l'ajouter, sinon export CSV.
- Coûts et marges visibles par COMMERCIAL, FINANCIAL_DIRECTOR, ADMIN et SUPER_ADMIN.

### Commande directe sur le même moteur
- Dans `NewOrder.tsx`, la section « Coût de production » (machines seules) est remplacée par l'éditeur de postes du devis.
- À l'enregistrement, le serveur crée un devis CONVERTED rattaché à la ligne (`OrderItem.quoteId`), puis alimente `OrderItemProductionStep` (postes MACHINE) et `OrderItemProductionSummary` (coût total, marge, prix).

### Frontend
- Commerce & Clients › Devis : liste ; fiche avec client, service et options existantes, quantité, lignes de postes, curseur de marge borné, récapitulatif ; boutons Exporter PDF, Exporter Excel, Copier, Créer la proforma.
- Stock disponible affiché à titre indicatif sur les lignes matière.
- Éditeur de postes en composant réutilisé par le devis et par `NewOrder.tsx`.

### Tests
- `quote-pricing.spec.ts` sur l'exemple Sprit : coût 4 164 000 F, unitaire 83,28 F ; à 15 %, 115 F TTC et marge réelle 15,8 %.
- Bornes de marge, conversion rame et carton, gâche, arrondis.

---

## Lot 3 : devis → proforma, échéancier

### Schéma
- `ProformaItem.quoteId String? @unique`.
- ```prisma
  enum InstallmentTrigger { ON_ORDER  ON_DELIVERY  DAYS_AFTER_DELIVERY  ON_DATE }

  model ProformaInstallment {
    id, proformaId, order Int, label, trigger InstallmentTrigger,
    days Int?, dueDate DateTime?, percent Decimal(5,2), amountTtc Decimal(15,2)
  }
  ```

### Règles
- « Créer la proforma » regroupe un ou plusieurs devis VALIDATED du même client : une ligne de proforma par devis, prix unitaire TTC et montants repris tels quels, sans recalcul de TVA. Les devis passent en CONVERTED.
- Échéancier : Σ % = 100, sinon envoi refusé ; la dernière ligne absorbe l'écart d'arrondi.
- Le versionnage V1/V2 copie l'échéancier.
- PDF proforma : bloc « Échéancier de paiement » et conditions commerciales (délai de livraison, mode de règlement, validité), comme sur le document de référence.
- Les proformas sans devis fonctionnent comme aujourd'hui ; leur échéancier est facultatif.

---

## Lot 4 : échéances sur commande

### Schéma
```prisma
model OrderInstallment {
  id, orderId, order Int, label, trigger InstallmentTrigger, days Int?,
  percent Decimal(5,2), amountTtc Decimal(15,2), dueDate DateTime?
}
```
`OrderItem.quoteId String?` (déjà utilisé par la commande directe du lot 2).

### Règles
- Conversion proforma → commande : `totalAmount` repris tel quel, échéances copiées. `requiredDepositAmount` = montant de l'échéance ON_ORDER quand un échéancier existe, à la place du pourcentage d'acompte par défaut.
- Les dates se fixent quand l'événement survient : livraison enregistrée → échéances ON_DELIVERY et DAYS_AFTER_DELIVERY datées.
- Statut de chaque échéance déduit de `Order.amountPaid`, imputé dans l'ordre des échéances : payée, partielle, à venir, en retard. Aucun lien paiement-échéance à maintenir ; `record-order-payment-tx` ne change pas.
- Écran commande et relances : lecture des échéances. Cockpit commercial : montant des échéances en retard.

---

## Lot 5 (phase 2) : besoins matières et achats

### Schéma
```prisma
model OrderMaterialNeed {
  id, orderId, itemId, subsidiaryId,
  plannedQty Decimal(15,4), reservedQty Decimal(15,4) @default(0),
  consumedQty Decimal(15,4) @default(0), plannedUnitCost Decimal(15,4)
}
```

### Règles
1. À la conversion en commande : un besoin par ligne MATIÈRE du devis, quantité convertie en unité de stock.
2. Disponible = `ItemStock.quantity` − Σ `reservedQty` des commandes ouvertes de la filiale.
3. Réservation de min(besoin, disponible), par claim atomique en transaction (même méthode que les lots de paie).
4. Manque → proposition d'achat regroupée par `Item.mainSupplierId`, validée par le PURCHASING_MANAGER → `PurchaseOrder` existant.
5. Réception fournisseur existante : stock et prix moyen mis à jour, puis réservations complétées.
6. Lancement de la production : sortie réelle (`StockMovement`) de la quantité consommée saisie ; écart avec le prévu = coût réel, comparé au devis.
7. Commande annulée : réservations libérées.

---

## 5. Règles transverses

- Multi-filiale : toute requête scopée par `subsidiaryId` ; tarifs et stock lus dans la filiale du devis.
- Migrations Prisma additives et versionnées ; aucune migration appliquée n'est modifiée.
- Textes en i18n fr/en, composants UI partagés, mobile d'abord.
- Montants en `Decimal` côté serveur, jamais en flottants.
- Avant chaque finish : `npm run lint && npm test` (backend), `tsc --noEmit` et build (frontend), écrans contrôlés dans le navigateur.

## 6. Risques

| Sujet | Risque | Parade |
|---|---|---|
| Arrondi du TTC au franc supérieur | Écart de quelques francs entre total et lignes | Total = TTC unitaire arrondi × quantité, comme sur la proforma de référence |
| Proformas et commandes existantes | Pas de devis ni d'échéancier | Lecture inchangée ; anciens `productionStepsJson` toujours lus |
| Commande directe | Changement de l'écran `NewOrder.tsx` | Même composant que le devis ; contrôle de marge existant conservé |
| Prix moyen nul (article jamais réceptionné) | Poste matière à 0 | Avertissement sur la ligne, tarif saisissable |
| Bibliothèque Excel | Nouvelle dépendance | Vérification des CVE avant ajout, sinon CSV |
| Lot 5 | Réservations concurrentes | Claims atomiques en transaction, tests de concurrence |
