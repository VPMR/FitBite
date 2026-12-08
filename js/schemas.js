/*
 * FitBite task schemas: the expected result shape for every agent-skill task.
 *
 * Shared by the browser (js/skill.js) and the FitBite server (server/server.mjs reads this file),
 * so the prompt the AI gets is always defined here, never by whatever a web page sends.
 * Plain data only: no functions, no other code.
 */
(function () {
  'use strict';
  const FB = (window.FitBite = window.FitBite || {});
  /** Human-readable result shapes. Also used by the server to tell the model what to return. */
  const SCHEMAS = {
    swapCraving: {
      description: 'Given a food craving, suggest a healthier alternative AND a lighter way to enjoy the real thing. Respect the diet filters (veg = no meat, fish or egg; vegan; highProtein = 12 g+ protein; lowSugar = no added sugar; budget = about Rs 60 or less). Use the mood and hunger (1-5, where 1-2 suggests boredom) to tune the tip. Prices are typical Indian prices in rupees. Include Indian foods when relevant.',
      input: '{ craving: string, diet?: ("veg"|"vegan"|"highProtein"|"lowSugar"|"budget")[], mood?: string, hunger?: number }',
      output: '{ craving: string, matched: string|null, confidence: "high"|"low", original: { name: string, kcal: number, inr?: number }, healthier: { name: string, how: string, kcal: number, inr?: number, protein?: number, diet?: string[] }, lighter: { name: string, how: string, kcal: number, inr?: number }, tip: string, tags: string[], filterNote?: string }'
    },
    waterGoal: {
      description: 'Recommend a daily water goal in millilitres from the user profile.',
      input: '{ weightKg?: number, activity: "sedentary"|"light"|"moderate"|"active"|"very", climate: "cool"|"mild"|"hot"|"auto", weather?: { tempMaxC: number, humidity: number, place?: string } }',
      output: '{ goalMl: number, weatherMl: number|null, explanation: string }'
    },
    waterTip: {
      description: 'Give one short, encouraging hydration tip based on today\'s progress.',
      input: '{ consumedMl: number, goalMl: number, hour: number, entries: { type: string, ml: number, time: string }[] }',
      output: '{ message: string, mood: "great"|"ok"|"behind" }'
    },
    bodyInsight: {
      description: 'Give 2-4 short, supportive insights from BMI, calorie target and today\'s food log. Not medical advice.',
      input: '{ bmi: number|null, bmiCategory: string|null, target: number|null, tdee: number|null, goal: string, consumedKcal: number, foods: { name: string, kcal: number, meal: string }[] }',
      output: '{ messages: string[] }'
    },
    estimateFood: {
      description: 'Estimate calories for a free-text description of food and drink. Split it into items, estimate typical portions, and give each item a kcal number. For drinks, also give ml and a drink type.',
      input: '{ text: string }',
      output: '{ items: { text: string, name: string, kcal: number|null, protein?: number, carbs?: number, fat?: number, matched: boolean, drink?: "water"|"sparkling"|"tea"|"coffee"|"milk"|"juice"|"sports"|"soda", ml?: number }[], totalKcal: number, totalProtein?: number, totalCarbs?: number, totalFat?: number, meal: "Breakfast"|"Lunch"|"Dinner"|"Snack"|null, unknown: string[], confidence: "high"|"low"|"none", note: string }'
    },
    parseMeal: {
      description: 'Meal logger. Turn a typed meal description into foods with portions and nutrition, the way an Indian calorie-counting app would. Split it into separate foods. For each one pick a realistic quantity and a household unit: use Indian units where natural (piece, katori (about 150 g), bowl, cup, glass, tbsp, plate, roti, idli, dosa, slice) and grams or ml when the user gives them. gramsPerUnit is the grams (or ml) in ONE of that unit. units lists 2-5 sensible alternative units for that food with grams per unit (always include "g", or "ml" for drinks). kcal, protein, carbs, fat and fibre (grams) are for the WHOLE quantity, as cooked and typically served in India (count oil and ghee). Every food and drink MUST have a kcal number greater than 0 (only plain water, black tea or coffee and similar may be 0). For regional, home-made or unfamiliar dishes, never leave kcal empty: estimate from similar dishes and their likely ingredients. Use matched=false only for text that is not food at all. meal is the meal named in the text, or the given meal. feedback rates this meal for the user: rating is "great", "good", "okay" or "heavy"; message is 1-2 short, practical, kind sentences (no emojis) that consider their goal, the meal\'s share of the budget and the protein and fibre in it, and name one concrete improvement if there is one.',
      input: '{ text: string, meal: "Breakfast"|"Lunch"|"Dinner"|"Snack", budgetKcal?: number|null, mealShareKcal?: number|null, eatenTodayKcal?: number, goal?: "lose"|"maintain"|"gain", diet?: string[] }',
      output: '{ items: { name: string, qty: number, unit: string, gramsPerUnit: number, units: { unit: string, grams: number }[], kcal: number, protein: number, carbs: number, fat: number, fibre: number, matched: boolean }[], meal: "Breakfast"|"Lunch"|"Dinner"|"Snack"|null, feedback: { rating: "great"|"good"|"okay"|"heavy", message: string } | null, note: string }'
    },
    photoMeal: {
      description: 'Meal logger, photo mode. Look at the attached food photo and list every food and drink you can see, with your best estimate of the portion on the plate. Recognise Indian dishes by name where you can (for example "Masala dosa", "Rajma chawal", "Paneer butter masala"). Same rules as parseMeal for units, gramsPerUnit, units, nutrition for the whole visible quantity, and feedback. If the photo shows no food, return no items and say so in note. The optional hint is the user\'s own note about the photo and should be followed.',
      input: '{ image: (attached photo), hint?: string, meal: "Breakfast"|"Lunch"|"Dinner"|"Snack", budgetKcal?: number|null, mealShareKcal?: number|null, eatenTodayKcal?: number, goal?: "lose"|"maintain"|"gain", diet?: string[] }',
      output: '{ items: { name: string, qty: number, unit: string, gramsPerUnit: number, units: { unit: string, grams: number }[], kcal: number, protein: number, carbs: number, fat: number, fibre: number, matched: boolean }[], meal: "Breakfast"|"Lunch"|"Dinner"|"Snack"|null, feedback: { rating: "great"|"good"|"okay"|"heavy", message: string } | null, note: string }'
    },
    mealFeedback: {
      description: 'Rate a logged meal against its share of the day\'s calorie budget, and its protein, fat and fibre.',
      input: '{ meal: string, totals: { kcal: number, protein: number, carbs: number, fat: number, fibre: number }, budgetKcal?: number|null }',
      output: '{ rating: "great"|"good"|"okay"|"heavy"|"none", message: string }'
    },
    agentCommand: {
      description: 'You are the FitBite agent. Turn the user\'s message into app actions plus a short, friendly reply (max 2 sentences). Only use these action types: logFood {name, kcal, meal, protein?, carbs?, fat?}, logWater {ml, drink}, setWeight {kg}, logSleep {hours}, logSteps {steps}, logWorkout {workout: walk|briskWalk|run|cycle|gym|yoga|dance|swim|sport|hiit|chores|other, minutes, kcal?}, openSwap {craving}, navigate {page: index.html|swapper.html|water.html|tracker.html|habits.html|planner.html|progress.html|saved.html|settings.html|profiles.html}. Estimate calories (and macros if you can) for any food mentioned. Use no actions for questions; answer from context instead. kcalTarget already includes today\'s steps and workouts. For a workout, kcal is only the extra burned above resting; leave it out if unsure. If the user asks to sync or connect steps from their phone or fitness app, navigate to habits.html, where the QR code is. If the user describes a mood, give a short supportive tip and a non-food idea.',
      input: '{ text: string, context: { page: string, waterGoalMl?: number, waterTodayMl?: number, kcalTarget?: number|null, kcalToday?: number, weightKg?: number|null, goalWeightKg?: number|null, sleepLastNight?: number|null, stepsToday?: number|null, walkingKcalToday?: number, workoutKcalToday?: number, creditBalance?: number, inrSaved?: number } }',
      output: '{ reply: string, actions: ({ type: "logFood", name: string, kcal: number, meal: "Breakfast"|"Lunch"|"Dinner"|"Snack", protein?: number, carbs?: number, fat?: number } | { type: "logWater", ml: number, drink: string } | { type: "setWeight", kg: number } | { type: "logSleep", hours: number } | { type: "logSteps", steps: number } | { type: "logWorkout", workout: string, minutes: number, kcal?: number } | { type: "openSwap", craving: string } | { type: "navigate", page: string })[] }'
    },
    savedSummary: {
      description: 'Summarise the user\'s saved craving swaps and nudge them to try one.',
      input: '{ swaps: { craving: string, healthier: string, lighter: string, tags: string[], tried: boolean, kcalSaved: number }[] }',
      output: '{ headline: string, details: string[] }'
    },
    moodCravings: {
      description: 'The user picked how they feel. Explain in one or two sentences what that mood tends to make people crave, and give one non-food idea. suggest is one craving word to look up a swap for.',
      input: '{ mood: "stressed"|"bored"|"tired"|"sad"|"anxious"|"celebrating"|"hungry" }',
      output: '{ mood: string, likely: string[], message: string, nonFood: string, suggest: string }'
    },
    cravingOfDay: {
      description: 'Pick a likely craving for this time of day and pre-empt it with a swap.',
      input: '{ hour: number, diet?: string[], recent?: string[] }',
      output: '{ slot: string, craving: string, headline: string, why: string, swap: object }'
    },
    recipe: {
      description: 'Give a simple home recipe (few ingredients, short steps) for this healthier alternative.',
      input: '{ name: string, how?: string }',
      output: '{ found: boolean, name: string, serves: number, minutes: number|null, ingredients: { qty: string, item: string }[], steps: string[] }'
    },
    planWeek: {
      description: 'Plan 7 days of Breakfast, Lunch, Dinner and Snack using the option keys given.',
      input: '{ options: { key: string, name: string, kcal?: number, tags?: string[] }[], diet?: string[], start?: string }',
      output: '{ days: { date: string, meals: { Breakfast: string|null, Lunch: string|null, Dinner: string|null, Snack: string|null } }[], note: string }'
    },
    groceryList: {
      description: 'Combine recipe ingredients into a grocery list grouped by aisle.',
      input: '{ items: { name: string, recipe?: object }[] }',
      output: '{ sections: { name: string, items: { item: string, qty: string, count: number, for: string[] }[] }[], missing: string[] }'
    },
    dailyCheckin: {
      description: 'Daily check-in. Give ONE short, specific, kind tip for today based on mood, energy, sleep and yesterday\'s numbers. focus names the area.',
      input: '{ mood: "great"|"ok"|"low", energy: number, sleepHours?: number|null, yesterday: { waterMl?: number, waterGoal?: number, kcal?: number, kcalTarget?: number|null, steps?: number|null, stepGoal?: number }, streak?: number }',
      output: '{ tip: string, focus: "water"|"sleep"|"move"|"food"|"mind" }'
    },
    progressInsight: {
      description: 'Summarise progress trends in 2-5 short supportive lines.',
      input: '{ water?: object, kcal?: object, weight?: object, sleep?: object, steps?: object, workouts?: object, journal?: object, savings?: object }',
      output: '{ messages: string[] }'
    },
    petStatus: {
      description: 'One short, warm line about how the user\'s companion (a plant, tree or pet they chose) is doing. Praise partial progress: parts holds each goal as a share from 0 to 1.',
      input: '{ name: string, kind?: string, family?: "plant"|"tree"|"pet", stage: number, health: number, growthToday?: number, today: { water: boolean, food: boolean, swap: boolean, checkin: boolean, steps: boolean, sleep: boolean }, parts?: { water: number, food: number, swap: number, checkin: number, steps: number, sleep: number } }',
      output: '{ message: string }'
    }
  };
  FB.SCHEMAS = SCHEMAS;
})();
