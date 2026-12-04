import jwt from "jsonwebtoken";

const JWT_ISSUER = "reelsbytuzzy-api";
const JWT_AUDIENCE = "reelsbytuzzy-client";
export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;

function getJwtSecret() {
  const secret = String(process.env.JWT_SECRET || "").trim();

  if (Buffer.byteLength(secret, "utf8") < 32) {
    throw new Error("JWT_SECRET must be set to at least 32 characters.");
  }

  return secret;
}

export function assertJwtConfig() {
  getJwtSecret();
}

export function createAccessToken(user) {
  return jwt.sign(
    { sub: String(user.id) },
    getJwtSecret(),
    {
      algorithm: "HS256",
      audience: JWT_AUDIENCE,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      issuer: JWT_ISSUER,
    },
  );
}

export function verifyAccessToken(token) {
  return jwt.verify(token, getJwtSecret(), {
    algorithms: ["HS256"],
    audience: JWT_AUDIENCE,
    issuer: JWT_ISSUER,
  });
}
