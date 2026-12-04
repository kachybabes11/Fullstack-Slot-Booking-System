import db from "../config/db.js";
import crypto from "crypto";

import paystack from "../config/paystack.js";
import { assertSlotAvailable } from "./availabilityService.js";
import { createBookingFromHold } from "../models/bookingModel.js";
import { createPayment } from "../models/paymentModel.js";

import { generatePaymentReference } from "../utils/paymentReference.js";

function getPaymentCallbackUrl() {
  const callbackUrl = process.env.PAYSTACK_CALLBACK_URL?.trim();
  if (callbackUrl) return callbackUrl;

  throw new Error(
    "PAYSTACK_CALLBACK_URL is required to receive Paystack payment confirmations.",
  );
}

export async function initializePayment({ holdToken }) {
  const client = await db.connect();
  let transactionOpen = false;

  try {
    await client.query("BEGIN");
    transactionOpen = true;

    const holdResult = await client.query(
      `
        SELECT *
        FROM booking_holds
        WHERE hold_token = $1
        FOR UPDATE
      `,
      [holdToken],
    );
    const hold = holdResult.rows[0];

    if (
      !hold ||
      hold.status !== "active" ||
      new Date(hold.expires_at).getTime() <= Date.now()
    ) {
      const error = new Error("This booking hold has expired or does not exist.");
      error.statusCode = 409;
      throw error;
    }

    const attemptsResult = await client.query(
      `
        SELECT *
        FROM payments
        WHERE hold_token = $1
        ORDER BY created_at DESC, id DESC
        FOR UPDATE
      `,
      [holdToken],
    );
    const attempts = attemptsResult.rows;
    const unresolvedAttempt = attempts.find(
      (attempt) =>
        attempt.status === "successful" ||
        attempt.reconciliation_status === "manual_review",
    );

    if (unresolvedAttempt) {
      const error = new Error(
        "A payment for this booking needs review. Please contact us before trying again.",
      );
      error.statusCode = 409;
      throw error;
    }

    const pendingAttempt = attempts.find((attempt) => attempt.status === "pending");
    if (pendingAttempt) {
      const metadata =
        typeof pendingAttempt.metadata === "string"
          ? JSON.parse(pendingAttempt.metadata)
          : pendingAttempt.metadata || {};
      const authorizationUrl = metadata.authorizationUrl;

      if (typeof authorizationUrl !== "string" || !authorizationUrl) {
        await client.query(
          `
            UPDATE payments
            SET
              reconciliation_status = 'manual_review',
              reconciliation_reason = 'Pending payment has no stored authorization URL.',
              updated_at = NOW()
            WHERE id = $1
          `,
          [pendingAttempt.id],
        );
        await client.query("COMMIT");
        transactionOpen = false;

        const error = new Error(
          "Your existing payment attempt needs review. Please contact us before trying again.",
        );
        error.statusCode = 409;
        throw error;
      }

      await client.query("COMMIT");
      transactionOpen = false;
      return {
        reference: pendingAttempt.payment_reference,
        authorizationUrl,
        amount: Number(pendingAttempt.amount),
        currency: pendingAttempt.currency,
        expiresAt: hold.expires_at,
      };
    }

    const amount = Number(hold.total_amount);
    if (!Number.isSafeInteger(amount) || amount <= 0 || hold.currency !== "NGN") {
      throw new Error("Invalid booking amount or currency.");
    }

    const reference = generatePaymentReference();
    const response = await paystack.post("/transaction/initialize", {
      email: hold.customer_email,
      amount: amount * 100,
      currency: hold.currency,
      reference,
      callback_url: getPaymentCallbackUrl(),
      metadata: {
        holdToken,
        packageSlug: hold.package_slug,
        bookingDate: hold.booking_date,
        startTime: hold.start_time,
      },
    });

    const payment = response.data?.data;
    if (typeof payment?.authorization_url !== "string" || !payment.authorization_url) {
      throw new Error("Paystack payment initialization returned no authorization URL.");
    }

    await createPayment(client, {
      holdToken,
      paymentReference: reference,
      amount,
      currency: hold.currency,
      status: "pending",
      metadata: {
        authorizationUrl: payment.authorization_url,
      },
    });

    await client.query("COMMIT");
    transactionOpen = false;

    return {
      reference,
      authorizationUrl: payment.authorization_url,
      accessCode: payment.access_code,
      amount,
      currency: hold.currency,
      expiresAt: hold.expires_at,
    };
  } catch (error) {
    if (transactionOpen) {
      try {
        await client.query("ROLLBACK");
      } catch {
        console.error("Could not roll back payment initialization transaction.");
      }
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function verifyPaystackTransaction(reference) {
  const response = await paystack.get(
    `/transaction/verify/${encodeURIComponent(reference)}`,
  );

  const data = response.data?.data;

  if (!data) {
    throw new Error("Paystack returned no transaction data.");
  }

  return data;
}

export function verifyPaystackWebhookSignature(rawBody, signature) {
  if (!signature) {
    return false;
  }

  const expectedSignature = crypto
    .createHmac("sha512", process.env.PAYSTACK_SECRET_KEY)
    .update(rawBody)
    .digest("hex");

  const actual = Buffer.from(String(signature));
  const expected = Buffer.from(expectedSignature);
  return actual.length === expected.length && crypto.timingSafeEqual(expected, actual);
}

function getTransactionMismatch(payment, transaction) {
  if (transaction.reference !== payment.payment_reference) {
    return "Verified transaction reference does not match the payment record.";
  }

  const expectedAmount = Number(payment.amount) * 100;
  if (
    !Number.isSafeInteger(expectedAmount) ||
    Number(transaction.amount) !== expectedAmount
  ) {
    return "Verified transaction amount does not match the payment record.";
  }

  if (transaction.currency !== payment.currency) {
    return "Verified transaction currency does not match the payment record.";
  }

  if (transaction.metadata?.holdToken !== payment.hold_token) {
    return "Verified transaction metadata does not match the booking hold.";
  }

  return null;
}

async function markPaymentForReview(
  client,
  payment,
  transaction,
  reason,
  { bookingId = null, markSuccessful = true } = {},
) {
  const transactionMatchesReference =
    markSuccessful &&
    transaction.status === "success" &&
    transaction.reference === payment.payment_reference;

  await client.query(
    `
      UPDATE payments
      SET
        status = CASE WHEN $2 THEN 'successful' ELSE status END,
        booking_id = COALESCE($3, booking_id),
        paystack_transaction_id = CASE
          WHEN $2 THEN COALESCE($4, paystack_transaction_id)
          ELSE paystack_transaction_id
        END,
        gateway_response = COALESCE($5, gateway_response),
        channel = COALESCE($6, channel),
        paid_at = CASE
          WHEN $2 THEN COALESCE(paid_at, NOW())
          ELSE paid_at
        END,
        verified_at = NOW(),
        reconciliation_status = 'manual_review',
        reconciliation_reason = $7,
        updated_at = NOW()
      WHERE id = $1
    `,
    [
      payment.id,
      transactionMatchesReference,
      bookingId,
      transactionMatchesReference ? transaction.id || null : null,
      transaction.gateway_response || null,
      transaction.channel || null,
      reason,
    ],
  );
}

async function lockPaymentContext(client, reference) {
  const paymentIdentity = await client.query(
    `
      SELECT hold_token
      FROM payments
      WHERE payment_reference = $1
    `,
    [reference],
  );
  const identity = paymentIdentity.rows[0];

  if (!identity) {
    return { payment: null, hold: null };
  }

  let hold = null;
  if (identity.hold_token) {
    const holdResult = await client.query(
      `
        SELECT *
        FROM booking_holds
        WHERE hold_token = $1
        FOR UPDATE
      `,
      [identity.hold_token],
    );
    hold = holdResult.rows[0] || null;
  }

  const paymentResult = await client.query(
    `
      SELECT *
      FROM payments
      WHERE payment_reference = $1
      FOR UPDATE
    `,
    [reference],
  );

  return {
    payment: paymentResult.rows[0] || null,
    hold,
  };
}

async function findBookingByHold(client, holdToken) {
  const result = await client.query(
    `
      SELECT *
      FROM bookings
      WHERE hold_token = $1
      LIMIT 1
    `,
    [holdToken],
  );
  return result.rows[0] || null;
}

async function processVerifiedSuccessfulPayment(reference, paystackTransaction) {
  if (paystackTransaction.status !== "success") {
    throw new Error("Payment has not been completed.");
  }

  const client = await db.connect();
  let transactionOpen = false;

  try {
    await client.query("BEGIN");
    transactionOpen = true;

    const { payment, hold } = await lockPaymentContext(client, reference);
    if (!payment) {
      throw new Error("Payment record not found.");
    }

    const mismatch = getTransactionMismatch(payment, paystackTransaction);
    if (mismatch) {
      await markPaymentForReview(client, payment, paystackTransaction, mismatch);
      await client.query("COMMIT");
      transactionOpen = false;
      return { requiresManualReview: true, reason: mismatch };
    }

    if (["reversed", "refunded", "partially_refunded", "disputed"].includes(payment.status)) {
      const reason =
        payment.reconciliation_reason ||
        `Payment is already marked ${payment.status}.`;
      await markPaymentForReview(client, payment, paystackTransaction, reason, {
        bookingId: payment.booking_id,
        markSuccessful: false,
      });
      await client.query("COMMIT");
      transactionOpen = false;
      return { requiresManualReview: true, reason };
    }

    if (payment.status === "successful" && payment.booking_id) {
      const bookingResult = await client.query(
        "SELECT * FROM bookings WHERE id = $1 LIMIT 1",
        [payment.booking_id],
      );
      const booking = bookingResult.rows[0] || null;
      if (!booking) {
        const reason = "Successful payment points to a missing booking.";
        await markPaymentForReview(client, payment, paystackTransaction, reason);
        await client.query("COMMIT");
        transactionOpen = false;
        return { requiresManualReview: true, reason };
      }

      await client.query("COMMIT");
      transactionOpen = false;
      return {
        alreadyProcessed: true,
        bookingId: payment.booking_id,
        booking,
        duplicateSuccessfulPayment:
          payment.reconciliation_reason === "Duplicate successful payment for an already-paid booking.",
        requiresManualReview: payment.reconciliation_status === "manual_review",
      };
    }

    if (
      payment.status === "successful" &&
      payment.reconciliation_status === "manual_review"
    ) {
      const reason =
        payment.reconciliation_reason || "Successful payment needs manual review.";
      await client.query("COMMIT");
      transactionOpen = false;
      return { requiresManualReview: true, reason };
    }

    if (!hold) {
      const reason = "Successful payment has no matching booking hold.";
      await markPaymentForReview(client, payment, paystackTransaction, reason);
      await client.query("COMMIT");
      transactionOpen = false;
      return { requiresManualReview: true, reason };
    }

    if (hold.status === "converted") {
      const booking = await findBookingByHold(client, hold.hold_token);
      if (!booking) {
        const reason = "Converted booking hold has no booking record.";
        await markPaymentForReview(client, payment, paystackTransaction, reason);
        await client.query("COMMIT");
        transactionOpen = false;
        return { requiresManualReview: true, reason };
      }

      if (booking.payment_reference !== reference) {
        const reason =
          "Duplicate successful payment for an already-paid booking.";
        await markPaymentForReview(client, payment, paystackTransaction, reason, {
          bookingId: booking.id,
        });
        await client.query("COMMIT");
        transactionOpen = false;
        return {
          booking,
          duplicateSuccessfulPayment: true,
          requiresManualReview: true,
          reason,
        };
      }

      await client.query(
        `
          UPDATE payments
          SET
            status = 'successful',
            booking_id = $1,
            paystack_transaction_id = $2,
            gateway_response = $3,
            channel = $4,
            paid_at = COALESCE(paid_at, NOW()),
            verified_at = NOW(),
            reconciliation_status = 'not_required',
            reconciliation_reason = NULL,
            updated_at = NOW()
          WHERE id = $5
        `,
        [
          booking.id,
          paystackTransaction.id || null,
          paystackTransaction.gateway_response || null,
          paystackTransaction.channel || null,
          payment.id,
        ],
      );
      await client.query("COMMIT");
      transactionOpen = false;
      return { alreadyProcessed: true, booking };
    }

    if (!["active", "expired"].includes(hold.status)) {
      const reason = `Booking hold has an unsupported status (${hold.status}).`;
      await markPaymentForReview(client, payment, paystackTransaction, reason);
      await client.query("COMMIT");
      transactionOpen = false;
      return { requiresManualReview: true, reason };
    }

    const selectedEvents = Array.isArray(hold.selected_wedding_events)
      ? hold.selected_wedding_events
      : JSON.parse(hold.selected_wedding_events || "[]");
    const eventDates =
      typeof hold.selected_event_dates === "string"
        ? JSON.parse(hold.selected_event_dates || "{}")
        : hold.selected_event_dates || {};
    const eventTimes =
      typeof hold.selected_event_times === "string"
        ? JSON.parse(hold.selected_event_times || "{}")
        : hold.selected_event_times || {};

    try {
      await assertSlotAvailable(client, {
        bookingDate: hold.booking_date,
        startTime: hold.start_time,
        endTime: hold.end_time,
        excludeHoldToken: hold.hold_token,
      });
      for (const event of selectedEvents) {
        const eventTime = eventTimes[event];
        const [hours, minutes] = String(eventTime || "").split(":").map(Number);
        const eventEndTime = `${String(Math.floor((hours * 60 + minutes + 60) / 60) % 24).padStart(2, "0")}:${String((minutes + 60) % 60).padStart(2, "0")}:00`;
        await assertSlotAvailable(client, {
          bookingDate: eventDates[event],
          startTime: eventTime,
          endTime: eventEndTime,
          excludeHoldToken: hold.hold_token,
        });
      }
    } catch (error) {
      if (Number(error?.statusCode) < 400 || Number(error?.statusCode) >= 500) {
        throw error;
      }

      const reason = `Payment succeeded but the booking slot is no longer available: ${error.message}`;
      await markPaymentForReview(client, payment, paystackTransaction, reason);
      await client.query("COMMIT");
      transactionOpen = false;
      return { requiresManualReview: true, reason };
    }

    const booking = await createBookingFromHold(
      client,
      hold,
      reference,
    );
    if (!booking) {
      const existingBooking = await findBookingByHold(client, hold.hold_token);
      if (existingBooking && existingBooking.payment_reference !== reference) {
        const reason =
          "Duplicate successful payment for an already-paid booking.";
        await markPaymentForReview(
          client,
          payment,
          paystackTransaction,
          reason,
          { bookingId: existingBooking.id },
        );
        await client.query("COMMIT");
        transactionOpen = false;
        return {
          booking: existingBooking,
          duplicateSuccessfulPayment: true,
          requiresManualReview: true,
          reason,
        };
      }
      if (!existingBooking) {
        throw new Error("Unable to create booking from successful payment.");
      }
    }

    const confirmedBooking =
      booking || (await findBookingByHold(client, hold.hold_token));
    if (!confirmedBooking) {
      throw new Error("Unable to load booking created for successful payment.");
    }

    const holdUpdate = await client.query(
      `
        UPDATE booking_holds
        SET
          status = 'converted',
          updated_at = NOW()
        WHERE hold_token = $1
          AND status IN ('active', 'expired')
        RETURNING hold_token
      `,
      [hold.hold_token],
    );
    if (holdUpdate.rowCount !== 1) {
      throw new Error("Booking hold could not be converted.");
    }

    await client.query(
      `
        UPDATE payments
        SET
          status = 'successful',
          booking_id = $1,
          paystack_transaction_id = $2,
          gateway_response = $3,
          channel = $4,
          paid_at = COALESCE(paid_at, NOW()),
          verified_at = NOW(),
          reconciliation_status = 'not_required',
          reconciliation_reason = NULL,
          updated_at = NOW()
        WHERE id = $5
      `,
      [
        confirmedBooking.id,
        paystackTransaction.id || null,
        paystackTransaction.gateway_response || null,
        paystackTransaction.channel || null,
        payment.id,
      ],
    );

    await client.query("COMMIT");
    transactionOpen = false;
    return { alreadyProcessed: false, booking: confirmedBooking };
  } catch (error) {
    if (transactionOpen) {
      try {
        await client.query("ROLLBACK");
      } catch {
        console.error("Could not roll back payment confirmation transaction.");
      }
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function processSuccessfulPayment(reference) {
  const paystackTransaction = await verifyPaystackTransaction(reference);
  return processVerifiedSuccessfulPayment(reference, paystackTransaction);
}

export async function processPaymentCallback(reference) {
  const paystackTransaction = await verifyPaystackTransaction(reference);
  const status = String(paystackTransaction.status || "pending").toLowerCase();

  if (paystackTransaction.reference !== reference) {
    await db.query(
      `
        UPDATE payments
        SET
          reconciliation_status = 'manual_review',
          reconciliation_reason = 'Paystack verification returned a different transaction reference.',
          updated_at = NOW()
        WHERE payment_reference = $1
          AND status = 'pending'
          AND reconciliation_status <> 'manual_review'
      `,
      [reference],
    );
    return { success: false, status: "verification_mismatch" };
  }

  if (status === "success") {
    return {
      success: true,
      ...(await processVerifiedSuccessfulPayment(reference, paystackTransaction)),
    };
  }

  if (["reversed", "refunded", "partially_refunded"].includes(status)) {
    await recordPaystackPaymentIssue(reference, {
      status,
      reason: `Paystack transaction verification reported ${status}.`,
    });
  } else {
    const isTerminalFailure = ["failed", "abandoned"].includes(status);
    await db.query(
      `
        UPDATE payments
        SET
          status = CASE WHEN $2 THEN 'failed' ELSE status END,
          reconciliation_status = CASE
            WHEN $2 THEN 'not_required'
            ELSE 'pending'
          END,
          reconciliation_reason = CASE
            WHEN $2 THEN $3
            ELSE reconciliation_reason
          END,
          gateway_response = COALESCE($4, gateway_response),
          channel = COALESCE($5, channel),
          verified_at = NOW(),
          updated_at = NOW()
        WHERE payment_reference = $1
          AND status NOT IN ('successful', 'reversed', 'refunded', 'partially_refunded')
      `,
      [
        reference,
        isTerminalFailure,
        isTerminalFailure ? `Paystack transaction status: ${status}.` : null,
        paystackTransaction.gateway_response || null,
        paystackTransaction.channel || null,
      ],
    );
  }

  return { success: false, status };
}

export async function recordPaystackPaymentIssue(
  reference,
  { status, reason, refundAmount },
) {
  const client = await db.connect();
  let transactionOpen = false;

  try {
    await client.query("BEGIN");
    transactionOpen = true;
    const { payment } = await lockPaymentContext(client, reference);

    if (!payment) {
      await client.query("COMMIT");
      transactionOpen = false;
      return false;
    }

    const allowedStatuses = new Set([
      "disputed",
      "reversed",
      "refunded",
      "partially_refunded",
      "refund_processed",
    ]);
    if (!allowedStatuses.has(status)) {
      throw new Error("Unsupported Paystack payment issue status.");
    }

    let paymentStatus = status;
    let reviewReason = reason;
    if (status === "refund_processed") {
      const expectedRefundAmount = Number(payment.amount) * 100;
      if (!Number.isSafeInteger(refundAmount) || refundAmount <= 0) {
        paymentStatus = "disputed";
        reviewReason = "Paystack refund amount was missing or invalid; review required.";
      } else if (refundAmount === expectedRefundAmount) {
        paymentStatus = "refunded";
      } else if (refundAmount < expectedRefundAmount) {
        paymentStatus = "partially_refunded";
      } else {
        paymentStatus = "disputed";
        reviewReason = "Paystack refund amount exceeded the original payment; review required.";
      }
    }

    await client.query(
      `
        UPDATE payments
        SET
          status = $1,
          reconciliation_status = 'manual_review',
          reconciliation_reason = $2,
          updated_at = NOW()
        WHERE id = $3
      `,
      [paymentStatus, reviewReason, payment.id],
    );

    if (payment.booking_id) {
      await client.query(
        `
          UPDATE bookings
          SET
            payment_status = $1,
            updated_at = NOW()
          WHERE id = $2
        `,
        [paymentStatus, payment.booking_id],
      );
    }

    await client.query("COMMIT");
    transactionOpen = false;
    return true;
  } catch (error) {
    if (transactionOpen) {
      try {
        await client.query("ROLLBACK");
      } catch {
        console.error("Could not roll back payment issue transaction.");
      }
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function getPaymentConfirmation(bookingReference) {
  const result = await db.query(
    `
      SELECT booking.booking_reference
      FROM bookings AS booking
      JOIN payments AS payment
        ON payment.booking_id = booking.id
      WHERE booking.booking_reference = $1
        AND booking.status = 'confirmed'
        AND booking.payment_status = 'paid'
        AND payment.status = 'successful'
        AND payment.reconciliation_status <> 'manual_review'
      LIMIT 1
    `,
    [bookingReference],
  );

  return result.rows[0] || null;
}
