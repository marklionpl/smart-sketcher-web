# Smart Sketcher Web — Product Roadmap & Strategic Advisory

> **Status:** Draft (Product Management Level — No Code Changes Yet)  
> **Live App:** <https://sketcher.leotik.pl/> (`/` EN · `/pl/` PL)  
> **Repo:** `smart-sketcher-web` (MIT License · LEOTIK)

---

## 1. Executive Summary & Product Guardrails

**Current State:** `smart-sketcher-web` is a free, zero-install, zero-build static PWA hosted on Cloudflare Workers Static Assets. It converts user-selected images locally in the browser to `160×128` big-endian RGB565 (Floyd-Steinberg dithering via HTML Canvas) and transmits them directly to a **smART sketcher Projector 2.0** over Web Bluetooth GATT (`0000ffe3-0000-1000-8000-00805f9b34fb`). It is fully bilingual (English & Polish) and works offline via Service Worker.

**Strategic Opportunity:** Today the app removes the official app's friction (accounts, subscriptions, installs) for parents who *already* have a compatible image file and *already* know which projector they own. By closing four gaps — **hardware clarity, multi-model exploration, step-by-step guided drawing, and a built-in starter library** — the project evolves from a "power-parent Bluetooth utility" into a complete, instant, privacy-first creative studio for kids.

### Non-Negotiable Core Moat (Guardrails)

Every feature on this roadmap must protect what makes parents trust `sketcher.leotik.pl`:

- **100% local & privacy-first:** Zero image uploads, zero accounts, zero cookies, zero tracking scripts, zero third-party CDNs.
- **Offline & Airplane Mode capable:** Fast initial load and full offline usability via Service Worker; keep asset budgets tight.
- **Zero-friction parent UX:** Works straight from Chrome/Edge with no app install, no sign-in, and minimal cognitive load.
- **Strict legal & IP hygiene:** Independent, non-affiliated community tool. Never copy Flycatcher product photography; never bundle trademarked cartoon characters.

---

## 2. Initiative 1: Hardware Clarity & Model Identification UX

### Problem

Currently, `public/index.html` and `public/pl/index.html` mention "smART sketcher Projector 2.0" only in plain text, and the Compatibility section only covers browsers/OSes (Chrome/Edge vs. Safari/Firefox). Parents arriving from search often do not know whether their physical toy is **1.0**, **2.0**, **GO!**, or **AI**, which leads to failed Bluetooth scans and support confusion.

### Recommended UX

