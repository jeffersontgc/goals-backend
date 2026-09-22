import {
  CallHandler,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import { Observable } from 'rxjs';
import { DataSource, EntityTarget } from 'typeorm';

import { User } from '@/core/users/entities/user.entity';

/**
 * Verifies that the entity identified by `args.uuid` belongs to the
 * authenticated user (entity.userId === currentUser.id). Use on
 * per-entity mutations that take a uuid argument.
 */
@Injectable()
export class OwnershipInterceptor<
  T extends { userId: number; uuid: string },
> implements NestInterceptor {
  constructor(
    private readonly dataSource: DataSource,
    private readonly target: EntityTarget<T>,
  ) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const ctx = GqlExecutionContext.create(context);
    const args = ctx.getArgs<{ uuid?: string }>();
    const user = ctx.getContext().req.user as User | undefined;
    if (!user) throw new ForbiddenException();

    if (args.uuid) {
      const repo = this.dataSource.getRepository(this.target);
      const entity = await repo.findOne({
        where: { uuid: args.uuid } as never,
      });
      if (!entity) throw new ForbiddenException();
      if (entity.userId !== user.id) throw new ForbiddenException();
    }

    return next.handle();
  }
}
