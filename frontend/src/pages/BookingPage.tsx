import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, CalendarDays, CheckCircle2, Clock3, LockKeyhole } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { apiRequest, ApiError, postJson } from "../lib/axios";
import { formatNaira, type PackageOption, type PackagesResponse } from "../lib/apiTypes";
import { useBookingStore, type BookingDraft } from "../store/bookingStore";

interface AvailabilityResponse {
  success: boolean;
  available: boolean;
  message: string;
}

interface HoldResponse {
  success: boolean;
  hold: {
    holdToken: string;
    packageName: string;
    totalAmount: number;
    currency: string;
    expiresAt: string;
  };
}

interface PaymentResponse {
  success: boolean;
  payment: {
    authorizationUrl: string;
  };
}

type AvailabilityState = {
  kind: "idle" | "checking" | "available" | "error";
  message: string;
  slotKey: string;
};

function getLocalDate() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

function getDurationMinutes(packageOption: PackageOption, draft: BookingDraft) {
  const options = packageOption.bookingConfig?.durationOptions || [];
  if (options.length) {
    const chosen = options.find((option) => option.value === Number(draft.selectedHours));
    return chosen ? chosen.value * 60 : 0;
  }

  if (packageOption.durationMinutes) return packageOption.durationMinutes;
  if (/full day/i.test(packageOption.duration || "")) return 8 * 60;

  const match = packageOption.duration?.match(/(\d+(?:\.\d+)?)\s*hours?/i);
  return match ? Math.round(Number(match[1]) * 60) : 60;
}

