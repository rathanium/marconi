import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, notify, type Group, type GroupMessage, type Message, type Profile } from './lib/supabase'
import { enablePush, pushSupported } from './lib/push'
import { CallManager, type CallState } from './lib/call'
import { applyDisguise, checkPin, codename, getDisguise, hasPin, isDiscreet, setDiscreet, setDisguise, setPin, type Disguise } from './lib/discreet'
import { evaluate } from './lib/evaluate'
import { botReply } from './lib/bot'
import { analyse, fmtDuration, loadCallLogs, PARTS } from './lib/analysis'
import { DaimonionArt, QuickFacts } from './Daimonion'
import { WorkflowLock } from './Workflow'
import { DialTone } from './lib/dialtone'
import { ConferenceManager, type ConfState } from './lib/conference'
import { canSwitchSpeaker, lockEarpiece, resetAudio, setSpeaker } from './lib/audioRoute'
import { getBlockedList, isAdmin, loadBlocked, saveBlockedList, stripBlocked } from './lib/blocked'

type CallScreen = { owner: string; enabled: boolean; title: string; facts: string[] }

type Friendship = { requester: string; addressee: string; status: 'pending' | 'accepted' }

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const [locked, setLocked] = useState(() => isDiscreet() && hasPin())

  useEffect(() => {
    applyDisguise(isDiscreet())
    // Re-lock whenever the app goes to the background.
    const onHide = () => {
      if (document.hidden && isDiscreet() && hasPin()) setLocked(true)
    }
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (locked && getDisguise() === 'dashboard') return <WorkflowLock check={checkPin} onUnlock={() => setLocked(false)} />
  if (locked)
    return getDisguise() === 'assistant' ? (
      <AssistantLock onUnlock={() => setLocked(false)} />
    ) : (
      <CalculatorLock onUnlock={() => setLocked(false)} />
    )
  if (!ready) return <div className="center">Loading…</div>
  if (!session) return <SignIn />
  return <Home userId={session.user.id} />
}

/** Sign in with the email and password the admin set up (no email service needed), or with a code by email
 * if the project has its own email sender. New accounts are never created from here: only the admin adds people. */
function SignIn() {
  const [mode, setMode] = useState<'password' | 'code'>('password')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const run = async (f: () => Promise<{ error: { message: string } | null }>, explain: (m: string) => string) => {
    setErr('')
    setBusy(true)
    const { error } = await f()
    setBusy(false)
    if (error) setErr(explain(error.message))
    return !error
  }
  const signIn = (e: React.FormEvent) => {
    e.preventDefault()
    run(
      () => supabase.auth.signInWithPassword({ email: email.trim(), password }),
      (m) => (/invalid/i.test(m) ? 'Email or password is wrong. If you forgot it, ask the admin to reset it.' : m),
    )
  }
  const sendCode = async (e: React.FormEvent) => {
    e.preventDefault()
    const ok = await run(
      () => supabase.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false } }),
      (m) => (/signup|not found|not allowed/i.test(m) ? 'This email isn’t on the invite list. Ask the admin to add you.' : m),
    )
    if (ok) setSent(true)
  }
  const verify = (e: React.FormEvent) => {
    e.preventDefault()
    run(
      () => supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' }),
      (m) => (/expired|invalid/i.test(m) ? 'That code is wrong or has expired. Check the latest email, or send a new code.' : m),
    )
  }

  if (mode === 'code' && sent)
    return (
      <div className="center">
        <form className="card" onSubmit={verify}>
          <h1>Marconi</h1>
          <p className="muted">We emailed a code to {email.trim()}.</p>
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6,8}"
            maxLength={8}
            required
            placeholder="Code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            autoFocus
          />
          <button type="submit" disabled={busy}>Sign in</button>
          <button type="button" className="link" onClick={() => (setSent(false), setCode(''), setErr(''))}>
            Send a new code
          </button>
          {err && <p className="error">{err}</p>}
        </form>
      </div>
    )

  return (
    <div className="center">
      <form className="card" onSubmit={mode === 'password' ? signIn : sendCode}>
        <h1>Marconi</h1>
        <p className="muted">Chat and call your friends.</p>
        <input type="email" required autoComplete="username" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        {mode === 'password' && (
          <input type="password" required autoComplete="current-password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
        )}
        <button type="submit" disabled={busy}>{mode === 'password' ? 'Sign in' : 'Email me a code'}</button>
        <button type="button" className="link" onClick={() => (setMode(mode === 'password' ? 'code' : 'password'), setErr(''))}>
          {mode === 'password' ? 'Sign in with an email code instead' : 'Sign in with a password instead'}
        </button>
        {err && <p className="error">{err}</p>}
      </form>
    </div>
  )
}

