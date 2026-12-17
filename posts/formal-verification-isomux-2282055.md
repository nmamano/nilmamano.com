---
date: '2026-12-05'
timestamp: '2026-12-05T19:21:10.000Z'
source: both
status: published
xUrl: 'https://x.com/Nil053/status/2129295030842282055'
tweetId: '2129295030842282055'
linkedinUrl: 'https://www.linkedin.com/feed/update/urn:li:activity:7535061068205940736'
segments: 1
images: []
tags:
  - isomux
---

Formal verification has reached Isomux.

I built 11 (and counting) formal models for risky parts of isomux: 9 TLA+, 1 Tamarin, 1 Bend2.

They cover permissions, sign-in, the secret proxy, the browser extension, the computer use companion, OS-user isolation, and more.

They found about 25 real bugs so far, like lost or doubled messages.

The worst bug was that a user could sign back in to an office after being revoked by the owner given a specific sequence of events - the kind of thing you wouldn't think to add a test case for, but formal verification catches because of its exhaustive nature.

In parallel, every allow or deny decision for API calls to the server moved from raw TypeScript to Cedar, an OSS system for access rules where rules are formally verified. Unlike the 11 models, which exist outside the running code and need to match it to actually be relevant, the Cedar system runs as part of Isomux.
