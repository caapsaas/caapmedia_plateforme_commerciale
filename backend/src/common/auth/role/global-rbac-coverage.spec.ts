jest.mock('otplib', () => ({
  generateSecret: jest.fn(),
  generate: jest.fn(),
  verify: jest.fn(),
  generateURI: jest.fn(),
}));

import {
  ExecutionContext,
  ForbiddenException,
  RequestMethod,
} from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Request, Response } from 'express';
import { RbacContextMiddleware } from '../rbac.middleware';
import {
  ACTIVE_ROLES_KEY,
  ALLOW_ANY_AUTH_KEY,
  IS_CUSTOMER_AUTH_KEY,
  IS_PUBLIC_KEY,
  ROLES_KEY,
} from './role.decorator';
import { RoleGuard } from './role.guard';

function collectControllerFiles(dir: string): string[] {
  const entries = readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...collectControllerFiles(full));
    } else if (entry.endsWith('.controller.ts')) {
      files.push(full);
    }
  }
  return files;
}

describe('Global Backend RBAC Policy & Middleware', () => {
  const reflector = new Reflector();
  const guard = new RoleGuard(reflector);

  it('strips spoofed identity and role headers in RbacContextMiddleware', () => {
    const middleware = new RbacContextMiddleware();
    const req = {
      headers: {
        authorization: 'Bearer valid',
        'x-user-role': 'SUPER_ADMIN',
        'x-active-role': 'SUPER_ADMIN',
        'x-subsidiary-id': 'other-branch',
        'x-is-super-admin': 'true',
      },
    } as unknown as Request;
    const next = jest.fn();

    middleware.use(req, {} as Response, next);

    expect(req.headers.authorization).toBe('Bearer valid');
    expect(req.headers['x-user-role']).toBeUndefined();
    expect(req.headers['x-active-role']).toBeUndefined();
    expect(req.headers['x-subsidiary-id']).toBeUndefined();
    expect(req.headers['x-is-super-admin']).toBeUndefined();
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('fails closed (403 Forbidden) on any undecorated controller route', () => {
    class UndecoratedController {
      unprotected() {
        return 'leak';
      }
    }
    const ctx = {
      getClass: () => UndecoratedController,
      getHandler: () => UndecoratedController.prototype.unprotected,
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'GET',
          url: '/undecorated',
          user: {
            id: 'u1',
            role: UserRole.SUPER_ADMIN,
            activeRole: UserRole.SUPER_ADMIN,
            roles: [UserRole.SUPER_ADMIN],
          },
        }),
      }),
    } as unknown as ExecutionContext;

    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('enforces explicit RBAC metadata on 100% of HTTP controller endpoints', () => {
    const srcRoot = join(__dirname, '../../..');
    const files = collectControllerFiles(srcRoot);
    expect(files.length).toBeGreaterThan(40);

    const missing: string[] = [];
    let checkedRoutes = 0;

    for (const file of files) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mod = require(file) as Record<string, unknown>;
      for (const exported of Object.values(mod)) {
        if (typeof exported !== 'function' || !exported.prototype) continue;
        const ctrlPath = reflector.get<string | undefined>(
          PATH_METADATA,
          exported,
        );
        if (ctrlPath === undefined) continue;

        for (const [methodName, descriptor] of Object.entries(
          Object.getOwnPropertyDescriptors(exported.prototype as object),
        )) {
          if (methodName === 'constructor') continue;
          const handler = descriptor.value;
          if (typeof handler !== 'function') continue;

          const httpMethod = reflector.get<RequestMethod | undefined>(
            METHOD_METADATA,
            handler,
          );
          // Also check @Sse handlers which set SSE metadata or path metadata
          const routePath = reflector.get<string | string[] | undefined>(
            PATH_METADATA,
            handler,
          );
          if (httpMethod === undefined && routePath === undefined) continue;

          checkedRoutes++;
          const targets = [handler, exported];
          const hasRoles =
            (reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, targets)
              ?.length ?? 0) > 0;
          const hasActiveRoles =
            (reflector.get<UserRole[]>(ACTIVE_ROLES_KEY, handler)?.length ??
              0) > 0;
          const isPublic = Boolean(
            reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets),
          );
          const isCustomer = Boolean(
            reflector.getAllAndOverride<boolean>(IS_CUSTOMER_AUTH_KEY, targets),
          );
          const isAuthOnly = Boolean(
            reflector.getAllAndOverride<boolean>(ALLOW_ANY_AUTH_KEY, targets),
          );

          if (
            !hasRoles &&
            !hasActiveRoles &&
            !isPublic &&
            !isCustomer &&
            !isAuthOnly
          ) {
            missing.push(`${exported.name}.${methodName} (${file})`);
          }
        }
      }
    }

    expect(checkedRoutes).toBeGreaterThan(150);
    expect(missing).toEqual([]);
  });
});
