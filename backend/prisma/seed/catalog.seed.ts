import { ItemType, Prisma, PrismaClient, SpecFieldType } from '@prisma/client';
import { ID_PREFIXES } from '../../src/common/constants/id-prefixes.const';
import { generateId } from '../../src/common/utils/generate-id.util';

// Fournisseurs génériques à renommer : servent de fournisseur principal aux matières.
const SUPPLIERS = [
  {
    key: 'PAPIER',
    supplierName: 'Fournisseur Papier',
    company: 'Fournisseur Papier (à renommer)',
  },
  {
    key: 'CONSOMMABLES',
    supplierName: 'Fournisseur Consommables',
    company: 'Fournisseur Consommables (à renommer)',
  },
  {
    key: 'GRAND_FORMAT',
    supplierName: 'Fournisseur Grand Format',
    company: 'Fournisseur Grand Format (à renommer)',
  },
] as const;

type SupplierKey = (typeof SUPPLIERS)[number]['key'];

interface MaterialSeed {
  key: string;
  name: string;
  category: string;
  baseUnit: string;
  supplier: SupplierKey;
  packaging?: { unit: string; factor: number };
  minThreshold: number;
}

export const MATERIALS: MaterialSeed[] = [
  {
    key: 'PAP_COUCHE_135',
    name: 'Papier couché 135g SRA3',
    category: 'Papiers & Cartons',
    baseUnit: 'Feuille',
    supplier: 'PAPIER',
    packaging: { unit: 'Rame', factor: 250 },
    minThreshold: 500,
  },
  {
    key: 'PAP_COUCHE_300',
    name: 'Papier couché 300g SRA3',
    category: 'Papiers & Cartons',
    baseUnit: 'Feuille',
    supplier: 'PAPIER',
    packaging: { unit: 'Rame', factor: 125 },
    minThreshold: 250,
  },
  {
    key: 'PAP_OFFSET_80',
    name: 'Papier offset 80g A4',
    category: 'Papiers & Cartons',
    baseUnit: 'Feuille',
    supplier: 'PAPIER',
    packaging: { unit: 'Rame', factor: 500 },
    minThreshold: 1000,
  },
  {
    key: 'PAP_ADHESIF',
    name: 'Papier adhésif SRA3',
    category: 'Papiers & Cartons',
    baseUnit: 'Feuille',
    supplier: 'PAPIER',
    packaging: { unit: 'Paquet', factor: 100 },
    minThreshold: 100,
  },
  {
    key: 'ENCRE_OFFSET',
    name: 'Encre offset (quadri)',
    category: 'Encres & Chimiques',
    baseUnit: 'Kilogramme',
    supplier: 'CONSOMMABLES',
    minThreshold: 5,
  },
  {
    key: 'PLAQUE_OFFSET',
    name: 'Plaque offset',
    category: 'Encres & Chimiques',
    baseUnit: 'Unité',
    supplier: 'CONSOMMABLES',
    packaging: { unit: 'Boîte', factor: 50 },
    minThreshold: 50,
  },
  {
    key: 'FILM_PELLICULAGE',
    name: 'Film de pelliculage',
    category: 'Finition & Façonnage',
    baseUnit: 'Mètre carré',
    supplier: 'CONSOMMABLES',
    packaging: { unit: 'Rouleau', factor: 100 },
    minThreshold: 50,
  },
  {
    key: 'BACHE_440',
    name: 'Bâche frontlit 440g',
    category: 'Supports & Bâches',
    baseUnit: 'Mètre carré',
    supplier: 'GRAND_FORMAT',
    packaging: { unit: 'Rouleau', factor: 50 },
    minThreshold: 50,
  },
  {
    key: 'VINYLE',
    name: 'Vinyle adhésif',
    category: 'Supports & Bâches',
    baseUnit: 'Mètre carré',
    supplier: 'GRAND_FORMAT',
    packaging: { unit: 'Rouleau', factor: 50 },
    minThreshold: 50,
  },
  {
    key: 'OEILLET',
    name: 'Œillets',
    category: 'Finition & Façonnage',
    baseUnit: 'Unité',
    supplier: 'GRAND_FORMAT',
    packaging: { unit: 'Boîte', factor: 1000 },
    minThreshold: 500,
  },
];

