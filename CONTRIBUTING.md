# Contributing to RFDeck

Thanks for your interest. RFDeck aims to give everyone running wireless
microphones and in-ear monitors one clear view of their whole rig, whatever
brand it is. Contributions that broaden hardware support or make the monitoring
more trustworthy are especially welcome.

## Before you start

**License.** RFDeck is *source available*, not open source: it is licensed
under the [Meros Non-Commercial Public License](LICENSE.md) v1.1. You may use
it for anything, including running commercial productions, venues and
businesses, and charging your clients for the work you do with it. You may
modify it, fork it and redistribute it publicly, provided you are not charging
for the software itself. Selling RFDeck, hosting it as a paid service, or
bundling it into a paid product is reserved to Meros, and nothing causes that
to lapse on a future date. An independent program that merely interoperates
with RFDeck is not a derivative work and is not covered at all. Please make
sure you are comfortable with this before contributing.

**Contributor License Agreement.** Meros develops commercial editions of
RFDeck (RFDeck Pro and RFDeck Server) on top of this core, so contributions
must come with a license broad enough to cover that. We therefore require a
signed CLA before merging:

- [Individual CLA](CLA.md), if you are contributing on your own behalf.
- [Corporate CLA](CLA-CORPORATE.md), if you contribute in the course of
  employment, or your employer has rights to what you create.

You keep the copyright in your work. The CLA grants Meros a license to it,
including the right to distribute it under the MNCPL, under any future version
of that license, and under commercial terms as part of RFDeck Pro and RFDeck
Server. It is an ordinary open-core CLA modeled on the Apache ICLA, but please
read it rather than assuming.

**How to sign.** Email a completed copy to <legal@meros.co> and mention it in
your pull request.

**Third-party code.** Anything new that ships with RFDeck goes in
[THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md). Code under a copyleft
license (GPL, LGPL, AGPL) must not be linked into RFDeck; a separate program it
runs, as with FFmpeg, is fine.

## Getting set up

Requirements: Node.js 24, pnpm 10, and a Rust toolchain for the meros-client
helper. See [Development](README.md#development) in the README.

```bash
pnpm install
pnpm --filter @rfdeck/server prisma:generate
pnpm --filter @rfdeck/server build:meros-client
```

## Before you open a pull request

Run what CI runs (`.github/workflows/ci.yml`):

```bash
pnpm --filter "./packages/*" build
pnpm --filter @rfdeck/server exec tsc --noEmit
pnpm --filter @rfdeck/web exec tsc --noEmit
pnpm --filter @rfdeck/server test
pnpm --filter @rfdeck/shared-utils test
pnpm test:e2e
```

Write in American English, in code comments, UI text and docs alike.
