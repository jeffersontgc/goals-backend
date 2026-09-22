import { Field, ID, ObjectType } from '@nestjs/graphql';

@ObjectType()
export class SuccessResponse {
  @Field(() => String)
  status!: string;

  @Field(() => String, { nullable: true })
  message?: string | null;

  @Field(() => ID, { nullable: true })
  uuid?: string | null;
}

export const ok = (uuid?: string, message?: string): SuccessResponse => ({
  status: 'ok',
  uuid: uuid ?? null,
  message: message ?? null,
});

export const noop = (message?: string): SuccessResponse => ({
  status: 'noop',
  uuid: null,
  message: message ?? null,
});
