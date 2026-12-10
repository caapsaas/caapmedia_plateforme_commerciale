import type { QuoteCostLineInput } from '../services/apiCrm/apiQuotes';
import React from 'react';

export enum AppMode {
  HOME = 'HOME',
  ECOMMERCE = 'ECOMMERCE',
  DASHBOARD = 'DASHBOARD',
  CUSTOMER_ACCOUNT = 'CUSTOMER_ACCOUNT',
  REALISATIONS = 'REALISATIONS',
}

export enum UserRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
  ADMIN = 'ADMIN',
  COMMERCIAL = 'COMMERCIAL',
  CAISSIER = 'CAISSIER',
  PURCHASING_MANAGER = 'PURCHASING_MANAGER',
  FINANCIAL_DIRECTOR = 'FINANCIAL_DIRECTOR',
  SECRETARY = 'SECRETARY',
  HR_MANAGER = 'HR_MANAGER',
  PRE_HIRE_MANAGER = 'PRE_HIRE_MANAGER',
  PRODUCTION_DIRECTOR = 'PRODUCTION_DIRECTOR',
}

export enum View {
  // Common & Admin
  ANALYTICS = 'ANALYTICS',
  SALES = 'SALES',
  STOCK = 'STOCK',
  PURCHASING = 'PURCHASING',
  FINANCE = 'FINANCE',
  CONFIGURATION = 'CONFIGURATION',
  HR_MANAGEMENT = 'HR_MANAGEMENT',
  SECRETARIAT = 'SECRETARIAT',
  CRM = 'CRM',
  PRODUCTION = 'PRODUCTION',
  MAINTENANCE = 'MAINTENANCE',
  EQUIPEMENT = 'EQUIPEMENT',
  
  // Caissier
  CAISSE = 'CAISSE',

  // Gouvernance
  GOVERNANCE_AUDIT = 'GOVERNANCE_AUDIT',

  // Client
  MES_COMMANDES = 'MES_COMMANDES',
}

export enum FinanceView {
    PILOTAGE = 'pilotage',
    SUPPLIERS = 'suppliers',
    LONG_TERM_DEBTS = 'long_term_debts',
    CREDITS = 'credits',
    TREASURY = 'treasury',
    EXPENSE_BOX = 'expense_box',
    CASH_REMITTANCES = 'cash_remittances',
    EXPENSES = 'expenses',
    RECURRING_EXPENSES = 'recurring_expenses',
    TAX_TRANSPARENCY = 'tax_transparency',
    EXTERNAL_TRANSACTIONS = 'external_transactions',
    PREFINANCEMENT = 'prefinancement',
    SALARY_CHARGES = 'salary_charges',
    INVESTMENT = 'investment',
    INVESTMENT_RETURN = 'investment_return',
    LOAN = 'loan',
    DONATION = 'donation',
    PERSONAL_EXPENSE = 'personal_expense',
    PERSONAL_INCOME = 'personal_income',
    TAX_REFUND = 'tax_refund',
    INSURANCE_PAYOUT = 'insurance_payout',
    LEGAL_SETTLEMENT = 'legal_settlement',
    OTHER_FINANCIAL = 'other_financial',
    REAL_ESTATE = 'real_estate',
    VEHICLE = 'vehicle',
}

export enum ExternalTransactionType {
  INVESTMENT = 'INVESTMENT',
  INVESTMENT_RETURN = 'INVESTMENT_RETURN',
  LOAN = 'LOAN',
  DONATION = 'DONATION',
  PERSONAL_EXPENSE = 'PERSONAL_EXPENSE',
  PERSONAL_INCOME = 'PERSONAL_INCOME',
  TAX_REFUND = 'TAX_REFUND',
  INSURANCE_PAYOUT = 'INSURANCE_PAYOUT',
  LEGAL_SETTLEMENT = 'LEGAL_SETTLEMENT',
  TRANSFER_PDG = 'TRANSFER_PDG',
  OTHER_FINANCIAL = 'OTHER_FINANCIAL'
}

export enum ExternalTransactionCategory {
  REAL_ESTATE = 'REAL_ESTATE',
  VEHICLE = 'VEHICLE',
  EQUIPMENT = 'EQUIPMENT',
  EDUCATION = 'EDUCATION',
  HEALTH = 'HEALTH',
  TRAVEL = 'TRAVEL',
  ENTERTAINMENT = 'ENTERTAINMENT',
  PERSONAL_SAVINGS = 'PERSONAL_SAVINGS',
  FAMILY_SUPPORT = 'FAMILY_SUPPORT',
  CHARITY = 'CHARITY',
  INVESTMENT_RETURN = 'INVESTMENT_RETURN',
  TAX_REFUND = 'TAX_REFUND',
  INSURANCE_PAYOUT = 'INSURANCE_PAYOUT',
  LEGAL_SETTLEMENT = 'LEGAL_SETTLEMENT',
  TRANSFER_PDG = 'TRANSFER_PDG',
  OTHER = 'OTHER'
}

export enum ExternalTransactionStatus {
  DRAFT = 'DRAFT',
  VALIDATED = 'VALIDATED',
  CANCELLED = 'CANCELLED'
}

export interface ExternalFinancialTransaction {
  id: string;
  transactionDate: string;
  description: string;
  amount: number;
  externalTransactionType: ExternalTransactionType;
  externalTransactionCategory: ExternalTransactionCategory;
  status: ExternalTransactionStatus;
  paymentMethod: PaymentMethod;
  referenceNumber?: string;
  relatedDocumentUrl?: string;
  impactsTreasury?: boolean;
  treasuryAccountId?: string | null;
  financialTransactionId?: string | null;
  validatedById?: string | null;
  validatedAt?: string | null;
  createdBy: string;
  subsidiaryId: string;
  createdAt: string;
  updatedAt: string;
  creator?: {
    id: string;
    userName: string;
    email: string;
  };
  subsidiary?: {
    id: string;
    subsidiaryName: string;
  };
}

export interface Subsidiary {
  id: string;
  name: string;
  subsidiaryName: string;
  logo: React.FC<React.SVGProps<SVGSVGElement>>;
  address: string;
  phone: string;
  email: string;
  niu: string; // Numéro d'Identifiant Unique (DGI Cameroun)
  taxCenter?: string; // CDI / CIME
  code?: string | null; // Code des numéros de facture
  taxRegime?: string; // Réel / Simplifié
  rccm: string; // Registre du Commerce et du Crédit Mobilier
  // En-tête des documents imprimés ; vides, on retombe sur nom/téléphone/email.
  legalName?: string | null;
  brandName?: string | null;
  activityLine1?: string | null;
  activityLine2?: string | null;
  documentPhone?: string | null;
  documentEmail?: string | null;
  bankDetails?: { // Rendu optionnel pour correspondre au schéma
    bankName: string;
    accountNumber: string;
    swift: string;
  };
  bankName?: string;
  accountNumber?: string;
  swiftCode?: string;
  shareCapital: number;
  logoSvg?: string;
  isHeadquarter?: boolean;
  // Taux d'IS (impôt sur les sociétés, 0-1) utilisé dans le compte de résultat —
  // configurable par filiale, distinct de la TVA (module taxes).
  taxRate?: number;
  expenseBoxUnitLimit?: number;
  expenseBoxImprestCeiling?: number;
  safeMakerCheckerThreshold?: number;
  latitude?: number | null;
  longitude?: number | null;
  geofenceRadius?: number | null;
  maxGpsAccuracyMeters?: number;
  attendanceRequirePin?: boolean;
  attendanceRequireGeofence?: boolean;
  attendanceStartTime?: string;
  lateToleranceMinutes?: number;
}

export interface User {
  id: string;
  userName: string;
  email: string;
  userRole: UserRole;
  additionalRoles?: UserRole[];
  /** Role actif pour un utilisateur multi-role (POST /auth/switch-role) - retombe sur userRole si absent. */
  activeRole?: UserRole;
  subsidiaryId: string;
  homeSubsidiaryId?: string;
  activeSubsidiaryId?: string | null;
  allowedSubsidiaryIds?: string[];
  subsidiaryAccessIds?: string[];
  allowedSubsidiaries?: Array<{ id: string; subsidiaryName: string; isHeadquarter?: boolean }>;
  subsidiary?: { id: string; subsidiaryName: string; name?: string; isHeadquarter?: boolean } | null;
  password?: string;
  twoFactorEnabled?: boolean;
}

