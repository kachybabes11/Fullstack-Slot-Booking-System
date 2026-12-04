import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, test } from "node:test";
import db from "../config/db.js";
import paystack from "../config/paystack.js";
import {
  getPaymentConfirmation,
  initializePayment,
  processPaymentCallback,
  processSuccessfulPayment,
  recordPaystackPaymentIssue,
  verifyPaystackWebhookSignature,
} from "../services/paymentService.js";
import {
  createFakePaymentStore,
  mockPaymentDependencies,
  successfulTransaction,
} from "./helpers/fakePaymentStore.js";

process.env.GOOGLE_CLIENT_ID = "";
process.env.GOOGLE_CLIENT_SECRET = "";
process.env.FRONTEND_URL = "http://localhost:5173";
process.env.CORS_ORIGINS = "http://localhost:5173";

const { default: app } = await import("../app.js");
let server;
let baseUrl;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

function setTestEnvironment(t, name, value) {
  const previous = process.env[name];
  process.env[name] = value;
  t.after(() => {
    if (previous === undefined) delete process.env[name];
    else process.env[name] = previous;
  });
}

function paymentFor(store, reference = "BKPAY-TEST-1") {
  return store.state.payments.get(reference);
}

function makeWebhookSignature(secret, rawBody) {
  return crypto.createHmac("sha512", secret).update(rawBody).digest("hex");
}

function postWebhook(rawBody, signature) {
  return fetch(`${baseUrl}/api/payments/webhook`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-paystack-signature": signature,
    },
    body: rawBody,
  });
}

test("valid successful payment creates one paid confirmed booking", async (t) => {
  const store = createFakePaymentStore();
  const payment = paymentFor(store);
  mockPaymentDependencies(t, store, {
    transactions: {
      [payment.payment_reference]: successfulTransaction(payment),
    },
  });

  const result = await processSuccessfulPayment(payment.payment_reference);

  assert.equal(result.booking.payment_status, "paid");
  assert.equal(result.booking.status, "confirmed");
  assert.equal(store.state.bookings.length, 1);
  assert.equal(paymentFor(store).status, "successful");
});

test("failed and abandoned transactions are recorded as failed", async (t) => {
  for (const status of ["failed", "abandoned"]) {
    await t.test(status, async (t) => {
      const store = createFakePaymentStore();
      const payment = paymentFor(store);
      mockPaymentDependencies(t, store, {
        transactions: {
          [payment.payment_reference]: {
            ...successfulTransaction(payment),
            status,
          },
        },
      });

      const result = await processPaymentCallback(payment.payment_reference);

      assert.equal(result.success, false);
      assert.equal(paymentFor(store).status, "failed");
      assert.equal(store.state.bookings.length, 0);
    });
  }
});

test("pending transactions stay pending for reconciliation", async (t) => {
  const store = createFakePaymentStore();
  const payment = paymentFor(store);
  mockPaymentDependencies(t, store, {
    transactions: {
      [payment.payment_reference]: {
        ...successfulTransaction(payment),
        status: "pending",
      },
    },
  });

  const result = await processPaymentCallback(payment.payment_reference);

  assert.equal(result.success, false);
  assert.equal(result.status, "pending");
  assert.equal(paymentFor(store).status, "pending");
  assert.equal(paymentFor(store).reconciliation_status, "pending");
});

test("callback verification rejects a mismatched reference", async (t) => {
  const store = createFakePaymentStore();
  const payment = paymentFor(store);
  mockPaymentDependencies(t, store, {
    transactions: {
      [payment.payment_reference]: successfulTransaction(payment, {
        reference: "some-other-reference",
      }),
    },
  });

  const result = await processPaymentCallback(payment.payment_reference);

  assert.equal(result.success, false);
  assert.equal(result.status, "verification_mismatch");
  assert.equal(paymentFor(store).status, "pending");
  assert.equal(paymentFor(store).reconciliation_status, "manual_review");
});

test("amount, currency, and metadata mismatches are persisted for review", async (t) => {
  const cases = [
    { name: "amount", override: { amount: 1 } },
    { name: "currency", override: { currency: "USD" } },
    { name: "metadata", override: { metadata: { holdToken: "wrong-hold" } } },
  ];

  for (const scenario of cases) {
    await t.test(scenario.name, async (t) => {
      const store = createFakePaymentStore();
      const payment = paymentFor(store);
      mockPaymentDependencies(t, store, {
        transactions: {
          [payment.payment_reference]: successfulTransaction(
            payment,
            scenario.override,
          ),
        },
      });

      const result = await processPaymentCallback(payment.payment_reference);

      assert.equal(result.requiresManualReview, true, scenario.name);
      assert.equal(paymentFor(store).status, "successful", scenario.name);
      assert.equal(
        paymentFor(store).reconciliation_status,
        "manual_review",
        scenario.name,
      );
      assert.equal(store.state.bookings.length, 0, scenario.name);
    });
  }
});

