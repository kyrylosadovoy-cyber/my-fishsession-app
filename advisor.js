// Local, explainable fishing guidance. No network calls or image analysis.
const FishingAdvisor = (() => {
  const profiles = {
    pike: { aliases: ['pike', 'щука', 'snoek'], method: 'spinning', habitat: 'Try the edge of vegetation or a change in depth where cover meets open water.', lure: 'Start with a medium-sized moving lure or soft plastic, retrieved steadily with short pauses.' },
    perch: { aliases: ['perch', 'окунь', 'baars'], method: 'spinning', habitat: 'Look for structure, weed edges and groups of small baitfish.', lure: 'Try a small soft plastic or small lure with short lifts and pauses.' },
    walleye: { aliases: ['walleye', 'zander', 'судак', 'snoekbaars'], method: 'spinning', habitat: 'Explore a depth change or a slower edge near the bottom.', lure: 'Try a soft plastic near the bottom with controlled lifts and pauses.' },
    trout: { aliases: ['trout', 'форель', 'forel'], method: 'fly', habitat: 'In flowing water, look for seams and quieter pockets. In still water, explore changes in depth.', lure: 'Match small natural food you can see, and try a natural drift or gentle retrieve.' },
    carp: { aliases: ['carp', 'карп', 'сазан', 'karper'], method: 'float', habitat: 'Look for quieter margins and areas where fish are visibly feeding.', lure: 'Present a small bait near the bottom and give the area time before moving.' },
    bass: { aliases: ['bass', 'басс', 'zeebaars'], method: 'spinning', habitat: 'Look for cover, shaded edges and changes in depth.', lure: 'Try a soft plastic near cover, varying a steady retrieve with pauses.' },
    salmon: { aliases: ['salmon', 'лосось', 'семга', 'zalm'], method: 'fly', habitat: 'Where fishing is permitted, look for current seams and calmer holding water.', lure: 'Start with a controlled drift suited to the current and observe the response.' }
  };
  const methods = {
    spinning: 'Fan-cast through a few depths, keeping the retrieve controlled. Change one variable at a time.',
    float: 'Set the float to present bait at the observed feeding depth. Try a shallow pass, then adjust gradually.',
    feeder: 'Choose a repeatable, reachable bottom spot. Start with a modest amount of feed and watch for bites.',
    fly: 'Present a suitable fly with a natural drift where possible. Change depth or retrieve if there is no response.'
  };
  function findProfile(text) {
    const lower = String(text || '').toLowerCase();
    return Object.entries(profiles).flatMap(([key, p]) => p.aliases.map(alias => ({ key, alias })))
      .sort((a, b) => b.alias.length - a.alias.length).find(({ alias }) => lower.includes(alias))?.key || '';
  }
  function speciesKey(text) {
    const normalized = String(text || '').trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
    const entry = Object.entries(profiles).find(([, profile]) =>
      profile.aliases.some(alias => alias.replace(/ё/g, 'е') === normalized));
    return entry ? entry[0] : normalized;
  }
  function infer(text, choices, fallback) {
    return Object.entries(choices).find(([, words]) => words.some(word => text.includes(word)))?.[0] || fallback;
  }
  function suggest(input = {}) {
    const text = [input.description, input.place, input.gear].filter(Boolean).join(' ').toLowerCase();
    const key = findProfile(input.species) || (!input.species?.trim() ? findProfile(text) : '');
    const profile = profiles[key];
    const weather = input.weather && input.weather !== 'unknown' ? input.weather :
      infer(text, { storm: ['thunder', 'lightning', 'гроза', 'молни', 'onweer'], windy: ['windy', 'strong wind', 'ветер', 'ветрено', 'winderig', 'harde wind'],
        rain: ['rain', 'дожд', 'regen'], cloudy: ['cloudy', 'облачно', 'bewolkt'], calm: ['calm', 'sunny', 'штиль', 'солнечно', 'windstil', 'zonnig'] }, 'unknown');
    const water = input.water && input.water !== 'unknown' ? input.water :
      infer(text, { river: ['river', 'stream', 'река', 'реч', 'rivier', 'stroming'], canal: ['canal', 'канал', 'kanaal'],
        coast: ['coast', 'sea', 'мор', 'залив', 'kust', 'zee'], lake: ['lake', 'reservoir', 'озеро', 'водохранилищ', 'meer', 'stuwmeer'] }, 'unknown');
    const clarity = input.clarity && input.clarity !== 'unknown' ? input.clarity :
      infer(text, { murky: ['murky', 'muddy', 'мутн', 'troebel'], clear: ['clear water', 'прозрачн', 'helder water'],
        stained: ['stained', 'tannic', 'цветная вода'] }, 'unknown');
    const season = input.season && input.season !== 'unknown' ? input.season :
      infer(text, { spring: ['spring', 'весна', 'весной', 'lente', 'voorjaar'], summer: ['summer', 'летом', 'лето', 'zomer'],
        autumn: ['autumn', 'fall season', 'осень', 'осенью', 'herfst'], winter: ['winter', 'зима', 'зимой'] }, 'unknown');
    const time = input.time && input.time !== 'unknown' ? input.time :
      infer(text, { dawn: ['dawn', 'рассвет', 'dageraad'], dusk: ['dusk', 'закат', 'сумер', 'schemering'], night: ['night', 'ночью', 'nacht'], day: ['daytime', 'днем', 'днём', 'overdag'] }, 'unknown');
    let method = input.method && input.method !== 'any' ? input.method : '';
    if (!method) method = infer(String(input.gear || '').toLowerCase(), {
      spinning: ['spinning', 'спиннинг', 'spinhengel'], float: ['float', 'поплав', 'dobber'], feeder: ['feeder', 'фидер'], fly: ['fly rod', 'нахлыст', 'vliegvissen']
    }, '') || profile?.method || 'float';
    const result = { method, title: method[0].toUpperCase() + method.slice(1) + ' starting plan',
      steps: [], reasons: [], alternative: '', cautions: [] };
    if (weather === 'storm' || infer(text, { storm: ['lightning', 'thunderstorm', 'гроза', 'молни'] }, '') === 'storm') {
      result.title = 'Wait for safer conditions';
      result.steps = ['Stop fishing and move away from the water to a safe shelter.', 'Resume planning when the storm has passed.'];
      result.reasons = ['Your description indicates a possible thunderstorm.'];
      result.alternative = 'Use the time to review your journal from a safe place.';
      result.cautions = ['Check local weather warnings before going back out.'];
      return result;
    }
    let habitat = profile?.habitat || 'Start with visible structure, an edge or a change in depth. Observe where fish or baitfish are active.';
    if (water === 'river' || water === 'canal') habitat += ' In current, compare the slower edge with the main flow.';
    if (water === 'lake') habitat += ' Compare the near-shore edge with a nearby drop-off.';
    if (water === 'coast') habitat += ' Check local tide and access conditions before choosing a spot.';
    result.steps.push(habitat, methods[method] || methods.float);
    if (method === 'spinning' && profile && ['pike', 'perch', 'walleye', 'bass'].includes(key)) result.steps.push(profile.lure);
    else if (method === 'fly' && profile?.method === 'fly') result.steps.push(profile.lure);
    else if (method === 'float' && key === 'carp') result.steps.push(profile.lure);
    else result.steps.push('Choose bait or a presentation appropriate to the target species and the tackle you actually have.');
    if (clarity === 'clear') {
      result.steps.push('In clear water, start with a natural-looking presentation and avoid disturbing the shallows.');
      result.reasons.push('Clear water can make a subtle presentation worth trying.');
    } else if (clarity === 'murky' || clarity === 'stained') {
      result.steps.push('In reduced visibility, try a noticeable silhouette or gentle vibration and fish a smaller area carefully.');
      result.reasons.push('Reduced visibility may make a stronger signal easier to detect.');
    }
    if (weather === 'windy') {
      result.steps.push('If the wind makes casting or footing difficult, move to a sheltered, accessible bank.');
      result.reasons.push('Wind affects control and safe access.');
    } else if (weather === 'calm' && time === 'day') {
      result.steps.push('During bright daytime conditions, compare shade or deeper water with exposed shallows.');
    } else if (weather === 'snow') {
      result.steps.push('Snow and cold can make banks slippery. Check safe access and avoid unverified ice.');
      result.reasons.push('Cold conditions may change fish activity and access.');
    } else if (weather === 'rain' || weather === 'cloudy') {
      result.steps.push('With reduced light, compare a visible presentation with a natural one. Watch for changing weather.');
    }
    if (input.weatherSnapshot) {
      const { wind, gusts, temperature } = input.weatherSnapshot;
      if (weather !== 'windy' && (wind >= 20 || gusts >= 35))
        result.steps.push('The estimated wind or gusts may make footing and casting difficult. Choose sheltered access.');
      if (temperature <= 2)
        result.steps.push('Air is near freezing. Watch for slippery banks and do not assume ice is safe.');
    }
    if (['spring', 'summer', 'autumn', 'winter'].includes(season)) {
      const seasonal = {
        spring: 'Check local seasonal closures and spawning restrictions before choosing a spot.',
        summer: 'Compare cooler periods of the day and avoid stressing fish in very warm water.',
        autumn: 'Compare sheltered and open areas as conditions change through the season.',
        winter: 'Use only safe, legal access; slower presentations may be worth testing in cold water.'
      };
      result.steps.push(seasonal[season]);
      result.reasons.push('Season: ' + season + '. Local water temperature and rules can differ.');
    }
    if (time === 'dawn' || time === 'dusk')
      result.reasons.push('Low light may change fish activity. Watch for feeding before changing tactics.');
    if (time === 'night') result.steps.push('Choose familiar, legal access and use adequate lighting after dark.');
    if (profile) result.reasons.unshift('The target species suggests ' + profile.method + ' as one possible starting method.');
    else result.reasons.unshift('No recognized target species was supplied. The plan is intentionally general.');
    if (input.place?.trim()) result.reasons.push('Place entered: ' + input.place.trim() + '.');
    if (input.location) result.reasons.push('A location was selected. Coordinates alone do not identify water depth, habitat or fishing rules.');
    if (input.weatherDetails) result.reasons.push('Weather estimate: ' + input.weatherDetails + '.');
    if (input.gear?.trim()) result.reasons.push('Available tackle: ' + input.gear.trim() + '. Adapt the plan to what you have.');
    if (input.description?.trim()) result.reasons.push('The description was used for simple clues about water and weather.');
    result.alternative = method === 'spinning' ? 'Try a float presentation if fish are feeding slowly or the moving lure gets no response.' :
      method === 'feeder' ? 'Try a float in a nearby quiet margin if the bottom approach is not producing.' :
      method === 'fly' ? 'Try a different drift depth or a small change in fly size before moving spots.' :
      'Adjust the bait depth first. If you have suitable tackle, try a slow moving lure along the same edge.';
    result.cautions.push('Treat this as a starting hypothesis. Check local fishing rules, weather and safe access. Actual fish activity may differ.');
    return result;
  }
  return { suggest, speciesKey };
})();
if (typeof module !== 'undefined') module.exports = FishingAdvisor;
