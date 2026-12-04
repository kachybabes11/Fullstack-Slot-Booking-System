import { getUserById } from "../models/authModel.js";
import { isAdminUser } from "../utils/adminAccess.js";
import { verifyAccessToken } from "../utils/authToken.js";

export function ensureAuthenticated(req, res, next) {
  const authorization = req.get("authorization") || "";
  const match = authorization.match(/^Bearer ([^\s]+)$/i);

  if (!match) {
    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
  }

  let payload;
  try {
    payload = verifyAccessToken(match[1]);
  } catch {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired access token.",
    });
  }

  if (!payload || typeof payload === "string" || !/^[1-9]\d*$/.test(payload.sub)) {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired access token.",
    });
  }

  return getUserById(payload.sub)
    .then((user) => {
      if (!user) {
        return res.status(401).json({
          success: false,
          message: "Invalid or expired access token.",
        });
      }

      req.user = user;
      return next();
    })
    .catch(next);
}

export function ensureAdmin(req, res, next) {
  if (isAdminUser(req.user)) {
    return next();
  }

  return res.status(403).json({
    success: false,
    message: "Admin access is required.",
  });
}
