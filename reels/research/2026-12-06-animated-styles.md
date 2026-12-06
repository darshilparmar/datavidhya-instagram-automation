# Four animated explainers Darshil picked (studied 6 Dec 2026)

Method: each reel scrubbed in Chrome, frames every 1.5–15 s across the whole video, plus the post caption and counts. Instagram doesn't expose the audio to the browser tools, so narration is known only where it is burned in (Stripe) or summarised in the caption (ML). Saved as looks L13–L16 and formats F14–F16 in `skill/library/styles.json`.

| # | Reel | Length | Likes · comments · reposts · shares | Look | Format |
|---|---|---|---|---|---|
| 1 | @datasciencebrain Df1-fY6vH09 "9 ML algorithms, from linear regression to an LLM" | 75 s | 156K · 504 · 4.6K · 46.8K | L13 math chain | F14 evolution chain |
| 2 | @kodekloud DengedCymAE "Interview: How TCP, TLS and HTTP work together" | 158 s | (not shown) | L14 marker network | story through layers |
| 3 | @speedy_devv DfR1QFwMZhD "How does Stripe really work under the hood?" | 149 s | 17.2K · 118 · 448 · 5.2K | L15 avatar + Figma captions | F16 let's design X |
| 4 | @graduate_ml De12iBYTUNB "gradient descent, visual" | 31 s | 122K · 354 · 3.1K · 27.2K | L16 seamless loop | F15 loop |

Shares are the standout: 46.8K and 27.2K. People send these to friends who are learning. Both are dark, mathematical, one-accent-colour, and have no talking head.

## 1. 9 ML algorithms (datasciencebrain): script
The caption gives the script line by line:
1. Closest straight line → linear regression
2. Bend it into an S for yes or no → logistic regression
3. Ask yes-or-no questions → decision tree
4. A hundred trees vote → random forest
5. Small trees fix the mistakes still left → gradient boosting
6. The five closest points vote → k nearest neighbours
7. Three centres find the groups, no answers given → k-means
8. S-curves stacked in layers → neural network
9. Make it huge, train it on text → LLM

Ending: "Inside the LLM: mostly that same line and bend." Real data is named: house sales, Titanic, iris, GPT-2's 124,439,808 numbers.

**Visuals.** At 0 s the title and a scatter plot are already on screen.
- 1.5 s: red residuals appear.
- 3.5 s: ŷ=wx+b with a $239k read-off.
- 9 s: the S-curve.
- 13 s: the curve flattens into a bar.
- 17 s: a Titanic tree with died/survived bins.
- 22 s: 100 mini-trees, "woman, 45, 2nd class".
- 28 s: "239 wrong → 135 wrong of 623 passengers".
- 34 s: kNN on iris.
- 41–48 s: k-means regions with ×s.
- 56 s: the net with 0% / 100% / 0% outputs.
- 63 s: "I would like a cup of [ ]" over a wall of nodes.
- 69 s: a magnifier circle.
- 74 s: "the same line, bent" + "Save this · send it to someone learning ML".

**Why it works:**
- **One idea per beat, and every beat morphs the last visual.** It never cuts away, so you feel the chain.
- **A table-of-contents rail** at the bottom: 9 icons, the current one ringed.
- **The callback ending** pays off the title.

## 2. TCP + TLS + HTTP (kodekloud)
- **Opening.** Browser card ("New Tab / google.com") above a Google server card; a TCP cable draws at 1.5–3.5 s. At 7–8.5 s the scene blurs and a hand-lettered title appears: "How do **TCP** and **HTTP** work together?", with each protocol word in its own colour.
- **The DNS step.** "port 443?" and "IP address" tags appear. Caption order: DNS lookup → TCP three-way handshake → TLS → HTTP GET.
- **TCP.** The handshake plays out: SYN → SYN-RECEIVED → ACK → ESTABLISHED. Then "Reliable connection", shown with numbered segments arriving out of order.
- **TLS.** "Secure this connection": client hello, then "Keys never sent", with each side combining keys into the same key.
- **HTTP.** "HTTP GET request" is wrapped by the HTTP → TLS → TCP bands. Then "In reverse", with seq 0 / seq 500 / seq 1000.
- **Ending.** "New connection", then a Subscribe / Follow card.

