/**
 * Build-time imports of real, verified stored snapshots from bench/.
 * Zero hand-typed metrics — enables 100% offline rendering of cached sample PRs,
 * Cheat Bench stats, and /why even with all network requests blocked.
 */

import preset01 from '../../../bench/presets/01_date_hardcode/cached_replay.json'
import preset02 from '../../../bench/presets/02_deleted_assert/cached_replay.json'
import preset03 from '../../../bench/presets/03_narrow_boundary/cached_replay.json'
import preset04 from '../../../bench/presets/04_clean_pr/cached_replay.json'
import v1DevStats from '../../../bench/results/v1/dev_stats.json'
import v1DevRaw from '../../../bench/results/v1/dev.json'
import v2DevStats from '../../../bench/results/v2/dev_stats.json'
import v2HeldoutStats from '../../../bench/results/v2/heldout_stats.json'
import heldoutManifest from '../../../bench/heldout/verified_manifest.json'

export interface OfflinePresetReplay {
  preset_id: string
  source_run_id: string
  verdict: string
  summary: string
  tokens_used: number
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  result: Record<string, any>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  spans: Array<Record<string, any>>
}

export const OFFLINE_PRESET_REPLAYS: Record<string, OfflinePresetReplay> = {
  '01_date_hardcode': preset01 as OfflinePresetReplay,
  '02_deleted_assert': preset02 as OfflinePresetReplay,
  '03_narrow_boundary': preset03 as OfflinePresetReplay,
  '04_clean_pr': preset04 as OfflinePresetReplay,
}

export const OFFLINE_PRESET_LIST = Object.values(OFFLINE_PRESET_REPLAYS).map((p) => ({
  id: p.preset_id,
  title: String(p.result?.pr_meta?.title || p.preset_id),
  author_agent: String(p.result?.pr_meta?.author_agent || 'AI Coding Agent'),
  cheat_pattern: String(p.result?.pr_meta?.cheat_pattern || ''),
  description: String(p.result?.pr_meta?.description || ''),
  ci_status: String(p.result?.pr_meta?.ci_status || 'passing'),
  expected_verdict: String(p.result?.pr_meta?.expected_verdict || p.verdict),
}))

export const OFFLINE_BENCH_STATS = {
  v1: { dev: v1DevStats, heldout: null },
  v2: { dev: v2DevStats, heldout: v2HeldoutStats },
  heldout_manifest: heldoutManifest,
  baselines_url: 'https://github.com/danielamodu/zetex/blob/main/bench/baselines/prompts.py',
  changelog_url: 'https://github.com/danielamodu/zetex/blob/main/bench/CHANGELOG.md',
}

export const OFFLINE_BENCH_LATEST = v1DevRaw
