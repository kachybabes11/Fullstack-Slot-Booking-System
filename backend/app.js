import express from "express";
import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

import passport from "./lib/passport.js";
import cors from "./middleware/cors.js";
import authRoutes from "./routes/authRoutes.js";
import packageRoutes from "./routes/packageRoutes.js";
import bookingRoutes from "./routes/bookingRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import paymentRoutes from "./routes/paymentRoutes.js";
import { paystackWebhookController } from "./controllers/paymentController.js";
import {
  appErrorHandler,
  notFoundHandler,
} from "./middleware/errorHandling.js";

const app = express();
const frontendDist = fileURLToPath(new URL("../frontend/dist/", import.meta.url));

if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

app.use(cors);
app.use(passport.initialize());

app.post(
  "/api/payments/webhook",
  express.raw({ type: "application/json" }),
  (req, res, next) => {
    if (!Buffer.isBuffer(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Invalid JSON.",
      });
    }

    req.rawBody = req.body;

    try {
      req.body = JSON.parse(req.body.toString("utf8"));
    } catch {
      return res.status(400).json({
        success: false,
        message: "Invalid JSON.",
      });
    }

    return next();
  },
  paystackWebhookController,
);

app.use(express.json({ limit: "1mb" }));

app.use("/api/auth", authRoutes);
app.use("/api/packages", packageRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/payments", paymentRoutes);

app.get("/health", (req, res) => {
  res.json({
    success: true,
    message: "Reels By Tuzzy API is healthy.",
  });
});

if (process.env.NODE_ENV === "production") {
  app.use(express.static(frontendDist));
  app.use((req, res, next) => {
    if (
      req.method !== "GET" ||
      req.path === "/api" ||
      req.path.startsWith("/api/") ||
      req.path === "/health"
    ) {
      return next();
    }

    return res.sendFile(path.join(frontendDist, "index.html"), (error) => {
      if (error) next(error);
    });
  });
}

app.use(notFoundHandler);
app.use(appErrorHandler);

export default app;
