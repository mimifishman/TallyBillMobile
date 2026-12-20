# Changelog

What changed for people using the TallyBill app (iOS and Android), release by
release.

Server changes reach every installed copy of the app the moment they are
deployed, not when a new build ships. They are listed under the release they
landed beside and marked **(server)**: a user on an older build already has
them. Changes to tallybill.app (the landing page and the shared web bill) go
live on the next Replit publish and are marked **(web)**.

The build number is assigned by EAS (`appVersionSource: remote` with
`autoIncrement`); only the version lives in `artifacts/mobile/app.json`.

Since 1.2.2, app builds include over-the-air updates (`expo-updates`,
`runtimeVersion` = app version). A JavaScript-only fix can reach users of the
same app version without a store build; publish it only with
`pnpm --filter @workspace/mobile run update:publish`, never a bare `eas update`.

---

## Since 1.2.2: not yet in a store build

App-code only, no native change, so these can reach 1.2.2 users as an
over-the-air update or ship in the next build.

- The first-run guide shows real app screens instead of icons, and has a fourth
  slide, **Check the items**, showing the translated names with the receipt's
  originals underneath. (#141)
- **Android:** the item list in the Discount sheet scrolls, so every item can be
  ticked, not only the first few. iPhone was not affected. (#143)
- **Translate works again.** Every tap of Translate failed from about
  2026-12-17, because Replit stopped serving gpt-4o, the only model translation
  used. Translation now uses Gemini first and gpt-5.4 if Gemini fails.
  **(server)** (#147)
- **Scans keep working when Gemini fails.** The backup reader was gpt-4o, which
  Replit stopped serving on 2026-12-17, so a scan failed outright whenever
  Gemini failed. The backup reader is now gpt-5.4. **(server)** (#148)
- tallybill.app shows a **Google Play** badge beside the App Store one, and the
  page says the app is free for iPhone and Android. On a shared bill, "Open in
  App" and "Get TallyBill" go to Google Play on Android (opening the app if it
  is installed) and to the App Store elsewhere. **(web)** (#142)

Not user-facing: the development app points at the repl's new dev domain (#144).

---

## 1.2.2 — 2026-10-11

TallyBill is live on **Google Play** from 1.2.2.

- **First-run guide.** A signed-out first launch opens a short guide (scan the
  receipt, tap who had what, share and settle) before login. Skip is on every
  slide but the last. People already signed in or using the app as a guest never see it.
  **Settings → How TallyBill works** replays it. (#139)
- Settings has a new **TallyBill** section, suggested by testers: **Share
  TallyBill**, **Rate TallyBill** (opens the store's review page) and **Send
  feedback** (an email to support). Settings shows the real app version. (#138)
- The app can receive over-the-air updates. It checks on launch and applies an
  update on the next launch, so startup is never slowed. (#137)

---

## 1.2.1 — 2026-10-07 · iOS build 15

1.2.0 (build 13) was already live, and Apple closes a version once it ships, so
these fixes needed a new version.

- **Add Item** on the bill takes a discount, with "You pay" shown as you type,
  the same as on the review screen. The web bill's Add item has a Discount %
  field too. (#130)
- Launch goes straight from the splash to the right screen, without a blank
  screen or a flash of the welcome screen before login. (#129)
- **Android:**
  - Status-bar icons are visible: dark on light screens, light on dark and on
    the green login header. (#127)
  - No extra plain header above each tab, and no gap in the tab bar where the
    guest-hidden Circles tab was. (#128)
  - The app no longer asks for the microphone or for drawing over other apps.
    It never used either. (#133)
  - Shared `tallybill.app/b/` links open the app instead of Chrome, for builds
    from EAS and from Google Play. **(web)** (#126, #131)
- tallybill.app/support explains how to delete your account with or without the
  app, and the privacy policy names every AI service a scan goes to. **(web)**
  (#132)

---

## 1.2.0 — 2026-09-30 · build 13

### In the app

- Every translated item shows the receipt's **original name** underneath, in a
  smaller muted style, so a wrong translation can be checked against the paper:
  on the review screen, the bill, Totals, the discount sheet and both item
  editors. (#102)
- **Shared bills open view only** for anyone who did not create them, with an
  **Edit** button, so people checking their share no longer change the bill by
  mistake. (#104)
- In Edit mode, someone who joined with the code can change everything the
  owner can, apart from deleting the bill: people, tax, tip, the discount and
  the bill details. (#108)
- The discount sheet stays usable with the keyboard up: the total and **Done**
  stay visible, and ticking an item closes the keyboard. (#109)

### Receipt scanning: all **(server)**

- **Gemini 3.5 Flash reads the receipt's money** (items, totals, tax, tip),
  replacing gpt-4o. gpt-4o stays as the fallback when Gemini fails or is slow
  (gpt-5.4 since 2026-12-17, see #148),
  and a slow Gemini read is first retried on the second Gemini route (own key
  and Replit's integration). (#115, #116, #119, #121)
- **Item names, Hebrew most of all, are read by several models at once** from
  full-resolution strips (Gemini and Claude), each line is voted, and a
  spelling pass puts a misread Hebrew name onto the closest real word. Names
  never change any amount. (#106, #110, #111, #114, #118)
- Long receipts no longer lose their first items to the header crop: the
  cropped and whole-photo readings start together, and the whole-photo reading
  wins when it agrees with the receipt and finds more. (#106, #122, #123)
- A line the main reader missed is put back when the printed total proves it
  (#112), and each price stays on the row the names readers saw it on (#113).
- A free item with a priced option under it (`אגרול 0.00` / `>> עוף 45.00`) is
  read as one item at the option's price. (#116, #117)
- A bill discount is checked against the final amount due as well as the
  printed total. (#119, #120)
- **Scan limits.** Scanning and translation are metered so nobody can run up
  the model bill, without asking guests to sign in. Guests are counted per
  phone, not per network, so a table on restaurant wifi is not blocked.
  (#97, #99, #107)
- An owner who opened a bill from a shared link stays the owner: saving tax,
  tip, the discount or bill details no longer fails with "Only bill members can
  edit bill details". (#125)

### tallybill.app **(web)**

- The shared web bill can do what the app's bill screen does: the discount
  window, item editor with discount %, tax and tip as % or amount, and editing
  or removing a person. (#98)
- Shared bill links open the app on iPhone, or the App Store listing if it is
  not installed. (#103)
- A new home page for 1.1.0: any receipt, any language, who had what. (#96)

---

## 1.1.0 · build 11

### Discounts

Receipts carry discounts — happy hour, 1+1, a percentage off one dish — and
until now TallyBill dropped them, so a scanned bill always came out **too high**.
On two real receipts that was 33.00 and 36.00 too much.

- Discounts printed on a receipt are read instead of silently dropped. **(server)**

  **Fixed on 2026-09-24; the 1.1.0 hold is lifted.** The two US layouts that
  were missed now read correctly: a minus line printed under the item at full
  price (`HAPPY HOUR 50%  -8.00` — 11/12 as a phone photo, the 12th keeps the
  warning), and one discount for the whole check above the tax (3/3). A `COMP`
  line and happy-hour prices printed with no discount line still read correctly.
  The French happy-hour ticket is still wrong and shows the "doesn't match"
  warning; released without it by choice. Details, and why each fix works, in
  `docs/publish-2026-09-24.md`.
  Fixtures: `en-ny-item-discount`, `en-ny-bottom-discount`, `fr-marche-happyhour`.
- The review screen offers the receipt's discount and lets you pick which items
  it comes off.
- A discount is entered as a percentage, with room to read it.
- One bill can hold several discounts; they are applied in rounds.
- Every discounted item says its rate — "20% off" — on the review screen and on
  the bill, whichever way the discount arrived.
- A discount printed under an item (a happy hour) shows on the review screen
  and the bill, with the was-price and its rate. (#92)
- A discount's rate is shown as a whole percent, the one the receipt printed
  ("25% off", not "24.6%" or "26%"), and opening the discount sheet and
  pressing Done no longer moves a price by a few agorot. (#93, #94, #95)
- Editing a discounted item keeps the discount instead of throwing it away.
- A discount larger than the item is refused rather than quietly capped.
- A discount the receipt has already taken off is not applied a second time. **(server)**
- An item a discount takes down to nothing is kept on the bill. **(server)**

### Tax filled in from the receipt

- The tax printed on a receipt is now filled in for you on the review screen.
  The scan had been reading it all along and the app was dropping it. It is
  entered as an **amount**, because that is what the receipt prints; a rate
  already set on the bill still wins.

### Scanning accuracy — all **(server)**, on production since 2026-09-23

- **Multi-quantity lines are no longer multiplied twice.** A printed line
  `2  Beer  12.00` is a 12.00 charge; it was being read as 24.00. This was the
  single worst money bug, and it always overcharged.
- Receipt photos are turned the right way up before they are read. Phone photos
  carry a rotation tag the model ignores, so it was reading receipts sideways.
- The shop header is cropped off before reading, leaving the model more of the
  photo to spend on the items. Totals correct went from 9/15 to 18/18.
- The scan is checked against the receipt's own printed total, and a bill that
  is out by a shekel is caught.
- A discount is no longer misread as a price.
- Tax is no longer read as an item. On a US receipt every amount had shifted up
  a row, the tax landed on the last dish, and adding tax on top would have
  **charged it twice**. The printed-total check caught it and warned.
- The card-terminal slip printed under many receipts is ignored: its lower
  "cash price" is not a discount, and `TIP/CHNG` is change, not a gratuity.

### Fixes

- **Circles** can be pulled down to refresh, and refresh by themselves when you
  come back to the tab — so a member count is right straight after you edit a
  circle.
- Saving an edited item works the first time **Save** is tapped.
- The bill's summary card always adds up. Two places that rounded to the
  agora differently now agree.
- The scan screen asks for a photo of the **whole** receipt, top to bottom, so
  discounts and the printed total are in the picture.
- The Discount row no longer sits flush against the tax and tip panel, and
  waits until the bill has items. (#73)
- A photo framed tight on the items, with no shop header, is read again
  uncropped when the header crop cut items off. **(server)** (#86)
- The shared web bill shows discounts (#69), and item names no longer vanish
  on phone-width screens for lines with a quantity above 1 (#71). **(web)**

---

## 1.0.1 — 2026-09-16 · build 9

- Google and Apple sign-in work on the first tap. The buttons were live before
  Clerk had loaded, so the first tap failed for every new user.
- New Google and Apple accounts are asked for a name, so they appear correctly
  on shared bills instead of as the start of their email address.
- Tax and tip are asked on the review screen, right after a scan, while the
  receipt is still in hand.
- Tax and tip can be typed as an **amount**, not only a percentage. Most
  receipts print the amount.
- Tax and tip are changed from the bill's summary card, where they are read,
  instead of from the bill details sheet. An unset one reads "Add tax".
- New Bill no longer asks for tax and tip before there is anything to apply
  them to.
- The bill's menu no longer disappears on a cold start.
- Failures say what actually went wrong instead of "something went wrong".
- A list that fails to load offers to try again instead of looking empty.
- Circle members are checked against a real TallyBill account when linked by
  email.

## 1.0.0 · build 8

First App Store release.
