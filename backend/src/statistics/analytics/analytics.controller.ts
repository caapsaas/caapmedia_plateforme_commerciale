import {
  Controller,
  Get,
  Query,
  UseGuards,
  Req,
} from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import { RoleCockpitService } from './role-cockpit.service';
import { PeriodFilterDto } from './dto/period-filter.dto';
import { JwtAuthGuard } from 'src/common/auth/jwt/jwt.guard';
import { RoleGuard } from 'src/common/auth/role/role.guard';
import {
  AuthenticatedOnly,
  Roles,
} from 'src/common/auth/role/role.decorator';
import { UserRole } from '@prisma/client';

@Controller('analytics')
@UseGuards(JwtAuthGuard, RoleGuard)
export class AnalyticsController {
  constructor(
    private readonly analyticsService: AnalyticsService,
    private readonly cockpitService: RoleCockpitService,
  ) {}

  /**
   * Cockpit décisionnel adaptatif par rôle (Chapitre 7).
   * GET /analytics/cockpit?subsidiaryId=xxx
   */
  @Get('cockpit')
  @AuthenticatedOnly()
  getRoleCockpit(
    @Req() req: any,
    @Query('subsidiaryId') subsidiaryId?: string,
  ) {
    return this.cockpitService.getCockpit(req.user, subsidiaryId);
  }

  /**
   * Indicateurs RACI transverses (Direction & Chefs de projet).
   * GET /analytics/raci-metrics?subsidiaryId=xxx
   */
  @Get('raci-metrics')
  @Roles(
    UserRole.ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.PRODUCTION_DIRECTOR,
    UserRole.HR_MANAGER,
    UserRole.SUPER_ADMIN,
  )
  getRaciMetrics(
    @Req() req: any,
    @Query('subsidiaryId') subsidiaryId?: string,
  ) {
    return this.cockpitService.getRaciMetrics(req.user, subsidiaryId);
  }

  /**
   * Methode pour récupérer les statistiques du tableau de bord.
   * Exemple d'url: /analytics/dashboard?period=THIS_MONTH&subsidiaryId=xxx (drill-down super-admin)
   */
  @Get('dashboard')
  // COMMERCIAL n'a accès qu'à l'analyse des ventes (voir endpoint 'sales'
  // ci-dessous) — le tableau de bord complet inclut les onglets trésorerie
  // (banque/coffre/caisse), hors périmètre de ce rôle. Même restriction que
  // gmo (getNavItems::COMMERCIAL n'expose que sales-analytics).
  @Roles(UserRole.ADMIN, UserRole.FINANCIAL_DIRECTOR, UserRole.SUPER_ADMIN)
  getDashboardStats(
    @Req() req: any,
    @Query() periodFilterDto: PeriodFilterDto,
    @Query('subsidiaryId') subsidiaryId?: string,
  ) {
    return this.analyticsService.getDashboardStats(
      req.user,
      periodFilterDto,
      subsidiaryId,
    );
  }

  /**
   * Methode pour récupérer l'analyse des ventes.
   * Exemple d'url: /analytics/sales?period=THIS_MONTH&subsidiaryId=xxx (drill-down super-admin)
   */
  @Get('sales')
  @Roles(
    UserRole.ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.COMMERCIAL,
    UserRole.SUPER_ADMIN,
  )
  getSalesAnalysis(
    @Req() req: any,
    @Query() periodFilterDto: PeriodFilterDto,
    @Query('subsidiaryId') subsidiaryId?: string,
  ) {
    return this.analyticsService.getSalesAnalysis(
      req.user,
      periodFilterDto,
      subsidiaryId,
    );
  }

  /**
   * Methode pour récupérer l'analyse des achats.
   * Exemple d'url: /analytics/purchases?period=THIS_MONTH&subsidiaryId=xxx (drill-down super-admin)
   */
  @Get('purchases')
  @Roles(
    UserRole.ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.COMMERCIAL,
    UserRole.PURCHASING_MANAGER,
    UserRole.SUPER_ADMIN,
  )
  getPurchaseAnalysis(
    @Req() req: any,
    @Query() periodFilterDto: PeriodFilterDto,
    @Query('subsidiaryId') subsidiaryId?: string,
  ) {
    return this.analyticsService.getPurchaseAnalysis(
      req.user,
      periodFilterDto,
      subsidiaryId,
    );
  }
}
