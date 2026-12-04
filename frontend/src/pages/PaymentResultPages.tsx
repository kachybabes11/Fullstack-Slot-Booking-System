import { ArrowRight, CircleCheck, CircleX } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { apiRequest } from "../lib/axios";

interface PaymentConfirmationResponse {
  success: boolean;
  confirmation: {
    booking_reference: string;
  };
}

export function PaymentSuccessPage() {
  const [searchParams] = useSearchParams();
  const bookingReference = searchParams.get("bookingReference") || "";
  const paymentReference = searchParams.get("reference");
  const isDuplicateCharge = searchParams.get("review") === "duplicate";
  const confirmationQuery = useQuery({
    queryKey: ["payment-confirmation", bookingReference],
    queryFn: () =>
      apiRequest<PaymentConfirmationResponse>(
        `payments/confirmation/${encodeURIComponent(bookingReference)}`,
      ),
    enabled: Boolean(bookingReference),
    retry: 2,
  });

  if (!bookingReference || confirmationQuery.isError) {
    return (
      <main className="page-container page-section">
        <section className="state-card payment-result" role="alert">
          <CircleX className="payment-result__icon payment-result__icon--failure" aria-hidden="true" />
          <h1>We couldn&apos;t confirm your booking.</h1>
          <p>
            If your account was charged, please contact us before trying to pay
            again.
          </p>
          <Link className="button button--dark" to="/contact">
            Contact us <ArrowRight aria-hidden="true" size={16} />
          </Link>
        </section>
      </main>
    );
  }

  if (confirmationQuery.isLoading || !confirmationQuery.data) {
    return (
      <main className="page-container page-section">
        <section className="state-card" role="status">
          <span className="loading-spinner" aria-hidden="true" />
          <p>Verifying your booking confirmation…</p>
        </section>
      </main>
    );
  }

  return (
    <main className="page-container page-section">
      <section className="state-card payment-result">
        <CircleCheck className="payment-result__icon payment-result__icon--success" aria-hidden="true" />
        <span className="eyebrow">Payment confirmed</span>
        <h1>Your booking is confirmed.</h1>
        <p>
          We&apos;ve verified your payment and reserved your session. Keep this
          booking reference for your records.
        </p>
        {isDuplicateCharge && (
          <p role="alert">
            We also detected another successful charge for this booking. Please
            contact us with this payment reference so we can resolve the duplicate.
          </p>
        )}
        {isDuplicateCharge && paymentReference && (
          <p className="payment-result__reference">
            Additional payment reference: <strong>{paymentReference}</strong>
          </p>
        )}
        <p className="payment-result__reference">
          Booking reference:{" "}
          <strong>{confirmationQuery.data.confirmation.booking_reference}</strong>
        </p>
        <Link className="button button--dark" to="/">
          Back to home <ArrowRight aria-hidden="true" size={16} />
        </Link>
        {isDuplicateCharge && <Link to="/contact">Contact us</Link>}
      </section>
    </main>
  );
}

export function PaymentFailurePage() {
  const [searchParams] = useSearchParams();
  const reference = searchParams.get("reference");
  const status = searchParams.get("status");
  const paymentReceived = status === "payment_received_review";
  const isPending = !paymentReceived &&
    !["failed", "abandoned", "reversed", "refunded", "partially_refunded"].includes(status || "");

  return (
    <main className="page-container page-section">
      <section className="state-card payment-result" role="alert">
        <CircleX className="payment-result__icon payment-result__icon--failure" aria-hidden="true" />
        <span className="eyebrow">Payment not confirmed</span>
        <h1>
          {paymentReceived
            ? "Your payment needs a booking review."
            : isPending
              ? "We couldn’t verify your payment yet."
              : "Payment wasn’t completed."}
        </h1>
        <p>
          {paymentReceived
            ? "Paystack confirmed that you paid, but we couldn’t safely confirm the booking. Please don’t pay again; contact us with your payment reference so we can resolve this."
            : isPending
              ? "If Paystack charged you, please don’t pay again yet. Contact us with your payment reference so we can check it."
              : "No booking was confirmed for this payment. You can try booking again."}
        </p>
        {reference && (
          <p className="payment-result__reference">
            Payment reference: <strong>{reference}</strong>
          </p>
        )}
        <div className="payment-result__actions">
          <Link className="button button--dark" to="/bookings">
            {isPending ? "Return to bookings" : "Try booking again"}
            <ArrowRight aria-hidden="true" size={16} />
          </Link>
          {(isPending || paymentReceived) && <Link to="/contact">Contact us</Link>}
        </div>
      </section>
    </main>
  );
}
