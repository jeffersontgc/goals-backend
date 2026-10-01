import { UsersConfig } from './entities/users-config.entity';

type BrandColorDefaults = Pick<
  UsersConfig,
  'accentColor' | 'sidebarColor' | 'buttonColor' | 'backgroundColor'
>;

/**
 * Colores de marca con los que nace la configuracion de un usuario nuevo: los
 * del sistema de diseno de GoalsPay. Tienen que coincidir con los
 * `DEFAULT_*_COLOR` de `app/src/utils/colors.ts` y con el preset "classic" de la
 * app, que los compara como texto (por eso en minusculas).
 *
 * Se aplican en el servicio y no en el `default` de la columna a proposito:
 * cambiar el default del decorador sin migracion desincronizaria la entidad del
 * esquema (el proximo `migration:generate` lo arrastraria). Los usuarios que ya
 * existen conservan sus colores; el default de la columna solo actua si alguien
 * inserta sin pasar por `createDefault`.
 */
export const DEFAULT_BRAND_COLORS: Readonly<BrandColorDefaults> = {
  accentColor: '#3452e0',
  sidebarColor: '#111827',
  buttonColor: '#3452e0',
  backgroundColor: '#f6f8fb',
};
