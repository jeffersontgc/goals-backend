import { registerEnumType } from '@nestjs/graphql';

export enum AuthProvider {
  GOOGLE = 'GOOGLE',
  APPLE = 'APPLE',
  MICROSOFT = 'MICROSOFT',
  FACEBOOK = 'FACEBOOK',
}
registerEnumType(AuthProvider, { name: 'AuthProvider' });
