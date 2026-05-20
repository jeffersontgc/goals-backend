declare module "graphql-depth-limit" {
  import { ValidationRule } from "graphql";

  function depthLimit(
    maxDepth: number,
    options?: { ignore?: string | RegExp | ((fieldName: string) => boolean) },
    callback?: (queryDepths: Record<string, number>) => void,
  ): ValidationRule;

  export = depthLimit;
}
