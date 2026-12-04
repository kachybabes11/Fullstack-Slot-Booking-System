import { reconcilePendingPayments } from "../services/reconciliationService.js";
import { safeErrorDetails } from "../utils/safeErrorDetails.js";

export async function runPaymentReconciliation() {
  try {
    console.log("Running payment reconciliation...");

    await reconcilePendingPayments();

    console.log("Payment reconciliation complete.");
  } catch (error) {
    console.error("Payment reconciliation failed.", safeErrorDetails(error));
  }
}
