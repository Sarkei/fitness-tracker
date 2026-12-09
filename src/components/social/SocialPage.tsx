/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Community — Gestaltungsschicht „Puls".
 *
 * Aufbau: Seitenkopf mit Aktion, darunter ein Raster (Handy einspaltig,
 * Rechner zwei Drittel Feed und ein Drittel Leute). Beiträge sind Karten mit
 * Kopf, Text, Bild und Pillen; alles Lesende bleibt in Karten und Zeilen.
 * Erstellen, Melden, Löschen, Profil und Chat laufen über Sheets.
 */

import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  Heart,
  Send,
  Plus,
  User,
  Image as ImageIcon,
  X,
  Loader2,
  MessageCircle,
  Trash2,
  Flag,
  Ban,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '@/src/lib/AuthContext';
import { useSocial, useComments, type FeedScope } from '@/src/lib/useSocial';
import { formatDistanceToNow, type Locale } from 'date-fns';
import { de as dfDe, enUS as dfEnUS } from 'date-fns/locale';
import { api } from '@/src/lib/api';
import { formatUserError } from '@/src/lib/formatUserError';
import { useI18n } from '@/src/lib/i18n';
import {
  Abschnitt,
  Badge,
  Karte,
  Kennzahl,
  Knopf,
  Leer,
  Pille,
  Segmentleiste,
  Seitenkopf,
  Sheet,
  Skelett,
  Zeile,
} from '@/src/components/kit/kit';
import { useMobileOverlaySheet } from '@/src/lib/mobileViewport';

function formatSocialTimestamp(iso: string | undefined, loc: Locale, justNow: string): string {
  if (!iso) return justNow;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return justNow;
  return formatDistanceToNow(d, { addSuffix: true, locale: loc });
}

/** Runder Kopf: Bild, sonst Initialen — immer dieselbe Größe, nie nur Farbe. */
function Avatar({ name, photo, groesse = 42 }: { name?: string; photo?: string; groesse?: number }) {
  const Zeichen = (name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((teil) => teil.charAt(0).toUpperCase())
    .join('');

  if (photo) {
    return (
      <img
        src={photo}
        alt=""
        style={{
          width: groesse,
          height: groesse,
          flexShrink: 0,
          borderRadius: 'var(--radius-pill)',
          objectFit: 'cover',
          border: '1px solid var(--kante)',
          background: 'var(--surface-2)',
        }}
      />
    );
  }

  return (
    <span
      aria-hidden
      style={{
        display: 'grid',
        placeItems: 'center',
        width: groesse,
        height: groesse,
        flexShrink: 0,
        borderRadius: 'var(--radius-pill)',
        background: 'var(--surface-2)',
        color: 'var(--muted)',
        border: '1px solid var(--kante)',
        fontSize: Math.max(10, Math.round(groesse * 0.34)),
        fontWeight: 700,
        letterSpacing: '0.02em',
      }}
    >
      {Zeichen || '?'}
    </span>
  );
}

const CommentSection = ({ postId }: { postId: string }) => {
  const { comments, addComment } = useComments(postId);
  const { t, locale } = useI18n();
  const dfLoc = locale === 'de' ? dfDe : dfEnUS;
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!content.trim() || submitting) return;
    setSubmitting(true);
    try {
      await addComment(content);
      setContent('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        marginTop: 2,
        paddingTop: 14,
        borderTop: '1px solid var(--line)',
      }}
    >
      {comments.length === 0 ? (
        <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)' }}>
          Noch keine Kommentare — schreib den ersten.
        </p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: 280, overflowY: 'auto' }}>
          {comments.map((comment) => (
            <div key={comment.id} style={{ display: 'flex', gap: 10 }}>
              <Avatar name={comment.userName} photo={comment.userPhoto} groesse={28} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12.5, fontWeight: 620, color: 'var(--ink)' }}>{comment.userName}</span>
                  <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                    {formatSocialTimestamp(comment.createdAt, dfLoc, t('social.time.justNow'))}
                  </span>
                </div>
                <p style={{ margin: '2px 0 0', fontSize: 13, lineHeight: 1.5, color: 'var(--ink)' }}>
                  {comment.content}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder={t('social.commentPh')}
          aria-label={t('social.commentPh')}
          className="p-feld"
          style={{ flex: 1, minWidth: 0 }}
        />
        <Knopf
          variante="tinte"
          onClick={() => void handleSubmit()}
          disabled={submitting || !content.trim()}
          aria-label={t('social.comments')}
          style={{ width: 48, padding: 0, flexShrink: 0 }}
        >
          {submitting ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
        </Knopf>
      </div>
    </div>
  );
};

