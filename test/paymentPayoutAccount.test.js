const test = require('node:test');
const assert = require('node:assert/strict');

const User = require('../Models/Users');
const Booking = require('../Models/Booking');
const Payment = require('../Models/Payment');
const { savePayoutAccount, getPayoutAccount, processPayout } = require('../Controllers/PaymentController');

const createRes = () => ({
  statusCode: null,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

const validDetails = {
  accountHolderName: 'Jane Doe',
  bankName: 'Chase',
  accountNumber: '000123456789',
  routingNumber: '110000000',
  accountType: 'savings',
};

test('payoutDetails is hidden from user queries by default', () => {
  assert.equal(User.schema.path('payoutDetails').options.select, false);
});

test('only babysitters can save payout details', async () => {
  const res = createRes();
  await savePayoutAccount({ user: { id: 'u1', role: 'Mother' }, body: validDetails }, res);
  assert.equal(res.statusCode, 403);
});

test('saving payout details rejects an invalid routing number', async () => {
  const res = createRes();
  await savePayoutAccount({ user: { id: 'u1', role: 'Babysitter' }, body: { ...validDetails, routingNumber: '123' } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /routingNumber/);
});

test('saving payout details returns 404 when the user no longer exists', async (t) => {
  t.mock.method(User, 'findById', async () => null);
  const res = createRes();
  await savePayoutAccount({ user: { id: 'gone', role: 'Babysitter' }, body: validDetails }, res);
  assert.equal(res.statusCode, 404);
  assert.deepEqual(res.body, { message: 'User not found.' });
});

test('saving payout details stores them and returns only a masked account number', async (t) => {
  const user = { save: async () => {} };
  t.mock.method(User, 'findById', async () => user);
  const res = createRes();
  await savePayoutAccount({ user: { id: 'u1', role: 'Babysitter' }, body: { ...validDetails, accountNumber: '0001-2345 6789' } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(user.payoutDetails.accountNumber, '000123456789');
  assert.equal(res.body.status, 'submitted');
  assert.equal(res.body.payoutDetails.accountNumberMasked, '****6789');
  assert.equal(JSON.stringify(res.body).includes('000123456789'), false);
});

test('getting payout details reports not_started when none are saved', async (t) => {
  t.mock.method(User, 'findById', () => ({ select: async () => ({}) }));
  const res = createRes();
  await getPayoutAccount({ user: { id: 'u1', role: 'Babysitter' } }, res);
  assert.deepEqual(res.body, { configured: false, status: 'not_started', payoutDetails: null });
});

test('admin marks a requested payout as paid without calling Stripe', async (t) => {
  const booking = { _id: 'b1', babysitter: 's1', payoutStatus: 'requested', paymentStatus: 'paid', save: async () => {} };
  const payment = { payoutStatus: 'requested', save: async () => {} };
  const sitter = { _id: 's1', payoutDetails: { ...validDetails } };
  t.mock.method(Booking, 'findById', async () => booking);
  t.mock.method(Payment, 'findOne', async () => payment);
  t.mock.method(User, 'findById', () => ({ select: async () => sitter }));

  const res = createRes();
  await processPayout({ params: { bookingId: 'b1' }, user: { id: 'admin1' }, body: { reference: 'ACH-42' } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(booking.payoutStatus, 'paid');
  assert.equal(payment.payoutStatus, 'paid');
  assert.equal(payment.payoutReference, 'ACH-42');
  assert.equal(payment.payoutPaidBy, 'admin1');
});

test('admin cannot mark a payout paid when the sitter has no bank details', async (t) => {
  t.mock.method(Booking, 'findById', async () => ({ _id: 'b1', babysitter: 's1', payoutStatus: 'requested', paymentStatus: 'paid' }));
  t.mock.method(Payment, 'findOne', async () => ({ payoutStatus: 'requested' }));
  t.mock.method(User, 'findById', () => ({ select: async () => ({ _id: 's1' }) }));
  const res = createRes();
  await processPayout({ params: { bookingId: 'b1' }, user: { id: 'admin1' }, body: {} }, res);
  assert.equal(res.statusCode, 400);
});
