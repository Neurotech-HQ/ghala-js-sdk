// GHALA_KEY=ghala_test_... npx tsx examples/otp.mts
import { Ghala } from "@ghala/sdk";

const ghala = new Ghala();

const sent = await ghala.otp.send({ identifier: "255712345678", channels: ["whatsapp", "sms"], purpose: "login" });

// Later, when the person types the code:
const checked = await ghala.otp.verify({ otpId: sent.otpId, code: "482913" });
console.log(checked.verified);