const PRINT_SIDE = [
  { value: 'recto', label: 'Recto' },
  { value: 'recto_verso', label: 'Recto/Verso' },
];
const LAMINATION = [
  { value: 'aucun', label: 'Aucun' },
  { value: 'mat', label: 'Mat' },
  { value: 'brillant', label: 'Brillant' },
];
const ARTWORK = {
  technicalKey: 'artwork_file',
  name: 'Fichier de visuel',
  type: SpecFieldType.UPLOAD,
  helpText: 'PDF ou AI haute résolution (300 dpi).',
  typeConfig: { extensions: ['PDF', 'AI'], maxSizeMb: 30, maxFiles: 2 },
};

interface SpecSeed {
  technicalKey: string;
  name: string;
  type: SpecFieldType;
  required?: boolean;
  unit?: string;
  helpText?: string;
  possibleValues?: unknown;
  typeConfig?: Record<string, unknown>;
}

const paperSpecs = (formats: string[]): SpecSeed[] => [
  {
    technicalKey: 'format',
    name: 'Format',
    type: SpecFieldType.SELECT,
    required: true,
    possibleValues: formats.map((f) => ({ value: f, label: f })),
  },
  {
    technicalKey: 'paper_type',
    name: 'Type de papier',
    type: SpecFieldType.SELECT,
    required: true,
    possibleValues: { referenceListKey: 'paper_types' },
  },
  {
    technicalKey: 'grammage',
    name: 'Grammage',
    type: SpecFieldType.SELECT,
    required: true,
    unit: 'g',
    possibleValues: { referenceListKey: 'paper_weights' },
  },
  {
    technicalKey: 'print_side',
    name: 'Impression',
    type: SpecFieldType.RADIO,
    required: true,
    possibleValues: PRINT_SIDE,
  },
  {
    technicalKey: 'lamination',
    name: 'Pelliculage',
    type: SpecFieldType.SELECT,
    possibleValues: LAMINATION,
  },
];

const largeFormatSpecs: SpecSeed[] = [
  {
    technicalKey: 'dimensions',
    name: 'Dimensions',
    type: SpecFieldType.DIMENSIONS,
    required: true,
    unit: 'cm',
  },
  {
    technicalKey: 'finishing',
    name: 'Finition',
    type: SpecFieldType.SELECT,
    possibleValues: [
      { value: 'oeillets', label: 'Œillets' },
      { value: 'ourlets', label: 'Ourlets' },
      { value: 'aucune', label: 'Aucune' },
    ],
  },
  {
    technicalKey: 'installation',
    name: 'Pose sur site',
    type: SpecFieldType.BOOLEAN,
  },
];

const SERVICES: {
  name: string;
  category: string;
  description: string;
  specs: SpecSeed[];
}[] = [
  {
    name: 'Cartes de visite',
    category: 'Carterie',
    description: 'Cartes de visite personnalisées.',
    specs: paperSpecs(['85x55 mm', '90x50 mm']),
  },
  {
    name: 'Flyers & Dépliants',
    category: 'Pub',
    description: 'Flyers, dépliants et tracts.',
    specs: paperSpecs(['A6', 'A5', 'A4', 'DL']),
  },
  {
    name: 'Affiches',
    category: 'Pub',
    description: 'Affiches intérieures.',
    specs: paperSpecs(['A3', 'A2', 'A1']),
  },
  {
    name: 'Brochures & Catalogues',
    category: 'Impression livre',
    description: 'Brochures piquées ou dos carré collé.',
    specs: [
      ...paperSpecs(['A5', 'A4']),
      {
        technicalKey: 'pages',
        name: 'Nombre de pages',
        type: SpecFieldType.NUMBER,
        required: true,
      },
    ],
  },
  {
    name: 'Papier à en-tête',
    category: 'Papeterie',
    description: 'Papeterie d’entreprise.',
    specs: paperSpecs(['A4']),
  },
  {
    name: 'Autocollants & Étiquettes',
    category: 'Pub',
    description: 'Étiquettes adhésives découpées.',
    specs: paperSpecs(['Sur mesure']),
  },
  {
    name: 'Bâche publicitaire',
    category: 'Bâches & Banderoles',
    description: 'Bâches imprimées pour extérieur.',
    specs: largeFormatSpecs,
  },
  {
    name: 'Vinyle adhésif & Vitrophanie',
    category: 'Panneaux & Enseignes',
    description: 'Habillage de vitrines et véhicules.',
    specs: largeFormatSpecs,
  },
  {
    name: 'Roll-up',
    category: 'Roll-up & Kakemono',
    description: 'Roll-up 85x200 cm avec structure.',
    specs: [],
  },
  {
    name: 'Création graphique (PAO)',
    category: 'Design & identité visuelle',
    description: 'Conception et mise en page.',
    specs: [
      {
        technicalKey: 'brief',
        name: 'Brief',
        type: SpecFieldType.TEXTAREA,
        required: true,
      },
    ],
  },
];

