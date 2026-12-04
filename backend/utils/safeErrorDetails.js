export function safeErrorDetails(error) {
  const details = {};
  if (typeof error?.name === "string") details.name = error.name;
  if (typeof error?.code === "string") details.code = error.code;

  const status = Number(
    error?.response?.status ?? error?.statusCode ?? error?.status,
  );
  if (Number.isInteger(status) && status >= 400 && status <= 599) {
    details.status = status;
  }

  return details;
}
