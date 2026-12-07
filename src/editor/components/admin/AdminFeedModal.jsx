/**
 * AdminFeedModal: the 3DStreet Admin live feed (P4 4.5), opened from the
 * URL hash:
 *
 *   https://3dstreet.app/#admin/feed
 *
 * Staff review of what people create, now that outputs no longer all go to
 * Discord (privacy). AI outputs, plus team creation (from orgListTeams).
 *
 * Lists recent generationJobs across all users (images, videos, meshes,
 * splats), enriched with user identity, team/scene visibility badge, model,
 * prompt, and direct media previews. Admin-only (enforced server-side by
 * `adminListGenerationJobs`); text is English and not in the i18n catalogs.
 */

import { useCallback, useEffect, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { auth, functions } from '@shared/services/firebase';
import Modal from '@shared/components/Modal/Modal.jsx';
import { Button } from '@shared/components/Button';
import useStore from '@/store';

const HASH = '#admin/feed';
const isOpenHash = () => (window.location.hash || '').toLowerCase() === HASH;
const call = async (name, data) =>
  (await httpsCallable(functions, name)(data)).data;

const LIVE_INTERVAL_MS = 15_000;

const S = {
  page: { width: 920, maxWidth: '100%', color: '#e5e7eb', fontSize: 13 },
  controls: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
    padding: 10,
    border: '1px solid #2a2a2a',
    borderRadius: 8,
    background: '#1b1b1b'
  },
  input: {
    background: '#111',
    color: '#e5e7eb',
    border: '1px solid #333',
    borderRadius: 4,
    padding: '4px 8px',
    fontSize: 12
  },
  feed: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))',
    gap: 12
  },
  card: {
    display: 'flex',
    flexDirection: 'column',
    border: '1px solid #2a2a2a',
    borderRadius: 8,
    background: '#1b1b1b',
    overflow: 'hidden'
  },
  media: {
    position: 'relative',
    height: 170,
    background: '#111',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden'
  },
  img: { width: '100%', height: '100%', objectFit: 'cover', display: 'block' },
  video: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    display: 'block',
    background: '#000'
  },
  body: {
    padding: 10,
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    flex: 1
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6
  },
  badge: {
    display: 'inline-block',
    padding: '2px 7px',
    borderRadius: 10,
    fontSize: 11,
    fontWeight: 600,
    lineHeight: 1.3
  },
  prompt: {
    margin: 0,
    color: '#d1d5db',
    fontSize: 12,
    lineHeight: 1.4,
    display: '-webkit-box',
    WebkitLineClamp: 3,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden'
  },
  meta: { color: '#9ca3af', fontSize: 11, lineHeight: 1.4 },
  link: { color: '#93c5fd', textDecoration: 'none', fontSize: 'inherit' },
  muted: { color: '#9ca3af' },
  error: { color: '#fca5a5', fontSize: 12 }
};

const VISIBILITY_COLORS = {
  public: {
    background: '#052e16',
    color: '#86efac',
    border: '1px solid #166534'
  },
  unlisted: {
    background: '#451a03',
    color: '#fcd34d',
    border: '1px solid #92400e'
  },
  private: {
    background: '#450a0a',
    color: '#fca5a5',
    border: '1px solid #991b1b'
  },
  team: { background: '#2e1065', color: '#d8b4fe', border: '1px solid #6b21a8' }
};

const STATUS_COLORS = {
  succeeded: { background: '#14532d', color: '#bbf7d0' },
  running: { background: '#1e3a8a', color: '#bfdbfe' },
  queued: { background: '#374151', color: '#e5e7eb' },
  finalizing: { background: '#1e3a8a', color: '#bfdbfe' },
  failed: { background: '#7f1d1d', color: '#fecaca' }
};

const formatTime = (ms) => (ms ? new Date(ms).toLocaleString() : '—');

// How long a finished job took, from submit to completion: "42s", "3m 5s".
const formatDuration = ({ createdAt, completedAt }) => {
  if (!createdAt || !completedAt || completedAt < createdAt) return null;
  const seconds = Math.round((completedAt - createdAt) / 1000);
  return seconds < 60
    ? `${seconds}s`
    : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
};

