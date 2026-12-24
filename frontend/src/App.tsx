import React, { useEffect, useState } from 'react'
import {
  LayoutDashboard,
  TrendingUp,
  ShoppingCart,
  CloudLightning,
  Award,
  Sun,
  Moon,
  Languages,
  AlertTriangle,
} from 'lucide-react'
import { loadQorData, type QorBundle } from './lib/dataLoader'
import { checkApiHealth, type HealthResponse } from './lib/mlApi'
import { ALLOW_SYNTHETIC_DEMO } from './lib/verifiedSnapshot'
import { QOR_DICT, type Lang } from './lib/i18n'
import LandingShowcase from './components/LandingShowcase'
import FifoSimulatorTab from './components/FifoSimulatorTab'
import ForecastSeriesTab from './components/ForecastSeriesTab'
import OrderPlanH1Tab from './components/OrderPlanH1Tab'
import KyzylordaStressCsvTab from './components/KyzylordaStressCsvTab'
import MetricsAblationTab from './components/MetricsAblationTab'

type AppTab = 'overview' | 'forecast' | 'orders' | 'kyzylorda' | 'ablation'

function detectRoute(): 'landing' | 'app' {
  if (typeof window === 'undefined') return 'landing'
  return window.location.pathname.startsWith('/app') || window.location.hash.startsWith('#/app')
    ? 'app'
    : 'landing'
}

