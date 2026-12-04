import dns from "node:dns"
import db from "../config/db.js";
import { connectMongo, disconnectMongo } from "../config/mongo.js";
import { ensureDatabase } from "../database/dbSetup.js";
import { upsertPackages } from "../models/packageModel.js";

dns.setServers(["8.8.8.8", "1.1.1.1"]);

import packages from "./packages.js";
import hourlyPackages from "./hourlyPackages.js";
import corporatePackages from "./corporatePackages.js";
import bookingRules from "./bookingRules.js";
import { safeErrorDetails } from "../utils/safeErrorDetails.js";

async function seed() {
  try {
    console.log("Starting database seed...");
    await connectMongo();
    await ensureDatabase();

    await upsertPackages([
      ...packages,
      ...hourlyPackages,
      ...corporatePackages,
    ]);

    for (const rule of bookingRules) {
      await db.query(
        `INSERT INTO booking_rules (title, body)
         VALUES ($1, $2)
         ON CONFLICT (title)
         DO UPDATE SET body = EXCLUDED.body`,
        [rule.title, rule.body],
      );
    }

    console.log("Database seed completed successfully.");
  } catch (error) {
    console.error("Database seed failed.", safeErrorDetails(error));
    process.exitCode = 1;
  } finally {
    const cleanupResults = await Promise.allSettled([
      db.end(),
      disconnectMongo(),
    ]);

    for (const result of cleanupResults) {
      if (result.status === "rejected") {
        console.error("Database cleanup failed.", safeErrorDetails(result.reason));
        process.exitCode = 1;
      }
    }
  }
}

seed();
