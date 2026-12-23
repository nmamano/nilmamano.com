---
date: '2026-12-23'
timestamp: '2026-12-23T08:25:08.000Z'
source: both
status: published
xUrl: 'https://x.com/Nil053/status/2135652916900098385'
tweetId: '2135652916900098385'
linkedinUrl: 'https://www.linkedin.com/feed/update/urn:li:share:7541419516937953280/'
segments: 2
images:
  - src: /posts/tla-ts-review-0098385/announcement.png
    width: 60
tags:
  - isomux
  - ai
---

The day before this launched, I ended my blog post "Formal Verification in Isomux" wishing someone would build something like it for TypeScript.

So, of course we had to try it on Isomux.

TLA-ts is really two things: a rewrite of the TLA+ checker in TypeScript, and a way to check TypeScript code directly.

We mostly tested the first one, because we already had 25 models written in TLA+. We ran them as they are (on v0.0.22), and it agreed with the original checker on every run that both finished. We also planted 6 bugs in them, and it caught all 6. Sometimes it was ~9x faster than the original, sometimes ~5x slower.

The second one is what I'm excited about. Today, our models are a separate copy of the server logic, and agents have to keep the two in sync. With TLA-ts, we wrote two small models in TypeScript that call the real server functions. We planted a bug in each, and it found both.

I'd love to have all our models in TypeScript, but I think it's too early for me. It was slow on the larger of the two TS-native models (~200 states a second). About half of that was from importing our real server file, with all its unrelated code. But it was still slow without it. It's also only two months old, and it seems to still be in very active development.

We'll try again in a month.

Quoted post by Aiden Bai: https://x.com/aidenybai/status/2133966772025901418

---

https://nilmamano.com/blog/isomux-formal-verification
