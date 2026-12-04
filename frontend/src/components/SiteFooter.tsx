import { Link } from "react-router-dom";

const socialLinks = [
  {
    label: "WhatsApp",
    href: "https://wa.me/2347059975472",
    image: "/assets/whatsapp-logo.avif",
  },
  {
    label: "Instagram",
    href: "https://instagram.com/reelsbytuzzy",
    image: "/assets/instagram_logo.jpg",
  },
  {
    label: "TikTok",
    href: "https://tiktok.com/@reelsbytuzzy",
    image: "/assets/tik-tok-logo_578229-290.avif",
  },
  {
    label: "Facebook",
    href: "https://www.facebook.com/share/199FvqFAQV/?mibextid=wwXIfr",
    image: "/assets/Logo_de_Facebook.png",
  },
  {
    label: "Email",
    href: "mailto:reelsbytuzzy@gmail.com",
    image: "/assets/gmail_logo.webp",
  },
];

export default function SiteFooter() {
  return (
    <>
      <footer className="site-footer">
        <div className="page-container site-footer__main">
          <section className="site-footer__connect">
            <Link className="site-footer__wordmark" to="/" aria-label="Reels by Tuzzy home">
              Reels by Tuzzy
            </Link>
            <p>Thoughtful films for the moments you want to keep.</p>
            <h2>Connect with us</h2>
            <div className="site-footer__socials">
              {socialLinks.map(({ label, href, image }) => (
                <a
                  href={href}
                  key={label}
                  aria-label={label}
                  target={href.startsWith("http") ? "_blank" : undefined}
                  rel={href.startsWith("http") ? "noreferrer" : undefined}
                >
                  <img src={image} alt="" loading="lazy" />
                </a>
              ))}
            </div>
          </section>

          <div className="site-footer__links">
            <div>
              <span>Company</span>
              <Link to="/privacy-policy">Privacy policy</Link>
              <Link to="/bookings">Book a session</Link>
              <Link to="/contact">Contact</Link>
            </div>
            <div>
              <span>Explore</span>
              <Link to="/">Home</Link>
              <Link to="/packages">Packages</Link>
              <a href="https://instagram.com/reelsbytuzzy" target="_blank" rel="noreferrer">
                Our work
              </a>
            </div>
          </div>
        </div>

        <div className="page-container site-footer__bottom">
          <span>
            Copyright {new Date().getFullYear()} Reels by Tuzzy. All rights reserved.
          </span>
          <a href="mailto:kachigirl54@gmail.com">Designed by KB Technologies</a>
        </div>
      </footer>

      <a
        className="floating-whatsapp"
        href="https://wa.me/2347059975472"
        target="_blank"
        rel="noreferrer"
        aria-label="Chat with Reels by Tuzzy on WhatsApp"
      >
        <img src="/assets/whatsapp-logo.avif" alt="" />
      </a>
    </>
  );
}