function Home({ userId }: { userId: string }) {
  const [me, setMe] = useState<Profile | null | undefined>(undefined)
  const [profiles, setProfiles] = useState<Record<string, Profile>>({})
  const [friendships, setFriendships] = useState<Friendship[]>([])
  const [active, setActive] = useState<string | null>(() => new URLSearchParams(location.search).get('chat'))
  const [unread, setUnread] = useState<Record<string, number>>({})
  const [pushMsg, setPushMsg] = useState('')
  const [call, setCall] = useState<CallState>({ status: 'idle' })
  const [discreet, setDiscreetState] = useState(isDiscreet)
  const [showSettings, setShowSettings] = useState(false)
  const [screens, setScreens] = useState<Record<string, CallScreen>>({})
  const [showAnalysis, setShowAnalysis] = useState(false)
  const callMgr = useMemo(() => new CallManager(userId), [userId])
  const confMgr = useMemo(() => new ConferenceManager(userId), [userId])
  const [conf, setConf] = useState<ConfState>({ status: 'idle' })
  const [, setConfTick] = useState(0)
  const [groups, setGroups] = useState<Group[]>([])
  const [members, setMembers] = useState<Record<string, string[]>>({})
  const [adminIds, setAdminIds] = useState<string[]>([])
  const [newGroup, setNewGroup] = useState(false)
  const activeRef = useRef(active)
  useEffect(() => {
    activeRef.current = active
  }, [active])

  useEffect(() => {
    callMgr.onChange = () => setCall({ ...callMgr.state })
    return () => callMgr.dispose()
  }, [callMgr])
  useEffect(() => {
    confMgr.onChange = () => {
      setConf({ ...confMgr.state })
      setConfTick((t) => t + 1)
    }
    return () => confMgr.dispose()
  }, [confMgr])

  const loadMe = useCallback(async () => {
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
    setMe(data)
  }, [userId])

  const loadFriends = useCallback(async () => {
    const { data } = await supabase.from('friendships').select('*')
    const rows = (data ?? []) as Friendship[]
    setFriendships(rows)
    const ids = [...new Set(rows.flatMap((f) => [f.requester, f.addressee]))].filter((id) => id !== userId)
    if (ids.length) {
      const { data: ps } = await supabase.from('profiles').select('*').in('id', ids)
      setProfiles(Object.fromEntries((ps ?? []).map((p: Profile) => [p.id, p])))
    }
    const { data: gs } = await supabase.from('groups').select('*').order('created_at')
    setGroups((gs ?? []) as Group[])
    const { data: gm } = await supabase.from('group_members').select('group_id, user_id')
    const byGroup: Record<string, string[]> = {}
    for (const m of gm ?? []) (byGroup[m.group_id] ??= []).push(m.user_id)
    setMembers(byGroup)
    const { data: ad } = await supabase.rpc('admin_friend_ids')
    setAdminIds((ad ?? []) as string[])
    const { data: cs } = await supabase.from('call_screens').select('*')
    setScreens(Object.fromEntries(((cs ?? []) as CallScreen[]).map((c) => [c.owner, c])))
    const { data: un } = await supabase.from('messages').select('sender_id').eq('recipient_id', userId).is('read_at', null)
    const counts: Record<string, number> = {}
    for (const m of un ?? []) counts[m.sender_id] = (counts[m.sender_id] ?? 0) + 1
    setUnread(counts)
  }, [userId])

  const [admin, setAdmin] = useState(false)
  useEffect(() => {
    loadBlocked().then(setAdmin)
    loadMe()
    loadFriends()
    const ch = supabase
      .channel('me')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, () => loadFriends())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'group_members' }, () => loadFriends())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `recipient_id=eq.${userId}` }, (p) => {
        const m = p.new as Message
        if (activeRef.current !== m.sender_id) setUnread((u) => ({ ...u, [m.sender_id]: (u[m.sender_id] ?? 0) + 1 }))
      })
      .subscribe()
    // Clicking a push alert while the app is open.
    const onSw = (e: MessageEvent) => {
      if (e.data?.type === 'open') setActive(new URL(e.data.url, location.origin).searchParams.get('chat'))
    }
    navigator.serviceWorker?.addEventListener('message', onSw)
    return () => {
      supabase.removeChannel(ch)
      navigator.serviceWorker?.removeEventListener('message', onSw)
    }
  }, [userId, loadMe, loadFriends])

  const friends = friendships
    .filter((f) => f.status === 'accepted')
    .map((f) => (f.requester === userId ? f.addressee : f.requester))
  const incomingReqs = friendships.filter((f) => f.status === 'pending' && f.addressee === userId)
  const outgoingReqs = friendships.filter((f) => f.status === 'pending' && f.requester === userId)

  useEffect(() => {
    confMgr.setGroups(groups.map((g) => g.id))
  }, [confMgr, groups.map((g) => g.id).join(',')]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    callMgr.setFriends(friends)
  }, [callMgr, friends.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps

  if (me === undefined) return <div className="center">Loading…</div>
  if (me === null) return <PickUsername userId={userId} onDone={loadMe} />

  const name = (id: string) =>
    discreet ? codename(id) : profiles[id]?.display_name || profiles[id]?.username || 'Friend'

  return (
    <div className={`layout ${active || showAnalysis ? 'chat-open' : ''}`}>
      <aside className="sidebar">
        <header>
          <strong>{discreet ? ({ assistant: '✦', calculator: '∑', dashboard: 'W' } as const)[getDisguise()] : 'Marconi'}</strong>
          {!discreet && <span className="muted">@{me.username}</span>}
          <button className="link" aria-label="Call analysis" title="Analysis" onClick={() => (setShowAnalysis(true), setActive(null))}>📊</button>
          <button className="link" aria-label="Settings" onClick={() => setShowSettings((v) => !v)}>⚙</button>
        </header>
        {showSettings && (
          <Settings
            userId={userId}
            discreet={discreet}
            onDiscreet={async (on) => {
              setDiscreetState(on)
              await setDiscreet(userId, on)
            }}
            screen={screens[userId]}
            onScreenSaved={loadFriends}
          />
        )}
        {showSettings && admin && <BlockedWordsEditor />}
        {showSettings && <ChangePassword />}
        {showSettings && <ReportProblem />}
        {showSettings && admin && <ProblemReports profiles={profiles} />}
        {pushSupported() && (
          <div className="push">
            <button onClick={async () => setPushMsg(await enablePush(userId))}>Turn on alerts on this device</button>
            {pushMsg && <small>{pushMsg}</small>}
          </div>
        )}
        <AddFriend userId={userId} onAdded={loadFriends} />
        {incomingReqs.map((r) => (
          <div key={r.requester} className="request">
            <span>{name(r.requester)} wants to be friends</span>
            <button
              onClick={async () => {
                await supabase.from('friendships').update({ status: 'accepted' }).match({ requester: r.requester, addressee: userId })
                loadFriends()
              }}
            >
              Accept
            </button>
            <button
              className="secondary"
              onClick={async () => {
                await supabase.from('friendships').delete().match({ requester: r.requester, addressee: userId })
                loadFriends()
              }}
            >
              Ignore
            </button>
          </div>
        ))}
        <ul className="friends">
          {friends.map((id) => (
            <li key={id} className={active === id ? 'active' : ''} onClick={() => (setActive(id), setShowAnalysis(false))}>
              <span className="avatar">{name(id)[0]?.toUpperCase()}</span>
              <span className="grow">{name(id)}</span>
              {unread[id] ? <span className="badge">{discreet ? '•' : unread[id]}</span> : null}
            </li>
          ))}
          {outgoingReqs.map((r) => (
            <li key={r.addressee} className="muted">
              <span className="avatar">…</span>
              <span className="grow">{name(r.addressee)} (request sent)</span>
            </li>
          ))}
          {!friends.length && !outgoingReqs.length && <li className="muted">Add a friend by username to start.</li>}
        </ul>
        <div className="section-head">
          <span>Groups</span>
          <button className="link" onClick={() => setNewGroup((v) => !v)}>{newGroup ? 'Cancel' : '+ New group'}</button>
        </div>
        {newGroup && (
          <NewGroup
            userId={userId}
            friends={friends}
            name={name}
            onCreated={(id) => {
              setNewGroup(false)
              loadFriends()
              setActive(id)
            }}
          />
        )}
        <ul className="friends">
          {groups.map((g) => (
            <li key={g.id} className={active === g.id ? 'active' : ''} onClick={() => (setActive(g.id), setShowAnalysis(false))}>
              <span className="avatar group">{g.name[0]?.toUpperCase()}</span>
              <span className="grow">
                {discreet ? codename(g.id) : g.name}
                <small className="muted" style={{ display: 'block' }}>{(members[g.id] ?? []).length} members</small>
              </span>
            </li>
          ))}
        </ul>
      </aside>
      <main className="main">
        {showAnalysis ? (
          <Analysis userId={userId} name={name} onBack={() => setShowAnalysis(false)} />
        ) : active && groups.some((g) => g.id === active) ? (
          <GroupChat
            key={active}
            userId={userId}
            group={groups.find((g) => g.id === active)!}
            members={members[active] ?? []}
            name={(id) => (id === userId ? 'You' : name(id))}
            discreet={discreet}
            onBack={() => setActive(null)}
            onCall={(video) => confMgr.start(active, video)}
          />
        ) : active && friends.includes(active) ? (
          <Chat
            key={active}
            userId={userId}
            friendId={active}
            friendName={name(active)}
            onBack={() => setActive(null)}
            onRead={() => setUnread((u) => ({ ...u, [active]: 0 }))}
            onCall={(video) => callMgr.start(active, video)}
            discreet={discreet}
          />
        ) : (
          <div className="center muted">Pick a friend to chat.</div>
        )}
      </main>
      {call.status !== 'idle' && (
        <CallOverlay
          mgr={callMgr}
          state={call}
          peerName={name(call.peer)}
          discreet={discreet}
          screen={screens[call.peer]?.enabled ? screens[call.peer] : undefined}
          adminCall={adminIds.includes(call.peer) || adminIds.includes(userId)}
        />
      )}
      {conf.status !== 'idle' && (
        <ConferenceOverlay
          mgr={confMgr}
          state={conf}
          groupName={(id) => (discreet ? codename(id) : groups.find((g) => g.id === id)?.name ?? 'Group')}
          name={name}
        />
      )}
    </div>
  )
}

