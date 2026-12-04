import { useEffect, useState } from "react";
import { Menu, UserRound, X } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuthStore } from "../store/authStore";
import "./Header.css";

const navigationLinks = [
  { label: "Home", href: "/" },
  { label: "Packages", href: "/packages" },
  { label: "Contact", href: "/contact" },
  { label: "Privacy policy", href: "/privacy-policy" },
];

export default function Header() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const user = useAuthStore((state) => state.user);
  const showAdminLink = user?.isAdmin === true || import.meta.env.DEV;

  useEffect(() => {
    if (!isMenuOpen) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsMenuOpen(false);
    };
    const closeOnDesktop = () => {
      if (window.matchMedia("(min-width: 981px)").matches) {
        setIsMenuOpen(false);
      }
    };
    const previousOverflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", closeOnDesktop);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", closeOnDesktop);
    };
  }, [isMenuOpen]);

  const closeMenu = () => setIsMenuOpen(false);

  return (
    <header className="site-header">
      <div className="site-header__ribbon">
        <span>Tuzzy Media Concepts</span>
      </div>

      <div className="site-header__bar">
        <Link className="site-header__brand" to="/" aria-label="Reels by Tuzzy home">
          <img src="/assets/brand_logo.PNG" alt="Reels by Tuzzy" />
        </Link>

        <nav
          className={`site-header__navigation${isMenuOpen ? " is-open" : ""}`}
          id="primary-navigation"
          aria-label="Main navigation"
        >
          {navigationLinks.map(({ label, href }) => (
            <Link key={href} to={href} onClick={closeMenu}>
              {label}
            </Link>
          ))}
          {showAdminLink && (
            <Link to="/admin" onClick={closeMenu}>
              Admin
            </Link>
          )}
        </nav>

        <div className="site-header__actions">
          <Link
            className="site-header__account"
            to="/login"
            aria-label="Sign in with Google"
            title="Sign in"
            onClick={closeMenu}
          >
            <UserRound aria-hidden="true" size={20} />
          </Link>
          <button
            className="site-header__menu-toggle"
            type="button"
            aria-label={isMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-controls="primary-navigation"
            aria-expanded={isMenuOpen}
            onClick={() => setIsMenuOpen((open) => !open)}
          >
            {isMenuOpen ? (
              <X aria-hidden="true" size={22} />
            ) : (
              <Menu aria-hidden="true" size={22} />
            )}
          </button>
        </div>
      </div>

      {isMenuOpen && (
        <button
          className="site-header__backdrop"
          type="button"
          aria-label="Close navigation menu"
          onClick={closeMenu}
        />
      )}
    </header>
  );
}