test("repeated callback verification creates only one booking", async (t) => {
  const store = createFakePaymentStore();
  const payment = paymentFor(store);
  mockPaymentDependencies(t, store, {
    transactions: {
      [payment.payment_reference]: successfulTransaction(payment),
    },
  });

  const first = await processPaymentCallback(payment.payment_reference);
  const second = await processPaymentCallback(payment.payment_reference);

  assert.equal(first.booking.booking_reference, second.booking.booking_reference);
  assert.equal(second.alreadyProcessed, true);
  assert.equal(store.state.bookings.length, 1);
});

test("concurrent payment initialization reuses one Paystack attempt", async (t) => {
  const store = createFakePaymentStore({ payments: [] });
  let initializeCount = 0;
  mockPaymentDependencies(t, store, {
    onInitialize: async () => {
      initializeCount += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
    },
  });
  setTestEnvironment(t, "PAYSTACK_CALLBACK_URL", "https://booking.example.test/api/payments/callback");

  const [first, second] = await Promise.all([
    initializePayment({ holdToken: store.state.hold.hold_token }),
    initializePayment({ holdToken: store.state.hold.hold_token }),
  ]);

  assert.equal(initializeCount, 1);
  assert.equal(first.reference, second.reference);
  assert.equal(first.authorizationUrl, second.authorizationUrl);
  assert.equal(store.state.payments.size, 1);
});

test("expired holds cannot start new payment attempts", async (t) => {
  const store = createFakePaymentStore({
    hold: {
      status: "expired",
      expires_at: new Date(Date.now() - 60_000).toISOString(),
    },
    payments: [],
  });
  let initializeCount = 0;
  mockPaymentDependencies(t, store, {
    onInitialize: () => {
      initializeCount += 1;
    },
  });

  await assert.rejects(
    initializePayment({ holdToken: store.state.hold.hold_token }),
    { statusCode: 409 },
  );
  assert.equal(initializeCount, 0);
});

test("late successful payment confirms only if the slot remains available", async (t) => {
  const availableStore = createFakePaymentStore({
    hold: {
      status: "expired",
      expires_at: new Date(Date.now() - 60_000).toISOString(),
    },
  });
  const availablePayment = paymentFor(availableStore);
  mockPaymentDependencies(t, availableStore, {
    transactions: {
      [availablePayment.payment_reference]: successfulTransaction(availablePayment),
    },
  });
  const availableResult = await processPaymentCallback(
    availablePayment.payment_reference,
  );
  assert.equal(availableResult.booking.status, "confirmed");
  assert.equal(availableStore.state.hold.status, "converted");

  const conflictStore = createFakePaymentStore({
    hold: {
      status: "expired",
      expires_at: new Date(Date.now() - 60_000).toISOString(),
    },
    slotConflict: true,
  });
  const conflictPayment = paymentFor(conflictStore);
  mockPaymentDependencies(t, conflictStore, {
    transactions: {
      [conflictPayment.payment_reference]: successfulTransaction(conflictPayment),
    },
  });
  const conflictResult = await processPaymentCallback(
    conflictPayment.payment_reference,
  );
  assert.equal(conflictResult.requiresManualReview, true);
  assert.equal(conflictPayment.status, "successful");
  assert.equal(conflictPayment.reconciliation_status, "manual_review");
  assert.equal(conflictStore.state.bookings.length, 0);
});

test("separate successful charges for one hold are flagged as duplicates", async (t) => {
  const hold = {
    hold_token: "hold-test-token",
    status: "converted",
  };
  const existingBooking = {
    id: 1,
    booking_reference: "BK-TEST-1",
    hold_token: hold.hold_token,
    payment_reference: "BKPAY-FIRST",
    status: "confirmed",
    payment_status: "paid",
  };
  const firstPayment = {
    id: 1,
    hold_token: hold.hold_token,
    payment_reference: "BKPAY-FIRST",
    amount: 25000,
    currency: "NGN",
    status: "successful",
    reconciliation_status: "not_required",
    booking_id: 1,
    metadata: {},
  };
  const secondPayment = {
    ...firstPayment,
    id: 2,
    payment_reference: "BKPAY-SECOND",
    status: "pending",
    reconciliation_status: "not_required",
    booking_id: null,
  };
  const store = createFakePaymentStore({
    hold,
    payments: [firstPayment, secondPayment],
    bookings: [existingBooking],
  });
  const second = paymentFor(store, "BKPAY-SECOND");
  mockPaymentDependencies(t, store, {
    transactions: {
      [second.payment_reference]: successfulTransaction(second),
    },
  });

  const result = await processPaymentCallback(second.payment_reference);

  assert.equal(result.duplicateSuccessfulPayment, true);
  assert.equal(result.requiresManualReview, true);
  assert.equal(store.state.bookings.length, 1);
  assert.equal(paymentFor(store, "BKPAY-SECOND").status, "successful");
  assert.equal(
    paymentFor(store, "BKPAY-SECOND").reconciliation_status,
    "manual_review",
  );
});