function PickUsername({ userId, onDone }: { userId: string; onDone: () => void }) {
  const [username, setUsername] = useState('')
  const [display, setDisplay] = useState('')
  const [err, setErr] = useState('')
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const { error } = await supabase
      .from('profiles')
      .insert({ id: userId, username: username.toLowerCase(), display_name: display || null })
    if (error) setErr(error.code === '23505' ? 'That username is taken.' : error.message)
    else onDone()
  }
  return (
    <div className="center">
      <form className="card" onSubmit={save}>
        <h2>Pick a username</h2>
        <p className="muted">Friends add you with this.</p>
        <input required pattern="[a-zA-Z0-9_]{3,20}" placeholder="username" value={username} onChange={(e) => setUsername(e.target.value)} />
        <input placeholder="Display name (optional)" value={display} onChange={(e) => setDisplay(e.target.value)} />
        <button type="submit">Continue</button>
        {err && <p className="error">{err}</p>}
      </form>
    </div>
  )
}

function AddFriend({ userId, onAdded }: { userId: string; onAdded: () => void }) {
  const [q, setQ] = useState('')
  const [msg, setMsg] = useState('')
  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    setMsg('')
    const { data: p } = await supabase.from('profiles').select('id').eq('username', q.trim().toLowerCase()).maybeSingle()
    if (!p) return setMsg('No one with that username.')
    if (p.id === userId) return setMsg("That's you.")
    const { error } = await supabase.from('friendships').insert({ requester: userId, addressee: p.id, status: 'pending' })
    setMsg(error ? (error.code === '23505' ? 'Already requested.' : error.message) : 'Request sent.')
    setQ('')
    onAdded()
  }
  return (
    <form className="add" onSubmit={add}>
      <input placeholder="Add friend by username" value={q} onChange={(e) => setQ(e.target.value)} />
      <button type="submit">Add</button>
      {msg && <small>{msg}</small>}
    </form>
  )
}