1. **Inline Trigger:** Add a compact link (`"Which model is this?"` / `"Sprawdź swój model"`) next to the model mention in the **Hero** and **Step 1** card.
2. **Native `<dialog>` Modal:** Zero JS dependencies, CSP-compliant, keyboard accessible, works offline.
   - **Visual ID of smART sketcher Projector 2.0** with hardware telltales:
     - Curved neck with round adjustable-focus lens head
     - Pull-out paper-anchor legs on the base
     - Built-in **4-slot cartridge storage tray** on the base
     - Accepts **rectangular plastic activity cartridges** (unlike 1.0's bare microSD card slot)
     - Powered by USB cable or 4× D-cell batteries
   - **Side-by-side compatibility status table** covering all four Flycatcher models (`2.0` Confirmed · `1.0` Untested / Likely Compatible · `GO!` Untested / Likely Incompatible · `AI` Not Currently Supported) plus generic non-Bluetooth tracing projectors (Not Supported).
   - **Community testing CTA:** Link to a GitHub Issue path (`"Have another model? Help us test it"`).
3. **Page-Level Mirroring (SEO):** Summarize hardware compatibility directly in the main Compatibility section and add a dedicated FAQ entry (`"Which smART sketcher models are supported?"`). This captures high-intent parent search traffic across EN and PL.

### Visual Asset & Legal Advice

Do **not** copy, scrape, or hotlink official Flycatcher product photos (copyright risk). Use one of two safe approaches:

| Option | Effort | Offline Weight | Clarity | Legal Safety |
| :--- | :---: | :---: | :---: | :--- |
| **A. Self-shot photo** of your own physical 2.0 unit on a neutral background (WebP) | Low | ~20–30 KB | High for 2.0 only | Safe (nominative identification) |
| **B. Custom flat-vector SVG / Nano Banana line-art silhouettes** of all 4 models (`1.0`, `2.0`, `GO!`, `AI`) with callout labels | Medium | ~5–15 KB (SVG) | Highest (2-second visual comparison) | Completely original artwork |

**Recommendation:** Option **B** gives parents instant visual comparison across all four look-alike models while keeping the PWA razor-light. Option **A** works well as a fast v1 stopgap if you only want to show the confirmed 2.0 unit first.

---

## 3. Initiative 2: Multi-Model Compatibility Deep-Dive (`1.0`, `2.0`, `GO!`, `AI`)

### Evidence-Based Model Matrix

| Model | Key Hardware Telltales | Official App | Connectivity / FCC ID | Protocol Knowledge | Feasibility / Effort | Status Today |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- |
| **smART sketcher 2.0** | Rectangular plastic cartridges, 4-slot base storage, USB or 4× D batteries | *smART sketcher Projector* | BLE (`0000ffe3-...`, unauthenticated) | Documented (`megakode/smart-sketcher-tools`, `CVE-2026-0842`): `160×128` RGB565, 8-byte LE commands | N/A | **Confirmed & Supported** |
| **smART sketcher 1.0** *(Original)* | Bare SD/microSD card slot on top, no base cartridge tray, looser neck/base | *smART sketcher Projector* *(same app as 2.0)* | BLE (same family; `CVE-2026-0842` covers versions up to 2.0) | Very likely shares `0000ffe3-...` & `160×128` RGB565; unverified on real hardware | **High / Low Effort** | Untested (Likely Compatible) |
| **smART sketcher GO!** | Portable tablet/tray form factor, 50 built-in activities | *smART sketcher GO!* *(separate app)* | BLE advertised as `smART_GO!` (`2AMQX20126653543`) | Name already matches `namePrefix: "smART"`, but no public GATT/image spec | **Medium / Medium Effort** | Untested (Likely Needs Driver) |
| **smART sketcher AI** | Age 10+, modular head, **USB-C (5V/2A)**, projects up to 12 in, cloud AI text/voice prompts | *smART sketcher AI* *(explicitly incompatible with 1.0/2.0)* | **Bluetooth only — no Wi-Fi** (`2AMQX10526653543`) | **No public reverse-engineered BLE protocol.** Unknown UUIDs, resolution, and auth status | **Possible Long-Term / High Effort** | **Not Supported** |

### Detailed Notes on Key Models

- **smART sketcher 1.0:** Because Flycatcher uses the exact same *smART sketcher Projector* app for both 1.0 and 2.0, there is a high chance 1.0 works out of the box (possibly differing only in advertised name or unsupported newer commands like `0x0f`/`0x17`). Only **one real-world test** from a 1.0 owner is needed to verify and officially claim support.
- **smART sketcher GO!:** Uses a separate mobile app and advertises as `smART_GO!`. Its display/aspect ratio and command framing may differ from 2.0; requires hardware or BLE packet inspection before promising support.
- **smART sketcher AI:** Extending support is technically conceivable because it still uses Bluetooth (not Wi-Fi), **but it is a major reverse-engineering project**:
  1. Access to a physical AI unit (purchase or community contributor).
  2. Android Bluetooth HCI snoop capture + official APK protocol analysis to identify GATT services/characteristics, resolution, color encoding, and chunking.
  3. **Auth risk:** After public disclosure of `CVE-2026-0842` (missing BLE authentication on ≤2.0), Flycatcher may have introduced session/PIN handshakes or signed commands on the AI model — which could block or complicate browser-based control.

### Recommended Extension Strategy (Zero Hardware Cost First)

1. **Ship a Local "Check / Diagnose Another Model" Tool** (tucked inside an advanced drawer): Connects via `acceptAllDevices`, enumerates primary services and characteristics, and — if `0000ffe3` is present — optionally queries `0x09` (System Version) and `0x20` (LCD Version). Outputs a sanitized JSON block the parent can copy/paste into a GitHub Issue. Zero telemetry, zero server, instant community crowdsourcing.
2. **Defer Refactoring Until Needed:** Only once a second model's protocol is confirmed, extract a clean **`ProjectorDriver` interface** from `public/ble-projector.js` (encapsulating UUIDs, native width/height, image encoder, command framing, and transfer pacing) so the UI stays unified.
3. **Strategic Positioning:** Combining `smart-sketcher-web` with a curated, AI-drafted outline library (Initiative 4) already delivers much of the *practical creative value* of the much pricier smART sketcher AI to existing 2.0 owners — completely free.

---

## 4. Initiative 3: Recreating Step-by-Step Drawing & Dedicated Trigger Button

To recreate the magic of the original cartridge-based step-by-step experience without proprietary hardware cartridges, break the problem into **three independent design layers**:

### Layer A — How Steps Are Created (2-Track Approach)

| Track | Approach | Quality | Scope | Best Use |
| :--- | :--- | :---: | :--- | :--- |
| **Track 1 (Flagship)** | **Curated Layered SVGs:** Author the top 30–50 built-in designs with grouped step layers (`<g data-step="1">` … `<g data-step="6">`, ~2–6 KB each). Render cumulative frames on Canvas: **completed strokes in muted dark gray/black, current step's new strokes highlighted in bright red or cyan.** | Excellent (true pedagogical order: head → body → limbs → details) | Built-in library (Initiative 4) | Leverages the 2.0 projector's full-color RGB565 LCD so kids instantly see *what to draw next* |
| **Track 2 (Beta)** | **Client-Side Auto-Step for User Uploads:** 100% local JS pipeline that extracts connected black ink contours from simple coloring pages, sorts them largest-outer-structure → medium-shapes → smallest-details, and groups them into 4–8 progressive steps (fallback: quadrant/grid reveal for dense photos). | Good on clean line art; variable on photos | Any uploaded coloring page | Differentiator vs. the official app's paid step-by-step filter |

### Layer B — How the Child Triggers Next / Back ("The Dedicated Button")

| Trigger Option | Hardware Required | Child UX | Feasibility / Action |
| :--- | :--- | :---: | :--- |
| **1. Physical Toy Buttons (Best UX)** | None (uses existing toy buttons) | ★★★★★ | **Must spike first!** `ble-projector.js` already calls `startNotifications()` on `0000ffe3` but discards incoming data (`_handleNotification = () => {}`). Test whether pressing physical Forward/Back/Replay on the 2.0 emits BLE notifications or updates `0x0c` ("Where Am I") while in BLE image mode. |
| **2. "Kid Mode" Fullscreen Remote (Primary Fallback)** | Parent's phone/tablet | ★★★★☆ | Lockable, distraction-free fullscreen view with giant `◀ Back` and `Next Step ▶` buttons, visual step dots (`3 / 6`), and optional subtle local Web Audio chime. Works everywhere offline. |
| **3. Wireless Mini Clicker / Keyboard Trigger (Power-User Physical Button)** | ~$3 Bluetooth camera shutter button, presentation remote, or keyboard | ★★★★★ | Standard browser `keydown` listener (`Space` / `ArrowRight` / `ArrowLeft` / `Enter` / media volume keys). Lets parents hand a kid a tiny dedicated *physical* button with zero custom hardware or pairing hacks. |

> **What to skip:** Cloud voice commands ("next step!"). They require microphone permissions, internet/cloud APIs, or heavy local models, breaking the zero-cloud, instant-load, Airplane Mode promises.

### Layer C — Solving the Transfer Speed Bottleneck (Crucial Enabler)

Right now, `ble-projector.js` sends a full image at `128 lines × 50ms ≈ 6.4–8 seconds` per frame. Waiting 8 seconds between *every* drawing step frustrates young children.

**Two concrete protocol spikes to run on real smART sketcher 2.0 hardware:**

1. **Test `0x17` (Send Partial Image):** Documented in `megakode/smart-sketcher-tools` as `[0x17, 0x00, 0x02, 0x00, x, y, w, h]`. If supported by 2.0 firmware, advancing a step only needs to transmit the changed bounding box — potentially dropping step transitions to **~1–2 seconds** with no full-screen flash!
2. **Test ACK-Paced Streaming & Delay Tuning:** Measure whether waiting on `OK_nn` notifications (or reducing `LINE_DELAY_MS` below `50ms`) safely speeds up full-frame sends for all users.

---

## 5. Initiative 4: Built-in Library of ~100 Popular Kid Drawings (Nano Banana Pipeline)

### Product Value

The single biggest friction point for parents using custom-image tools is *finding* a clean coloring page online — dodging spammy download sites, ads, watermarks, and overly detailed images that turn blurry at `160×128`. A built-in, zero-ad, offline-ready library makes the app immediately rewarding on the very first visit.

### Art Direction Engineered Specifically for `160×128` Projection

Most internet coloring pages fail on the 2.0 projector because they use thin lines, fine hatching, and portrait A4 proportions. Every bundled drawing should follow strict specs:

- **Native 5:4 landscape framing** (`160×128` aspect ratio) to maximize paper tracing area.
- **Thick, uniform pure-black outlines (`#000000`)** on flat pure white (`#FFFFFF`) — surviving as **2–3 px strokes** after downscaling to `160×128`.
- **Zero shading, zero gray fills, zero gradients, zero busy backgrounds** — crisp closed shapes only.
- **Paired rendering mode:** Bypass noisy Floyd-Steinberg dithering by adding a **"Crisp Outline (B&W)"** mode in `image-processor.js`.

### 10-Category × 10-Design Taxonomy (100 Designs Total)

Evergreen themes ranked consistently popular across children's coloring-book sites:

| # | Category (EN / PL) | Example Designs (10 per category) |
| :---: | :--- | :--- |
| 1 | **Dinosaurs** / Dinozaury | Friendly T-Rex, Triceratops, Stegosaurus, Brachiosaurus, baby dino hatching, Pterodactyl, Ankylosaurus, volcano scene, dino footprint, sleepy dino |
| 2 | **Pets & Farm Animals** / Zwierzęta domowe i wiejskie | Puppy, kitten, bunny, hamster, cow, pig, sheep, horse, chick, tractor barn friend |
| 3 | **Wild & Jungle Animals** / Dzikie zwierzęta | Lion, elephant, giraffe, monkey, zebra, panda, fox, bear, koala, owl |
| 4 | **Ocean & Underwater** / Ocean i podwodny świat | Dolphin, whale, sea turtle, smiling shark, octopus, seahorse, crab, starfish, tropical fish, jellyfish |
| 5 | **Unicorns, Dragons & Fantasy** / Jednorożce i fantazja | Unicorn, baby dragon, fairy castle, rainbow cloud, magic wand, mermaid, friendly wizard hat, knight shield, pegasus, phoenix |
| 6 | **Vehicles & Construction** / Pojazdy i maszyny | Fire truck, police car, ambulance, excavator, dump truck, race car, steam train, airplane, helicopter, sailboat |
| 7 | **Space & Robots** / Kosmos i roboty | Rocket ship, astronaut, friendly alien, cute robot, ringed planet, crescent moon & stars, UFO, satellite, comet, rover |
| 8 | **Cute Food & Kawaii Objects** / Słodkości i kawaii | Cupcake, ice cream cone, pizza slice, donut, smiling strawberry, watermelon, boba cup, taco, birthday cake, sunny-side toast |
| 9 | **Seasonal & Holidays** / Pory roku i święta | Snowman, Santa/gift box, reindeer, pumpkin, friendly ghost, Easter egg/bunny, heart balloon, snowflake, autumn leaf, spring flower |
| 10 | **Early Learning, Sports & Nature** / Sport, natura i nauka | Soccer ball, basketball, trophy, butterfly, ladybug, bee & daisy, mushroom house, oak tree, sun & clouds, bold starter letters/shapes |

**Metadata Schema (`public/library/manifest.json`):** Each item carries `id`, `category`, `difficulty` (`easy` 4–6 / `medium` 6–8 / `detailed` 8+), bilingual titles & search tags (`en` + `pl`), preview path, asset path, and optional `steps` flag once layered SVGs are added.

### Strict IP & Copyright Safety

- **100% original generic subjects only.** Explicitly exclude trademarked characters (Bluey, Paw Patrol, Pokémon, Disney, Minecraft, Peppa Pig, Sonic, etc.).
- Keeps the repository clean, MIT-compatible, and free of DMCA/takedown risk. Parents remain free to upload any personal image locally.

### Nano Banana Production & QA Pipeline

1. **Calibration Batch (5 drawings):** Test across 5 subjects (e.g., T-Rex, unicorn, fire truck, cupcake, dolphin). Lock the prompt template and **physically project** them onto A4 paper with the smART sketcher 2.0 to verify line thickness and visual legibility.
2. **Batch Generation (10 per category):** Generate consistently framed 5:4 thick-line outlines, keeping style uniform across the library.
3. **Automated Post-Processing:** Convert to crisp monochrome threshold (`#000000` / `#FFFFFF`), center-pad to 5:4, eliminate stray pixels, and visually inspect the *actual `160×128` preview* before accepting.
4. **Optional Vectorization (for Initiative 3):** Convert the top 30–50 favorites into clean multi-layer SVGs (`data-step="1..N"`) so they power both the library and Step-by-Step mode.
5. **Staged Rollout:** Ship an **MVP of 25–30 drawings** (2–3 per category) first to validate UX, search, and offline caching — then expand cleanly to 100.

### PWA Storage & Offline Caching Architecture

- **Tiny footprint:** 100 clean monochrome PNG/WebP (`320×256` or `160×128`) or SVGs total only **~0.4–0.8 MB** combined.
- **Fast first load:** Do **not** precache all 100 assets inside `sw.js` install. Precache only `manifest.json` + ~10 starter thumbnails.
- **On-demand + Opt-in Pack:** Runtime-cache every drawing a parent opens, and offer a single explicit **"Save all drawings for offline / Airplane Mode (~0.8 MB)"** button.

---

## 6. Advisor Picks: High-ROI Adjacent Opportunities

These small additions deliver disproportionate value while remaining 100% local and zero-build:

1. **Client-Side Image Prep Upgrade (`image-processor.js`):**
   - **Rendering Mode Toggle:** `Photo (Dithered)` · `Crisp Outline (B&W)` · `Photo-to-Sketch (Edge Detect / Sobel + threshold)`
   - **Controls:** Brightness/Contrast slider, Fit vs. Fill crop, Horizontal Flip
   - *Strategic impact:* Replaces the official app's gated/paid photo-sketch filters completely locally in the browser.
2. **Hardware Brightness Control:** Leverage documented BLE commands `0x0f` (Update Brightness) and `0x10` (Get Brightness) directly inside the existing Remote Drawer — useful in bright daylight vs. dim bedrooms.
3. **Organic Bilingual SEO:** Library category anchors and EN/PL hardware compatibility FAQs naturally expand search reach for parents looking for free smART sketcher alternatives and drawing templates — with zero ads or trackers.

---

## 7. Phased Delivery Roadmap

Sequenced to validate hardware unknowns *before* building UX around them, and to ship parent-visible wins quickly.

| Phase | Goal | Key Deliverables | Release Type |
| :---: | :--- | :--- | :--- |
| **Phase 0** | **Hardware Protocol Spikes** *(1–2 hrs)* | Log `0000ffe3` notifications on physical button presses; test `0x17` Partial Image; test `0x0f` Brightness; benchmark safe `LINE_DELAY_MS` / ACK pacing; project 3–5 Nano Banana calibration drawings onto real paper | Internal spike (no public release) |
| **Phase 1** | **Trust, Model Clarity & Line-Art Prep** *(Quick Win)* | Hardware ID `<dialog>` modal + 4-model comparison table + EN/PL FAQ updates; `Crisp Outline (B&W)` rendering mode in `image-processor.js`; optional Brightness slider if Phase 0 confirms `0x0f` | Public v1.1 |
| **Phase 2** | **Built-in Drawing Library** *(MVP → Full)* | Static `library/manifest.json`; `"Pick from Library"` vs. `"Upload Own"` selector in Step 3 with category/difficulty filters & bilingual search; MVP 25–30 Nano Banana drawings → expand to 100; opt-in `"Save Pack Offline"` button | Public v1.2 → v1.3 |
| **Phase 3** | **Step-by-Step Drawing Mode** | Convert top 30–50 designs into layered stepped SVGs with color-highlighted active step; distraction-free Kid Mode fullscreen remote + `Space`/clicker trigger (plus physical toy button sync if Phase 0 confirms BLE events); `0x17` partial-frame speedup if confirmed; Beta auto-step contour splitter for user uploads | Public v2.0 |
| **Phase 4** | **Multi-Model Expansion** | Local `"BLE Diagnostics Export"` helper; confirm **smART sketcher 1.0** via community report; extract pluggable `ProjectorDriver` interface; pursue **GO!** / **smART sketcher AI** only when protocol captures or community hardware access exist | Public v2.x+ |

---

## 8. Risks, Mitigations & Privacy-Safe Success Signals

### Key Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
| :--- | :---: | :---: | :--- |
| Physical toy buttons emit no BLE events during custom image mode | Medium | Medium | Test in Phase 0; design Kid Mode fullscreen remote + `$3` Bluetooth clicker / keyboard Spacebar as first-class triggers. |
| `0x17` Partial Image unsupported or glitchy on 2.0 firmware | Medium | Medium | Test in Phase 0; optimize ACK pacing / `LINE_DELAY_MS` as fallback for faster full-frame updates. |
| Nano Banana outlines look crisp on screen but mushy at `160×128` | High *(without calibration)* | High | Lock 5:4 ratio + thick black strokes + calibrate 5 drawings on *actual* hardware before generating the batch. |
| Copyright / trademark exposure from product photos or popular characters | Medium | High | Use original illustrations or self-shot photos; strictly exclude branded cartoon IP from the built-in library. |
| PWA bloat hurting mobile/offline load times | Low | Medium | Keep drawings ~4–8 KB each, precache only manifest + starter set, opt-in full-pack offline download. |
| `smART sketcher AI` adds BLE authentication post-`CVE-2026-0842` | Medium | Medium | Set clear expectations in UI ("Not Supported Today"); crowdsource diagnostics before investing engineering effort. |

### Privacy-Safe Success Signals (Zero Trackers)

Because the product intentionally has zero cookies, zero accounts, and zero client-side analytics:

- **Qualitative:** GitHub Issues / Discussions feedback, feature requests, and community-submitted BLE diagnostic reports for `1.0` / `GO!` / `AI`.
- **Technical Quality:** Lighthouse Performance/Accessibility/PWA scores, cold-load size budget, verified offline/Airplane Mode pass on Android Chrome.
- **Aggregate Traffic (Optional):** Cloudflare edge-level anonymized request counts by path (`/`, `/pl/`, `/library/manifest.json`) without client scripts or cookies.

---

## 9. Locked Product Decisions

Confirmed product direction based on review and Phase 0 hardware spike results:

1. **Modal visual style (Initiative 1):** **Original 4-model SVG silhouettes** (`2.0`, `1.0`, `GO!`, `AI`) inside a native `<dialog>` modal.
2. **Library MVP scope (Initiative 4):** Start with **25 curated designs** across the 10 IP-safe categories, then expand to 100.
3. **Library asset format (Initiatives 3 & 4):** **Flat `320×256` crisp B&W raster files (WebP/PNG)** for the 25-drawing MVP, reserving **layered SVGs (`<g data-step="1..N">`)** for Phase 3 Step-by-Step mode via optional `stepsSrc`/`stepCount` fields in `manifest.json`.
4. **Hardware brightness (`0x0f` / `0x10`):** **Dropped.** Hardware defaults to full brightness (`99`), and setting low or out-of-range values can blank/freeze the unit.
5. **In-browser image prep (Phase 1):** Include ultra-simple `Original` | `Outline` | `Sketch` controls with a single conditional `Line strength` slider. Replace raw Sobel edge detection with **local-contrast color-dodge / adaptive normalization** (`gray / localBlur`) to avoid double edges and clean shadows on phone-scanned coloring pages.

---

## 10. Phase 0 Hardware Spike Results (Verified on smART sketcher 2.0)

Tested directly on physical hardware via local `public/spike.html` + Web Bluetooth (Chrome):

- **Device:** `"smART_sketcher2.0"`
- **GATT:** Service `0000ffe0-0000-1000-8000-00805f9b34fb` → Characteristic `0000ffe3-0000-1000-8000-00805f9b34fb` (`["read", "writeNoResp", "notify"]`)
- **Connect Banner:** `UserInterrupted_BR_99OK_SD_1_00_44`
- **Info Responses:** `0x08` SD ID `00_44` · `0x09` Sys Ver `07_78_02` · `0x20` LCD Ver `00_05` · `0x10` Brightness `99`

### Findings & Engineering Decisions

| Spike | Result | Measured Evidence | Action / Decision |
| :--- | :--- | :--- | :--- |
| **A. Physical Toy Buttons** | **Confirmed — Emits BLE Events** | Pressing physical buttons immediately emitted ASCII notifications: `UserInterrupted_00_01`, `_00_02`, `_00_04`, `_00_08`, `_00_20`, `_AN_01`. *Caveat:* With a cartridge inserted, pressing a physical button also switches the LCD to the cartridge drawing (e.g., dog). | Follow-up confirmed with cartridge **removed**: physical toy buttons still emit `UserInterrupted_00_xx` BLE notifications while the projected BLE image stays intact on screen. |
| **B. Partial Image (`0x17`)** | **Confirmed Working** | Centered `80×64` red box updated cleanly inside white frame. Responded `OK_23`, per-chunk `OK`s, and `Done` / `OKDone`. **160B rows:** `2.42–2.52s`. **320B chunks:** `1.20–1.28s`. | Strong enabler for fast, flicker-free **Phase 3 Step-by-Step** incremental updates using 320B chunks. |
| **C1. Transfer Speed** | **2.5×–3× Faster Confirmed** | End-to-end (`TX` → `Done`): `50ms` = `7.85–9.07s` · `30ms` = `4.76–4.84s` · `20ms` = `4.29–4.56s` · `10ms` = `3.19–3.86s` · `0ms writeNoResp` = **`3.04–3.19s`** (OS queues in `0.23–0.56s`, firmware finishes at `Done`) · `0ms writeWithResponse` = `10.80–11.30s`. | **Phase 1 upgrade:** Replace fixed `50ms` sleep in `ble-projector.js` with **windowed `OK`-ACK-paced streaming + wait for `"Done"`** (~3s full frame, accurate progress bar, safe across desktop & Android). |
| **C2. Brightness (`0x0f`/`0x10`)** | **Unsafe — Drop** | Default reported as `99`. Setting `0` blanked output and out-of-range values (`100`) froze the unit, requiring manual power-cycles. | **Do not expose brightness controls.** Always leave hardware at default full brightness (`99`). |
| **D. Stroke Width & Filters** | **1–4px Clear; Sobel Poor** | `1px–4px` direct-RGB565 lines all projected crisply on paper. `Original` (dithered) and `Outline` (B&W) looked great; raw Sobel `Sketch` looked poor (double edges & noise at `160×128`). Grayscale phone scans (e.g., Office Lens) needed manual tuning. | Target **2–3px** strokes at `160×128` for Nano Banana library assets. Replace Sobel with **local-contrast dodge/adaptive normalization** before Phase 1 ships. |
