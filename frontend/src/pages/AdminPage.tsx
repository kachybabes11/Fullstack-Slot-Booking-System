import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import {
  ArrowUpRight,
  CalendarCheck,
  Clock3,
  PackageCheck,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { apiRequest } from "../lib/axios";
import {
  formatNaira,
  type PackageOption,
  type PackagesResponse,
} from "../lib/apiTypes";
import { useAuthStore } from "../store/authStore";
import "./AdminPage.css";

interface AdminStats {
  total_confirmed: number;
  today_confirmed: number;
  upcoming_confirmed: number;
  paid_revenue: number;
  outstanding_balance: number;
}

interface AdminHold {
  id: string | number;
  customer_name: string;
  package_name: string;
  booking_date: string;
  start_time: string;
  expires_at: string;
}

interface AdminBooking {
  id: string | number;
  booking_reference: string;
  customer_name: string;
  customer_phone: string;
  customer_email: string;
  package_name: string;
  booking_date: string;
  start_time: string;
  payment_status: string;
  status: string;
  total_amount: number;
}

interface AdminPaymentReview {
  id: string | number;
  payment_reference: string;
  paystack_transaction_id: string | null;
  amount: number;
  currency: string;
  status: string;
  reconciliation_status: string;
  reconciliation_reason: string | null;
  customer_name: string | null;
  customer_email: string | null;
  booking_reference: string | null;
}

interface AdminDashboardData {
  stats: AdminStats;
  activeHolds: AdminHold[];
  adminRows: AdminBooking[];
  paymentReviewRows: AdminPaymentReview[];
  adminPackages: PackageOption[];
  maxHourlyBookingHours: number;
  bookingBufferMinutes: number;
}

interface AdminDashboardResponse {
  success: boolean;
  data: AdminDashboardData;
}

interface AdminPackageFormValues {
  name: string;
  slug: string;
  category: string;
  price: string;
  durationMinutes: string;
  thumbnail: string;
  packageType: string;
  description: string;
  features: string;
  bookingConfig: string;
  popular: boolean;
  isActive: boolean;
}

interface PackageSavePayload {
  name: string;
  slug: string;
  category: string;
  price: number;
  durationMinutes: number | null;
  thumbnail: string;
  packageType: string;
  description: string;
  features: string[];
  extraFeatures: string[];
  bookingConfig: Record<string, unknown>;
  popular: boolean;
  isActive: boolean;
}

interface PackageMutationInput {
  id?: string;
  deleteId?: string;
  payload?: PackageSavePayload;
}

function packageFormValues(packageOption?: PackageOption): AdminPackageFormValues {
  return {
    name: packageOption?.name || "",
    slug: packageOption?.slug || "",
    category: packageOption?.category || "",
    price: packageOption ? String(packageOption.price) : "",
    durationMinutes:
      packageOption?.durationMinutes == null
        ? ""
        : String(packageOption.durationMinutes),
    thumbnail: packageOption?.thumbnail || "",
    packageType: packageOption?.packageType || "standard",
    description: packageOption?.description || "",
    features: packageOption?.features?.join("\n") || "",
    bookingConfig: JSON.stringify(packageOption?.bookingConfig || {}, null, 2),
    popular: packageOption?.popular || false,
    isActive: packageOption?.isActive ?? true,
  };
}

function formatDate(value: string) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" }).format(date);
}

function formatTime(value: string) {
  return value ? value.slice(0, 5) : "—";
}