function Chat(props: {
  userId: string
  friendId: string
  friendName: string
  onBack: () => void
  onRead: () => void
  onCall: (video: boolean) => void
  discreet: boolean
}) {
  const { userId, friendId, friendName, onRead, discreet } = props
  const [revealed, setRevealed] = useState<Set<number>>(new Set())
  const [msgs, setMsgs] = useState<Message[]>([])
  const [text, setText] = useState('')
  const [blockNote, setBlockNote] = useState('')
  const endRef = useRef<HTMLDivElement>(null)
  const typed = async (v: string) => {
    setText(v)
    const r = await stripBlocked(v, true)
    if (r.removed) {
      setText(r.text)
      setBlockNote('That word isn’t allowed.')
      setTimeout(() => setBlockNote(''), 2500)
    }
  }

  const markRead = useCallback(async () => {
    await supabase
      .from('messages')
      .update({ read_at: new Date().toISOString() })
      .eq('sender_id', friendId)
      .eq('recipient_id', userId)
      .is('read_at', null)
    onRead()
  }, [friendId, userId, onRead])

  useEffect(() => {
    supabase
      .from('messages')
      .select('*')
      .or(`and(sender_id.eq.${userId},recipient_id.eq.${friendId}),and(sender_id.eq.${friendId},recipient_id.eq.${userId})`)
      .order('created_at', { ascending: true })
      .limit(500)
      .then(({ data }) => setMsgs((data ?? []) as Message[]))
    markRead()
    const upsert = (m: Message) =>
      setMsgs((prev) => {
        const i = prev.findIndex((x) => x.id === m.id)
        if (i === -1) return [...prev, m]
        const next = prev.slice()
        next[i] = m
        return next
      })
    const ch = supabase
      .channel(`chat-${friendId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `recipient_id=eq.${userId}` }, (p) => {
        const m = p.new as Message
        if (m.sender_id === friendId) {
          upsert(m)
          if (p.eventType === 'INSERT') markRead()
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `sender_id=eq.${userId}` }, (p) => {
        const m = p.new as Message
        if (m.recipient_id === friendId) upsert(m)
      })
      .subscribe()
    return () => {
      supabase.removeChannel(ch)
    }
  }, [userId, friendId, markRead])

  useEffect(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), [msgs.length])

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    const checked = await stripBlocked(text)
    if (checked.removed) {
      setText(checked.text)
      setBlockNote('That word isn’t allowed.')
      setTimeout(() => setBlockNote(''), 2500)
      return
    }
    const body = text.trim()
    if (!body) return
    setText('')
    const { data, error } = await supabase
      .from('messages')
      .insert({ sender_id: userId, recipient_id: friendId, body })
      .select()
      .single()
    if (error) {
      setText(body)
      alert(error.message)
      return
    }
    setMsgs((prev) => (prev.some((x) => x.id === data.id) ? prev : [...prev, data as Message]))
    notify(friendId, 'message', body.slice(0, 120))
  }

  const lastMine = [...msgs].reverse().find((m) => m.sender_id === userId)

  return (
    <div className="chat">
      <header>
        <button className="link back" onClick={props.onBack}>←</button>
        <strong className="grow">{friendName}</strong>
        <button title="Ping (urgent alert)" onClick={() => notify(friendId, 'ping', 'needs you now!')}>{discreet ? '!' : '🔔'}</button>
        <button title="Voice call" onClick={() => props.onCall(false)}>📞</button>
        <button title="Video call" onClick={() => props.onCall(true)}>🎥</button>
      </header>
      <div className="messages">
        {msgs.map((m) => (
          <div
            key={m.id}
            className={`bubble ${m.sender_id === userId ? 'mine' : 'theirs'}`}
            onClick={() => discreet && setRevealed((r) => new Set(r).add(m.id))}
          >
            <span className={discreet && !revealed.has(m.id) ? 'veiled' : ''}>{m.body}</span>
            <time>
              {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              {m.id === lastMine?.id && (m.read_at ? ' · Seen' : ' · Sent')}
            </time>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {blockNote && <div className="block-note">{blockNote}</div>}
      <form className="composer" onSubmit={send}>
        <input placeholder="Message" value={text} onChange={(e) => typed(e.target.value)} maxLength={4000} />
        <button type="submit">Send</button>
      </form>
    </div>
  )
}

function CallOverlay({
  mgr,
  state,
  peerName,
  discreet,
  screen,
  adminCall,
}: {
  mgr: CallManager
  state: CallState
  peerName: string
  discreet: boolean
  screen?: CallScreen
  adminCall: boolean
}) {
  const [speaker, setSpeakerOn] = useState(false)
  // Calls with the admin are private: always earpiece, no loudspeaker option.
  const live = state.status === 'connected' || state.status === 'connecting' || state.status === 'outgoing'
  // Admin calls: lock to the earpiece for the whole call (the Android app reverts any speaker switch).
  useEffect(() => {
    if (!live) return
    if (adminCall) lockEarpiece(true)
    return () => {
      if (adminCall) lockEarpiece(false)
      resetAudio()
    }
  }, [live, adminCall])
  useEffect(() => {
    if (live && !adminCall) setSpeaker(speaker)
  }, [live, adminCall, speaker])
  const speakerBtn =
    !adminCall && canSwitchSpeaker() ? (
      <button onClick={() => setSpeakerOn((v) => !v)}>{speaker ? 'Earpiece' : 'Speaker'}</button>
    ) : null
  const privateNote = adminCall ? <small className="private">🔒 Private call · loudspeaker off</small> : null
  const localRef = useRef<HTMLVideoElement>(null)
  const remoteRef = useRef<HTMLVideoElement>(null)
  const [muted, setMuted] = useState(false)
  const [camOff, setCamOff] = useState(false)
  const [secs, setSecs] = useState(0)
  // DAIMONION's own dialling tone, only while ringing someone with a calling screen.
  const dialling = !!screen && state.status === 'outgoing'
  useEffect(() => {
    if (!dialling) return
    const tone = new DialTone()
    tone.start()
    return () => tone.stop()
  }, [dialling])

  useEffect(() => {
    if (localRef.current && mgr.local) localRef.current.srcObject = mgr.local
    if (remoteRef.current && mgr.remote) remoteRef.current.srcObject = mgr.remote
  })

  useEffect(() => {
    if (state.status !== 'connected') return
    const t = setInterval(() => setSecs((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [state.status])

  if (state.status === 'idle') return null
  if (discreet && state.status === 'incoming') {
    // Looks like a routine system prompt, not a ringing phone.
    const dg = getDisguise()
    const asst = dg !== 'calculator'
    if (dg === 'dashboard')
      return (
        <div className="sysprompt" role="dialog">
          <p>Discussion starting</p>
          <small>Quick sync with {peerName} · now</small>
          <div>
            <button className="secondary" onClick={() => mgr.decline()}>Later</button>
            <button onClick={() => mgr.accept()}>Join</button>
          </div>
        </div>
      )
    return (
      <div className="sysprompt" role="dialog">
        <p>{asst ? 'Reminder' : 'Sync request pending'}</p>
        <small>{asst ? `Scheduled check-in with ${peerName}.` : `A linked device wants to sync (${peerName}).`}</small>
        <div>
          <button className="secondary" onClick={() => mgr.decline()}>{asst ? 'Dismiss' : 'Deny'}</button>
          <button onClick={() => mgr.accept()}>{asst ? 'Open' : 'Allow'}</button>
        </div>
      </div>
    )
  }
  const label = {
    outgoing: 'Ringing…',
    incoming: `Incoming ${state.video ? 'video' : 'voice'} call`,
    connecting: 'Connecting…',
    connected: `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`,
  }[state.status]

  // Calling someone who set a custom screen (e.g. DAIMONION): animated art + quick facts until they answer.
  if (screen && state.status !== 'incoming' && !(state.video && state.status === 'connected')) {
    return (
      <div className="call dm">
        <video ref={remoteRef} autoPlay playsInline className="hidden" />
        <div className="dm-head">
          <small>{state.status === 'connected' ? 'On call with' : 'Calling'}</small>
          <h2>{screen.title}</h2>
        </div>
        <DaimonionArt />
        {state.status === 'connected' ? <div className="dm-timer">{label}</div> : <QuickFacts facts={screen.facts} />}
        {privateNote}
        <div className="call-actions">
          <button onClick={() => setMuted(mgr.toggleMute())}>{muted ? 'Unmute' : 'Mute'}</button>
          <button className="decline" onClick={() => mgr.hangup()}>Hang up</button>
        </div>
      </div>
    )
  }

  return (
    <div className={`call ${discreet ? 'quiet' : ''}`}>
      {/* Also carries audio for voice calls; hidden then. */}
      <video ref={remoteRef} autoPlay playsInline className={state.video ? 'remote' : 'hidden'} />
      {state.video && <video ref={localRef} autoPlay playsInline muted className="local" />}
      <div className="call-info">
        <div className="avatar big">{peerName[0]?.toUpperCase()}</div>
        <h2>{peerName}</h2>
        <p>{label}</p>
        {privateNote}
      </div>
      <div className="call-actions">
        {state.status === 'incoming' ? (
          <>
            <button className="decline" onClick={() => mgr.decline()}>Decline</button>
            <button className="accept" onClick={() => mgr.accept()}>Accept</button>
          </>
        ) : (
          <>
            <button onClick={() => setMuted(mgr.toggleMute())}>{muted ? 'Unmute' : 'Mute'}</button>
            {speakerBtn}
            {state.video && <button onClick={() => setCamOff(mgr.toggleCamera())}>{camOff ? 'Camera on' : 'Camera off'}</button>}
            <button className="decline" onClick={() => mgr.hangup()}>Hang up</button>
          </>
        )}
      </div>
    </div>
  )
}

function Settings({
  userId,
  discreet,
  onDiscreet,
  screen,
  onScreenSaved,
}: {
  userId: string
  discreet: boolean
  onDiscreet: (on: boolean) => void
  screen?: CallScreen
  onScreenSaved: () => void
}) {
  const [pin, setPinText] = useState('')
  const [msg, setMsg] = useState('')
  const [disguise, setDisguiseState] = useState<Disguise>(getDisguise)
  const asst = disguise !== 'calculator'
  return (
    <div className="settings">
      <label className="toggle">
        <input type="checkbox" checked={discreet} onChange={(e) => onDiscreet(e.target.checked)} />
        <span>
          Discreet mode
          <small>Disguised alerts and calls, codenames, blurred messages. The app shows as a calculator, an AI assistant or a work dashboard.</small>
        </span>
      </label>
      <div className="seg" role="radiogroup" aria-label="Disguise">
        {(['calculator', 'assistant', 'dashboard'] as const).map((d) => (
          <button
            key={d}
            role="radio"
            aria-checked={disguise === d}
            className={disguise === d ? '' : 'secondary'}
            onClick={async () => {
              setDisguiseState(d)
              await setDisguise(userId, d)
            }}
          >
            {{ calculator: 'Calculator', assistant: 'AI assistant', dashboard: 'Workflow' }[d]}
          </button>
        ))}
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (asst ? pin.trim().length < 4 || pin.length > 40 : !/^\d{4,8}$/.test(pin))
            return setMsg(asst ? 'Use a phrase of 4 to 40 characters.' : 'Use 4 to 8 digits.')
          await setPin(pin)
          setPinText('')
          setMsg(
            disguise === 'dashboard'
              ? 'Secret saved. To open the app, type it as a command in the Code tab and press Enter.'
              : asst
                ? 'Secret phrase saved. To open the app, send it as a message to the assistant.'
                : 'PIN saved. To open the app, type the PIN on the calculator and press =.',
          )
        }}
      >
        <input
          inputMode={asst ? 'text' : 'numeric'}
          placeholder={asst ? (hasPin() ? 'Change secret phrase' : 'Set secret phrase') : hasPin() ? 'Change lock PIN' : 'Set lock PIN'}
          value={pin}
          onChange={(e) => setPinText(e.target.value)}
        />
        <button type="submit">Save</button>
      </form>
      {msg && <small>{msg}</small>}
      <CallScreenEditor userId={userId} screen={screen} onSaved={onScreenSaved} />
      <button className="link" onClick={() => supabase.auth.signOut()}>Sign out</button>
    </div>
  )
}

/** Looks like a basic AI chatbot. Sending the secret phrase opens the app; it never shows in the chat. */
function AssistantLock({ onUnlock }: { onUnlock: () => void }) {
  const [log, setLog] = useState<{ me: boolean; text: string }[]>([
    { me: false, text: 'Hi! I’m your assistant. Ask me anything, or type “help” to see what I can do.' },
  ])
  const [text, setText] = useState('')
  const [typing, setTyping] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)
  useEffect(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), [log.length, typing])
  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    const q = text
    if (!q.trim()) return
    setText('')
    if (await checkPin(q)) {
      setLog((l) => l.slice(0, 1))
      return onUnlock()
    }
    setLog((l) => [...l, { me: true, text: q }])
    setTyping(true)
    setTimeout(() => {
      setTyping(false)
      setLog((l) => [...l, { me: false, text: botReply(q) }])
    }, 500 + Math.random() * 700)
  }
  return (
    <div className="asst">
      <header>
        <img src="/assist-192.png" alt="" width={28} height={28} />
        <strong>Assistant</strong>
      </header>
      <div className="asst-log">
        {log.map((m, i) => (
          <div key={i} className={m.me ? 'q' : 'a'}>
            {m.text}
          </div>
        ))}
        {typing && <div className="a typing">•••</div>}
        <div ref={endRef} />
      </div>
      <form className="asst-input" onSubmit={send}>
        <input placeholder="Message Assistant" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
        <button type="submit" aria-label="Send">↑</button>
      </form>
    </div>
  )
}

/** A working calculator. Typing the PIN and pressing "=" opens the app. */
function CalculatorLock({ onUnlock }: { onUnlock: () => void }) {
  const [expr, setExpr] = useState('')
  const [result, setResult] = useState('0')
  const keys = ['C', '(', ')', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '0', '.', '⌫', '=']
  const press = async (k: string) => {
    if (k === 'C') return (setExpr(''), setResult('0'))
    if (k === '⌫') return setExpr((e) => e.slice(0, -1))
    if (k !== '=') return setExpr((e) => e + k)
    if (/^\d{4,8}$/.test(expr) && (await checkPin(expr))) {
      setExpr('')
      setResult('0')
      return onUnlock()
    }
    setResult(evaluate(expr))
  }
  return (
    <div className="calc">
      <div className="calc-display">
        <div className="calc-expr">{expr || '\u00a0'}</div>
        <div className="calc-result">{result}</div>
      </div>
      <div className="calc-keys">
        {keys.map((k) => (
          <button key={k} className={'÷×−+='.includes(k) ? 'op' : k === 'C' ? 'clear' : ''} onClick={() => press(k)}>
            {k}
          </button>
        ))}
      </div>
    </div>
  )
}


function CallScreenEditor({ userId, screen, onSaved }: { userId: string; screen?: CallScreen; onSaved: () => void }) {
  const [enabled, setEnabled] = useState(screen?.enabled ?? false)
  const [title, setTitle] = useState(screen?.title ?? 'DAIMONION')
  const [facts, setFacts] = useState((screen?.facts ?? []).join('\n'))
  const [msg, setMsg] = useState('')
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const list = facts.split('\n').map((f) => f.trim()).filter(Boolean).slice(0, 50)
    const { error } = await supabase.from('call_screens').upsert({
      owner: userId,
      enabled,
      title: title.trim().slice(0, 30) || 'DAIMONION',
      facts: list,
      updated_at: new Date().toISOString(),
    })
    setMsg(error ? error.message : 'Saved. Friends see this when they call you.')
    if (!error) onSaved()
  }
  return (
    <form className="facts-edit settings" onSubmit={save} style={{ padding: 0, border: 0 }}>
      <label className="toggle">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        <span>
          My calling screen
          <small>Friends who call you see an animated screen with your name and quick facts until you answer.</small>
        </span>
      </label>
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Name shown, e.g. DAIMONION" maxLength={30} />
      <textarea value={facts} onChange={(e) => setFacts(e.target.value)} placeholder="Quick facts, one per line" />
      <button type="submit">Save calling screen</button>
      {msg && <small>{msg}</small>}
    </form>
  )
}

function Analysis({ userId, name, onBack }: { userId: string; name: (id: string) => string; onBack: () => void }) {
  const [a, setA] = useState<ReturnType<typeof analyse> | null>(null)
  useEffect(() => {
    loadCallLogs().then((logs) => setA(analyse(logs, userId)))
  }, [userId])
  if (!a) return <div className="center muted">Loading analysis…</div>
  const max7 = Math.max(1, ...a.last7.map((d) => d.secs))
  const maxPart = Math.max(1, ...a.parts)
  const friendsSorted = Object.entries(a.perFriend).sort((x, y) => y[1].secs - x[1].secs)
  const maxF = Math.max(1, ...friendsSorted.map(([, f]) => f.secs))
  const tiles: [string, string][] = [
    ['Talked today', fmtDuration(a.talk.today)],
    ['This week', fmtDuration(a.talk.week)],
    ['This month', fmtDuration(a.talk.month)],
    ['Longest call', fmtDuration(a.longest)],
  ]
  const counts: [string, number][] = [
    ['Dialled', a.dialled],
    ['Incoming', a.incoming],
    ['Attended', a.attended],
    ['Declined', a.declined],
    ['Missed', a.missed],
    ['Cancelled', a.cancelled],
  ]
  return (
    <div className="ana">
      <header style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button className="link back" onClick={onBack}>←</button>
        <h2>Call analysis</h2>
      </header>
      <section>
        <h3>Total time talked</h3>
        <div className="tiles">
          {tiles.map(([k, v]) => (
            <div className="tile" key={k}>
              <b>{v}</b>
              <span>{k}</span>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h3>Calls</h3>
        <div className="tiles">
          {counts.map(([k, v]) => (
            <div className="tile" key={k}>
              <b>{v}</b>
              <span>{k}</span>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h3>Last 7 days</h3>
        <div className="bars">
          {a.last7.map((d, i) => (
            <div className="bar" key={i}>
              <span>{d.label}</span>
              <i style={{ width: `${(d.secs / max7) * 100}%` }} />
              <em>{fmtDuration(d.secs)}</em>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h3>Time of day</h3>
        <div className="bars">
          {PARTS.map((p, i) => (
            <div className="bar" key={p}>
              <span>{p}</span>
              <i style={{ width: `${(a.parts[i] / maxPart) * 100}%` }} />
              <em>{fmtDuration(a.parts[i])}</em>
            </div>
          ))}
        </div>
      </section>
      {friendsSorted.length > 0 && (
        <section>
          <h3>By friend</h3>
          <div className="bars">
            {friendsSorted.map(([id, f]) => (
              <div className="bar" key={id}>
                <span>{name(id)}</span>
                <i style={{ width: `${(f.secs / maxF) * 100}%` }} />
                <em>{fmtDuration(f.secs)}</em>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

/** Admins only: words friends can't type. Friends' apps only ever get hashes of these. */
function BlockedWordsEditor() {
  const [text, setText] = useState('')
  const [msg, setMsg] = useState('')
  useEffect(() => {
    getBlockedList().then((w) => setText(w.join('\n')))
  }, [])
  if (!isAdmin()) return null
  return (
    <form
      className="settings facts-edit"
      onSubmit={async (e) => {
        e.preventDefault()
        const err = await saveBlockedList(text.split(/[\n,]+/))
        setMsg(err ?? 'Saved. Friends can no longer type these words.')
      }}
    >
      <strong>Blocked words</strong>
      <small>One per line, letters only. Friends can’t type or send them, even spaced out or with look-alikes like 4 for a. You are not limited.</small>
      <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={'rathan\nanna'} />
      <button type="submit">Save blocked words</button>
      {msg && <small>{msg}</small>}
    </form>
  )
}

function NewGroup(props: { userId: string; friends: string[]; name: (id: string) => string; onCreated: (id: string) => void }) {
  const [title, setTitle] = useState('')
  const [pick, setPick] = useState<Set<string>>(new Set())
  const [err, setErr] = useState('')
  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !pick.size) return setErr('Add a name and at least one friend.')
    const { data: g, error } = await supabase.from('groups').insert({ name: title.trim(), created_by: props.userId }).select().single()
    if (error || !g) return setErr(error?.message ?? 'Could not create group.')
    const rows = [props.userId, ...pick].map((user_id) => ({ group_id: g.id, user_id }))
    const { error: e2 } = await supabase.from('group_members').insert(rows)
    if (e2) return setErr(e2.message)
    props.onCreated(g.id)
  }
  return (
    <form className="settings" onSubmit={create}>
      <input placeholder="Group name" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={40} />
      {props.friends.map((id) => (
        <label key={id} className="toggle">
          <input
            type="checkbox"
            checked={pick.has(id)}
            onChange={(e) => {
              const n = new Set(pick)
              if (e.target.checked) n.add(id)
              else n.delete(id)
              setPick(n)
            }}
          />
          <span>{props.name(id)}</span>
        </label>
      ))}
      <button type="submit">Create group</button>
      {err && <small className="error">{err}</small>}
    </form>
  )
}

function GroupChat(props: {
  userId: string
  group: Group
  members: string[]
  name: (id: string) => string
  discreet: boolean
  onBack: () => void
  onCall: (video: boolean) => void
}) {
  const { userId, group, discreet } = props
  const [msgs, setMsgs] = useState<GroupMessage[]>([])
  const [text, setText] = useState('')
  const [blockNote, setBlockNote] = useState('')
  const [revealed, setRevealed] = useState<Set<number>>(new Set())
  const endRef = useRef<HTMLDivElement>(null)
  const warn = () => {
    setBlockNote('That word isn’t allowed.')
    setTimeout(() => setBlockNote(''), 2500)
  }

  useEffect(() => {
    supabase
      .from('group_messages')
      .select('*')
      .eq('group_id', group.id)
      .order('created_at', { ascending: true })
      .limit(500)
      .then(({ data }) => setMsgs((data ?? []) as GroupMessage[]))
    const ch = supabase
      .channel(`g-${group.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'group_messages', filter: `group_id=eq.${group.id}` }, (p) => {
        const m = p.new as GroupMessage
        setMsgs((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]))
      })
      .subscribe()
    return () => {
      supabase.removeChannel(ch)
    }
  }, [group.id])
  useEffect(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), [msgs.length])

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    const checked = await stripBlocked(text)
    if (checked.removed) return (setText(checked.text), warn())
    const body = text.trim()
    if (!body) return
    setText('')
    const { data, error } = await supabase.from('group_messages').insert({ group_id: group.id, sender_id: userId, body }).select().single()
    if (error) return (setText(body), alert(error.message))
    setMsgs((prev) => (prev.some((x) => x.id === data.id) ? prev : [...prev, data as GroupMessage]))
    notify(undefined, 'message', body.slice(0, 120), group.id)
  }

  return (
    <div className="chat">
      <header>
        <button className="link back" onClick={props.onBack}>←</button>
        <span className="avatar group">{group.name[0]?.toUpperCase()}</span>
        <span className="grow">
          <strong>{discreet ? codename(group.id) : group.name}</strong>
          <small className="muted" style={{ display: 'block' }}>
            {props.members.map(props.name).join(', ')}
          </small>
        </span>
        <button title="Conference voice call" onClick={() => props.onCall(false)}>📞</button>
        <button title="Conference video call" onClick={() => props.onCall(true)}>🎥</button>
      </header>
      <div className="messages">
        {msgs.map((m) => (
          <div
            key={m.id}
            className={`bubble ${m.sender_id === userId ? 'mine' : 'theirs'}`}
            onClick={() => discreet && setRevealed((r) => new Set(r).add(m.id))}
          >
            {m.sender_id !== userId && <b className="sender">{props.name(m.sender_id)}</b>}
            <span className={discreet && !revealed.has(m.id) ? 'veiled' : ''}>{m.body}</span>
            <time>{new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {blockNote && <div className="block-note">{blockNote}</div>}
      <form className="composer" onSubmit={send}>
        <input
          placeholder="Message the group"
          value={text}
          maxLength={4000}
          onChange={async (e) => {
            const v = e.target.value
            setText(v)
            const r = await stripBlocked(v, true)
            if (r.removed) (setText(r.text), warn())
          }}
        />
        <button type="submit">Send</button>
      </form>
    </div>
  )
}

function Tile({ stream, label, muted }: { stream: MediaStream | null; label: string; muted?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (ref.current && stream) ref.current.srcObject = stream
  }, [stream])
  const hasVideo = !!stream?.getVideoTracks().length
  return (
    <div className="tile-v">
      <video ref={ref} autoPlay playsInline muted={muted} className={hasVideo ? '' : 'hidden'} />
      {!hasVideo && <span className="avatar big">{label[0]?.toUpperCase()}</span>}
      <small>{label}</small>
    </div>
  )
}

function ConferenceOverlay(props: { mgr: ConferenceManager; state: ConfState; groupName: (id: string) => string; name: (id: string) => string }) {
  const { mgr, state } = props
  const [muted, setMuted] = useState(false)
  const [camOff, setCamOff] = useState(false)
  // Conference calls may use the loudspeaker; it starts on.
  const [speaker, setSpeakerOn] = useState(true)
  useEffect(() => {
    if (state.status === 'in-call') setSpeaker(speaker)
  }, [state.status, speaker])
  if (state.status === 'idle') return null
  if (state.status === 'incoming')
    return (
      <div className="sysprompt" role="dialog">
        <p>📞 Conference call · {props.groupName(state.group)}</p>
        <small>{props.name(state.from)} started a {state.video ? 'video' : 'voice'} call.</small>
        <div>
          <button className="secondary" onClick={() => mgr.decline()}>Ignore</button>
          <button onClick={() => mgr.accept()}>Join</button>
        </div>
      </div>
    )
  const ps = mgr.participants
  return (
    <div className="call conf">
      <div className="call-info">
        <h2>{props.groupName(state.group)}</h2>
        <p>{ps.length ? `${ps.length + 1} on the call` : 'Waiting for others to join…'}</p>
      </div>
      <div className="conf-grid">
        <Tile stream={mgr.local} label="You" muted />
        {ps.map((p) => (
          <Tile key={p.id} stream={p.stream} label={props.name(p.id)} />
        ))}
      </div>
      <div className="call-actions">
        <button onClick={() => setMuted(mgr.toggleMute())}>{muted ? 'Unmute' : 'Mute'}</button>
        {canSwitchSpeaker() && <button onClick={() => setSpeakerOn((v) => !v)}>{speaker ? 'Earpiece' : 'Speaker'}</button>}
        {state.video && <button onClick={() => setCamOff(mgr.toggleCamera())}>{camOff ? 'Camera on' : 'Camera off'}</button>}
        <button className="decline" onClick={() => mgr.leave()}>Leave</button>
      </div>
    </div>
  )
}

/** Anyone can send a problem report; it is stored for the admin with basic device info. */
function ReportProblem() {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [msg, setMsg] = useState('')
  if (!open)
    return (
      <div className="push">
        <button className="link" onClick={() => (setOpen(true), setMsg(''))}>Report a problem</button>
        {msg && <small>{msg}</small>}
      </div>
    )
  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    const body = text.trim()
    if (!body) return
    const device = `${navigator.userAgent} · ${window.innerWidth}x${window.innerHeight}`.slice(0, 300)
    const { error } = await supabase.from('problem_reports').insert({ body, device })
    if (error) return setMsg('Couldn’t send. Check your connection and try again.')
    setText('')
    setOpen(false)
    setMsg('Thanks, the report was sent.')
  }
  return (
    <form className="report" onSubmit={send}>
      <textarea
        rows={3}
        maxLength={2000}
        placeholder="What went wrong? For example: call dropped on mobile data at 9 PM."
        value={text}
        onChange={(e) => setText(e.target.value)}
        autoFocus
      />
      <div className="row">
        <button type="button" className="link" onClick={() => setOpen(false)}>Cancel</button>
        <button type="submit">Send report</button>
      </div>
      {msg && <small>{msg}</small>}
    </form>
  )
}

type Report = { id: number; user_id: string; body: string; device: string | null; created_at: string }

/** Admin only: read and clear problem reports. */
function ProblemReports({ profiles }: { profiles: Record<string, Profile> }) {
  const [list, setList] = useState<Report[] | null>(null)
  const load = async () => {
    const { data } = await supabase.from('problem_reports').select('*').order('created_at', { ascending: false }).limit(50)
    setList((data as Report[]) ?? [])
  }
  useEffect(() => {
    load()
  }, [])
  if (!list) return null
  return (
    <div className="reports">
      <strong>Problem reports ({list.length})</strong>
      {list.length === 0 && <small className="muted">None yet.</small>}
      {list.map((r) => (
        <div key={r.id} className="report-item">
          <small className="muted">
            {profiles[r.user_id]?.display_name || profiles[r.user_id]?.username || 'Someone'} · {new Date(r.created_at).toLocaleString('en-IN')}
          </small>
          <p>{r.body}</p>
          {r.device && <small className="muted">{r.device}</small>}
          <button
            className="link"
            onClick={async () => {
              await supabase.from('problem_reports').delete().eq('id', r.id)
              load()
            }}
          >
            Clear
          </button>
        </div>
      ))}
    </div>
  )
}

/** Replace the temporary password the admin set up. */
function ChangePassword() {
  const [open, setOpen] = useState(false)
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [msg, setMsg] = useState('')
  if (!open)
    return (
      <div className="push">
        <button className="link" onClick={() => (setOpen(true), setMsg(''))}>Change password</button>
        {msg && <small>{msg}</small>}
      </div>
    )
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (pw.length < 8) return setMsg('Use at least 8 characters.')
    if (pw !== pw2) return setMsg('The two passwords don’t match.')
    const { error } = await supabase.auth.updateUser({ password: pw })
    if (error) return setMsg(error.message)
    setPw('')
    setPw2('')
    setOpen(false)
    setMsg('Password changed.')
  }
  return (
    <form className="report" onSubmit={save}>
      <input type="password" autoComplete="new-password" placeholder="New password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
      <input type="password" autoComplete="new-password" placeholder="Repeat new password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
      <div className="row">
        <button type="button" className="link" onClick={() => setOpen(false)}>Cancel</button>
        <button type="submit">Save</button>
      </div>
      {msg && <small>{msg}</small>}
    </form>
  )
}
