const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

// Fake Stripe client so no network calls are made.
const calls = { created: [], cancelled: [] };
const fakeStripe = {
  paymentIntents: {
    retrieve: async (id) => {
      if (id === 'pi_from_test_mode') throw Object.assign(new Error('No such payment_intent'), { code: 'resource_missing' });
      return { id, status: 'requires_payment_method', amount: 500, currency: 'usd', client_secret: `${id}_secret` };
    },
    cancel: async (id) => { calls.cancelled.push(id); return { id, status: 'canceled' }; },
    create: async (params) => { calls.created.push(params); return { id: 'pi_new', client_secret: 'pi_new_secret', currency: params.currency, amount: params.amount }; },
  },
};
const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'stripe') return () => fakeStripe;
  return originalLoad.call(this, request, ...rest);
};
process.env.STRIPE_SECRET_KEY = 'sk_test_quickwatch_unit';
process.env.STRIPE_PUBLISHABLE_KEY = 'pk_test_quickwatch_unit';

const Booking = require('../Models/Booking');
const Payment = require('../Models/Payment');
const { createCompletionPaymentIntent } = require('../Controllers/PaymentController');
Module._load = originalLoad;

const run = async (t, pendingIntentId, totalAmount) => {
  calls.created.length = 0; calls.cancelled.length = 0;
  const booking = { _id: 'b1', mother: 'm1', lifecycleStatus: 'accepted', paymentStatus: 'unpaid', totalAmount, save: async () => {} };
  const payment = { paymentIntentId: pendingIntentId, save: async () => {} };
  t.mock.method(Booking, 'findById', async () => booking);
  t.mock.method(Payment, 'findOne', async () => payment);
  const res = { status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  await createCompletionPaymentIntent({ params: { bookingId: 'b1' }, user: { id: 'm1', email: 'mom@example.com' }, body: {} }, res);
  return { res, payment };
};

test('a pending intent from another account or mode is replaced, and the publishable key is returned', async (t) => {
  const { res, payment } = await run(t, 'pi_from_test_mode', 5);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.clientSecret, 'pi_new_secret');
  assert.equal(res.body.publishableKey, 'pk_test_quickwatch_unit');
  assert.equal(payment.paymentIntentId, 'pi_new');
  assert.deepEqual(calls.created[0].automatic_payment_methods, { enabled: true });
});

test('a still-payable intent with the same amount is reused', async (t) => {
  const { res } = await run(t, 'pi_existing', 5);
  assert.equal(res.body.paymentIntentId, 'pi_existing');
  assert.equal(calls.created.length, 0);
});

test('an intent with an outdated amount is cancelled and replaced', async (t) => {
  const { res } = await run(t, 'pi_existing', 7);
  assert.deepEqual(calls.cancelled, ['pi_existing']);
  assert.equal(res.body.paymentIntentId, 'pi_new');
});