function PackageForm({
  packageOption,
  disabled,
  saving,
  onSave,
  onDelete,
}: {
  packageOption?: PackageOption;
  disabled: boolean;
  saving: boolean;
  onSave: (id: string | undefined, payload: PackageSavePayload) => void;
  onDelete?: (id: string) => void;
}) {
  const [values, setValues] = useState(() => packageFormValues(packageOption));
  const [formError, setFormError] = useState("");

  const updateValue = <K extends keyof AdminPackageFormValues>(
    key: K,
    value: AdminPackageFormValues[K],
  ) => setValues((current) => ({ ...current, [key]: value }));

  function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");

    let bookingConfig: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(values.bookingConfig || "{}");
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        setFormError("Booking configuration must be a JSON object.");
        return;
      }
      bookingConfig = parsed as Record<string, unknown>;
    } catch {
      setFormError("Booking configuration must contain valid JSON.");
      return;
    }

    onSave(packageOption?.id, {
      name: values.name.trim(),
      slug: values.slug.trim(),
      category: values.category.trim(),
      price: Number(values.price),
      durationMinutes: values.durationMinutes
        ? Number(values.durationMinutes)
        : null,
      thumbnail: values.thumbnail.trim(),
      packageType: values.packageType,
      description: values.description.trim(),
      features: values.features
        .split("\n")
        .map((feature) => feature.trim())
        .filter(Boolean),
      extraFeatures: packageOption?.extraFeatures || [],
      bookingConfig,
      popular: values.popular,
      isActive: values.isActive,
    });
  }

  return (
    <form className="admin-package-form" onSubmit={submitForm}>
      <div className="admin-package-form__grid">
        <label>
          Name
          <input
            required
            disabled={disabled || saving}
            value={values.name}
            onChange={(event) => updateValue("name", event.target.value)}
          />
        </label>
        <label>
          Slug
          <input
            required
            pattern="[a-z0-9-]+"
            disabled={disabled || saving}
            value={values.slug}
            onChange={(event) => updateValue("slug", event.target.value)}
          />
        </label>
        <label>
          Category
          <input
            required
            disabled={disabled || saving}
            value={values.category}
            onChange={(event) => updateValue("category", event.target.value)}
          />
        </label>
        <label>
          Price (NGN)
          <input
            required
            min="0"
            type="number"
            disabled={disabled || saving}
            value={values.price}
            onChange={(event) => updateValue("price", event.target.value)}
          />
        </label>
        <label>
          Duration (minutes)
          <input
            min="1"
            type="number"
            disabled={disabled || saving}
            value={values.durationMinutes}
            onChange={(event) => updateValue("durationMinutes", event.target.value)}
          />
        </label>
        <label>
          Package type
          <select
            disabled={disabled || saving}
            value={values.packageType}
            onChange={(event) => updateValue("packageType", event.target.value)}
          >
            <option value="standard">Standard</option>
            <option value="hourly">Hourly</option>
          </select>
        </label>
        <label className="admin-package-form__wide">
          Thumbnail URL
          <input
            disabled={disabled || saving}
            value={values.thumbnail}
            onChange={(event) => updateValue("thumbnail", event.target.value)}
          />
        </label>
        <label className="admin-package-form__wide">
          Description
          <textarea
            required
            rows={2}
            disabled={disabled || saving}
            value={values.description}
            onChange={(event) => updateValue("description", event.target.value)}
          />
        </label>
        <label className="admin-package-form__wide">
          Features (one per line)
          <textarea
            rows={3}
            disabled={disabled || saving}
            value={values.features}
            onChange={(event) => updateValue("features", event.target.value)}
          />
        </label>
        <label className="admin-package-form__wide">
          Booking configuration (JSON)
          <textarea
            rows={4}
            spellCheck={false}
            disabled={disabled || saving}
            value={values.bookingConfig}
            onChange={(event) => updateValue("bookingConfig", event.target.value)}
          />
        </label>
        <label className="admin-package-form__check">
          <input
            type="checkbox"
            disabled={disabled || saving}
            checked={values.popular}
            onChange={(event) => updateValue("popular", event.target.checked)}
          />
          Guest favourite
        </label>
        <label className="admin-package-form__check">
          <input
            type="checkbox"
            disabled={disabled || saving}
            checked={values.isActive}
            onChange={(event) => updateValue("isActive", event.target.checked)}
          />
          Active
        </label>
      </div>
      {formError && <p className="admin-form-error" role="alert">{formError}</p>}
      <div className="admin-package-form__actions">
        <button className="button button--dark button--compact" disabled={disabled || saving}>
          {saving ? "Saving…" : packageOption ? "Save changes" : "Create package"}
        </button>
        {packageOption && onDelete && (
          <button
            className="button button--danger button--compact"
            type="button"
            disabled={disabled || saving}
            onClick={() => onDelete(packageOption.id)}
          >
            Delete package
          </button>
        )}
      </div>
    </form>
  );
}