function VisibilityBadge({ visibility }) {
  const level = visibility?.level || 'private';
  const palette = VISIBILITY_COLORS[level] || VISIBILITY_COLORS.private;
  return (
    <span style={{ ...S.badge, ...palette }}>{visibility?.label || level}</span>
  );
}

function StatusBadge({ status }) {
  const palette = STATUS_COLORS[status] || STATUS_COLORS.queued;
  return <span style={{ ...S.badge, ...palette }}>{status || 'unknown'}</span>;
}

function OutputPreview({ job }) {
  if (job.outputUrl && job.kind === 'image') {
    return (
      <a
        href={job.outputUrl}
        target="_blank"
        rel="noopener noreferrer"
        style={{ width: '100%', height: '100%', display: 'block' }}
      >
        <img
          src={job.outputUrl}
          alt={job.prompt || job.model || 'AI image'}
          style={S.img}
          loading="lazy"
        />
      </a>
    );
  }
  if (job.outputUrl && job.kind === 'video') {
    return (
      <video
        src={job.outputUrl}
        style={S.video}
        controls
        muted
        playsInline
        preload="metadata"
      />
    );
  }
  if (job.outputUrl) {
    return (
      <a
        href={job.outputUrl}
        target="_blank"
        rel="noopener noreferrer"
        style={S.link}
      >
        Open {job.kind} output ↗
      </a>
    );
  }
  return (
    <span style={S.muted}>
      {job.status === 'failed'
        ? 'Failed'
        : job.status === 'succeeded'
          ? `No preview (${job.kind})`
          : `${job.status}…`}
    </span>
  );
}

/** A team's creation, in the feed beside AI outputs. */
function TeamCreatedCard({ team }) {
  const price = team.contract?.annualPriceUsd;
  const tokens = team.wallet?.monthlyTokenBudget;
  return (
    <div style={S.card}>
      <div style={{ ...S.body, gap: 6 }}>
        <div style={S.row}>
          <VisibilityBadge visibility={{ level: 'team', label: 'New team' }} />
          <span style={S.meta}>{team.status}</span>
        </div>
        <div style={{ fontWeight: 600, fontSize: 14 }}>{team.name}</div>
        <div style={S.meta}>
          {team.plan === 'MAX' ? 'Max' : 'Pro'} ·{' '}
          {team.siteLicense ? 'no seat limit' : `${team.seats} seats`} ·{' '}
          {team.memberCount} {team.memberCount === 1 ? 'member' : 'members'}
        </div>
        {(price != null || tokens != null) && (
          <div style={S.meta}>
            {price != null &&
              `$${Number(price).toLocaleString('en-US')} a year`}
            {price != null && tokens != null && ' · '}
            {tokens != null &&
              `${Number(tokens).toLocaleString('en-US')} tokens a month`}
          </div>
        )}
        {team.domains?.length > 0 && (
          <div style={S.meta}>{team.domains.join(', ')}</div>
        )}
        <div style={{ ...S.meta, marginTop: 'auto' }}>
          <a href="#admin/teams" style={S.link}>
            Open in Teams ↗
          </a>
          <div>{formatTime(team.createdAt)}</div>
        </div>
      </div>
    </div>
  );
}

