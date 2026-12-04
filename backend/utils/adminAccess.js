export function isConfiguredAdminEmail(email) {
  const configuredEmail = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const userEmail = String(email || "").trim().toLowerCase();

  return configuredEmail !== "" && userEmail !== "" && userEmail === configuredEmail;
}

export function isAdminUser(user) {
  return (
    user?.is_admin === true ||
    user?.role === "admin" ||
    isConfiguredAdminEmail(user?.email)
  );
}
