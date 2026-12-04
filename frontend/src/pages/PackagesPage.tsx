import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Check, Clock3, RotateCw } from "lucide-react";
import { Link } from "react-router-dom";
import { apiRequest } from "../lib/axios";
import { formatNaira, type PackageOption, type PackagesResponse } from "../lib/apiTypes";

function PackageCard({ packageOption }: { packageOption: PackageOption }) {
  const [showDetails, setShowDetails] = useState(false);
  const image = packageOption.thumbnail || packageOption.mediaSrc;

  return (
    <article className="package-card">
      <div className="package-card__media">
        {image && (
          <img
            src={image}
            alt={`${packageOption.name} package`}
            loading="lazy"
            onError={(event) => {
              event.currentTarget.hidden = true;
              event.currentTarget.parentElement?.classList.add("is-fallback");
            }}
          />
        )}
        {packageOption.popular && (
          <span className="package-card__badge">Guest favourite</span>
        )}
        <span className="package-card__category">{packageOption.category}</span>
      </div>

      <div className="package-card__body">
        <div className="package-card__title-row">
          <h2>{packageOption.name}</h2>
          <span className="package-card__price">
            {packageOption.bookingConfig?.durationOptions?.length
              ? `From ${formatNaira(packageOption.price)}`
              : formatNaira(packageOption.price)}
          </span>
        </div>
        <p className="package-card__description">{packageOption.description}</p>

        <div className="package-card__meta">
          {packageOption.duration && (
            <span>
              <Clock3 aria-hidden="true" size={15} />
              {packageOption.duration}
            </span>
          )}
          {packageOption.delivery && <span>Delivery: {packageOption.delivery}</span>}
        </div>

        <ul className="package-card__features">
          {(packageOption.features || []).slice(0, 3).map((feature) => (
            <li key={feature}>
              <Check aria-hidden="true" size={15} />
              {feature}
            </li>
          ))}
        </ul>

        {showDetails && (
          <div className="package-card__details">
            <p>{packageOption.fullDescription || packageOption.description}</p>
            {(packageOption.extraFeatures || []).length > 0 && (
              <ul>
                {packageOption.extraFeatures?.map((feature) => (
                  <li key={feature}>{feature}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="package-card__actions">
          <button
            className="text-link"
            type="button"
            aria-expanded={showDetails}
            onClick={() => setShowDetails((visible) => !visible)}
          >
            {showDetails ? "Less about this package" : "More about this package"}
          </button>
          <Link
            className="button button--dark button--compact"
            to={`/bookings?package=${encodeURIComponent(packageOption.slug)}`}
          >
            Choose package <ArrowRight aria-hidden="true" size={16} />
          </Link>
        </div>
      </div>
    </article>
  );
}

export default function PackagesPage() {
  const [activeCategory, setActiveCategory] = useState("All");
  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["packages"],
    queryFn: () => apiRequest<PackagesResponse>("packages"),
  });

  const packages = data?.packages ?? [];
  const categories = ["All", ...new Set(packages.map((item) => item.category))];
  const visiblePackages =
    activeCategory === "All"
      ? packages
      : packages.filter((item) => item.category === activeCategory);

  return (
    <main className="page-container page-section">
      <section className="page-intro">
        <span className="eyebrow">The collection</span>
        <h1>Choose the package that fits your vision.</h1>
        <p>
          From once-in-a-lifetime celebrations to the everyday stories worth
          sharing, we&apos;ll help you find the right kind of coverage.
        </p>
      </section>

      {isLoading && (
        <div className="package-grid" aria-label="Loading packages">
          {Array.from({ length: 6 }, (_, index) => (
            <div className="package-skeleton" key={index} />
          ))}
        </div>
      )}

      {isError && (
        <div className="state-card" role="alert">
          <h2>Packages aren&apos;t available right now.</h2>
          <p>
            {error instanceof Error
              ? error.message
              : "Please check your connection and try again."}
          </p>
          <button className="button button--dark" type="button" onClick={() => void refetch()}>
            <RotateCw aria-hidden="true" size={16} /> Try again
          </button>
        </div>
      )}

      {!isLoading && !isError && packages.length === 0 && (
        <div className="state-card">
          <h2>We&apos;re preparing the collection.</h2>
          <p>Check back soon to explore our packages.</p>
        </div>
      )}

      {!isLoading && !isError && packages.length > 0 && (
        <>
          <div className="category-filter" aria-label="Filter packages by category">
            {categories.map((category) => (
              <button
                className={activeCategory === category ? "is-active" : ""}
                key={category}
                type="button"
                aria-pressed={activeCategory === category}
                onClick={() => setActiveCategory(category)}
              >
                {category}
              </button>
            ))}
          </div>
          <div className="package-grid">
            {visiblePackages.map((packageOption) => (
              <PackageCard key={packageOption.slug} packageOption={packageOption} />
            ))}
          </div>
        </>
      )}
    </main>
  );
}
