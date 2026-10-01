import { Field, ObjectType } from '@nestjs/graphql';

/** Versiones vigentes de los documentos legales. */
@ObjectType()
export class LegalVersions {
  @Field()
  termsVersion!: string;

  @Field()
  privacyVersion!: string;
}
