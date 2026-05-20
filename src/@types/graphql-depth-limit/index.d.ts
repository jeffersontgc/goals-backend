import { ValidationContext, ValidationRule } from "graphql";

declare function depthLimit(
  maxDepth: number,
  options?: { ignore?: string | RegExp | ((fieldName: string) => boolean) },
  callback?: (queryDepths: Record<string, number>) => void,
): ValidationRule;

export = depthLimit;
