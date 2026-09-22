import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';

const SRC = join(__dirname);

const collectTsFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return collectTsFiles(full);
    return full.endsWith('.ts') ? [full] : [];
  });

const importsOf = (file: string): string[] => {
  const source = readFileSync(file, 'utf8');
  return [...source.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
};

/**
 * Comprueba si `source` referencia `table` como una tabla real, no como una
 * mencion incidental (p.ej. la palabra "goals" dentro de un comentario o de un
 * path como "src/goals"). Cuenta como referencia real:
 *  - el nombre entre comillas, como en `@Entity('goals')` o un literal SQL
 *    `'goals'` / `"goals"`;
 *  - el nombre precedido de una palabra clave SQL (`FROM`, `INTO`, `JOIN`,
 *    `UPDATE`), como en `FROM goals` o `INSERT INTO goals`;
 *  - el nombre seguido de `.` entre comillas dobres de columna, como en
 *    `analytics_goals."totalDeposits"`.
 * Un `\b<table>\b` a secas da falso positivo con comentarios/paths que solo
 * mencionan la palabra (visto en `finance.module.ts`, que documenta "No
 * importa nada de src/goals." en un comentario).
 */
const referencesTable = (source: string, table: string): boolean => {
  const quoted = new RegExp(`['"\`]${table}['"\`]`);
  const sqlKeyword = new RegExp(
    `\\b(from|into|join|update)\\s+${table}\\b`,
    'i',
  );
  const columnRef = new RegExp(`\\b${table}\\."`);
  return (
    quoted.test(source) || sqlKeyword.test(source) || columnRef.test(source)
  );
};

describe('limites entre modulos de dominio', () => {
  it('ningun archivo de Metas importa de Finanzas', () => {
    const offenders = collectTsFiles(join(SRC, 'goals')).flatMap((file) =>
      importsOf(file)
        .filter(
          (spec) =>
            spec.startsWith('@/finance/') || spec.includes('../finance/'),
        )
        .map((spec) => `${file} -> ${spec}`),
    );
    expect(offenders).toEqual([]);
  });

  it('ningun archivo de Finanzas importa de Metas', () => {
    const offenders = collectTsFiles(join(SRC, 'finance')).flatMap((file) =>
      importsOf(file)
        .filter(
          (spec) => spec.startsWith('@/goals/') || spec.includes('../goals/'),
        )
        .map((spec) => `${file} -> ${spec}`),
    );
    expect(offenders).toEqual([]);
  });

  it('AppModule importa los dominios solo por su modulo agrupador', () => {
    const appModule = readFileSync(join(SRC, 'app.module.ts'), 'utf8');
    const domainImports = importsOf(join(SRC, 'app.module.ts')).filter(
      (spec) =>
        spec.includes('/goals/') ||
        spec.includes('/finance/') ||
        spec.includes('/core/') ||
        spec.includes('/push-notifications/'),
    );
    expect(domainImports.sort()).toEqual(
      [
        './core/core.module',
        './finance/finance.module',
        './goals/goals.module',
        './push-notifications/push-notifications.module',
      ].sort(),
    );
    // Nadie debe colar un submodulo suelto en el array de imports.
    expect(appModule).not.toContain('TransactionsModule');
    expect(appModule).not.toContain('FixedExpensesModule');
  });

  it('ningun archivo de Metas escribe en tablas de Finanzas', () => {
    const financeTables = [
      'fixed_expenses',
      'incomes',
      'month_expense_status',
      'month_income_status',
      'history_finance',
      'analytics_finance',
    ];
    const offenders = collectTsFiles(join(SRC, 'goals')).flatMap((file) => {
      const source = readFileSync(file, 'utf8');
      return financeTables
        .filter((table) => referencesTable(source, table))
        .map((table) => `${file} -> ${table}`);
    });
    expect(offenders).toEqual([]);
  });

  it('ningun archivo de Finanzas escribe en tablas de Metas', () => {
    const goalsTables = [
      'goals',
      'transactions',
      'history_goals',
      'analytics_goals',
    ];
    const offenders = collectTsFiles(join(SRC, 'finance')).flatMap((file) => {
      const source = readFileSync(file, 'utf8');
      return goalsTables
        .filter((table) => referencesTable(source, table))
        .map((table) => `${file} -> ${table}`);
    });
    expect(offenders).toEqual([]);
  });
});
