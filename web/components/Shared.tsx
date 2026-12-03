import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import type { Draft, Network } from '../../lib/state.ts';
import { loadPreview } from '../api.ts';
import { Icon } from './icons.tsx';
import { locale, sourceMessage, t } from '../i18n/i18n.ts';
import { useStudio } from '../lib/studio.ts';
import { uploadedMedia } from '../lib/uploads.ts';
import { formatDate, instagramProblem, newsUrl, postTargets, sourceUrl } from '../lib/utils.ts';

export const networkNames: Record<Network, string> = { facebook: 'Facebook', instagram: 'Instagram' };

export const Brand = (): ReactElement => (
  <div className="brand"><span className="brand-symbol"><Icon name="leaf" /></span><span>alfred<span className="brand-dot">.</span></span></div>
);

export const TypeIcon = ({ type }: { type: string }): ReactElement => (
  <span className={`type-icon ${type}`}><Icon name={type} /></span>
);

export const NetworkIcon = ({ network }: { network: Network }): ReactElement =>
  network === 'instagram' ? <b className="instagram-mini" aria-hidden="true">◎</b> : <b className="facebook-mini" aria-hidden="true">f</b>;

export const TargetIcons = ({ targets }: { targets: Network[] }): ReactElement => (
  <span className="target-icons" role="img" aria-label={targets.map(n => networkNames[n]).join(' + ')}>
    {targets.map(n => <NetworkIcon key={n} network={n} />)}
  </span>
);

export function Heading({ title, description, action }:
{ title: string; description: string; action?: ReactNode }): ReactElement {
  return (
    <div className="page-heading"><div><h1>{title}</h1><p>{description}</p></div>{action}</div>
  );
}

export const EmptyState = ({ icon, title, description }: { icon: string; title: string; description: string }): ReactElement => (
  <div className="empty-state"><Icon name={icon} /><strong>{title}</strong><p>{description}</p></div>
);

export function statusLabel(status: string, draft: Draft | null = null): string {
  const labels: Record<string, string> = {
    draft: t('Draft'), scheduled: t('Scheduled'), preparing: t('Preparing'), publishing: t('Publishing'),
    processing: t('Processing'), published: t('Published'), failed: t('Needs attention'),
    uncertain: draft && !postTargets(draft).includes('facebook') ? t('Check Instagram') : t('Check Facebook'),
    deleted: t('Deleted'), running: t('In progress'), complete: t('Complete'), waiting: t('Waiting for the next check'),
    overdue: t('Overdue'), missed: t('Missed'),
  };
  return labels[status] || status;
}

export const Badge = ({ status, draft = null }: { status: string; draft?: Draft | null }): ReactElement => (
  <span className={`badge ${status}`}><i></i>{statusLabel(status, draft)}</span>
);

/** One small status chip per network, once a post that involves Instagram has been sent. */
export function NetworkBadges({ draft }: { draft: Draft }): ReactElement | null {
  const targets = postTargets(draft);
  if (['draft', 'scheduled', 'deleted'].includes(draft.status) || (!targets.includes('instagram') && !draft.instagram)) return null;
  const labels: Record<string, string> = { published: t('Published'), processing: t('Processing'), publishing: t('Publishing'),
    preparing: t('Preparing'), skipped: t('Skipped'), failed: t('Failed'), uncertain: t('Not confirmed') };
  const rows: [Network, string][] = [];
  if (targets.includes('facebook')) rows.push(['facebook', draft.status === 'failed' && draft.facebook_id ? 'published' : draft.status]);
  const ig = draft.instagram?.status || (targets.includes('instagram') ? draft.status : null);
  if (ig) rows.push(['instagram', ig]);
  return (
    <div className="network-badges">{rows.map(([network, status]) => (
      <span key={network} className={`network-badge ${status}`} data-network={network}>
        <NetworkIcon network={network} /> {networkNames[network]} · {labels[status] || status}
      </span>))}
    </div>
  );
}

const statNumber = (value: number | undefined): string => value == null ? '–' : new Intl.NumberFormat(locale()).format(value);

/** Likes, comments and reach of a published Instagram post, or a note when the permission is missing. */
export function InstagramStats({ draft }: { draft: Draft }): ReactElement | null {
  const stats = draft.instagram?.stats;
  if (!stats || draft.instagram?.status !== 'published') return null;
  const rows: [keyof typeof stats, string][] = [['like_count', t('Likes')], ['comments_count', t('Comments')],
    ...(stats.missing_permission ? [] : [['reach', t('Reach')], ['views', t('Views')], ['saved', t('Saved')], ['shares', t('Shares')]] as [keyof typeof stats, string][])];
  return (
    <p className="instagram-note instagram-stats"><Icon name="info" /> <span><strong>{t('Instagram stats')}</strong>{' '}
      {rows.map(([key, label], i) => <span key={key} data-stat={key}>{i ? ' · ' : ''}{label}: {statNumber(stats[key] as number | undefined)}</span>)}
      {stats.missing_permission && <span className="field-hint"> {t('Stats need the instagram_manage_insights permission')}</span>}
      {stats.fetched_at && <small> {t('Updated {date}', { date: formatDate(stats.fetched_at) })}</small>}
    </span></p>
  );
}

