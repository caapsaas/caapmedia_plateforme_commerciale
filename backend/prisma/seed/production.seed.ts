import {
  CostPostKind,
  EquipmentStatus,
  Prisma,
  PrismaClient,
} from '@prisma/client';
import { ID_PREFIXES } from '../../src/common/constants/id-prefixes.const';
import { generateId } from '../../src/common/utils/generate-id.util';

const ZERO = new Prisma.Decimal(0);

// Taux horaires et valeurs d'acquisition à 0 : à saisir dans Production → Machines.
const MACHINES = [
  { key: 'OFFSET', name: 'Presse offset' },
  { key: 'NUMERIQUE', name: 'Presse numérique' },
  { key: 'GRAND_FORMAT', name: 'Traceur grand format' },
  { key: 'MASSICOT', name: 'Massicot' },
] as const;

type MachineKey = (typeof MACHINES)[number]['key'];

interface CostPostSeed {
  code: string;
  label: string;
  kind: CostPostKind;
  unitLabel?: string;
  material?: string;
  machine?: MachineKey;
}

/** Postes de coût validés avec le métier (lot 1). Tarifs à 0, saisis par filiale. */
const COST_POSTS: CostPostSeed[] = [
  {
    code: 'PAP',
    label: 'Papier / support',
    kind: CostPostKind.MATERIAL,
    material: 'PAP_COUCHE_135',
  },
  {
    code: 'ENC',
    label: 'Encres',
    kind: CostPostKind.MATERIAL,
    material: 'ENCRE_OFFSET',
  },
  {
    code: 'PLA',
    label: 'Plaques offset',
    kind: CostPostKind.MATERIAL,
    material: 'PLAQUE_OFFSET',
  },
  {
    code: 'BAC',
    label: 'Bâche / vinyle grand format',
    kind: CostPostKind.MATERIAL,
    material: 'BACHE_440',
  },
  {
    code: 'PEL',
    label: 'Film de pelliculage',
    kind: CostPostKind.MATERIAL,
    material: 'FILM_PELLICULAGE',
  },
  {
    code: 'IMP-OFF',
    label: 'Impression offset',
    kind: CostPostKind.MACHINE,
    machine: 'OFFSET',
  },
  {
    code: 'IMP-NUM',
    label: 'Impression numérique',
    kind: CostPostKind.MACHINE,
    machine: 'NUMERIQUE',
  },
  {
    code: 'IMP-GF',
    label: 'Impression grand format',
    kind: CostPostKind.MACHINE,
    machine: 'GRAND_FORMAT',
  },
  {
    code: 'COU',
    label: 'Massicot / découpe',
    kind: CostPostKind.MACHINE,
    machine: 'MASSICOT',
  },
  { code: 'MAC', label: 'Calage machine', kind: CostPostKind.FLAT },
  {
    code: 'PELL',
    label: 'Pelliculage (mat / brillant)',
    kind: CostPostKind.PER_PIECE,
  },
  { code: 'PLI', label: 'Pliage', kind: CostPostKind.PER_PIECE },
  { code: 'PIQ', label: 'Piqûre / agrafage', kind: CostPostKind.PER_PIECE },
  {
    code: 'REL',
    label: 'Reliure (spirale, dos carré collé)',
    kind: CostPostKind.PER_PIECE,
  },
  { code: 'DEC', label: 'Découpe à la forme', kind: CostPostKind.PER_PIECE },
  { code: 'DEC-FORME', label: 'Forme de découpe', kind: CostPostKind.FLAT },
  {
    code: 'OEIL',
    label: 'Œillets / ourlets',
    kind: CostPostKind.PER_UNIT,
    unitLabel: 'unité',
  },
  {
    code: 'PAO',
    label: 'Création / mise en page (PAO)',
    kind: CostPostKind.PER_UNIT,
    unitLabel: 'heure',
  },
  { code: 'BAT', label: 'Épreuve / BAT', kind: CostPostKind.FLAT },
  {
    code: 'CTP',
    label: 'Flashage CTP',
    kind: CostPostKind.PER_UNIT,
    unitLabel: 'plaque',
  },
  {
    code: 'EMB',
    label: 'Conditionnement / emballage',
    kind: CostPostKind.PER_PIECE,
  },
  { code: 'LIV', label: 'Livraison', kind: CostPostKind.FLAT },
  {
    code: 'POS',
    label: 'Pose / installation',
    kind: CostPostKind.PER_UNIT,
    unitLabel: 'heure',
  },
  { code: 'STT', label: 'Sous-traitance', kind: CostPostKind.FLAT },
];

const RATED_KINDS: CostPostKind[] = [
  CostPostKind.PER_PIECE,
  CostPostKind.PER_UNIT,
  CostPostKind.FLAT,
];

export async function seedProduction(
  prisma: PrismaClient,
  ctx: { subsidiaryId: string; materialIds: Map<string, string> },
) {
  const machineIds = await seedMachines(prisma, ctx.subsidiaryId);
  for (const [index, post] of COST_POSTS.entries()) {
    await prisma.costPost.create({
      data: {
        id: generateId(ID_PREFIXES.COSTPOST),
        code: post.code,
        label: post.label,
        kind: post.kind,
        unitLabel: post.unitLabel,
        displayOrder: index + 1,
        materialItemId: post.material && ctx.materialIds.get(post.material),
        equipmentId: post.machine && machineIds.get(post.machine),
        ...(RATED_KINDS.includes(post.kind) && {
          rates: {
            create: {
              id: generateId(ID_PREFIXES.COSTPOSTRATE),
              subsidiaryId: ctx.subsidiaryId,
              rate: ZERO,
            },
          },
        }),
      },
    });
  }
}

async function seedMachines(prisma: PrismaClient, subsidiaryId: string) {
  const today = new Date();
  const ids = new Map<MachineKey, string>();
  for (const machine of MACHINES) {
    const id = generateId(ID_PREFIXES.EQUIPMENT);
    await prisma.equipment.create({
      data: {
        id,
        equipmentName: machine.name,
        subsidiaryId,
        status: EquipmentStatus.OPERATIONAL,
        acquisitionDate: today,
        lastMaintenanceDate: today,
        nextMaintenanceDate: today,
        acquisitionValue: ZERO,
        costConfig: {
          create: {
            id: generateId(ID_PREFIXES.EQUIPEMENTCOSTCONFIG),
            hourlyRate: ZERO,
          },
        },
      },
    });
    ids.set(machine.key, id);
  }
  return ids;
}
