// Optional Open-Meteo integration helpers. No requests occur in these functions.
const FishingWeather = (() => {
  function coordinates(lat, lng) {
    if (lat === '' || lng === '' || lat == null || lng == null) return null;
    const latitude = Number(lat), longitude = Number(lng);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
    return { lat: latitude, lng: longitude };
  }
  function requestUrl(point) {
    const valid = coordinates(point?.lat, point?.lng);
    if (!valid) throw new Error('Invalid coordinates');
    const params = new URLSearchParams({
      latitude: valid.lat.toFixed(2), longitude: valid.lng.toFixed(2),
      current: 'temperature_2m,weather_code,wind_speed_10m,wind_gusts_10m,surface_pressure',
      wind_speed_unit: 'kmh', timezone: 'auto'
    });
    return 'https://api.open-meteo.com/v1/forecast?' + params;
  }
  function parse(data) {
    const c = data?.current;
    if (!c || !Number.isFinite(c.temperature_2m) || !Number.isFinite(c.weather_code) ||
        !Number.isFinite(c.wind_speed_10m) || !Number.isFinite(c.surface_pressure) ||
        typeof c.time !== 'string') throw new Error('Incomplete weather data');
    const code = c.weather_code;
    const category = code >= 95 ? 'storm' :
      ((code >= 71 && code <= 77) || code === 85 || code === 86) ? 'snow' :
      (code >= 51 && code <= 82) ? 'rain' :
      c.wind_speed_10m >= 20 ? 'windy' : code >= 2 ? 'cloudy' : 'calm';
    const conditions = code >= 95 ? 'Thunderstorm' : code >= 71 && code <= 77 ? 'Snow' :
      code >= 85 && code <= 86 ? 'Snow showers' : code >= 51 && code <= 82 ? 'Rain / showers' :
      code === 45 || code === 48 ? 'Fog' : code === 0 ? 'Clear' : 'Cloudy';
    return { category, temperature: c.temperature_2m, wind: c.wind_speed_10m,
      pressure: c.surface_pressure, gusts: Number.isFinite(c.wind_gusts_10m) ? c.wind_gusts_10m : null,
      time: c.time, conditions };
  }
  function describe(w) {
    return w.conditions + ', ' + w.temperature + ' °C, wind ' + w.wind + ' km/h' +
      (w.gusts == null ? '' : ' (gusts ' + w.gusts + ' km/h)') + ', surface pressure ' +
      w.pressure + ' hPa · ' + w.time + ' local · Open-Meteo';
  }
  function season(latitude, date = new Date()) {
    if (!Number.isFinite(latitude) || Math.abs(latitude) < 10) return null;
    const month = date.getUTCMonth();
    const northern = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer',
      'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'][month];
    if (latitude > 0) return northern;
    return { winter: 'summer', spring: 'autumn', summer: 'winter', autumn: 'spring' }[northern];
  }
  return { coordinates, requestUrl, parse, describe, season };
})();
if (typeof module !== 'undefined') module.exports = FishingWeather;
