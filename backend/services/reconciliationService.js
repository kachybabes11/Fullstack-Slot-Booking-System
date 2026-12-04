import db from "../config/db.js";
import { processPaymentCallback } from "./paymentService.js";
import { safeErrorDetails } from "../utils/safeErrorDetails.js";

async function markUnresolvedPaymentsForReview() {
  await db.query(
    `
      UPDATE payments
      SET
        reconciliation_status = 'manual_review',
        reconciliation_reason = COALESCE(
          reconciliation_reason,
          'Payment verification remained unresolved for 24 hours.'
        ),
        updated_at = NOW()
      WHERE status = 'pending'
        AND reconciliation_status <> 'manual_review'
        AND created_at <= NOW() - INTERVAL '24 hours'
    `,
  );
}

async function claimPendingPayments() {
  const client = await db.connect();

  try {
    await client.query("BEGIN");
    const result = await client.query(
      `
        SELECT id, payment_reference, reconciliation_attempts
        FROM payments
        WHERE status = 'pending'
          AND reconciliation_status <> 'manual_review'
          AND (
            reconciliation_status <> 'processing'
            OR last_reconciliation_at < NOW() - INTERVAL '10 minutes'
          )
        ORDER BY created_at ASC
        LIMIT 100
        FOR UPDATE SKIP LOCKED
      `,
    );

    if (result.rows.length) {
      await client.query(
        `
          UPDATE payments
          SET
            reconciliation_status = 'processing',
            reconciliation_attempts = reconciliation_attempts + 1,
            last_reconciliation_at = NOW(),
            updated_at = NOW()
          WHERE id = ANY($1::BIGINT[])
        `,
        [result.rows.map(({ id }) => id)],
      );
    }

    await client.query("COMMIT");
    return result.rows;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      console.error("Could not roll back payment reconciliation claim.");
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function reconcilePendingPayments() {
  await markUnresolvedPaymentsForReview();
  const pendingPayments = await claimPendingPayments();

  for (const payment of pendingPayments) {
    try {
      const result = await processPaymentCallback(payment.payment_reference);

      if (result.success && result.requiresManualReview) {
        continue;
      }

      if (result.success && result.booking) {
        await db.query(
          `
            UPDATE payments
            SET
              reconciliation_status = 'reconciled',
              reconciliation_reason = NULL,
              updated_at = NOW()
            WHERE id = $1
              AND status = 'successful'
              AND reconciliation_status <> 'manual_review'
          `,
          [payment.id],
        );
        continue;
      }

      if (["failed", "abandoned", "reversed", "refunded", "partially_refunded"].includes(result.status)) {
        continue;
      }

      await db.query(
        `
          UPDATE payments
          SET
            reconciliation_status = 'pending',
            updated_at = NOW()
          WHERE id = $1
            AND status = 'pending'
            AND reconciliation_status = 'processing'
        `,
        [payment.id],
      );
    } catch (error) {
      const attempt = Number(payment.reconciliation_attempts || 0) + 1;
      const needsReview = attempt >= 5;

      try {
        await db.query(
          `
            UPDATE payments
            SET
              reconciliation_status = $2,
              reconciliation_reason = CASE
                WHEN $2 = 'manual_review'
                  THEN 'Repeated payment verification or database errors require review.'
                ELSE reconciliation_reason
              END,
              updated_at = NOW()
            WHERE id = $1
              AND status = 'pending'
              AND reconciliation_status = 'processing'
          `,
          [payment.id, needsReview ? "manual_review" : "pending"],
        );
      } catch {
        console.error("Could not persist payment reconciliation failure state.", {
          paymentReference: payment.payment_reference,
        });
      }

      console.error("Payment reconciliation attempt failed.", {
        paymentReference: payment.payment_reference,
        ...safeErrorDetails(error),
      });
    }
  }
}
