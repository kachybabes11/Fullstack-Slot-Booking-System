import db from "../config/db.js";
import ensureAuthenticated from "../middleware/ensureMiddleware.js";
import { findAllPackages, findPackageBySlug } from "../models/packageModel.js";
import { serializePackage } from "../services/packageService.js";
import { getAdminDashboardData } from "../services/adminDashboardService.js";
import bookingRules from "../seeds/bookingRules.js";
import { safeErrorDetails } from "../utils/safeErrorDetails.js";

export const getHomePage = async (req, res) => {
  try {
    const result = await db.query(`
      SELECT *
      FROM packages
      ORDER BY id ASC
      LIMIT 3
    `);

    res.render("home", {
      essentialPackages: result.rows.map(serializePackage),
    });
  } catch (error) {
    console.error("Error loading home page.", safeErrorDetails(error));

    res.status(500).render("errors/error", {
      message: "Unable to load the home page.",
    });
  }
};

export const getPackagesPage = async (req, res) => {
  try {
    const result = await db.query(`
      SELECT *
      FROM packages
      ORDER BY id ASC
    `);

    res.render("packages/packages", {
      packages: result.rows.map(serializePackage),
    });
  } catch (error) {
    console.error("Error loading packages page.", safeErrorDetails(error));

    res.status(500).render("errors/error", {
      message: "Unable to load the packages page.",
    });
  }
};

export const getPrivacyPolicyPage = (req, res) => {
    try {
        res.render("privacy-policy");
    } catch (error) {
        console.error("Error loading privacy policy page.", safeErrorDetails(error));
        res.status(500).render("errors/error", {
            message: "Unable to load the privacy policy page.",
        });
    }
};

export const getContactPage = (req, res) => {
    try {
        res.render("contact");
    } catch (error) {
        console.error("Error loading contact page.", safeErrorDetails(error));
        res.status(500).render("errors/error", {
            message: "Unable to load the contact page.",
        });
    }
};

export const getProfilePage = (req, res) => {
  try {
    if(ensureAuthenticated(req, res)) {
      res.render("profile");
    }
    else {
      res.redirect("/login");
    }
  } catch (error) {
    console.error("Error loading profile page.", safeErrorDetails(error));
    res.status(500).render("errors/error", {
      message: "Unable to load the profile page.",
        });
    }
};

export async function getHourlyPackagePage(req, res) {
  try {
    const result = await db.query(
      `
      SELECT *
      FROM packages
      WHERE slug = $1
      LIMIT 1
      `,
      ["hourly-booking"],
    );

    const pkg = result.rows[0] || null;

    res.render("packages/hourly-packages", {
      pkg: serializePackage(pkg),
    });
  } catch (error) {
    console.error("Error loading hourly packages page.", safeErrorDetails(error));
    res.status(500).render("errors/error");
  }
}

export async function getCorporatePackagePage(req, res) {
  try {
    const result = await db.query(
      `
      SELECT *
      FROM packages
      WHERE slug = $1
      LIMIT 1
      `,
      ["corporate-hourly-booking"],
    );

    const pkg = result.rows[0] || null;

    res.render("packages/corporate-packages", {
      pkg: serializePackage(pkg),
    });
  } catch (error) {
    console.error("Error loading corporate packages page.", safeErrorDetails(error));
    res.status(500).render("errors/error");
  }
}

export async function getBookingPage(req, res, next) {
  try {
    const packageSlug = req.query.package || "";
    const packages = (await findAllPackages()).map(serializePackage);
    const selectedPackage =
      packages.find((pkg) => pkg.slug === packageSlug) || null;

    res.render("bookings/bookings", {
      title: "Book a Session",
      packages,
      selectedPackage,
      bookingRules,
      holdMinutes: Number(process.env.BOOKING_HOLD_MINUTES || 30),
      maxHourlyBookingHours: Number(process.env.MAX_HOURLY_BOOKING_HOURS || 12),
      paystackEnabled: Boolean(
        process.env.PAYSTACK_PUBLIC_KEY && process.env.PAYSTACK_SECRET_KEY,
      ),
      csrfToken: req.csrfToken ? req.csrfToken() : "",
      currentUser: req.user || null,
      flashMessages: req.session?.messages || [],
    });
  } catch (error) {
    console.error("Error loading booking page.", safeErrorDetails(error));
    next(error);
  }
}

export async function getPackageDetailPage(req, res, next) {
  try {
    const packageSlug = req.params.slug;
    const pkg = serializePackage(await findPackageBySlug(packageSlug));
    if (!pkg) return res.status(404).render("errors/404");
    res.render("packages/package", { pkg });
  } catch (error) {
    console.error("Error loading package detail page.", safeErrorDetails(error));
    next(error);
  }
};

export async function getAdminPage(req, res) {
  try {
    const dashboard = await getAdminDashboardData();
    return res.render("admin/admin-bookings", dashboard);
  } catch (error) {
    console.error("Error loading admin page.", safeErrorDetails(error));
    res.status(500).render("errors/500");
  }
}

export async function getAdminBookingPage(req, res, next) {
  try {
    const result = await db.query(
      "SELECT * FROM bookings WHERE id = $1 LIMIT 1",
      [req.params.id],
    );
    if (!result.rows[0]) {
      return res.status(404).render("errors/404", {
        title: "Booking not found",
        message: "The requested booking could not be found.",
      });
    }
    return res.render("admin/admin-booking-detail", { booking: result.rows[0] });
  } catch (error) {
    return next(error);
  }
}

export async function getErrorPage(req, res) {
  if( res.statusCode === 500){
    return res.render("errors/500");
  }
  else if (res.statusCode === 404) {
    return res.render("errors/404");
  }
  else if (res.statusCode === 403) {
    return res.render("errors/403");
  }
  else {
    return res.render("errors/error");
  }
}