export interface ProductImage {
    id: string;
    imageName: string;
    imageUrl: string;
}

// Catalogue de services (Chantier 1) : donnée globale, sans prix ni stock —
// le prix est toujours négocié et saisi manuellement à la ligne de commande.
export interface Product {
  id: string;
  name: string;
  category: string;
  description: string;
  isActive: boolean;
  isVisibleOnSite: boolean;
  displayOrder?: number;
  productRange?: string;
  productImages?: ProductImage[];
}

// Produit de stock (matière première/consommable acheté en interne) — scopé
// filiale, distinct du catalogue de services. Alimente Achats et le module Stock.
// Référentiel d'unités de mesure (Chantier 2) — ex. Feuille, Rame, Mètre...
export interface Unit {
  id: string;
  name: string;
  symbol?: string;
}

// Unité d'emballage/achat d'un produit de stock (ex. Rame = 500 Feuilles) —
// conversionFactor = combien d'unités de base contient une unité d'achat.
export interface ItemPackagingUnit {
  id: string;
  itemId: string;
  unitId: string;
  conversionFactor: number;
  unit: Unit;
}

// Journal des mouvements de stock (Chantier 3) — toute variation de stock,
// entrée ou sortie, en unité de base. Jamais calculé à partir d'une commande :
// une sortie liée à une commande (orderId) n'est là que pour la traçabilité.
export enum StockMovementType {
  PURCHASE_RECEIPT = 'PURCHASE_RECEIPT',
  CUSTOMER_RETURN = 'CUSTOMER_RETURN',
  POSITIVE_ADJUSTMENT = 'POSITIVE_ADJUSTMENT',
  TRANSFER_IN = 'TRANSFER_IN',
  PRODUCTION_CONSUMPTION = 'PRODUCTION_CONSUMPTION',
  LOSS = 'LOSS',
  BREAKAGE = 'BREAKAGE',
  INTERNAL_CONSUMPTION = 'INTERNAL_CONSUMPTION',
  NEGATIVE_ADJUSTMENT = 'NEGATIVE_ADJUSTMENT',
  SUPPLIER_RETURN = 'SUPPLIER_RETURN',
  TRANSFER_OUT = 'TRANSFER_OUT',
}

export interface StockMovement {
  id: string;
  itemId: string;
  item?: { name: string };
  subsidiaryId: string;
  type: StockMovementType;
  quantity: number;
  unitCost?: number | null;
  totalCost?: number | null;
  stockAfter?: number | null;
  cmpAfter?: number | null;
  reason?: string;
  orderId?: string;
  purchaseOrderId?: string;
  createdById?: string;
  createdAt: string;
}

export type StockTransferStatus = 'IN_TRANSIT' | 'RECEIVED' | 'CANCELLED';

export interface StockTransfer {
  id: string;
  transferNumber: string;
  itemId: string;
  sourceSubsidiaryId: string;
  destinationSubsidiaryId: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  status: StockTransferStatus;
  reason?: string | null;
  dispatchedAt: string;
  receivedAt?: string | null;
  cancelledAt?: string | null;
  item?: { id: string; name: string; sku?: string; baseUnit?: Unit | null };
  sourceSubsidiary?: { id: string; subsidiaryName: string };
  destinationSubsidiary?: { id: string; subsidiaryName: string };
  dispatchedBy?: { id: string; userName: string };
  receivedBy?: { id: string; userName: string } | null;
}

export interface StockItem {
  id: string;
  name: string;
  category: string;
  description: string;
  sku?: string;
  stock: number;
  // Prix de revient = dernier prix d'achat réel enregistré sur ce produit
  costPrice: number | null;
  averageCost?: number;
  lastPurchasePrice?: number;
  stockValue?: number;
  warehouse: string;
  productRange?: string;
  minThreshold?: number;
  stockManaged: boolean;
  mainSupplierId?: string;
  subsidiaryId: string;
  // Unité dans laquelle le stock est réellement compté (Chantier 2).
  baseUnitId?: string;
  baseUnit?: Unit;
  packagingUnits?: ItemPackagingUnit[];
}

// ---------------------------------------------------------------------------
// Chantier 5 : moteur de spécifications configurables (Builder de formulaires)
// ---------------------------------------------------------------------------

export enum SpecFieldType {
  TEXT = 'TEXT',
  TEXTAREA = 'TEXTAREA',
  NUMBER = 'NUMBER',
  DECIMAL = 'DECIMAL',
  AMOUNT = 'AMOUNT',
  SELECT = 'SELECT',
  MULTISELECT = 'MULTISELECT',
  RADIO = 'RADIO',
  CHECKBOX = 'CHECKBOX',
  BOOLEAN = 'BOOLEAN',
  DATE = 'DATE',
  TIME = 'TIME',
  COLOR = 'COLOR',
  UPLOAD = 'UPLOAD',
  URL = 'URL',
  EMAIL = 'EMAIL',
  PHONE = 'PHONE',
  DIMENSIONS = 'DIMENSIONS',
}

export interface ResolvedOption {
  value: string;
  label: string;
}

// Règle conditionnelle simple : { when: {field, operator, value}, then: {action, target} }
export interface SpecRule {
  when: { field: string; operator: 'equals' | 'notEquals' | 'greaterThan' | 'lessThan'; value: unknown };
  then: { action: 'show' | 'hide' | 'require' | 'readOnly'; target: string };
}

export interface ProductSpecification {
  id: string;
  groupId: string | null;
  name: string;
  technicalKey: string;
  type: SpecFieldType;
  required: boolean;
  defaultValue: unknown;
  possibleValues: ResolvedOption[] | null;
  order: number;
  helpText: string | null;
  placeholder: string | null;
  unit: string | null;
  visibleToClient: boolean;
  visibleToProduction: boolean;
  editableAfterValidation: boolean;
  searchable: boolean;
  typeConfig: Record<string, unknown> | null;
  rules: SpecRule[] | null;
}

export interface ProductSpecGroup {
  id: string;
  name: string;
  order: number;
  specifications: ProductSpecification[];
}

export interface FormDefinition {
  productId: string;
  groups: ProductSpecGroup[];
  ungroupedSpecifications: ProductSpecification[];
}

export interface SpecReferenceValue {
  id: string;
  listId: string;
  value: string;
  label: string;
  order: number;
}

export interface SpecReferenceList {
  id: string;
  key: string;
  name: string;
  values: SpecReferenceValue[];
}

export interface TopSellingProduct {
  id: string;
  productName: string;
  quantity: number;
  totalRevenue: number;
}

export interface Sale {
  id: string;
  productName: string;
  quantity: number;
  totalPrice: number;
  date: string;
  customerId: string;
  customerName: string;
  status: 'Payé' | 'En attente' | 'Annulé';
  subsidiaryId: string;
  salesRepId?: string;
  taxRate: number;
  specValues?: Record<string, unknown> | null;
  specSnapshot?: FormDefinition | null;
}

export enum PaymentStatus {
  UNPAID = 'UNPAID',
  PARTIALLY_PAID = 'PARTIALLY_PAID',
  PAID = 'PAID',
}

