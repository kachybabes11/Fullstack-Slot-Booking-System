import {
  initializePayment,
  processPaymentCallback,
  processSuccessfulPayment,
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

  return res.redirect(303, `http://localhost:5173${destination}`);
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

    if (!result.booking?.booking_reference) {
      throw new Error("Payment was verified, but the booking could not be loaded.");
    }

    return redirectToPaymentResult(res, "/payment/success", {
      bookingReference: result.booking.booking_reference,
    });
  } catch (error) {
    console.error(`Payment callback failed for ${reference}:`, error);
    return redirectToPaymentResult(res, "/payment/failed", {
      reference,
      status: "verification_pending",
    });
  }
}

export async function paystackWebhookController(req, res, next) {
  try {
    const signature = req.headers["x-paystack-signature"];
    if (!req.rawBody) return res.status(400).send("Raw webhook body unavailable.");
    if (!verifyPaystackWebhookSignature(req.rawBody, signature)) {
      return res.status(401).send("Invalid webhook signature.");
    }
    if (req.body.event === "charge.success" && req.body.data?.reference) {
      await processSuccessfulPayment(req.body.data.reference);
    }
    return res.sendStatus(200);
  } catch (error) {
    console.error("Paystack webhook error:", error);
    return res.sendStatus(500);
  }
}
