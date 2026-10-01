import { Field, ObjectType } from '@nestjs/graphql';

/** Versiones vigentes frente a las ultimas que acepto el usuario. */
@ObjectType()
export class LegalStatus {
  @Field()
  termsVersion!: string;

  @Field()
  privacyVersion!: string;

  /** Ultima version de los terminos aceptada; null si nunca acepto. */
  @Field(() => String, { nullable: true })
  acceptedTermsVersion!: string | null;

  @Field(() => String, { nullable: true })
  acceptedPrivacyVersion!: string | null;

  /** true si alguna version aceptada no es la vigente. */
  @Field()
  needsReconsent!: boolean;
}
