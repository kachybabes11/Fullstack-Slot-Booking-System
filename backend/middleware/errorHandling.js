import { safeErrorDetails } from "../utils/safeErrorDetails.js";

export function notFoundHandler(req, res) {
  return res.status(404).json({
    success: false,
    message: "Route not found.",
  });
}

export function appErrorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  console.error("[AppError]", safeErrorDetails(err));

  const requestedStatus = Number(err?.statusCode || err?.status);
  const statusCode =
    Number.isInteger(requestedStatus) && requestedStatus >= 400 && requestedStatus <= 599
      ? requestedStatus
      : 500;

  return res.status(statusCode).json({
    success: false,
    message:
      statusCode < 500 && err?.message
        ? err.message
        : "Something went wrong. Please try again.",
  });
}
