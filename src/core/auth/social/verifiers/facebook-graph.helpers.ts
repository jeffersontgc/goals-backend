/** Respuesta de `GET /debug_token` que usamos. */
export interface FacebookDebugToken {
  isValid: boolean;
  appId: string | undefined;
  userId: string | undefined;
}

/** Respuesta de `GET /me?fields=id,email,first_name,last_name`. */
export interface FacebookMe {
  id: string | undefined;
  email: string | undefined;
  firstName: string | undefined;
  lastName: string | undefined;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const readString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined;

export const parseDebugToken = (body: unknown): FacebookDebugToken => {
  const data = isRecord(body) && isRecord(body.data) ? body.data : {};
  return {
    isValid: data.is_valid === true,
    appId: readString(data.app_id),
    userId: readString(data.user_id),
  };
};

export const parseMe = (body: unknown): FacebookMe => {
  const me = isRecord(body) ? body : {};
  return {
    id: readString(me.id),
    email: readString(me.email),
    firstName: readString(me.first_name),
    lastName: readString(me.last_name),
  };
};

/** Un JWT compacto tiene tres segmentos; un access token de Facebook, uno. */
export const isCompactJwt = (token: string): boolean =>
  token.split('.').length === 3;
