import { PrismaClient } from '@prisma/client';
import { seedCatalog } from './seed/catalog.seed';
import { seedOrganization } from './seed/organization.seed';
import { seedProduction } from './seed/production.seed';
import { seedReference } from './seed/reference.seed';
import { loadSeedConfig } from './seed/seed-config';
import { seedThroughServices } from './seed/services.seed';

/**
 * Données de départ sur une base vide (après `prisma migrate reset`) :
 * paramétrages, filiale Douala, comptes par rôle, catalogue et production.
 * Aucune donnée d'activité (commande, devis, client, écriture).
 */
async function main() {
  const config = loadSeedConfig();
  const prisma = new PrismaClient();
  try {
    await seedReference(prisma);
    const org = await seedOrganization(prisma, config);
    const { materialIds } = await seedCatalog(prisma, org.subsidiaryId);
    await seedProduction(prisma, {
      subsidiaryId: org.subsidiaryId,
      materialIds,
    });
    await seedThroughServices(prisma, org);
    console.table(org.accounts);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
