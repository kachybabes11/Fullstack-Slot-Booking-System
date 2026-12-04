const configuredOrigins = [
  process.env.FRONTEND_URL,
  ...(process.env.CORS_ORIGINS || "").split(","),
  ...(process.env.NODE_ENV === "production"
    ? []
    : ["http://localhost:5173", "http://127.0.0.1:5173"]),
]
  .map((origin) => String(origin || "").trim())
  .filter(Boolean)
  .flatMap((origin) => {
    try {
      return [new URL(origin).origin];
    } catch {
      console.warn(`[CORS] Ignoring invalid configured origin: ${origin}`);
      return [];
    }
  });

const allowedOrigins = new Set(configuredOrigins);

export default function cors(req, res, next) {
  const origin = req.get("Origin");

  if (origin && allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.vary("Origin");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
  }

  if (req.method === "OPTIONS") {
    return res.sendStatus(origin && !allowedOrigins.has(origin) ? 403 : 204);
  }

  return next();
}
