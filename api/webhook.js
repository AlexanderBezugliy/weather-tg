const { Telegraf, Markup } = require('telegraf');
const axios = require('axios');

// Инициализация бота
const bot = new Telegraf(process.env.BOT_TOKEN);

// Константы для API
const WEATHER_API_URL = 'https://api.openweathermap.org/data/2.5/weather';
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/reverse';

// --- Логика бота ---

bot.start((ctx) => {
  ctx.reply(
    `Привет, ${ctx.from.first_name}! 🌍\nЯ помогу тебе узнать текущую погоду. Выбери удобный способ поиска:`,
    Markup.keyboard([
      [Markup.button.locationRequest('📍 Отправить мою локацию')],
      ['🏙 Выбрать город', '🏳️ Выбрать страну']
    ]).resize()
  );
});

bot.hears(['🏙 Выбрать город', '🏳️ Выбрать страну'], (ctx) => {
  ctx.reply('Просто напиши название города или страны в чат, и я найду погоду! ✍️');
});

bot.on('location', async (ctx) => {
  const { latitude: lat, longitude: lon } = ctx.message.location;
  
  let preciseAddress = null;
  try {
    const geoResponse = await axios.get(NOMINATIM_URL, {
      params: {
        lat,
        lon,
        format: 'jsonv2',
        'accept-language': 'ru'
      },
      headers: {
        'User-Agent': 'WeatherTelegramBot/1.0'
      }
    });
    
    if (geoResponse.data && geoResponse.data.address) {
      const addr = geoResponse.data.address;
      const street = addr.road || addr.pedestrian || addr.suburb || addr.city_district || '';
      const houseNumber = addr.house_number || '';
      const city = addr.city || addr.town || addr.village || '';
      preciseAddress = [street, houseNumber, city].filter(Boolean).join(', ');
    }
  } catch (err) {
    console.error('Геокодирование error:', err.message);
  }

  await handleWeatherRequest(ctx, { lat, lon }, preciseAddress);
});

bot.on('text', async (ctx) => {
  const query = ctx.message.text;
  if (query.startsWith('/') || ['🏙 Выбрать город', '🏳️ Выбрать страну'].includes(query)) return;
  await handleWeatherRequest(ctx, { q: query });
});

async function handleWeatherRequest(ctx, params, preciseAddress = null) {
  const apiKey = process.env.WEATHER_API_KEY;

  try {
    await ctx.reply('🔍 Получаю данные о погоде...');

    const response = await axios.get(WEATHER_API_URL, {
      params: {
        ...params,
        appid: apiKey,
        units: 'metric',
        lang: 'ru'
      }
    });

    const message = formatWeatherMessage(response.data, preciseAddress);
    await ctx.replyWithMarkdown(message);
  } catch (error) {
    console.error('Weather error:', error.message);
    if (error.response?.status === 401) return ctx.reply('❌ Ошибка: Неверный API ключ.');
    if (error.response?.status === 404) return ctx.reply('😔 Извини, я не нашел такое место.');
    await ctx.reply('😔 Произошла ошибка. Попробуй позже.');
  }
}

function formatWeatherMessage(data, preciseAddress = null) {
  const cityName = data.name;
  const country = data.sys.country;
  const temp = Math.round(data.main.temp);
  const feelsLike = Math.round(data.main.feels_like);
  const description = data.weather[0].description;
  const humidity = data.main.humidity;
  const windSpeed = data.wind.speed;

  const weatherEmoji = getWeatherEmoji(description);
  const locationDisplay = preciseAddress || `${cityName}${country ? `, ${country}` : ''}`;

  return `
📍 *Погода: ${locationDisplay}*

${weatherEmoji} *${description.charAt(0).toUpperCase() + description.slice(1)}*
🌡 Температура: *${temp}°C*
🌡 Ощущается как: *${feelsLike}°C*
💧 Влажность: *${humidity}%*
💨 Ветер: *${windSpeed} м/с*
  `;
}

function getWeatherEmoji(description) {
  const desc = description.toLowerCase();
  if (desc.includes('ясно')) return '☀️';
  if (desc.includes('облачно') || desc.includes('облака')) return '☁️';
  if (desc.includes('пасмурно')) return '🌥';
  if (desc.includes('дождь')) return '🌧';
  if (desc.includes('гроза')) return '⛈';
  if (desc.includes('снег')) return '❄️';
  return '🌈';
}

// --- Vercel Serverless Handler ---

module.exports = async (req, res) => {
  try {
    if (req.method === 'POST') {
      await bot.handleUpdate(req.body);
    }
    res.status(200).send('OK');
  } catch (error) {
    console.error('Handler error:', error);
    res.status(500).send('Error');
  }
};
