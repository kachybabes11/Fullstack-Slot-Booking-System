import { getAdminDashboardData } from "../services/adminDashboardService.js";

export async function getAdminDashboard(req, res, next) {
  try {
    const data = await getAdminDashboardData();
    return res.json({ success: true, data });
  } catch (error) {
    return next(error);
  }
}