type SocialCounts = { followers: number; following: number; youFollow: boolean };

type InboxRow = { userId: string; displayName: string; photoURL: string; lastMessage: string; lastAt: string };

type DmRow = { id: string; senderId: string; body: string; createdAt: string };

function UserProfileSheet({
  userId,
  open,
  onClose,
  onMessage,
}: {
  userId: string | null;
  open: boolean;
  onClose: () => void;
  onMessage: (uid: string, name: string) => void;
}) {
  const { profile } = useAuth();
  const { t } = useI18n();
  const [data, setData] = useState<{ displayName: string; photoURL: string } | null>(null);
  const [social, setSocial] = useState<SocialCounts | null>(null);
  const [busy, setBusy] = useState(false);
  const [followError, setFollowError] = useState('');
  const [youBlocked, setYouBlocked] = useState(false);
  const [loadError, setLoadError] = useState(false);
  useMobileOverlaySheet(open);

  const laden = useCallback(() => {
    if (!userId) return;
    setData(null);
    setSocial(null);
    setFollowError('');
    setLoadError(false);
    Promise.all([
      api<{ displayName: string; photoURL: string }>(`/api/users/${userId}`),
      api<SocialCounts>(`/api/users/${userId}/social`),
      api<{ youBlocked: boolean }>(`/api/users/${userId}/block`),
    ])
      .then(([u, s, b]) => {
        setData(u);
        setSocial(s);
        setYouBlocked(!!b.youBlocked);
      })
      .catch(() => {
        setLoadError(true);
      });
  }, [userId]);

  useEffect(() => {
    if (!userId || !open) return;
    laden();
  }, [userId, open, laden]);

  if (!open || !userId) return null;

  const isSelf = profile?.uid === userId;

  const toggleFollow = async () => {
    if (!social || isSelf || youBlocked) return;
    setBusy(true);
    setFollowError('');
    try {
      if (social.youFollow) {
        await api(`/api/users/${userId}/follow`, { method: 'DELETE' });
        setSocial({
          ...social,
          youFollow: false,
          followers: Math.max(0, social.followers - 1),
        });
      } else {
        await api(`/api/users/${userId}/follow`, { method: 'POST' });
        setSocial({
          ...social,
          youFollow: true,
          followers: social.followers + 1,
        });
      }
    } catch (err: unknown) {
      setFollowError(formatUserError(err, t, 'social.followFailed'));
    } finally {
      setBusy(false);
    }
  };

  const toggleBlock = async () => {
    if (!userId || isSelf) return;
    setBusy(true);
    setFollowError('');
    try {
      if (youBlocked) {
        await api(`/api/users/${userId}/block`, { method: 'DELETE' });
        setYouBlocked(false);
      } else {
        await api(`/api/users/${userId}/block`, { method: 'POST' });
        setYouBlocked(true);
        if (social) setSocial({ ...social, youFollow: false });
      }
    } catch (err: unknown) {
      setFollowError(formatUserError(err, t, 'social.blockFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet offen={open} onClose={onClose} titel={data?.displayName || t('social.title')} label={t('social.title')}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, alignItems: 'center' }}>
        <Avatar name={data?.displayName} photo={data?.photoURL} groesse={84} />

        <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: 20, fontWeight: 620, letterSpacing: '-0.03em', color: 'var(--ink)' }}>
            {data?.displayName || (loadError ? '—' : '…')}
          </h3>
          {social ? (
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)' }}>
              {t('social.profile.followers', { followers: social.followers, following: social.following })}
            </p>
          ) : null}
          {youBlocked ? <Badge ton="schlecht">Blockiert</Badge> : null}
        </div>

        {followError ? (
          <p style={{ margin: 0, fontSize: 12.5, fontWeight: 600, color: 'var(--danger)', textAlign: 'center' }}>
            {followError}
          </p>
        ) : null}

        {loadError ? (
          <Leer
            symbol={<User size={18} />}
            titel="Profil nicht geladen"
            text={t('social.feed.error')}
            aktion={
              <Knopf variante="rand" onClick={laden}>
                {t('social.feed.retry')}
              </Knopf>
            }
          />
        ) : null}

        {!isSelf && !social && !loadError ? (
          <div style={{ width: '100%' }}>
            <Skelett hoehe={44} radius={999} />
          </div>
        ) : null}

        {!isSelf && social ? (
          <div className="p-raster p-raster--2" style={{ width: '100%' }}>
            <Knopf variante={social.youFollow ? 'rand' : 'voll'} disabled={busy} onClick={() => void toggleFollow()}>
              {social.youFollow ? t('social.following') : t('social.follow')}
            </Knopf>
            <Knopf
              variante="rand"
              onClick={() => {
                if (data) onMessage(userId, data.displayName);
                onClose();
              }}
            >
              {t('social.message')}
            </Knopf>
          </div>
        ) : null}

        {!isSelf ? (
          <Knopf
            variante="still"
            weit
            disabled={busy}
            onClick={() => void toggleBlock()}
            style={{ color: 'var(--danger)' }}
          >
            <Ban size={15} />
            {youBlocked ? t('social.unblock') : t('social.block')}
          </Knopf>
        ) : null}

        <Knopf variante="rand" weit onClick={onClose}>
          {t('social.close')}
        </Knopf>
      </div>
    </Sheet>
  );
}

