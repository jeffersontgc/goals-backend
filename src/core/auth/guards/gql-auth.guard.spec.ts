import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { GqlAuthGuard } from './gql-auth.guard';

describe('GqlAuthGuard', () => {
  const reflector = { getAllAndOverride: jest.fn() } as unknown as Reflector;

  const makeCtx = (req: any): ExecutionContext =>
    ({
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({ getRequest: () => req }),
      getType: () => 'graphql',
      getArgs: () => [null, null, { req }, null],
      getArgByIndex: () => null,
    }) as any;

  beforeEach(() => jest.clearAllMocks());

  it('allows requests when @Public() is set', async () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(true);
    const guard = new GqlAuthGuard(reflector);
    expect(await guard.canActivate(makeCtx({}))).toBe(true);
  });

  it('delegates to super for non-public routes (which throws without a token)', async () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(false);
    const guard = new GqlAuthGuard(reflector);
    await expect(
      guard.canActivate(makeCtx({ headers: {} })),
    ).rejects.toBeTruthy();
  });
});
