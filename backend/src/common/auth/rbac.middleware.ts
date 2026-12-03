import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const SPOOFABLE_IDENTITY_HEADERS = [
  'x-user-role',
  'x-active-role',
  'x-user-roles',
  'x-subsidiary-id',
  'x-is-super-admin',
  'x-authenticated-user',
];

/**
 * Middleware HTTP de défense en profondeur RBAC :
 * - Supprime tout en-tête d'identité/rôle éventuellement forgé par le client ;
 * - Garantit que l'identité et le rôle actif viennent exclusivement du JWT signé.
 */
@Injectable()
export class RbacContextMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction) {
    for (const header of SPOOFABLE_IDENTITY_HEADERS) {
      if (header in req.headers) {
        delete req.headers[header];
      }
    }
    next();
  }
}