export enum OrderStatus {
  PENDING_VALIDATION = 'PENDING_VALIDATION',
  NEEDS_REVISION = 'NEEDS_REVISION',
  NEW = 'NEW',
  IN_PRODUCTION = 'IN_PRODUCTION',
  PENDING_DELIVERY = 'PENDING_DELIVERY',
  DELIVERED = 'DELIVERED',
  SAV = 'SAV',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum ProductionPauseReason {
  BAT_WAITING = 'BAT_WAITING',
  MACHINE_BREAKDOWN = 'MACHINE_BREAKDOWN',
  MATERIAL_SHORTAGE = 'MATERIAL_SHORTAGE',
  OTHER = 'OTHER',
}

export enum ProductionStatus {
  PREPRESS = 'PREPRESS',
  PRINTING = 'PRINTING',
  FINISHING = 'FINISHING',
  READY_FOR_DELIVERY = 'READY_FOR_DELIVERY',
}

export enum ProformaStatus {
  DRAFT = 'DRAFT',
  SENT = 'SENT',
  VIEWED = 'VIEWED',
  ACCEPTED = 'ACCEPTED',
  REJECTED = 'REJECTED',
  EXPIRED = 'EXPIRED',
  CONVERTED = 'CONVERTED',
  SUPERSEDED = 'SUPERSEDED',
}

export type DiscountType = 'AMOUNT' | 'PERCENT';

export interface ProductPricingTier {
  id: string;
  itemId: string;
  subsidiaryId?: string | null;
  minQuantity: number;
  unitPrice: number;
  label?: string | null;
  isActive: boolean;
}

export interface ProductOptions {
    format?: string;
    grammage?: string;
    printSide?: string;
    lamination?: string;
    size?: string;
    color?: string;
    material?: string;
    dimension?: string;
    binding?: string;
    folding?: string;
    corner?: string;
    eyelet?: string;
    page?: string;
    handle?: string;
    stub?: string;
    numbering?: string;
}


export interface OrderItemProductionStep {
  id?: string;
  stepOrder: number;
  equipmentNameSnapshot: string;
  estimatedTimeHours: number;
  hourlyRateSnapshot: number;
  calculatedCost: number;
}

export interface OrderItemProductionSummary {
  totalProductionCost: number;
  marginPercent: number;
  finalPrice: number;
}

export interface OrderItem {
  id?: string;
  // OrdersService.mapOrderToResponse ne renvoie PAS d'objet `product` imbriqué
  // — seulement `productName` (chaîne à plat) et `productId`. `product` reste
  // déclaré (optionnel) pour le code qui le lit depuis d'autres endpoints,
  // mais toute nouvelle lecture doit d'abord essayer `productName`.
  product?: Product;
  productName?: string;
  productId?: string;
  quantity: number;
  unitPrice: number;
  discount?: number;
  // Prix d'assemblage (montant) — pour certains services, coût de
  // finition/assemblage facturé après la production, saisi par le
  // commercial à la commande. Optionnel : seuls certains services en ont besoin.
  assemblyPrice?: number | null;
  total?: number;
  options?: Partial<ProductOptions>;
  productOptions?: { optionType: string; optionValue: string }[];
  designFileName?: string;
  designFileUrl?: string;
  designFile?: { name: string; url: string; };
  specValues?: Record<string, unknown>;
  specSnapshot?: FormDefinition | null;
  productionSteps?: OrderItemProductionStep[];
  productionSummary?: OrderItemProductionSummary | null;
  // Commande directe : postes de coût saisis, recalculés par le serveur.
  costLines?: QuoteCostLineInput[];
  marginPercent?: number;
}

export interface OrderGroup{
  groupId: string;
  groupCode: string;
  totalAmount: number;
  createdAt: string;
  orders: Order[];
}

export interface OrderDeliveryInput {
  id: string;
  deliveredOn: string;
  lines: { orderItemId: string; deliveredQuantity: number; packageCount: number }[];
}

export interface OrderDelivery extends Omit<OrderDeliveryInput, 'lines'> {
  lines: (OrderDeliveryInput['lines'][number] & { productName: string; orderedQuantity: number })[];
}

export type MarginApprovalStatus = 'OK' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
export type BatStatus = 'NONE' | 'PENDING_UPLOAD' | 'TO_VALIDATE' | 'VALIDATED' | 'REJECTED';

export interface DocumentWithholdings {
  applyAir?: boolean;
  airRate?: number | string;
  airAmount?: number | string;
  applyVatWithholding?: boolean;
  vatWithholdingRate?: number | string;
  vatWithheldAmount?: number | string;
}

export interface OrderControls {
  requiredDepositAmount?: number | string;
  depositWaived?: boolean;
  depositWaiverReason?: string | null;
  marginStatus?: MarginApprovalStatus;
  marginApprovalReason?: string | null;
  batStatus?: BatStatus;
  batFileName?: string | null;
  batFileUrl?: string | null;
  batRejectionReason?: string | null;
}

export interface Order extends OrderControls, DocumentWithholdings {
  marginAlertOverMax?: boolean;
  promisedDeliveryDate?: string | null;
  cancellationReason?: string | null;
  id: string;
  orderDate?: string;
  date: string;
  customerName: string;
  customerId: string;
  customer?: { id: string; contactName: string; email?: string | null; phone?: string };
  salesRep?: { id: string; firstName?: string; lastName?: string; fullName?: string; email?: string };
  subsidiary?: { subsidiaryName: string };
  // Le backend (OrdersService.mapOrderToResponse) renvoie TOUJOURS
  // `orderItems`, jamais `items` — `items` n'est en pratique jamais peuplé
  // par l'API mais reste déclaré ici pour ne pas casser le code existant qui
  // le référence. Toute nouvelle lecture doit utiliser `orderItems`.
  items: OrderItem[];
  orderItems?: OrderItem[];
  deliveries?: OrderDelivery[];
  installments?: OrderInstallment[];
  totalAmount: number;
  subtotal: number;
  taxAmount: number;
  taxRateId: string;
  taxRateValue: number;
  applyTax?: boolean;
  globalDiscount?: number;
  globalDiscountType?: DiscountType;
  status: OrderStatus;
  productionStatus: ProductionStatus;
  revisionReason?: string | null;
  revisedAt?: string | null;
  isPaused?: boolean;
  pauseReasonType?: ProductionPauseReason | null;
  pauseReason?: string | null;
  pausedAt?: string | null;
  resumedAt?: string | null;
  productionHistory: {
    id?: string;
    status: ProductionStatus;
    fromStatus?: ProductionStatus | null;
    eventType?: string;
    reason?: string | null;
    actorName?: string | null;
    changeDate?: string;
    date?: string;
  }[];
  savTickets?: AfterSalesTicket[];
  raciMatrix?: { id: string; title: string } | null;
  paymentStatus: PaymentStatus;
  amountPaid: number;
  creditedAmount?: number;
  subsidiaryId: string;
  paymentDueDate: string;
  salesRepId?: string;
  opportunityId?: string;
  paymentMethod: CustomerPaymentMethod;
  source?: 'MANUAL' | 'WEB_ORDER' | 'QUOTE_REQUEST';
}

export interface Kpi {
  titleKey: string;
  value: string;
  change: string;
  changeType: 'increase' | 'decrease';
  icon: React.ReactNode;
}

export enum ContactStatus {
  PROSPECT = 'PROSPECT',
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}

export interface Contact {
  id: string;
  contactName: string;
  company: string;
  email: string | null;
  isOccasional?: boolean;
  phone: string;
  since: string;
  subsidiaryId: string;
  address: string;
  salesRepId?: string;
  password?: string; // Rendu obligatoire pour l'inscription et la connexion
  status?: ContactStatus;
  isVerified: boolean;
  accountId?: string;
  account?: { accountName: string } | null;
  niu?: string | null;
  rccm?: string | null;
}

export type Client = Contact;
export type ClientStatus = ContactStatus;

export interface Supplier {
  id: string;
  supplierName: string;
  company: string;
  email: string;
  phone: string;
  address: string;
  subsidiaryId: string;
  isActive?: boolean;
  archivedAt?: string | null;
}

// Purchasing Module Types
export enum PurchaseOrderStatus {
  DRAFT = 'DRAFT',
  ORDERED = 'ORDERED',
  PARTIALLY_RECEIVED = 'PARTIALLY_RECEIVED',
  RECEIVED = 'RECEIVED',
  CLOSED = 'CLOSED',
  CANCELLED = 'CANCELLED',
}

export enum PaymentTerms {
  IMMEDIATE = 'IMMEDIATE', // Paiement direct de la trésorerie
  CREDIT = 'CREDIT', // Compte fournisseur (dette)
  DRAFT_PAYMENT = 'DRAFT_PAYMENT', // Traite
}

export interface PurchaseOrderItem {
  // Id de la ligne de commande elle-même (PurchaseOrderItem.id, distinct de
  // productId) — c'est CET id qu'attend la réception d'articles
  // (ReceiveItemsDto.purchaseOrderItemId, voir ReceiveItemsModal.tsx).
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  quantityReceived: number;
  quantityReturned?: number;
  nonConformityReason?: string | null;
  purchasePrice: number;
  // Unité dans laquelle "quantity" est exprimée (Chantier 2) — absente =
  // unité de base du produit.
  purchaseUnitId?: string;
  purchaseUnit?: Unit;
  // Unité de base du produit (Chantier 2) — utilisée pour l'affichage quand
  // purchaseUnit est absent (la ligne a été commandée en unité de base).
  product?: { baseUnit?: Unit };
}

export type PurchaseNonConformityIssue =
  | 'DAMAGED'
  | 'WRONG_ITEM'
  | 'MISSING'
  | 'QUALITY_DEFECT'
  | 'OTHER';

export type PurchaseNonConformityAction =
  | 'RETURN_TO_SUPPLIER'
  | 'CREDIT_NOTE_REQUESTED'
  | 'ACCEPTED_WITH_DISCOUNT';

export interface PurchaseNonConformity {
  id: string;
  purchaseOrderItemId: string;
  quantityRejected: number;
  issueType: PurchaseNonConformityIssue;
  reason: string;
  actionTaken: PurchaseNonConformityAction;
  supplierCreditNoteId?: string | null;
  createdAt: string;
}

export interface PurchaseOrderHistory {
  date: string;
  event: string;
}

export interface PurchaseOrder {
  id: string;
  supplierId: string;
  supplierName: string;
  orderDate: string;
  expectedDeliveryDate: string;
  // Présent uniquement sur les réponses enrichies (vue consolidée SUPER_ADMIN).
  subsidiary?: { id: string; subsidiaryName: string };
  needRequestId?: string | null;
  needRequest?: { id: string; title: string } | null;
  remainderClosedAt?: string | null;
  remainderCloseReason?: string | null;
  items: PurchaseOrderItem[];
  nonConformities?: PurchaseNonConformity[];
  totalAmount: number;
  status: PurchaseOrderStatus;
  paymentTerms: PaymentTerms;
  subsidiaryId: string;
  paymentStatus: PaymentStatus;
  amountPaid: number;
  history: PurchaseOrderHistory[];
  // Dette fournisseur liée — toujours exactement une, créée automatiquement
  // avec le bon de commande (voir purchase-orders.service.ts::create). Sert
  // à retrouver l'id de dette pour le paiement (DebtsService.paySupplierDebt,
  // voir Purchasing.tsx).
  supplierDebts?: SupplierDebt[];
}


export interface CreditAccount {  
  id: string;
  clientName: string;
  companyName: string;
  balance: number; // Solde créditeur
  lastPaymentDate: string;
  subsidiaryId: string;
}

// CAISSE (caisse générale) a été fusionnée dans CASH_REGISTER (caisse de
// vente/POS assignée à un caissier) — aucun flux métier ne les distinguait.
export enum AccountType {
  BANQUE = 'BANQUE',
  COMPTE_PREFINANCEMENT = 'COMPTE_PREFINANCEMENT',
  SAFE = 'SAFE',
  EXPENSE_BOX = 'EXPENSE_BOX',
  CASH_REGISTER = 'CASH_REGISTER',
}

export enum BankType {
  COMMERCIAL_BANK = 'COMMERCIAL_BANK',
  PUBLIC_BANK = 'PUBLIC_BANK',
}

export interface Bank {
  id: string;
  name: string;
  address: string;
  phone: string;
  type: BankType;
}

export interface TreasuryAccount {
  id: string;
  accountName: string;
  balance: number;
  currency: string;
  accountType: AccountType;
  subsidiaryId: string;
  subsidiary?: { id: string; subsidiaryName: string };
  cashierId?: string;
  accountCode?: string;
  accountNumber?: string;
  bankId?: string;
  bank?: Bank | null;
  initialBalance?: number;
}

export enum TransactionStatus {
  VALIDATED = 'VALIDE',
  PENDING = 'EN_ATTENTE',
  CANCELLED = 'ANNULE',
  REVERSED = 'REVERSED',
}

export type TransactionType = 'RECETTE' | 'DEPENSE';

// Nature du décaissement/mouvement typé (décaissement complet).
export enum TreasuryTransactionType {
  INFLOW = 'INFLOW',
  OUTFLOW = 'OUTFLOW',
  BANK_WITHDRAWAL = 'BANK_WITHDRAWAL',
  CASH_REFILL = 'CASH_REFILL',
  SUPPLIER_PAYMENT = 'SUPPLIER_PAYMENT',
  SALARY_PAYMENT = 'SALARY_PAYMENT',
  BONUS_PAYMENT = 'BONUS_PAYMENT',
  TAX_PAYMENT = 'TAX_PAYMENT',
  IRPP_PAYMENT = 'IRPP_PAYMENT',
  CNPS_PAYMENT = 'CNPS_PAYMENT',
  CFC_FNE_PAYMENT = 'CFC_FNE_PAYMENT',
  TVA_PAYMENT = 'TVA_PAYMENT',
  RENT = 'RENT',
  UTILITIES = 'UTILITIES',
  MARKETING = 'MARKETING',
  SUPPLIES = 'SUPPLIES',
  PURCHASE_COST = 'PURCHASE_COST',
  OTHER_EXPENSE = 'OTHER_EXPENSE',
}

export enum CounterpartyType {
  SUPPLIER = 'SUPPLIER',
  TAX_AUTHORITY = 'TAX_AUTHORITY',
  INDIVIDUAL = 'INDIVIDUAL',
  OTHER = 'OTHER',
}

export interface Counterparty {
  id: string;
  name: string;
  type: CounterpartyType;
  taxNumber?: string;
  subsidiaryId: string;
}

export interface FinancialTransaction {
  id: string;
  transactionDate: string;
  description: string;
  amount: number;
  treasuryAccountId: string;
  subsidiaryId: string;
  relatedDocumentId?: string; // e.g., PO-2024-001 or CMD-001
  financialTransactionType: TransactionType;
  providerName?: string; // Nom du prestataire
  providerPhone?: string; // Téléphone du prestataire
  // Décaissement typé / virement inter-comptes / workflow de validation.
  status?: TransactionStatus;
  createdByUserId?: string | null;
  approvedByUserId?: string | null;
  approvedAt?: string | null;
  sourceAccountId?: string;
  destinationAccountId?: string;
  treasuryType?: TreasuryTransactionType;
  reference?: string;
  counterpartyId?: string;
  balanceBeforeSource?: number | null;
  balanceAfterSource?: number;
  balanceBeforeDest?: number | null;
  balanceAfterDest?: number;
  proofFilePath?: string | null;
  rejectionReason?: string | null;
  grossAmount?: number | null;
  feesAmount?: number | null;
  supplierDebtId?: string | null;
  isReversed?: boolean;
  reversalReason?: string | null;
  reversedTransactionId?: string | null;
  reversedAt?: string | null;
  // Présents uniquement sur les réponses enrichies (historique par compte / traçabilité).
  createdByUser?: { id: string; userName: string; email?: string } | null;
  approvedByUser?: { id: string; userName: string; email?: string } | null;
  reversedByUser?: { id: string; userName: string; email?: string } | null;
  journalEntryId?: string | null;
  journalEntryReference?: string | null;
  treasuryAccount?: { accountName: string; accountType?: AccountType };
  destinationAccount?: { accountName: string; accountType?: AccountType };
  counterparty?: { name: string };
}

export enum CashRemittanceStatus {
  SUBMITTED = 'SUBMITTED',
  RECEIVED = 'RECEIVED',
  RECEIVED_WITH_DISCREPANCY = 'RECEIVED_WITH_DISCREPANCY',
  REJECTED = 'REJECTED',
}

// Remise de caisse : un caissier déclare le contenu de sa caisse (CASH_REGISTER)
// à remettre au coffre-fort du siège ; le Directeur Financier de la filiale
// de la caisse réceptionne et confirme le comptage réel (écart détecté si
// différent du montant déclaré). Voir CashRemittanceManagement.tsx.
export interface CashRemittance {
  id: string;
  reference: string;
  declaredAmount: number;
  receivedAmount?: number | null;
  discrepancy?: number | null;
  remittanceDate: string;
  status: CashRemittanceStatus;
  notes?: string | null;
  sourceCashRegisterId: string;
  destinationSafeId: string;
  subsidiaryId: string;
  createdByUserId: string;
  receivedByUserId?: string | null;
  createdAt: string;
  updatedAt: string;
  createdByUser?: { userName: string };
  receivedByUser?: { userName: string } | null;
  sourceCashRegister?: TreasuryAccount;
  destinationSafe?: TreasuryAccount;
  orders?: { orderId: string; order: { id: string; customerName: string } }[];
  receipts?: {
    financialTransaction: {
      id: string;
      relatedDocumentId: string | null;
      amount: number;
    };
  }[];
}

export enum DebtStatus {
  A_PAYER = 'A_PAYER',
  // Un paiement partiel a été enregistré (montant < solde total) mais la
  // dette n'est pas encore soldée — voir DebtsService.paySupplierDebt.
  PARTIELLEMENT_PAYE = 'PARTIELLEMENT_PAYE',
  PAYER = 'PAYER',
  EN_ATTENTE = 'EN_ATTENTE',
}

export interface SupplierDebt {
  id: string;
  supplierName: string;
  invoiceId: string;
  dueDate: string;
  amount: number;
  status: DebtStatus;
  subsidiaryId: string;
  invoiceUrl?: string;
  purchaseOrderId: string; // Link back to the purchase order
  // Récapitulatif du bon de commande lié — pour le même affichage
  // (Total / Payé / Reste) que la modale de paiement du module Achats,
  // voir PaySupplierDebtModal.tsx.
  purchaseOrder?: { totalAmount: number; amountPaid: number };
  // Pour la colonne Filiale en vue consolidée SUPER_ADMIN (voir SupplierDebts.tsx).
  subsidiary?: { subsidiaryName: string };
}

export interface SalesChartData {
    key: string;
    sales: number;
}

export interface PurchaseChartData {
    key: string;
    purchases: number;
}

export interface StockChartData {
    key: string;
    value: number;
    nameKey: string;
}

// Expense Module Types
export enum ExpenseType {
  FIXED = "FIXED",
  VARIABLE = "VARIABLE",
}

export enum ExpenseCategory {
  RENT = "RENT",
  SALARIES = "SALARIES",
  SALARY_CASH = "SALARY_CASH",
  SALARY_CHECK = "SALARY_CHECK",
  SALARY_BANK_TRANSFER = "SALARY_BANK_TRANSFER",
  ADVERTISING = "ADVERTISING",
  TRANSPORT = "TRANSPORT",
  SERVICES = "SERVICES",
  INSURANCE = "INSURANCE",
  PURCHASE_COST = "PURCHASE_COST",
  COMMISSIONS = "COMMISSIONS",
  PACKAGING = "PACKAGING",
  TRANSACTION_FEES = "TRANSACTION_FEES",
  OTHER = "OTHER",
}

export enum ExpenseStatus {
  PENDING_INVOICE = 'PENDING_INVOICE',
  DRAFT = 'DRAFT',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  PAID = 'PAID',
}

export enum SupplierCreditNoteStatus {
  ACTIVE = 'ACTIVE',
  APPLIED = 'APPLIED',
  CANCELLED = 'CANCELLED',
}

export interface SupplierCreditNote {
  id: string;
  creditNoteNumber: string;
  supplierName: string;
  supplierDebtId?: string | null;
  purchaseOrderId?: string | null;
  amount: number;
  appliedAmount: number;
  reason: string;
  proofFilePath?: string | null;
  status: SupplierCreditNoteStatus;
  subsidiaryId: string;
  createdAt: string;
  supplierDebt?: {
    id: string;
    invoiceId: string;
    supplierName: string;
    amount: number;
    status: DebtStatus;
  } | null;
}

export interface ExpenseRecord {
  id: string;
  date: string;
  description: string;
  category: ExpenseCategory;
  type: ExpenseType;
  amount: number;
  /** La pièce porte une TVA (récupérable si la filiale est assujettie). */
  applyTax?: boolean;
  taxAmount?: number | string;
  status?: ExpenseStatus;
  proofFilePath?: string | null;
  rejectionReason?: string | null;
  approvedAt?: string | null;
  subsidiaryId: string;
  paymentTransaction?: {
    id: string;
    transactionDate: string;
    reference: string | null;
    status?: TransactionStatus;
    treasuryAccount: { id: string; accountName: string };
  } | null;
}

export enum RecurringExpenseFrequency {
  WEEKLY = 'WEEKLY',
  MONTHLY = 'MONTHLY',
  YEARLY = 'YEARLY',
}

export interface RecurringExpense {
  id: string;
  description: string;
  amount: number;
  isVariableAmount?: boolean;
  category: ExpenseCategory;
  expenseRecordType: ExpenseType;
  frequency: RecurringExpenseFrequency;
  startDate: string;
  nextExecutionDate: string;
  endDate?: string | null;
  isActive: boolean;
  subsidiaryId: string;
}


// HR Module Types
export enum Gender {
  MALE = 'MALE',
  FEMALE = 'FEMALE',
  OTHER = 'OTHER',
}

export enum ContractType {
  CDI = 'CDI', // Contrat à durée indéterminée
  CDD = 'CDD', // Contrat à durée déterminée
  FREELANCE = 'FREELANCE',
  INTERNSHIP = 'INTERNSHIP', // Stage
}

export enum EmployeeStatus {
  ACTIVE = 'ACTIVE',
  ON_LEAVE = 'ON_LEAVE',
  RESIGNED = 'RESIGNED',
  TERMINATED = 'TERMINATED',
}

export enum DocumentType {
  CONTRACT = 'contract',
  ID_CARD = 'idCard',
  WORK_PERMIT = 'workPermit',
  DIPLOMA = 'diploma',
}

export enum PaymentMethod {
    BANK_TRANSFER = 'BANK_TRANSFER',
    CHECK = 'CHECK',
    CASH = 'CASH',
}

export enum CustomerPaymentMethod {
  CASH = 'CASH',
  CARD = 'CARD',
  ORANGE_MONEY = 'ORANGE_MONEY',
  WAVE = 'WAVE',
  MOBILE_MONEY = 'MOBILE_MONEY',
  PAYCAAP = 'PAYCAAP',
  PAY_ON_DELIVERY = 'PAY_ON_DELIVERY',
  CUSTOMER_CREDIT = 'CUSTOMER_CREDIT',
  BANK_TRANSFER = 'BANK_TRANSFER',
  CHECK = 'CHECK',
}

export interface EmployeeDocument {
    name: string;
    url: string;
    size?: number;
}

export interface Employee {
    id: string;
    subsidiaryId: string;
    // Personal Info
    lastName: string;
    firstName: string;
    birthDate: string;
    gender: Gender;
    address: string;
    phone: string;
    email: string;
    nationality: string;
    socialSecurityNumber: string;
    // Professional Info
    positions: string;
    department: string;
    hireDate: string;
    contractType: ContractType;
    status: EmployeeStatus;
    managerId: string | null;
    workLocation: string;
    // Salary Info
    baseSalary: number;
    bonus: number;
    salaryInputMode?: 'BASE' | 'NET';
    targetNetSalary?: number;
    benefits: string[];
    lastSalaryAdjustmentDate: string | null;
    paymentMethod: PaymentMethod;
    // Banking Info
    bankName?: string;
    bankAccountNumber?: string;
    // Indemnities
    indemnities?: { type: string; amount: number }[];
    // Documents
    documents: {
        contract: EmployeeDocument | null;
        idCard: EmployeeDocument | null;
        workPermit: EmployeeDocument | null;
        diplomas: EmployeeDocument[];
    };
    // Career
    positionHistory: {
        position: string;
        department: string;
        startDate: string;
        endDate: string | null;
    }[];
    trainings: {
        name: string;
        date: string;
        provider: string;
    }[];
    performanceReviews: {
        date: string;
        reviewer: string;
        rating: number; // 1-5
        comments: string;
    }[];
    leaveBalance: {
        annual: number;
        sick: number;
        personal: number;
        maternity: number;
        paternity: number;
        other: number;
        unpaid: number;
    };
    leaveRecords: LeaveRecord[];
    // Personal Information
    numberDependents?: number;
    situationMatrimony?: string;
    // Cameroon-specific fields
    cnpsNumber?: string;
    categoryCodeCNPS?: string;
    taxIdNTif?: string;
    userId?: string | null;
    isActive?: boolean;
    hasPin?: boolean;
    pinUpdatedAt?: string | null;
}

export enum LeaveType {
  ANNUAL = 'ANNUAL',
  SICK = 'SICK',
  PERSONAL = 'PERSONAL',
  MATERNITY = 'MATERNITY',
  PATERNITY = 'PATERNITY',
  OTHER = 'OTHER',
  UNPAID = 'UNPAID',
}

export interface LeaveRecord {
  leaveRecordType: LeaveType;
  startDate: string;
  endDate: string;
  days: number;
}

export type EmployeeFormData = Omit<Employee, 'id' | 'subsidiaryId' | 'positionHistory' | 'trainings' | 'performanceReviews'> & {
    leaveBalance: {
        annual: number;
        sick: number;
        personal: number;
        maternity: number;
        paternity: number;
        other: number;
        unpaid: number;
    };
};


export enum AttendanceStatus {
    PRESENT = 'PRESENT',
    ABSENT_JUSTIFIED = 'ABSENT_JUSTIFIED',
    ABSENT_UNJUSTIFIED = 'ABSENT_UNJUSTIFIED',
    HOLIDAY = 'HOLIDAY',
}

export interface AttendanceRecord {
    id: string;
    employeeId: string;
    employeeName: string;
    attendanceDate: string;
    status: AttendanceStatus;
    arrivalTime: string | null;
    departureTime: string | null;
    breakStartTime: string | null;
    breakEndTime: string | null;
    signature: string | null;
    subsidiaryId: string;
    source?: 'QR_MOBILE' | 'SECRETARY_ASSIST' | 'HR_MANUAL' | string;
    recordedByUserId?: string | null;
    recordedByName?: string | null;
    assistReason?: string | null;
}

export enum PayrollStatus {
  DRAFT = 'DRAFT',
  PENDING = 'PENDING',
  VALIDATED = 'VALIDATED',
  IN_PAYMENT = 'IN_PAYMENT',
  PAID = 'PAID',
  SIGNED = 'SIGNED',
  CANCELLED = 'CANCELLED',
}

export interface PayrollRecord {
  id: string;
  employeeName: string;
  employeeId: string;
  subsidiaryId: string;

