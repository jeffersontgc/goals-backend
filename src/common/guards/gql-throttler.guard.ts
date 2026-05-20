import { ExecutionContext, Injectable } from "@nestjs/common";
import { GqlExecutionContext } from "@nestjs/graphql";
import { ThrottlerGuard } from "@nestjs/throttler";

@Injectable()
export class GqlThrottlerGuard extends ThrottlerGuard {
  getRequestResponse(context: ExecutionContext) {
    if (context.getType<"graphql">() === "graphql") {
      const gqlCtx = GqlExecutionContext.create(context);
      const { req, res } = gqlCtx.getContext<{ req: any; res: any }>();
      return { req, res };
    }
    return super.getRequestResponse(context);
  }
}
