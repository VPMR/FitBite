/*
 * Built-in provider for the FitBite agent skill.
 * Offline, rule-based suggestions. Calorie numbers are rough typical-portion estimates,
 * meant for comparison, not exact nutrition data.
 */
(function () {
  'use strict';
  const FB = window.FitBite;
  // Shared with builtin-food.js and builtin-agent.js, which load after this file.
  const BI = (FB._builtin = FB._builtin || {});

  // ---------- Craving library ----------
  // keys: words that identify the craving. kcal: typical portion of the original.
  const CRAVINGS = [
    { label: 'Pizza', keys: ['pizza', 'pepperoni', 'calzone'], tags: ['savory', 'cheesy'], kcal: 570, portion: '2 slices pepperoni',
      healthier: { name: 'Whole-wheat pita pizza', how: 'Top a whole-wheat pita with tomato sauce, part-skim mozzarella, peppers, mushrooms and spinach. Bake 8-10 min until crisp.', kcal: 300 },
      lighter: { name: 'One thin-crust slice + big salad', how: 'Have one slice of thin crust, blot the grease, and fill the rest of the plate with a side salad first.', kcal: 330 },
      tip: 'Eating the salad first takes the edge off hunger, so one slice feels like enough.' },
    { label: 'Chocolate', keys: ['chocolate', 'choc', 'nutella', 'kitkat', 'snickers', 'cocoa'], tags: ['sweet'], kcal: 240, portion: '1 regular bar',
      healthier: { name: 'Cocoa Greek yogurt with berries', how: 'Stir 1 tsp unsweetened cocoa and a little honey into plain Greek yogurt, then top with berries.', kcal: 150 },
      lighter: { name: '2 squares of dark chocolate (70%+)', how: 'Break off two squares, put the rest away, and let each one melt slowly on your tongue.', kcal: 110 },
      tip: 'Dark chocolate is more intense, so a little satisfies more than milk chocolate.' },
    { label: 'Ice cream', keys: ['ice cream', 'icecream', 'gelato', 'sundae', 'frozen yogurt'], tags: ['sweet', 'creamy', 'cold'], kcal: 270, portion: '1 cup',
      healthier: { name: 'Banana "nice cream"', how: 'Blend 1 frozen banana with a spoon of cocoa or peanut butter until creamy like soft-serve.', kcal: 130 },
      lighter: { name: 'Half-cup scoop in a cup with fruit', how: 'Use a small bowl or cup (not a cone or tub), one scoop, and pile fresh fruit on top.', kcal: 160 },
      tip: 'Serve it in a small bowl; the same scoop looks bigger and feels more satisfying.' },
    { label: 'Chips', keys: ['chips', 'crisps', 'doritos', 'pringles', 'lays', 'cheetos'], tags: ['salty', 'crunchy'], kcal: 320, portion: 'a 2 oz bag',
      healthier: { name: 'Roasted chickpeas or air-popped popcorn', how: 'Roast drained chickpeas with olive oil, salt and paprika at 200°C for 25 min, or air-pop 3 cups of popcorn.', kcal: 130 },
      lighter: { name: 'One portioned bowl of chips', how: 'Pour about 15 chips into a bowl, put the bag away, and pair with salsa.', kcal: 160 },
      tip: 'Never eat straight from the bag; portioning first cuts most of the mindless munching.' },
    { label: 'Burger', keys: ['burger', 'cheeseburger', 'big mac', 'whopper'], tags: ['savory', 'fast food'], kcal: 550, portion: '1 cheeseburger',
      healthier: { name: 'Lean turkey or bean burger, lettuce wrap', how: 'Grill a lean turkey or black-bean patty and wrap it in crisp lettuce, or use a whole-grain bun, with tomato, onion and mustard.', kcal: 340 },
      lighter: { name: 'Single patty, no mayo, open-faced', how: 'Order a single (not double), skip the mayo and extra cheese, use mustard or ketchup, and eat it open-faced on half the bun.', kcal: 380 },
      tip: 'Swap the fries side for a salad or fruit and you save more than the burger change.' },
    { label: 'Fries', keys: ['fries', 'french fries', 'potato wedges', 'hash brown'], tags: ['salty', 'fried'], kcal: 365, portion: 'medium fries',
      healthier: { name: 'Oven-baked sweet potato wedges', how: 'Toss wedges in 1 tsp oil, paprika and garlic, then bake at 220°C for 25 min, flipping once.', kcal: 180 },
      lighter: { name: 'Small fries, shared', how: 'Get the small size, share with a friend, and dip in ketchup or mustard instead of mayo.', kcal: 230 },
      tip: 'Hot fries are the best fries: eat a small portion while fresh rather than a big one that goes cold.' },
    { label: 'Soda', keys: ['soda', 'coke', 'pepsi', 'cola', 'sprite', 'fanta', 'soft drink', 'pop'], tags: ['sweet', 'drink', 'fizzy'], kcal: 150, portion: '1 can (355 ml)',
      healthier: { name: 'Sparkling water with lime and a splash of juice', how: 'Fill a glass with ice and sparkling water, add lime and a splash of orange or cranberry juice.', kcal: 20 },
      lighter: { name: 'Mini can over lots of ice', how: 'Pick a mini can (about 220 ml), pour it over ice in a tall glass, and sip slowly.', kcal: 90 },
      tip: 'Often a soda craving is really a fizz craving; try plain bubbles first.' },
    { label: 'Cookies', keys: ['cookie', 'biscuit', 'oreo'], tags: ['sweet', 'baked'], kcal: 210, portion: '3 cookies',
      healthier: { name: 'Two-ingredient oat banana cookies', how: 'Mash 1 banana with 1/2 cup oats, add a few dark chocolate chips, and bake spoonfuls at 180°C for 12 min.', kcal: 100 },
      lighter: { name: 'One cookie with tea or milk', how: 'Have one cookie on a plate with a hot drink, and sit down to enjoy it.', kcal: 75 },
      tip: 'A hot drink alongside slows you down and makes one cookie feel like a treat.' },
    { label: 'Cake', keys: ['cake', 'cupcake', 'brownie', 'cheesecake', 'muffin', 'pie', 'crumble', 'tart', 'dessert'], tags: ['sweet', 'baked'], kcal: 400, portion: '1 slice',
      healthier: { name: 'Banana oat mug cake', how: 'Mix 3 tbsp oat flour, half a mashed banana, 1 egg, cocoa and baking powder in a mug, then microwave 90 seconds.', kcal: 200 },
      lighter: { name: 'Half a slice with berries', how: 'Cut a half slice, skip the thickest frosting edge, and add a handful of berries.', kcal: 210 },
      tip: 'The first few bites are the most satisfying; a half slice keeps the best part.' },
    { label: 'Donut', keys: ['donut', 'doughnut', 'krispy'], tags: ['sweet', 'fried'], kcal: 260, portion: '1 glazed donut',
      healthier: { name: 'Whole-grain toast with nut butter and cinnamon', how: 'Toast a slice, spread 1 tbsp peanut or almond butter, and dust with cinnamon and a drizzle of honey.', kcal: 200 },
      lighter: { name: 'Two donut holes', how: 'Get two donut holes or one mini donut instead of a full one.', kcal: 120 },
      tip: 'Pair the treat with a protein (an egg, yogurt) so it does not leave you hungry an hour later.' },
    { label: 'Candy', keys: ['candy', 'gummy', 'gummies', 'sweets', 'skittles', 'lollipop', 'jelly bean'], tags: ['sweet'], kcal: 200, portion: 'a handful (50 g)',
      healthier: { name: 'Frozen grapes', how: 'Freeze a bowl of grapes for 2 hours; they taste like little sorbet bites.', kcal: 80 },
      lighter: { name: 'One fun-size pack', how: 'Buy fun-size packs and have one, instead of opening a share-size bag.', kcal: 70 },
      tip: 'Frozen fruit takes longer to eat, which helps the craving pass.' },
    { label: 'Mac and cheese', keys: ['mac and cheese', 'mac n cheese', 'mac & cheese', 'macaroni'], tags: ['savory', 'cheesy', 'comfort'], kcal: 500, portion: '1.5 cups',
      healthier: { name: 'Cauliflower mac and cheese', how: 'Blend steamed cauliflower into the cheese sauce and use half pasta, half cauliflower florets.', kcal: 300 },
      lighter: { name: 'Half portion with broccoli stirred in', how: 'Serve half your usual amount and stir in a big handful of steamed broccoli.', kcal: 300 },
      tip: 'Sharp cheddar gives more flavour per gram, so you need less of it.' },
    { label: 'Pasta', keys: ['pasta', 'spaghetti', 'alfredo', 'carbonara', 'lasagna', 'noodles'], tags: ['savory', 'carbs', 'comfort'], kcal: 800, portion: 'a restaurant plate of creamy pasta',
      healthier: { name: 'Lentil or whole-wheat pasta with tomato sauce', how: 'Use lentil or whole-wheat pasta with a tomato sauce, lots of vegetables and a lean protein like chicken or shrimp.', kcal: 450 },
      lighter: { name: 'One cup pasta mixed with zucchini noodles', how: 'Keep the real sauce, but serve 1 cup of pasta tossed with spiralised zucchini, and finish with a little parmesan.', kcal: 450 },
      tip: 'Tomato-based sauces are usually far lighter than cream-based ones.' },
    { label: 'Fried chicken', keys: ['fried chicken', 'kfc', 'nuggets', 'wings', 'chicken tenders'], tags: ['savory', 'fried', 'fast food'], kcal: 500, portion: '2 pieces',
      healthier: { name: 'Oven "fried" chicken', how: 'Coat skinless chicken in Greek yogurt, then crushed cornflakes or panko with spices, and bake at 200°C for 25 min.', kcal: 300 },
      lighter: { name: 'One piece, skin off half, with slaw', how: 'Have one piece, peel off some of the skin, and add coleslaw or a side salad.', kcal: 280 },
      tip: 'Most of the calories are in the breading and skin, not the chicken.' },
    { label: 'Milkshake', keys: ['milkshake', 'shake', 'malt'], tags: ['sweet', 'creamy', 'drink'], kcal: 600, portion: 'a medium shake',
      healthier: { name: 'Chocolate banana protein smoothie', how: 'Blend 1 frozen banana, 1 cup milk, 1 tbsp cocoa and a scoop of protein or Greek yogurt.', kcal: 250 },
      lighter: { name: 'Kid-size shake', how: 'Order the kids or small size and skip the whipped cream.', kcal: 330 },
      tip: 'Thick and cold is what makes a shake; frozen banana gives you both.' },
    { label: 'Sweet coffee drink', keys: ['frappuccino', 'frappe', 'latte', 'mocha', 'caramel macchiato', 'iced coffee', 'coffee'], tags: ['sweet', 'drink', 'caffeine'], kcal: 400, portion: 'a large blended coffee',
      healthier: { name: 'Iced coffee with milk and cinnamon', how: 'Pour cold brew over ice, add a splash of milk and a dash of cinnamon or vanilla.', kcal: 60 },
      lighter: { name: 'Small size, half syrup, no whip', how: 'Order a small with skim or oat milk, ask for half the syrup pumps, and skip the whipped cream.', kcal: 160 },
      tip: 'Asking for half the syrup barely changes the taste but cuts a lot of sugar.' },
    { label: 'Nachos', keys: ['nachos', 'tortilla chips', 'quesadilla'], tags: ['savory', 'cheesy', 'crunchy'], kcal: 800, portion: 'a loaded plate',
      healthier: { name: 'Baked chips with beans and salsa', how: 'Bake corn tortilla wedges, top with black beans, salsa, a little cheese and a dollop of Greek yogurt instead of sour cream.', kcal: 350 },
      lighter: { name: 'Shared plate, extra salsa, no sour cream', how: 'Share the plate, load up on salsa and guacamole, and skip the sour cream and extra cheese.', kcal: 400 },
      tip: 'Salsa is almost calorie-free; let it carry the flavour.' },
    { label: 'Tacos', keys: ['taco', 'burrito'], tags: ['savory'], kcal: 510, portion: '3 beef tacos',
      healthier: { name: 'Fish or chicken tacos on corn tortillas', how: 'Use grilled fish or chicken on small corn tortillas with shredded cabbage, lime and salsa.', kcal: 320 },
      lighter: { name: 'Two tacos, extra salsa', how: 'Have two instead of three, go easy on the cheese and sour cream, and add extra salsa and lettuce.', kcal: 340 },
      tip: 'For a burrito, a bowl (no tortilla) saves around 300 kcal.' },
    { label: 'Popcorn', keys: ['popcorn', 'movie snack'], tags: ['salty', 'crunchy'], kcal: 600, portion: 'a medium buttered cinema popcorn',
      healthier: { name: 'Air-popped popcorn with nutritional yeast', how: 'Air-pop 3 cups and toss with a little salt and nutritional yeast for a cheesy taste.', kcal: 110 },
      lighter: { name: 'Small, no extra butter', how: 'Get the small size without the butter topping, or share a medium.', kcal: 250 },
      tip: 'Popcorn itself is a whole grain; the butter topping is the problem.' },
    { label: 'Ramen', keys: ['ramen', 'instant noodles', 'pho', 'cup noodles'], tags: ['savory', 'salty', 'comfort'], kcal: 380, portion: '1 packet instant ramen',
      healthier: { name: 'Soba noodle soup with egg and greens', how: 'Cook soba noodles in low-sodium broth with a soft-boiled egg, spinach, mushrooms and spring onion.', kcal: 340 },
      lighter: { name: 'Half the seasoning, add an egg and veg', how: 'Use half the flavour packet, crack in an egg, and add frozen veggies or spinach.', kcal: 360 },
      tip: 'The biggest win with instant ramen is less sodium, not fewer calories.' },
    { label: 'Alcohol', keys: ['beer', 'wine', 'cocktail', 'margarita', 'alcohol', 'booze', 'vodka', 'whiskey', 'rum'], tags: ['drink'], kcal: 300, portion: '2 drinks',
      healthier: { name: 'Mocktail: sparkling water, bitters and lime', how: 'Ice, sparkling water, a few dashes of bitters, lime and mint in a nice glass.', kcal: 20 },
      lighter: { name: 'One light drink, alternate with water', how: 'Choose a light beer or a wine spritzer, and drink a glass of water between each drink.', kcal: 110 },
      tip: 'Holding a fancy glass helps more than you would think when skipping a drink.' },
    { label: 'Pancakes', keys: ['pancake', 'waffle', 'french toast', 'crepe'], tags: ['sweet', 'breakfast'], kcal: 600, portion: 'a stack with syrup and butter',
      healthier: { name: 'Banana oat protein pancakes', how: 'Blend 1 banana, 2 eggs and 1/2 cup oats, then cook small pancakes and top with berries and yogurt.', kcal: 320 },
      lighter: { name: 'Two pancakes, fruit, a drizzle of syrup', how: 'Have two pancakes, skip the butter, top with fruit and just a drizzle of syrup.', kcal: 350 },
      tip: 'Warm the syrup: it spreads further, so you use less.' },
    { label: 'Cheese', keys: ['cheese', 'brie', 'cheddar', 'cheese board'], tags: ['savory', 'cheesy'], kcal: 400, portion: '100 g of cheese',
      healthier: { name: 'Cottage cheese with herbs on cucumber', how: 'Season cottage cheese with pepper and chives and scoop it onto cucumber rounds.', kcal: 150 },
      lighter: { name: '30 g of a strong aged cheese with apple', how: 'Pick something bold (aged cheddar, parmesan, blue), cut a matchbox-size piece and pair it with apple slices.', kcal: 180 },
      tip: 'Strong cheeses satisfy in smaller amounts than mild ones.' },
    { label: 'Pastry', keys: ['croissant', 'pastry', 'danish', 'bagel', 'bread', 'cinnamon roll'], tags: ['carbs', 'baked'], kcal: 350, portion: '1 large pastry',
      healthier: { name: 'Whole-grain toast with avocado', how: 'Top whole-grain toast with mashed avocado, lemon, chilli flakes and a pinch of salt.', kcal: 230 },
      lighter: { name: 'Half a pastry with your coffee', how: 'Split it with someone, or save half for tomorrow, and enjoy it with a coffee.', kcal: 175 },
      tip: 'Sit down to eat it; pastries eaten on the go barely register.' },
    { label: 'Takeout', keys: ['fried rice', 'chinese', 'takeout', 'take away', 'takeaway', 'orange chicken', 'pad thai', 'curry'], tags: ['savory', 'fast food'], kcal: 750, portion: 'a takeout box',
      healthier: { name: 'Homemade stir-fry with cauliflower rice', how: 'Stir-fry chicken or tofu with lots of veg, garlic, ginger and low-sodium soy sauce over cauliflower or brown rice.', kcal: 350 },
      lighter: { name: 'Half rice, half steamed veg', how: 'Order a steamed or stir-fried dish, ask for sauce on the side, and fill half the plate with steamed veg.', kcal: 420 },
      tip: 'Sauce on the side lets you decide how much goes on.' }
  ];

  // Regional cravings, prices, diet flags and recipes live in swap-data.js.
  const SD = FB.SWAP_DATA || { EXTRA: {}, INDIAN: [], POOL: [], STAPLES: [], MOODS: {}, TIMES: [] };
  CRAVINGS.forEach((c) => { c.extra = SD.EXTRA[c.label] || null; });
  SD.INDIAN.forEach((c) => CRAVINGS.push(c));

  // ---------- Diet filters ----------
  const DIETS = {
    veg: { label: 'Vegetarian', test: (o) => /[vV]/.test(o.d || '') },
    vegan: { label: 'Vegan', test: (o) => /V/.test(o.d || '') },
    highProtein: { label: 'High protein', test: (o) => Number(o.p) >= 12 },
    lowSugar: { label: 'Low sugar', test: (o) => /s/.test(o.d || '') },
    budget: { label: 'Budget', test: (o) => o.inr != null && Number(o.inr) <= 60 }
  };
  const dietList = (o) => Object.keys(DIETS).filter((k) => DIETS[k].test(o));
  const fitsAll = (o, diet) => (diet || []).every((k) => !DIETS[k] || DIETS[k].test(o));
  const fitCount = (o, diet) => (diet || []).filter((k) => DIETS[k] && DIETS[k].test(o)).length;

  // ---------- Recipes ----------
  const RECIPES = new Map();
  const RECIPE_ALIAS = { 'sprouts chaat': 'sprouts chaat with lemon and chaat masala', 'moong dal chilla': 'moong dal chilla roll with green chutney' };
  function addRecipe(name, r) { if (name && r && !RECIPES.has(name.toLowerCase())) RECIPES.set(name.toLowerCase(), r); }
  CRAVINGS.forEach((c) => c.extra && addRecipe(c.healthier.name, c.extra.r));
  SD.POOL.forEach((o) => addRecipe(o.name, o.r));
  SD.STAPLES.forEach((o) => addRecipe(o.name, o.r));
  addRecipe('Peanut chikki (one piece)', { s: 1, m: 1, i: [['1 small piece', 'peanut chikki']], st: ['Buy small single pieces rather than a big slab, and have one with tea.'] });
  function findRecipe(name) {
    const k = String(name || '').toLowerCase().trim();
    return RECIPES.get(k) || RECIPES.get(RECIPE_ALIAS[k] || '') || null;
  }
  function recipeOut(name, r) {
    return { found: true, name, serves: r.s, minutes: r.m, ingredients: r.i.map(([qty, item]) => ({ qty, item })), steps: r.st.slice() };
  }

  /** Turn a built-in option into the shape pages use (adds diet labels, protein, price and recipe). */
  function decorate(opt, extra, which) {
    const o = Object.assign({}, opt);
    if (extra) {
      if (which === 'healthier') { o.d = extra.d; o.p = extra.p; o.inr = extra.inr[1]; }
      if (which === 'lighter') { o.inr = extra.inr[2]; }
    }
    const out = { name: o.name, how: o.how, kcal: o.kcal };
    if (o.inr != null) out.inr = o.inr;
    if (which === 'healthier') {
      if (o.p != null) out.protein = o.p;
      if (o.d != null || o.p != null || o.inr != null) out.diet = dietList(o);
      const r = findRecipe(o.name);
      if (r) out.recipe = recipeOut(o.name, r);
    }
    return out;
  }

  /** Pick the pool alternative that best matches the craving's flavours and the diet filters. */
  function poolPick(tags, diet, exclude) {
    const scored = SD.POOL.filter((o) => o.name !== exclude).map((o) => ({
      o, fit: fitCount(o, diet), all: fitsAll(o, diet), overlap: o.f.filter((t) => (tags || []).includes(t)).length
    }));
    scored.sort((a, b) => (b.all - a.all) || (b.fit - a.fit) || (b.overlap - a.overlap) || (a.o.kcal - b.o.kcal));
    return scored[0] || null;
  }

  // Flavour-based fallbacks for cravings that are not in the library.
  const PROFILES = [
    { id: 'sweet', words: ['sweet', 'sugar', 'sugary', 'dessert', 'treat', 'caramel', 'honey', 'vanilla', 'strawberry', 'syrup', 'pie', 'tart'],
      healthier: { name: 'Fruit with yogurt and a little honey', how: 'A bowl of berries or sliced apple with Greek yogurt, cinnamon and a drizzle of honey.', kcal: 160 },
      lighter: { name: 'A small, plated portion of the real thing', how: 'Put a small portion on a plate, sit down, and eat it slowly without a screen.', kcal: 150 },
      original: 350 },
    { id: 'salty', words: ['salty', 'salt', 'crunchy', 'crispy', 'snack', 'savory', 'savoury', 'pretzel', 'crackers'],
      healthier: { name: 'Crunchy veggies with hummus', how: 'Carrot, cucumber and pepper sticks with a few spoonfuls of hummus, or a small handful of salted nuts.', kcal: 160 },
      lighter: { name: 'One portioned bowl', how: 'Measure one serving into a bowl and put the packet away before you start.', kcal: 160 },
      original: 330 },
    { id: 'creamy', words: ['creamy', 'rich', 'cream', 'butter', 'buttery'],
      healthier: { name: 'Greek yogurt or a blended smoothie', how: 'Thick Greek yogurt or a frozen-banana smoothie gives the same creamy feel with protein.', kcal: 180 },
      lighter: { name: 'Half portion, slowly', how: 'Have half your usual portion in a small dish, and pair it with something fresh.', kcal: 200 },
      original: 400 },
    { id: 'spicy', words: ['spicy', 'hot', 'chilli', 'chili', 'jalapeno', 'buffalo'],
      healthier: { name: 'Spicy roasted veg or chicken', how: 'Roast veg or chicken with chilli, smoked paprika and garlic; hot sauce adds kick with almost no calories.', kcal: 250 },
      lighter: { name: 'Smaller portion, extra hot sauce', how: 'Keep the dish but have a smaller portion and lean on hot sauce for flavour.', kcal: 300 },
      original: 500 },
    { id: 'fried', words: ['fried', 'greasy', 'fast food', 'junk', 'deep fried', 'oily'],
      healthier: { name: 'Air-fried or oven-baked version', how: 'Make it at home in the oven or air fryer with a light spray of oil.', kcal: 280 },
      lighter: { name: 'Smallest size, skip the extras', how: 'Order the smallest size, skip the creamy sauces, and add a side salad.', kcal: 350 },
      original: 600 }
  ];

  function normalise(text) {
    return ' ' + String(text || '').toLowerCase().replace(/[^a-z0-9&' ]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  }

  // Pick the craving whose keyword ends latest in the text (usually the main noun, e.g.
  // "cheese pizza" -> pizza, "chocolate chip cookies" -> cookies). Ties go to the longer keyword.
  function findCraving(text) {
    let best = null;
    for (const c of CRAVINGS) {
      for (const k of c.keys) {
        // Match at the start of a word (so "rum" does not match "crumble"); plurals still match.
        const idx = text.lastIndexOf(' ' + k);
        if (idx < 0) continue;
        const end = idx + 1 + k.length;
        if (!best || end > best.end || (end === best.end && k.length > best.len)) {
          best = { craving: c, end, len: k.length };
        }
      }
    }
    return best && best.craving;
  }

  const MOOD_TIP = {
    stressed: 'Stress cravings are real. Take three slow breaths before your first bite.',
    bored: 'If this is boredom, a 10-minute task might make the craving fade on its own.',
    tired: 'Tired cravings are for quick energy. A glass of water and some protein help more than sugar.',
    sad: 'Comfort food is fine. Serve it nicely and eat it slowly, without a screen.',
    anxious: 'Something with protein and fibre keeps the sugar crash away.',
    celebrating: 'Enjoy it with people, and skip the extras you do not love.',
    hungry: 'If you are truly hungry, make it a proper meal with protein and vegetables.'
  };

  function swapCraving({ craving, diet, mood, hunger }) {
    const raw = String(craving || '').trim();
    const text = normalise(raw);
    diet = Array.isArray(diet) ? diet.filter((k) => DIETS[k]) : [];
    const hit = findCraving(text);
    let result;
    if (hit) {
      const e = hit.extra;
      result = {
        craving: raw,
        matched: hit.label,
        confidence: 'high',
        original: Object.assign({ name: hit.label + ' (' + hit.portion + ')', kcal: hit.kcal }, e ? { inr: e.inr[0] } : {}),
        healthier: decorate(hit.healthier, e, 'healthier'),
        lighter: decorate(hit.lighter, e, 'lighter'),
        tip: hit.tip,
        tags: hit.tags.slice().concat(hit.region ? [hit.region] : [])
      };
    } else {
      const profile = PROFILES.find((p) => p.words.some((w) => text.includes(' ' + w) || text.includes(w + ' '))) || null;
      if (profile) {
        result = {
          craving: raw, matched: null, confidence: 'low',
          original: { name: raw || 'Your craving', kcal: profile.original },
          healthier: Object.assign({}, profile.healthier),
          lighter: Object.assign({}, profile.lighter),
          tip: 'I don\'t know "' + raw + '" specifically, so this is based on it sounding ' + profile.id + '.',
          tags: [profile.id]
        };
      } else {
        result = {
          craving: raw, matched: null, confidence: 'low',
          original: { name: raw || 'Your craving', kcal: 400 },
          healthier: { name: 'Water first, then a balanced snack', how: 'Drink a glass of water and wait 10 minutes. If you are still hungry, have a protein + fibre snack like an apple with peanut butter.', kcal: 200 },
          lighter: { name: 'A small, mindful portion', how: 'Have about half your usual portion on a plate, sit down, and enjoy every bite without distractions.', kcal: 200 },
          tip: 'I don\'t have "' + raw + '" in my list yet. Try naming the food (e.g. "pizza", "samosa") for a tailored swap.',
          tags: []
        };
      }
    }

    // Diet filters: if the usual healthier option doesn't fit, swap in one that does.
    if (diet.length) {
      const h = hit && hit.extra ? Object.assign({}, hit.healthier, { d: hit.extra.d, p: hit.extra.p, inr: hit.extra.inr[1] }) : null;
      if (!h || !fitsAll(h, diet)) {
        const pick = poolPick(result.tags, diet, h && h.name);
        if (pick && (pick.all || !h || pick.fit > fitCount(h, diet))) {
          result.healthier = decorate(pick.o, null, 'healthier');
          const names = diet.map((k) => DIETS[k].label.toLowerCase()).join(', ');
          result.filterNote = pick.all
            ? 'Picked to match your filters (' + names + ').'
            : 'Nothing matched every filter (' + names + '), so this is the closest fit.';
        }
      }
    }

    if (mood && MOOD_TIP[mood]) result.tip = MOOD_TIP[mood] + ' ' + result.tip;
    const hu = Number(hunger);
    if (hu >= 1 && hu <= 2) result.tip = 'You rated your hunger ' + hu + ' of 5, so this may be boredom or habit rather than hunger. Wait 10 minutes with a glass of water, then decide. ' + result.tip;
    else if (hu >= 5) result.tip = 'You are really hungry, so a proper meal will beat any snack. ' + result.tip;
    return result;
  }

  // ---------- Water ----------
  const ACTIVITY_WATER = { sedentary: 0, light: 250, moderate: 500, active: 750, very: 1000 };
  const CLIMATE_WATER = { cool: 0, mild: 0, hot: 500 };

  /** Extra ml for heat and humidity from a real forecast (Open-Meteo). */
  function weatherExtra(wx) {
    const t = Number(wx.tempMaxC), h = Number(wx.humidity);
    if (!isFinite(t)) return 0;
    let extra = t >= 38 ? 1000 : t >= 34 ? 750 : t >= 30 ? 500 : t >= 27 ? (h >= 70 ? 350 : 250) : 0;
    if (t >= 30 && h >= 75) extra += 250;
    return Math.min(1000, extra);
  }

  function waterGoal(p) {
    const w = Number(p.weightKg);
    const base = w > 20 && w < 350 ? w * 33 : 2000;
    const wx = p.climate === 'auto' && p.weather && isFinite(Number(p.weather.tempMaxC)) ? p.weather : null;
    const climateMl = wx ? weatherExtra(wx) : (CLIMATE_WATER[p.climate] || 0);
    const extra = (ACTIVITY_WATER[p.activity] || 0) + climateMl;
    const goalMl = Math.max(1500, Math.min(5000, Math.round((base + extra) / 50) * 50));
    const parts = [w > 20 ? Math.round(w) + ' kg × 33 ml' : 'a 2,000 ml baseline (add your weight for a better estimate)'];
    if (ACTIVITY_WATER[p.activity]) parts.push('+' + ACTIVITY_WATER[p.activity] + ' ml for activity');
    if (wx) {
      const where = wx.place ? ' in ' + wx.place : '';
      parts.push(climateMl ? '+' + climateMl + ' ml because today' + where + ' reaches ' + Math.round(wx.tempMaxC) + ' C' + (Number(wx.humidity) >= 70 ? ' and is humid' : '')
        : 'no weather extra (today' + where + ' tops out at ' + Math.round(wx.tempMaxC) + ' C)');
    } else if (CLIMATE_WATER[p.climate]) parts.push('+' + CLIMATE_WATER[p.climate] + ' ml for hot weather');
    return { goalMl, weatherMl: wx ? climateMl : null, explanation: 'Based on ' + parts.join(', ') + '.' };
  }

  function waterTip({ consumedMl, goalMl, hour, entries }) {
    consumedMl = Number(consumedMl) || 0;
    goalMl = Number(goalMl) || 2000;
    entries = entries || [];
    const pct = consumedMl / goalMl;
    // Expected pace across a 7:00-22:00 waking day
    const dayFrac = Math.min(1, Math.max(0, (hour - 7) / 15));
    const expected = goalMl * dayFrac;
    const caffeinated = entries.filter((e) => e.type === 'coffee' || e.type === 'tea' || e.type === 'soda').length;

    if (pct >= 1) return { mood: 'great', message: 'Goal reached! Keep sipping when you are thirsty, especially around exercise.' };
    if (caffeinated >= 3 && caffeinated > entries.length / 2) return { mood: 'ok', message: 'Most of today\'s drinks have caffeine. Make the next one plain water.' };
    if (entries.length === 0 && hour >= 10) return { mood: 'behind', message: 'Nothing logged yet today. Start with a big glass of water now, it is the easiest win.' };
    if (consumedMl < expected - 500) {
      const gap = Math.round((expected - consumedMl) / 50) * 50;
      return { mood: 'behind', message: 'You are about ' + gap + ' ml behind pace. Try a full glass now and one with your next meal.' };
    }
    if (hour >= 20 && pct < 0.8) return { mood: 'behind', message: 'It is getting late. Have a glass now, but don\'t chug it all before bed.' };
    if (consumedMl >= expected) return { mood: 'great', message: 'You are on or ahead of pace. Nice work, keep a bottle within reach.' };
    return { mood: 'ok', message: 'Roughly on track. ' + Math.round(goalMl - consumedMl) + ' ml to go; a glass every hour or two will get you there.' };
  }

  // ---------- Body ----------
  function bodyInsight({ bmi, bmiCategory, target, consumedKcal, foods, goal }) {
    const msgs = [];
    if (bmi) {
      if (bmiCategory === 'Healthy') msgs.push('Your BMI (' + bmi.toFixed(1) + ') is in the healthy range. Focus on habits that keep you feeling good.');
      else if (bmiCategory === 'Underweight') msgs.push('Your BMI (' + bmi.toFixed(1) + ') is below the typical range. Nutrient-dense foods like nuts, eggs and whole grains can help; a doctor can advise too.');
      else msgs.push('Your BMI is ' + bmi.toFixed(1) + ' (' + bmiCategory.toLowerCase() + '). BMI ignores muscle and build, so treat it as a rough guide, not a verdict.');
    } else {
      msgs.push('Add your height and weight to see your BMI and a daily calorie target.');
    }
    if (target) {
      const left = Math.round(target - consumedKcal);
      if (!foods || foods.length === 0) msgs.push('Your target is about ' + Math.round(target) + ' kcal today. Log meals as you go to see what is left.');
      else if (left > 300) msgs.push(left + ' kcal left today. Plan a balanced meal with protein and veg so you are not tempted by a late snack.');
      else if (left >= 0) msgs.push('Only ' + left + ' kcal left. If a craving hits, try the Craving Swapper for a lighter option.');
      else msgs.push('You are ' + Math.abs(left) + ' kcal over today. That is fine once in a while; one day does not undo your progress.');
    }
    if (foods && foods.length) {
      const big = foods.slice().sort((a, b) => b.kcal - a.kcal)[0];
      if (big && big.kcal >= 600) msgs.push('"' + big.name + '" was your biggest item (' + big.kcal + ' kcal). The swapper may have a lighter version.');
    }
    if (goal === 'lose') msgs.push('For weight loss, a steady 0.25-0.5 kg per week is a realistic pace.');
    return { messages: msgs.slice(0, 4) };
  }

  // ---------- Saved swaps ----------
  function savedSummary({ swaps }) {
    swaps = swaps || [];
    if (!swaps.length) return { headline: 'No saved swaps yet.', details: ['Use the Craving Swapper and tap "Save swap" on ideas you like.'] };
    const tried = swaps.filter((s) => s.tried).length;
    const saved = swaps.reduce((sum, s) => sum + Math.max(0, s.kcalSaved || 0), 0);
    const tagCount = {};
    swaps.forEach((s) => (s.tags || []).forEach((t) => (tagCount[t] = (tagCount[t] || 0) + 1)));
    const topTag = Object.keys(tagCount).sort((a, b) => tagCount[b] - tagCount[a])[0];
    const details = [];
    details.push('You have tried ' + tried + ' of ' + swaps.length + '.');
    if (saved > 0) details.push('Choosing the healthier option for each would save about ' + saved.toLocaleString() + ' kcal in total.');
    if (topTag) details.push('Your cravings lean ' + topTag + '. Keeping a go-to ' + topTag + ' swap ready at home makes it easier.');
    const untried = swaps.find((s) => !s.tried);
    if (untried) details.push('Next one to try: ' + untried.healthier + ' (for "' + untried.craving + '").');
    return { headline: swaps.length + ' saved swap' + (swaps.length === 1 ? '' : 's'), details };
  }


  // ---------- Smarter swaps: moods and craving of the day ----------
  function moodCravings({ mood }) {
    const m = SD.MOODS[mood];
    if (!m) return { mood: mood || '', likely: [], message: 'Notice what you are feeling before you eat; it makes the choice easier.', nonFood: 'Drink a glass of water and wait 10 minutes.', suggest: '' };
    return { mood, label: m.label, likely: m.likely.slice(), message: m.message, nonFood: m.nonFood, suggest: m.suggest };
  }

  function dayNumber(d) { return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000); }

  function cravingOfDay({ hour, diet, recent }) {
    const h = Number(hour);
    const hh = h < 5 ? h + 24 : h;
    const slot = SD.TIMES.find((t) => hh >= t.from && hh < t.to) || SD.TIMES[0];
    const recentSet = new Set((recent || []).map((r) => String(r).toLowerCase()));
    const list = slot.cravings.filter((c) => !recentSet.has(c)).concat(slot.cravings.filter((c) => recentSet.has(c)));
    const pick = list[dayNumber(new Date()) % list.length];
    const swap = swapCraving({ craving: pick, diet });
    const name = swap.matched || pick;
    return {
      slot: slot.id,
      craving: pick,
      headline: 'This ' + slot.label + ': ' + name.toLowerCase(),
      why: slot.why + ' Get ahead of it with ' + swap.healthier.name.toLowerCase() + '.',
      swap
    };
  }

  // ---------- Recipes, meal plan and grocery list ----------
  function recipe({ name, how }) {
    const r = findRecipe(name);
    if (r) return recipeOut(name, r);
    const steps = String(how || '').split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);
    return { found: false, name: name || 'Recipe', serves: 1, minutes: null, ingredients: [], steps: steps.length ? steps : ['No detailed recipe for this one yet.'] };
  }

  const MEAL_TAGS = { Breakfast: ['breakfast'], Lunch: ['savory', 'comfort', 'carbs', 'fast food', 'cheesy', 'spicy'], Dinner: ['savory', 'comfort', 'carbs', 'fast food', 'cheesy', 'spicy'], Snack: ['sweet', 'salty', 'crunchy', 'creamy', 'drink', 'cold', 'fried', 'baked', 'fizzy'] };
  const SLOTS = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];

  /**
   * options: [{ key, name, kcal, tags?, meals?, d?, p?, inr? }]. Returns 7 days of { Breakfast, Lunch, Dinner, Snack } keys.
   * Saved swaps go where their flavour suits; staples fill the rest.
   */
  function planWeek({ options, diet, start }) {
    options = (options || []).filter((o) => o && o.key && o.name);
    diet = (diet || []).filter((k) => DIETS[k]);
    const staples = SD.STAPLES.filter((s) => fitsAll(s, diet)).map((s, i) => ({ key: 'staple:' + SD.STAPLES.indexOf(s), name: s.name, kcal: s.kcal, meals: s.meals }));
    const suits = (o, slot) => (o.meals && o.meals.length ? o.meals.includes(slot) : (o.tags || []).some((t) => MEAL_TAGS[slot].includes(t)));
    const pools = {};
    SLOTS.forEach((slot) => {
      const swaps = options.filter((o) => suits(o, slot));
      const st = staples.filter((o) => suits(o, slot));
      pools[slot] = { swaps, staples: st };
    });
    const startDate = start ? new Date(start + 'T00:00:00') : new Date();
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(startDate);
      d.setDate(d.getDate() + i);
      const meals = {};
      SLOTS.forEach((slot, si) => {
        const p = pools[slot];
        // Use a saved swap on about every other day per slot so the week stays varied.
        const useSwap = p.swaps.length && ((i + si) % 2 === 0 || !p.staples.length);
        const list = useSwap ? p.swaps : p.staples;
        meals[slot] = list.length ? list[(i + si) % list.length].key : null;
      });
      const pad = (n) => String(n).padStart(2, '0');
      days.push({ date: d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()), meals });
    }
    const used = options.filter((o) => days.some((d) => SLOTS.some((sl) => d.meals[sl] === o.key))).length;
    return {
      days,
      note: options.length
        ? 'Planned ' + used + ' of your saved swaps across the week, with simple staples in between.'
        : 'You have no saved swaps yet, so this week uses simple staples. Save swaps to see them here.'
    };
  }

  const AISLES = [
    ['Fruit and vegetables', /banana|apple|grape|berr|mango|lemon|lime|onion|tomato|potato|carrot|cucumber|spinach|capsicum|pepper|mushroom|lettuce|cabbage|cauliflower|broccoli|vegetable|veg\b|greens|bok choy|zucchini|ginger|garlic|chilli|coriander|mint|herbs|avocado|fruit|peas|beans or broccoli|spring onion|sweet potato|curry leaves/],
    ['Dairy and eggs', /milk|curd|yogurt|yoghurt|paneer|cheese|cheddar|mozzarella|butter|ghee|egg/],
    ['Protein', /chicken|fish|shrimp|turkey|tofu|soya|patty|protein powder/],
    ['Grains and bread', /oat|rice|pasta|macaroni|noodle|bread|pita|tortilla|roti|phulka|pav|flour|besan|cornflakes|panko|soba/],
    ['Pulses, nuts and seeds', /dal|moong|chana|chickpea|rajma|lentil|bean|sprouts|almond|walnut|peanut|nut|makhana|date|coconut|hummus|kernels/]
  ];
  function aisleFor(item) {
    const t = item.toLowerCase();
    for (const [name, re] of AISLES) if (re.test(t)) return name;
    return 'Spices, sauces and pantry';
  }

  /** Add up quantities that share a unit: ["1/2 cup", "1 cup", "2"] -> "1 1/2 cup + 2". */
  function sumQty(list) {
    const totals = new Map();
    const other = [];
    list.forEach((q) => {
      const m = String(q).trim().match(/^(\d+\/\d+|\d+(?:\.\d+)?)\s*(.*)$/);
      if (!m) { if (!other.includes(q)) other.push(q); return; }
      const n = m[1].includes('/') ? Number(m[1].split('/')[0]) / Number(m[1].split('/')[1]) : Number(m[1]);
      const unit = m[2].trim();
      totals.set(unit, (totals.get(unit) || 0) + n);
    });
    const frac = (n) => {
      const whole = Math.floor(n + 1e-9), rest = n - whole;
      const f = [[0.25, '1/4'], [1 / 3, '1/3'], [0.5, '1/2'], [2 / 3, '2/3'], [0.75, '3/4']].find(([v]) => Math.abs(rest - v) < 0.04);
      if (rest < 0.04) return String(whole);
      if (f) return (whole ? whole + ' ' : '') + f[1];
      return String(Math.round(n * 10) / 10);
    };
    const parts = [];
    totals.forEach((n, unit) => parts.push(frac(n) + (unit ? ' ' + unit : '')));
    return parts.concat(other).join(' + ');
  }

  /** items: [{ name, recipe? }] -> grocery list grouped by aisle. */
  function groceryList({ items }) {
    const map = new Map();
    const missing = [];
    (items || []).forEach((it) => {
      const r = it.recipe && Array.isArray(it.recipe.ingredients) ? it.recipe : (findRecipe(it.name) ? recipeOut(it.name, findRecipe(it.name)) : null);
      if (!r || !r.ingredients.length) { if (it.name && !missing.includes(it.name)) missing.push(it.name); return; }
      r.ingredients.forEach((ing) => {
        const key = String(ing.item).toLowerCase().replace(/\s*\(.*?\)\s*/g, ' ').trim();
        const cur = map.get(key) || { item: ing.item.replace(/\s*\(.*?\)\s*/g, ' ').trim(), qty: [], count: 0, for: [] };
        cur.qty.push(ing.qty);
        cur.count++;
        if (!cur.for.includes(it.name)) cur.for.push(it.name);
        map.set(key, cur);
      });
    });
    const sections = {};
    map.forEach((v) => {
      const a = aisleFor(v.item);
      (sections[a] = sections[a] || []).push({ item: v.item, qty: sumQty(v.qty), count: v.count, for: v.for });
    });
    const order = AISLES.map((a) => a[0]).concat(['Spices, sauces and pantry']);
    return {
      sections: order.filter((n) => sections[n]).map((n) => ({ name: n, items: sections[n].sort((a, b) => a.item.localeCompare(b.item)) })),
      missing
    };
  }

  // ---------- Habits: daily check-in ----------
  function dailyCheckin({ mood, energy, sleepHours, yesterday, streak }) {
    const y = yesterday || {};
    const e = Number(energy) || 3;
    const sl = Number(sleepHours);
    const tips = [];
    if (sl && sl < 6.5) tips.push({ focus: 'sleep', tip: 'You slept about ' + sl + ' hours. Keep caffeine before 2 pm today and aim to be in bed 30 minutes earlier tonight.' });
    if (y.waterGoal && y.waterMl < y.waterGoal * 0.7) tips.push({ focus: 'water', tip: 'Yesterday you reached ' + Math.round((y.waterMl / y.waterGoal) * 100) + '% of your water goal. Start today with a full glass before breakfast.' });
    if (y.stepGoal && y.steps != null && y.steps < y.stepGoal * 0.6) tips.push({ focus: 'move', tip: 'Steps were low yesterday (' + Number(y.steps).toLocaleString() + '). A 15-minute walk after lunch adds about 1,800.' });
    if (y.kcalTarget && y.kcal > y.kcalTarget * 1.15) tips.push({ focus: 'food', tip: 'Yesterday ran a bit over your calorie target. No need to make up for it; just build today\'s meals around protein and vegetables.' });
    if (mood === 'low') tips.unshift({ focus: 'mind', tip: 'Sorry today feels low. Be gentle with yourself: one small win, like a walk in daylight or a call with a friend, is enough.' });
    if (e <= 2 && !tips.some((t) => t.focus === 'sleep')) tips.push({ focus: 'sleep', tip: 'Low energy today. Water first, a protein-rich breakfast, and a few minutes outside will help more than sugar.' });
    if (!tips.length) {
      tips.push(mood === 'great'
        ? { focus: 'mind', tip: 'You are feeling good. Use the energy to prep tomorrow\'s snack so a craving finds a swap ready.' }
        : { focus: 'water', tip: 'A steady day. Keep a bottle within reach and log meals as you go.' });
    }
    const t = tips[0];
    const s = Number(streak) || 0;
    return { tip: t.tip + (s >= 2 ? ' That is a ' + s + '-day check-in streak.' : ''), focus: t.focus };
  }

  // ---------- Progress insights ----------
  function progressInsight({ water, kcal, weight, sleep, steps, workouts, journal, savings }) {
    const msgs = [];
    if (water && water.days) msgs.push('Water: you met your goal on ' + water.daysMet + ' of the last ' + water.days + ' days' + (water.daysMet >= water.days * 0.7 ? '. Great consistency.' : '. Try linking a glass to each meal.'));
    if (kcal && kcal.target && kcal.logged) msgs.push('Calories: you averaged ' + Math.round(kcal.avg) + ' kcal on logged days, against a target of ' + Math.round(kcal.target) + '.');
    if (weight && weight.first != null && weight.last != null && weight.count > 1) {
      const ch = Math.round((weight.last - weight.first) * 10) / 10;
      let line = 'Weight: ' + (ch === 0 ? 'steady' : (ch < 0 ? 'down ' : 'up ') + Math.abs(ch) + ' kg') + ' over this period.';
      if (weight.goal) {
        const left = Math.round((weight.last - weight.goal) * 10) / 10;
        line += Math.abs(left) < 0.3 ? ' You are at your goal weight.' : ' ' + Math.abs(left) + ' kg to your goal.';
      }
      msgs.push(line);
    }
    if (sleep && sleep.avg) msgs.push('Sleep averaged ' + sleep.avg.toFixed(1) + ' hours' + (sleep.avg < 7 ? '; even 30 more minutes helps cravings.' : '.'));
    if (steps && steps.avg) msgs.push('Steps averaged ' + Math.round(steps.avg).toLocaleString() + ' a day' + (steps.goal ? (steps.avg >= steps.goal ? ', above your ' + steps.goal.toLocaleString() + ' goal' : ', ' + Math.round(steps.goal - steps.avg).toLocaleString() + ' short of your goal') : '') + (steps.walkKcal ? '. Walking burned about ' + Math.round(steps.walkKcal).toLocaleString() + ' kcal in this period.' : '.'));
    if (workouts && workouts.minutes) msgs.push('You exercised on ' + workouts.days + ' day' + (workouts.days === 1 ? '' : 's') + ': ' + Math.round(workouts.minutes) + ' minutes, about ' + Math.round(workouts.kcal).toLocaleString() + ' extra kcal burned.');
    if (journal && journal.total) {
      const pct = Math.round((journal.boredom / journal.total) * 100);
      msgs.push(journal.boredom + ' of your ' + journal.total + ' logged cravings (' + pct + '%) looked like boredom or habit, not hunger.');
    }
    if (savings && savings.swaps) msgs.push('Swaps saved you about ' + Math.round(savings.kcal).toLocaleString() + ' kcal and ₹' + Math.round(savings.inr).toLocaleString() + '.');
    if (!msgs.length) msgs.push('Log water, food and a few swaps for a week and your trends will show up here.');
    return { messages: msgs.slice(0, 5) };
  }

  // ---------- Pet companion ----------
  function petStatus({ name, health, today, parts, family }) {
    const n = name || 'Your companion';
    const td = today || {};
    const p = parts || {};
    const pet = family === 'pet';
    const done = Object.keys(td).filter((k) => td[k]).length;
    const half = (k) => p[k] > 0 && !td[k];
    const pct = (k) => Math.round((p[k] || 0) * 100) + '%';
    if (health < 35) return { message: n + (pet ? ' is feeling low.' : ' is wilting.') + ' Any progress today helps: even one glass of water adds growth.' };
    if (done >= 3) return { message: n + ' is thriving. ' + done + ' goals done today.' };
    if (half('water')) return { message: n + ' grew a little from your water so far (' + pct('water') + '). Finish the goal for a full point.' };
    if (half('steps')) return { message: 'Your steps are ' + pct('steps') + ' of the way there, and ' + n + ' is growing with them.' };
    if (!td.water) return { message: pet ? n + ' wants a drink with you. Every glass of water helps it grow.' : n + ' is thirsty, like you. Every glass of water helps it grow.' };
    if (!td.checkin) return { message: 'Do your daily check-in, and ' + n + (pet ? ' gets a happy boost.' : ' gets a little sun.') };
    if (!td.food) return { message: 'Log your meals today to keep ' + n + ' growing.' };
    return { message: n + ' is doing well. Every bit of progress today helps it grow.' };
  }

  Object.assign(BI, {
    normalise, swapCraving, moodCravings,
    handlers: Object.assign(BI.handlers || {}, { swapCraving, waterGoal, waterTip, bodyInsight, savedSummary, moodCravings, cravingOfDay, recipe, planWeek, groceryList, dailyCheckin, progressInsight, petStatus })
  });

  // Exposed for the swapper's example chips.
  FB.builtinExamples = ['pizza', 'chocolate', 'samosa', 'vada pav', 'jalebi', 'ice cream', 'chips', 'pani puri', 'burger', 'biryani', 'soda', 'milkshake'];
  FB.builtinDiets = DIETS;
  FB.builtinFindRecipe = (name) => { const r = findRecipe(name); return r ? recipeOut(name, r) : null; };
})();