export default function AdminFeedModal() {
  const [open, setOpen] = useState(isOpenHash);
  const [user, setUser] = useState(undefined);
  const [isAdmin, setIsAdmin] = useState(null);
  const [jobs, setJobs] = useState(null);
  const [teams, setTeams] = useState([]);
  const [nextCursorMs, setNextCursorMs] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [kind, setKind] = useState('all');
  const [status, setStatus] = useState('all');
  const [visibility, setVisibility] = useState('all');
  const [source, setSource] = useState('all');
  const [search, setSearch] = useState('');
  const [live, setLive] = useState(true);

  useEffect(() => {
    const onHashChange = () => setOpen(isOpenHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    setIsAdmin(null);
    return auth.onAuthStateChanged(async (u) => {
      setUser(u || null);
      const token = await u?.getIdTokenResult().catch(() => null);
      setIsAdmin(token?.claims.admin === true);
    });
  }, [open]);

  const fetchFeed = useCallback(
    async ({ append = false, cursor = null } = {}) => {
      setLoading(true);
      try {
        // Teams are few: refresh them with the first page, not when paging.
        if (!append) {
          call('orgListTeams', {})
            .then((r) => setTeams(r.teams || []))
            .catch(() => setTeams([]));
        }
        const res = await call('adminListGenerationJobs', {
          limit: 36,
          beforeCreatedAtMs: append ? cursor : null,
          kind: kind === 'all' ? null : kind,
          status: status === 'all' ? null : status,
          source: source === 'all' ? null : source
        });
        setJobs((prev) => (append && prev ? [...prev, ...res.jobs] : res.jobs));
        setNextCursorMs(res.nextCursorMs ?? null);
        setHasMore(!!res.hasMore);
        setError(null);
      } catch (e) {
        setError(e.message || String(e));
      } finally {
        setLoading(false);
      }
    },
    [kind, status, source]
  );

  useEffect(() => {
    if (open && isAdmin) fetchFeed({ append: false });
  }, [open, isAdmin, fetchFeed]);

  useEffect(() => {
    if (!open || !isAdmin || !live) return undefined;
    const id = setInterval(() => {
      fetchFeed({ append: false });
    }, LIVE_INTERVAL_MS);
    return () => clearInterval(id);
  }, [open, isAdmin, live, fetchFeed]);

  const close = () => {
    setOpen(false);
    if (isOpenHash()) {
      history.replaceState(
        null,
        '',
        window.location.pathname + window.location.search
      );
    }
  };

  if (!open) return null;

  const needle = search.trim().toLowerCase();
  const visibleJobs = (jobs || []).filter((job) => {
    if (visibility !== 'all' && job.visibility?.level !== visibility) {
      return false;
    }
    if (!needle) return true;
    const haystack = [
      job.userEmail,
      job.userDisplayName,
      job.uid,
      job.model,
      job.prompt,
      job.sceneTitle,
      job.sceneId,
      job.visibility?.label,
      job.visibility?.teamName,
      job.jobId
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(needle);
  });
  const showTeams =
    (kind === 'all' || kind === 'team') &&
    (visibility === 'all' || visibility === 'team') &&
    status === 'all' &&
    source === 'all';
  // Team creations within the stretch of time the loaded jobs cover.
  const oldestJobMs =
    hasMore && jobs?.length ? jobs[jobs.length - 1].createdAt || 0 : 0;
  const teamItems = showTeams
    ? teams
        .filter((t) => t.createdAt && t.createdAt >= oldestJobMs)
        .filter(
          (t) =>
            !needle ||
            [t.name, t.orgId, ...(t.domains || [])]
              .join(' ')
              .toLowerCase()
              .includes(needle)
        )
        .map((team) => ({ type: 'team', at: team.createdAt, team }))
    : [];
  const items = [
    ...(kind === 'team'
      ? []
      : visibleJobs.map((job) => ({ type: 'job', at: job.createdAt, job }))),
    ...teamItems
  ].sort((a, b) => (b.at || 0) - (a.at || 0));

  return (
    <Modal isOpen={open} onClose={close} title="Feed (Admin)">
      <div style={S.page}>
        <p style={{ marginTop: 0, marginBottom: 10 }}>
          <a href="#admin" style={S.link}>
            ← Admin
          </a>
        </p>

        {isAdmin === null && <p>Checking access…</p>}
        {isAdmin === false && (
          <div>
            <p style={S.muted}>
              {user
                ? `Signed in as ${user.email || user.uid}. This page requires a 3DStreet Admin account.`
                : '3DStreet Admin only. Sign in with an admin account.'}
            </p>
            {!user && (
              <Button onClick={() => useStore.getState().setModal('signin')}>
                Sign in
              </Button>
            )}
          </div>
        )}

        {isAdmin && (
          <>
            <div style={S.controls}>
              <select
                style={S.input}
                aria-label="Filter by kind"
                value={kind}
                onChange={(e) => setKind(e.target.value)}
              >
                <option value="all">All kinds</option>
                <option value="image">Image</option>
                <option value="video">Video</option>
                <option value="mesh">3D Mesh</option>
                <option value="splat">Splat</option>
                <option value="splat-rad">Splat RAD</option>
                <option value="team">Teams created</option>
              </select>

              <select
                style={S.input}
                aria-label="Filter by status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="succeeded">Succeeded</option>
                <option value="running">Running</option>
                <option value="queued">Queued</option>
                <option value="failed">Failed</option>
              </select>

              <select
                style={S.input}
                aria-label="Filter by visibility"
                value={visibility}
                onChange={(e) => setVisibility(e.target.value)}
              >
                <option value="all">All visibility</option>
                <option value="public">Public / Generator</option>
                <option value="unlisted">Unlisted</option>
                <option value="private">Private or no saved scene</option>
                <option value="team">Team</option>
              </select>

              <select
                style={S.input}
                aria-label="Filter by source"
                value={source}
                onChange={(e) => setSource(e.target.value)}
              >
                <option value="all">All apps</option>
                <option value="editor">Editor</option>
                <option value="generator">Generator</option>
              </select>

              <input
                style={{ ...S.input, flex: '1 1 180px' }}
                type="search"
                placeholder="Search user, model, prompt, team, scene…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />

              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  color: '#d1d5db',
                  fontSize: 12,
                  cursor: 'pointer'
                }}
              >
                <input
                  type="checkbox"
                  checked={live}
                  onChange={(e) => setLive(e.target.checked)}
                  // The editor hides native checkboxes (index.scss).
                  style={{ visibility: 'visible', appearance: 'auto' }}
                />
                Live (15s)
              </label>

              <Button
                variant="toolbtn"
                disabled={loading}
                aria-busy={loading}
                onClick={() => fetchFeed({ append: false })}
              >
                {loading ? 'Loading…' : 'Refresh'}
              </Button>
            </div>

            {error && <p style={S.error}>{error}</p>}
            {!jobs && !error && <p style={S.muted}>Loading AI outputs…</p>}
            {jobs && items.length === 0 && (
              <p style={S.muted}>Nothing matches these filters.</p>
            )}

            {items.length > 0 && (
              <div style={S.feed}>
                {items.map(({ type, team, job }) =>
                  type === 'team' ? (
                    <TeamCreatedCard key={`team/${team.orgId}`} team={team} />
                  ) : (
                    <div key={`${job.uid}/${job.jobId}`} style={S.card}>
                      <div style={S.media}>
                        <OutputPreview job={job} />
                      </div>
                      <div style={S.body}>
                        <div style={S.row}>
                          {/* Who paid, then the scene's own sharing (older
                              feed responses carry only visibility). */}
                          {job.payerTeamName && (
                            <VisibilityBadge
                              visibility={{
                                level: 'team',
                                label: `Paid by ${job.payerTeamName}`
                              }}
                            />
                          )}
                          <VisibilityBadge
                            visibility={job.sceneVisibility || job.visibility}
                          />
                          <StatusBadge status={job.status} />
                          <span style={S.meta}>
                            {job.kind}
                            {job.source ? ` · ${job.source}` : ''}
                          </span>
                        </div>

                        <div style={{ fontWeight: 600, fontSize: 12 }}>
                          {job.model || 'Unknown model'}
                          {job.tokenCost != null && (
                            <span style={{ ...S.meta, fontWeight: 400 }}>
                              {' '}
                              · {job.tokenCost} tok
                              {job.refunded ? ' (refunded)' : ''}
                            </span>
                          )}
                        </div>

                        {job.prompt && (
                          <p style={S.prompt} title={job.prompt}>
                            {job.prompt}
                          </p>
                        )}

                        {job.error && <div style={S.error}>{job.error}</div>}

                        <div style={{ ...S.meta, marginTop: 'auto' }}>
                          <div>
                            {job.userEmail || job.userDisplayName || job.uid}
                          </div>
                          {job.sceneId && (
                            <div>
                              Scene:{' '}
                              <a
                                href={`/scenes/${job.sceneId}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={S.link}
                              >
                                {job.sceneTitle || job.sceneId}
                              </a>
                            </div>
                          )}
                          <div>
                            {formatTime(job.createdAt)}
                            {formatDuration(job) && ` · ${formatDuration(job)}`}
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                )}
              </div>
            )}

            {hasMore && nextCursorMs && (
              <p style={{ marginTop: 14, textAlign: 'center' }}>
                <Button
                  variant="toolbtn"
                  disabled={loading}
                  aria-busy={loading}
                  onClick={() =>
                    fetchFeed({ append: true, cursor: nextCursorMs })
                  }
                >
                  {loading ? 'Loading…' : 'Load more'}
                </Button>
              </p>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
