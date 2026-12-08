# Product

<!-- impeccable:product-schema 1 -->

Facts below come from the README, the code and the owner's requests in the project thread. Lines marked (inferred) were not confirmed in an interview; correct them when they are wrong.

## Platform

web

## Users

People in India who want to eat a little better without giving up the foods they love. They open FitBite several times a day, mostly on a phone, in short moments: when a craving hits, after a glass of water, after a meal. Several family members can share one device, each with their own profile. (inferred: audience is everyday Indian home users rather than athletes, from the Indian food library, rupee prices and family profiles)

## Product Purpose

FitBite turns a craving into a better choice. Type what you want, get a healthier alternative plus a lighter way to enjoy the real thing, and see the calories and rupees it saves. Around that sits light daily tracking: water with a weather-aware goal, meals and calories, BMI, sleep, steps, a weekly meal planner, and saved swaps. Success is a person coming back daily and making more good swaps over time.

## Positioning

It does not ban the craving. Every swap offers both a healthier alternative and a lighter way to have the real thing, priced in rupees, with treat credit and craving debt instead of guilt. One shared agent skill answers every page, with or without an AI key.

## Operating Context

- Plain HTML, CSS and JavaScript, no build step. Pages: Profiles, Today (index), Craving Swapper, Saved, Planner, Food & BMI, Water, Habits, Progress, Settings, plus phone sync pages.
- Runs from a double-clicked file or through a small local Node server (Start-FitBite.bat) that also makes it an installable offline app. The service worker cache list and version are rebuilt by `npm run build-sw`.
- Data stays in the browser's localStorage per profile. Light, dark and match-device themes.
- Menu: four tabs (Home, Swap, Track, Me) with sub-pages; a bottom tab bar on phones. The "Ask FitBite" agent button sits bottom right on every page.

## Capabilities and Constraints

- Every page talks to suggestion logic only through `js/skill.js` (the shared agent skill). Coach boxes show its output.
- All features and saved data must keep working across visual changes.
- No emojis anywhere in the interface.
- Every calorie figure carries a note that calories are approximate estimates, not exact values.
- Fonts and assets must be local files so the app works offline.

## Brand Commitments

- Name: FitBite. Companion characters (Basil, Kitten, Bonsai, Cactus, Sunflower, Turtle, Mango tree, Bunny) drawn in code in `js/pet.js`.
- Voice: plain, warm, non-judgemental; treats and debt framed lightly, never as failure.
- The previous "Plum Executive" palette is no longer binding: on 2026-12-06 the owner asked for a completely new frontend and palette chosen by the Impeccable skill.

## Evidence on Hand

Real swap library, Indian food database and rough rupee prices in `js/providers/swap-data.js` and `js/providers/food-data.js`. No testimonials, user counts or medical claims exist; do not invent them.

## Product Principles

1. Swap, don't ban: always offer a way to enjoy the real thing.
2. Quick in the moment: the craving box and the water button are one tap away.
3. Honest numbers: estimates are labelled as estimates.
4. Private by default: data stays on the device.

## Accessibility & Inclusion

Readable text contrast (WCAG AA), keyboard focus on every control, touch-sized targets on phones, and respect for reduced motion. (inferred standard)
