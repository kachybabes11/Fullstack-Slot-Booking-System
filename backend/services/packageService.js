import { findPackageBySlug } from "../models/packageModel.js";

function parseDurationMinutes(value) {
  const match = String(value || "").match(/(\d+)\s*hours?/i);
  return match ? Number(match[1]) * 60 : null;
}

export function serializePackage(pkg) {
  if (!pkg) return null;
  const { _id, __v, ...data } = pkg;

  return {
    ...data,
    id: String(_id ?? pkg.id),
    isHourly: Boolean(pkg.isHourly) || pkg.packageType === "hourly",
    durationMinutes: pkg.durationMinutes ?? parseDurationMinutes(pkg.duration),
  };
}

function normalizeNumber(value) {
  const number = Number(value);

  if (!Number.isInteger(number) || number < 0) {
    return null;
  }

  return number;
}

export async function calculatePackagePrice({
  packageSlug,
  selectedHours,
  numberOfVideos = 0,
}) {
  const pkg = await findPackageBySlug(packageSlug);

  if (!pkg) {
    const error = new Error("Package not found or inactive.");

    error.statusCode = 404;

    throw error;
  }

  const config = pkg.bookingConfig || {};

  const videos = normalizeNumber(numberOfVideos);

  if (videos === null) {
    const error = new Error("Invalid number of videos.");

    error.statusCode = 400;

    throw error;
  }

  let packagePrice = Number(pkg.price);

  let selectedOptionPrice = null;

  let selectedOptionLabel = null;

  let hours = null;

  let videoPrice = 0;

  /*
   * HOURLY PACKAGES
   */

  if (
    pkg.packageType === "hourly" ||
    pkg.isHourly === true ||
    config.mode === "tiered"
  ) {
    hours = normalizeNumber(selectedHours);

    if (!hours) {
      const error = new Error("A valid coverage tier is required.");

      error.statusCode = 400;

      throw error;
    }

    const durationOptions = Array.isArray(config.durationOptions)
      ? config.durationOptions
      : [];

    const selectedOption = durationOptions.find(
      (option) => Number(option.value) === hours,
    );

    if (!selectedOption) {
      const error = new Error("Invalid coverage tier.");

      error.statusCode = 400;

      throw error;
    }

    selectedOptionPrice = Number(selectedOption.price);

    selectedOptionLabel = selectedOption.label;

    packagePrice = selectedOptionPrice;

    /*
     * Validate videos against the
     * package's allowed options.
     */

    const videoOptions = Array.isArray(config.videoOptions)
      ? config.videoOptions.map(Number)
      : [];

    if (config.mode !== "hourly-booking" && videos > 0) {
      const error = new Error("This package does not support video selection.");
      error.statusCode = 400;
      throw error;
    }

    if (config.mode === "hourly-booking" && videos > 0 && !videoOptions.includes(videos)) {
      const error = new Error("Invalid number of videos.");

      error.statusCode = 400;

      throw error;
    }

    videoPrice = config.mode === "hourly-booking" && videos > 0
      ? Number(config.videoPrice || 0)
      : 0;
  } else {

  /*
   * STANDARD PACKAGE
   */
    if (videos > 0) {
      const error = new Error("This package does not support video selection.");

      error.statusCode = 400;

      throw error;
    }
  }

  const totalAmount = packagePrice + videoPrice;

  return {
    package: pkg,

    packageSlug: pkg.slug,

    packageName: pkg.name,

    packageType: pkg.packageType,

    packagePrice,

    selectedHours: hours,

    selectedOptionLabel,

    selectedOptionPrice,

    numberOfVideos: videos,

    videoPrice,

    totalAmount,

    currency: "NGN",

    pricingSnapshot: {
      packageSlug: pkg.slug,
      packageName: pkg.name,
      packageType: pkg.packageType,
      packagePrice,
      selectedHours: hours,
      selectedOptionLabel,
      selectedOptionPrice,
      numberOfVideos: videos,
      videoPrice,
      totalAmount,
      durationMinutes: pkg.durationMinutes || parseDurationMinutes(pkg.duration),
      currency: "NGN",
    },
  };
}
