import { ExecutionContext, Injectable, Optional } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_CUSTOMER_AUTH_KEY, IS_PUBLIC_KEY } from '../role/role.decorator';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(@Optional() private readonly reflector?: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const targets = [context.getHandler(), context.getClass()];
    const isPublic = this.reflector?.getAllAndOverride<boolean>(
      IS_PUBLIC_KEY,
      targets,
    );
    if (isPublic) return true;

    const isCustomerAuth = this.reflector?.getAllAndOverride<boolean>(
      IS_CUSTOMER_AUTH_KEY,
      targets,
    );
    if (isCustomerAuth) return true;

    return super.canActivate(context);
  }
}
