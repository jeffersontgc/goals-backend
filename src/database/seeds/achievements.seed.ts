import "reflect-metadata";
import { v4 as uuidv4 } from "uuid";

import { Achievement } from "@/achievements/entities/achievement.entity";

import dataSource from "../../../ormconfig";

interface SeedRow extends Partial<Achievement> {
  code: string;
}

const CATALOG: SeedRow[] = [
  {
    code: "first_goal",
    name: "Primera meta",
    description: "Creaste tu primera meta",
    iconKey: "trophy",
    criteria: { type: "goals_created", threshold: 1 },
  },
  {
    code: "first_completed_goal",
    name: "Meta cumplida",
    description: "Completaste tu primera meta",
    iconKey: "check",
    criteria: { type: "goals_completed", threshold: 1 },
  },
  {
    code: "saver_100",
    name: "Ahorrador (100)",
    description: "Ahorraste 100",
    iconKey: "piggy",
    criteria: { type: "total_saved", threshold: 100 },
  },
  {
    code: "saver_1000",
    name: "Ahorrador (1000)",
    description: "Ahorraste 1000",
    iconKey: "piggy",
    criteria: { type: "total_saved", threshold: 1000 },
  },
  {
    code: "saver_10000",
    name: "Ahorrador (10000)",
    description: "Ahorraste 10000",
    iconKey: "piggy",
    criteria: { type: "total_saved", threshold: 10000 },
  },
  {
    code: "first_expense_paid",
    name: "Primer pago",
    description: "Marcaste tu primer gasto como pagado",
    iconKey: "wallet",
    criteria: { type: "expenses_paid", threshold: 1 },
  },
  {
    code: "first_income_received",
    name: "Primer ingreso",
    description: "Registraste tu primer ingreso recibido",
    iconKey: "coins",
    criteria: { type: "incomes_received", threshold: 1 },
  },
];

async function main(): Promise<void> {
  await dataSource.initialize();
  const repo = dataSource.getRepository(Achievement);

  for (const row of CATALOG) {
    const existing = await repo.findOne({ where: { code: row.code } });
    if (existing) {
      await repo.update({ id: existing.id }, row as never);
    } else {
      await repo.save(repo.create({ uuid: uuidv4(), ...row }));
    }
  }

  await dataSource.destroy();
  // eslint-disable-next-line no-console
  console.log(`achievements seeded (${CATALOG.length} rows)`);
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