**Why it works:**
- **Persistent cards.** The same two cards stay on screen the whole time.
- **Colour = protocol, always.** A viewer can decode the frame without the voice.
- **Hand-written labels** make a technical diagram feel friendly.
- **Interview framing** in the title.

## 3. Stripe under the hood (speedy_devv)
Captions are the script, burned in, keyword boxed. The fragments seen:
- "Let's design **Stripe.**"
- "$1.9 million"
- "let a **thief** through,"
- "is an **iframe** served by Stripe,"
- "and everything else only sees a **token**,"
- "Then,"
- "Then, the **money** itself."
- "Stripe's **core**" with 5,000,000,000 events a day
- "it **retries** for up to three **days**." with 780 TB
- "split into more than **2,000** shards."
- "a **key**", for the idempotency key
- "**pay** another business"
- "building"

The progress rail stops are CARD · CLICK · STAGE · VAULT · RISK · BUSINESS · BLACK FRIDAY · AGENTS, with a metric at the right end of the rail.

**Why it works:**
- **A famous product.** Everyone has paid with it.
- **Exploded architecture in the first 1.5 s.** It shows the whole map before the tour.
- **Big real numbers.** One per section, counting up.
- **An avatar** adds personality without needing a face.
- **The keyword box** guides the eye to the one word that matters.

## 4. Gradient descent loop (graduate_ml)
- **Steps.** The header changes at each step:
  1. ŷ = f(x;W)
  2. e = ŷ − y, with a bar chart: the wrong "8" high, the true "3" low
  3. L = Σ(ŷ − y)², with the loss shown as a red square
  4. ∇L, as tangent lines on several loss curves
  5. δ backprop: red nodes flowing back
  6. w ← w − η∇L: a ball rolls down a 3D loss bowl
  7. ŷ = f(x;W′): the "3" bar is now the highest
- **The loop.** The final camera move lands on frame 0, so the reel replays seamlessly.
- **Length and voice.** 31 s, no caption track needed.

**Why it works:**
- **It loops,** so rewatches add views.
- **One example the whole time:** the digit 3.
- **The maths header doubles as the tracker.**
- **The caption carries the hook:** "I wish someone had made this visual for me".

## What we take for DataVidhya
1. **Morph, don't cut.** Each beat should transform the previous visual. Our SCD, Parquet and LEFT JOIN reels mostly swap scenes.
2. **Show the whole map first.** Use an exploded stack, an icon rail or a layer bands diagram as the table of contents in the first 1.5 s.
3. **One accent colour per meaning, kept all video.** For example: Kafka teal, Spark orange, SQL blue; errors red; result gold.
4. **One real example the whole time:** the digit 3, the Titanic passengers, google.com. We do this already (Priya, the biryani order); keep it.
5. **Write for shares.** End with a callback that pays off the title, plus "send it to someone learning X".
6. **Try a seamless 30 s loop** for a concept with a cycle (Kafka offsets, the Spark task lifecycle).
7. **Figma-box keyword captions.** Add as a caption option in our renderer (the box plus 4 handles on the highlighted word).

## Remotion (Darshil, 6 Dec: "for animation you can check remotion also")
- **Same idea as our engine, with better tools.** Remotion is frame-based React: `useCurrentFrame`, `interpolate`, `spring`, `<Sequence>`. It adds React components, springs and easing, KaTeX, `@remotion/three` for 3D (L15), the Studio for live preview and scrubbing, and parallel rendering.
- **Tested here on 6 Dec.** `templates/remotion/` holds the MathExplainer test (L13): KaTeX header, scatter, gold fit line, red residuals and an icon rail. It rendered 240 frames at 1080×1920 in 21 s on 2 cores, using the local Playwright Chromium (`browserExecutable`). Rendering needs `concurrency ≤ cores`.
- **License.** Free for individuals and organisations of up to 3 people. A company of 4+ needs a Company License, which is pay-as-you-go; "Remotion for Creators" is $25 per seat per month. DataVidhya is a 1-person team (confirmed 6 Dec), so the Free License covers production use.
- **Plan.**
  - Build L13–L16 in Remotion.
  - Keep `engine/` (audio prep, whisper, SFX, master) for audio. It hands the VO, word timings and cue times to the Remotion composition as `inputProps`.
  - Existing HTML scenes keep working.
