# The three accounts

The kit needs three accounts, all in your own name with your own email. Only Claude costs money; Cloudflare
and GitHub are free.

Never type a password into the Claude window. Passwords go only into the website you're signing up on.

## 1. Claude Pro (pays for Claude Code)

**Why:** Claude Code is what runs the kit, and it needs a paid Claude plan. The free plan doesn't include it.
Pro is the plan the kit is made for.

**Price:** when this was written, Pro cost $20 a month paid monthly, or $17 a month paid for a year up front.
Check the page for the current price.

1. Open https://claude.com/pricing
2. Choose the **Pro** plan.
3. Follow the steps to make your account (your email) and pay.
4. Then go on with step 2 of the README: installing Claude Code. When Claude Code asks you to log in, use this
   same account.

Pro has usage limits: one that resets every five hours, and a weekly one. The kit is built to fit inside
them. See [TROUBLESHOOTING.md](TROUBLESHOOTING.md#usage-limits) if you hit one.

## 2. Cloudflare (free; where your demo sites live)

**Why:** every demo site the kit builds goes live on Cloudflare, so you can send the owner a link. The free
account is enough: the kit needs no paid plan and no domain name.

`/setup` walks you through this when it gets there. The steps:

1. Open https://dash.cloudflare.com/sign-up
2. Type your email, and a password with at least 8 characters, including a number and a special character
   (like `!` or `#`).
3. If it shows a "Let us know you are human" check, do it.
4. Click **Sign up**.
5. Cloudflare sends you an email. Open it and click the link in it to verify your address.
6. Back in Claude, type **done**. Claude then opens a browser tab that asks you to let Wrangler (Cloudflare's
   tool) use your account. Allow it, then come back to Claude.

If Cloudflare offers you a paid plan or a domain along the way, you don't need either.

## 3. GitHub (free; where finished sites go to your partner)

**Why:** when an owner says yes, `/handoff` puts that business's site in a private place on GitHub and gives
your partner access to it. The kit itself also comes from GitHub.

`/setup` walks you through this too. The steps:

1. Open https://github.com/signup
2. Follow the steps to make an account: your email, a password and a username. If it asks you to pick a plan,
   the free one is all you need.
3. GitHub asks you to verify your email. Do what it says (it sends you an email).
4. If GitHub asks you to turn on two-factor sign-in (a code from your phone each time you log in), do it.
   It keeps your account safe.
5. Back in Claude, type **done**. Claude shows you a short code. Open https://github.com/login/device, type the
   code, and approve the GitHub CLI when GitHub asks. Then come back to Claude.

`/setup` also asks for your partner's GitHub username, so ask your partner for it beforehand.
