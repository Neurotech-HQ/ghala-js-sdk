// GHALA_WEBHOOK_SECRET=whsec_... npx tsx examples/webhook.mts
import { createServer } from "node:http";
import { GhalaWebhookVerificationError, verifyWebhook } from "@ghala/sdk";

const secret = process.env.GHALA_WEBHOOK_SECRET ?? "";

createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on("data", (chunk: Buffer) => chunks.push(chunk));
  req.on("end", () => {
    try {
      // The exact bytes received. Never parse and re-stringify them before this call.
      const event = verifyWebhook({ rawBody: Buffer.concat(chunks), headers: req.headers, secret });
      console.log(event.type, event.id, event.deliveryId);
      res.statusCode = 204;
    } catch (error) {
      res.statusCode = error instanceof GhalaWebhookVerificationError ? 400 : 500;
    }
    res.end();
  });
}).listen(3000);