export default function App() {
  const [route, setRoute] = useState<'landing' | 'app'>(detectRoute)
  const [tab, setTab] = useState<AppTab>('overview')
  const [lang, setLang] = useState<Lang>('ru')
  const [lightFrost, setLightFrost] = useState(false)
  const [bundle, setBundle] = useState<QorBundle | null>(null)
  const [dataError, setDataError] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [apiHealth, setApiHealth] = useState<HealthResponse | null>(null)

  const t = QOR_DICT[lang]

  useEffect(() => {
    document.documentElement.classList.toggle('light-frost', lightFrost)
  }, [lightFrost])

  useEffect(() => {
    const onPop = () => setRoute(detectRoute())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    let active = true
    checkApiHealth().then((h) => {
      if (active) setApiHealth(h)
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    setLoading(true)
    loadQorData()
      .then((res) => {
        if (active) {
          setBundle(res)
          setDataError('')
        }
      })
      .catch((err) => {
        if (active) {
          setBundle(null)
          setDataError(err?.message || 'Missing public/data artifacts')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const navigateTo = (target: 'landing' | 'app') => {
    const path = target === 'app' ? '/app' : '/'
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path)
    }
    setRoute(target)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const navTabs: Array<{ id: AppTab; label: string; icon: any }> = [
    { id: 'overview', label: t.appTabs.overview, icon: LayoutDashboard },
    { id: 'forecast', label: t.appTabs.forecast, icon: TrendingUp },
    { id: 'orders', label: t.appTabs.orders, icon: ShoppingCart },
    { id: 'kyzylorda', label: t.appTabs.kyzylorda, icon: CloudLightning },
    { id: 'ablation', label: t.appTabs.ablation, icon: Award },
  ]

  return (
    <div className="relative min-h-screen">
      <div className="aurora-bg" aria-hidden="true">
        <div className="aurora-orb aurora-cyan" />
        <div className="aurora-orb aurora-indigo" />
        <div className="aurora-orb aurora-amber" />
      </div>

      <div className="relative z-10 max-w-[1440px] mx-auto px-4 sm:px-6 py-4 space-y-5">
        {/* Top Glass Navbar */}
        <header className="glass-card px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigateTo('landing')}
              className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#38BDF8] to-[#818CF8] flex items-center justify-center text-slate-950 font-extrabold text-lg shadow-lg"
            >
              Q
            </button>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-extrabold text-lg tracking-tight">{t.brandName}</span>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#34D399]/18 text-[#34D399] border border-[#34D399]/40">
                  ALLOW_SYNTHETIC_DEMO = {String(ALLOW_SYNTHETIC_DEMO)}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                    apiHealth
                      ? 'bg-[#38BDF8]/18 text-[#38BDF8] border-[#38BDF8]/45'
                      : 'bg-[#FBBF24]/15 text-[#FBBF24] border-[#FBBF24]/35'
                  }`}
                >
                  {apiHealth ? `${t.apiLiveBadge} (${apiHealth.n_features} feat · q=${apiHealth.q_adj.toFixed(3)})` : t.apiOfflineBadge}
                </span>
              </div>
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {t.brandTag}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigateTo('landing')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                route === 'landing'
                  ? 'bg-[#38BDF8]/20 text-[#38BDF8] border-[#38BDF8]/45'
                  : 'glass-input'
              }`}
            >
              {t.navLanding}
            </button>
            <button
              type="button"
              onClick={() => navigateTo('app')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                route === 'app'
                  ? 'bg-[#38BDF8]/20 text-[#38BDF8] border-[#38BDF8]/45'
                  : 'glass-input'
              }`}
            >
              {t.navApp}
            </button>

            <button
              type="button"
              onClick={() => setLang((p) => (p === 'ru' ? 'kz' : 'ru'))}
              className="glass-input px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 hover:border-[#38BDF8]"
            >
              <Languages className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>{lang === 'ru' ? 'Қазақша' : 'Русский'}</span>
            </button>

            <button
              type="button"
              onClick={() => setLightFrost((p) => !p)}
              className="glass-input px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 hover:border-[#FBBF24]"
            >
              {lightFrost ? (
                <>
                  <Moon className="w-3.5 h-3.5 text-[#818CF8]" />
                  <span>{t.themeDark}</span>
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5 text-[#FBBF24]" />
                  <span>{t.themeLight}</span>
                </>
              )}
            </button>
          </div>
        </header>

        {route === 'landing' ? (
          <LandingShowcase bundle={bundle} lang={lang} onOpenApp={() => navigateTo('app')} />
        ) : (
          <div className="flex flex-col lg:flex-row gap-5 items-start">
            <aside className="glass-card p-2.5 w-full lg:w-64 shrink-0 lg:sticky lg:top-4 space-y-2">
              <button
                type="button"
                onClick={() => navigateTo('landing')}
                className="w-full text-left px-3.5 py-2 rounded-xl text-xs font-bold text-[#38BDF8] hover:bg-white/[0.06]"
              >
                {t.backLandingCta}
              </button>
              <nav className="flex lg:flex-col gap-1.5 overflow-x-auto">
                {navTabs.map((item) => {
                  const Icon = item.icon
                  const active = tab === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTab(item.id)}
                      className={`flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all border ${
                        active
                          ? 'bg-[#38BDF8]/18 text-[#38BDF8] border-[#38BDF8]/45 shadow-[0_0_20px_rgba(56,189,248,0.18)]'
                          : 'border-transparent hover:bg-white/[0.06]'
                      }`}
                      style={!active ? { color: 'var(--text-secondary)' } : undefined}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  )
                })}
              </nav>
            </aside>

            <main className="flex-1 min-w-0 w-full">
              {loading ? (
                <div className="glass-card p-12 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                  Loading public/data/*…
                </div>
              ) : !bundle || dataError ? (
                <div className="glass-card p-6 border border-[#FB7185]/45 space-y-2">
                  <div className="flex items-center gap-2 text-[#FB7185] font-bold text-base">
                    <AlertTriangle className="w-5 h-5" />
                    <span>{t.missingDataTitle}</span>
                  </div>
                  <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>{t.missingDataBody}</p>
                  <div className="text-xs font-mono text-[#FB7185]">{dataError}</div>
                </div>
              ) : (
                <>
                  {tab === 'overview' && <FifoSimulatorTab bundle={bundle} lang={lang} />}
                  {tab === 'forecast' && <ForecastSeriesTab bundle={bundle} lang={lang} apiOnline={Boolean(apiHealth)} />}
                  {tab === 'orders' && <OrderPlanH1Tab bundle={bundle} lang={lang} />}
                  {tab === 'kyzylorda' && <KyzylordaStressCsvTab bundle={bundle} lang={lang} apiOnline={Boolean(apiHealth)} />}
                  {tab === 'ablation' && <MetricsAblationTab bundle={bundle} lang={lang} />}
                </>
              )}
            </main>
          </div>
        )}
      </div>
    </div>
  )
}
