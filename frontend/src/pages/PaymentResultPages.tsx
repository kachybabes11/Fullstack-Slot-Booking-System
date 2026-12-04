import { ArrowRight, CircleCheck, CircleX } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";

export function PaymentSuccessPage() {
  const [searchParams] = useSearchParams();
  const bookingReference = searchParams.get("bookingReference");

  if (!bookingReference) {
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
        <p className="payment-result__reference">
          Booking reference: <strong>{bookingReference}</strong>
        </p>
        <Link className="button button--dark" to="/">
          Back to home <ArrowRight aria-hidden="true" size={16} />
        </Link>
      </section>
    </main>
  );
}

export function PaymentFailurePage() {
  const [searchParams] = useSearchParams();
  const reference = searchParams.get("reference");
  const status = searchParams.get("status");
  const isPending = !["failed", "abandoned", "reversed"].includes(status || "");

  return (
    <main className="page-container page-section">
      <section className="state-card payment-result" role="alert">
        <CircleX className="payment-result__icon payment-result__icon--failure" aria-hidden="true" />
        <span className="eyebrow">Payment not confirmed</span>
        <h1>{isPending ? "We couldn’t verify your payment yet." : "Payment wasn’t completed."}</h1>
        <p>
          {isPending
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
          {isPending && <Link to="/contact">Contact us</Link>}
        </div>
      </section>
    </main>
  );
}
