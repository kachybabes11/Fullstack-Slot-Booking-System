import db from "../config/db.js";
import { findAllPackages } from "../models/packageModel.js";
import { serializePackage } from "./packageService.js";

export async function getAdminDashboardData() {
  const [statsResult, holdsResult, bookingsResult, packagesResult] =
    await Promise.all([
      db.query(`
        SELECT
          COUNT(*) FILTER (WHERE status = 'confirmed')::INTEGER AS total_confirmed,
          COUNT(*) FILTER (
            WHERE status = 'confirmed' AND booking_date = CURRENT_DATE
          )::INTEGER AS today_confirmed,
          COUNT(*) FILTER (
            WHERE status = 'confirmed' AND booking_date >= CURRENT_DATE
          )::INTEGER AS upcoming_confirmed,
          COALESCE(SUM(total_amount) FILTER (
            WHERE status = 'confirmed' AND payment_status = 'paid'
          ), 0)::INTEGER AS paid_revenue,
          0::INTEGER AS outstanding_balance
        FROM bookings
      `),
      db.query(`
        SELECT *
        FROM booking_holds
        WHERE status = 'active' AND expires_at > NOW()
        ORDER BY booking_date, start_time
      `),
      db.query(`
        SELECT *
        FROM bookings
        WHERE status = 'confirmed' OR payment_status = 'paid'
        ORDER BY created_at DESC
      `),
      findAllPackages({ activeOnly: false }),
    ]);

  return {
    stats: statsResult.rows[0] || {},
    activeHolds: holdsResult.rows,
    adminRows: bookingsResult.rows,
    adminPackages: packagesResult.map(serializePackage),
    maxHourlyBookingHours: Number(process.env.MAX_HOURLY_BOOKING_HOURS || 12),
    bookingBufferMinutes: Number(process.env.BOOKING_BUFFER_MINUTES || 60),
  };
}