test("reversal notifications update payment and booking for admin review", async (t) => {
  const booking = {
    id: 1,
    booking_reference: "BK-TEST-1",
    hold_token: "hold-test-token",
    payment_reference: "BKPAY-TEST-1",
    status: "confirmed",
    payment_status: "paid",
  };
  const store = createFakePaymentStore({
    hold: { status: "converted" },
    bookings: [booking],
    payments: [
      {
        ...paymentFor(createFakePaymentStore()),
        status: "successful",
        booking_id: 1,
      },
    ],
  });
  const payment = paymentFor(store);
  mockPaymentDependencies(t, store);

  const recorded = await recordPaystackPaymentIssue(payment.payment_reference, {
    status: "reversed",
    reason: "Paystack reversal notification.",
  });

  assert.equal(recorded, true);
  assert.equal(payment.status, "reversed");
  assert.equal(payment.reconciliation_status, "manual_review");
  assert.equal(store.state.bookings[0].payment_status, "reversed");
});

test("database failure while creating the booking rolls back payment confirmation", async (t) => {
  const store = createFakePaymentStore({ failBookingInsert: true });
  const payment = paymentFor(store);
  mockPaymentDependencies(t, store, {
    transactions: {
      [payment.payment_reference]: successfulTransaction(payment),
    },
  });

  await assert.rejects(processSuccessfulPayment(payment.payment_reference));
  assert.equal(store.state.bookings.length, 0);
  assert.equal(paymentFor(store).status, "pending");
  assert.equal(store.state.hold.status, "active");
});

test("Paystack initialization persistence failure does not return a checkout link", async (t) => {
  const store = createFakePaymentStore({
    payments: [],
    failPaymentInsert: true,
  });
  let initializeCount = 0;
  mockPaymentDependencies(t, store, {
    onInitialize: () => {
      initializeCount += 1;
    },
  });
  setTestEnvironment(t, "PAYSTACK_CALLBACK_URL", "https://booking.example.test/api/payments/callback");

  await assert.rejects(
    initializePayment({ holdToken: store.state.hold.hold_token }),
  );
  assert.equal(initializeCount, 1);
  assert.equal(store.state.payments.size, 0);
});

test("valid duplicate webhooks are idempotent and invalid signatures are rejected", async (t) => {
  const secret = "payment-webhook-test-secret";
  setTestEnvironment(t, "PAYSTACK_SECRET_KEY", secret);
  const store = createFakePaymentStore();
  const payment = paymentFor(store);
  mockPaymentDependencies(t, store, {
    transactions: {
      [payment.payment_reference]: successfulTransaction(payment),
    },
  });

  const rawBody = JSON.stringify({
    event: "charge.success",
    data: { reference: payment.payment_reference },
  });
  const signature = makeWebhookSignature(secret, rawBody);

  const invalidResponse = await postWebhook(rawBody, "invalid-signature");
  assert.equal(invalidResponse.status, 401);

  const first = await postWebhook(rawBody, signature);
  const second = await postWebhook(rawBody, signature);

  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(store.state.bookings.length, 1);
});

test("callback and webhook can process the same successful payment concurrently", async (t) => {
  const secret = "payment-concurrency-test-secret";
  setTestEnvironment(t, "PAYSTACK_SECRET_KEY", secret);
  const store = createFakePaymentStore();
  const payment = paymentFor(store);
  mockPaymentDependencies(t, store, {
    transactions: {
      [payment.payment_reference]: successfulTransaction(payment),
    },
  });

  const rawBody = JSON.stringify({
    event: "charge.success",
    data: { reference: payment.payment_reference },
  });
  const webhookPromise = postWebhook(
    rawBody,
    makeWebhookSignature(secret, rawBody),
  );
  const callbackPromise = fetch(
    `${baseUrl}/api/payments/callback?reference=${encodeURIComponent(payment.payment_reference)}`,
    { redirect: "manual" },
  );
  const [webhook, callback] = await Promise.all([
    webhookPromise,
    callbackPromise,
  ]);

  assert.equal(webhook.status, 200);
  assert.equal(callback.status, 303);
  assert.equal(store.state.bookings.length, 1);
});

test("success confirmation is read from the database, not the URL alone", async (t) => {
  const store = createFakePaymentStore();
  const payment = paymentFor(store);
  mockPaymentDependencies(t, store, {
    transactions: {
      [payment.payment_reference]: successfulTransaction(payment),
    },
  });

  const before = await getPaymentConfirmation("BK-TEST-1");
  assert.equal(before, null);

  await processSuccessfulPayment(payment.payment_reference);
  const after = await getPaymentConfirmation("BK-TEST-1");
  assert.equal(after.booking_reference, "BK-TEST-1");
});

test("Paystack webhook signature uses the raw body and rejects invalid values", (t) => {
  const secret = "raw-body-test-secret";
  setTestEnvironment(t, "PAYSTACK_SECRET_KEY", secret);
  const rawBody = '{"event":"charge.success","data":{"reference":"test"}}';
  const signature = makeWebhookSignature(secret, rawBody);

  assert.equal(verifyPaystackWebhookSignature(rawBody, signature), true);
  assert.equal(verifyPaystackWebhookSignature(`${rawBody} `, signature), false);
  assert.equal(verifyPaystackWebhookSignature(rawBody, undefined), false);
});
