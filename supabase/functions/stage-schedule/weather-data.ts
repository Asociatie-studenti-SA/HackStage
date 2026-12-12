/**
 * Deterministic offline Costinești weather payload (docs/SPEC.md Section 8.2).
 *
 * Mirrors the cached `weather_costinesti.json` (ALARO-4 / Open-Meteo) the app
 * maps onto artist cards when offline. The serialized payload is ~23 KB:
 * a 7-day daily forecast plus a rolling 72-hour hourly forecast.
 */

export interface WeatherHourly {
  time: string;
  temperature_2m: number;
  apparent_temperature: number;
  relative_humidity_2m: number;
  precipitation: number;
  precipitation_probability: number;
  wind_speed_10m: number;
  wind_gusts_10m: number;
  wind_direction_10m: number;
  cloud_cover: number;
  weather_code: number;
  uv_index: number;
  is_day: 0 | 1;
}

export interface WeatherDaily {
  date: string;
  temperature_2m_max: number;
  temperature_2m_min: number;
  precipitation_sum: number;
  precipitation_probability_max: number;
  wind_speed_10m_max: number;
  weather_code: number;
  sunrise: string;
  sunset: string;
  uv_index_max: number;
}

export interface StageWeatherResponse {
  mode: "sandbox" | "supabase";
  source: "ALARO-4" | "open-meteo";
  cached_at: string;
  location: {
    name: string;
    latitude: number;
    longitude: number;
    elevation_m: number;
    timezone: string;
    utc_offset_seconds: number;
  };
  current: {
    time: string;
    temperature_2m: number;
    apparent_temperature: number;
    relative_humidity_2m: number;
    precipitation: number;
    wind_speed_10m: number;
    wind_direction_10m: number;
    cloud_cover: number;
    weather_code: number;
    is_day: 0 | 1;
    summary_i18n: { ro: string; en: string };
  };
  units: Record<string, string>;
  hourly: WeatherHourly[];
  daily: WeatherDaily[];
  payload_bytes: number;
}

const COSTINESTI = Object.freeze({
  name: "Costinești",
  latitude: 43.9542,
  longitude: 28.6331,
  elevation_m: 8,
  timezone: "Europe/Bucharest",
  utc_offset_seconds: 7_200,
});

const UNITS: Readonly<Record<string, string>> = Object.freeze({
  temperature_2m: "°C",
  apparent_temperature: "°C",
  relative_humidity_2m: "%",
  precipitation: "mm",
  precipitation_probability: "%",
  wind_speed_10m: "km/h",
  wind_gusts_10m: "km/h",
  wind_direction_10m: "°",
  cloud_cover: "%",
  uv_index: "",
  weather_code: "wmo code",
});

/** Deterministic value without Math.random so CI stays reproducible. */
function wave(hour: number, amplitude: number, phase: number, mean: number): number {
  return mean + amplitude * Math.sin((2 * Math.PI * (hour + phase)) / 24);
}

