import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Camera,
  Clapperboard,
  Heart,
  Sparkles,
} from "lucide-react";
import {SiInstagram} from "react-icons/si"
import { Link } from "react-router-dom";
import { apiRequest } from "../lib/axios";
import { formatNaira, type PackagesResponse } from "../lib/apiTypes";

const services = [
  {
    icon: Heart,
    title: "Weddings",
    description:
      "From quiet morning moments to the final dance, we capture bridal prep, candid emotions, cinematic highlights, and social-first reels.",
  },
  {
    icon: Camera,
    title: "Brand campaigns",
    description:
      "Premium visual content for launches, campaigns, and digital marketing, with ongoing monthly production for growing brands.",
  },
  {
    icon: Sparkles,
    title: "Lifestyle shoots",
    description:
      "Solo and couple sessions, birthdays, graduations, and everyday stories, filmed with an authentic, cinematic feel.",
  },
  {
    icon: Clapperboard,
    title: "Personal branding",
    description:
      "Confident, polished content for entrepreneurs, creators, and professionals to show people who you are and what you do.",
  },
  {
    icon: Camera,
    title: "Event coverage",
    description:
      "Cinematic coverage for intimate celebrations, corporate events, conferences, launches, concerts, and more.",
  },
  {
    icon: Sparkles,
    title: "Creative direction & BTS",
    description:
      "From planning and creative direction to polished edits and behind-the-scenes coverage, we help bring the whole production to life.",
  },
];

const workClips = [
  "/assets/home-page-video.mp4",
  "/assets/home-page-award.mp4",
  "/assets/home-page-bmoni.mp4",
  "/assets/home-page-bokku.mp4",
  "/assets/home-page-she-can.mp4",
  "/assets/home-page-timini.mp4",
];

function FeaturedWorkCarousel() {
  const [activeClip, setActiveClip] = useState(0);
  const changeClip = (direction: number) => {
    setActiveClip((index) => (index + direction + workClips.length) % workClips.length);
  };

  return (
    <section className="work-carousel" id="featured-work" aria-label="Featured work">
      <video
        key={workClips[activeClip]}
        className="work-carousel__video"
        src={workClips[activeClip]}
        autoPlay
        muted
        playsInline
        preload="metadata"
        tabIndex={-1}
        aria-hidden="true"
        onEnded={() => changeClip(1)}
      />
      <div className="work-carousel__shade" />
      <div className="work-carousel__content">
        <span className="eyebrow">A little of what we do</span>
        <h2>Bring your vision to life on your terms.</h2>
        <p>
          Book only the coverage you need. We&apos;ll turn the moments into
          cinematic visuals worth sharing.
        </p>
        <div className="work-carousel__actions">
          <Link className="button button--light" to="/packages">
            Explore packages <ArrowRight aria-hidden="true" size={16} />
          </Link>
        </div>
      </div>
      <div className="work-carousel__controls" aria-label="Featured work carousel controls">
        <button
          type="button"
          aria-label="Show previous video"
          onClick={() => changeClip(-1)}
        >
          <ArrowLeft aria-hidden="true" size={17} />
        </button>
        <span aria-live="polite">
          {String(activeClip + 1).padStart(2, "0")} /{" "}
          {String(workClips.length).padStart(2, "0")}
        </span>
        <button
          type="button"
          aria-label="Show next video"
          onClick={() => changeClip(1)}
        >
          <ArrowRight aria-hidden="true" size={17} />
        </button>
      </div>
    </section>
  );
}

export default function HomePage() {
  const packagesQuery = useQuery({
    queryKey: ["packages"],
    queryFn: () => apiRequest<PackagesResponse>("packages"),
  });
  const featuredPackages = packagesQuery.data?.packages.slice(0, 3) || [];

  return (
    <main>
      <section className="home-hero page-container">
        <div className="hero__copy">
          <span className="eyebrow">
            <Sparkles aria-hidden="true" size={14} />
            Tuzzy Media Concepts
          </span>
          <h1>
            <span>Let&apos;s create</span>
            <span>moments that</span>
            <em>last a lifetime.</em>
          </h1>
          <p>
            We capture life&apos;s most meaningful moments and transform them
            into cinematic films that tell your story. Available for bookings across Nigeria.
          </p>
          <div className="hero__actions">
            <Link className="button button--dark" to="/packages">
              Explore packages <ArrowRight aria-hidden="true" size={17} />
            </Link>
            <a
              className="button button--outline"
              href="https://instagram.com/reelsbytuzzy"
              target="_blank"
              rel="noreferrer"
            >
              <SiInstagram aria-hidden="true" size={17} />
              See our work on Instagram
            </a>
          </div>
        </div>

        <div className="hero__visual">
          <div className="hero__image-frame">
            <img
              className="hero__image"
              src="/assets/home_page_image.PNG"
              alt="A couple enjoying a special moment together"
              fetchPriority="high"
            />
          </div>
          <div className="hero__image-inset">
            <img
              src="/assets/homepage-image.png"
              alt="A behind-the-scenes view of a Reels by Tuzzy shoot"
              loading="lazy"
            />
          </div>
        </div>
      </section>

      <FeaturedWorkCarousel />

      <section className="home-packages page-container">
        <div className="section-heading">
          <div>
            <span className="eyebrow">A few favourites</span>
            <h2>Our packages.</h2>
          </div>
          <Link className="text-link" to="/packages">
            View all packages <ArrowRight aria-hidden="true" size={16} />
          </Link>
        </div>

        {packagesQuery.isLoading && (
          <p className="home-packages__message">Loading our latest packages…</p>
        )}
        {packagesQuery.isError && (
          <p className="home-packages__message" role="status">
            Our packages are temporarily unavailable.{" "}
            <Link to="/packages">Visit the packages page to try again.</Link>
          </p>
        )}
        {packagesQuery.data?.packages.length === 0 && (
          <p className="home-packages__message">
            We&apos;re refreshing the collection.{" "}
            <Link to="/contact">Contact us</Link> and we&apos;ll help you choose.
          </p>
        )}
        {featuredPackages.length > 0 && (
          <div className="home-package-grid">
            {featuredPackages.map((packageOption) => (
              <Link
                className="home-package-card"
                key={packageOption.slug}
                to={`/bookings?package=${encodeURIComponent(packageOption.slug)}`}
              >
                <div className="home-package-card__image">
                  {(packageOption.thumbnail || packageOption.mediaSrc) && (
                    <img
                      src={packageOption.thumbnail || packageOption.mediaSrc}
                      alt=""
                      loading="lazy"
                      onError={(event) => {
                        event.currentTarget.hidden = true;
                        event.currentTarget.parentElement?.classList.add("is-fallback");
                      }}
                    />
                  )}
                  {packageOption.popular && <span>Guest favourite</span>}
                </div>
                <div className="home-package-card__copy">
                  <span>{packageOption.category}</span>
                  <div>
                    <h3>{packageOption.name}</h3>
                    <strong>{formatNaira(packageOption.price)}</strong>
                  </div>
                  <p>{packageOption.description}</p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="services-section page-container">
        <div className="section-heading">
          <div>
            <span className="eyebrow">What we do</span>
          </div>
        </div>
        <div className="service-grid">
          {services.map(({ icon: Icon, title, description }, index) => (
            <article className="service-card" key={title}>
              <span className="service-card__number">0{index + 1}</span>
              <Icon aria-hidden="true" className="service-card__icon" size={23} />
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>

    </main>
  );
}