  // Période (nouveau nom backend)
  payrollPeriod: string; // Format YYYY-MM

  // Compatibilité éventuelle avec l'ancien champ
  period?: string;

  // Rémunération
  baseSalary?: number;
  bonus?: number;
  allowances?: number;
  overtime?: number;
  overtimeHours?: number;
  otherEarnings?: number;
  grossSalary: number;

  // Retenues salariales
  cnpsEmployee?: number;
  cfcEmployee?: number;
  irpp?: number;
  cac?: number;
  absenceDays?: number;
  absenceDeduction?: number;
  isAbsenceDeducted?: boolean;
  advanceDeduction?: number;
  otherDeductions?: number;
  deductions: number;
  netSalary: number;

  // Charges patronales
  cnpsEmployer?: number;
  cfcEmployer?: number;
  fne?: number;
  totalEmployerCost?: number;

  // Détail
  deductionsDetail?: {
    label: string;
    amount: number;
    type?: string;
  }[];
  calculationMeta?: Record<string, any>;

  // Métadonnées & Workflow 4 étapes
  paymentMethod?: PaymentMethod | null;
  paymentBatchId?: string | null;
  paymentBatch?: {
    id: string;
    reference: string;
    paymentMethod: PaymentMethod;
    paidAt?: string | null;
  } | null;
  submittedAt?: string | null;
  validatedAt?: string | null;
  paymentDate?: string | null;
  signedAt?: string | null;
  signature?: string | null;
  status: PayrollStatus;
  notes?: string | null;