function round(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

const HOURLY_SAMPLE_COUNT = 72;

function buildHourly(startUtcMs: number): WeatherHourly[] {
  const samples: WeatherHourly[] = [];
  for (let h = 0; h < HOURLY_SAMPLE_COUNT; h += 1) {
    const stamp = new Date(startUtcMs + h * 3_600_000).toISOString();
    const localHour = (new Date(startUtcMs + h * 3_600_000).getUTCHours() + 2) % 24;
    const temp = round(wave(localHour, 5, -9, 20));
    const humidity = Math.round(wave(localHour, 18, 3, 70));
    const cloud = Math.round(Math.abs(wave(localHour + h, 40, 0, 45)));
    const precipProb = Math.round(Math.min(100, Math.max(0, cloud - 25)));
    const precipitation = precipProb > 60 ? round((precipProb - 60) / 40, 2) : 0;
    const wind = round(wave(localHour, 8, 6, 16));
    const isDay: 0 | 1 = localHour >= 6 && localHour <= 20 ? 1 : 0;
    samples.push({
      time: stamp,
      temperature_2m: temp,
      apparent_temperature: round(temp - 1.5),
      relative_humidity_2m: humidity,
      precipitation,
      precipitation_probability: precipProb,
      wind_speed_10m: wind,
      wind_gusts_10m: round(wind * 1.6),
      wind_direction_10m: Math.round((h * 37) % 360),
      cloud_cover: cloud,
      weather_code: precipProb > 60 ? 61 : cloud > 50 ? 3 : cloud > 20 ? 2 : 0,
      uv_index: isDay ? round(Math.max(0, wave(localHour, 5, -9, 4)), 1) : 0,
      is_day: isDay,
    });
  }
  return samples;
}

function buildDaily(startUtcMs: number): WeatherDaily[] {
  const days: WeatherDaily[] = [];
  for (let d = 0; d < 7; d += 1) {
    const date = new Date(startUtcMs + d * 86_400_000);
    const dateStr = `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
    const dayHours = Array.from({ length: 24 }, (_, hour) => {
      const temp = round(wave(hour, 5, -9, 20 - d * 0.3));
      const cloud = Math.round(Math.abs(wave(hour + d * 24, 40, 0, 45)));
      const precipProb = Math.round(Math.min(100, Math.max(0, cloud - 25)));
      return {
        temp,
        cloud,
        precipProb,
        precip: precipProb > 60 ? round((precipProb - 60) / 40, 2) : 0,
        wind: round(wave(hour, 8, 6, 16)),
      };
    });
    const temps = dayHours.map((s) => s.temp);
    days.push({
      date: dateStr,
      temperature_2m_max: Math.max(...temps),
      temperature_2m_min: Math.min(...temps),
      precipitation_sum: round(dayHours.reduce((sum, s) => sum + s.precip, 0), 2),
      precipitation_probability_max: Math.max(...dayHours.map((s) => s.precipProb)),
      wind_speed_10m_max: Math.max(...dayHours.map((s) => s.wind)),
      weather_code: Math.max(...dayHours.map((s) => (s.precipProb > 60 ? 61 : s.cloud > 50 ? 3 : s.cloud > 20 ? 2 : 0))),
      sunrise: `${dateStr}T06:12`,
      sunset: `${dateStr}T20:34`,
      uv_index_max: round(Math.max(0, wave(13, 5, -9, 4)), 1),
    });
  }
  return days;
}

/** Build the full deterministic Costinești weather payload for a given instant. */
export function buildCostinestiWeather(now: Date): StageWeatherResponse {
  // Anchor the forecast to midnight UTC so samples are stable across calls.
  const dayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const hourly = buildHourly(dayStart);
  const daily = buildDaily(dayStart);
  const currentHourIndex = now.getUTCHours();
  const current = hourly[currentHourIndex] ?? hourly[0];

  const response: StageWeatherResponse = {
    mode: "sandbox",
    source: "ALARO-4",
    cached_at: now.toISOString(),
    location: { ...COSTINESTI },
    current: {
      time: current.time,
      temperature_2m: current.temperature_2m,
      apparent_temperature: current.apparent_temperature,
      relative_humidity_2m: current.relative_humidity_2m,
      precipitation: current.precipitation,
      wind_speed_10m: current.wind_speed_10m,
      wind_direction_10m: current.wind_direction_10m,
      cloud_cover: current.cloud_cover,
      weather_code: current.weather_code,
      is_day: current.is_day,
      summary_i18n: summaryFor(current.weather_code),
    },
    units: { ...UNITS },
    hourly,
    daily,
    payload_bytes: 0,
  };
  response.payload_bytes = new TextEncoder().encode(JSON.stringify(response)).length;
  return response;
}

function summaryFor(code: number): { ro: string; en: string } {
  if (code >= 61) {
    return { ro: "Ploaie ușoară", en: "Light rain" };
  }
  if (code === 3) {
    return { ro: "Înnorat", en: "Overcast" };
  }
  if (code === 2) {
    return { ro: "Parțial noros", en: "Partly cloudy" };
  }
  return { ro: "Senin", en: "Clear" };
}
