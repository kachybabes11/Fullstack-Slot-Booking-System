import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth2";
import { createHash, randomBytes } from "node:crypto";

import { findOrCreateGoogleUser } from "../services/userService.js";
import {
  consumeGoogleOAuthState,
  storeGoogleOAuthState,
} from "../models/authModel.js";

const googleEnabled = Boolean(
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
);

function hashState(state) {
  return createHash("sha256").update(state).digest("hex");
}

const googleStateStore = {
  store(req, callback) {
    const state = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    storeGoogleOAuthState(hashState(state), expiresAt)
      .then(() => callback(null, state))
      .catch(callback);
  },
  verify(req, state, callback) {
    if (typeof state !== "string" || state.length === 0) {
      return callback(null, false, { message: "Invalid OAuth state." });
    }

    consumeGoogleOAuthState(hashState(state))
      .then((valid) =>
        callback(
          null,
          valid,
          valid ? undefined : { message: "Invalid OAuth state." },
        ),
      )
      .catch(callback);
  },
};

/*
|--------------------------------------------------------------------------
| Google Strategy
|--------------------------------------------------------------------------
*/

if (googleEnabled) {
  const googleCallbackUrl = String(
    process.env.GOOGLE_CALLBACK_URL || "",
  ).trim();

  if (!googleCallbackUrl) {
    throw new Error(
      "GOOGLE_CALLBACK_URL is required when Google OAuth is enabled.",
    );
  }

  passport.use(
    new GoogleStrategy(
      {
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL: googleCallbackUrl,
        userProfileURL: "https://www.googleapis.com/oauth2/v3/userinfo",
        state: true,
        store: googleStateStore,
      },

      async (accessToken, refreshToken, profile, done) => {
        try {
          const email = profile.email || profile.emails?.[0]?.value;

          if (!email) {
            return done(new Error("Google account did not provide an email."));
          }

          const user = await findOrCreateGoogleUser(email, profile.id);

          return done(null, user);
        } catch (error) {
          return done(error);
        }
      },
    ),
  );
}

export default passport;
