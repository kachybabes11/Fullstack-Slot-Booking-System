import bcrypt from "bcrypt";
import crypto from "crypto";
import passport from "passport";

import {
  createUser,
  getUserByEmail,
  getUserById,
  createPasswordResetToken,
  getActivePasswordResetTokenByHash,
  markPasswordResetTokenUsed,
  updateUserPasswordById,
  createGoogleAuthCode,
  consumeGoogleAuthCode,
} from "../models/authModel.js";

import { sendEmailSafe } from "../utils/emailUtils.js";
import {
  isAdminUser,
  isConfiguredAdminEmail,
} from "../utils/adminAccess.js";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  createAccessToken,
} from "../utils/authToken.js";

const SALT_ROUNDS = 15;
const GOOGLE_AUTH_CODE_TTL_MS = 60 * 1000;

function getFrontendUrl() {
  const frontendUrl = process.env.FRONTEND_URL?.trim();
  if (!frontendUrl) {
    throw new Error("FRONTEND_URL is required for frontend links and redirects.");
  }
  return frontendUrl;
}

function authResponse(user) {
  return {
    success: true,
    accessToken: createAccessToken(user),
    tokenType: "Bearer",
    expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS,
    user: {
      id: user.id,
      email: user.email,
      isAdmin: isAdminUser(user),
    },
  };
}

export async function register(req, res, next) {
  try {
    const body = req.body || {};
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const confirmPassword =
      body.confirmPassword ||
      body["confirm-password"] ||
      body.confirmedpassword ||
      "";

    if (password !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: "Passwords do not match.",
      });
    }

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required.",
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 8 characters long.",
      });
    }

    if (isConfiguredAdminEmail(email)) {
      return res.status(403).json({
        success: false,
        message: "This email is reserved for administrator sign-in.",
      });
    }

    const existingUser = await getUserByEmail(email);

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "Email already registered.",
      });
    }

    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
    const user = await createUser(email, hashedPassword);

    return res.status(201).json({
      ...authResponse(user),
      message: "Account created successfully.",
    });
  } catch (error) {
    if (error?.code === "23505") {
      return res.status(409).json({
        success: false,
        message: "Email already registered.",
      });
    }
    next(error);
  }
}

export async function login(req, res, next) {
  try {
    const body = req.body || {};
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const user = email ? await getUserByEmail(email) : null;

    if (!user?.password || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    return res.json({
      ...authResponse(user),
      message: "Logged in successfully.",
    });
  } catch (error) {
    next(error);
  }
}

export function getCurrentUser(req, res) {
  return res.json({
    success: true,
    user: {
      id: req.user.id,
      email: req.user.email,
      isAdmin: isAdminUser(req.user),
    },
  });
}

export function logout(req, res) {
  return res.json({
    success: true,
    message: "Signed out. Discard the access token on this device.",
  });
}

export async function forgotPassword(req, res, next) {
  try {
    const email = String((req.body || {}).email || "").trim().toLowerCase();
    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Email is required.",
      });
    }

    const user = await getUserByEmail(email);
    if (!user) {
      return res.json({
        success: true,
        message: "If an account exists for this email, a reset link has been sent.",
      });
    }

    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const expiresAt = new Date(Date.now() + (Number(process.env.PASSWORD_RESET_TOKEN_MINUTES || 30) * 60 * 1000));

    await createPasswordResetToken(user.id, tokenHash, expiresAt);

    const resetUrl = new URL("/reset-password", getFrontendUrl());
    resetUrl.searchParams.set("token", rawToken);
    const resetUrlString = resetUrl.toString();
    await sendEmailSafe({
      to: user.email,
      subject: "Reset your password",
      html: `<p>Hello,</p><p>Use the link below to reset your password:</p><p><a href="${resetUrlString}">${resetUrlString}</a></p>`,
      text: `Use this link to reset your password: ${resetUrlString}`,
    });

    return res.json({
      success: true,
      message: "If an account exists for this email, a reset link has been sent.",
    });
  } catch (error) {
    next(error);
  }
}

export async function resetPassword(req, res, next) {
  try {
    const body = req.body || {};
    const token = String(body.token || req.query.token || "").trim();
    const password = String(body.password || "");
    const confirmPassword = String(body.confirmPassword || body["confirm-password"] || "");

    if (!token) {
      return res.status(400).json({
        success: false,
        message: "Password reset token is missing.",
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 8 characters long.",
      });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: "Passwords do not match.",
      });
    }

    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const tokenRecord = await getActivePasswordResetTokenByHash(tokenHash);

    if (!tokenRecord) {
      return res.status(400).json({
        success: false,
        message: "This reset token is invalid or has expired.",
      });
    }

    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
    await updateUserPasswordById(tokenRecord.user_id, hashedPassword);
    await markPasswordResetTokenUsed(tokenRecord.id);

    return res.json({
      success: true,
      message: "Password reset successfully.",
    });
  } catch (error) {
    next(error);
  }
}

export function googleAuth(req, res, next) {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    return res.status(503).json({
      success: false,
      message: "Google authentication is not configured.",
    });
  }

  return passport.authenticate("google", {
    scope: ["profile", "email"],
    session: false,
  })(req, res, next);
}

export function googleCallback(req, res, next) {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    return res.status(503).json({
      success: false,
      message: "Google authentication is not configured.",
    });
  }

  return passport.authenticate("google", { session: false }, async (error, user) => {
    if (error) {
      return next(error);
    }

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Google authentication failed.",
      });
    }

    try {
      const code = crypto.randomBytes(32).toString("base64url");
      const codeHash = crypto.createHash("sha256").update(code).digest("hex");
      const expiresAt = new Date(Date.now() + GOOGLE_AUTH_CODE_TTL_MS);
      await createGoogleAuthCode(user.id, codeHash, expiresAt);

      const callbackUrl = new URL(
        "/auth/google/callback",
        getFrontendUrl(),
      );
      callbackUrl.searchParams.set("code", code);

      return res.redirect(callbackUrl.toString());
    } catch (callbackError) {
      return next(callbackError);
    }
  })(req, res, next);
}

export async function exchangeGoogleAuthCode(req, res, next) {
  try {
    const code = String((req.body || {}).code || "").trim();
    if (!code) {
      return res.status(400).json({
        success: false,
        message: "Google authentication code is required.",
      });
    }

    const codeHash = crypto.createHash("sha256").update(code).digest("hex");
    const codeRecord = await consumeGoogleAuthCode(codeHash);
    const user = codeRecord ? await getUserById(codeRecord.user_id) : null;

    if (!user) {
      return res.status(400).json({
        success: false,
        message: "Google authentication code is invalid or expired.",
      });
    }

    return res.json({
      ...authResponse(user),
      message: "Signed in with Google successfully.",
    });
  } catch (error) {
    next(error);
  }
}