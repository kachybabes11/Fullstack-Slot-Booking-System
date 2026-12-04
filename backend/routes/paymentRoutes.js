import express from "express";

import {
  initializePaymentController,
  paymentConfirmationController,
  paymentCallbackController,
} from "../controllers/paymentController.js";

const router = express.Router();

router.post("/initialize", initializePaymentController);
router.get("/callback", paymentCallbackController);
router.get("/confirmation/:bookingReference", paymentConfirmationController);

export default router;
