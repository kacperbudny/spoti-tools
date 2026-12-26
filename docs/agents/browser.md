# Browser verification

Verify signed-in UI in the Cursor browser. That browser keeps its own Session cookie for this workspace across agent chats. Chrome and other browsers do not share it.

Use `http://127.0.0.1:3000`, matching `BETTER_AUTH_URL`. Spotify Sign-in expects that host.

## Probe the Session

1. Start the dev server if it is not already running (`bun dev`).
2. Open `http://127.0.0.1:3000/app` in the Cursor browser.
3. Read where it lands:
   - Dashboard or a Tool: the Session is live. Continue the verification.
   - Landing: the Session is missing or stale. Ask the User to Sign-in.

Done when `/app` shows the Dashboard or a Tool.

## Ask for Sign-in

Ask the User to complete Sign-in with Spotify in the Cursor browser, then wait. After they say it is done, open `/app` again.

The User types the Spotify password, consent, and any 2FA. Leave those fields to them.

Ask only when the probe lands on the Landing. A live Session needs no Sign-in step.

## Exercise the change

With a live Session, open the changed Tool or page and walk the flow the way a User would: click, type, submit, navigate. Check the related surfaces that share that state.

Done when the changed flow and those related surfaces have been used in the Cursor browser.