function getEndTime(startTime: string, durationMinutes: number) {
  if (!startTime || durationMinutes <= 0) return "";
  const [hours, minutes] = startTime.split(":").map(Number);
  const end = hours * 60 + minutes + durationMinutes;
  if (end >= 24 * 60) return "";
  return `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
}

function getEstimatedPrice(packageOption: PackageOption | undefined, draft: BookingDraft) {
  if (!packageOption) return 0;
  const selectedTier = packageOption.bookingConfig?.durationOptions?.find(
    (option) => option.value === Number(draft.selectedHours),
  );
  const basePrice = selectedTier?.price ?? packageOption.price;
  const videoCount = Number(draft.numberOfVideos) || 0;
  const videoPrice =
    packageOption.bookingConfig?.mode === "hourly-booking"
      ? Number(packageOption.bookingConfig.videoPrice || 0) * videoCount
      : 0;
  return basePrice + videoPrice;
}

function getErrorMessage(error: unknown) {
  return error instanceof ApiError || error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

export default function BookingPage() {
  const [searchParams] = useSearchParams();
  const requestedPackage = searchParams.get("package") || "";
  const draft = useBookingStore((state) => state.draft);
  const updateDraft = useBookingStore((state) => state.updateDraft);
  const [availability, setAvailability] = useState<AvailabilityState>({
    kind: "idle",
    message: "",
    slotKey: "",
  });
  const [bookingError, setBookingError] = useState("");
  const currentSlotKeyRef = useRef("");

  const packagesQuery = useQuery({
    queryKey: ["packages"],
    queryFn: () => apiRequest<PackagesResponse>("packages"),
  });
  const packages = useMemo(
    () => packagesQuery.data?.packages ?? [],
    [packagesQuery.data?.packages],
  );
  const selectedPackage = packages.find((item) => item.slug === draft.packageSlug);
  const isTiered = Boolean(selectedPackage?.bookingConfig?.durationOptions?.length);
  const eventTypes = selectedPackage?.bookingConfig?.eventTypes || [];
  const durationMinutes = selectedPackage
    ? getDurationMinutes(selectedPackage, draft)
    : 0;
  const endTime = getEndTime(draft.startTime, durationMinutes);
  const estimate = getEstimatedPrice(selectedPackage, draft);
  const currentSlotKey = [
    draft.packageSlug,
    draft.bookingDate,
    draft.startTime,
    endTime,
    draft.selectedHours,
  ].join("|");

  useEffect(() => {
    currentSlotKeyRef.current = currentSlotKey;
  }, [currentSlotKey]);

  useEffect(() => {
    if (requestedPackage && packages.some((item) => item.slug === requestedPackage)) {
      updateDraft({ packageSlug: requestedPackage });
    }
  }, [packages, requestedPackage, updateDraft]);

  const availabilityMutation = useMutation({
    mutationFn: (body: { bookingDate: string; startTime: string; endTime: string }) =>
      postJson<AvailabilityResponse>("bookings/check-availability", body),
  });

  const bookingMutation = useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const holdResponse = await postJson<HoldResponse>("bookings/hold", body);
      const paymentResponse = await postJson<PaymentResponse>("payments/initialize", {
        holdToken: holdResponse.hold.holdToken,
      });
      return paymentResponse.payment.authorizationUrl;
    },
    onSuccess: (authorizationUrl) => {
      window.location.assign(authorizationUrl);
    },
  });

  const setField = (field: keyof BookingDraft, value: string) => {
    updateDraft({ [field]: value });
    if (
      field === "packageSlug" ||
      field === "bookingDate" ||
      field === "startTime" ||
      field === "selectedHours"
    ) {
      setAvailability({ kind: "idle", message: "", slotKey: "" });
    }
    setBookingError("");
  };

  async function checkAvailability() {
    if (!selectedPackage) {
      setAvailability({
        kind: "error",
        message: "Choose a package first.",
        slotKey: "",
      });
      return;
    }
    if (!draft.bookingDate || !draft.startTime) {
      setAvailability({
        kind: "error",
        message: "Choose your event date and start time first.",
        slotKey: "",
      });
      return;
    }
    if (isTiered && !draft.selectedHours) {
      setAvailability({
        kind: "error",
        message: "Choose a coverage tier before checking availability.",
        slotKey: "",
      });
      return;
    }
    if (!endTime) {
      setAvailability({
        kind: "error",
        message: "This coverage would end after midnight. Choose an earlier start time.",
        slotKey: "",
      });
      return;
    }

    const slotKey = currentSlotKey;
    setAvailability({
      kind: "checking",
      message: "Checking your time...",
      slotKey,
    });
    try {
      const result = await availabilityMutation.mutateAsync({
        bookingDate: draft.bookingDate,
        startTime: draft.startTime,
        endTime,
      });
      if (currentSlotKeyRef.current !== slotKey) return;
      setAvailability({
        kind: "available",
        message: result.message || "This time is available.",
        slotKey,
      });
    } catch (error) {
      if (currentSlotKeyRef.current !== slotKey) return;
      setAvailability({
        kind: "error",
        message: getErrorMessage(error),
        slotKey,
      });
    }
  }

  async function submitBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBookingError("");

    if (!selectedPackage) {
      setBookingError("Choose a package before continuing.");
      return;
    }
    if (
      availability.kind !== "available" ||
      availability.slotKey !== currentSlotKey
    ) {
      setBookingError("Check that your time is available before continuing.");
      return;
    }
    if (!endTime) {
      setBookingError("Choose a start time that allows the full coverage to finish before midnight.");
      return;
    }

    const payload = {
      packageSlug: selectedPackage.slug,
      selectedHours: isTiered ? Number(draft.selectedHours) : undefined,
      numberOfVideos:
        selectedPackage.bookingConfig?.mode === "hourly-booking"
          ? Number(draft.numberOfVideos)
          : 0,
      bookingDate: draft.bookingDate,
      startTime: draft.startTime,
      endTime,
      durationMinutes,
      location: draft.eventAddress.trim(),
      eventType: draft.eventType || "Booking",
      eventAddress: draft.eventAddress.trim(),
      customerName: draft.customerName.trim(),
      customerPhone: draft.customerPhone.trim(),
      customerEmail: draft.customerEmail.trim(),
      additionalNotes: draft.additionalNotes.trim(),
    };

    try {
      await bookingMutation.mutateAsync(payload);
    } catch (error) {
      setBookingError(getErrorMessage(error));
    }
  }

  if (packagesQuery.isLoading) {
    return (
      <main className="page-container page-section">
        <div className="state-card">
          <span className="loading-spinner" aria-hidden="true" />
          <p>Loading booking options…</p>
        </div>
      </main>
    );
  }

  if (packagesQuery.isError) {
    return (
      <main className="page-container page-section">
        <div className="state-card" role="alert">
          <h1>Booking options could not be loaded.</h1>
          <p>{getErrorMessage(packagesQuery.error)}</p>
          <button
            className="button button--dark"
            type="button"
            onClick={() => void packagesQuery.refetch()}
          >
            Try again
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="page-container page-section booking-page">
      <section className="page-intro booking-page__intro">
        <span className="eyebrow">Booking</span>
        <h1>Let&apos;s plan your shoot.</h1>
        <p>
          Choose your coverage, tell us a little about the day, and check that
          your time is free. Your booking is held securely during checkout.
        </p>
      </section>

      <form className="booking-layout" onSubmit={submitBooking}>
        <div className="booking-form">
          <section className="form-section">
            <div className="form-section__heading">
              <span className="form-section__number">01</span>
              <div>
                <h2>Choose your package</h2>
                <p>Pick the coverage that feels right for your plans.</p>
              </div>
            </div>

            <label className="field">
              <span>Package</span>
              <select
                required
                value={draft.packageSlug}
                onChange={(event) => {
                  updateDraft({
                    packageSlug: event.target.value,
                    selectedHours: "",
                    numberOfVideos: "0",
                    eventType: "Booking",
                  });
                  setAvailability({ kind: "idle", message: "", slotKey: "" });
                }}
              >
                <option value="">Select a package</option>
                {packages.map((item) => (
                  <option value={item.slug} key={item.slug}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>

            {isTiered && selectedPackage?.bookingConfig?.durationOptions && (
              <div className="booking-fields booking-fields--two">
                <label className="field">
                  <span>{selectedPackage.bookingConfig.durationLabel || "Coverage tier"}</span>
                  <select
                    required
                    value={draft.selectedHours}
                    onChange={(event) => setField("selectedHours", event.target.value)}
                  >
                    <option value="">Choose your coverage</option>
                    {selectedPackage.bookingConfig.durationOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                {selectedPackage.bookingConfig.mode === "hourly-booking" && (
                  <label className="field">
                    <span>
                      {selectedPackage.bookingConfig.videoLabel || "Extra edited videos"}
                    </span>
                    <select
                      value={draft.numberOfVideos}
                      onChange={(event) =>
                        setField("numberOfVideos", event.target.value)
                      }
                    >
                      <option value="0">No extra videos</option>
                      {(selectedPackage.bookingConfig.videoOptions || []).map((count) => (
                        <option value={count} key={count}>
                          {count} {count === 1 ? "video" : "videos"} (
                          {formatNaira(
                            count * Number(selectedPackage.bookingConfig?.videoPrice || 0),
                          )}
                          )
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            )}
          </section>

          <section className="form-section">
            <div className="form-section__heading">
              <span className="form-section__number">02</span>
              <div>
                <h2>Set the date and time</h2>
                <p>
                  {durationMinutes
                    ? `Estimated coverage: ${Math.floor(durationMinutes / 60)}${durationMinutes % 60 ? `h ${durationMinutes % 60}m` : " hours"}.`
                    : "Choose a date and start time to check availability."}
                </p>
              </div>
            </div>

            <div className="booking-fields booking-fields--two">
              <label className="field">
                <span>Event date</span>
                <span className="field__input-wrap">
                  <CalendarDays aria-hidden="true" size={17} />
                  <input
                    required
                    type="date"
                    min={getLocalDate()}
                    value={draft.bookingDate}
                    onChange={(event) => setField("bookingDate", event.target.value)}
                  />
                </span>
              </label>
              <label className="field">
                <span>Start time</span>
                <span className="field__input-wrap">
                  <Clock3 aria-hidden="true" size={17} />
                  <input
                    required
                    type="time"
                    value={draft.startTime}
                    onChange={(event) => setField("startTime", event.target.value)}
                  />
                </span>
              </label>
              {eventTypes.length > 0 && (
                <label className="field">
                  <span>Event type</span>
                  <select
                    required
                    value={draft.eventType === "Booking" ? "" : draft.eventType}
                    onChange={(event) => setField("eventType", event.target.value)}
                  >
                    <option value="">Select your event type</option>
                    {eventTypes.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <div className="availability-row">
              <button
                className="button button--outline"
                type="button"
                disabled={availabilityMutation.isPending}
                onClick={() => void checkAvailability()}
              >
                {availabilityMutation.isPending ? (
                  <>
                    <span className="loading-spinner loading-spinner--small" aria-hidden="true" />
                    Checking…
                  </>
                ) : (
                  "Check availability"
                )}
              </button>
              {availability.message && (
                <p className={`availability-message is-${availability.kind}`} aria-live="polite">
                  {availability.kind === "available" && (
                    <CheckCircle2 aria-hidden="true" size={16} />
                  )}
                  {availability.message}
                </p>
              )}
            </div>
          </section>

          <section className="form-section">
            <div className="form-section__heading">
              <span className="form-section__number">03</span>
              <div>
                <h2>Where should we reach you?</h2>
                <p>We&apos;ll use these details to coordinate your booking.</p>
              </div>
            </div>
            <div className="booking-fields booking-fields--two">
              <label className="field">
                <span>Full name</span>
                <input
                  required
                  autoComplete="name"
                  value={draft.customerName}
                  onChange={(event) => setField("customerName", event.target.value)}
                />
              </label>
              <label className="field">
                <span>Phone number</span>
                <input
                  required
                  type="tel"
                  autoComplete="tel"
                  value={draft.customerPhone}
                  onChange={(event) => setField("customerPhone", event.target.value)}
                />
              </label>
              <label className="field booking-fields__wide">
                <span>Email address</span>
                <input
                  required
                  type="email"
                  autoComplete="email"
                  value={draft.customerEmail}
                  onChange={(event) => setField("customerEmail", event.target.value)}
                />
              </label>
              <label className="field booking-fields__wide">
                <span>Event address</span>
                <textarea
                  required
                  rows={3}
                  value={draft.eventAddress}
                  onChange={(event) => setField("eventAddress", event.target.value)}
                />
              </label>
              <label className="field booking-fields__wide">
                <span>Anything else we should know? <small>Optional</small></span>
                <textarea
                  rows={3}
                  value={draft.additionalNotes}
                  onChange={(event) => setField("additionalNotes", event.target.value)}
                />
              </label>
            </div>
          </section>

          {bookingError && (
            <p className="form-error" role="alert">
              {bookingError}
            </p>
          )}

          <button
            className="button button--dark booking-submit"
            type="submit"
            disabled={bookingMutation.isPending}
          >
            {bookingMutation.isPending ? (
              <>
                <span className="loading-spinner loading-spinner--small" aria-hidden="true" />
                Preparing secure checkout…
              </>
            ) : (
              <>
                Continue to secure checkout <ArrowRight aria-hidden="true" size={17} />
              </>
            )}
          </button>
        </div>

        <aside className="booking-summary">
          <div className="booking-summary__top">
            <span className="eyebrow">Your selection</span>
            <h2>{selectedPackage?.name || "Your shoot"}</h2>
            <p>
              {selectedPackage?.description ||
                "Choose a package and your booking details will appear here."}
            </p>
          </div>
          <div className="booking-summary__line">
            <span>Coverage</span>
            <strong>
              {isTiered && draft.selectedHours
                ? `${draft.selectedHours} hours`
                : selectedPackage?.duration || "To be selected"}
            </strong>
          </div>
          {draft.bookingDate && (
            <div className="booking-summary__line">
              <span>Date and time</span>
              <strong>
                {draft.bookingDate}
                {draft.startTime ? ` · ${draft.startTime}` : ""}
              </strong>
            </div>
          )}
          <div className="booking-summary__total">
            <span>Estimated total</span>
            <strong>{estimate ? formatNaira(estimate) : "Choose a package"}</strong>
          </div>
          <p className="booking-summary__note">
            Final pricing is confirmed securely by our booking system before
            payment.
          </p>
          <div className="booking-summary__secure">
            <LockKeyhole aria-hidden="true" size={16} />
            Secure payment powered by Paystack
          </div>
          <p className="booking-summary__help">
            Need help choosing? <Link to="/contact">Talk to our team</Link>
          </p>
        </aside>
      </form>
    </main>
  );
}
