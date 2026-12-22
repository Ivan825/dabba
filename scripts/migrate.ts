/** Apply SQL migrations from ./drizzle. Runs before every production build. */
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, pool } from "../src/db";

migrate(db, { migrationsFolder: "./drizzle" })
  .then(() => console.log("Migrations applied."))
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
