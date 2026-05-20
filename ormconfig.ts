import "reflect-metadata";
import { DataSource } from "typeorm";
import * as dotenv from "dotenv";
import { join } from "path";

dotenv.config();

export default new DataSource({
  type: "postgres",
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT ?? 5432),
  username: process.env.DB_USER,
  password: process.env.DB_PASS,
  database: process.env.DB_NAME,
  schema: process.env.DB_SCHEMA ?? "public",
  entities: [join(__dirname, "src/**/*.entity.{ts,js}").replace(/\\/g, "/")],
  migrations: [join(__dirname, "src/database/migrations/*.{ts,js}").replace(/\\/g, "/")],
  migrationsTableName: "migrations",
});
