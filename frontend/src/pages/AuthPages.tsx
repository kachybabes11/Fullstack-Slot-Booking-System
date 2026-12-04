import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ApiError, postJson } from "../lib/axios";
import { useAuthStore, type AuthUser } from "../store/authStore";

interface GoogleAuthResponse {
  success: boolean;
  accessToken: string;
  expiresInSeconds: number;
  user: AuthUser;
}

export function SignInPage() {
  const user = useAuthStore((state) => state.user);
  const clearSession = useAuthStore((state) => state.clearSession);

  return (
    <main className="auth-page page-container">
      <section className="auth-card" aria-labelledby="sign-in-title">
        <span className="eyebrow">Reels by Tuzzy</span>
        <h1 id="sign-in-title">{user ? "Your account" : "Welcome back"}</h1>
        <p className="auth-card__description">
          {user
            ? `You are signed in as ${user.email}.`
            : "Sign in securely with Google to continue to your account."}
        </p>

        {user ? (
          <div className="auth-card__signed-in">
            <Link className="button button--dark" to="/packages">
              Explore packages
            </Link>
            <button className="text-link" type="button" onClick={clearSession}>
              Sign out
            </button>
          </div>
        ) : (
          <a className="google-signin-button" href="/api/auth/google">
            <img src="/assets/google-oauth-logo.png" alt="" />
            Continue with Google
          </a>
        )}

        <p className="auth-card__note">
          Your Google account is used only to authenticate your sign-in.
        </p>
      </section>
    </main>
  );
}

export function GoogleCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const started = useRef(false);
  const code = searchParams.get("code");
  const [error, setError] = useState(
    code ? "" : "The Google sign-in link is missing its authorization code.",
  );

  useEffect(() => {
    if (started.current || !code) return;
    started.current = true;

    void postJson<GoogleAuthResponse>("auth/google/exchange", { code })
      .then(({ accessToken, expiresInSeconds, user }) => {
        if (!accessToken || !user) {
          throw new Error("Google sign-in returned an incomplete response.");
        }
        useAuthStore.getState().setSession({
          accessToken,
          expiresInSeconds,
          user,
        });
        navigate("/", { replace: true });
      })
      .catch((requestError: unknown) => {
        setError(
          requestError instanceof ApiError || requestError instanceof Error
            ? requestError.message
            : "Google sign-in could not be completed. Please try again.",
        );
      });
  }, [code, navigate]);

  return (
    <main className="auth-page page-container">
      <section className="auth-card" aria-labelledby="google-callback-title">
        <span className="eyebrow">Google sign-in</span>
        <h1 id="google-callback-title">
          {error ? "Sign-in didn’t complete" : "Finishing sign-in"}
        </h1>
        <p className="auth-card__description" aria-live="polite">
          {error || "Please wait while we securely verify your account."}
        </p>
        {error && (
          <Link className="button button--dark" to="/login">
            Return to sign in
          </Link>
        )}
      </section>
    </main>
  );
}
