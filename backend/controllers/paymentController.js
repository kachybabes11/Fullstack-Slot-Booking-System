import {
  initializePayment,
  getPaymentConfirmation,
  processPaymentCallback,
  processSuccessfulPayment,
  recordPaystackPaymentIssue,
  verifyPaystackWebhookSignature,
} from "../services/paymentService.js";

function redirectToPaymentResult(res, path, query = {}) {
  const queryString = new URLSearchParams(
    Object.entries(query).filter(([, value]) => value !== undefined && value !== ""),
  ).toString();
  const destination = `${path}${queryString ? `?${queryString}` : ""}`;
  const frontendUrl = process.env.FRONTEND_URL?.trim();

  if (frontendUrl) {
    return res.redirect(303, new URL(destination, frontendUrl).toString());
  }

  if (process.env.NODE_ENV === "production") {
    return res.redirect(303, destination);
  }

  throw new Error("FRONTEND_URL is required for payment result redirects.");
}

export async function initializePaymentController(req, res, next) {
  try {
    const { holdToken } = req.body;
    if (!holdToken) {
      return res.status(400).json({ success: false, message: "Booking hold token is required." });
    }
    const payment = await initializePayment({ holdToken });
    return res.status(200).json({ success: true, payment });
  } catch (error) {
    return next(error);
  }
}

export async function paymentCallbackController(req, res) {
  const reference = String(
    req.query.reference || req.query.trxref || "",
  ).trim();

  if (!reference) {
    return redirectToPaymentResult(res, "/payment/failed", {
      status: "missing_reference",
    });
  }

  try {
    const result = await processPaymentCallback(reference);
    if (!result.success) {
      return redirectToPaymentResult(res, "/payment/failed", {
        reference,
        status: result.status,
      });
    }

    if (result.duplicateSuccessfulPayment && result.booking?.booking_reference) {
      return redirectToPaymentResult(res, "/payment/success", {
        bookingReference: result.booking.booking_reference,
        reference,
        review: "duplicate",
      });
    }

    if (result.requiresManualReview) {
      return redirectToPaymentResult(res, "/payment/failed", {
        reference,
        status: "payment_received_review",
      });
    }

    if (!result.booking?.booking_reference) {
      return redirectToPaymentResult(res, "/payment/failed", {
        reference,
        status: "verification_pending",
      });
    }

    return redirectToPaymentResult(res, "/payment/success", {
      bookingReference: result.booking.booking_reference,
    });
  } catch (error) {
    console.error("Payment callback verification or processing failed.", {
      code: error?.code,
      httpStatus: error?.response?.status,
    });
    return redirectToPaymentResult(res, "/payment/failed", {
      reference,
      status: "verification_pending",
    });
  }
}

export async function paymentConfirmationController(req, res, next) {
  try {
    const bookingReference = String(req.params.bookingReference || "").trim();
    if (!bookingReference) {
      return res.status(400).json({
        success: false,
        message: "Booking reference is required.",
      });
    }

    const confirmation = await getPaymentConfirmation(bookingReference);
    if (!confirmation) {
      return res.status(404).json({
        success: false,
        message: "Payment confirmation was not found.",
      });
    }

    return res.json({ success: true, confirmation });
  } catch (error) {
    return next(error);
  }
}

export async function paystackWebhookController(req, res) {
  try {
    const signature = req.headers["x-paystack-signature"];
    if (!req.rawBody) return res.status(400).send("Raw webhook body unavailable.");
    if (!verifyPaystackWebhookSignature(req.rawBody, signature)) {
      return res.status(401).send("Invalid webhook signature.");
    }

    const event = String(req.body.event || "");
    const data = req.body.data || {};
    const reference = String(
      data.reference ||
        data.transaction?.reference ||
        data.transaction_reference ||
        "",
    ).trim();

    if (event === "charge.success") {
      if (!reference) return res.status(400).send("Payment reference unavailable.");
      await processSuccessfulPayment(reference);
    } else if (
      [
        "charge.reversed",
        "charge.dispute.create",
        "charge.dispute.resolve",
        "refund.processed",
      ].includes(event)
    ) {
      if (!reference) return res.status(400).send("Payment reference unavailable.");
      const status =
        event === "charge.dispute.create" || event === "charge.dispute.resolve"
          ? "disputed"
          : event === "refund.processed"
            ? "refund_processed"
            : "reversed";
      await recordPaystackPaymentIssue(reference, {
        status,
        reason: `Paystack event requires review: ${event}.`,
        refundAmount: Number(data.amount),
      });
    }

    return res.sendStatus(200);
  } catch (error) {
    console.error("Paystack webhook processing failed.", {
      code: error?.code,
      httpStatus: error?.response?.status,
    });
    return res.sendStatus(500);
  }
}
