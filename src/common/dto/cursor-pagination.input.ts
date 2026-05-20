import { InputType, Field, Int, ObjectType } from "@nestjs/graphql";
import { IsInt, IsOptional, Max, Min, IsString } from "class-validator";

@InputType()
export class CursorPaginationInput {
  @Field(() => Int, { defaultValue: 20 })
  @IsInt()
  @Min(1)
  @Max(100)
  first: number = 20;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  after?: string;
}

@ObjectType()
export class PageInfo {
  @Field()
  hasNextPage!: boolean;

  @Field({ nullable: true })
  endCursor?: string;
}

export const encodeCursor = (occurredAt: Date, id: string): string =>
  Buffer.from(`${occurredAt.toISOString()}|${id}`).toString("base64");

export const decodeCursor = (cursor: string): { occurredAt: Date; id: string } => {
  const decoded = Buffer.from(cursor, "base64").toString("utf-8");
  const sepIndex = decoded.indexOf("|");
  if (sepIndex === -1) {
    throw new Error(`Invalid cursor: missing separator`);
  }
  const iso = decoded.slice(0, sepIndex);
  const id = decoded.slice(sepIndex + 1);
  const occurredAt = new Date(iso);
  if (Number.isNaN(occurredAt.getTime()) || !id) {
    throw new Error(`Invalid cursor: malformed payload`);
  }
  return { occurredAt, id };
};
