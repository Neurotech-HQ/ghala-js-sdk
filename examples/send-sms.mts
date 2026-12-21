// GHALA_KEY=ghala_test_... npx tsx examples/send-sms.mts
import { Ghala, GhalaError } from "@ghala/sdk";

const ghala = new Ghala(); // reads GHALA_KEY

try {
  const result = await ghala.messages.send(
    { channel: "sms", from: "GhalaTest", to: "255712345678", text: "Your order 1042 is ready." },
    { idempotencyKey: "order-1042-ready" },
  );
  console.log(result.jobId, result.status, result.meta.requestId);
} catch (error) {
  if (error instanceof GhalaError) {
    console.error(error.errorCode, error.retryable, error.requestId);
  } else {
    throw error;
  }
}
