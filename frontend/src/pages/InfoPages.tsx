import { ArrowUpRight, Clock3, Mail, MessageCircle } from "lucide-react";
import { FaTiktok, FaInstagram } from "react-icons/fa";
import { Link } from "react-router-dom";

const contactOptions = [
  {
    label: "Email",
    value: "reelsbytuzzy@gmail.com",
    detail: "Send us a note",
    href: "mailto:reelsbytuzzy@gmail.com",
    icon: Mail,
  },
  {
    label: "WhatsApp",
    value: "+234 705 997 5472",
    detail: "Start a conversation",
    href: "https://wa.me/2347059975472",
    icon: MessageCircle,
  },
];

export function ContactPage() {
  return (
    <main className="page-container page-section">
      <section className="page-intro">
        <span className="eyebrow">Let&apos;s talk</span>
        <h1>We&apos;d love to hear what you&apos;re planning.</h1>
        <p>
          Tell us what you have in mind. We&apos;re happy to help you find the
          right coverage for your moment.
        </p>
      </section>
      <div className="contact-layout">
        <article className="contact-hours">
          <Clock3 aria-hidden="true" size={22} />
          <div>
            <span>Studio hours</span>
            <strong>Monday – Saturday</strong>
            <p>9:00 AM – 6:00 PM WAT</p>
          </div>
        </article>
        <div className="contact-options">
          {contactOptions.map(({ label, value, detail, href, icon: Icon }) => (
            <a
              className="contact-card"
              href={href}
              key={label}
              target={href.startsWith("http") ? "_blank" : undefined}
              rel={href.startsWith("http") ? "noreferrer" : undefined}
            >
              <span className="contact-card__icon">
                <Icon aria-hidden="true" size={20} />
              </span>
              <span>
                <small>{label}</small>
                <strong>{value}</strong>
                <span className="contact-card__detail">{detail}</span>
              </span>
              <ArrowUpRight aria-hidden="true" size={18} />
            </a>
          ))}
          <a
            className="contact-card"
            href="https://instagram.com/reelsbytuzzy"
            target="_blank"
            rel="noreferrer"
          >
            <span className="contact-card__icon contact-card__icon--wordmark">
              <FaInstagram aria-hidden="true" size={20} />
            </span>
            <span>
              <small>Instagram</small>
              <strong>@reelsbytuzzy</strong>
              <span className="contact-card__detail">See our recent work</span>
            </span>
            <ArrowUpRight aria-hidden="true" size={18} />
          </a>
          <a
            className="contact-card"
            href="https://tiktok.com/@reelsbytuzzy"
            target="_blank"
            rel="noreferrer"
          >
            <span className="contact-card__icon">
              <FaTiktok aria-hidden="true" size={20} />
            </span>
            <span>
              <small>TikTok</small>
              <strong>@reelsbytuzzy</strong>
              <span className="contact-card__detail">See our latest videos</span>
            </span>
            <ArrowUpRight aria-hidden="true" size={18} />
          </a>
        </div>
      </div>
      <div className="contact-cta">
        <p>Already have a date in mind?</p>
        <Link className="button button--dark" to="/bookings">
          Start a booking <ArrowUpRight aria-hidden="true" size={16} />
        </Link>
      </div>
    </main>
  );
}

const privacySections = [
  {
    title: "Information we collect",
    text: "We collect your name, email address, phone number, event details, and payment confirmation so we can process and deliver your booking.",
  },
  {
    title: "How we use it",
    text: "Your details are used to reserve availability, complete payments, send receipts, and contact you about your booking.",
  },
  {
    title: "Data sharing",
    text: "We only share information with trusted payment and communication providers required to run the booking service. We do not sell your personal information.",
  },
];

export function PrivacyPage() {
  return (
    <main className="page-container page-section">
      <section className="page-intro">
        <span className="eyebrow">Privacy policy</span>
        <h1>Your information stays yours.</h1>
        <p>
          We use your details only to manage bookings, confirm payments, and
          send service updates.
        </p>
      </section>
      <div className="privacy-grid">
        {privacySections.map(({ title, text }, index) => (
          <article className="privacy-card" key={title}>
            <span>0{index + 1}</span>
            <h2>{title}</h2>
            <p>{text}</p>
          </article>
        ))}
        <article className="privacy-card">
          <span>04</span>
          <h2>Questions or requests</h2>
          <p>
            To ask about the personal information we hold for you, contact{" "}
            <a href="mailto:reelsbytuzzy@gmail.com">reelsbytuzzy@gmail.com</a>.
          </p>
        </article>
      </div>
    </main>
  );
}
