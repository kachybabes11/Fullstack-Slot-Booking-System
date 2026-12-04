import db from "../../config/db.js";
import paystack from "../../config/paystack.js";

function copy(value) {
  return value == null ? value : structuredClone(value);
}

export function createFakePaymentStore({
  hold: holdOverrides = {},
  payments: initialPayments,
  bookings: initialBookings = [],
  slotConflict = false,
  failBookingInsert = false,
  failPaymentInsert = false,
} = {}) {
  const defaultHold = {
    id: 1,
    hold_token: "hold-test-token",
    status: "active",
    expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    total_amount: 25000,
    currency: "NGN",
    package_id: 1,
    package_slug: "test-package",
    package_name: "Test package",
    package_type: "standard",
    package_price: 25000,
    selected_hours: null,
    selected_option_label: null,
    selected_option_price: null,
    number_of_videos: 0,
    video_price: 0,
    booking_date: "2099-01-02",
    start_time: "10:00:00",
    end_time: "11:00:00",
    duration_minutes: 60,
    location: "Test location",
    event_type: "Booking",
    event_address: "Test address",
    selected_wedding_events: [],
    selected_event_dates: {},
    selected_event_times: {},
    customer_name: "Test customer",
    customer_phone: "0000000000",
    customer_email: "customer@example.test",
    additional_notes: null,
    pricing_snapshot: {},
    user_id: null,
  };
  const state = {
    hold: { ...defaultHold, ...holdOverrides },
    payments: new Map(),
    bookings: initialBookings.map(copy),
  };

  const defaultPayment = {
    id: 1,
    hold_token: state.hold.hold_token,
    payment_reference: "BKPAY-TEST-1",
    amount: state.hold.total_amount,
    currency: state.hold.currency,
    status: "pending",
    reconciliation_status: "not_required",
    reconciliation_reason: null,
    metadata: { authorizationUrl: "https://checkout.example.test/1" },
    booking_id: null,
    paystack_transaction_id: null,
  };
  for (const payment of initialPayments || [defaultPayment]) {
    state.payments.set(payment.payment_reference, copy(payment));
  }

  let lockTail = Promise.resolve();
  let nextPaymentId = Math.max(0, ...[...state.payments.values()].map(({ id }) => Number(id))) + 1;

  async function acquireHoldLock() {
    let releaseCurrent;
    const current = new Promise((resolve) => {
      releaseCurrent = resolve;
    });
    const previous = lockTail;
    const tail = previous.then(() => current);
    lockTail = tail;
    await previous;

    return () => {
      releaseCurrent();
      if (lockTail === tail) lockTail = Promise.resolve();
    };
  }

  function makeClient() {
    let snapshot = null;
    let releaseHoldLock = null;

    const release = () => {
      releaseHoldLock?.();
      releaseHoldLock = null;
    };

    return {
      async query(sql, params = []) {
        const query = String(sql).replace(/\s+/g, " ").trim().toLowerCase();

        if (query === "begin") {
          snapshot = {
            hold: copy(state.hold),
            payments: new Map([...state.payments].map(([key, value]) => [key, copy(value)])),
            bookings: state.bookings.map(copy),
          };
          return { rows: [], rowCount: 0 };
        }
        if (query === "commit") {
          snapshot = null;
          release();
          return { rows: [], rowCount: 0 };
        }
        if (query === "rollback") {
          if (snapshot) {
            state.hold = snapshot.hold;
            state.payments = snapshot.payments;
            state.bookings = snapshot.bookings;
          }
          snapshot = null;
          release();
          return { rows: [], rowCount: 0 };
        }
        if (query.includes("from booking_holds") && query.includes("for update")) {
          releaseHoldLock = await acquireHoldLock();
          return {
            rows:
              state.hold.hold_token === params[0] ? [state.hold] : [],
            rowCount: state.hold.hold_token === params[0] ? 1 : 0,
          };
        }
        if (query.includes("select hold_token from payments")) {
          const payment = state.payments.get(params[0]);
          return { rows: payment ? [{ hold_token: payment.hold_token }] : [], rowCount: payment ? 1 : 0 };
        }
        if (query.includes("from payments") && query.includes("where hold_token = $1")) {
          const payments = [...state.payments.values()]
            .filter(({ hold_token }) => hold_token === params[0])
            .sort((left, right) => Number(right.id) - Number(left.id));
          return { rows: payments, rowCount: payments.length };
        }
        if (query.includes("from payments") && query.includes("where payment_reference = $1")) {
          const payment = state.payments.get(params[0]);
          return { rows: payment ? [payment] : [], rowCount: payment ? 1 : 0 };
        }
        if (query.startsWith("select setting_value")) {
          const value = params[0] === "booking_buffer_minutes" ? "0" : "3";
          return { rows: [{ setting_value: value }], rowCount: 1 };
        }
        if (query.includes("select pg_advisory_xact_lock")) {
          return { rows: [{}], rowCount: 1 };
        }
        if (query.includes("count(*)::integer as count")) {
          return { rows: [{ count: 0 }], rowCount: 1 };
        }
        if (query.includes("select exists (")) {
          return {
            rows: [{ conflict: slotConflict }],
            rowCount: 1,
          };
        }
        if (query.startsWith("select * from bookings where id = $1")) {
          const booking = state.bookings.find(({ id }) => String(id) === String(params[0]));
          return { rows: booking ? [booking] : [], rowCount: booking ? 1 : 0 };
        }
        if (query.includes("select * from bookings") && query.includes("where hold_token = $1")) {
          const booking = state.bookings.find(({ hold_token }) => hold_token === params[0]);
          return { rows: booking ? [booking] : [], rowCount: booking ? 1 : 0 };
        }
        if (query.startsWith("insert into payments")) {
          if (failPaymentInsert) {
            throw new Error("simulated payment persistence failure");
          }
          const [
            holdToken,
            paymentReference,
            amount,
            currency,
            status,
            metadata,
          ] = params;
          const payment = {
            id: nextPaymentId++,
            hold_token: holdToken,
            payment_reference: paymentReference,
            amount,
            currency,
            status,
            reconciliation_status: "not_required",
            reconciliation_reason: null,
            metadata: JSON.parse(metadata),
            booking_id: null,
            paystack_transaction_id: null,
          };
          state.payments.set(paymentReference, payment);
          return { rows: [payment], rowCount: 1 };
        }
        if (query.startsWith("insert into bookings")) {
          if (failBookingInsert) throw new Error("simulated booking insert failure");
          const booking = {
            id: state.bookings.length + 1,
            booking_reference: `BK-TEST-${state.bookings.length + 1}`,
            hold_token: params[2],
            payment_reference: params.at(-1),
            package_name: state.hold.package_name,
            booking_date: state.hold.booking_date,
            start_time: state.hold.start_time,
            payment_status: "paid",
            status: "confirmed",
          };
          if (state.bookings.some(({ hold_token }) => hold_token === booking.hold_token)) {
            return { rows: [], rowCount: 0 };
          }
          state.bookings.push(booking);
          return { rows: [booking], rowCount: 1 };
        }
        if (query.startsWith("update booking_holds")) {
          state.hold.status = "converted";
          return { rows: [{ hold_token: state.hold.hold_token }], rowCount: 1 };
        }
        if (query.includes("reconciliation_reason = $7")) {
          const payment = [...state.payments.values()].find(({ id }) => id === params[0]);
          if (payment) {
            if (params[1]) payment.status = "successful";
            if (params[2] != null) payment.booking_id = params[2];
            if (params[3] != null) payment.paystack_transaction_id = params[3];
            payment.gateway_response = params[4];
            payment.channel = params[5];
            payment.reconciliation_status = "manual_review";
            payment.reconciliation_reason = params[6];
          }
          return { rows: [], rowCount: payment ? 1 : 0 };
        }
        if (query.includes("set status = 'successful'") && query.includes("where id = $5")) {
          const payment = [...state.payments.values()].find(({ id }) => id === params[4]);
          if (payment) {
            payment.status = "successful";
            payment.booking_id = params[0];
            payment.paystack_transaction_id = params[1];
            payment.gateway_response = params[2];
            payment.channel = params[3];
            payment.reconciliation_status = "not_required";
            payment.reconciliation_reason = null;
          }
          return { rows: [], rowCount: payment ? 1 : 0 };
        }
        if (query.startsWith("update payments") && query.includes("where id = $3")) {
          const payment = [...state.payments.values()].find(({ id }) => id === params[2]);
          if (payment) {
            payment.status = params[0];
            payment.reconciliation_status = "manual_review";
            payment.reconciliation_reason = params[1];
          }
          return { rows: [], rowCount: payment ? 1 : 0 };
        }
        if (query.startsWith("update bookings")) {
          const booking = state.bookings.find(({ id }) => String(id) === String(params[1]));
          if (booking) booking.payment_status = params[0];
          return { rows: [], rowCount: booking ? 1 : 0 };
        }
        throw new Error(`Unhandled fake SQL query: ${query}`);
      },
      release,
    };
  }

  async function query(sql, params = []) {
    const statement = String(sql).replace(/\s+/g, " ").trim().toLowerCase();
    if (statement.startsWith("update payments")) {
      const payment = state.payments.get(params[0]);
      if (!payment) return { rows: [], rowCount: 0 };

      if (statement.includes("different transaction reference")) {
        payment.reconciliation_status = "manual_review";
        payment.reconciliation_reason =
          "Paystack verification returned a different transaction reference.";
      } else {
        const isTerminalFailure = params[1] === true;
        if (isTerminalFailure && !["successful", "reversed", "refunded", "partially_refunded"].includes(payment.status)) {
          payment.status = "failed";
          payment.reconciliation_status = "not_required";
          payment.reconciliation_reason = params[2];
        } else if (payment.status === "pending") {
          payment.reconciliation_status = "pending";
        }
      }
      return { rows: [], rowCount: 1 };
    }

    if (statement.includes("from bookings as booking")) {
      const bookingReference = params[0];
      const booking = state.bookings.find(
        ({ booking_reference, status, payment_status }) =>
          booking_reference === bookingReference &&
          status === "confirmed" &&
          payment_status === "paid",
      );
      const payment = booking
        ? [...state.payments.values()].find(
            ({ booking_id, status, reconciliation_status }) =>
              String(booking_id) === String(booking.id) &&
              status === "successful" &&
              reconciliation_status !== "manual_review",
          )
        : null;
      return {
        rows: payment ? [{ booking_reference: booking.booking_reference }] : [],
        rowCount: payment ? 1 : 0,
      };
    }

    throw new Error(`Unhandled fake pool query: ${statement}`);
  }

  return {
    state,
    connect: async () => makeClient(),
    query,
  };
}

export function mockPaymentDependencies(
  t,
  store,
  { transactions = {}, initializeResponse, onInitialize } = {},
) {
  t.mock.method(db, "connect", store.connect);
  t.mock.method(db, "query", store.query);

  t.mock.method(paystack, "get", async (path) => {
    const reference = decodeURIComponent(path.slice(path.lastIndexOf("/") + 1));
    const transaction = transactions[reference];
    if (!transaction) throw new Error(`No fake Paystack response for ${reference}.`);
    return { data: { data: copy(transaction) } };
  });

  t.mock.method(paystack, "post", async (_path, payload) => {
    await onInitialize?.(payload);
    return {
      data: {
        data: initializeResponse || {
          authorization_url: "https://checkout.example.test/new",
          access_code: "test-access-code",
        },
      },
    };
  });
}

export function successfulTransaction(payment, overrides = {}) {
  return {
    status: "success",
    reference: payment.payment_reference,
    amount: Number(payment.amount) * 100,
    currency: payment.currency,
    id: `tx-${payment.payment_reference}`,
    gateway_response: "Approved",
    channel: "card",
    metadata: { holdToken: payment.hold_token },
    ...overrides,
  };
}
