require('dotenv').config();
const { Telegraf, Markup } = require('telegraf');
const axios = require('axios');

const bot = new Telegraf(process.env.BOT_TOKEN);

// Константы для API
const WEATHER_API_URL = 'https://api.openweathermap.org/data/2.5/weather';
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/reverse';

// Приветствие при команде /start
bot.start((ctx) => {
  ctx.reply(
    `Привет, ${ctx.from.first_name}! 🌍\nЯ помогу тебе узнать текущую погоду. Выбери удобный способ поиска:`,
    Markup.keyboard([
      [Markup.button.locationRequest('📍 Отправить мою локацию')],
      ['🏙 Выбрать город', '🏳️ Выбрать страну']
    ]).resize()
  );
});

// Слушаем кнопки выбора
bot.hears(['🏙 Выбрать город', '🏳️ Выбрать страну'], (ctx) => {
  ctx.reply('Просто напиши название города или страны в чат, и я найду погоду! ✍️');
});

// Слушаем событие получения локации
bot.on('location', async (ctx) => {
  const { latitude: lat, longitude: lon } = ctx.message.location;
  
  // Попытаемся получить точный адрес через Nominatim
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
      // Собираем адрес (улица, дом, если есть)
      const street = addr.road || addr.pedestrian || addr.suburb || addr.city_district || '';
      const houseNumber = addr.house_number || '';
      const city = addr.city || addr.town || addr.village || '';
      
      preciseAddress = [street, houseNumber, city].filter(Boolean).join(', ');
    }
  } catch (err) {
    console.error('Ошибка геокодирования:', err.message);
  }

  await handleWeatherRequest(ctx, { lat, lon }, preciseAddress);
});

// Слушаем текстовые сообщения для ручного поиска
bot.on('text', async (ctx) => {
  const query = ctx.message.text;
  
  // Игнорируем команды и кнопки клавиатуры
  if (query.startsWith('/') || ['🏙 Выбрать город', '🏳️ Выбрать страну'].includes(query)) {
    return;
  }

  await handleWeatherRequest(ctx, { q: query });
});

/**
 * Универсальная функция обработки запроса погоды
 */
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
    console.error('Ошибка при получении погоды:', error.message);
    
    if (error.response) {
      if (error.response.status === 401) {
        return ctx.reply('❌ Ошибка: Неверный API ключ погоды.');
      }
      if (error.response.status === 404) {
        return ctx.reply('😔 Извини, я не нашел такое место. Проверь название и попробуй еще раз.');
      }
    }
    
    await ctx.reply('😔 Произошла ошибка при получении данных. Попробуй позже.');
  }
}

/**
 * Форматирование сообщения с погодой
 */
function formatWeatherMessage(data, preciseAddress = null) {
  const cityName = data.name;
  const country = data.sys.country;
  const temp = Math.round(data.main.temp);
  const feelsLike = Math.round(data.main.feels_like);
  const description = data.weather[0].description;
  const humidity = data.main.humidity;
  const windSpeed = data.wind.speed;

  const weatherEmoji = getWeatherEmoji(description);
  
  // Используем точный адрес если он есть, иначе стандартное имя от OpenWeather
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

/**
 * Подбор эмодзи по описанию
 */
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

// Запуск бота
bot.launch().then(() => {
  console.log('Бот запущен!');
});

// Остановка бота при выключении процесса
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
