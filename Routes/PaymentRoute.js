/**
 * @swagger
 * components:
 *   schemas:
 *     Payment:
 *       type: object
 *       required:
 *         - amount
 *         - userEmail
 *         - paymentMethodId
 *       properties:
 *         amount:
 *           type: number
 *         currency:
 *           type: string
 *         bookingId:
 *           type: string
 *         userEmail:
 *           type: string
 *         paymentMethodId:
 *           type: string
 */

const express = require('express');
const router = express.Router();
const {
	createPayment,
	getPayments,
	confirmCompletionPayment,
	savePayoutAccount,
	getPayoutAccount,
	requestPayout,
	processPayout,
	refundBookingPayment,
} = require('../Controllers/PaymentController');
const { protect } = require('../Middleware/auth');
const { authorize } = require('../Middleware/role');
const { requireActive } = require('../Middleware/accountStatus');

/**
 * @swagger
 * /payments:
 *   post:
 *     summary: Create a payment for a booking
 *     tags: [Payments]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Payment'
 *     responses:
 *       201:
 *         description: Payment successful
 */
router.post('/', protect, requireActive, createPayment);

/**
 * @swagger
 * /payments:
 *   get:
 *     summary: Get payment history for the authenticated user
 *     tags: [Payments]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Payments fetched successfully
 */
router.get('/', protect, requireActive, getPayments);

/**
 * @swagger
 * /payments/bookings/{bookingId}/confirm:
 *   post:
 *     summary: Confirm a successful mother payment and complete the booking
 *     tags: [Payments]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: bookingId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [paymentIntentId]
 *             properties:
 *               paymentIntentId:
 *                 type: string
 *     responses:
 *       200:
 *         description: Payment and booking confirmed
 */
router.post('/bookings/:bookingId/confirm', protect, requireActive, confirmCompletionPayment);

/**
 * @swagger
 * components:
 *   schemas:
 *     PayoutDetailsInput:
 *       type: object
 *       required: [accountHolderName, bankName, accountNumber, routingNumber]
 *       properties:
 *         accountHolderName: { type: string, example: Jane Doe }
 *         bankName: { type: string, example: Chase }
 *         accountNumber: { type: string, description: 4 to 17 digits, example: '000123456789' }
 *         routingNumber: { type: string, description: 9-digit ABA routing number, example: '110000000' }
 *         accountType: { type: string, enum: [checking, savings], default: checking }
 *     PayoutDetailsMasked:
 *       type: object
 *       nullable: true
 *       properties:
 *         accountHolderName: { type: string }
 *         bankName: { type: string }
 *         accountNumberLast4: { type: string }
 *         accountNumberMasked: { type: string, example: '****6789' }
 *         routingNumber: { type: string }
 *         accountType: { type: string, enum: [checking, savings] }
 *         updatedAt: { type: string, format: date-time }
 *     PayoutAccountResponse:
 *       type: object
 *       properties:
 *         message: { type: string }
 *         configured: { type: boolean }
 *         status: { type: string, enum: [not_started, submitted] }
 *         payoutDetails: { $ref: '#/components/schemas/PayoutDetailsMasked' }
 * /payments/payout-account:
 *   post:
 *     summary: Save the sitter's bank details for manual payouts
 *     description: Babysitters only. Replaces any saved details. The full account number is only visible to admins.
 *     tags: [Payments]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/PayoutDetailsInput' }
 *     responses:
 *       200:
 *         description: Payout details saved
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/PayoutAccountResponse' }
 *       400:
 *         description: Missing or invalid bank details
 *       403:
 *         description: Only babysitters can set up payout details
 *   put:
 *     summary: Update the sitter's bank details for manual payouts
 *     tags: [Payments]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/PayoutDetailsInput' }
 *     responses:
 *       200:
 *         description: Payout details saved
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/PayoutAccountResponse' }
 *       400:
 *         description: Missing or invalid bank details
 *       403:
 *         description: Only babysitters can set up payout details
 */
router.post('/payout-account', protect, requireActive, savePayoutAccount);
router.put('/payout-account', protect, requireActive, savePayoutAccount);

/**
 * @swagger
 * /payments/payout-account:
 *   get:
 *     summary: Get the signed-in sitter's saved bank details (account number masked)
 *     tags: [Payments]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Payout details returned
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/PayoutAccountResponse' }
 */
router.get('/payout-account', protect, requireActive, getPayoutAccount);

/**
 * @swagger
 * /payments/bookings/{bookingId}/request-payout:
 *   post:
 *     summary: Request sitter payment after the mother has paid
 *     tags: [Payments]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: bookingId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       201:
 *         description: Payout request sent to the organization
 */
router.post('/bookings/:bookingId/request-payout', protect, requireActive, requestPayout);
/**
 * @swagger
 * /payments/bookings/{bookingId}/process-payout:
 *   post:
 *     summary: Mark a requested sitter payout as paid (admin only)
 *     description: Records a payout the admin made manually to the sitter's bank account. No money moves through Stripe.
 *     tags: [Payments]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: bookingId
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               reference: { type: string, description: Bank or transfer reference for the manual payment }
 *               note: { type: string }
 *     responses:
 *       200: { description: Payout marked as paid }
 *       400: { description: No successful payment or the sitter has no bank details }
 *       403: { description: Admin access required }
 *       409: { description: Booking is not ready for payout }
 */
router.post('/bookings/:bookingId/process-payout', protect, requireActive, authorize('Admin'), processPayout);

/**
 * @swagger
 * /payments/bookings/{bookingId}/refund:
 *   post:
 *     summary: Refund a booking payment
 *     tags: [Payments]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: bookingId
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: Payment refunded }
 */
router.post('/bookings/:bookingId/refund', protect, requireActive, refundBookingPayment);

/**
 * @swagger
 * /payments/webhook:
 *   post:
 *     summary: Receive signed Stripe payment events
 *     tags: [Payments]
 *     responses:
 *       200: { description: Webhook received }
 */

module.exports = router;