function DirectThreadModal({
  partnerId,
  partnerName,
  open,
  onClose,
}: {
  partnerId: string | null;
  partnerName: string;
  open: boolean;
  onClose: () => void;
}) {
  const { profile } = useAuth();
  const { t } = useI18n();
  const [rows, setRows] = useState<DmRow[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  useMobileOverlaySheet(open);

  const laden = useCallback(async () => {
    if (!partnerId) return;
    const data = await api<DmRow[]>(`/api/messages/thread/${partnerId}`);
    setRows(data);
  }, [partnerId]);

  useEffect(() => {
    if (open && partnerId) void laden();
  }, [open, partnerId, laden]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [rows, open]);

  const send = async () => {
    if (!partnerId || !text.trim() || sending) return;
    setSending(true);
    const body = text.trim();
    setText('');
    try {
      await api('/api/messages', { method: 'POST', body: JSON.stringify({ recipientId: partnerId, body }) });
      await laden();
    } finally {
      setSending(false);
    }
  };

  if (!open || !partnerId) return null;

  return (
    <Sheet offen={open} onClose={onClose} titel={partnerName || t('social.chat.header')} label={t('social.chat.header')}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            height: 'min(56dvh, 440px)',
            overflowY: 'auto',
            paddingRight: 2,
          }}
        >
          {rows.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>Noch keine Nachrichten.</p>
          ) : (
            rows.map((m) => {
              const mine = m.senderId === profile?.uid;
              return (
                <div key={m.id} style={{ display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start' }}>
                  <div
                    style={{
                      maxWidth: '85%',
                      padding: '10px 14px',
                      borderRadius: 16,
                      fontSize: 14,
                      lineHeight: 1.45,
                      background: mine ? 'var(--akzent-flaeche)' : 'var(--surface-2)',
                      color: mine ? 'var(--auf-akzent)' : 'var(--ink)',
                    }}
                  >
                    {m.body}
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        <div
          style={{
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            paddingTop: 12,
            borderTop: '1px solid var(--line)',
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void send()}
            placeholder={t('social.dm.placeholder')}
            aria-label={t('social.dm.placeholder')}
            className="p-feld"
            style={{ flex: 1, minWidth: 0 }}
          />
          <Knopf
            variante="tinte"
            disabled={sending || !text.trim()}
            onClick={() => void send()}
            aria-label={t('social.dm.placeholder')}
            style={{ width: 48, padding: 0, flexShrink: 0 }}
          >
            {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={18} />}
          </Knopf>
        </div>
      </div>
    </Sheet>
  );
}

export default function SocialPage() {
  const { profile } = useAuth();
  const { t, locale } = useI18n();
  const dfLoc = locale === 'de' ? dfDe : dfEnUS;
  const [feedScope, setFeedScope] = useState<FeedScope>('following');
  const { posts, loading, feedError, createPost, toggleLike, deletePost, refetch } = useSocial(feedScope);
  const [activeTab, setActiveTab] = useState<'feed' | 'messages'>('feed');
  const [isPosting, setIsPosting] = useState(false);
  const [postContent, setPostContent] = useState('');
  const [postImage, setPostImage] = useState<string | null>(null);
  const [activeComments, setActiveComments] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [viewingUser, setViewingUser] = useState<string | null>(null);
  const [dmPartner, setDmPartner] = useState<{ id: string; name: string } | null>(null);
  const [inbox, setInbox] = useState<InboxRow[]>([]);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [postToDelete, setPostToDelete] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [reportPostId, setReportPostId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  /* Scroll-Sperre für die Sheets dieser Seite (wie in den übrigen Sheets). */
  useMobileOverlaySheet(isPosting || reportPostId != null || postToDelete != null);

  const submitReport = async () => {
    if (!reportPostId || reportBusy) return;
    setReportBusy(true);
    try {
      await api(`/api/posts/${reportPostId}/report`, {
        method: 'POST',
        body: JSON.stringify({ reason: reportReason.trim() }),
      });
      setReportPostId(null);
      setReportReason('');
    } finally {
      setReportBusy(false);
    }
  };

  const loadInbox = useCallback(async () => {
    setInboxLoading(true);
    try {
      const data = await api<InboxRow[]>('/api/messages/inbox');
      setInbox(data);
    } catch {
      setInbox([]);
    } finally {
      setInboxLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'messages') void loadInbox();
  }, [activeTab, loadInbox]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (ev) => setPostImage(ev.target?.result as string);
      reader.readAsDataURL(file);
    }
  };

  const handleSubmitPost = async () => {
    if (!postContent.trim() || submitting) return;
    setSubmitting(true);
    try {
      await createPost(postContent, postImage || undefined);
      setIsPosting(false);
      setPostContent('');
      setPostImage(null);
    } finally {
      setSubmitting(false);
    }
  };

  const uid = profile?.uid ?? '';

  const confirmDeletePost = async () => {
    if (!postToDelete || deleteBusy) return;
    const id = postToDelete;
    setDeleteBusy(true);
    try {
      await deletePost(id);
      setActiveComments((cur) => (cur === id ? null : cur));
      setPostToDelete(null);
    } catch {
      /* Rollback erfolgt in useSocial; Sheet bleibt offen */
    } finally {
      setDeleteBusy(false);
    }
  };

  const leute = useMemo(() => {
    const karte = new Map<string, { userId: string; userName: string; photo?: string; beitraege: number }>();
    for (const post of posts) {
      const vorhanden = karte.get(post.userId);
      if (vorhanden) vorhanden.beitraege += 1;
      else karte.set(post.userId, { userId: post.userId, userName: post.userName, photo: post.userPhoto, beitraege: 1 });
    }
    return [...karte.values()].sort((a, b) => b.beitraege - a.beitraege);
  }, [posts]);

  const likesGesamt = useMemo(() => posts.reduce((summe, post) => summe + post.likes.length, 0), [posts]);

  const hinweis =
    posts.length > 0
      ? `${posts.length} ${posts.length === 1 ? 'Beitrag' : 'Beiträge'} · ${leute.length} ${
          leute.length === 1 ? 'Person' : 'Leute'
        } im Feed`
      : 'Teile deine Einheiten und bleib mit der Runde in Kontakt.';

  /* --- Inhalt des Feeds in vier Zuständen ------------------------------ */
  const feedInhalt = (() => {
    if (loading && posts.length === 0) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {[0, 1].map((i) => (
            <Karte key={i} variante="gross">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Skelett hoehe={42} breite={42} radius={999} />
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <Skelett hoehe={12} breite="42%" />
                  <Skelett hoehe={10} breite="26%" />
                </div>
              </div>
              <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <Skelett hoehe={13} breite="92%" />
                <Skelett hoehe={13} breite="68%" />
              </div>
              <div style={{ marginTop: 14 }}>
                <Skelett hoehe={170} radius={16} />
              </div>
              <div style={{ marginTop: 14, display: 'flex', gap: 8 }}>
                <Skelett hoehe={36} breite={104} radius={999} />
                <Skelett hoehe={36} breite={132} radius={999} />
              </div>
            </Karte>
          ))}
        </div>
      );
    }

    if (!loading && feedError) {
      return (
        <Karte variante="gross">
          <Leer
            symbol={<RefreshCw size={20} />}
            titel={t('social.feed.error')}
            text="Der Server hat nicht geantwortet. Deine Beiträge bleiben gespeichert — es fehlt nur die Verbindung."
            aktion={
              <Knopf variante="voll" onClick={() => void refetch()}>
                {t('social.feed.retry')}
              </Knopf>
            }
          />
        </Karte>
      );
    }

    if (!loading && !feedError && posts.length === 0) {
      return (
        <Karte variante="gross">
          <Leer
            symbol={<Plus size={20} />}
            titel={t('social.feed.emptyTitle')}
            text={feedScope === 'following' ? t('social.feed.emptyFollowing') : t('social.feed.emptyBody')}
            aktion={
              <Knopf variante="voll" onClick={() => setIsPosting(true)}>
                {t('social.fab.newPost')}
              </Knopf>
            }
          />
        </Karte>
      );
    }

    return posts.map((post) => {
      const geliked = post.likes.includes(uid);
      return (
        <Karte key={post.id} variante="gross" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6 }}>
            <button
              type="button"
              onClick={() => setViewingUser(post.userId)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                flex: 1,
                minWidth: 0,
                minHeight: 44,
                padding: 0,
                border: 0,
                background: 'none',
                textAlign: 'left',
                color: 'inherit',
                font: 'inherit',
                cursor: 'pointer',
              }}
            >
              <Avatar name={post.userName} photo={post.userPhoto} />
              <span style={{ minWidth: 0 }}>
                <span
                  style={{
                    display: 'block',
                    fontSize: 14,
                    fontWeight: 620,
                    letterSpacing: '-0.01em',
                    color: 'var(--ink)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {post.userName}
                </span>
                <span style={{ display: 'block', fontSize: 11.5, color: 'var(--muted)' }}>
                  {formatSocialTimestamp(post.createdAt, dfLoc, t('social.time.justNow'))}
                </span>
              </span>
            </button>

            <div style={{ display: 'flex', gap: 2, flexShrink: 0 }}>
              {post.userId !== uid ? (
                <button
                  type="button"
                  onClick={() => setReportPostId(post.id)}
                  aria-label={t('social.report.aria')}
                  className="p-ikonknopf"
                  style={{ width: 44, height: 44, color: 'var(--muted)' }}
                >
                  <Flag size={17} />
                </button>
              ) : null}
              {post.userId === uid ? (
                <button
                  type="button"
                  onClick={() => setPostToDelete(post.id)}
                  aria-label={t('social.deletePost.aria')}
                  className="p-ikonknopf"
                  style={{ width: 44, height: 44, color: 'var(--muted)' }}
                >
                  <Trash2 size={18} />
                </button>
              ) : null}
            </div>
          </div>

          <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.55, color: 'var(--ink)', whiteSpace: 'pre-wrap' }}>
            {post.content}
          </p>

          {post.imageUrl ? (
            <div
              style={{
                borderRadius: 'var(--radius)',
                overflow: 'hidden',
                border: '1px solid var(--kante)',
                background: 'var(--surface-2)',
              }}
            >
              <img
                src={post.imageUrl}
                alt=""
                style={{ display: 'block', width: '100%', maxHeight: 420, objectFit: 'cover' }}
              />
            </div>
          ) : null}

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Pille
              aktiv={geliked}
              onClick={() => void toggleLike(post.id, geliked)}
              aria-label={geliked ? 'Gefällt mir zurücknehmen' : 'Gefällt mir'}
              style={{ minHeight: 44 }}
            >
              <Heart size={14} fill={geliked ? 'currentColor' : 'none'} />
              <span className="tabular-nums">{post.likes.length}</span>
            </Pille>
            <Pille
              aktiv={activeComments === post.id}
              onClick={() => setActiveComments(activeComments === post.id ? null : post.id)}
              aria-expanded={activeComments === post.id}
              style={{ minHeight: 44 }}
            >
              <MessageCircle size={14} />
              {t('social.comments')}
            </Pille>
          </div>

          {activeComments === post.id ? <CommentSection postId={post.id} /> : null}
        </Karte>
      );
    });
  })();

  /* --- Nachrichtenliste ------------------------------------------------ */
  const inboxInhalt = (() => {
    if (inboxLoading) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {[0, 1, 2].map((i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <Skelett hoehe={40} breite={40} radius={999} />
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <Skelett hoehe={11} breite="38%" />
                <Skelett hoehe={10} breite="62%" />
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (inbox.length === 0) {
      return (
        <Leer
          symbol={<MessageCircle size={20} />}
          titel={t('social.inbox')}
          text={t('social.inbox.empty')}
          aktion={
            <Knopf variante="rand" onClick={() => setActiveTab('feed')}>
              {t('social.feed')}
            </Knopf>
          }
        />
      );
    }

    return inbox.map((row) => (
      <Zeile
        key={row.userId}
        titel={row.displayName}
        neben={row.lastMessage}
        wert={
          <span style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--muted)' }}>
            {formatSocialTimestamp(row.lastAt, dfLoc, t('social.time.justNow'))}
          </span>
        }
        icon={<Avatar name={row.displayName} photo={row.photoURL} groesse={34} />}
        onClick={() => setDmPartner({ id: row.userId, name: row.displayName })}
      />
    ));
  })();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <Seitenkopf
        augenbraue={t('social.subtitle')}
        titel={t('social.title')}
        hinweis={hinweis}
        aktion={
          <Knopf variante="voll" onClick={() => setIsPosting(true)} aria-label={t('social.fab.newPost')}>
            <Plus size={16} />
            Beitrag
          </Knopf>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3" style={{ gap: 16, alignItems: 'start' }}>
        {/* --- Hauptspalte: Feed oder Nachrichten ------------------------ */}
        <div
          className="lg:col-span-2"
          style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}
        >
          <Segmentleiste<'feed' | 'messages'>
            ziele={[
              { id: 'feed', label: t('social.feed') },
              { id: 'messages', label: t('social.tab.chats') },
            ]}
            aktiv={activeTab}
            onChange={setActiveTab}
            label={t('social.title')}
          />

          {activeTab === 'feed' ? (
            <>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {(
                  [
                    { id: 'following' as const, labelKey: 'social.feed.following' },
                    { id: 'global' as const, labelKey: 'social.feed.global' },
                  ] as const
                ).map((tab) => (
                  <Pille
                    key={tab.id}
                    aktiv={feedScope === tab.id}
                    onClick={() => setFeedScope(tab.id)}
                    style={{ minHeight: 44 }}
                  >
                    {t(tab.labelKey)}
                  </Pille>
                ))}
              </div>
              {feedInhalt}
            </>
          ) : (
            <Karte variante="gross" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {inboxInhalt}
            </Karte>
          )}
        </div>

        {/* --- Seitenspalte am Rechner ---------------------------------- */}
        <aside style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          <Karte variante="gross">
            <div className="p-raster p-raster--3">
              <Kennzahl label="Beiträge" wert={posts.length} />
              <Kennzahl label="Likes" wert={likesGesamt} />
              <Kennzahl label="Leute" wert={leute.length} />
            </div>
          </Karte>

          <Abschnitt
            titel="Leute"
            aktion={<span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{leute.length}</span>}
          />
          <Karte>
            {leute.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
                Im {feedScope === 'following' ? 'Feed deiner Leute' : 'Feed'} ist gerade niemand zu sehen.
              </p>
            ) : (
              leute.slice(0, 6).map((person) => (
                <Zeile
                  key={person.userId}
                  titel={person.userName}
                  neben={`${person.beitraege} ${person.beitraege === 1 ? 'Beitrag' : 'Beiträge'}`}
                  icon={<Avatar name={person.userName} photo={person.photo} groesse={32} />}
                  onClick={() => setViewingUser(person.userId)}
                />
              ))
            )}
          </Karte>

          <Abschnitt
            titel={t('social.inbox')}
            aktion={
              <Pille onClick={() => setActiveTab('messages')} style={{ minHeight: 44 }}>
                {t('social.tab.chats')}
              </Pille>
            }
          />
          <Karte>
            {inbox.length > 0 ? (
              inbox.slice(0, 4).map((row) => (
                <Zeile
                  key={row.userId}
                  titel={row.displayName}
                  neben={row.lastMessage}
                  icon={<Avatar name={row.displayName} photo={row.photoURL} groesse={32} />}
                  onClick={() => setDmPartner({ id: row.userId, name: row.displayName })}
                />
              ))
            ) : (
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: 'var(--muted)' }}>
                Chats öffnen die Nachrichten — hier erscheinen dann die letzten Verläufe.
              </p>
            )}
          </Karte>
        </aside>
      </div>

      <UserProfileSheet
        userId={viewingUser}
        open={!!viewingUser}
        onClose={() => setViewingUser(null)}
        onMessage={(id, name) => {
          setViewingUser(null);
          setDmPartner({ id, name });
        }}
      />

      <DirectThreadModal
        partnerId={dmPartner?.id ?? null}
        partnerName={dmPartner?.name ?? ''}
        open={!!dmPartner}
        onClose={() => setDmPartner(null)}
      />

      {/* --- Melden --------------------------------------------------- */}
      <Sheet
        offen={reportPostId != null}
        onClose={() => {
          if (!reportBusy) setReportPostId(null);
        }}
        titel={t('social.report.title')}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <textarea
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            rows={3}
            placeholder={t('social.report.placeholder')}
            aria-label={t('social.report.placeholder')}
            className="p-feld"
            style={{ resize: 'vertical', minHeight: 96 }}
          />
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <Knopf variante="rand" disabled={reportBusy} onClick={() => setReportPostId(null)}>
              {t('profile.cancel')}
            </Knopf>
            <Knopf variante="voll" disabled={reportBusy} onClick={() => void submitReport()}>
              {reportBusy ? t('social.report.submitting') : t('social.report.submit')}
            </Knopf>
          </div>
        </div>
      </Sheet>

      {/* --- Löschen ------------------------------------------------- */}
      <Sheet
        offen={postToDelete != null}
        onClose={() => {
          if (!deleteBusy) setPostToDelete(null);
        }}
        titel={t('social.delete.title')}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: 'var(--muted)' }}>
            {t('social.delete.body')}
          </p>
          <Knopf
            variante="voll"
            weit
            disabled={deleteBusy}
            onClick={() => void confirmDeletePost()}
            style={{ background: 'var(--danger)', color: 'var(--bg)' }}
          >
            {deleteBusy ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
            {deleteBusy ? t('social.delete.working') : t('social.delete.confirm')}
          </Knopf>
          <Knopf variante="rand" weit disabled={deleteBusy} onClick={() => setPostToDelete(null)}>
            {t('social.delete.cancel')}
          </Knopf>
        </div>
      </Sheet>

      {/* --- Neuer Beitrag ------------------------------------------- */}
      <Sheet offen={isPosting} onClose={() => setIsPosting(false)} titel={t('social.post.new')}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <textarea
            value={postContent}
            onChange={(e) => setPostContent(e.target.value)}
            placeholder={t('social.post.placeholder')}
            aria-label={t('social.post.placeholder')}
            rows={5}
            className="p-feld"
            style={{ resize: 'vertical', minHeight: 132 }}
          />

          {postImage ? (
            <div
              style={{
                position: 'relative',
                borderRadius: 'var(--radius)',
                overflow: 'hidden',
                border: '1px solid var(--kante)',
                background: 'var(--surface-2)',
              }}
            >
              <img
                src={postImage}
                alt=""
                style={{ display: 'block', width: '100%', maxHeight: 240, objectFit: 'cover' }}
              />
              <button
                type="button"
                onClick={() => setPostImage(null)}
                aria-label="Bild entfernen"
                style={{
                  position: 'absolute',
                  top: 8,
                  right: 8,
                  width: 44,
                  height: 44,
                  display: 'grid',
                  placeItems: 'center',
                  border: 0,
                  borderRadius: 'var(--radius-pill)',
                  background: 'var(--ink)',
                  color: 'var(--bg)',
                  cursor: 'pointer',
                }}
              >
                <X size={16} />
              </button>
            </div>
          ) : null}

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Pille onClick={() => fileInputRef.current?.click()} style={{ minHeight: 44 }}>
              <ImageIcon size={15} />
              {t('social.post.image')}
            </Pille>
            <input
              type="file"
              ref={fileInputRef}
              className="hidden"
              accept="image/*"
              onChange={handleImageUpload}
            />
            <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{postContent.trim().length} Zeichen</span>
            <span style={{ flex: 1 }} />
            <Knopf
              variante="voll"
              disabled={!postContent.trim() || submitting}
              onClick={() => void handleSubmitPost()}
              style={{ minWidth: 132 }}
            >
              {submitting ? <Loader2 size={16} className="animate-spin" /> : null}
              {submitting ? t('social.post.submitting') : t('social.post.submit')}
            </Knopf>
          </div>
        </div>
      </Sheet>
    </div>
  );
}
