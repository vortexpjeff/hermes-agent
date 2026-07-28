import {
  Badge,
  Button,
  cn,
  Codicon,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  GlyphSpinner,
  host,
  type PluginContext,
  ScrollArea,
  Separator,
  useMutation,
  useQuery,
  useQueryClient,
  useValue
} from '@hermes/plugin-sdk'
import { type CSSProperties, type ReactNode, useMemo, useState } from 'react'

type AchievementState = 'discovered' | 'secret' | 'unlocked'
type ScanState = 'failed' | 'idle' | 'running'

interface AchievementTier {
  name: string
  threshold: number
}

interface Achievement {
  id: string
  name: string
  description: string
  criteria: string
  category: string
  state: AchievementState
  unlocked: boolean
  unlocked_at?: number | null
  tier?: string | null
  next_tier?: string | null
  next_threshold?: number | null
  progress?: number
  progress_pct?: number
  tiers?: AchievementTier[]
}

interface ScanStatus {
  state: ScanState
  last_error?: string | null
  last_duration_ms?: number | null
  run_count?: number
  snapshot_stale?: boolean
}

interface AchievementPayload {
  achievements: Achievement[]
  unlocked_count: number
  discovered_count: number
  secret_count: number
  total_count: number
  error?: string | null
  generated_at?: number
  is_stale?: boolean
  scan_meta?: {
    mode?: 'in_progress' | 'pending' | string
    sessions_expected_total?: number
    sessions_scanned_so_far?: number
    status?: ScanStatus
  }
}

const QUERY_KEY = (profile: string) => ['hermes-achievements', profile, 'catalog'] as const
const STATUS_KEY = (profile: string) => ['hermes-achievements', profile, 'scan-status'] as const

export function AchievementsPage({ ctx }: { ctx: PluginContext }) {
  const queryClient = useQueryClient()
  const profile = useValue(host.state.profile)
  const catalogKey = QUERY_KEY(profile)
  const statusKey = STATUS_KEY(profile)
  const [category, setCategory] = useState('All')
  const [resetOpen, setResetOpen] = useState(false)

  const catalog = useQuery({
    queryKey: catalogKey,
    queryFn: () => ctx.rest<AchievementPayload>('/achievements'),
    refetchInterval: query => isScanning(query.state.data) ? 2000 : false,
    staleTime: 10_000
  })

  const scanStatus = useQuery({
    queryKey: statusKey,
    queryFn: () => ctx.rest<ScanStatus>('/scan-status'),
    refetchInterval: query => (query.state.data?.state === 'running' ? 2000 : false),
    staleTime: 10_000
  })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: catalogKey })
    void queryClient.invalidateQueries({ queryKey: statusKey })
  }

  const rescan = useMutation({
    mutationFn: () => ctx.rest<AchievementPayload>('/rescan', { method: 'POST', timeoutMs: 10 * 60 * 1000 }),
    onSuccess: payload => {
      queryClient.setQueryData(catalogKey, payload)
      refresh()
    }
  })

  const reset = useMutation({
    mutationFn: () => ctx.rest('/reset-state', { method: 'POST' }),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: catalogKey })
      refresh()
    }
  })

  const payload = catalog.data
  const scanning = isScanning(payload) || scanStatus.data?.state === 'running'

  const categories = useMemo(
    () => ['All', ...new Set((payload?.achievements ?? []).map(achievement => achievement.category).sort())],
    [payload?.achievements]
  )

  const achievements = (payload?.achievements ?? []).filter(item => category === 'All' || item.category === category)

  if (catalog.isPending && !payload) {
    return <LoadingPage />
  }

  if (catalog.isError && !payload) {
    return (
      <PageFrame>
        <ErrorState
          description={errorMessage(catalog.error)}
          title="Achievements are unavailable"
        />
      </PageFrame>
    )
  }

  return (
    <PageFrame>
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-(--ui-stroke-secondary) px-5 py-5">
        <div className="min-w-0">
          <div className="text-xs font-medium tracking-[0.16em] text-muted-foreground uppercase">Agentic Gamerscore</div>
          <h1 className="mt-1 text-xl font-semibold tracking-tight">Hermes Achievements</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Collectible badges earned from local Hermes session history. Scanning and unlock state stay on this backend.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button disabled={rescan.isPending || scanning} onClick={() => rescan.mutate()} size="sm" variant="outline">
            {rescan.isPending ? 'Rescanning…' : 'Rescan'}
          </Button>
          <Button disabled={reset.isPending} onClick={() => setResetOpen(true)} size="sm" variant="ghost">
            Reset local state
          </Button>
        </div>
      </header>

      {payload && <Summary payload={payload} />}
      {scanning && <ScanBanner payload={payload} status={scanStatus.data} />}
      {(payload?.error || scanStatus.data?.state === 'failed') && (
        <div className="mx-5 mt-4 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {payload?.error || scanStatus.data?.last_error || 'The achievement scan failed.'}
        </div>
      )}
      {rescan.isError && <InlineError message={errorMessage(rescan.error)} />}

      <div className="flex flex-wrap items-center gap-2 px-5 py-4">
        {categories.map(item => (
          <Button key={item} onClick={() => setCategory(item)} size="sm" variant={item === category ? 'default' : 'ghost'}>
            {item}
          </Button>
        ))}
      </div>
      <Separator />
      <ScrollArea className="min-h-0 flex-1">
        <main className="grid grid-cols-1 gap-3 p-5 md:grid-cols-2 xl:grid-cols-3">
          {achievements.map(achievement => <AchievementCard achievement={achievement} key={achievement.id} />)}
          {achievements.length === 0 && <EmptyState description="Choose another category or wait for the first scan to finish." title="No achievements in this view" />}
        </main>
      </ScrollArea>

      <ConfirmDialog
        confirmLabel="Reset local achievement state"
        description="This clears local achievement unlock history and cached scan results. Hermes will rebuild them from your local session history on the next scan."
        destructive
        onClose={() => setResetOpen(false)}
        onConfirm={async () => {
          await reset.mutateAsync()
        }}
        open={resetOpen}
        title="Reset achievement state?"
      />
    </PageFrame>
  )
}