  createdAt?: string;
  updatedAt?: string;

  // Relation optionnelle
  employee?: {
    firstName: string;
    lastName: string;
    baseSalary: number;
    bonus?: number;
    paymentMethod?: PaymentMethod;
  };
}

export type RegularizationReason =
  | 'FORGOT_BADGE'
  | 'EXTERNAL_MISSION'
  | 'CLIENT_INTERVENTION'
  | 'OTHER';

export type RegularizationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface AttendanceRegularization {
  id: string;
  employeeId: string;
  subsidiaryId: string;
  targetDate: string;
  action?: 'arrival' | 'departure' | null;
  reason: RegularizationReason;
  details: string;
  arrivalTime?: string | null;
  departureTime?: string | null;
  status: RegularizationStatus;
  rejectionReason?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  employee?: {
    id: string;
    firstName: string;
    lastName: string;
    department?: string;
    positions?: string;
  };
}

export type LeaveRequestStatus =
  | 'REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED';

export interface LeaveRequest {
  id: string;
  employeeId: string;
  subsidiaryId: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  daysCount: number;
  reason: string;
  status: LeaveRequestStatus;
  rejectionReason?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  employee?: {
    id: string;
    firstName: string;
    lastName: string;
    department?: string;
    positions?: string;
  };
}

export type AdvanceLoanType = 'SALARY_ADVANCE' | 'EMPLOYEE_LOAN';

export type AdvanceLoanStatus =
  | 'REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'REPAYING'
  | 'SETTLED'
  | 'CANCELLED';

export interface LoanInstallment {
  id: string;
  advanceLoanId: string;
  installmentNo: number;
  dueMonth: string;
  amount: number;
  status: 'PENDING' | 'DEDUCTED' | 'CANCELLED';
  deductedAt?: string | null;
}

export interface SalaryAdvanceLoan {
  id: string;
  employeeId: string;
  subsidiaryId: string;
  type: AdvanceLoanType;
  amount: number;
  installmentsCount: number;
  startPeriod: string;
  reason: string;
  status: AdvanceLoanStatus;
  rejectionReason?: string | null;
  disbursedAt?: string | null;
  treasuryAccountId?: string | null;
  createdAt: string;
  employee?: {
    id: string;
    firstName: string;
    lastName: string;
    department?: string;
    baseSalary?: number;
  };
  installments?: LoanInstallment[];
}

export type PayrollBatchStatus =
  | 'PENDING_MAKER_CHECKER'
  | 'PAID'
  | 'CANCELLED';

export interface PayrollPaymentBatch {
  id: string;
  reference: string;
  subsidiaryId: string;
  payrollPeriod: string;
  paymentMethod: PaymentMethod;
  treasuryAccountId: string;
  totalAmount: number;
  recordsCount: number;
  status: PayrollBatchStatus;
  createdById: string;
  approvedById?: string | null;
  paidAt?: string | null;
  notes?: string | null;
  createdAt: string;
  treasuryAccount?: { id: string; accountName: string; accountType?: string };
  _count?: { payrollRecords: number };
}

export enum AbsenceType {
    JUSTIFIED = 'JUSTIFIED',
    UNJUSTIFIED = 'UNJUSTIFIED',
}

export interface AbsenceRecord {
    id: string;
    employeeId: string;
    employeeName: string;
    typeAbsence: AbsenceType;
    startDate: string;
    endDate: string;
    reason: string;
    documentUrl: string | null;
    subsidiaryId: string;
}


// CRM Types

export enum OpportunityStage {
    QUALIFICATION = 'QUALIFICATION',
    PROPOSAL = 'PROPOSAL',
    NEGOTIATION = 'NEGOTIATION',
    WON = 'WON',
    LOST = 'LOST',
}

export interface Opportunity {
    id: string;
    opportunityName: string;
    contactId: string;
    accountId: string;
    opportunityValue: number;
    stage: OpportunityStage;
    products: Product[];
    closeDate: string;
    userId: string;
    subsidiaryId: string;
     productIds: string[];
    source?: 'MANUAL' | 'WEB_ORDER' | 'QUOTE_REQUEST';
}

export enum InteractionType {
    CALL = 'CALL',
    EMAIL = 'EMAIL',
    MEETING = 'MEETING',
    OTHER = 'OTHER',
}

export interface Interaction {
    id: string;
    contactId: string;
    date: string;
    type: InteractionType;
    notes: string;
    userId: string;
}

export enum CrmTaskStatus {
    TODO = 'TODO',
    IN_PROGRESS = 'IN_PROGRESS',
    DONE = 'DONE',
}

export enum CrmTaskPriority {
    LOW = 'LOW',
    MEDIUM = 'MEDIUM',
    HIGH = 'HIGH',
}

export interface CrmTask {
    id: string;
    title: string;
    description: string;
    contactId: string;
    opportunityId?: string;
    userId: string;
    dueDate: string;
    status: CrmTaskStatus;
    priority: CrmTaskPriority;
}

export enum LeadStatus {
    NEW = 'NEW',
    CONTACTED = 'CONTACTED',
    QUALIFIED = 'QUALIFIED',
    LOST = 'LOST',
}

export interface Lead {
    id: string;
    leadName: string;
    company: string;
      email: string | null;
      phone: string | null;
    status: LeadStatus;
    subsidiaryId: string;
    salesRepId?: string;
    description?: string;
    externalReference?: string;
    zone?: string;
    cityArea?: string;
    sector?: string;
    caapOffer?: string;
    yearEndNeed?: string;
    requestedService?: string;
    score?: string;
    commercialPriority?: string;
    verification?: string;
    nextAction?: string;
    commercialStatus?: string;
    responsibleName?: string;
    contactDate?: string;
    followUpDate?: string;
    followUpNotes?: string;
    whatsappConfirmed?: string;
    observedFact?: string;
    locationSource?: string;
    contactSource?: string;
    signalDate?: string;
    signalSource?: string;
    documentaryConfidence?: string;
    fitScore?: string;
    recentSignalScore?: string;
    recurrenceScore?: string;
    accessibilityScore?: string;
    feasibilityScore?: string;
    caapOfferSource?: string;
    consultationDate?: string;
    country?: string;
    prospectType?: string;
    officialWebsite?: string;
    reservesLogistics?: string;
    linkedinPublic?: string;
    preparedMessage?: string;
}

export interface Account {
    id: string;
    accountName: string;
    industry: string;
    phone: string;
    address: string;
    subsidiaryId: string;
    salesRepId?: string;
}

export enum ContractStatus {
    DRAFT = 'DRAFT',
    ACTIVE = 'ACTIVE',
    EXPIRED = 'EXPIRED',
    CANCELLED = 'CANCELLED'
}
export interface Contract {
    id: string;
    title: string;
    clientId: string;
    startDate: string;
    endDate: string;
    amount: number;
    status: ContractStatus;
    subsidiaryId: string;
}

export type FixedAssetStatus = 'ACTIVE' | 'DISPOSED';

export interface FixedAsset {
    id: string;
    fixedAssetsName: string;
    acquisitionDate: string;
    acquisitionCost: number;
    depreciationRate: number; // taux annuel en %
    residualValue: number;
    cumulativeAmortization: number;
    lastAmortizationYear: number | null;
    status: FixedAssetStatus;
    disposalDate: string | null;
    disposalAmount: number | null;
    subsidiaryId: string;
}

export interface LongTermDebt {
    id: string;
    debtsName: string;
    initialAmount: number;
    currentBalance: number;
    interestRate: number;
    maturityDate: string;
    subsidiaryId: string;
}

export enum EquipmentStatus {
    OPERATIONAL = 'OPERATIONAL',
    NEEDS_MAINTENANCE = 'NEEDS_MAINTENANCE',
    OUT_OF_SERVICE = 'OUT_OF_SERVICE',
}

export type MaintenanceType =
  | 'PREVENTIVE'
  | 'CORRECTIVE'
  | 'CALIBRATION'
  | 'PART_REPLACEMENT';

export type MaintenanceTicketStatus = 'OPEN' | 'IN_PROGRESS' | 'CLOSED';

export interface MaintenanceRecord {
    id: string;
    title?: string | null;
    type?: MaintenanceType;
    status?: MaintenanceTicketStatus;
    maintenanceDate: string;
    technician: string;
    description: string;
    maintenanceCost: number;
    equipmentId?: string;
    subsidiaryId?: string | null;
    expenseRecordId?: string | null;
    needRequestId?: string | null;
    expenseRecord?: { id: string; status: string; amount: number; description: string } | null;
    needRequest?: { id: string; status: string; title: string; estimatedBudget?: number | null } | null;
}
export interface Equipment {
    id: string;
    equipmentName: string;
    status: EquipmentStatus;
    isActive?: boolean;
    lastMaintenanceDate: string;
    nextMaintenanceDate: string;
    maintenanceRecords: MaintenanceRecord[];
    subsidiaryId: string;
    acquisitionDate: string;
    acquisitionValue: number;
    pausedOrdersCount?: number;
    pausedOrderIds?: string[];
}

export type SavIssueType =
  | 'PRINT_DEFECT'
  | 'COLOR_MISMATCH'
  | 'DAMAGE'
  | 'MISSING_QTY'
  | 'OTHER';

export type SavResolutionType =
  | 'FREE_REPRINT'
  | 'PARTIAL_REDO'
  | 'CREDIT_NOTE_RECOMMENDED'
  | 'REJECTED';

export type SavTicketStatus =
  | 'OPEN'
  | 'IN_REPRINT'
  | 'READY_FOR_DELIVERY'
  | 'CLOSED'
  | 'REJECTED';

export interface AfterSalesTicket {
  id: string;
  ticketNumber: string;
  orderId: string;
  orderItemId?: string | null;
  subsidiaryId: string;
  issueType: SavIssueType;
  resolutionType: SavResolutionType;
  status: SavTicketStatus;
  reprintProductionStatus?: ProductionStatus | null;
  isFreeReprint: boolean;
  estimatedCost?: number | null;
  reason: string;
  notes?: string | null;
  createdAt: string;
  resolvedAt?: string | null;
  closedAt?: string | null;
  order?: {
    id: string;
    customerName: string;
    status: OrderStatus;
    paymentStatus: PaymentStatus;
    totalAmount: number;
    orderDate?: string;
  };
  orderItem?: {
    id: string;
    quantity: number;
    product?: { id: string; name: string } | null;
  } | null;
  subsidiary?: { id: string; subsidiaryName: string; code?: string | null };
  createdBy?: { id: string; userName: string; email?: string };
  handledBy?: { id: string; userName: string; email?: string } | null;
}

export type TaxKind = 'VAT' | 'AIR' | 'VAT_WITHHOLDING';

export interface TaxRegime {
  code: string;
  name: string;
  airTaxRateId: string | null;
  isActive: boolean;
  airTaxRate: TaxRate | null;
}

export interface TaxSetting {
  kind: TaxKind;
  isEnabled: boolean;
  taxName: string | null;
  /** `null` : aucun taux configuré, la taxe ne peut pas être appliquée. */
  rate: number | null;
}

export interface TaxRate {
  id: string;
  kind: TaxKind;
  taxRatesName: string;
  rate: number; // Fraction : 0.05 pour 5 %
  isDefault: boolean;
  description?: string;
}

export enum NotificationType {
  NEW_ORDER = 'NEW_ORDER',
  ORDER_STATUS = 'ORDER_STATUS',
  PAYMENT_RECEIVED = 'PAYMENT_RECEIVED',
  LOW_STOCK = 'LOW_STOCK',
  SYSTEM_ALERT = 'SYSTEM_ALERT',
  EXTERNAL_TRANSACTION_VALIDATED = 'EXTERNAL_TRANSACTION_VALIDATED',
  EXTERNAL_TRANSACTION_CREATED = 'EXTERNAL_TRANSACTION_CREATED',
  EXTERNAL_TRANSACTION_CANCELLED = 'EXTERNAL_TRANSACTION_CANCELLED',
  ACCOUNTING_ACCESS_REQUESTED = 'ACCOUNTING_ACCESS_REQUESTED',
  ACCOUNTING_ACCESS_APPROVED = 'ACCOUNTING_ACCESS_APPROVED',
  ACCOUNTING_ACCESS_REJECTED = 'ACCOUNTING_ACCESS_REJECTED',
  PROFORMA_EXPIRING = 'PROFORMA_EXPIRING',
  ORDER_DELAYED = 'ORDER_DELAYED',
  BAT_TO_VALIDATE = 'BAT_TO_VALIDATE',
  BAT_VALIDATED = 'BAT_VALIDATED',
  BAT_REJECTED = 'BAT_REJECTED',
  INVOICE_ISSUED = 'INVOICE_ISSUED',
  CREDIT_NOTE_ISSUED = 'CREDIT_NOTE_ISSUED',
  QUOTE_REQUEST_RECEIVED = 'QUOTE_REQUEST_RECEIVED',
  MEETING_INVITATION = 'MEETING_INVITATION',
  TASK_ASSIGNED = 'TASK_ASSIGNED',
  SAV_TICKET_CREATED = 'SAV_TICKET_CREATED',
  RACI_ACTION_REQUIRED = 'RACI_ACTION_REQUIRED',
  RACI_CONSULTATION_REQUESTED = 'RACI_CONSULTATION_REQUESTED',
  RACI_INFO_UPDATE = 'RACI_INFO_UPDATE',
  RACI_OVERDUE_ESCALATION = 'RACI_OVERDUE_ESCALATION',
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  read: boolean;
  orderId?: string | null;
  type: NotificationType;
  data?: Record<string, unknown> | null;
  targetRole?: UserRole | null;
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Secretariat Module Types
// ---------------------------------------------------------------------------

export enum DocumentCategory {
  LEGAL = 'LEGAL',
  FINANCIAL = 'FINANCIAL',
  HR = 'HR',
  CONTRACT = 'CONTRACT',
  OTHER = 'OTHER',
}

export enum DocumentStatus {
  DRAFT = 'DRAFT',
  FINAL = 'FINAL',
  ARCHIVED = 'ARCHIVED',
}

export enum DocumentConfidentiality {
  SUBSIDIARY = 'SUBSIDIARY',
  DIRECTION = 'DIRECTION',
  HR = 'HR',
}

export interface CompanyDocumentVersion {
  id: string;
  documentId: string;
  versionNumber: number;
  fileUrl: string;
  fileName: string;
  fileSize?: number | null;
  changeNote?: string | null;
  uploadedBy?: string | null;
  uploader?: { id: string; userName: string } | null;
  createdAt: string;
}

export interface CompanyDocument {
  id: string;
  documentName: string;
  createdAt: string;
  fileUrl: string;
  subsidiaryId: string;
  category: DocumentCategory;
  status: DocumentStatus;
  confidentiality?: DocumentConfidentiality;
  currentVersion?: number;
  isActive?: boolean;
  versions?: CompanyDocumentVersion[];
  subsidiary?: Subsidiary;
}

export enum SecretariatTaskStatus {
  TODO = 'TODO',
  IN_PROGRESS = 'IN_PROGRESS',
  DONE = 'DONE',
}

export interface SecretariatTask {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  status: SecretariatTaskStatus;
  subsidiaryId: string;
  assignedToId?: string;
  meetingId?: string | null;
  decisionKey?: string | null;
  projectId?: string | null;
  meeting?: { id: string; title: string } | null;
  assignedTo?: {
    id: string;
    firstName: string;
    lastName: string;
  };
  subsidiary?: Subsidiary;
}

export type MeetingPvStatus = 'DRAFT' | 'LOCKED';
export type MeetingAttendanceStatus = 'INVITED' | 'CONFIRMED' | 'PRESENT' | 'ABSENT' | 'EXCUSED';

export interface MeetingAgendaItem {
  id: string;
  title: string;
  durationMinutes?: number;
  owner?: string;
}

export interface MeetingDecision {
  id: string;
  title: string;
  description?: string;
  assignedToId?: string;
  dueDate?: string;
  linkedTaskId?: string;
}

export interface Meeting {
  id: string;
  title: string;
  meetingDateTime: string | Date;
  meetingLocation?: string;
  agenda?: string;
  agendaItems?: MeetingAgendaItem[] | null;
  minutes?: string;
  decisionsJson?: MeetingDecision[] | null;
  pvStatus?: MeetingPvStatus;
  pvLockedAt?: string | null;
  pvLockedBy?: string | null;
  pvLocker?: { id: string; userName: string } | null;
  lastInvitationSentAt?: string | null;
  completedAt?: string | null;
  minutesFileUrl?: string | null;
  minutesFileName?: string | null;
  subsidiaryId: string;
  participants?: MeetingParticipant[];
  tasks?: SecretariatTask[];
  raciMatrix?: { id: string; title: string } | null;
  subsidiary?: Subsidiary;
}

export interface MeetingParticipant {
  meetingId: string;
  employeeId: string;
  attendanceStatus?: MeetingAttendanceStatus;
  invitationStatus?: string;
  invitedAt?: string | null;
  signedAt?: string | null;
  notes?: string | null;
  employee?: {
    id: string;
    firstName: string;
    lastName: string;
    email?: string;
  };
  meeting?: Meeting;
}

// Pagination response type for API calls
export interface PaginationResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages?: number;
}

export type RaciRole = 'R' | 'A' | 'C' | 'I';
export type RaciAdviceChoice = 'FAVORABLE' | 'WITH_RESERVATION' | 'UNFAVORABLE';
export type RaciProjectStatus = 'DRAFT' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'ARCHIVED';
export type RaciStepStatus =
  | 'PENDING'
  | 'IN_PROGRESS'
  | 'CONSULTATION_OPEN'
  | 'SUBMITTED_FOR_APPROVAL'
  | 'REWORK_REQUIRED'
  | 'APPROVED';

export interface RaciUserSummary {
  id: string;
  userName: string;
  email?: string;
  userRole?: UserRole;
  subsidiaryId?: string;
}

export interface RaciAssignment {
  id: string;
  userId: string;
  role: RaciRole;
  user: RaciUserSummary;
  delegatedToUserId?: string | null;
  delegatedToUser?: RaciUserSummary | null;
  delegationReason?: string | null;
  delegatedFrom?: string | null;
  delegatedUntil?: string | null;
  delegationActive?: boolean;
  leaveInfo?: { onLeave: boolean; leaveType: string; endDate: string } | null;
}

export interface RaciConsultation {
  id: string;
  consultantId: string;
  advice?: RaciAdviceChoice | null;
  comment?: string | null;
  respondedAt?: string | null;
  consultant?: RaciUserSummary;
}

export interface RaciStep {
  id: string;
  matrixId: string;
  stepOrder: number;
  title: string;
  description?: string | null;
  isFinancialControl: boolean;
  blockingConsultation: boolean;
  dueDate?: string | null;
  status: RaciStepStatus;
  deliverableNotes?: string | null;
  submittedById?: string | null;
  reworkReason?: string | null;
  assignments: RaciAssignment[];
  consultations: RaciConsultation[];
}

export interface RaciTemplate {
  id: string;
  name: string;
  category: string;
  description?: string | null;
  subsidiaryId?: string | null;
  steps: Array<
    Pick<RaciStep, 'id' | 'stepOrder' | 'title' | 'description' | 'isFinancialControl' | 'blockingConsultation'> & {
      defaultDurationDays: number;
      suggestedRolesJson?: Partial<Record<RaciRole, string[]>> | null;
    }
  >;
}

export interface RaciMatrix {
  id: string;
  title: string;
  subsidiaryId: string;
  project?: { id: string; code: string; title: string } | null;
  order?: { id: string; customerName: string } | null;
  meeting?: { id: string; title: string } | null;
  steps: RaciStep[];
}

export interface RaciProject {
  id: string;
  code: string;
  title: string;
  description?: string | null;
  category?: string | null;
  status: RaciProjectStatus;
  startDate?: string | null;
  dueDate?: string | null;
  subsidiaryId: string;
  ownerId: string;
  owner?: RaciUserSummary;
  raciMatrix?: RaciMatrix | null;
}

export interface OrderInstallment {
  id: string;
  sequence: number;
  label: string;
  trigger: 'ON_ORDER' | 'ON_DELIVERY' | 'DAYS_AFTER_DELIVERY' | 'ON_DATE';
  days: number | null;
  dueDate: string | null;
  percent: number;
  amountTtc: number;
  paidAmount: number;
  status: 'PAID' | 'PARTIAL' | 'UPCOMING' | 'OVERDUE';
}
