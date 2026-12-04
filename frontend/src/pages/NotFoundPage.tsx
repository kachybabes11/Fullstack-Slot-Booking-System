import { Link } from "react-router-dom";

interface NotFoundPageProps {
  title?: string;
  message?: string;
}

export default function NotFoundPage({
  title = "Page not found",
  message = "The page you requested could not be found.",
}: NotFoundPageProps) {
  return (
    <main className="page-container page-section">
      <section className="state-card not-found-card">
        <span className="eyebrow">404</span>
        <h1>{title}</h1>
        <p>{message}</p>
        <Link className="button button--dark" to="/">
          Return home
        </Link>
      </section>
    </main>
  );
}