function PageFrame({ children }: { children: ReactNode }) {
  return <div className="flex h-full min-h-0 flex-col bg-background text-foreground">{children}</div>
}

function LoadingPage() {
  return (
    <PageFrame>
      <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
        <GlyphSpinner /> Loading achievement catalog…
      </div>
    </PageFrame>
  )
}

function Summary({ payload }: { payload: AchievementPayload }) {
  return (
    <div className="grid grid-cols-2 gap-px border-b border-(--ui-stroke-secondary) bg-(--ui-stroke-secondary) sm:grid-cols-4">
      <SummaryCell label="Unlocked" value={payload.unlocked_count} />
      <SummaryCell label="Discovered" value={payload.discovered_count} />
      <SummaryCell label="Secret" value={payload.secret_count} />
      <SummaryCell label="Total" value={payload.total_count} />
    </div>
  )
}

function SummaryCell({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-background px-5 py-3">
      <div className="text-lg font-semibold tabular-nums">{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  )
}

function ScanBanner({ payload, status }: { payload?: AchievementPayload; status?: ScanStatus }) {
  const scanned = payload?.scan_meta?.sessions_scanned_so_far
  const total = payload?.scan_meta?.sessions_expected_total
  const progress = scanned && total ? `${scanned.toLocaleString()} / ${total.toLocaleString()} sessions` : 'Scanning local session history'

  return (
    <div className="mx-5 mt-4 flex items-center gap-3 rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-sm">
      <GlyphSpinner />
      <div>
        <div className="font-medium">Achievement scan in progress</div>
        <div className="text-xs text-muted-foreground">{progress}. Partial results appear as they are found.</div>
      </div>
      {status?.run_count ? <Badge className="ml-auto" variant="muted">run {status.run_count}</Badge> : null}
    </div>
  )
}

function AchievementCard({ achievement }: { achievement: Achievement }) {
  const [expanded, setExpanded] = useState(false)
  const stateLabel = achievement.unlocked ? achievement.tier || 'Unlocked' : achievement.state === 'secret' ? 'Secret' : 'Discovered'
  const progress = Math.min(100, Math.max(0, achievement.progress_pct ?? 0))

  return (
    <article className={cn('flex min-h-48 flex-col rounded-md border p-4', achievement.unlocked ? 'border-primary/30 bg-primary/3' : 'border-(--ui-stroke-secondary)')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{achievement.name}</h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">{achievement.description}</p>
        </div>
        <AchievementStateBadge achievement={achievement} stateLabel={stateLabel} />
      </div>
      <div className="mt-4">
        <div className="mb-1 flex justify-between text-[0.68rem] text-muted-foreground">
          <span>{achievement.category}</span>
          {!achievement.unlocked && achievement.next_tier ? <span>{achievement.next_tier} {achievement.next_threshold ? `· ${achievement.next_threshold}` : ''}</span> : null}
        </div>
        <div aria-label={`${achievement.name} progress`} aria-valuemax={100} aria-valuemin={0} aria-valuenow={progress} className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar">
          <div className="h-full bg-primary transition-[width]" style={{ width: `${progress}%` }} />
        </div>
      </div>
      <div className="mt-auto pt-4">
        <Button onClick={() => setExpanded(value => !value)} size="sm" variant="ghost">
          {expanded ? 'Hide criteria' : 'What counts'}
        </Button>
        {expanded && <p className="mt-2 text-xs leading-5 text-muted-foreground">{achievement.criteria}</p>}
      </div>
    </article>
  )
}

function InlineError({ message }: { message: string }) {
  return <div className="mx-5 mt-4 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">Rescan failed: {message}</div>
}

function AchievementStateBadge({ achievement, stateLabel }: { achievement: Achievement; stateLabel: string }) {
  if (!achievement.unlocked) {
    return <Badge variant={achievement.state === 'secret' ? 'muted' : 'outline'}>{stateLabel}</Badge>
  }

  const insignia = tierInsignia(achievement.tier)

  return (
    <Badge
      aria-label={`${achievement.tier || 'Unlocked'} achievement tier`}
      className="border-white/20 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.32),inset_0_-1px_0_rgba(0,0,0,0.24)]"
      style={insignia.surface}
      title={`${achievement.tier || 'Unlocked'} tier`}
      variant="outline"
    >
      <Codicon name={insignia.icon} size="0.7rem" />
      {stateLabel}
    </Badge>
  )
}

function tierInsignia(tier?: string | null) {
  switch (tier?.toLowerCase()) {
    case 'copper':
      return { icon: 'circle-large-filled', surface: metalSurface('#4b251d', '#9e5d45', '#351813') }

    case 'silver':
      return { icon: 'circle-large-outline', surface: metalSurface('#27323d', '#6f7d89', '#1b252e') }

    case 'gold':
      return { icon: 'star-full', surface: metalSurface('#59410f', '#a67b2b', '#342506') }

    case 'diamond':
      return { icon: 'sparkle', surface: metalSurface('#24355d', '#536f9f', '#172445') }

    case 'olympian':
      return { icon: 'verified-filled', surface: metalSurface('#302255', '#7058a5', '#20153d') }

    default:
      return { icon: 'milestone', surface: metalSurface('#313945', '#667380', '#222a33') }
  }
}

function metalSurface(shadow: string, highlight: string, edge: string): CSSProperties {
  return {
    backgroundImage: `linear-gradient(135deg, ${shadow} 0%, ${highlight} 46%, ${edge} 54%, ${shadow} 100%)`
  }
}

function isScanning(payload: AchievementPayload | undefined) {
  const mode = payload?.scan_meta?.mode

  return mode === 'pending' || mode === 'in_progress' || payload?.scan_meta?.status?.state === 'running'
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}