export async function seedCatalog(prisma: PrismaClient, subsidiaryId: string) {
  const supplierIds = await seedSuppliers(prisma, subsidiaryId);
  const unitIds = new Map(
    (await prisma.unit.findMany()).map((u) => [u.name, u.id]),
  );
  const materialIds = new Map<string, string>();
  for (const material of MATERIALS) {
    const id = await seedMaterial(prisma, material, {
      subsidiaryId,
      supplierId: supplierIds.get(material.supplier),
      unitIds,
    });
    materialIds.set(material.key, id);
  }
  for (const service of SERVICES) await seedService(prisma, service);
  return { materialIds };
}

async function seedSuppliers(prisma: PrismaClient, subsidiaryId: string) {
  const ids = new Map<SupplierKey, string>();
  for (const s of SUPPLIERS) {
    const id = generateId(ID_PREFIXES.SUPPLIER);
    await prisma.supplier.create({
      data: {
        id,
        supplierName: s.supplierName,
        company: s.company,
        email: '',
        phone: '',
        address: 'Douala',
        subsidiaryId,
      },
    });
    ids.set(s.key, id);
  }
  return ids;
}

async function seedMaterial(
  prisma: PrismaClient,
  material: MaterialSeed,
  ctx: {
    subsidiaryId: string;
    supplierId: string;
    unitIds: Map<string, string>;
  },
) {
  const id = generateId(ID_PREFIXES.PRODUCT);
  await prisma.item.create({
    data: {
      id,
      type: ItemType.STOCK_PRODUCT,
      name: material.name,
      category: material.category,
      description: material.name,
      sku: material.key,
      stockManaged: true,
      isVisibleOnSite: false,
      minThreshold: new Prisma.Decimal(material.minThreshold),
      mainSupplierId: ctx.supplierId,
      baseUnitId: ctx.unitIds.get(material.baseUnit),
      stockLevels: {
        create: {
          id: generateId(ID_PREFIXES.ITEMSTOCK),
          subsidiaryId: ctx.subsidiaryId,
        },
      },
      ...(material.packaging && {
        packagingUnits: {
          create: {
            id: generateId(ID_PREFIXES.ITEMPACKAGINGUNIT),
            unitId: ctx.unitIds.get(material.packaging.unit),
            conversionFactor: new Prisma.Decimal(material.packaging.factor),
          },
        },
      }),
    },
  });
  return id;
}

async function seedService(
  prisma: PrismaClient,
  service: (typeof SERVICES)[number],
) {
  const productId = generateId(ID_PREFIXES.PRODUCT);
  const groupId = generateId(ID_PREFIXES.PRODUCTSPECGROUP);
  const specs: SpecSeed[] = [...service.specs, ARTWORK];
  await prisma.item.create({
    data: {
      id: productId,
      type: ItemType.SERVICE,
      name: service.name,
      category: service.category,
      description: service.description,
      isVisibleOnSite: true,
      specGroups: {
        create: { id: groupId, name: 'Caractéristiques', order: 1 },
      },
    },
  });
  await prisma.productSpecification.createMany({
    data: specs.map((spec, index) => ({
      id: generateId(ID_PREFIXES.PRODUCTSPECIFICATION),
      productId,
      groupId,
      order: index + 1,
      technicalKey: spec.technicalKey,
      name: spec.name,
      type: spec.type,
      required: spec.required ?? false,
      unit: spec.unit,
      helpText: spec.helpText,
      possibleValues: spec.possibleValues as Prisma.InputJsonValue,
      typeConfig: spec.typeConfig as Prisma.InputJsonValue,
    })),
  });
}
