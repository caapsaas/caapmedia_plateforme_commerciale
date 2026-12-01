import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { CreateProductDto, UpdateProductDto } from './dto/create-product.dto';
import { ItemType } from '@prisma/client';
import { generateId } from 'src/common/utils/generate-id.util';
import { ID_PREFIXES } from 'src/common/constants/id-prefixes.const';
import { FILE_UPLOAD_CONFIG } from 'src/common/constants/file-upload.const';
import { ProductImageStorage } from './product-image-storage';
import { PaginationQueryDto } from 'src/common/pagination/dto/pagination-query.dto';
import { paginate } from 'src/common/pagination/pagination';
import type { Prisma } from '@prisma/client';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import { isSuperAdmin } from '../../common/auth/role/role-identity';

// Catalogue de services (Chantier 1) : donnée globale, sans prix ni stock.
// Le CRUD des produits de stock (matières premières, scopé filiale) vit dans
// purchase/stock-items — ce service ne gère plus que les Item de type SERVICE.
@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly imageStorage: ProductImageStorage,
  ) {}

  private includeAll = {
    productImages: true,
  };

  // Cette fonction convertit ces champs en nombres ou chaînes pour que le JSON renvoyé soit plus simple à manipuler côté client
  private mapDecimals(
    product: Prisma.ItemGetPayload<{ include: { productImages: true } }> | null,
  ) {
    return product;
  }

  /**
   *
   * @param createProductDto // DTO contenant les données du service à créer
   * @param files // Fichiers uploadés
   * @returns // Service créé
   */
  async create(
    createProductDto: CreateProductDto,
    files: Express.Multer.File[],
  ) {
    const { productImages: _ignored, ...productData } = createProductDto;
    void _ignored;
    const uploaded = await this.imageStorage.upload(files);
    const product = await this.prisma.item.create({
      data: {
        id: generateId(ID_PREFIXES.PRODUCT),
        ...productData,
        type: ItemType.SERVICE,
        productImages: files?.length
          ? {
              create: uploaded.map((image) => ({
                id: generateId(ID_PREFIXES.PRODUCTIMAGE),
                ...image,
              })),
            }
          : undefined,
      },
      include: this.includeAll,
    });

    return this.mapDecimals(product);
  }

  /**
   * @returns // Liste de tous les services du catalogue (donnée globale), paginée
   */
  async findAll(paginationQuery: PaginationQueryDto = {}) {
    const where: Prisma.ItemWhereInput = { type: ItemType.SERVICE };
    if (paginationQuery.search) {
      where.OR = [
        { name: { contains: paginationQuery.search, mode: 'insensitive' } },
        { category: { contains: paginationQuery.search, mode: 'insensitive' } },
      ];
    }

    type ProductWithImages = Prisma.ItemGetPayload<{
      include: { productImages: true };
    }>;
    const result = await paginate<ProductWithImages>(
      // Cast nécessaire : le délégué Prisma généré a des surcharges de
      // findMany() par forme d'`include` que l'interface générique
      // PaginatableModel<T> ne peut pas unifier structurellement.
      this.prisma.item as unknown as Parameters<
        typeof paginate<ProductWithImages>
      >[0],
      { where, include: this.includeAll },
      paginationQuery,
    );

    return {
      ...result,
      data: result.data.map((p) => this.mapDecimals(p)),
    };
  }

  async findMany(
    page: number,
    category?: string | string[],
    pageSize = 8,
    search?: string,
  ) {
    const where: Prisma.ItemWhereInput = {
      type: ItemType.SERVICE,
      isActive: true,
      isVisibleOnSite: true,
      ...(category
        ? { category: Array.isArray(category) ? { in: category } : category }
        : {}),
      ...(search
        ? {
            OR: [
              { category: { contains: search, mode: 'insensitive' } },
              { name: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const products = await this.prisma.item.findMany({
      where,
      skip: (page - 1) * pageSize,
      take: pageSize + 1,
      orderBy: { id: 'asc' },
      include: this.includeAll,
    });
    return products.map((p) => this.mapDecimals(p));
  }

  async searchProducts(query: string) {
    const products = await this.prisma.item.findMany({
      where: {
        type: ItemType.SERVICE,
        isActive: true,
        isVisibleOnSite: true,
        OR: [
          { category: { contains: query, mode: 'insensitive' } },
          { name: { contains: query, mode: 'insensitive' } },
        ],
      },
      take: 8,
      include: this.includeAll,
    });
    return products.map((p) => this.mapDecimals(p));
  }

  async findPublicShare(id: string) {
    const product = await this.prisma.item.findFirst({
      where: {
        id,
        type: ItemType.SERVICE,
        isActive: true,
        isVisibleOnSite: true,
      },
      select: {
        id: true,
        name: true,
        description: true,
        productImages: {
          select: { id: true, imageUrl: true },
          orderBy: { id: 'asc' },
        },
      },
    });
    if (!product) throw new NotFoundException('Produit indisponible');
    return product;
  }

  async getFavorites(ids: string[]) {
    return this.prisma.item.findMany({
      where: {
        id: { in: ids },
        type: ItemType.SERVICE,
      },
    });
  }

  /**
   *
   * @param id // ID du service
   * @returns // Service trouvé
   */
  async findOne(id: string) {
    const product = await this.prisma.item.findUnique({
      where: { id, type: ItemType.SERVICE },
      include: this.includeAll,
    });

    if (!product) {
      throw new NotFoundException(`Service avec l'ID "${id}" non trouvé`);
    }
    return this.mapDecimals(product);
  }

  /**
   *
   * @param id // ID du service
   * @param updateProductDto // DTO contenant les données du service à mettre à jour
   * @param files // Fichiers uploadés
   * @returns // Service mis à jour
   */
  async update(
    id: string,
    updateProductDto: UpdateProductDto,
    files: Express.Multer.File[],
  ) {
    const { productImages, existingImages, ...productData } = updateProductDto;
    void productImages;

    // Vérifie que le service existe
    const currentProduct = await this.findOne(id);

    // URLs des images existantes à conserver. Si le champ n'est pas fourni,
    // on ne touche à aucune image existante (compatibilité avec un appelant
    // qui n'enverrait que des champs texte).
    const keptImageUrls =
      existingImages !== undefined
        ? (Array.isArray(existingImages)
            ? existingImages
            : [existingImages]
          ).filter(Boolean)
        : (currentProduct.productImages as { imageUrl: string }[]).map(
            (img) => img.imageUrl,
          );

    if (
      keptImageUrls.length + (files?.length || 0) >
      FILE_UPLOAD_CONFIG.LIMITS.MAX_FILES_PER_UPLOAD
    ) {
      throw new BadRequestException(FILE_UPLOAD_CONFIG.ERRORS.TOO_MANY_FILES);
    }

    const imagesToRemove = (
      currentProduct.productImages as { id: string; imageUrl: string }[]
    ).filter((img) => !keptImageUrls.includes(img.imageUrl));

    const uploaded = await this.imageStorage.upload(files);
    const product = await this.prisma.$transaction(async (tx) => {
      // Mise à jour des infos de base
      await tx.item.update({
        where: { id },
        data: productData,
      });

      // Supprime uniquement les images retirées par l'utilisateur
      if (imagesToRemove.length) {
        await tx.productImage.deleteMany({
          where: { id: { in: imagesToRemove.map((img) => img.id) } },
        });
      }

      // Ajoute les nouvelles images sans toucher à celles conservées
      if (files?.length) {
        const newImageData = uploaded.map((image) => ({
          id: generateId(ID_PREFIXES.PRODUCTIMAGE),
          ...image,
          productId: id,
        }));

        await tx.productImage.createMany({ data: newImageData });
      }

      // Retourne le service mis à jour
      return tx.item.findUnique({
        where: { id },
        include: this.includeAll,
      });
    });

    // Conserve les originaux pour les liens publics déjà partagés.
    for (const image of imagesToRemove) {
      this.imageStorage.retainDetached(image.imageUrl);
    }

    return this.mapDecimals(product);
  }

  /**
   *
   * @param id // ID du service
   * @returns // Service supprimé
   */
  async remove(id: string) {
    // Vérifie que le service existe et récupère les images à supprimer
    const existingProduct = await this.prisma.item.findUnique({
      where: { id },
      include: { productImages: true },
    });
    if (!existingProduct) {
      throw new NotFoundException(`Service avec l'ID "${id}" non trouvé`);
    }

    await this.prisma.item.delete({ where: { id } });

    // Conserve les originaux après suppression en base.
    for (const image of existingProduct.productImages) {
      this.imageStorage.retainDetached(image.imageUrl);
    }

    return { success: true, id };
  }

  // Seul le Super Admin choisit la portée (null = grille globale) ; les
  // autres rôles restent toujours limités à leur propre filiale.
  private resolvePricingScope(
    user: JwtUser,
    requestedSubsidiaryId?: string | null,
  ): string | null {
    if (isSuperAdmin(user)) return requestedSubsidiaryId?.trim() || null;
    if (!user.subsidiaryId) throw new ForbiddenException('Filiale requise.');
    return user.subsidiaryId;
  }

  /**
   * Retourne les paliers tarifaires indicatifs d'un service (paliers de la
   * filiale s'il en existe, complétés ou remplacés par les paliers globaux).
   */
  async getPricingTiers(
    productId: string,
    user: JwtUser,
    requestedSubsidiaryId?: string,
  ) {
    const subsidiaryId = this.resolvePricingScope(user, requestedSubsidiaryId);
    const product = await this.prisma.item.findUnique({
      where: { id: productId },
      select: { id: true, type: true },
    });
    if (!product || product.type !== ItemType.SERVICE) {
      throw new NotFoundException(
        `Service avec l'ID "${productId}" non trouvé`,
      );
    }

    const tiers = await this.prisma.productPricingTier.findMany({
      where: {
        itemId: productId,
        isActive: true,
        ...(subsidiaryId
          ? { OR: [{ subsidiaryId }, { subsidiaryId: null }] }
          : { subsidiaryId: null }),
      },
      orderBy: [{ subsidiaryId: 'desc' }, { minQuantity: 'asc' }],
    });

    if (!subsidiaryId) return tiers;
    const localTiers = tiers.filter(
      (tier) => tier.subsidiaryId === subsidiaryId,
    );
    return localTiers.length > 0 ? localTiers : tiers;
  }

  /**
   * Remplace les paliers tarifaires indicatifs d'un service (global ou par filiale).
   */
  async replacePricingTiers(
    productId: string,
    tiers: Array<{
      minQuantity: number;
      unitPrice: number;
      label?: string;
      isActive?: boolean;
    }>,
    user: JwtUser,
    requestedSubsidiaryId?: string | null,
  ) {
    const product = await this.prisma.item.findUnique({
      where: { id: productId },
      select: { id: true, type: true },
    });
    if (!product || product.type !== ItemType.SERVICE) {
      throw new NotFoundException(
        `Service avec l'ID "${productId}" non trouvé`,
      );
    }

    const quantities = tiers.map((t) => t.minQuantity);
    if (new Set(quantities).size !== quantities.length) {
      throw new BadRequestException(
        'Deux paliers ne peuvent pas partager la même quantité minimale.',
      );
    }

    const scopeSubsidiaryId = this.resolvePricingScope(
      user,
      requestedSubsidiaryId,
    );
    return this.prisma.$transaction(async (tx) => {
      await tx.productPricingTier.deleteMany({
        where: {
          itemId: productId,
          subsidiaryId: scopeSubsidiaryId,
        },
      });
      if (tiers.length > 0) {
        await tx.productPricingTier.createMany({
          data: tiers.map((tier) => ({
            itemId: productId,
            subsidiaryId: scopeSubsidiaryId,
            minQuantity: tier.minQuantity,
            unitPrice: tier.unitPrice,
            label: tier.label?.trim() || null,
            isActive: tier.isActive ?? true,
          })),
        });
      }
      return tx.productPricingTier.findMany({
        where: { itemId: productId, subsidiaryId: scopeSubsidiaryId },
        orderBy: { minQuantity: 'asc' },
      });
    });
  }
}