export default function AdminPage() {
  const user = useAuthStore((state) => state.user);
  const queryClient = useQueryClient();
  const isAdmin = user?.isAdmin === true;
  const previewMode = import.meta.env.DEV && !isAdmin;

  const dashboardQuery = useQuery({
    queryKey: ["admin-dashboard"],
    queryFn: () => apiRequest<AdminDashboardResponse>("admin/dashboard"),
    enabled: isAdmin,
  });
  const previewPackagesQuery = useQuery({
    queryKey: ["admin-preview-packages"],
    queryFn: () => apiRequest<PackagesResponse>("packages"),
    enabled: previewMode,
  });

  const packageMutation = useMutation({
    mutationFn: async ({ id, deleteId, payload }: PackageMutationInput) => {
      if (deleteId) {
        return apiRequest<{ success: boolean }>(`packages/${deleteId}`, {
          method: "DELETE",
        });
      }
      if (!payload) throw new Error("Package details are required.");
      return apiRequest<{ success: boolean }>(
        id ? `packages/${id}` : "packages",
        {
          method: id ? "PATCH" : "POST",
          body: JSON.stringify(payload),
        },
      );
    },
    onSuccess: async (_result, variables) => {
      await queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
      toast.success(
        variables.deleteId
          ? "Package deleted."
          : variables.id
            ? "Package updated."
            : "Package created.",
      );
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Package update failed.");
    },
  });

  if (!isAdmin && !import.meta.env.DEV) {
    return (
      <main className="page-container page-section">
        <section className="state-card">
          <span className="eyebrow">Admin access</span>
          <h1>Sign in with an administrator account.</h1>
          <p>Admin access is verified by the server and is not enabled for this account.</p>
          <Link className="button button--dark" to="/login">
            Sign in
          </Link>
        </section>
      </main>
    );
  }

  const dashboard = dashboardQuery.data?.data;
  const packages = dashboard?.adminPackages || previewPackagesQuery.data?.packages || [];
  const stats = dashboard?.stats;

  const metrics = [
    {
      label: "Confirmed bookings",
      value: stats ? stats.total_confirmed.toLocaleString() : "—",
      icon: CalendarCheck,
    },
    {
      label: "Confirmed today",
      value: stats ? stats.today_confirmed.toLocaleString() : "—",
      icon: Clock3,
    },
    {
      label: "Upcoming bookings",
      value: stats ? stats.upcoming_confirmed.toLocaleString() : "—",
      icon: PackageCheck,
    },
    {
      label: "Paid revenue",
      value: stats ? formatNaira(stats.paid_revenue) : "—",
      icon: Wallet,
    },
  ];

  function deletePackage(id: string) {
    if (window.confirm("Delete this package? This cannot be undone.")) {
      packageMutation.mutate({ deleteId: id });
    }
  }

  return (
    <main className="admin-page page-container page-section">
      <header className="admin-dashboard-head">
        <div>
          <span className="eyebrow">
            <ShieldCheck aria-hidden="true" size={14} /> Administrator
          </span>
          <h1>Dashboard</h1>
          <p>Review bookings, temporary reservations, and package availability.</p>
        </div>
        <Link className="admin-back-link" to="/">
          View website <ArrowUpRight aria-hidden="true" size={16} />
        </Link>
      </header>

      {previewMode && (
        <div className="admin-preview-notice" role="status">
          <strong>Development preview</strong>
          <span>
            You can explore the dashboard layout here. Live booking data and package changes
            require a real administrator account; the server still enforces that access.
          </span>
        </div>
      )}

      <nav className="admin-anchor-nav" aria-label="Admin dashboard sections">
        <a href="#overview">Overview</a>
        <a href="#bookings">Bookings</a>
        <a href="#payments">Payment review</a>
        <a href="#holds">Temporary holds</a>
        <a href="#packages">Packages</a>
      </nav>

      {dashboardQuery.isError && (
        <div className="admin-error" role="alert">
          {dashboardQuery.error instanceof Error
            ? dashboardQuery.error.message
            : "The dashboard could not be loaded."}
        </div>
      )}

      <section id="overview" className="admin-section">
        <div className="admin-section-head">
          <div>
            <span className="eyebrow">At a glance</span>
            <h2>Booking overview</h2>
          </div>
          {isAdmin && (
            <button
              className="admin-refresh"
              type="button"
              disabled={dashboardQuery.isFetching}
              onClick={() => void dashboardQuery.refetch()}
            >
              {dashboardQuery.isFetching ? "Refreshing…" : "Refresh"}
            </button>
          )}
        </div>

        <div className="admin-metric-grid">
          {metrics.map(({ label, value, icon: Icon }) => (
            <article className="admin-metric-card" key={label}>
              <span className="admin-metric-card__icon">
                <Icon aria-hidden="true" size={18} />
              </span>
              <span>{label}</span>
              <strong>{dashboardQuery.isLoading ? "…" : value}</strong>
            </article>
          ))}
        </div>
      </section>

      <section id="bookings" className="admin-section admin-panel">
        <div className="admin-section-head">
          <div>
            <span className="eyebrow">Recent activity</span>
            <h2>Confirmed and paid bookings</h2>
          </div>
          <span className="admin-count">{dashboard?.adminRows.length ?? "—"}</span>
        </div>
        {dashboardQuery.isLoading ? (
          <p className="admin-empty">Loading bookings…</p>
        ) : dashboard?.adminRows.length ? (
          <div className="admin-booking-list">
            {dashboard.adminRows.map((booking) => (
              <article className="admin-booking-row" key={booking.id}>
                <div>
                  <strong>{booking.booking_reference || "Booking"}</strong>
                  <span>{booking.customer_name || "Customer"} · {booking.package_name || "Package"}</span>
                </div>
                <div>
                  <strong>{formatDate(booking.booking_date)}</strong>
                  <span>{formatTime(booking.start_time)}</span>
                </div>
                <div>
                  <strong>{booking.payment_status || "Payment pending"}</strong>
                  <span>{booking.status || "Status unavailable"}</span>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="admin-empty">
            {previewMode
              ? "Live booking records will appear here after administrator sign-in."
              : "No confirmed or paid bookings yet."}
          </p>
        )}
      </section>

      <section id="payments" className="admin-section admin-panel">
        <div className="admin-section-head">
          <div>
            <span className="eyebrow">Payment reconciliation</span>
            <h2>Payments needing review</h2>
          </div>
          {dashboard && (
            <span className="admin-count">{dashboard.paymentReviewRows.length}</span>
          )}
        </div>
        <p className="admin-section-description">
          Check these transactions in Paystack and resolve any duplicate charges,
          disputes, reversals, or paid bookings that need manual attention.
        </p>
        {dashboard?.paymentReviewRows.length ? (
          <div className="admin-booking-list">
            {dashboard.paymentReviewRows.map((payment) => (
              <article className="admin-booking-row" key={payment.id}>
                <div>
                  <strong>{payment.payment_reference}</strong>
                  <span>
                    {payment.customer_name || "Customer"} ·{" "}
                    {payment.customer_email || "No email recorded"}
                  </span>
                </div>
                <div>
                  <strong>{formatNaira(payment.amount)}</strong>
                  <span>
                    {payment.status} · {payment.reconciliation_status}
                  </span>
                </div>
                <div>
                  <strong>
                    {payment.booking_reference || "No confirmed booking"}
                  </strong>
                  <span>
                    {payment.reconciliation_reason || "Manual review required"}
                  </span>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="admin-empty">
            {dashboardQuery.isLoading
              ? "Loading payment review items…"
              : "No payments currently need manual review."}
          </p>
        )}
      </section>

      <section id="holds" className="admin-section admin-panel">
        <div className="admin-section-head">
          <div>
            <span className="eyebrow">Checkout activity</span>
            <h2>Temporary reservations</h2>
          </div>
          {dashboard && <span className="admin-count">{dashboard.activeHolds.length}</span>}
        </div>
        <p className="admin-section-description">
          {dashboard
            ? `Reservations expire automatically. The booking buffer is ${dashboard.bookingBufferMinutes} minutes.`
            : "Temporary reservations are held while customers complete payment."}
        </p>
        {dashboard?.activeHolds.length ? (
          <div className="admin-hold-list">
            {dashboard.activeHolds.map((hold) => (
              <article className="admin-hold-row" key={hold.id}>
                <div>
                  <strong>{hold.customer_name}</strong>
                  <span>{hold.package_name}</span>
                </div>
                <span>{formatDate(hold.booking_date)} · {formatTime(hold.start_time)}</span>
                <small>Expires {formatDate(hold.expires_at)}</small>
              </article>
            ))}
          </div>
        ) : (
          <p className="admin-empty">
            {previewMode
              ? "Live reservation details are available to verified admins."
              : "No active temporary reservations."}
          </p>
        )}
        {dashboard && (
          <p className="admin-settings-note">
            Hourly coverage limit: {dashboard.maxHourlyBookingHours} hours
          </p>
        )}
      </section>

      <section id="packages" className="admin-section admin-panel">
        <div className="admin-section-head">
          <div>
            <span className="eyebrow">Catalogue</span>
            <h2>Package management</h2>
          </div>
          <span className="admin-count">{isAdmin ? packages.length : "Preview"}</span>
        </div>
        {previewMode && (
          <p className="admin-section-description">
            Package forms are shown for preview only. Changes stay disabled until a server-verified
            admin account is signed in.
          </p>
        )}
        <details className="admin-package-editor" open={previewMode}>
          <summary>Create package</summary>
          <PackageForm
            disabled={!isAdmin}
            saving={packageMutation.isPending}
            onSave={(_id, payload) => packageMutation.mutate({ payload })}
          />
        </details>

        {dashboardQuery.isLoading && isAdmin ? (
          <p className="admin-empty">Loading packages…</p>
        ) : packages.length ? (
          <div className="admin-package-list">
            {packages.map((packageOption) => (
              <details className="admin-package-editor" key={packageOption.id}>
                <summary>
                  <span>{packageOption.name}</span>
                  <span className={packageOption.isActive ? "is-active" : "is-inactive"}>
                    {packageOption.isActive ? "Active" : "Inactive"}
                  </span>
                </summary>
                <PackageForm
                  packageOption={packageOption}
                  disabled={!isAdmin}
                  saving={packageMutation.isPending}
                  onSave={(id, payload) => packageMutation.mutate({ id, payload })}
                  onDelete={deletePackage}
                />
              </details>
            ))}
          </div>
        ) : (
          <p className="admin-empty">
            {previewMode
              ? "Public packages will appear here when available."
              : "There are no packages to manage yet."}
          </p>
        )}
      </section>
    </main>
  );
}
