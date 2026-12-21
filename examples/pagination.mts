// GHALA_KEY=ghala_test_... npx tsx examples/pagination.mts
import { Ghala } from "@ghala/sdk";

const ghala = new Ghala();

// Every failed message, across pages, one request per page.
for await (const message of ghala.messages.each({ status: "failed" })) {
  console.log(message.id, message.phone, message.error);
}

// Or step page by page.
let page = await ghala.contacts.list({ limit: 50 });
console.log(page.items.length);
while (page.hasNextPage()) {
  page = (await page.nextPage())!;
  console.log(page.items.length);
}
