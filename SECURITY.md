# Security

## Report a problem

Please do not open a public issue for a security problem. Use GitHub's private vulnerability reporting: on this repository, open the Security tab and choose "Report a vulnerability". You can also email the maintainer, Msambili Ndaga, at msabenda2@gmail.com. We aim to answer within 3 working days.

## Supported versions

The latest release gets security fixes. Older versions do not.

## Your key

- A Ghala key is a server secret. Use it only on your server. Never put it in a browser, a mobile app, a public repository, an issue or a log.
- Read it from the environment (`GHALA_KEY`). The SDK sends it only in the `Authorization` header, over https. It refuses a base URL that is not https, except for localhost.
- If a key leaks, revoke it in the Ghala dashboard and make a new one. A leaked live key can send messages and spend your balance.
- Use a `ghala_test_` key in development and in tests.

## What the SDK does for you

- The key is not printed by `print`, `var_dump`, `console.log` or an exception, and it is kept out of error messages.
- A redirect is never followed, so the key cannot be sent to another host.
- A reply larger than 10 MB is refused.
- Webhook signatures are checked in constant time, over the raw body, with a 5 minute window.
