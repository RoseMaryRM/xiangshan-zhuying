/**
 * stores/weather.js —— 天气主状态
 * 保存当前城市坐标、天气数据、月相日历，供各页面共享
 */
import { defineStore } from 'pinia'
import { fetchWeather, fetchMoonCalendar } from '../api/weather'

const CITY_KEY = 'zs_city'

const DEFAULT_CITY = { name: '北京', admin: '北京市', latitude: 39.9042, longitude: 116.4074 }

export const useWeatherStore = defineStore('weather', {
  state: () => ({
    city: loadCity(),
    weather: null,
    loading: false,
    error: '',
  }),

  getters: {
    current: (s) => s.weather?.current || null,
    today: (s) => s.weather?.today || null,
    daily: (s) => s.weather?.daily || [],
    hourly: (s) => s.weather?.hourly || [],
    moonCalendar: (s) => s.weather?.moon_calendar || [],
    location: (s) => s.weather?.location || null,
  },

  actions: {
    setCity(city) {
      this.city = city
      uni.setStorageSync(CITY_KEY, city)
    },

    async loadWeather({ refresh = 0 } = {}) {
      if (!this.city) return
      this.loading = true
      this.error = ''
      try {
        const data = await fetchWeather({
          lat: this.city.latitude,
          lon: this.city.longitude,
          name: this.city.name,
          days: 7,
          refresh,
        })
        this.weather = data
      } catch (e) {
        this.error = e.message || '天气加载失败'
      } finally {
        this.loading = false
      }
    },

    async loadMoon(days = 30) {
      if (!this.city) return []
      const data = await fetchMoonCalendar({
        lat: this.city.latitude,
        lon: this.city.longitude,
        days,
      })
      return data.items || []
    },
  },
})

function loadCity() {
  try {
    const c = uni.getStorageSync(CITY_KEY)
    if (c && c.latitude) return c
  } catch {
    /* ignore */
  }
  return DEFAULT_CITY
}
