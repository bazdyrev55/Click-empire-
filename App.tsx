import { useEffect, useMemo, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabase } from './lib/supabase'

type GameState = { coins: number; lifetime_earned: number; click_power: number; auto_per_second: number; level: number }
const empty: GameState = { coins: 0, lifetime_earned: 0, click_power: 1, auto_per_second: 0, level: 1 }
const fmt = (n: number) => Math.floor(n).toLocaleString('ru-RU')

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [state, setState] = useState<GameState>(empty)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [demo, setDemo] = useState(!isSupabaseConfigured)
  const [tab, setTab] = useState<'game'|'account'>('game')

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => setUser(data.session?.user ?? null))
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!user || !supabase) return
    let cancelled = false
    const load = async () => {
      const { data, error } = await supabase!.from('game_state').select('coins,lifetime_earned,click_power,auto_per_second,level').eq('user_id', user.id).maybeSingle()
      if (cancelled) return
      if (error) setMessage(error.message)
      else if (data) setState(data as GameState)
      else {
        const { data: created, error: createError } = await supabase!.rpc('get_or_create_game_state')
        if (createError) setMessage(createError.message)
        else if (created) setState(created as GameState)
      }
    }
    void load()
    return () => { cancelled = true }
  }, [user])

  const localBuy = (kind: 'click'|'auto') => {
    const cost = kind === 'click' ? Math.ceil(20 * Math.pow(1.65, Math.max(0, state.click_power - 1))) : Math.ceil(60 * Math.pow(1.65, state.auto_per_second))
    if (state.coins < cost) return
    setState(s => ({ ...s, coins: s.coins - cost, click_power: kind === 'click' ? s.click_power + 1 : s.click_power, auto_per_second: kind === 'auto' ? s.auto_per_second + 1 : s.auto_per_second }))
  }
  const action = async (type: 'click'|'buy_click'|'buy_auto'|'auto_tick') => {
    if (demo) {
      if (type === 'click') setState(s => ({...s, coins:s.coins+s.click_power, lifetime_earned:s.lifetime_earned+s.click_power, level:Math.floor((s.lifetime_earned+s.click_power)/100)+1}))
      else if (type !== 'auto_tick') localBuy(type === 'buy_click' ? 'click' : 'auto')
      return
    }
    if (!supabase || !user) { setMessage('Войди в аккаунт, чтобы играть.'); return }
    setBusy(true); setMessage('')
    const { data, error } = await supabase.rpc('game_action', { p_action: type, p_request_id: crypto.randomUUID() })
    if (error) setMessage(error.message)
    else if (data) setState(data as GameState)
    setBusy(false)
  }
  const logout = async () => { if (supabase) await supabase.auth.signOut(); setState(empty) }
  const auth = async (mode: 'signup'|'signin') => {
    if (!supabase) return
    setBusy(true); setMessage('')
    const result = mode === 'signup'
      ? await supabase.auth.signUp({ email, password })
      : await supabase.auth.signInWithPassword({ email, password })
    setMessage(result.error?.message ?? (mode === 'signup' ? 'Проверь почту для подтверждения регистрации.' : 'Вход выполнен.'))
    setBusy(false)
  }
  const clickCost = useMemo(() => Math.ceil(20 * Math.pow(1.65, Math.max(0, state.click_power - 1))), [state.click_power])
  const autoCost = useMemo(() => Math.ceil(60 * Math.pow(1.65, state.auto_per_second)), [state.auto_per_second])

  useEffect(() => {
    if (demo || !state.auto_per_second) return
    const timer = window.setInterval(() => { void action('auto_tick') }, 1000)
    return () => window.clearInterval(timer)
  // The server remains authoritative; this interval requests one server-side tick.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo, state.auto_per_second, user])

  return <main className="shell">
    <header><div><span className="eyebrow">IDLE GAME • DEVELOPMENT BUILD</span><h1>🪙 CLICK EMPIRE</h1></div><span className="level">LEVEL {state.level}</span></header>
    {demo && <div className="notice">Демо-режим: Supabase ещё не подключён. Баланс здесь временный и не сохраняется.</div>}
    <section className="stats">
      <div><small>Баланс</small><strong>{fmt(state.coins)}</strong></div><div><small>За клик</small><strong>{fmt(state.click_power)}</strong></div><div><small>В секунду</small><strong>{fmt(state.auto_per_second)}</strong></div>
    </section>
    <section className="hero"><p>Нажимай, зарабатывай и строй свою империю</p><button className="coin" disabled={busy} onClick={() => void action('click')} aria-label="Получить монеты">🪙</button><small>Всего заработано: {fmt(state.lifetime_earned)}</small><div className="xp"><i style={{width:`${Math.min(100,(state.lifetime_earned%100))}%`}}/></div><small>До следующего уровня: {100-(state.lifetime_earned%100)} монет</small></section>
    <nav><button className={tab==='game'?'selected':''} onClick={()=>setTab('game')}>🛒 Улучшения</button><button className={tab==='account'?'selected':''} onClick={()=>setTab('account')}>👤 Аккаунт</button></nav>
    {tab==='game' ? <section className="panel"><h2>Магазин улучшений</h2>
      <article className="upgrade"><div className="emoji">👆</div><div className="grow"><b>Сильный палец</b><small>+1 монета за клик</small></div><button disabled={busy||state.coins<clickCost} onClick={()=>void action('buy_click')}>Купить · {fmt(clickCost)} 🪙</button></article>
      <article className="upgrade"><div className="emoji">🤖</div><div className="grow"><b>Автокликер</b><small>+1 монета в секунду</small></div><button disabled={busy||state.coins<autoCost} onClick={()=>void action('buy_auto')}>Купить · {fmt(autoCost)} 🪙</button></article>
    </section> : <section className="panel"><h2>Аккаунт и облачное сохранение</h2>
      {!isSupabaseConfigured ? <p className="muted">Чтобы включить аккаунты, создай Supabase-проект и добавь URL и anon key в файл .env.local. Инструкция находится в README.</p> : user ? <><p>Вошёл как <b>{user.email}</b></p><button className="secondary" onClick={()=>void logout()}>Выйти</button></> : <><label>Email<input value={email} onChange={e=>setEmail(e.target.value)} type="email" autoComplete="email"/></label><label>Пароль<input value={password} onChange={e=>setPassword(e.target.value)} type="password" autoComplete="current-password"/></label><div className="authbuttons"><button onClick={()=>void auth('signin')} disabled={busy||!email||password.length<8}>Войти</button><button className="secondary" onClick={()=>void auth('signup')} disabled={busy||!email||password.length<8}>Регистрация</button></div><small>Минимум 8 символов. Настрой подтверждение email в Supabase.</small></>}
    </section>}
    {message && <p className="message" role="status">{message}</p>}
    <footer>Click Empire · MVP 0.1 · Игровые монеты не имеют денежной стоимости</footer>
  </main>
}