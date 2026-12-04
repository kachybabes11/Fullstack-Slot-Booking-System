import pg from "pg";
import dotenv from "dotenv";

dotenv.config();

const { Pool } = pg;

function parseRequiredPort(name) {
  const value = process.env[name];
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 65535) {
    throw new Error(
      `Environment variable ${name} must be a valid port number.`,
    );
  }

  return parsed;
}

const fallbackConfig =
  process.env.PG_USER &&
  process.env.PG_HOST &&
  process.env.PG_DATABASE &&
  process.env.PG_PASSWORD &&
  process.env.PG_PORT
    ? {
        user: process.env.PG_USER,
        host: process.env.PG_HOST,
        database: process.env.PG_DATABASE,
        password: process.env.PG_PASSWORD,
        port: parseRequiredPort("PG_PORT"),
        ssl:
          process.env.PG_SSL === "true" ? { rejectUnauthorized: false } : false,
      }
    : null;

const primaryConfig = process.env.DATABASE_URL
  ? {
      connectionString: process.env.DATABASE_URL,
      ssl: {
        rejectUnauthorized: process.env.PG_SSL_REJECT_UNAUTHORIZED !== "false",
      },
    }
  : null;

const primaryPool = primaryConfig ? new Pool(primaryConfig) : null;
const fallbackPool = fallbackConfig ? new Pool(fallbackConfig) : null;

let activePool = primaryPool || fallbackPool;
let activeName = primaryPool ? "primary" : fallbackPool ? "fallback" : null;

async function query(...args) {
  if (!activePool) {
    throw new Error("No database connection is configured.");
  }

  return activePool.query(...args);
}

async function connect() {
  if (!activePool) {
    throw new Error("No database connection is configured.");
  }

  return activePool.connect();
}

async function end() {
  const pools = [primaryPool, fallbackPool].filter(Boolean);

  await Promise.all(pools.map((pool) => pool.end()));
}

const db = {
  query,
  connect,
  getPool() {
    if (!activePool) {
      throw new Error("No database connection is configured.");
    }
    return activePool;
  },
  end,

  get activeName() {
    return activeName;
  },

  isUsingFallback() {
    return activeName === "fallback";
  },
};

export default db;