export const FacebookLink = ({ draft, className = 'text-link' }: { draft: Draft; className?: string }): ReactElement | null =>
  sourceUrl(draft.facebook_url) ? (
    <a className={className} href={sourceUrl(draft.facebook_url)} target="_blank" rel="noopener noreferrer">{t('View on Facebook')} <Icon name="external" /></a>
  ) : null;

export const InstagramLink = ({ draft, className = 'text-link' }: { draft: Draft; className?: string }): ReactElement | null =>
  sourceUrl(draft.instagram?.url) ? (
    <a className={className} href={sourceUrl(draft.instagram?.url)} target="_blank" rel="noopener noreferrer">{t('View on Instagram')} <Icon name="external" /></a>
  ) : null;

/** Instagram's own result: a link, a skipped note, or its error. */
export function InstagramResult({ draft, withLink = false }: { draft: Draft; withLink?: boolean }): ReactElement | null {
  const ig = draft.instagram;
  if (!ig) return null;
  if (ig.status === 'skipped') {
    const reason = ig.reason === 'link' ? t("Link posts can't go to Instagram.")
      : ig.reason === 'facebook_uncertain' ? t('Facebook did not confirm the post, so Instagram was not tried.') : '';
    return <p className="instagram-note"><Icon name="info" /> <span><strong>{t('Skipped on Instagram')}</strong> {reason}</span></p>;
  }
  if (instagramProblem(draft)) {
    if (ig.error === draft.error && draft.error) return null;
    return <p className="activity-error instagram-error">{t('Instagram: {error}', { error: t(sourceMessage(ig.error || 'Instagram did not publish this post.')) })}</p>;
  }
  if (ig.status === 'processing' && !sourceUrl(ig.url))
    return <p className="instagram-note"><Icon name="clock" /> <span>{t('Instagram is still processing the video.')}</span></p>;
  return withLink ? <InstagramLink draft={draft} /> : null;
}

/** An inline preview we are willing to show: a JPEG data URL, or the demo's sample picture. */
const showsInline = (preview: string, demo: boolean): boolean =>
  /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(preview) || (demo && preview === './road.svg');

/** The picture of a draft: inline, or fetched once from the server. */
export function DraftImage({ draft }: { draft: Draft }): ReactElement | null {
  const { demo } = useStudio();
  const inline = draft.preview;
  const [url, setUrl] = useState('');
  const fetchable = !demo && !inline && draft.has_preview && typeof draft.id === 'string';
  useEffect(() => {
    if (!fetchable) return;
    let live = true;
    void loadPreview(draft.id).then(result => { if (live && result) setUrl(result); });
    return () => { live = false; };
  }, [draft.id, fetchable]);
  if (inline) {
    return showsInline(inline, demo)
      ? <img className="post-image" src={inline} alt={draft.source.name} /> : null;
  }
  if (!fetchable) return null;
  return <img className="post-image" data-preview-id={draft.id} {...(url ? { src: url } : {})} alt={draft.source.name} />;
}

/** Whether DraftImage has a picture to show (inline, or one the server can send). */
const hasImage = (draft: Draft, demo: boolean): boolean =>
  draft.preview ? showsInline(draft.preview, demo) : Boolean(!demo && draft.has_preview);

export function MediaPreview({ draft }: { draft: Draft | null | undefined }): ReactElement {
  const { watchVideo, demo } = useStudio();
  if (!draft) return <div className="media-placeholder"><Icon name="image" /><span>{t('Your media will appear here')}</span></div>;
  const src = draft.source;
  if (draft.type === 'news') {
    return (
      <a className="news-link-preview" href={newsUrl(src.url)} target="_blank" rel="noopener noreferrer">
        {hasImage(draft, demo) && (
          <div className="news-preview-image"><DraftImage draft={draft} />
            {src.media_kind === 'video' && <span className="news-video-play"><Icon name="play" /></span>}</div>)}
        <div className="news-link-copy"><span>{src.publisher}</span><strong dir="auto">{src.name}</strong>
          <small>{t(src.media_kind === 'video' ? 'Watch original video' : 'Read original article')} <Icon name="external" /></small></div>
      </a>
    );
  }
  if (draft.type === 'video') {
    return (
      <div className="video-preview"><div className="video-pattern"></div><span className="video-play"><Icon name="play" /></span>
        <strong dir="auto">{src.name}</strong><span>{src.upload_id ? t('Your uploaded video') : demo ? t('Sample video preview') : t('Your selected Drive video')}</span>
        {(src.upload_id || sourceUrl(src.url)) && (
          <button className="btn" type="button" data-action="watch-video" onClick={() => watchVideo(draft)}>{t('Watch selected video')} <Icon name="external" /></button>)}
      </div>
    );
  }
  if (demo && src.upload_id && uploadedMedia.has(src.upload_id)) return <img className="post-image" src={uploadedMedia.get(src.upload_id)} alt={src.name} />;
  if (hasImage(draft, demo)) return <DraftImage draft={draft} />;
  return (
    <div className="media-placeholder"><Icon name={draft.type} /><span>{draft.status === 'published' ? t('No saved image preview') : src.name}</span>
      {sourceUrl(src.url) && <a className="text-link" href={sourceUrl(src.url)} target="_blank" rel="noopener noreferrer">{t('Open original')} <Icon name="external" /></a>}</div>
  );
}
