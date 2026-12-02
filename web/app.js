import { t, locale, setLocale, applyLocale, number, sourceMessage } from './i18n.js';
import './style.css';
import './mobile.css';
import './rtl.css';
import './language-picker.css';
import { languagePicker, bindLanguagePicker } from './language-picker.js';
import { icon } from './icons.js';
import defaultPrompts from '../prompts.json';
import captionStyles from '../caption_styles.json';
import * as github from './api.js';
import { demoState, demoCommand } from './demo.js';
import { activityItems, filterActivity } from './activity.js';
import { fileDetails, uploadFile, downloadUpload } from './uploads.js';
import { BUILT_IN, FORMATS, NAME_ERROR as POST_TYPE_NAME_ERROR, DUPLICATE_ERROR, postTypeList, resolvePostType, schedulesUsingPostType } from '../server/post_types.js';
import { NAME_ERROR, folderLink, parseDriveFolder, resolveSource, schedulesUsing, sourceList } from '../server/sources.js';
import { escape as e, dayNames, typeNames, editable, formatDate, nextOccurrence, scheduleRun, dueTasks, inZone, zonedParts, sourceUrl, newsUrl, postTargets, instagramProblem, INSTAGRAM_CAPTION_LIMIT } from './utils.js';

const root = document.querySelector('#app');
let config = {gateway: ''};
// The Cloudflare installation runs everything in one Worker; GitHub uses Actions.
const cloud = () => (github.backendName() || config.backend) === 'cloudflare';
// The local installation runs on the studio's own server; Instagram and Telegram work as on GitHub.
const local = () => (github.backendName() || config.backend) === 'local';
let state = {drafts: [], schedules: [], operations: []};
let demo = false;
let signedIn = false;
let selectedType = 'image';
// The post type chosen in Create a post (null: the first of selectedType), and for news.
let selectedPostTypeId = null;
let selectedNewsTypeId = null;
let selectedCaptionStyle = 'default';
let selectedDraft = null;
let pending = null;
let secretNames = new Set();
let secretsLoaded = false;
let secretsError = '';
let activityFilter = 'all';
let mobileNav = false;
const mobileViewport = window.matchMedia('(max-width: 650px)');
let polling = false;
let toastTimer;
let renderedState = '';
const edits = new Map();
const editRevisions = new Map();
// Unsaved Facebook/Instagram choices per draft, like `edits` for captions.
const targetEdits = new Map();
const igEdits = new Map();
let editorSnapshot = null;
let settingsView = 'connections';
// The post type open in Settings → AI prompts (null: the first), and for news which stage.
let promptType = null;
let newsStage = 'caption';
let promptSnapshot = null;
const promptEdits = new Map();
let modelEdit = null;
let modelSnapshotRevision = 0;
// Settings → Telegram bot: loaded from the gateway on demand, never from state.json.
let bot = null;
let botError = '';
let botBusy = false;
let sourceMode = 'library';
let selectedUpload = null;
let uploadDescription = '';
let uploadError = '';
let uploading = null;
const uploadedMedia = new Map();
let mediaRequest = null;
const route = () => ['overview','create','schedule','activity','settings'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
const currentDraft = () => state.drafts.find(d => d.id === selectedDraft);
const draftText = draft => edits.get(draft.id) ?? draft.text;
// A separate Instagram caption (empty means the shared caption is used) and the text Instagram gets.
const instagramText = draft => (igEdits.has(draft.id) ? igEdits.get(draft.id) : draft.instagram_text) || null;
const instagramFinalText = draft => instagramText(draft) ?? draftText(draft);
const separateCaptionOn = draft => instagramReady() && draft.type!=='news' && draftTargets(draft).length===2 && instagramText(draft)!==null;
const blocked = () => pending || uploading ? 'disabled' : '';
// Instagram publishing exists only in the GitHub (Python) install so far.
const instagramReady = () => !cloud();
// News posts are links, which Instagram cannot take, so they go to Facebook only.
const draftTargets = draft => draft.type==='news' || !instagramReady() ? ['facebook'] : targetEdits.get(draft.id) ?? postTargets(draft);
const badge = (status, draft = null) => `<span class="badge ${e(status)}"><i></i>${e({draft:t("Draft"),scheduled:t("Scheduled"),preparing:t("Preparing"),publishing:t("Publishing"),processing:t("Processing"),published:t("Published"),failed:t("Needs attention"),uncertain:draft&&!postTargets(draft).includes('facebook')?t("Check Instagram"):t("Check Facebook"),deleted:t("Deleted"),running:t("In progress"),complete:t("Complete"),waiting:t("Waiting for worker"),overdue:t("Overdue"),missed:t("Missed")}[status] || status)}</span>`;
const networkNames = {facebook:'Facebook', instagram:'Instagram'};
const networkIcon = network => network==='instagram' ? '<b class="instagram-mini" aria-hidden="true">◎</b>' : '<b class="facebook-mini" aria-hidden="true">f</b>';

// One small status chip per network, once a post that involves Instagram has been sent.
function networkBadges(draft) {
  const targets = postTargets(draft);
  if (['draft','scheduled','deleted'].includes(draft.status) || (!targets.includes('instagram') && !draft.instagram)) return '';
  const labels = {published:t("Published"),processing:t("Processing"),publishing:t("Publishing"),preparing:t("Preparing"),skipped:t("Skipped"),failed:t("Failed"),uncertain:t("Not confirmed")};
  const rows = [];
  if (targets.includes('facebook')) rows.push(['facebook', draft.status==='failed'&&draft.facebook_id?'published':draft.status]);
  const ig = draft.instagram?.status || (targets.includes('instagram') ? draft.status : null);
  if (ig) rows.push(['instagram', ig]);
  return `<div class="network-badges">${rows.map(([network,status])=>`<span class="network-badge ${e(status)}" data-network="${network}">${networkIcon(network)} ${networkNames[network]} · ${e(labels[status]||status)}</span>`).join('')}</div>`;
}

// Likes, comments and reach of a published Instagram post, or a note when the permission is missing.
const statNumber = value => value==null ? '–' : new Intl.NumberFormat(locale()).format(value);
function instagramStats(draft) {
  const stats = draft.instagram?.stats;
  if (!stats || draft.instagram.status!=='published' || !instagramReady()) return '';
  const note = stats.missing_permission ? `<span class="field-hint">${e(t("Stats need the instagram_manage_insights permission"))}</span>` : '';
  const rows = [['like_count',t("Likes")],['comments_count',t("Comments")],...(stats.missing_permission?[]:[['reach',t("Reach")],['views',t("Views")],['saved',t("Saved")],['shares',t("Shares")]])];
  return `<p class="instagram-note instagram-stats">${icon('info')} <span><strong>${e(t("Instagram stats"))}</strong> ${rows.map(([key,label])=>`<span data-stat="${key}">${e(label)}: ${statNumber(stats[key])}</span>`).join(' · ')} ${note}${stats.fetched_at?` <small>${e(t("Updated {date}",{date:formatDate(stats.fetched_at)}))}</small>`:''}</span></p>`;
}
const instagramTotals = () => state.drafts.reduce((sum,d)=>{const s=d.instagram?.status==='published'&&d.instagram.stats;
  if(s){sum.posts++;sum.likes+=s.like_count||0;sum.comments+=s.comments_count||0;sum.reach+=s.reach||0;}return sum;},{posts:0,likes:0,comments:0,reach:0});

// Instagram's own result: a link, a skipped note, or its error.
function instagramResult(draft, withLink = false) {
  const ig = draft.instagram;
  if (!ig) return '';
  if (ig.status==='skipped') return `<p class="instagram-note">${icon('info')} <span><strong>${e(t("Skipped on Instagram"))}</strong> ${e(ig.reason==='link'?t("Link posts can't go to Instagram."):ig.reason==='facebook_uncertain'?t("Facebook did not confirm the post, so Instagram was not tried."):'')}</span></p>`;
  if (instagramProblem(draft)) return ig.error===draft.error&&draft.error ? '' : `<p class="activity-error instagram-error">${e(t('Instagram: {error}',{error:t(sourceMessage(ig.error||"Instagram did not publish this post."))}))}</p>`;
  if (ig.status==='processing' && !sourceUrl(ig.url)) return `<p class="instagram-note">${icon('clock')} <span>${e(t("Instagram is still processing the video."))}</span></p>`;
  return withLink ? instagramLink(draft) : '';
}
const targetIcons = targets => `<span class="target-icons" role="img" aria-label="${e(targets.map(n=>networkNames[n]).join(' + '))}">${targets.map(networkIcon).join('')}</span>`;
const facebookLink = (draft, extra = 'text-link') => sourceUrl(draft.facebook_url) ? `<a class="${extra}" href="${e(sourceUrl(draft.facebook_url))}" target="_blank" rel="noopener noreferrer">${e(t("View on Facebook"))} ${icon('external')}</a>` : '';
const instagramLink = (draft, extra = 'text-link') => sourceUrl(draft.instagram?.url) ? `<a class="${extra}" href="${e(sourceUrl(draft.instagram.url))}" target="_blank" rel="noopener noreferrer">${e(t("View on Instagram"))} ${icon('external')}</a>` : '';

// The Facebook/Instagram checkboxes, shared by the post editor and the schedule form.
function networkChoices({targets, name, idPrefix, disabled = false, news = false}) {
  return `<fieldset class="target-picker"><legend>${e(t("Post to"))}</legend><div class="target-options">${['facebook','instagram'].map(network=>{
    const off = disabled || (news && network==='instagram');
    return `<label class="target-option" for="${idPrefix}-${network}"><input id="${idPrefix}-${network}" type="checkbox" name="${name}" value="${network}" aria-label="${networkNames[network]}" ${targets.includes(network)&&!(news&&network==='instagram')?'checked':''} ${off?'disabled':''} /><span>${networkIcon(network)} ${networkNames[network]}</span></label>`;
  }).join('')}</div>${news?`<p class="field-hint target-note">${e(t("Instagram skipped: link posts can't go to Instagram"))}</p>`:''}<p id="${idPrefix}-error" class="form-error" role="alert"></p></fieldset>`;
}

function captionCount(draft, text) {
  const instagram = draftTargets(draft).includes('instagram') && !separateCaptionOn(draft);
  const over = instagram && text.length > INSTAGRAM_CAPTION_LIMIT;
  return {over, text: instagram ? t('{count} / {limit} characters',{count:number(text.length),limit:number(INSTAGRAM_CAPTION_LIMIT)}) : t('{count} characters',{count:number(text.length)})};
}
const tooLongForInstagram = "The caption is too long for Instagram. Keep it to 2,200 characters, or post to Facebook only.";

function publishSuccess(targets) {
  return targets.includes('instagram') ? targets.includes('facebook') ? "Facebook and Instagram accepted your post" : "Instagram accepted your post" : "Facebook accepted your post";
}
// After a publish finishes: say what each network did. Returns [message, isError] or null.
function publishOutcome(draft) {
  if (!draft?.instagram) return null;
  const ig = draft.instagram.status;
  if (!postTargets(draft).includes('facebook')) return ig==='processing' ? ["Instagram is processing your video", false] : null;
  if (['failed','uncertain'].includes(ig)) return ["Facebook accepted your post, but Instagram did not. Open the post for details.", true];
  if (ig==='skipped') return ["Facebook accepted your post. It was skipped on Instagram.", false];
  return ["Facebook and Instagram accepted your post", false];
}
const typeIcon = (type) => `<span class="type-icon ${e(type)}">${icon(type)}</span>`;

// Named Google Drive sources (Settings → Google Drive & Forms). Until the owner
// saves a list, sourceList() shows the ones made from the old folder settings.
const kindNames = {get image(){return t('Photos');},get video(){return t('Videos');},get question(){return t('Question forms');}};
// The composer's chosen source per post type (by post type id).
const selectedSources = {};
const sourceHref = source => /^[A-Za-z0-9_-]{1,200}$/.test(source.folder_id ?? '') ? folderLink(source.folder_id) : '';
const inUseMessage = schedules => t('This source is used by: {names}. Choose another source for those schedules first.',{names:schedules.map(s=>s.name).join(', ')});
function sourceOptions(type, chosen) {
  const list = sourceList(state).filter(s=>s.kind===type);
  const current = resolveSource(list, type, chosen ?? null);
  return list.length ? list.map(s=>`<option value="${e(s.id)}" ${s.id===current?.id?'selected':''}>${e(s.name)}</option>`).join('')
    : `<option value="">${e(t("No source for this format yet"))}</option>`;
}
let renderedSources = '';
function sourcesPanel() {
  const sources = sourceList(state);
  renderedSources = JSON.stringify(sources);
  const rows = sources.map(s=>`<li class="source-row" data-source-id="${e(s.id)}">${typeIcon(s.kind)}<div class="source-row-main"><strong dir="auto">${e(s.name)}</strong><span>${e(kindNames[s.kind]??s.kind)}</span>${sourceHref(s)?`<a href="${e(sourceHref(s))}" target="_blank" rel="noopener noreferrer" dir="ltr">${e(sourceHref(s))}</a>`:''}</div><div class="source-row-actions"><button type="button" class="icon-btn" data-action="edit-source" data-id="${e(s.id)}" aria-label="${e(t('Edit {name}',{name:s.name}))}" ${blocked()}>${icon('edit')}</button><button type="button" class="icon-btn danger" data-action="delete-source" data-id="${e(s.id)}" aria-label="${e(t('Delete {name}',{name:s.name}))}" ${blocked()}>${icon('trash')}</button></div></li>`).join('');
  return `<div class="sources-block"><div class="sources-head"><h3>${e(t("Sources"))}</h3><button type="button" class="btn secondary" data-action="new-source" ${blocked()}>${icon('plus')} ${e(t("Add a source"))}</button></div>
    <p class="field-hint">${e(t("Shared Google Drive folders. Each holds photos, videos or question forms. You choose one when you create a post or a schedule."))}</p>
    ${sources.length?`<ul class="source-list">${rows}</ul>`:`<p class="field-hint">${e(t("No sources yet. Add a shared Google Drive folder to get started."))}</p>`}
    ${!Array.isArray(state.sources)&&sources.length?`<p class="field-hint">${e(t("These come from your earlier folder settings. They are saved as sources the first time you change one."))}</p>`:''}</div>`;
}
function sourceModal(id) {
  const source = sourceList(state).find(s=>s.id===id) || {name:'',link:'',kind:'image'};
  modal(id?e(t("Edit source")):e(t("Add a source")),e(t("A shared Google Drive folder for one post format.")),`<form id="source-form" data-id="${e(id||'')}"><label for="source-name">${e(t("Source name"))}</label><input id="source-name" name="name" dir="auto" maxlength="100" required value="${e(source.name)}" placeholder="${e(t("e.g. Lesson photos"))}" />
    <label for="source-link">${e(t("Google Drive folder link"))}</label><input id="source-link" name="link" dir="ltr" required autocomplete="off" value="${e(id?sourceHref(source)||source.folder_id||'':'')}" placeholder="https://drive.google.com/drive/folders/…" />
    <p class="field-hint">${e(t("Paste the folder’s share link or its folder ID. Share the folder with the service account email."))}</p>
    <label for="source-kind">${e(t("What it holds"))}</label><select id="source-kind" name="kind">${['image','video','question'].map(k=>`<option value="${k}" ${source.kind===k?'selected':''}>${e(kindNames[k])}</option>`).join('')}</select>
    <div id="source-error" class="form-error" role="alert"></div><div class="modal-actions"><button type="button" class="btn secondary" data-action="close-modal">${e(t("Cancel"))}</button><button type="submit" class="btn primary">${icon('check')} ${e(t("Save source"))}</button></div></form>`);
}
const brand = () => `<div class="brand"><span class="brand-symbol">${icon('leaf')}</span><span>alfred<span class="brand-dot">.</span></span></div>`;

function toast(message, error = false) {
  const el = document.querySelector('#toast');
  el.textContent = t(sourceMessage(message));
  el.className = `visible ${error ? 'error' : ''}`;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.className = '', 6500);
}

function login(error = '', focusPassword = true) {
  root.innerHTML = `<div class="login-layout">
    <section class="login-story">${brand()}<div class="login-copy"><span class="eyebrow">${e(t("YOUR OWN LITTLE PUBLISHING STUDIO"))}</span><h1>${e(t("Good content."))}<br>${e(t("A little more"))}<br><em>${e(t("consistently."))}</em></h1><p>${e(t("Turn your ideas into a steady rhythm of posts."))}<br>${e(t("Plan, preview, and publish. All in one place."))}</p><div class="login-types"><span>${icon('image')}${e(t("Photos"))}</span><span>${icon('video')}${e(t("Videos"))}</span><span>${icon('question')}${e(t("Questions"))}</span></div></div><div class="login-footer">${e(t("Made for Alfred Kour"))} <span>${cloud()?e(t("Powered by Cloudflare")):`${e(t("Powered by GitHub"))} ${icon('github')}`}</span></div><div class="orbit orbit-one"></div><div class="orbit orbit-two"></div></section>
    <section class="login-panel"><div class="login-form-wrap"><div class="login-language">${languagePicker()}</div><span class="lock-tile">${icon('lock')}</span><span class="eyebrow">ALFRED STUDIO</span><h2>${e(t("A space of your own."))}</h2><p>${e(t("Enter your password to open your studio."))}</p>
      <form id="login-form"><label for="studio-password">${e(t("Password"))}</label><input id="studio-password" name="password" type="password" placeholder="${e(t("Your studio password"))}" required autocomplete="current-password" spellcheck="false" />
      <div id="login-error" class="form-error" role="alert">${e(t(sourceMessage(error)))}</div><button class="btn primary login-submit" type="submit">${e(t("Open studio"))} ${icon('arrow')}</button></form>
      <div class="login-note">${icon('lock')}<span>${e(t("One password. Your own private workspace."))}<br>${e(t("Close or refresh this tab to lock the studio."))}</span></div><div class="login-divider"><span>${e(t("just looking around?"))}</span></div><button class="btn demo-btn" data-action="demo">${e(t("Explore the demo"))} ${icon('arrow')}</button><small class="muted demo-caption">${e(t("Sample content. No real posts or API calls."))}</small>
    </div></section></div>`;
  // Focus immediately so deferred native autofocus cannot interrupt the language menu.
  if (focusPassword) document.querySelector('#studio-password').focus({preventScroll:true});
}

function pendingDetails() {
  const seconds = Math.max(0, Math.floor((Date.now() - pending.started) / 1000));
  const slow = seconds >= 180;
  const phase = pending.phase;
  const stage = demo ? t("Demo in progress") : ({sending:t("Sending request"),queued:cloud()?t("Starting"):t("Waiting for GitHub"),running:t("In progress")}[phase]);
  const message = demo ? t("Simulating your request. No real post will be sent.")
    : phase === 'sending' ? (cloud() ? t("Sending your request to the studio. Please keep this tab open.") : t("Sending your request to GitHub. Please keep this tab open."))
    : phase === 'running' ? (slow ? t("Still running. Some requests take longer; the result will appear here automatically.") : t("Your request has started. The result will appear here automatically."))
    : cloud() ? (slow ? t("The studio is taking longer to start. Your request is already sent; no need to submit it again.") : t("Your request is starting. Keep this tab open; it updates automatically."))
    : slow ? t("GitHub is taking longer to start. Your request is already sent; no need to submit it again.")
    : t("GitHub may take a few minutes to start. Keep this tab open; it updates automatically.");
  return {stage, message, elapsed: t('Elapsed {minutes}m {seconds}s',{minutes:number(Math.floor(seconds/60)),seconds:new Intl.NumberFormat(locale(),{minimumIntegerDigits:2}).format(seconds%60)})};
}

function pendingBanner() {
  if (!pending) return '';
  const info = pendingDetails();
  return `<aside class="pending-banner" aria-label="${e(t("Request progress"))}"><span class="spinner" aria-hidden="true"></span><div class="pending-copy" role="status" aria-live="polite" aria-atomic="true"><span class="pending-stage">${e(info.stage)}</span><strong>${e(t(pending.label))}</strong><p class="pending-message">${e(info.message)}</p></div><div class="pending-meta"><span class="pending-elapsed" role="timer" aria-live="off">${e(info.elapsed)}</span>${demo||cloud()?'':`<a href="https://github.com/${e(github.repoName())}/actions/workflows/studio.yml" target="_blank" rel="noopener noreferrer">${e(t("View on GitHub"))} ${icon('external')}</a>`}</div></aside>`;
}

function updatePending() {
  if (!pending || !signedIn) return;
  const info = pendingDetails();
  for (const name of ['stage','message','elapsed']) {
    const el = document.querySelector(`.pending-${name}`);
    if (el && el.textContent !== info[name]) el.textContent = info[name];
  }
}

function shell() {
  const page = route();
  const labels = {overview:t("Overview"),create:t("Create a post"),schedule:t("Schedule"),activity:t("Activity"),settings:t("Settings")};
  const nav = [['create','plus'],['overview','grid'],['schedule','calendar'],['activity','activity']];
  root.innerHTML = `<div class="app-layout ${mobileNav ? 'nav-open' : ''}">
    <div class="nav-scrim" data-action="close-menu" aria-hidden="true"></div><aside class="sidebar" id="studio-navigation">${brand()}<div class="workspace-card"><div class="avatar">AK</div><div><strong>Alfred Kour</strong><span><b class="facebook-mini">f</b> ${e(t("Facebook page"))}</span></div>${icon('chevron')}</div>
    <span class="nav-label">${e(t("WORKSPACE"))}</span><nav aria-label="${e(t("Main navigation"))}">${nav.map(([id,ico]) => `<a href="#${id}" class="nav-link ${id==='create'?'nav-create':''} ${page===id?'active':''}" ${page===id?'aria-current="page"':''}>${icon(ico)}${labels[id]}${id==='create'?'<span class="nav-shortcut" aria-hidden="true">+</span>':''}</a>`).join('')}</nav>
    <div class="sidebar-bottom"><div class="sidebar-note">${icon('leaf')}<strong>${e(t("A good rhythm goes a long way."))}</strong><p>${e(t("Keep your page active."))}<br>${e(t("Keep your time for you."))}</p></div><a href="#settings" class="nav-link ${page==='settings'?'active':''}">${icon('settings')}${e(t("Settings"))}</a><button class="nav-link" data-action="logout">${icon('logout')}${demo?t("Exit demo"):t("Lock studio")}</button><div class="connection-status"><i></i>${demo?t("Demo workspace"):t("Studio connected")}${cloud()?'':icon('github')}</div></div></aside>
    <div class="workspace"><header class="topbar"><div class="breadcrumb"><button class="icon-btn mobile-menu" data-action="menu" aria-label="${e(t("Toggle navigation"))}" aria-controls="studio-navigation" aria-expanded="${mobileNav}">${icon('menu')}</button><span>${e(t("Workspace"))}</span>${icon('chevron')}<strong>${labels[page]}</strong></div><div class="topbar-end">${languagePicker()}<span class="timezone">${icon('globe')} Asia/Jerusalem</span><span class="session-pill">${icon(demo?'info':'lock')}${demo?t("Demo mode"):t("Private studio")}</span><div class="small-avatar">AK</div></div></header>
    ${demo?`<div class="demo-banner"><span><strong>${e(t("A look around your future studio."))}</strong> ${e(t("You’re using sample content."))}</span><button data-action="logout">${e(t("Open your studio"))} `+icon('arrow')+'</button></div>':''}
    <main id="main-content">${pendingBanner()}
    ${{overview:overview,create:composer,schedule:schedulePage,activity:activityPage,settings:settingsPage}[page]()}</main>
    <footer class="workspace-footer"><span>Alfred Studio <span class="footer-dot">·</span> ${e(t("A little more consistent."))}</span><span>${icon('clock')} ${e(t("Times shown in Israel time unless specified"))}</span></footer></div></div>`;
}

function heading(kicker,title,description,action='') {
  return `<div class="page-heading"><div><span class="eyebrow">${kicker}</span><h1>${title}</h1><p>${description}</p></div>${action}</div>`;
}

function instagramTotalsCard() {
  const totals = instagramTotals();
  if (!instagramReady() || !totals.posts) return '';
  return `<p class="instagram-note instagram-totals" id="instagram-totals">${icon('info')} <span><strong>${e(t("Instagram, last 30 days"))}</strong> ${e(t("Likes"))}: ${statNumber(totals.likes)} · ${e(t("Comments"))}: ${statNumber(totals.comments)} · ${e(t("Reach"))}: ${statNumber(totals.reach)}</span></p>`;
}

function overview() {
  const drafts = state.drafts.filter(d => ['draft','failed'].includes(d.status));
  const published = state.drafts.filter(d => d.status === 'published');
  const scheduled = state.schedules.filter(s => s.enabled);
  const today = new Intl.DateTimeFormat(locale(),{weekday:'long',month:'long',day:'numeric',timeZone:'Asia/Jerusalem'}).format(new Date());
  return `${heading(e(today.toUpperCase()),t("Your content, on autopilot."),t("A clear head. A full content calendar. A little time back."),`<button class="btn primary" data-action="new">${icon('plus')} ${e(t("Create a post"))}</button>`)}
    <section class="stats-grid" aria-label="${e(t("Workspace totals"))}">${[[published.length,t("Posts published"),'send',t("Your ideas, out in the world")],[drafts.length,t("Drafts to review"),'edit',t("A fresh perspective is waiting")],[scheduled.length,t("Active schedules"),'calendar',t("A rhythm that works for you")]].map(([n,label,ico,note])=>`<div class="stat-card"><div><span class="stat-label">${label}</span><strong>${new Intl.NumberFormat(locale(),{minimumIntegerDigits:2}).format(n)}</strong><small>${note}</small></div><span class="stat-icon">${icon(ico)}</span></div>`).join('')}</section>
    ${instagramTotalsCard()}${weeklyCalendar(true)}
    <div class="overview-grid">
    <section class="panel next-panel"><div class="section-title"><h2>${e(t("Coming up next"))}</h2><a href="#schedule" class="text-link">${e(t("View all"))} ${icon('arrow')}</a></div>${upcomingRows()}<div class="cadence-note">${icon('clock')} ${e(t("Checks are requested every 30 minutes. Delayed posts can catch up within 24 hours."))}</div></section>
    ${recentPosts()}
    <section class="panel drafts-panel"><div class="section-title"><div><h2>${e(t("On your desk"))} <span class="count-chip">${drafts.length}</span></h2><p>${e(t("A few words away from ready."))}</p></div><a class="text-link" href="#create">${e(t("Open drafts"))} ${icon('arrow')}</a></div>${drafts.length?drafts.slice(0,3).map(d=>draftRow(d)).join(''):empty('edit',t("Room for your next idea"),t("Create a photo, video, or question post to get started."))}</section></div>`;
}

function recentPosts() {
  const recent = state.drafts.filter(d=>['published','failed','uncertain','processing'].includes(d.status)).sort((a,b)=>new Date(b.published_at||b.created_at)-new Date(a.published_at||a.created_at)).slice(0,3);
  if (!recent.length) return '';
  return `<section class="panel recent-panel"><div class="section-title"><h2>${e(t("Recent posts"))}</h2><a href="#activity" class="text-link">${e(t("View all"))} ${icon('arrow')}</a></div>${recent.map(d=>`<div class="recent-post" data-post-id="${e(d.id)}">${typeIcon(d.type)}<div class="recent-post-main"><strong dir="auto">${e(d.source.name)}</strong><span>${e(typeNames[d.type])} <b>·</b> ${e(formatDate(d.published_at||d.created_at))}</span>${networkBadges(d)||badge(d.status,d)}${instagramResult(d)}<div class="recent-links">${facebookLink(d)}${instagramLink(d)}</div></div></div>`).join('')}</section>`;
}

function upcomingRows() {
  const items = [
    ...state.schedules.filter(s=>s.enabled).map(s=>{
      const run=scheduleRun(s,state.drafts);
      const pendingRun=run&&['waiting','overdue','missed'].includes(run.status);
      return {name:s.name,type:s.type,label:typeLabel(s.type,s.post_type_id),date:pendingRun?run.date:nextOccurrence(s),mode:s.mode,targets:postTargets(s),status:pendingRun?run.status:null};
    }),
    ...state.drafts.filter(d=>d.status==='scheduled').map(d=>({name:d.source.name,type:d.type,label:typeLabel(d.type,d.post_type_id),date:new Date(d.scheduled_at),mode:'publish',targets:postTargets(d)})),
  ].filter(x=>x.date).sort((a,b)=>a.date-b.date).slice(0,3);
  return items.length ? items.map(item=>`<div class="upcoming-row">${typeIcon(item.type)}<div><strong dir="auto">${e(item.name)}</strong><span><span class="post-type-name" dir="auto">${e(item.label)}</span> <b>·</b> ${e(formatDate(item.date))} <b>·</b> ${item.status?e({waiting:t("Waiting for worker"),overdue:t("Overdue · waiting for worker"),missed:t("Missed · needs attention")}[item.status]):item.mode==='draft'?t("Prepare draft"):t("Auto-publish")}</span></div>${targetIcons(instagramReady()?item.targets:['facebook'])}${icon('chevron')}</div>`).join('') : empty('calendar',t("Find your rhythm"),t("Add a recurring schedule or choose a time for a finished draft."));
}

function draftRow(draft) {
  return `<button class="draft-row" data-action="open-draft" data-id="${e(draft.id)}">${typeIcon(draft.type)}<div class="draft-row-main"><strong dir="auto">${e(draft.source.name)}</strong><span>${e(typeNames[draft.type])} <b>·</b> ${e(formatDate(draft.created_at))}</span></div>${targetIcons(instagramReady()?postTargets(draft):['facebook'])}${badge(draft.status,draft)}<span class="draft-open">${e(t("Review"))} ${icon('arrow')}</span></button>`;
}

function empty(ico,title,description) { return `<div class="empty-state">${icon(ico)}<strong>${title}</strong><p>${description}</p></div>`; }

function captionStylePicker() {
  return `<div class="caption-style-picker"><label for="caption-style">${e(t("Caption style"))}</label>
    <select id="caption-style" aria-describedby="caption-style-hint caption-style-scope" ${blocked()}>${Object.entries(captionStyles).map(([value,style])=>`<option value="${value}" ${selectedCaptionStyle===value?'selected':''}>${e(t(style.label))}</option>`).join('')}</select>
    <p id="caption-style-hint" class="field-hint" role="status">${e(t(captionStyles[selectedCaptionStyle].description))}</p>
    <p id="caption-style-scope" class="field-hint">${e(t(sourceMode==='library'&&selectedType==='question'?"Styles the next introduction. The question and answers stay unchanged.":"Applies to the next caption you generate."))}</p></div>`;
}

// Create a post: the chosen post type (the first one if it was deleted) and its source.
function composerType() {
  const current=postTypeOf(selectedType,selectedPostTypeId);
  if(current||sourceMode!=='library') return current;
  const first=mediaPostTypes()[0]??null;
  if(first){selectedType=first.format;selectedPostTypeId=first.id;}
  return first;
}
const composerSource = type => selectedSources[type?.id??selectedType] ?? type?.source_id ?? null;
const newsTypes = () => postTypeList(state).filter(type=>type.format==='news');
const newsType = () => postTypeOf('news',selectedNewsTypeId);
function sourcePanel() {
  const selection = selectedUpload;
  const current = composerType();
  return `<div class="panel source-panel"><div class="step-title"><span>01</span><h2>${e(t("Choose your source"))}</h2></div>
    <div class="source-picker" role="group" aria-label="${e(t("Post source"))}">${[['library',t("Existing resources")],['upload',t("Upload image or video")],['news',t("News Post")]].map(([mode,label])=>`<button type="button" data-action="source-mode" data-mode="${mode}" aria-pressed="${sourceMode===mode}" class="${sourceMode===mode?'selected':''}" ${blocked()}>${label}</button>`).join('')}</div>
    ${sourceMode==='news'?`<div class="news-intro"><span class="type-icon news">${icon('news')}</span><h3>${e(t("Find a story worth sharing"))}</h3><p>${e(t("Search recent news from Israel and around the world. Alfred picks an interesting story and prepares a caption with the original article or video preview."))}</p><div class="news-topics">${['Road safety & accidents','Rules & regulations','New cars & technology','Transport & mobility'].map(topic=>`<span>${e(t(topic))}</span>`).join('')}</div></div>${newsTypes().length>1?`<div class="news-post-type"><label for="news-post-type">${e(t("Post type"))}</label><select id="news-post-type" ${blocked()}>${newsTypes().map(item=>`<option value="${e(item.id)}" ${item.id===newsType()?.id?'selected':''}>${e(postTypeLabel(item))}</option>`).join('')}</select></div>`:''}<button class="text-link" data-action="edit-news-prompts" ${blocked()}>${icon('edit')} ${e(t("Edit news prompts"))}</button>${captionStylePicker()}<button class="btn primary generate-btn" data-action="generate" ${blocked()}>${icon('spark')} ${e(t("Find news & prepare post"))}</button><p class="field-hint">${e(t("Searches the past week. Review the story, source date, and caption before publishing."))}</p>`:
    sourceMode==='library'?`<div class="format-picker post-type-choice" role="group" aria-label="${e(t("Post type"))}">${mediaPostTypes().map(item=>{const on=item.id===current?.id;return `<button class="format-option ${on?'selected':''}" data-action="type" data-type="${e(item.format)}" data-id="${e(item.id)}" aria-pressed="${on}" ${blocked()}>${icon(item.format)}<span dir="auto">${e(postTypeLabel(item))}</span>${on?'<span class="selected-dot"></span>':''}</button>`;}).join('')}</div><p class="field-hint">${{image:t("A photo from your Drive folder, with a fresh Hebrew caption."),video:t("A video from your Drive folder, with a caption to match."),question:t("A question and its image from Google Forms, with the original answers.")}[selectedType]}</p><div class="post-source-picker"><label for="post-source">${e(t("Source"))}</label><select id="post-source" ${blocked()}>${sourceOptions(selectedType,composerSource(current))}</select></div>${captionStylePicker()}<button class="btn primary generate-btn" data-action="generate" ${blocked()}>${icon('spark')} ${e(t({image:'Generate photo draft',video:'Generate video draft',question:'Generate question draft'}[selectedType]))}</button>`:
    `<form id="upload-form"><div class="upload-dropzone"><label for="media-upload">${e(t("Choose an image or video"))}</label><input id="media-upload" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,.mov" ${blocked()} />
    <div class="camera-options"><p class="camera-divider">${e(t("Or use your camera"))}</p><div class="camera-actions"><button type="button" class="btn secondary" data-action="capture-photo" aria-controls="camera-photo" ${blocked()}>${icon('camera')}${e(t("Take photo"))}</button><button type="button" class="btn secondary" data-action="capture-video" aria-controls="camera-video" ${blocked()}>${icon('video')}${e(t("Record video"))}</button></div><input id="camera-photo" type="file" accept="image/*" capture="environment" aria-label="${e(t("Take photo"))}" hidden ${blocked()} /><input id="camera-video" type="file" accept="video/*" capture="environment" aria-label="${e(t("Record video"))}" hidden ${blocked()} /></div>
    <p class="field-hint">${e(t("Or drop a file here. JPG, PNG, WebP up to 10 MB; MP4 or MOV up to 50 MB."))}</p></div>
    ${selection?`<div class="upload-selection">${selection.details.type==='image'?`<img src="${e(selection.url)}" alt="${e(t("Selected upload preview"))}" />`:`<video src="${e(selection.url)}" controls playsinline preload="metadata" aria-label="${e(t("Selected upload preview"))}"></video>`}<div><strong>${e(selection.file.name)}</strong><span>${selection.file.size<1024*1024?`${Math.ceil(selection.file.size/1024)} KB`:`${(selection.file.size/1024/1024).toFixed(1)} MB`} · ${e(typeNames[selection.details.type])}</span><button type="button" class="text-link" data-action="remove-upload" ${blocked()}>${e(t("Remove file"))}</button></div></div>`:''}
    <label for="upload-description">${e(t("Describe your image or video"))}</label><textarea id="upload-description" dir="auto" maxlength="2000" rows="3" required placeholder="${e(t("For example: Practicing parallel parking with a beginner."))}" ${blocked()}>${e(uploadDescription)}</textarea><p class="field-hint">${e(t("A few words are enough. Your description and saved writing instructions guide the caption."))}</p>
    ${captionStylePicker()}
    <div id="upload-error" class="form-error" role="alert">${e(uploadError)}</div>
    ${uploading&&!uploading.replace?`<div id="upload-progress" role="status">${e(t('Saving your upload… {progress}%',{progress:number(uploading.progress)}))}</div><button type="button" class="text-link" data-action="cancel-upload">${e(t("Cancel upload"))}</button>`:''}
    <button class="btn primary generate-btn" type="submit" ${blocked()||(!selection||!uploadDescription.trim()?'disabled':'')}>${icon('spark')} ${e(t("Generate caption"))}</button></form>`}
    <div class="micro-note">${e(t("Creates a preview. You decide when to publish."))}</div></div>`;
}

function composer() {
  const draft = currentDraft();
  editorSnapshot = draft ? {id: draft.id, revision: editRevisions.get(draft.id) ?? draft.revision, text: draftText(draft)} : null;
  const canEdit = editable(draft);
  return `${heading(t("CREATE & PREVIEW"),t("Good ideas, ready to share."),t("Pick a format, make it yours, and see exactly what goes out."))}
    <div class="composer-layout"><section class="composer-controls">${sourcePanel()}
    <div class="panel caption-panel"><div class="step-title"><span>02</span><h2>${e(t("Make it yours"))}</h2>${draft?badge(draft.status,draft):''}</div>
    ${draft?`<div class="source-label">${icon(draft.type)}<span>${e(draft.source.name)}</span>${sourceUrl(draft.source.url)?`<a href="${e(sourceUrl(draft.source.url))}" target="_blank" rel="noopener noreferrer" aria-label="${e(t("Open original media"))}">${icon('external')}</a>`:''}</div>${canEdit&&draft.type!=='news'?replaceMediaControl():''}<label for="caption">${e(t("Post caption"))} <span>${e(t("Hebrew supported"))}</span></label><textarea id="caption" dir="auto" maxlength="12000" ${canEdit&&!pending&&!uploading?'':'readonly'}>${e(draftText(draft))}</textarea><div class="caption-meta"><span id="caption-count" class="${captionCount(draft,draftText(draft)).over?'over':''}">${e(captionCount(draft,draftText(draft)).text)}</span><span id="edit-state">${edits.has(draft.id)||targetEdits.has(draft.id)||igEdits.has(draft.id)?t("Unsaved changes"):t("Saved draft")}</span></div>
    ${canEdit?`<p id="instagram-limit" class="form-error" role="status">${captionCount(draft,draftText(draft)).over?e(t(tooLongForInstagram)):''}</p>`:''}
    ${instagramCaptionEditor(draft,canEdit)}
    ${canEdit&&instagramReady()?networkChoices({targets:draftTargets(draft),name:'draft-targets',idPrefix:'target',disabled:Boolean(pending||uploading),news:draft.type==='news'}):''}
    ${networkBadges(draft)}${instagramResult(draft)}
    ${draft.caption_style&&draft.caption_style!=='default'&&Object.hasOwn(captionStyles,draft.caption_style)?`<p class="field-hint draft-style">${e(t('Generated style: {style}',{style:t(captionStyles[draft.caption_style].label)}))}</p>`:''}
    ${draft.type==='news'?newsSource(draft):''}
    ${draft.error?`<div class="form-error">${e(t(sourceMessage(draft.error)))}</div>`:''}${draft.status==='scheduled'?`<div class="inline-note">${icon('calendar')} ${e(t('Scheduled for {date}',{date:formatDate(draft.scheduled_at)}))}</div>`:''}
    ${canEdit?`<div class="editor-actions"><button class="text-link" data-action="revert-edits" ${blocked()}>${e(t("Revert edits"))}</button><button class="btn secondary" data-action="save-draft" ${blocked()}>${icon('check')} ${e(t("Save draft"))}</button><button class="icon-btn danger" data-action="delete-draft" aria-label="${e(t("Delete draft"))}" ${blocked()}>${icon('trash')}</button></div>`:''}`:empty('edit',t("A fresh draft starts here"),t("Generate a post or open a saved draft to edit the caption."))}</div>
    ${draft&&canEdit?`<div class="publish-actions"><button class="btn secondary" data-action="schedule-draft" ${blocked()}>${icon('calendar')} ${draft.status==='scheduled'?t("Change time"):t("Schedule post")}</button><button class="btn primary" data-action="publish" ${blocked()}>${icon('send')} ${e(t("Publish now"))}</button></div>${draft.status==='scheduled'?`<button class="text-link cancel-schedule" data-action="cancel-draft" ${blocked()}>${e(t("Move back to drafts"))}</button>`:''}`:''}</section>
    <section class="preview-column"><div class="preview-heading"><span class="eyebrow">${e(t("LIVE PREVIEW"))}</span><span>${(draft?draftTargets(draft):['facebook']).map(network=>`${networkIcon(network)} ${networkNames[network]}`).join(' ')}</span></div>${(draft?draftTargets(draft):['facebook']).includes('facebook')?`<article class="facebook-card"><div class="facebook-header"><div class="avatar">AK</div><div><strong>מורה נהיגה - אלפרד קור</strong><span>${demo?t("Demo preview"):t("Post preview")} · ${icon('globe')}</span></div><span class="facebook-more">···</span></div><div id="preview-caption" class="preview-caption" dir="auto">${draft?e(draftText(draft)):t("Your next post starts with an idea.\nGenerate a draft to see it here.")}</div>${mediaPreview(draft)}<div class="facebook-reactions"><span>♡</span><span>${e(t("Like"))}</span><span>${e(t("Comment"))}</span><span>${e(t("Share"))}</span></div></article>`:''}${draft&&draftTargets(draft).includes('instagram')?instagramCard(draft):''}<p class="preview-note">${icon('info')} ${e(t("A close preview of your post. Facebook may display media and line breaks differently."))}</p><div class="result-links">${draft?.facebook_url?`<a class="btn secondary" href="${e(sourceUrl(draft.facebook_url))}" target="_blank" rel="noopener noreferrer">${e(t("View on Facebook"))} ${icon('external')}</a>`:''}${draft?instagramLink(draft,'btn secondary'):''}</div></section></div>`;
}

function instagramCaptionEditor(draft, canEdit) {
  if(!instagramReady()||draft.type==='news'||draftTargets(draft).length!==2) return '';
  const text=instagramText(draft);
  if(text===null) return canEdit?`<button type="button" class="text-link" data-action="ig-separate" ${blocked()}>${networkIcon('instagram')} ${e(t("Write a separate Instagram caption"))}</button>`:'';
  const over=text.length>INSTAGRAM_CAPTION_LIMIT;
  return `<label for="instagram-text">${e(t("Instagram caption"))}</label><textarea id="instagram-text" dir="auto" maxlength="12000" ${canEdit&&!pending&&!uploading?'':'readonly'}>${e(text)}</textarea><div class="caption-meta"><span id="instagram-text-count" class="${over?'over':''}">${e(t('{count} / {limit} characters',{count:number(text.length),limit:number(INSTAGRAM_CAPTION_LIMIT)}))}</span>${canEdit?`<button type="button" class="text-link" data-action="ig-shared" ${blocked()}>${e(t("Use the shared caption"))}</button>`:''}</div><p id="instagram-limit-separate" class="form-error" role="status">${over?e(t(tooLongForInstagram)):''}</p>`;
}

function replaceMediaControl() {
  const job=uploading?.replace?uploading:null;
  return `<div class="replace-media"><input id="replace-media" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,.mov" aria-label="${e(t("Replace photo or video"))}" hidden ${blocked()} />
    <button type="button" class="btn secondary" data-action="replace-media" aria-controls="replace-media" ${blocked()}>${icon('image')} ${e(t("Replace photo or video"))}</button>
    ${job?`<div id="upload-progress" role="status">${e(t('Saving your upload… {progress}%',{progress:number(job.progress)}))}</div><button type="button" class="text-link" data-action="cancel-upload">${e(t("Cancel upload"))}</button>`:`<p class="field-hint">${e(t("JPG, PNG, WebP up to 10 MB; MP4 or MOV up to 50 MB. Your caption stays as it is."))}</p>`}</div>`;
}

function newsSource(draft) {
  return `<div class="news-source"><strong>${e(t("News source"))}</strong><a href="${e(newsUrl(draft.source.url))}" target="_blank" rel="noopener noreferrer">${e(draft.source.publisher)} ${icon('external')}</a><span>${e(t(draft.source.region==='israel'?'Israel':'World'))} · ${e(t('Source date: {date}',{date:formatDate(draft.source.source_date)}))}</span><p>${e(t("Shares the original article or video as a link. Facebook controls its final preview."))}</p></div>`;
}

const instagramName = 'מורה נהיגה - אלפרד קור';
function instagramCaption(text) {
  const chars = [...String(text ?? '')];
  const cut = chars.length > 125;
  const shown = cut ? chars.slice(0, 125).join('').trimEnd() : chars.join('');
  return `<strong>${e(instagramName)}</strong> ${e(shown)}${cut ? `… <span class="instagram-more">${e(t("more"))}</span>` : ''}`;
}
function instagramCard(draft) {
  const reel = draft.type === 'video';
  return `<article class="instagram-card" aria-label="Instagram"><div class="instagram-header"><div class="avatar">AK</div><strong dir="auto">${e(instagramName)}</strong><span class="facebook-more">···</span></div><div class="instagram-media${reel ? ' reel' : ''}">${mediaPreview(draft)}</div><div class="instagram-actions"><span>♡</span><span>${icon('message')}</span><span>${icon('send')}</span></div><div id="instagram-caption" class="instagram-caption" dir="auto">${instagramCaption(instagramFinalText(draft))}</div><p class="instagram-limit-hint">${e(t("Instagram captions can have up to 2,200 characters."))}</p></article>`;
}

// Saved draft images live outside the state; fetch each one once, then fill in every <img> waiting for it.
const previewUrls = new Map();
function savedPreview(draft) {
  if (demo || !draft.has_preview || typeof draft.id !== 'string') return '';
  if (previewUrls.has(draft.id)) return previewUrls.get(draft.id);
  if (!previewUrls.has(draft.id)) {
    previewUrls.set(draft.id, '');
    github.loadPreview(draft.id).then(url => {
      if (!url) { previewUrls.delete(draft.id); return; }
      previewUrls.set(draft.id, url);
      document.querySelectorAll('img[data-preview-id]').forEach(img => { if (img.dataset.previewId === draft.id) img.src = url; });
    });
  }
  return '';
}
function draftImage(draft, extra = '') {
  const inline = draft.preview;
  if (inline && (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(inline) || demo && inline === './road.svg'))
    return `<img class="post-image" src="${e(inline)}" alt="${e(draft.source.name)}" />`;
  if (demo || !draft.has_preview) return '';
  const url = savedPreview(draft);
  return `<img class="post-image" data-preview-id="${e(draft.id)}"${url ? ` src="${e(url)}"` : ''} alt="${e(draft.source.name)}" />`;
}

function mediaPreview(draft) {
  if (!draft) return `<div class="media-placeholder">${icon('image')}<span>${e(t("Your media will appear here"))}</span></div>`;
  if (draft.type==='news') {
    const image=draftImage(draft);
    return `<a class="news-link-preview" href="${e(newsUrl(draft.source.url))}" target="_blank" rel="noopener noreferrer">${image?`<div class="news-preview-image">${image}${draft.source.media_kind==='video'?`<span class="news-video-play">${icon('play')}</span>`:''}</div>`:''}<div class="news-link-copy"><span>${e(draft.source.publisher)}</span><strong dir="auto">${e(draft.source.name)}</strong><small>${e(t(draft.source.media_kind==='video'?'Watch original video':'Read original article'))} ${icon('external')}</small></div></a>`;
  }
  if (draft.type==='video') return `<div class="video-preview"><div class="video-pattern"></div><span class="video-play">${icon('play')}</span><strong dir="auto">${e(draft.source.name)}</strong><span>${draft.source.upload_id?t("Your uploaded video"):demo?t("Sample video preview"):t("Your selected Drive video")}</span>${draft.source.upload_id||sourceUrl(draft.source.url)?`<button class="btn" data-action="watch-video" data-id="${e(draft.id)}">${e(t("Watch selected video"))} ${icon('external')}</button>`:''}</div>`;
  if (demo && draft.source.upload_id && uploadedMedia.has(draft.source.upload_id)) return `<img class="post-image" src="${e(uploadedMedia.get(draft.source.upload_id))}" alt="${e(draft.source.name)}" />`;
  const image = draftImage(draft);
  if (image) return image;
  return `<div class="media-placeholder">${icon(draft.type)}<span>${draft.status==='published'?t("No saved image preview"):e(draft.source.name)}</span>${sourceUrl(draft.source.url)?`<a class="text-link" href="${e(sourceUrl(draft.source.url))}" target="_blank" rel="noopener noreferrer">${e(t("Open original"))} ${icon('external')}</a>`:''}</div>`;
}

function weeklyCalendar(onOverview = false) {
  return `<section class="panel week-panel"><div class="section-title"><div><h2>${onOverview?t("Publishing calendar"):t("Your weekly rhythm")}</h2><p>${e(t("Recurring schedules · each schedule’s local time"))}</p></div>${onOverview?`<a href="#schedule" class="text-link">${e(t("Manage schedules"))} ${icon('arrow')}</a>`:''}</div><div class="week-grid">${dayNames().map((day,i)=>`<div class="week-day"><div class="week-day-label">${day}<span>${state.schedules.filter(s=>s.enabled&&s.days.includes(i)).length||'—'}</span></div>${state.schedules.filter(s=>s.enabled&&s.days.includes(i)).map(s=>`<button class="week-event ${e(s.type)}" ${blocked()} data-action="edit-schedule" data-id="${e(s.id)}"><span>${icon(s.type)}${e(s.time)}</span><strong dir="auto">${e(s.name)}</strong><small><span class="post-type-name" dir="auto">${e(typeLabel(s.type,s.post_type_id))}</span> · ${s.mode==='draft'?t("Draft"):t("Publish")} ${targetIcons(postTargets(s))}</small></button>`).join('')}</div>`).join('')}</div></section>`;
}

function schedulePage() {
  const queued = state.drafts.filter(d=>d.status==='scheduled');
  return `${heading(t("YOUR PUBLISHING RHYTHM"),t("A little planning. A lot of freedom."),t("Set it up once. Keep showing up for your audience."),`<button class="btn primary" data-action="new-schedule" ${blocked()}>${icon('plus')} ${e(t("Add a schedule"))}</button>`)}
    <div class="schedule-info">${icon('clock')}<div><strong>${e(t("Delayed posts stay on the schedule."))}</strong><span>${e(cloud()?t("Checks run every 30 minutes. The latest recurring post catches up within 24 hours; older missed runs need your attention."):t("Checks are requested every 30 minutes, but GitHub can start them late. The latest recurring post catches up within 24 hours; older missed runs need your attention."))}</span><span>${state.scheduler?.last_finished_at?e(t('Last completed check: {date}',{date:formatDate(state.scheduler.last_finished_at)})):t("No completed schedule check recorded yet.")}</span></div><button class="btn secondary run-due-trigger" data-action="run-due" ${blocked()}>${icon('send')} ${e(t("Run due tasks now"))}</button></div>
    ${weeklyCalendar()}
    <section class="schedules-list"><div class="section-title"><h2>${e(t("Recurring schedules"))} <span class="count-chip">${state.schedules.length}</span></h2></div>${state.schedules.length?state.schedules.map(scheduleCard).join(''):empty('calendar',t("Make room for consistency"),t("Add your first schedule. You can prepare drafts or publish automatically."))}</section>
    ${queued.length?`<section class="panel"><div class="section-title"><h2>${e(t("One-time posts"))}</h2><span class="muted">${e(t("Ready for their moment"))}</span></div>${queued.sort((a,b)=>new Date(a.scheduled_at)-new Date(b.scheduled_at)).map(d=>`<div class="one-time-row">${draftRow(d)}<span class="muted">${e(formatDate(d.scheduled_at))}</span></div>`).join('')}</section>`:''}`;
}

function scheduleCard(s) {
  const run=scheduleRun(s,state.drafts);
  const message=run?.error || ({waiting:t("Waiting for the next worker check."),overdue:t("The worker is delayed. This run can still catch up within 24 hours."),missed:t("This run needs review. Open Needs attention in Activity to prepare a missed draft.")}[run?.status] || t("Latest run"));
  return `<article class="schedule-card ${s.enabled?'':'paused-card'}">${typeIcon(s.type)}<div class="schedule-card-main"><div><h3 dir="auto">${e(s.name)}</h3>${targetIcons(postTargets(s))}<span class="badge ${s.enabled?'active':'paused'}"><i></i>${s.enabled?t("Active"):t("Paused")}</span></div><p><span class="post-type-name" dir="auto">${e(typeLabel(s.type,s.post_type_id))}</span> <b>·</b> ${e(s.days.map(d=>dayNames()[d]).join(', '))} <b>·</b> ${e(s.time)} <b>·</b> ${e(s.timezone)} <b>·</b> ${s.mode==='draft'?t("Prepare a draft"):t("Publish automatically")}${postTargets(s).includes('instagram')?` <b>·</b> ${postTargets(s).map(n=>networkNames[n]).join(' + ')}`:''}${s.instructions?` <b>·</b> <span class="schedule-instructions-marker" title="${e(s.instructions)}">${e(t("Extra instructions"))}</span>`:''}</p>${run?`<div class="schedule-run">${badge(run.status)}<span>${e(formatDate(run.date))} · ${e(message)}</span></div>`:''}</div><div class="schedule-card-actions"><button class="icon-btn" data-action="edit-schedule" data-id="${e(s.id)}" aria-label="${e(t('Edit {name}',{name:s.name}))}" ${blocked()}>${icon('edit')}</button><button class="switch ${s.enabled?'on':''}" role="switch" aria-checked="${s.enabled}" aria-label="${e(t('Enable {name}',{name:s.name}))}" data-action="toggle-schedule" data-id="${e(s.id)}" ${blocked()}><span></span></button></div></article>`;
}

function operationName(action) {
  const names = {generate:'Generate caption',generate_upload:'Generate caption',publish:'Publish now',
    save_draft:'Save draft',delete_draft:'Delete draft',schedule_draft:'Schedule post',cancel_draft:'Move back to drafts',
    save_schedule:'Save schedule',toggle_schedule:'Schedule',delete_schedule:'Delete schedule',
    save_prompt:'Save prompt',save_post_type:'Save post type',delete_post_type:'Delete post type',save_source:'Save source',delete_source:'Delete source',refresh_models:'Refresh models',save_model:'Save model',check_connection:'Test connection',test_openai:'Test OpenAI server',refresh:'Refresh status',refresh_stats:'Refresh stats',run_due:'Run due tasks',recover_missed:'Prepare missed draft'};
  return t(names[action] || action.replaceAll('_',' '));
}

function activityPage() {
  const all = activityItems(state);
  const filtered = filterActivity(all,activityFilter);
  const failedOps = state.operations.filter(op=>op.status==='failed'&&op.action!=='missed_schedule');
  return `${heading(t("THE BIGGER PICTURE"),t("Every post has a story."),t("See what’s published, what’s on its way, and what needs a little attention."),`<button class="btn secondary" data-action="refresh" ${blocked()}>${icon('refresh')} ${e(t("Refresh status"))}</button>${instagramReady()?`<button class="btn secondary" data-action="refresh-stats" ${blocked()}>${icon('refresh')} ${e(t("Refresh stats"))}</button>`:''}`)}
    <div class="filter-bar activity-filters" role="group" aria-label="${e(t("Filter activity"))}">${[['all',t("All activity")],['published',t("Published")],['scheduled',t("Scheduled")],['attention',t("Needs attention")]].map(([value,label])=>`<button data-action="filter" data-filter="${value}" aria-pressed="${activityFilter===value}" class="${activityFilter===value?'selected':''}">${label} <span>${filterActivity(all,value).length}</span></button>`).join('')}</div>
    ${activityFilter==='attention'?`<p class="activity-help">${e(t("Overdue tasks, missed runs, and posts needing review stay here until handled. Upcoming posts appear under Scheduled."))}</p>`:''}
    <section class="activity-feed">${filtered.length?filtered.map(activityCard).join(''):empty('activity',activityFilter==='published'?t("No published posts yet"):t("Nothing here right now"),activityFilter==='published'?t("Posts published through Alfred Studio appear here with their saved content."):t("Your posts and scheduled tasks will appear here."))}</section>
    ${['all','attention'].includes(activityFilter)&&failedOps.length?`<section class="panel operation-panel"><div class="section-title"><h2>${e(t("Recent workflow issues"))}</h2>${demo||cloud()?'':`<a class="text-link" href="https://github.com/${e(github.repoName())}/actions" target="_blank" rel="noopener noreferrer">${e(t("Open GitHub Actions"))} ${icon('external')}</a>`}</div>${failedOps.map(op=>`<div class="operation-row"><span class="error-dot"></span><div><strong>${e(operationName(op.action))}</strong><p>${e(t(sourceMessage(op.error)))}</p></div><span class="muted">${e(formatDate(op.created_at))}</span></div>`).join('')}</section>`:''}`;
}

function activityCard(item) {
  if(item.kind==='post') {
    const d=item.draft;
    return `<article class="panel activity-post" data-post-id="${e(d.id)}"><header class="activity-post-header">${typeIcon(d.type)}<div class="activity-main"><strong dir="auto">${e(d.source.name)}</strong><span>${e(typeNames[d.type])} · ${e(formatDate(item.date))}</span></div>${badge(item.status,d)}</header>${d.error?`<p class="activity-error">${e(t(sourceMessage(d.error)))}</p>`:''}${networkBadges(d)}${instagramResult(d)}${instagramStats(d)}<div class="activity-post-content"><div class="activity-media">${mediaPreview(d)}</div><p class="activity-caption" dir="auto">${e(d.text)}</p></div><footer class="activity-post-actions"><button class="text-link" data-action="open-draft" data-id="${e(d.id)}">${icon(editable(d)?'edit':'chevron')} ${editable(d)?t("Review post"):t("Open full post")}</button>${sourceUrl(d.facebook_url)?`<a class="text-link" href="${e(sourceUrl(d.facebook_url))}" target="_blank" rel="noopener noreferrer">${e(t("View on Facebook"))} ${icon('external')}</a>`:''}${instagramLink(d)}</footer></article>`;
  }
  const exists=state.schedules.some(s=>s.id===item.scheduleId);
  const message={scheduled:item.mode==='draft'?t("Will prepare a draft for review."):t("Will publish when its time arrives."),waiting:t("Ready for the next worker check."),overdue:t("Waiting for the worker. You can run due tasks now."),missed:t("This run is saved for recovery. Prepare a draft, review it, and publish when ready."),failed:item.error||t("The draft could not be prepared. Try preparing it again after fixing the issue.")}[item.status];
  return `<article class="panel activity-task"><header class="activity-post-header">${typeIcon(item.type)}<div class="activity-main"><strong dir="auto">${e(item.name)}</strong><span>${e(typeNames[item.type])} · ${e(formatDate(item.date))}</span></div>${badge(item.status)}</header><p class="activity-help">${e(message)}</p><div class="activity-post-actions">${['missed','failed'].includes(item.status)?`<button class="btn secondary" data-action="recover-missed" data-id="${e(item.missedId||'')}" data-schedule-id="${e(item.scheduleId)}" data-slot="${e(item.slot)}" ${blocked()}>${icon('edit')} ${e(t("Prepare missed draft"))}</button>`:['waiting','overdue'].includes(item.status)?`<button class="btn secondary" data-action="run-due" ${blocked()}>${icon('send')} ${e(t("Run due tasks now"))}</button>`:''}${exists?`<button class="text-link" data-action="edit-schedule" data-id="${e(item.scheduleId)}" ${blocked()}>${e(t("Edit schedule"))} ${icon('chevron')}</button>`:''}</div></article>`;
}

function settingsPage() {
  const prompts = settingsView === 'prompts';
  return `${heading(t("MAKE YOURSELF AT HOME"), prompts?t("Your voice, in every post."):t("The keys to your studio."), prompts?t("Shape the tone, language, and style of each kind of post."):t("Update your connections in one place. Saved keys stay private."))}
    <div class="filter-bar settings-views" role="group" aria-label="${e(t("Settings sections"))}">${[['connections',t("Connections")],['prompts',t("AI prompts")],['model',t("AI model")],...(cloud()?[]:[['telegram',t("Telegram bot")]])].map(([view,label])=>`<button data-action="settings-view" data-view="${view}" aria-pressed="${settingsView===view}" class="${settingsView===view?'selected':''}" ${blocked()}>${label}</button>`).join('')}</div>
    ${prompts?promptsPage():settingsView==='model'?modelPage():settingsView==='telegram'?telegramPage():connectionsPage()}`;
}

// Settings → AI prompts: the owner's post types. Each has a name, a fixed format,
// its own caption prompt and (except news) a Drive source. The news selection
// prompt stays one shared news setting, shown as a stage of news post types.
const formatPromptLabels = {image:'Photo prompt',video:'Video prompt',question:'Question prompt',news:'News prompt'};
// The four made from the old setup show translated names until the owner renames them.
const builtIn = type => type.id===`type-${type.format}` && BUILT_IN.some(([format,name])=>format===type.format&&name===type.name);
const postTypeLabel = type => builtIn(type) ? t(type.name) : type.name;
// A schedule's or draft's post type (old ones without post_type_id: the first of their format).
const postTypeOf = (format, id) => resolvePostType(postTypeList(state), format, id ?? null);
const typeLabel = (format, id) => { const type=postTypeOf(format,id); return type ? postTypeLabel(type) : typeNames[format]; };
// The post types schedules and the composer offer (news has its own composer tab; schedules make no news).
const mediaPostTypes = () => postTypeList(state).filter(type=>['image','video','question'].includes(type.format));
const postTypeInUse = schedules => t('This post type is used by: {names}. Change or delete those schedules first.',{names:schedules.map(s=>s.name).join(', ')});
const nameTaken = (name, id) => postTypeList(state).some(type=>type.id!==id&&String(type.name).toLowerCase()===name.toLowerCase());
function selectedPostType() {
  const types=postTypeList(state);
  return types.find(type=>type.id===promptType) ?? types[0] ?? null;
}
const promptKey = type => type?.format==='news'&&newsStage==='news_selection' ? 'news_selection' : type?.id;
function promptsPage() {
  const types=postTypeList(state);
  const type=selectedPostType();
  const key=promptKey(type);
  const selection=key==='news_selection';
  const edit=type?promptEdits.get(key):null;
  const format=type?.format;
  const fallback=selection?defaultPrompts.news_selection:defaultPrompts[format];
  const text=!type?'':edit?.text??(selection?state.prompts?.news_selection??fallback:type.prompt||fallback);
  const sourceId=edit?.source_id??resolveSource(sourceList(state).filter(s=>s.kind===format),format,type?.source_id??null)?.id??null;
  const igCaption=edit?.instagram_caption??type?.instagram_caption??null;
  promptSnapshot=type?{key,postType:type,text,name:edit?.name??type.name,source_id:sourceId,
    targets:edit?.targets??type.targets??null,instagram_caption:igCaption,
    revision:edit?.revision??(selection?state.prompt_revisions?.news_selection??0:type.revision??0)}:null;
  const edited=item=>promptEdits.has(item.id)||(item.format==='news'&&promptEdits.has('news_selection'));
  const picker=`<div class="post-types-head"><h3>${e(t("Post types"))}</h3><button type="button" class="btn secondary" data-action="new-post-type" ${blocked()}>${icon('plus')} ${e(t("Add a post type"))}</button></div>
    <div class="format-picker post-type-picker" role="group" aria-label="${e(t("Post types"))}">${types.map(item=>`<button type="button" class="format-option ${item.id===type.id?'selected':''}" data-action="prompt-type" data-id="${e(item.id)}" aria-pressed="${item.id===type.id}" ${blocked()}>${icon(item.format)}<span dir="auto">${e(postTypeLabel(item))}</span>${edited(item)?`<span class="prompt-unsaved" title="${e(t("Unsaved changes"))}">${e(t("Edited"))}</span>`:''}</button>`).join('')}</div>`;
  if(!type) return `<div class="settings-layout"><section class="panel prompt-panel"><div class="section-title"><div><h2>${e(t("Caption instructions"))}</h2><p>${e(t("Each post type has its own prompt and source."))}</p></div>${icon('spark')}</div>${picker}<p class="field-hint">${e(t("No post types yet. Add one to write its caption instructions."))}</p></section></div>`;
  const label=selection?t('News selection prompt'):builtIn({...type,name:promptSnapshot.name})?t(formatPromptLabels[format]):t('Prompt for {name}',{name:promptSnapshot.name});
  const fields=selection?'':`<div class="form-grid post-type-fields"><div><label for="post-type-name">${e(t("Post type name"))}</label><input id="post-type-name" name="post_type_name" dir="auto" maxlength="100" required value="${e(promptSnapshot.name)}" ${pending?'readonly':''} /></div>${format==='news'?'':`<div><label for="post-type-source">${e(t("Source"))}</label><select id="post-type-source" name="post_type_source" ${blocked()}>${sourceOptions(format,sourceId)}</select></div>`}</div>
    ${instagramReady()?instagramTypeFields(promptSnapshot,format):''}
    <p class="field-hint">${e(t('Format: {format}.',{format:typeNames[format]}))} ${format==='news'?e(t("News posts search the web, so they have no Drive source.")):e(t("New posts of this type are picked from this Google Drive folder. Add folders in Settings → Connections."))}</p>`;
  return `<div class="settings-layout"><form id="prompt-form" class="panel prompt-panel">
    <div class="section-title"><div><h2>${e(t("Caption instructions"))}</h2><p>${e(t("Each post type has its own prompt and source."))}</p></div>${icon('spark')}</div>
    ${picker}
    ${format==='news'?`<div class="filter-bar prompt-stages" role="group" aria-label="${e(t("News prompt stage"))}">${[['news_selection','Select news'],['caption','Write caption']].map(([stage,name])=>{const k=stage==='caption'?type.id:'news_selection';const on=(stage==='news_selection')===selection;return `<button type="button" data-action="prompt-stage" data-stage="${stage}" class="${on?'selected':''}" aria-pressed="${on}" ${blocked()}>${e(t(name))}${promptEdits.has(k)?` · ${e(t("Edited"))}`:''}</button>`;}).join('')}</div>`:''}
    ${fields}
    <label for="prompt-text">${e(label)}</label><textarea id="prompt-text" name="prompt" dir="auto" maxlength="8000" rows="16" required spellcheck="false" ${pending?'readonly':''}>${e(text)}</textarea>
    <div class="caption-meta"><span id="prompt-count">${e(t('{count} / {limit} characters',{count:number(text.length),limit:number(8000)}))}</span><span id="prompt-state" role="status">${edit?t("Unsaved changes"):text===fallback?t("Default prompt"):t("Saved custom prompt")}</span></div>
    <p class="field-hint">${selection?t("Tell Alfred which stories to prioritize: topics, local or global relevance, and editorial preferences. Search filters and the ranking output format are applied automatically. Caption style affects writing only."):format==='news'?t("News captions use the selected reporting. The source link and accuracy rules are added automatically."):format==='question'?t("This prompt controls the introduction. The original question, every answer choice, and course links are added automatically."):t("The current date and selected media details are added automatically. Write instructions for the caption you want.")}</p>
    <div class="prompt-tools"><button type="button" class="text-link" data-action="default-prompt" ${blocked()}>${icon('refresh')} ${e(t("Restore default"))}</button><button type="button" class="text-link" data-action="discard-prompt" ${pending||!edit?'disabled':''}>${e(t("Discard changes"))}</button>${selection?'':`<button type="button" class="text-link danger" data-action="delete-post-type" data-id="${e(type.id)}" ${blocked()}>${icon('trash')} ${e(t("Delete post type"))}</button>`}</div>
    <div class="settings-save prompt-save"><span>${icon('lock')} ${e(t("Saved privately for future posts."))}</span><button type="submit" class="btn primary" ${pending||!edit||!text.trim()||!promptSnapshot.name.trim()?'disabled':''}>${icon('check')} ${e(t("Save prompt"))}</button></div>
  </form><aside class="settings-aside"><div class="panel security-note"><span class="lock-tile">${icon('spark')}</span><h3>${e(t("Make it sound like you."))}</h3><p>${e(t("Describe your preferred language, tone, caption length, contact details, and call to action."))}</p><p>${e(t("Save each post type separately. Restoring a default takes effect after you save it."))}</p></div><div class="panel security-note"><h3>${e(t("Save. Generate. Preview."))}</h3><p>${e(t("New drafts and recurring posts use the latest saved prompt. Existing drafts keep the captions you already reviewed."))}</p><button id="prompt-preview" type="button" class="btn secondary" data-action="new" data-type="${format}" ${pending||edit||(format==='news'&&(promptEdits.has(type.id)||promptEdits.has('news_selection')))?'disabled':''}>${icon('edit')} ${e(t("Preview a new post"))}</button><p>${demo?t("Demo saves are temporary. Generated demo captions remain sample text."):t("A generation already in progress keeps the prompt it started with.")}</p></div></aside></div>`;
}
function rememberPromptEdit() {
  const {key,text,name,source_id,revision,targets,instagram_caption}=promptSnapshot;
  promptEdits.set(key,key==='news_selection'?{text,revision}:{text,name,source_id,revision,targets,instagram_caption});
  document.querySelector('#prompt-state').textContent=t("Unsaved changes");
  document.querySelector('#prompt-form [type=submit]').disabled=!text.trim()||!name.trim();
  document.querySelector('[data-action="discard-prompt"]').disabled=false;
  document.querySelector('#prompt-preview').disabled=true;
}

function instagramTypeFields(snapshot, format) {
  const caption=snapshot.instagram_caption??{separate:false,lines:''};
  const networks=networkChoices({targets:snapshot.targets??['facebook'],name:'post-type-targets',idPrefix:'post-type-target',disabled:pending,news:format==='news'});
  if(format==='news') return networks;
  return `${networks}<label for="post-type-ig-lines">${e(t("Instagram caption lines (optional)"))}</label><textarea id="post-type-ig-lines" dir="auto" rows="3" maxlength="2000" ${pending?'readonly':''} aria-describedby="post-type-ig-hint">${e(caption.lines)}</textarea><p class="field-hint" id="post-type-ig-hint">${e(t("Extra instructions for the Instagram caption, for example hashtags. Instagram captions can have up to 2,200 characters."))}</p><label class="target-option" for="post-type-ig-separate"><input id="post-type-ig-separate" type="checkbox" ${caption.separate?'checked':''} ${pending?'disabled':''} /><span>${e(t("Write a separate Instagram caption when posting to both"))}</span></label>`;
}

function postTypeModal() {
  modal(e(t("Add a post type")),e(t("A kind of post with its own prompt and source, for example Arabic videos or Simulator posts.")),`<form id="post-type-form"><label for="new-post-type-name">${e(t("Post type name"))}</label><input id="new-post-type-name" name="name" dir="auto" maxlength="100" required placeholder="${e(t("e.g. Simulator posts"))}" />
    <label for="new-post-type-format">${e(t("Format"))}</label><select id="new-post-type-format" name="format">${FORMATS.map(format=>`<option value="${format}">${e(typeNames[format])}</option>`).join('')}</select>
    <p class="field-hint">${e(t("It starts with the built-in prompt for this format and the first source of its kind. You can change both after you add it."))}</p>
    <div id="post-type-error" class="form-error" role="alert"></div><div class="modal-actions"><button type="button" class="btn secondary" data-action="close-modal">${e(t("Cancel"))}</button><button type="submit" class="btn primary">${icon('check')} ${e(t("Add post type"))}</button></div></form>`);
}

function modelPage() {
  modelSnapshotRevision=modelEdit?.revision??state.ai_settings?.revision??0;
  const values=state.connection_settings?.values??{};
  const legacy=[values.OPENAI_MODEL,values.OPENAI_MODEL_VIDEO,values.OPENAI_MODEL_QUESTION].filter(Boolean);
  const current=state.ai_settings?.model??(legacy.length===3&&new Set(legacy).size===1?legacy[0]:'');
  const selected=modelEdit?.model??current;
  const catalog=state.model_catalog;
  const ids=[...new Set([...(catalog?.ids??[]),current,selected].filter(Boolean))];
  return `<div class="settings-layout"><section class="panel model-panel">
    <div class="section-title"><div><h2>${e(t("One model for every post"))}</h2><p>${e(t("Used for photos, videos, questions, uploaded media, news selection and news captions, including scheduled generation."))}</p></div>${icon('spark')}</div>
    <p id="model-list-status" class="field-hint" role="status">${catalog?e(t('Models retrieved from OpenAI: {date}.',{date:formatDate(catalog.refreshed_at)})):e(t("Refresh to load the text models available to your OpenAI account."))}</p>
    <button type="button" class="btn secondary" data-action="refresh-models" ${blocked()}>${icon('refresh')} ${e(t("Refresh models"))}</button>
    <label for="ai-model">${e(t("Shared OpenAI model"))}</label><select id="ai-model" dir="ltr" aria-describedby="model-help" ${blocked()}><option value="">${e(t("Choose a model"))}</option>${ids.map(id=>`<option value="${e(id)}" ${id===selected?'selected':''}>${e(id)}${!catalog?.ids.includes(id)?` (${e(t("current / saved choice"))})`:''}</option>`).join('')}</select>
    <p id="model-help" class="field-hint">${e(t("The list includes text-model candidates. Saving checks compatibility with a small OpenAI request, which may incur a small API charge. Your current model stays active if the check fails."))}</p>
    ${!state.ai_settings?.model?`<p class="field-hint">${e(t("Until you save a shared model, existing per-format settings remain active."))}</p>${legacy.length?`<p class="field-hint" dir="auto">${e(t("Photo"))}: <bdi>${e(values.OPENAI_MODEL||'—')}</bdi> · ${e(t("Video"))}: <bdi>${e(values.OPENAI_MODEL_VIDEO||'—')}</bdi> · ${e(t("Question"))}: <bdi>${e(values.OPENAI_MODEL_QUESTION||'—')}</bdi></p>`:''}`:`<p class="field-hint">${e(t("Active model"))}: <bdi>${e(current)}</bdi></p>`}
    <div class="settings-save"><button type="button" class="text-link" data-action="discard-model" ${pending||!modelEdit?'disabled':''}>${e(t("Discard changes"))}</button><button type="button" class="btn primary" data-action="save-model" ${pending||!selected||(!modelEdit&&state.ai_settings?.model)?'disabled':''}>${icon('check')} ${e(t("Save model"))}</button></div>
    </section><aside class="settings-aside"><div class="panel security-note"><h3>${e(t("Fresh from your OpenAI account"))}</h3><p>${e(t("Refresh uses your saved API key in the private worker. Only model names return to this page. Loading may take a minute while the worker starts."))}</p><p>${demo?e(t("Demo model options are samples. No OpenAI request is made.")):e(t("Saving affects future generation. Existing drafts and work already in progress keep their current content and model."))}</p></div></aside></div>`;
}

function telegramPage() {
  if(demo) return `<div class="panel security-note"><span class="lock-tile">${icon('send')}</span><h3>${e(t("Telegram bot"))}</h3><p>${e(t("Send photos and videos to a private Telegram bot, chat about the caption, and approve the post with a button. Available after you sign in to your studio."))}</p></div>`;
  if(!bot) return `<div class="panel"><p id="bot-status" role="status">${botError?e(t(sourceMessage(botError))):e(t("Loading the bot’s settings…"))}</p>${botError?`<button type="button" class="btn secondary" data-action="bot-reload">${icon('refresh')} ${e(t("Try again"))}</button>`:''}</div>`;
  const off=botBusy||blocked()?'disabled':'';
  const keyState=(set,label)=>`<span class="secret-state ${set?'set':''}">${set?t("Configured"):t("Not configured")}</span><span class="visually-hidden">${e(label)}</span>`;
  const status=!bot.token_set?t("Add a bot token to start.")
    :bot.telegram_error?t(sourceMessage(bot.telegram_error))
    :bot.connected&&!bot.enabled?t("Connected, but paused. The bot replies that it is paused.")
    :bot.connected?t("Connected. Messages to the bot reach your studio.")
    :bot.webhook_elsewhere?t("This bot is connected to another address. Reconnect to use it here.")
    :t("Not connected yet. Select Reconnect.");
  const models=[...new Set([...(state.model_catalog?.ids??[]),bot.model].filter(Boolean))];
  const shared=state.ai_settings?.model;
  return `<div class="settings-layout"><form id="bot-form" class="settings-form">
    <section class="panel"><div class="section-title"><div class="settings-title"><span class="service-symbol telegram-symbol">${icon('send')}</span><div><h2>${bot.bot?`@${e(bot.bot.username)}`:e(t("Telegram bot"))}</h2><p>${e(t("Photos and videos from Telegram, turned into posts."))}</p></div></div><span class="secret-state ${bot.connected&&bot.enabled?'set':''}">${!bot.enabled?t("Paused"):bot.connected?t("Connected"):t("Not connected")}</span></div>
      <p id="bot-status" class="field-hint" role="status">${e(status)}</p>
      ${bot.last_error?`<p class="form-error" dir="auto">${e(t('Telegram’s last delivery error ({date}): {error}',{date:formatDate(bot.last_error_at),error:bot.last_error}))}</p>`:''}
      ${bot.pending_updates?`<p class="field-hint">${e(t('{count} messages are waiting to be delivered.',{count:number(bot.pending_updates)}))}</p>`:''}
      <div class="bot-row"><button type="button" class="btn secondary" data-action="bot-connect" ${off} ${bot.token_set?'':'disabled'}>${icon('refresh')} ${e(t("Reconnect"))}</button><button type="button" class="btn secondary" data-action="bot-reload" ${off}>${e(t("Check status"))}</button></div>
      <div class="bot-switch"><div><strong>${e(t("Bot is on"))}</strong><p class="field-hint">${e(t("When off, the bot replies that it is paused and changes nothing."))}</p></div><button type="button" class="switch ${bot.enabled?'on':''}" role="switch" aria-checked="${bot.enabled}" aria-label="${e(t("Bot is on"))}" data-action="bot-toggle" ${off}><span></span></button></div>
    </section>
    <section class="panel"><div class="section-title"><div><h2>${e(t("Who can use the bot"))}</h2><p>${e(t("Only these Telegram accounts can talk to the bot, in private chats."))}</p></div></div>
      <label for="bot-users">${e(t("Telegram user IDs"))}</label><input id="bot-users" name="users" inputmode="numeric" dir="ltr" value="${e(bot.users.join(', '))}" placeholder="266148622, 123456789" autocomplete="off" ${off} />
      <p class="field-hint">${e(t("Separate IDs with commas. Someone not on the list who sends /start gets their ID from the bot."))}</p>
      <label for="bot-model">${e(t("Bot model"))}</label><select id="bot-model" name="model" dir="ltr" ${off}><option value="">${e(shared?t('Same as the studio ({model})',{model:shared}):t("Same as the studio"))}</option>${models.map(id=>`<option value="${e(id)}" ${id===bot.model?'selected':''}>${e(id)}</option>`).join('')}</select>
      <p class="field-hint">${e(t("Captions still follow your saved Photo and Video instructions."))} <button type="button" class="text-link" data-action="settings-view" data-view="model" ${off}>${e(t("Refresh the model list"))} ${icon('chevron')}</button></p>
    </section>
    <section class="panel"><div class="section-title"><div><h2>${e(t("Bot keys"))}</h2><p>${e(t("Paste a replacement to change a key. Blank fields keep the saved key."))}</p></div></div>
      <div class="bot-key"><label for="bot-token">${e(t("Bot token"))}</label>${keyState(bot.token_set,t("Bot token"))}</div><div class="secret-input"><input id="bot-token" type="password" name="TELEGRAM_BOT_TOKEN" dir="ltr" placeholder="${e(t("Paste a new token from @BotFather"))}" autocomplete="new-password" ${off} /><button type="button" class="text-link secret-toggle" data-action="toggle-secret" data-target="bot-token" aria-label="${e(t('Show {label} replacement',{label:t("Bot token").toLowerCase()}))}" aria-controls="bot-token" aria-pressed="false" ${off}>${e(t("Show"))}</button></div>
      <p class="field-hint">${e(t("A new token is checked with Telegram and connected automatically. Also update TELEGRAM_BOT_TOKEN in GitHub Secrets, which sends results back to the chat."))}</p>
      <div class="bot-key"><label for="bot-openai">${e(t("OpenAI API key for the bot"))}</label>${keyState(bot.openai_key_set,t("OpenAI API key for the bot"))}</div><div class="secret-input"><input id="bot-openai" type="password" name="OPENAI_API_KEY" dir="ltr" placeholder="${e(t("Paste a new OpenAI API key"))}" autocomplete="new-password" ${off} /><button type="button" class="text-link secret-toggle" data-action="toggle-secret" data-target="bot-openai" aria-label="${e(t('Show {label} replacement',{label:t("OpenAI API key for the bot").toLowerCase()}))}" aria-controls="bot-openai" aria-pressed="false" ${off}>${e(t("Show"))}</button></div>
      <p class="field-hint">${e(t("Saving a new OpenAI key in Connections also updates this one."))}</p>
      ${bot.settings_key_set?'':`<p class="form-error">${e(t("Saving keys here needs the gateway secret SETTINGS_KEY. Other settings can still be saved."))}</p>`}
    </section>
    <div id="bot-error" class="form-error" role="alert"></div><div class="settings-save"><span>${icon('lock')} ${e(t("Changes apply to the next message."))}</span><button type="submit" class="btn primary" ${off}>${icon('check')} ${e(t("Save bot settings"))}</button></div></form>
    <aside class="settings-aside"><div class="panel security-note"><span class="lock-tile">${icon('lock')}</span><h3>${e(t("Nothing posts without you."))}</h3><p>${e(t("The bot suggests a caption and a time. A post is saved, scheduled or published only after you tap Approve in Telegram."))}</p><p>${e(t("Keys are encrypted by your gateway and saved in your private repository. They’re never returned to this page."))}</p></div><div class="plain-note">${icon('info')} ${e(t("Telegram lets bots download files up to 20 MB. Upload larger videos here in Create a post."))}</div></aside></div>`;
}

async function loadBot() {
  if(demo||!signedIn||cloud())return;
  botError='';
  try {bot=await github.telegramStatus();}catch(error){bot=null;botError=error.message;}
  if(route()==='settings'&&settingsView==='telegram')render();
}

function connectionsPage() {
  const configured = name => `<span data-secret="${name}" class="secret-state ${secretNames.has(name)||demo?'set':''}">${demo?t("Demo"):!secretsLoaded?t("Not checked"):secretNames.has(name)?t("Configured"):t("Not configured")}</span>`;
  const field = (id,name,label) => `<label for="${id}">${label}</label><input id="${id}" name="${name}" data-setting value="${e(state.connection_settings?.values?.[name]||'')}" placeholder="${state.connection_settings?t("Not configured"):t("Load saved values to view")}" ${['FB_PAGE_ID','IG_USER_ID'].includes(name)?'inputmode="numeric"':''} autocomplete="off" ${blocked()} />`;
  const secret = (id,name,label,placeholder) => `<label for="${id}">${label}</label><div class="secret-input"><input id="${id}" type="password" name="${name}" placeholder="${placeholder}" autocomplete="new-password" ${blocked()} /><button type="button" class="text-link secret-toggle" data-action="toggle-secret" data-target="${id}" aria-label="${e(t('Show {label} replacement',{label:label.toLowerCase()}))}" aria-controls="${id}" aria-pressed="false" ${blocked()}>${e(t("Show"))}</button></div>`;
  return `<div class="settings-values-info"><div><strong>${e(t("Saved connection settings"))}</strong><p id="settings-values-status">${connectionSettingsStatus()}</p><p>${e(t("Show reveals only a replacement key or token you type."))}</p></div><button type="button" class="btn secondary" data-action="refresh-settings" ${blocked()}>${icon('refresh')} ${e(t("Refresh saved values"))}</button></div>
    <div class="settings-layout"><form id="settings-form" class="settings-form"><section class="panel"><div class="section-title"><div class="settings-title"><span class="service-symbol facebook-symbol">f</span><div><h2>Facebook</h2><p>${e(t("The page you’re sharing with."))}</p></div></div>${configured('FB_PAGE_ACCESS_TOKEN')}</div>${secret('fb-token','FB_PAGE_ACCESS_TOKEN',t("Page access token"),t("Paste a new page access token"))}<p class="field-hint">${e(t("Needs pages_manage_posts and pages_read_engagement permission."))}</p>${field('fb-page','FB_PAGE_ID',t("Facebook page ID"))}${connectionTest('facebook')}</section>
    ${instagramReady()?`<section class="panel"><div class="section-title"><div class="settings-title"><span class="service-symbol instagram-symbol" aria-hidden="true">◎</span><div><h2>Instagram</h2><p>${e(t("Your Instagram business or creator account."))}</p></div></div></div>${field('ig-user','IG_USER_ID',t("Instagram account ID"))}<p class="field-hint">${e(t("Instagram uses the Facebook page access token above. Create that token with the instagram_basic and instagram_content_publish permissions."))}</p>${connectionTest('instagram')}</section>`:''}
    <section class="panel"><div class="section-title"><div class="settings-title"><span class="service-symbol openai-symbol">${icon('spark')}</span><div><h2>OpenAI</h2><p>${e(t("A little help finding the right words."))}</p></div></div>${configured('OPENAI_API_KEY')}</div>${secret('openai-key','OPENAI_API_KEY',t("API key"),t("Paste a new OpenAI API key"))}${field('openai-base','OPENAI_BASE_URL',t("API base URL (optional)"))}<p class="field-hint">${e(t("For LiteLLM or another OpenAI-compatible server. Leave empty to use OpenAI. To go back to OpenAI, enter https://api.openai.com/v1."))}</p>${openaiTest()}<p class="field-hint">${e(t("Used to generate Hebrew captions. API usage is billed to your OpenAI account."))}</p><button type="button" class="text-link" data-action="settings-view" data-view="model" ${blocked()}>${e(t("Choose the model for all posts"))} ${icon('chevron')}</button></section>
    <section class="panel"><div class="section-title"><div class="settings-title"><span class="service-symbol news-symbol">${icon('news')}</span><div><h2>Tavily</h2><p>${e(t("Recent stories, ready to share."))}</p></div></div>${configured('TAVILY_API_KEY')}</div>${secret('tavily-key','TAVILY_API_KEY',t("Tavily API key"),t("Paste a new Tavily API key"))}<p class="field-hint">${e(t("Used to search news and find article images. Search usage is billed to your Tavily account."))}</p></section>
    <section class="panel"><div class="section-title"><div class="settings-title"><span class="service-symbol google-symbol">${icon('image')}</span><div><h2>Google Drive & Forms</h2><p>${e(t("Your library of photos, videos, and questions."))}</p></div></div>${configured('GOOGLE_SERVICE_ACCOUNT_JSON')}</div>${sourcesPanel()}<details><summary>${e(t("Replace service account"))} ${icon('chevron')}</summary><label for="google-key">${e(t("Service account JSON"))}</label><textarea id="google-key" name="GOOGLE_SERVICE_ACCOUNT_JSON" class="credential-textarea" placeholder="${e(t("Paste the new service account JSON"))}" spellcheck="false" autocomplete="off" ${blocked()}></textarea><p class="field-hint">${e(t("Share each media folder and question form with the service account email."))}</p></details></section>
    <div id="settings-error" class="form-error" role="alert">${e(t(sourceMessage(secretsError)))}</div><div class="settings-save"><span>${icon('lock')} ${e(t("Blank fields keep existing values."))}</span><button type="submit" class="btn primary" ${blocked()}>${icon('check')} ${e(t("Save credentials"))}</button></div></form>
    <aside class="settings-aside"><div class="panel security-note"><span class="lock-tile">${icon('lock')}</span><h3>${e(t("Private by design."))}</h3><p>${e(cloud()?t("Credentials travel over a secure connection and are saved encrypted in your private Cloudflare storage."):local()?t("Credentials travel over a secure connection and are saved encrypted on your own server."):t("Credentials are encrypted in your browser and saved in your private repository’s GitHub Secrets."))}</p><p>${e(t("They’re never saved in this website or returned to the browser. To change a key, simply enter a replacement."))}</p><div class="soft-note">${icon('check')} ${e(t("No database. No extra account."))}</div></div><div class="panel connection-panel"><span class="eyebrow">${e(t("YOUR CONNECTION"))}</span>${cloud()||local()?`<h3>${icon('globe')} ${cloud()?'Cloudflare Workers':e(t("Your own server"))}</h3><p class="repo-name">${e(demo?t("Demo workspace"):location.host)}</p>`:`<h3>${icon('github')} GitHub Actions</h3><p class="repo-name">${e(demo?t("Demo workspace"):github.repoName())}</p>`}<span class="connection-inline"><i></i>${demo?t("Sample data only"):t("Password session active")}</span><button class="btn secondary" data-action="logout">${icon('lock')} ${e(t("Lock studio"))}</button></div><div class="plain-note">${icon('info')} ${e(t("Saving credentials affects future runs. A workflow already in progress keeps its current keys."))}</div></aside></div>`;
}

// The saved-token check (server: studio/connection.py). Each row says what passed and what to do if not.
const FIX_TOKEN = "Make a new page access token in the Graph API Explorer and save it here.";
function checkText(c) {
  const date = c.expires_at ? new Intl.DateTimeFormat(locale(), {dateStyle:'medium', timeZone:'Asia/Jerusalem'}).format(new Date(c.expires_at)) : '';
  switch (c.id) {
    case 'token_missing': return [t("No page access token is saved."), t("Paste a page access token above and save it.")];
    case 'token_valid': return c.expires_at ? [t('The token works. It expires on {date}.',{date}), t("Make a new token before then.")] : [t("The token works and does not expire."), ''];
    case 'token_expired': return [t('The token expired on {date}.',{date}), t(FIX_TOKEN)];
    case 'token_invalid': return [t("Facebook did not accept the token."), t(FIX_TOKEN)];
    case 'page_id_missing': return [t("The Facebook page ID is not set."), t("Enter the page ID above and save it.")];
    case 'page_access': return [t('The token can post to the page {name}.',{name:c.page_name||c.page_id}), ''];
    case 'page_no_access': return [t('The token does not give access to the page {id}.',{id:c.page_id}), t("Make the token for this page, or check the page ID.")];
    case 'permission':
      if (c.ok === true) return [t('Permission {name} is granted.',{name:c.permission}), ''];
      if (c.ok === null) return [t('Permission {name} was not checked.',{name:c.permission}), t("Fix the token first.")];
      return [t('Permission {name} is missing.',{name:c.permission}), c.optional ? t("Not needed to post. Add it later to see post stats.") : t('Make a new token with {name} ticked, then save it here.',{name:c.permission})];
    case 'ig_id_missing': return [t("The Instagram account ID is not set."), t("Enter the Instagram account ID above and save it.")];
    case 'ig_skipped': return [t("The Instagram account link was not checked."), t("Fix the Facebook checks first.")];
    case 'ig_not_linked': return [t("The page has no linked Instagram business account."), t("Link the Instagram account to the page in Meta Business Suite.")];
    case 'ig_mismatch': return [t('The page is linked to a different Instagram account ({id}).',{id:c.linked_id}), t("Use that ID as the Instagram account ID, or link the right account to the page.")];
    case 'ig_linked': return [t('The Instagram account {id} is linked to the page.',{id:c.ig_user_id}), ''];
    case 'ig_unsupported': return [t("Instagram is not supported in this installation."), ''];
    default: return [c.id, ''];
  }
}
function connectionTest(network) {
  const result = state.connection_check;
  const rows = (result?.checks ?? []).filter(c => c.network === network);
  const list = rows.length ? `<p class="connection-check-summary ${result.ok?'pass':'fail'}">${e(result.ok?t("All checks passed."):t("Some checks need attention. See what to do below each one."))} <span>${e(t('Last test: {date}',{date:formatDate(result.checked_at)}))}</span></p><ul class="connection-checks">${rows.map(c => {
    const [text, fix] = checkText(c), kind = c.ok===true?'pass':c.ok===false?(c.optional?'warn':'fail'):'skip';
    const mark = {pass:['✓',"Passed"],fail:['✗',"Failed"],warn:['✗',"Missing (optional)"],skip:['–',"Not checked"]}[kind];
    return `<li class="check-${kind}" data-check="${e(c.id)}"><span class="check-mark" role="img" aria-label="${e(t(mark[1]))}">${mark[0]}</span><span><strong>${e(text)}</strong>${fix?`<small>${e(fix)}</small>`:''}</span></li>`;
  }).join('')}</ul>` : '';
  return `<div class="connection-test" data-network="${network}"><button type="button" class="btn secondary" data-action="check-connection" ${blocked()}>${icon('check')} ${e(t("Test connection"))}</button>${list}</div>`;
}

function openaiTest() {
  const r = state.openai_test;
  const reasons = {no_key:t("Save an API key first, then test."), bad_url:t("The API base URL is not valid. Use an https:// address (http:// only for localhost)."),
    unauthorized:t("The server rejected the key ({status}). Check the API key."), unreachable:t("Could not reach the server. Check the API base URL."),
    http:t("The server answered with an error ({status})."), invalid:t("The server did not return a model list. Check that the address ends where /models is served.")};
  const text = !r ? '' : r.ok ? t('OK. {count} models available.',{count:r.models}) : (reasons[r.reason] ?? reasons.invalid).replace('{status}', r.status ?? '');
  return `<div class="connection-test" data-network="openai"><button type="button" class="btn secondary" data-action="test-openai" ${blocked()}>${icon('check')} ${e(t("Test"))}</button>${r?`<p class="connection-check-summary ${r.ok?'pass':'fail'}" data-openai-test="${r.ok?'ok':e(r.reason)}">${e(text)} <span>${e(t('Last test: {date}',{date:formatDate(r.checked_at)}))}</span></p>`:''}<p class="field-hint">${e(t("Save the key and address first; the test uses the saved values."))}</p></div>`;
}

function connectionSettingsStatus() {
  return state.connection_settings?.updated_at
    ? e(t('Page, folder and model values from the last worker check: {date}.',{date:formatDate(state.connection_settings.updated_at)}))
    : t("Use Refresh saved values to load your page, folder and model settings. Keys and tokens remain private.");
}

function updateConnectionSettings() {
  // Polling may fill untouched fields, but must preserve edits and replacement secrets.
  const form=document.querySelector('#settings-form');
  if(!form)return;
  form.querySelectorAll('[data-setting]').forEach(input=> {
    if(input.value !== input.defaultValue)return;
    const value=state.connection_settings?.values?.[input.name]||'';
    input.defaultValue=value;input.value=value;
    input.placeholder=state.connection_settings?t("Not configured"):t("Load saved values to view");
  });
  document.querySelector('#settings-values-status').innerHTML=connectionSettingsStatus();
  // The source list has no typed values to protect, so it simply follows the state.
  const sources=document.querySelector('.sources-block');
  if(sources&&!document.querySelector('dialog[open]')&&renderedSources!==JSON.stringify(sourceList(state)))sources.outerHTML=sourcesPanel();
}

const displayState = () => JSON.stringify([state, activityItems(state).map(item=>[item.id,item.status])]);
function changeLanguage(value) {
  // Rebuild translated labels while retaining every in-progress field and its
  // saved baseline. Files remain in selectedUpload and are restored by render().
  const fields = [...root.querySelectorAll('input[id], textarea[id], select[id]')]
    .filter(input => input.type !== 'file' && !input.hasAttribute('data-language'))
    .map(input => ({id:input.id, value:input.value, defaultValue:input.defaultValue,
      checked:input.checked, type:input.type, start:input.selectionStart, end:input.selectionEnd}));
  const details = [...root.querySelectorAll('details')].map(el=>el.open);
  const scroll = window.scrollY;
  setLocale(value);
  render({focusLogin: false});
  for (const saved of fields) {
    const input = document.getElementById(saved.id);
    if (!input) continue;
    if ('defaultValue' in input) input.defaultValue = saved.defaultValue;
    if (input.tagName === 'INPUT' && ['password','text'].includes(saved.type)) input.type = saved.type;
    input.value = saved.value;
    input.checked = saved.checked;
    if (saved.start !== null && input.setSelectionRange) input.setSelectionRange(saved.start, saved.end);
  }
  root.querySelectorAll('details').forEach((el,i)=>el.open=details[i]??false);
  root.querySelectorAll('.secret-toggle').forEach(button=> {
    const input=document.getElementById(button.dataset.target);
    const shown=input.type==='text';
    button.textContent=t(shown?'Hide':'Show');
    button.setAttribute('aria-pressed',String(shown));
    button.setAttribute('aria-label',t(shown?'Hide {label} replacement':'Show {label} replacement',{label:input.labels[0].textContent.toLowerCase()}));
  });
  document.querySelector('[data-language]')?.focus({preventScroll:true});
  window.scrollTo(0,scroll);
}

function render({focusLogin = true} = {}) {
  applyLocale();
  signedIn ? shell() : login('', focusLogin);
  setMobileNav(mobileNav, false);
  const input=document.querySelector('#media-upload');
  if(input&&selectedUpload) {
    const transfer=new DataTransfer();transfer.items.add(selectedUpload.file);input.files=transfer.files;
  }
  renderedState = signedIn ? displayState() : '';
}
function lockStudio() {
  setMobileNav(false, false);
  uploading?.controller.abort();uploading=null;
  for(const url of uploadedMedia.values()) URL.revokeObjectURL(url);
  uploadedMedia.clear();clearUpload();uploadDescription='';uploadError='';sourceMode='library';
  closeModal();github.disconnect();demo=false;signedIn=false;pending=null;
  state={drafts:[],schedules:[],operations:[]};edits.clear();targetEdits.clear();igEdits.clear();editRevisions.clear();
  editorSnapshot=null;secretNames.clear();secretsLoaded=false;secretsError='';selectedDraft=null;bot=null;botError='';botBusy=false;
  selectedCaptionStyle='default';
  modelEdit=null;promptEdits.clear();promptSnapshot=null;promptType=null;newsStage='caption';settingsView='connections';render();window.scrollTo(0,0);
}
window.addEventListener('studio-locked', lockStudio);
function navigate(page) { setMobileNav(false, false); if(location.hash===`#${page}`) {render();window.scrollTo(0,0);}else location.hash=page; }

function setMobileNav(open, moveFocus = true) {
  mobileNav = Boolean(open && mobileViewport.matches && signedIn);
  document.documentElement.classList.toggle('mobile-nav-open', mobileNav);
  document.querySelector('.app-layout')?.classList.toggle('nav-open', mobileNav);
  const sidebar = document.querySelector('.sidebar');
  const toggle = document.querySelector('.mobile-menu');
  toggle?.setAttribute('aria-expanded', String(mobileNav));
  if (sidebar) sidebar.inert = mobileViewport.matches && !mobileNav;
  document.querySelectorAll('.workspace > main, .demo-banner, .workspace-footer').forEach(el => el.inert = mobileNav);
  if (moveFocus) {
    if (mobileNav) (sidebar?.querySelector('.nav-link.active') || sidebar?.querySelector('.nav-link'))?.focus();
    else if (mobileViewport.matches) toggle?.focus({preventScroll:true});
  }
}

mobileViewport.addEventListener('change', () => setMobileNav(false, false));
document.addEventListener('keydown', event => {
  if (!mobileNav) return;
  if (event.key === 'Escape') {event.preventDefault();setMobileNav(false);}
  if (event.key === 'Tab') {
    const controls = [document.querySelector('.mobile-menu'), ...document.querySelectorAll('.sidebar a[href], .sidebar button:not(:disabled)')];
    const index = controls.indexOf(document.activeElement);
    event.preventDefault();
    controls[(index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length]?.focus();
  }
});

async function sync() {
  if (demo || !signedIn || polling) return;
  polling=true;
  try {
    state=await github.readState();
    updateConnectionSettings();
    if (pending) {
      const op=state.operations.find(x=>x.id===pending.id);
      if (op?.status === 'running') {pending.phase='running';updatePending();}
      if (op && ['complete','failed'].includes(op.status)) {
        const old=pending; pending=null;
        if(op.status==='failed') toast(op.error,true);
        else {
          if(old.promptKey)promptEdits.delete(old.promptKey);
          if(old.action==='save_post_type'&&!old.promptKey&&op.result){promptType=op.result;newsStage='caption';}
          if(old.action==='save_model')modelEdit=null;
          if(op.result && state.drafts.some(d=>d.id===op.result)) {
            selectedDraft=op.result;selectedType=currentDraft().type;sourceMode=selectedType==='news'?'news':sourceMode==='news'?'library':sourceMode;edits.delete(op.result);targetEdits.delete(op.result);igEdits.delete(op.result);editRevisions.delete(op.result);
            if(old.openResult) location.hash='create';
          }
          const outcome=old.action==='publish'?publishOutcome(state.drafts.find(d=>d.id===(op.result||old.draftId))):null;
          toast(outcome?outcome[0]:old.success,outcome?.[1]);
        }
        render();
      }
    }
    // Refresh status pages when data or an overdue deadline changes. Keep open
    // editors and dialogs intact so polling cannot disturb an in-progress edit.
    if (!pending && ['overview','schedule','activity'].includes(route())
      && !document.querySelector('dialog[open]') && displayState() !== renderedState) render();
  } catch(error) { toast(error.message,true); }
  finally { polling=false; }
}

async function command(payload,label,success) {
  if(pending||uploading) return toast(t("Let the current request finish first."));
  const id=crypto.randomUUID();
  pending={id,action:payload.action,label:sourceMessage(label),success:sourceMessage(success),started:Date.now(),phase:'sending',promptKey:payload.action==='save_prompt'?payload.type:payload.action==='save_post_type'?payload.post_type_id??null:null,openResult:payload.action==='recover_missed',draftId:payload.draft_id}; render();
  try {
    if(demo) {
      await new Promise(resolve=>setTimeout(resolve,450));
      if(!signedIn||!demo||pending?.id!==id)return;
      const result=demoCommand(state,{...payload,id});
      if(result && state.drafts.some(d=>d.id===result)) {selectedDraft=result;selectedType=currentDraft().type;sourceMode=selectedType==='news'?'news':sourceMode==='news'?'library':sourceMode;edits.delete(result);targetEdits.delete(result);igEdits.delete(result);editRevisions.delete(result);}
      if(payload.action==='recover_missed' && result) location.hash='create';
      if(payload.action==='save_prompt')promptEdits.delete(payload.type);
      if(payload.action==='save_post_type') {if(payload.post_type_id)promptEdits.delete(payload.post_type_id);else if(result){promptType=result;newsStage='caption';}}
      if(payload.action==='delete_post_type')promptEdits.delete(payload.post_type_id);
      if(payload.action==='save_model')modelEdit=null;
      const outcome=payload.action==='publish'?publishOutcome(state.drafts.find(d=>d.id===payload.draft_id)):null;
      pending=null;render();toast(t('{message} (demo only)',{message:t(sourceMessage(outcome?outcome[0]:success))}),outcome?.[1]);
    } else {
      await github.dispatch({...payload,id});
      if(!signedIn || pending?.id !== id)return;
      if(pending.phase==='sending')pending.phase='queued';
      updatePending();
      await sync();
    }
  } catch(error) {pending=null;render();toast(error.message,true);}
}

function clearUpload() {
  if(selectedUpload&&!uploadedMedia.has(selectedUpload.id))URL.revokeObjectURL(selectedUpload.url);
  selectedUpload=null;
}

function selectUpload(file) {
  if(pending||uploading||!file)return;
  try {
    const details=fileDetails(file);
    clearUpload();
    selectedUpload={id:crypto.randomUUID(),file,details,url:URL.createObjectURL(file),manifest:null};
    selectedDraft=null;selectedType=details.type;uploadError='';render();
  } catch(error) {clearUpload();uploadError=error.message;render();}
}

async function generateUpload() {
  if(pending||uploading)return;
  const selection=selectedUpload;
  const description=uploadDescription.trim();
  const captionStyle=selectedCaptionStyle;
  if(!selection||!description||description.length>2000) {
    uploadError=t("Choose an image or video and describe it in a few words.");render();return;
  }
  const job={controller:new AbortController(),progress:0};
  uploading=job;uploadError='';render();
  try {
    if(!selection.manifest) selection.manifest=demo?{id:selection.id,...selection.details}:await uploadFile(selection.file,selection.id,progress=>{
      job.progress=progress;
      if(uploading===job&&document.querySelector('#upload-progress'))document.querySelector('#upload-progress').textContent=t('Saving your upload… {progress}%',{progress:number(progress)});
    },job.controller.signal);
    if(uploading!==job||!signedIn)return;
    uploadedMedia.set(selection.id,selection.url);
    uploading=null;
    await command({action:'generate_upload',type:selection.details.type,upload_id:selection.id,description,caption_style:captionStyle,
      ...(demo?{demo_upload:selection.manifest}:{})},t("Writing your caption…"),t("Your uploaded post is ready to review"));
  } catch(error) {
    if(uploading!==job)return;
    uploading=null;uploadError=error.name==='AbortError'?t("Upload cancelled. You can try again."):error.message;render();
  }
}

async function replaceMedia(file) {
  const draft=currentDraft();
  if(pending||uploading||!file||!editable(draft)||draft.type==='news')return;
  let details;
  try {details=fileDetails(file);} catch(error) {toast(error.message,true);return;}
  const id=crypto.randomUUID(),url=URL.createObjectURL(file);
  // Taken now, so caption edits made before choosing the file are saved with it.
  const payload=draftCommand('replace_media',{type:details.type,upload_id:id});
  const job={controller:new AbortController(),progress:0,replace:true};
  uploading=job;render();
  try {
    const manifest=demo?{id,...details}:await uploadFile(file,id,progress=>{
      job.progress=progress;
      if(uploading===job&&document.querySelector('#upload-progress'))document.querySelector('#upload-progress').textContent=t('Saving your upload… {progress}%',{progress:number(progress)});
    },job.controller.signal);
    if(uploading!==job||!signedIn){URL.revokeObjectURL(url);return;}
    uploadedMedia.set(id,url);
    uploading=null;
    await command({...payload,...(demo?{demo_upload:manifest}:{})},t("Replacing the photo or video…"),t("Photo or video replaced"));
  } catch(error) {
    URL.revokeObjectURL(url);
    if(uploading!==job)return;
    uploading=null;render();toast(error.name==='AbortError'?t("Upload cancelled. You can try again."):error.message,true);
  }
}

async function watchUpload(draft) {
  const show=url=>modal(t("Your uploaded video"),t("Review the original video attached to this post."),`<video class="uploaded-player" src="${e(url)}" controls playsinline preload="metadata"></video><a class="text-link" href="${e(url)}" download="${e(draft.source.name)}">${e(t("Download video if playback is unavailable"))}</a>`);
  const cached=uploadedMedia.get(draft.source.upload_id);
  if(cached){show(cached);return;}
  modal(t("Your uploaded video"),t("Loading your private video…"),`<p role="status">${e(t("Downloading the saved video for playback."))}</p>`);
  const request=new AbortController();mediaRequest=request;
  try {
    const blob=await downloadUpload(draft.source,request.signal);
    if(mediaRequest!==request||!signedIn)return;
    const url=URL.createObjectURL(blob);uploadedMedia.set(draft.source.upload_id,url);show(url);
  } catch(error) {
    if(mediaRequest===request&&signedIn)modal(t("Video unavailable"),e(error.message),'');
  }
}

function draftCommand(action,extra={}) {
  const d=currentDraft();
  const snapshot=editorSnapshot?.id===d.id?editorSnapshot:{revision:d.revision,text:draftText(d)};
  const send=instagramReady()&&['save_draft','schedule_draft','publish'].includes(action);
  const targets=send?{targets:draftTargets(d)}:{};
  const separate=send&&(d.instagram_text||igEdits.has(d.id))?{instagram_text:separateCaptionOn(d)?instagramText(d):''}:{};
  return {action,draft_id:d.id,revision:snapshot.revision,text:snapshot.text,...targets,...separate,...extra};
}

function modal(title,description,body) {
  closeModal();
  document.querySelector('#modal-root').innerHTML=`<dialog id="studio-dialog"><div class="modal-heading"><div><h2>${title}</h2><p>${description}</p></div><button class="icon-btn" data-action="close-modal" aria-label="${e(t("Close dialog"))}">${icon('close')}</button></div>${body}</dialog>`;
  document.querySelector('#studio-dialog').showModal();
  document.querySelector('#studio-dialog').addEventListener('cancel',event=>{event.preventDefault();closeModal();});
}
function closeModal() { mediaRequest?.abort();mediaRequest=null;document.querySelector('#studio-dialog')?.close();document.querySelector('#modal-root').innerHTML=''; }

function scheduleModal(id) {
  const schedule=state.schedules.find(s=>s.id===id) || {name:'',type:'image',time:'09:00',timezone:'Asia/Jerusalem',mode:'draft',days:[0,1,2,3,4],enabled:true};
  // The schedule's post type (old schedules: the first of their format) gives the default source.
  const chosen=postTypeOf(schedule.type,schedule.post_type_id)??mediaPostTypes()[0]??null;
  const format=chosen?.format??schedule.type;
  modal(id?t("Edit your rhythm"):t("Make consistency simple"),t("A recurring time for your next great post."),`<form id="schedule-form" data-id="${e(id||'')}"><label for="schedule-name">${e(t("Schedule name"))}</label><input id="schedule-name" name="name" dir="auto" value="${e(schedule.name)}" placeholder="${e(t("e.g. Morning driving tips"))}" maxlength="100" required /><div class="form-grid"><div><label for="schedule-type">${e(t("Post type"))}</label><select id="schedule-type" name="post_type_id">${mediaPostTypes().map(item=>`<option value="${e(item.id)}" ${item.id===chosen?.id?'selected':''}>${e(postTypeLabel(item))}</option>`).join('')}</select></div><div><label for="schedule-time">${e(t("Preferred time"))}</label><input id="schedule-time" type="time" name="time" value="${e(schedule.time)}" required /></div></div><label for="schedule-source">${e(t("Source"))}</label><select id="schedule-source" name="source_id" aria-describedby="schedule-source-hint">${sourceOptions(format,schedule.source_id??chosen?.source_id)}</select><p class="field-hint" id="schedule-source-hint">${e(t("The Google Drive folder this schedule picks from. It starts as the post type’s source. Add folders in Settings."))}</p><label for="schedule-instructions">${e(t("Extra instructions (optional)"))}</label><textarea id="schedule-instructions" name="instructions" dir="auto" rows="4" maxlength="2000" aria-describedby="schedule-instructions-hint">${e(schedule.instructions||'')}</textarea><p class="field-hint" id="schedule-instructions-hint">${e(t("Added to the caption prompt for posts from this schedule only, e.g. audience, topic or a signature."))}</p>${instagramReady()?networkChoices({targets:postTargets(schedule),name:'targets',idPrefix:'schedule-target'}):''}<label>${e(t("Repeat on"))}</label><div class="day-picker">${dayNames().map((day,i)=>`<label><input type="checkbox" name="days" value="${i}" ${schedule.days.includes(i)?'checked':''}/><span>${day}</span></label>`).join('')}</div><label for="schedule-zone">${e(t("Timezone"))}</label><input id="schedule-zone" name="timezone" value="${e(schedule.timezone)}" list="timezones" required /><datalist id="timezones"><option value="Asia/Jerusalem"><option value="Europe/London"><option value="America/New_York"><option value="UTC"></datalist><label for="schedule-mode">${e(t("When it’s time"))}</label><select id="schedule-mode" name="mode"><option value="draft" ${schedule.mode==='draft'?'selected':''}>${e(t("Prepare a draft for me to review"))}</option><option value="publish" ${schedule.mode==='publish'?'selected':''}>${e(t("Generate and publish automatically"))}</option></select><p class="field-hint" id="mode-hint">${schedule.mode==='publish'?t("This schedule publishes to Facebook without a manual review."):t("The post will wait in your drafts until you choose to publish.")}</p><div id="schedule-error" class="form-error" role="alert"></div><div class="modal-actions">${id?`<button type="button" class="icon-btn danger" data-action="delete-schedule" data-id="${e(id)}" aria-label="${e(t("Delete schedule"))}">${icon('trash')}</button>`:''}<button type="button" class="btn secondary" data-action="close-modal">${e(t("Cancel"))}</button><button type="submit" class="btn primary">${icon('check')} ${e(t("Save schedule"))}</button></div></form>`);
}

document.addEventListener('submit', async event=> {
  const form=event.target;
  if (!['login-form','schedule-form','one-time-form','settings-form','prompt-form','upload-form','bot-form','source-form','post-type-form'].includes(form.id)) return;
  event.preventDefault();
  const data=new FormData(form);
  if(form.id==='upload-form') {await generateUpload();return;}
  if(form.id==='bot-form') {
    const errorTarget=()=>document.querySelector('#bot-error');
    try {
      const users=String(data.get('users')).split(/[\s,]+/).filter(Boolean);
      if(users.some(id=>!/^\d{1,20}$/.test(id))) throw new Error(t("Telegram user IDs contain only numbers. Add up to 20."));
      const value={revision:bot.revision};
      if(users.join(',')!==bot.users.join(','))value.users=users;
      if(String(data.get('model'))!==bot.model)value.model=String(data.get('model'));
      for(const name of ['TELEGRAM_BOT_TOKEN','OPENAI_API_KEY']) {const v=String(data.get(name)).trim();if(v)value[name]=v;}
      if(Object.keys(value).length===1) throw new Error(t("Change a setting or enter a replacement key to save."));
      botBusy=true;render();
      bot=await github.saveTelegram(value);botBusy=false;render();
      toast(t("Bot settings saved. They apply to the next message."));
    } catch(error) {botBusy=false;if(bot&&!document.querySelector('#bot-form [type=submit]')?.disabled)render();const target=errorTarget();if(target)target.textContent=t(sourceMessage(error.message));else toast(error.message,true);}
    return;
  }
  if(form.id==='login-form') {
    const submit=form.querySelector('[type=submit]');submit.disabled=true;submit.textContent=t("Opening your studio…");
    try {
      await github.connect(config.gateway,String(data.get('password')));
      state=await github.readState();signedIn=true;demo=false;form.reset();
      render();if(route()==='settings')loadSecrets();
    } catch(error) { signedIn=false;github.disconnect();login(error.message); }
  }
  if(form.id==='prompt-form') {
    if(!promptSnapshot || pending)return;
    const value=promptSnapshot.text.trim();
    if(!value||value.length>8000)return toast(t("Enter a prompt of 1–8,000 characters."),true);
    if(promptSnapshot.key==='news_selection')
      return command({action:'save_prompt',type:'news_selection',prompt:value,revision:promptSnapshot.revision},t("Saving your prompt…"),t("Prompt saved. New posts will use these instructions."));
    const type=promptSnapshot.postType,name=promptSnapshot.name.trim();
    if(!name||name.length>100)return toast(t(POST_TYPE_NAME_ERROR),true);
    if(nameTaken(name,type.id))return toast(t(DUPLICATE_ERROR),true);
    await command({action:'save_post_type',post_type_id:type.id,revision:promptSnapshot.revision,
      post_type:{name,format:type.format,prompt:value,source_id:type.format==='news'?null:promptSnapshot.source_id||null,
        ...(instagramReady()?{...(promptSnapshot.targets?{targets:promptSnapshot.targets}:{}),instagram_caption:type.format==='news'?null:promptSnapshot.instagram_caption}:{})}},
      t("Saving your prompt…"),t("Prompt saved. New posts will use these instructions."));
  }
  if(form.id==='post-type-form') {
    const name=String(data.get('name')).trim(),format=String(data.get('format'));
    const error=name&&name.length<=100?nameTaken(name,null)?DUPLICATE_ERROR:'':POST_TYPE_NAME_ERROR;
    if(error){document.querySelector('#post-type-error').textContent=t(error);return;}
    closeModal();
    await command({action:'save_post_type',post_type:{name,format}},t("Adding your post type…"),t("Post type added. Write its prompt and choose its source."));
  }
  if(form.id==='schedule-form') {
    try {
      const days=data.getAll('days').map(Number);
      if(!days.length) throw new Error(t("Choose at least one day."));
      new Intl.DateTimeFormat('en',{timeZone:data.get('timezone')}).format();
      const targets=data.getAll('targets');
      if(instagramReady()&&!targets.length) throw new Error(t("Choose Facebook, Instagram, or both."));
      const postType=postTypeList(state).find(item=>item.id===data.get('post_type_id'));
      if(!postType) throw new Error(t("Choose a post type for this schedule."));
      // Only a source other than the post type's own is saved, so the schedule follows its post type.
      const picked=data.get('source_id')||null;
      const sourceId=picked&&picked!==resolveSource(sourceList(state),postType.format,postType.source_id??null)?.id?picked:null;
      const schedule={name:data.get('name').trim(),type:postType.format,post_type_id:postType.id,time:data.get('time'),timezone:data.get('timezone'),mode:data.get('mode'),days,instructions:(data.get('instructions')||'').trim(),source_id:sourceId,enabled:state.schedules.find(s=>s.id===form.dataset.id)?.enabled??true,...(instagramReady()?{targets}:{})};
      const id=form.dataset.id;closeModal();
      await command({action:'save_schedule',schedule,schedule_id:id||undefined},t("Saving your schedule…"),t("Schedule saved"));
    } catch(error) {const target=document.querySelector('#schedule-error');if(target) target.textContent=t(sourceMessage(error.message));else toast(error.message,true);}
  }
  if(form.id==='source-form') {
    try {
      const name=String(data.get('name')).trim(),link=String(data.get('link')).trim(),kind=String(data.get('kind')),id=form.dataset.id;
      if(!name||name.length>100) throw new Error(NAME_ERROR);
      parseDriveFolder(link);
      const current=id?sourceList(state).find(s=>s.id===id):null;
      if(current&&current.kind!==kind) {const users=schedulesUsing(state,id);if(users.length)throw new Error(inUseMessage(users));}
      closeModal();
      await command({action:'save_source',source_id:id||undefined,source:{name,link,kind}},t("Saving your source…"),t("Source saved"));
    } catch(error) {const target=document.querySelector('#source-error');if(target)target.textContent=t(sourceMessage(error.message));else toast(error.message,true);}
  }
  if(form.id==='one-time-form') {
    try {
      const scheduled=inZone(data.get('date'),'Asia/Jerusalem');
      if(scheduled<=new Date()) throw new Error(t("Choose a time in the future."));
      closeModal();await command(draftCommand('schedule_draft',{scheduled_at:scheduled.toISOString()}),t("Scheduling your post…"),t("Post scheduled"));
    } catch(error) {const target=document.querySelector('#one-time-error');if(target)target.textContent=t(sourceMessage(error.message));else toast(error.message,true);}
  }
  if(form.id==='settings-form') {
    const submit=form.querySelector('[type=submit]');
    try {
      const values=Object.fromEntries([...data.entries()].map(([k,v])=>[k,v.trim()]).filter(([k,v])=>v&&(!form.elements[k].hasAttribute('data-setting')||v!==form.elements[k].defaultValue)));
      if(!Object.keys(values).length) throw new Error(t("Change a setting or enter a replacement credential to save."));
      if(values.GOOGLE_SERVICE_ACCOUNT_JSON) {const parsed=JSON.parse(values.GOOGLE_SERVICE_ACCOUNT_JSON);if(!parsed.private_key||!parsed.client_email||parsed.type!=='service_account')throw new Error(t("Enter a valid Google service account JSON file."));}
      if(values.OPENAI_BASE_URL) {
        try {const u=new URL(values.OPENAI_BASE_URL);if(!(u.protocol==='https:'||(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))||u.username||u.password||u.search||u.hash)throw 0;values.OPENAI_BASE_URL=`${u.protocol}//${u.host}${u.pathname.replace(/\/+$/,'')}`;}
        catch {throw new Error(t("The API base URL is not valid. Use an https:// address (http:// only for localhost)."));}
      }
      if(values.FB_PAGE_ID&&!/^\d+$/.test(values.FB_PAGE_ID)) throw new Error(t("The Facebook page ID should contain only numbers."));
      if(values.IG_USER_ID&&!/^\d+$/.test(values.IG_USER_ID)) throw new Error(t("The Instagram account ID should contain only numbers."));
      submit.disabled=true;submit.textContent=t("Saving securely…");document.querySelector('[data-language]').disabled=true;
      if(!demo) await github.saveSecrets(values);
      // The bot keeps its own copy of the OpenAI key (the gateway cannot read GitHub Secrets).
      if(!demo&&!cloud()&&(values.OPENAI_API_KEY||values.OPENAI_BASE_URL)) await github.saveTelegram({revision:(bot??await github.telegramStatus()).revision,...(values.OPENAI_API_KEY?{OPENAI_API_KEY:values.OPENAI_API_KEY}:{}),...(values.OPENAI_BASE_URL?{OPENAI_BASE_URL:values.OPENAI_BASE_URL}:{})}).then(next=>{bot=next;}).catch(()=>toast(t("The OpenAI key was saved, but the Telegram bot still has the old key. Update it in Settings → Telegram bot."),true));
      Object.keys(values).forEach(k=>secretNames.add(k));secretsLoaded=true;secretsError='';form.reset();
      const changedSettings=Object.fromEntries(Object.entries(values).filter(([name])=>form.elements[name].hasAttribute('data-setting')));
      if(demo&&Object.keys(changedSettings).length) state.connection_settings={values:{...state.connection_settings?.values,...changedSettings},updated_at:new Date().toISOString()};
      render();toast(demo?t("Credentials simulated. Nothing was saved."):(cloud()||local()?t("Credentials saved securely"):t("Credentials saved securely in GitHub Secrets")));
      if(!demo&&Object.keys(changedSettings).length) await command({action:'refresh'},t("Refreshing saved connection settings…"),t("Saved connection settings refreshed"));
    } catch(error) {const target=document.querySelector('#settings-error');if(target)target.textContent=t(sourceMessage(error.message));else toast(error.message,true);submit.disabled=false;submit.innerHTML=icon('check')+(" "+t("Save credentials"));document.querySelector('[data-language]').disabled=false;}
  }
});

document.addEventListener('invalid',event=> {
  if(event.target.setCustomValidity) event.target.setCustomValidity(t(event.target.validity.valueMissing?'Please fill out this field.':'Check this value and try again.'));
},true);

document.addEventListener('input',event=> {
  event.target.setCustomValidity?.('');
  if(event.target.id==='upload-description') {
    uploadDescription=event.target.value;
    document.querySelector('#upload-form [type=submit]').disabled=Boolean(pending||uploading||!selectedUpload||!uploadDescription.trim());
  }
  if(['prompt-text','post-type-name','post-type-source'].includes(event.target.id)&&promptSnapshot&&!pending) {
    const field={'prompt-text':'text','post-type-name':'name','post-type-source':'source_id'}[event.target.id];
    promptSnapshot[field]=event.target.value;
    rememberPromptEdit();
    const {text,name}=promptSnapshot;
    document.querySelector('#prompt-count').textContent=t('{count} / {limit} characters',{count:number(promptSnapshot.text.length),limit:number(8000)});
    document.querySelector('#prompt-state').textContent=t("Unsaved changes");
    document.querySelector('#prompt-form [type=submit]').disabled=!text.trim()||!name.trim();
    document.querySelector('[data-action="discard-prompt"]').disabled=false;
    document.querySelector('#prompt-preview').disabled=true;
  }
  if(event.target.id==='instagram-text'&&currentDraft()) {
    if(!editRevisions.has(selectedDraft))editRevisions.set(selectedDraft,editorSnapshot.revision);
    igEdits.set(selectedDraft,event.target.value);
    const igCaption=document.querySelector('#instagram-caption');if(igCaption)igCaption.innerHTML=instagramCaption(instagramFinalText(currentDraft()));
    const over=event.target.value.length>INSTAGRAM_CAPTION_LIMIT;
    document.querySelector('#instagram-text-count').textContent=t('{count} / {limit} characters',{count:number(event.target.value.length),limit:number(INSTAGRAM_CAPTION_LIMIT)});
    document.querySelector('#instagram-text-count').classList.toggle('over',over);
    document.querySelector('#instagram-limit-separate').textContent=over?t(tooLongForInstagram):'';
    document.querySelector('#edit-state').textContent=t("Unsaved changes");
  }
  if(event.target.id==='caption'&&currentDraft()) {
    if(!editRevisions.has(selectedDraft))editRevisions.set(selectedDraft,editorSnapshot.revision);
    edits.set(selectedDraft,event.target.value);editorSnapshot.text=event.target.value;
    const previewCaption=document.querySelector('#preview-caption');if(previewCaption)previewCaption.textContent=event.target.value;const igCaption=document.querySelector('#instagram-caption');if(igCaption)igCaption.innerHTML=instagramCaption(instagramFinalText(currentDraft()));
    const count=captionCount(currentDraft(),event.target.value);
    document.querySelector('#caption-count').textContent=count.text;
    document.querySelector('#caption-count').classList.toggle('over',count.over);
    const limit=document.querySelector('#instagram-limit');if(limit)limit.textContent=count.over?t(tooLongForInstagram):'';
    document.querySelector('#edit-state').textContent=t("Unsaved changes");
  }
});
document.addEventListener('change',event=> {
  if(event.target.id==='ai-model'&&!pending) {modelEdit={model:event.target.value,revision:modelSnapshotRevision};render();document.querySelector('#ai-model')?.focus();}
  if(['post-type-ig-lines','post-type-ig-separate'].includes(event.target.id)&&promptSnapshot&&!pending) {
    promptSnapshot.instagram_caption={separate:document.querySelector('#post-type-ig-separate').checked,lines:document.querySelector('#post-type-ig-lines').value};
    rememberPromptEdit();
  }
  if(event.target.name==='post-type-targets'&&promptSnapshot&&!pending) {
    const chosen=[...document.querySelectorAll('input[name="post-type-targets"]:checked')].map(input=>input.value);
    if(!chosen.length) {event.target.checked=true;document.querySelector('#post-type-target-error').textContent=t("Choose Facebook, Instagram, or both.");return;}
    promptSnapshot.targets=chosen;rememberPromptEdit();
  }
  if(event.target.id==='caption-style'&&!pending&&!uploading&&Object.hasOwn(captionStyles,event.target.value)) {
    selectedCaptionStyle=event.target.value;
    document.querySelector('#caption-style-hint').textContent=t(captionStyles[selectedCaptionStyle].description);
  }
  if(['media-upload','camera-photo','camera-video'].includes(event.target.id))selectUpload(event.target.files[0]);
  if(event.target.id==='replace-media')replaceMedia(event.target.files[0]);
  if(event.target.name==='draft-targets'&&currentDraft()&&!pending&&!uploading) {
    const chosen=[...document.querySelectorAll('input[name="draft-targets"]:checked')].map(input=>input.value);
    if(!chosen.length) {event.target.checked=true;document.querySelector('#target-error').textContent=t("Choose Facebook, Instagram, or both.");return;}
    if(!editRevisions.has(selectedDraft))editRevisions.set(selectedDraft,editorSnapshot.revision);
    targetEdits.set(selectedDraft,chosen);render();document.getElementById(event.target.id)?.focus();
  }
  if(event.target.name==='targets'&&event.target.closest('#schedule-form')&&!event.target.form.querySelector('input[name="targets"]:checked')) {
    event.target.checked=true;document.querySelector('#schedule-target-error').textContent=t("Choose Facebook, Instagram, or both.");
  }
  if(event.target.id==='schedule-type') {const type=postTypeList(state).find(item=>item.id===event.target.value);if(type)document.querySelector('#schedule-source').innerHTML=sourceOptions(type.format,type.source_id);}
  if(event.target.id==='post-source'&&!pending&&!uploading) selectedSources[composerType()?.id??selectedType]=event.target.value||null;
  if(event.target.id==='news-post-type'&&!pending&&!uploading) selectedNewsTypeId=event.target.value||null;
  if(event.target.id==='schedule-mode') document.querySelector('#mode-hint').textContent=event.target.value==='publish'?t("This schedule publishes to Facebook without a manual review."):t("The post will wait in your drafts until you choose to publish.");
});

for(const name of ['dragover','drop']) document.addEventListener(name,event=> {
  if(!event.target.closest('.upload-dropzone'))return;
  event.preventDefault();
  if(name==='drop')selectUpload(event.dataTransfer.files[0]);
});

document.addEventListener('click',async event=> {
  const navLink=event.target.closest('.nav-link[href]');
  if(navLink&&mobileNav) setMobileNav(false);
  const button=event.target.closest('[data-action]');
  if(!button||button.disabled) return;
  const action=button.dataset.action;
  if(uploading&&!['logout','menu','close-menu','cancel-upload'].includes(action))return;
  if(action==='toggle-secret') {
    const input=document.getElementById(button.dataset.target);
    const show=input.type==='password';input.type=show?'text':'password';
    button.textContent=show?t("Hide"):t("Show");button.setAttribute('aria-pressed',String(show));
    button.setAttribute('aria-label',t(show?'Hide {label} replacement':'Show {label} replacement',{label:input.labels[0].textContent.toLowerCase()}));
  }
  if(action==='refresh-settings') {
    const form=document.querySelector('#settings-form');
    if([...form.elements].some(input=>input.name&&input.value!==input.defaultValue))return toast(t("Save or clear your changes before refreshing saved values."));
    await command({action:'refresh'},t("Loading saved connection settings…"),t("Saved connection settings refreshed"));
  }
  if(action==='cancel-upload') {
    const replacing=uploading?.replace;uploading?.controller.abort();uploading=null;
    if(replacing){render();toast(t("Upload cancelled. You can try again."));}
    else{uploadError=t("Upload cancelled. You can try again.");render();}
  }
  if(action==='replace-media') {const input=document.getElementById('replace-media');input.value='';input.click();}
  if(action==='demo') {demo=true;signedIn=true;state=demoState();selectedDraft=null;selectedType='image';navigate('overview');}
  if(action==='logout') lockStudio();
  if(action==='settings-view') {
    settingsView=button.dataset.view;render();
    if(settingsView==='connections'&&!demo&&!secretsLoaded)loadSecrets();
    if(settingsView==='telegram'&&!demo)loadBot();
  }
  if(action==='edit-news-prompts') {settingsView='prompts';promptType=postTypeList(state).find(type=>type.format==='news')?.id??null;newsStage='news_selection';navigate('settings');}
  if(action==='bot-reload') {bot=null;render();await loadBot();}
  if(action==='bot-connect'||action==='bot-toggle') {
    botBusy=true;render();
    try {
      bot=action==='bot-connect'?await github.connectTelegram():await github.saveTelegram({revision:bot.revision,enabled:!bot.enabled});
      toast(action==='bot-connect'?t("The bot is connected to your studio."):bot.enabled?t("The bot is on."):t("The bot is paused."));
    } catch(error) {toast(error.message,true);}
    botBusy=false;render();
  }
  if(action==='check-connection') await command({action:'check_connection'},t("Testing the Facebook and Instagram connection…"),t("Connection test finished"));
  if(action==='test-openai') await command({action:'test_openai'},t("Testing the OpenAI server…"),t("OpenAI test finished"));
  if(action==='refresh-models') await command({action:'refresh_models'},t("Loading models from OpenAI…"),t("OpenAI model list refreshed"));
  if(action==='discard-model') {modelEdit=null;render();}
  if(action==='save-model') {
    const model=document.querySelector('#ai-model').value;
    if(model)await command({action:'save_model',model,revision:modelSnapshotRevision},t("Checking and saving your model…"),t("Model saved for all future posts"));
  }
  if(action==='prompt-type') {promptType=button.dataset.id;newsStage='caption';render();}
  if(action==='prompt-stage') {newsStage=button.dataset.stage;render();}
  if(action==='default-prompt'&&promptSnapshot) {
    const {key,postType,name,source_id,revision}=promptSnapshot;
    const text=key==='news_selection'?defaultPrompts.news_selection:defaultPrompts[postType.format];
    promptEdits.set(key,key==='news_selection'?{text,revision}:{text,name,source_id,revision});render();
  }
  if(action==='discard-prompt'&&promptSnapshot) {promptEdits.delete(promptSnapshot.key);render();}
  if(action==='new-post-type') postTypeModal();
  if(action==='delete-post-type') {
    const type=postTypeList(state).find(item=>item.id===button.dataset.id);
    if(!type)return;
    const users=schedulesUsingPostType(state,type.id);
    if(users.length) modal(e(t("This post type is still in use")),e(postTypeInUse(users)),`<div class="modal-actions"><button class="btn primary" data-action="close-modal">${e(t("Got it"))}</button></div>`);
    else modal(e(t("Delete this post type?")),e(t('“{name}” and its prompt will be removed. Posts you already made are not changed.',{name:postTypeLabel(type)})),`<div class="modal-actions"><button class="btn secondary" data-action="close-modal">${e(t("Keep post type"))}</button><button class="btn danger-solid" data-action="confirm-delete-post-type" data-id="${e(type.id)}">${e(t("Delete post type"))}</button></div>`);
  }
  if(action==='confirm-delete-post-type') {const id=button.dataset.id;closeModal();await command({action:'delete_post_type',post_type_id:id},t("Deleting your post type…"),t("Post type deleted"));}
  if(action==='menu') setMobileNav(!mobileNav);
  if(action==='close-menu') setMobileNav(false);
  if(action==='source-mode') {sourceMode=button.dataset.mode;if(sourceMode==='news')selectedType='news';else if(selectedType==='news')selectedType=sourceMode==='upload'&&selectedUpload?selectedUpload.details.type:'image';uploadError='';render();}
  if(action==='capture-photo'||action==='capture-video') {
    if(pending||uploading)return;
    const input=document.getElementById(action==='capture-photo'?'camera-photo':'camera-video');
    input.value='';
    input.click();
  }
  if(action==='remove-upload') {clearUpload();uploadError='';render();}
  if(action==='new') {selectedDraft=null;selectedType=button.dataset.type||'image';selectedPostTypeId=null;sourceMode=selectedType==='news'?'news':'library';navigate('create');}
  if(action==='type') {selectedType=button.dataset.type;selectedPostTypeId=button.dataset.id||null;selectedDraft=null;render();}
  if(action==='open-draft') {selectedDraft=button.dataset.id;selectedType=currentDraft().type;sourceMode=selectedType==='news'?'news':sourceMode==='news'?'library':sourceMode;navigate('create');}
  if(action==='generate') {
    // The draft records its post type; the source starts as the post type's and can be changed.
    const type=sourceMode==='news'?newsType():composerType();
    await command({action:'generate',type:sourceMode==='news'?'news':selectedType,caption_style:selectedCaptionStyle,...(type?{post_type_id:type.id}:{}),
    ...(sourceMode==='library'?{source_id:resolveSource(sourceList(state),selectedType,composerSource(type))?.id}:{})},t(sourceMode==='news'?"Searching news and preparing your post…":"Creating your draft…"),t("Your draft is ready to review"));
  }
  if(action==='ig-separate'||action==='ig-shared') {
    const draft=currentDraft();
    if(!editRevisions.has(selectedDraft))editRevisions.set(selectedDraft,editorSnapshot.revision);
    igEdits.set(selectedDraft,action==='ig-separate'?draftText(draft):'');render();
  }
  if(action==='revert-edits') {igEdits.delete(selectedDraft);edits.delete(selectedDraft);targetEdits.delete(selectedDraft);editRevisions.delete(selectedDraft);render();}
  if(action==='save-draft') await command(draftCommand('save_draft'),t("Saving your draft…"),t("Draft saved"));
  if(action==='publish') {
    const draft=currentDraft(),targets=draftTargets(draft),both=targets.length===2,ig=targets.includes('instagram');
    const tooLong=ig&&instagramFinalText(draft).length>INSTAGRAM_CAPTION_LIMIT;
    const description=demo?(ig?t("This is a demo. Nothing will be sent to Facebook or Instagram."):t("This is a demo. No post will be sent to Facebook."))
      :both?t("This publishes the selected media and the caption shown in your preview to Alfred Kour’s Facebook page and Instagram account.")
      :ig?t("This publishes the selected media and the caption shown in your preview to Alfred Kour’s Instagram account.")
      :t("This publishes the selected media and the caption shown in your preview to Alfred Kour’s Facebook page.");
    const label=demo?t("Simulate publishing"):both?t("Publish to Facebook and Instagram"):ig?t("Publish to Instagram"):t("Publish to Facebook");
    modal(t("Ready for your audience?"),description,`<div class="publish-summary">${typeIcon(draft.type)}<strong>${e(draft.source.name)}</strong></div><div class="network-badges publish-networks">${targets.map(network=>`<span class="network-badge" data-network="${network}">${networkIcon(network)} ${networkNames[network]}</span>`).join('')}</div>${tooLong?`<p class="form-error" role="alert">${e(t(tooLongForInstagram))}</p>`:''}<div class="modal-actions"><button class="btn secondary" data-action="close-modal">${e(t("Keep editing"))}</button><button class="btn primary" data-action="confirm-publish" ${tooLong?'disabled':''}>${icon('send')} ${label}</button></div>`);
  }
  if(action==='confirm-publish') {closeModal();const payload=draftCommand('publish');await command(payload,t("Publishing your post…"),t(publishSuccess(payload.targets??['facebook'])));}
  if(action==='delete-draft') modal(t("Let this idea go?"),t("This deletes the draft and cancels its scheduled publication."),`<div class="modal-actions"><button class="btn secondary" data-action="close-modal">${e(t("Keep draft"))}</button><button class="btn danger-solid" data-action="confirm-delete-draft">${e(t("Delete draft"))}</button></div>`);
  if(action==='confirm-delete-draft') {closeModal();const payload=draftCommand('delete_draft');selectedDraft=null;await command(payload,t("Deleting your draft…"),t("Draft deleted"));}
  if(action==='schedule-draft') {
    const future=new Date(Date.now()+3600000);const p=zonedParts(future,'Asia/Jerusalem');
    modal(t("Give this post its moment."),t("Choose a time in Israel. Your post will publish at the next schedule check after that time."),`<form id="one-time-form"><label for="post-date">${e(t("Date & time · Asia/Jerusalem"))}</label><input id="post-date" name="date" type="datetime-local" value="${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}" required /><div id="one-time-error" class="form-error" role="alert"></div><div class="modal-actions"><button class="btn secondary" type="button" data-action="close-modal">${e(t("Cancel"))}</button><button class="btn primary" type="submit">${icon('calendar')} ${e(t("Schedule post"))}</button></div></form>`);
  }
  if(action==='cancel-draft') await command(draftCommand('cancel_draft'),t("Updating your draft…"),t("Post moved back to drafts"));
  if(action==='run-due') {
    if(!demo){await sync();if(!signedIn)return;}
    const tasks=dueTasks(state);
    modal(t("Run due tasks now?"),demo?t("This is a demo. No post will be sent to Facebook."):t("Due posts set to publish will be sent to Facebook. Draft-only tasks will prepare a draft for review."),
      `${tasks.length?`<div class="run-due-list">${tasks.map(task=>`<div class="run-due-item">${typeIcon(task.type)}<div><strong>${e(task.name)}</strong><span>${e(formatDate(task.date))} · ${task.mode==='draft'?t("Prepare a draft"):task.kind==='draft'?t("Publish saved post"):t("Generate and publish")}</span></div></div>`).join('')}</div>`:`<p class="field-hint">${e(t("No tasks are currently due. You can still request a fresh check."))}</p>`}<p class="field-hint">${e(cloud()?t("The check uses your saved schedules when it starts. Paused, future, and expired recurring tasks are not forced to run. The check usually finishes within a minute."):t("The check uses your saved schedules when it starts. Paused, future, and expired recurring tasks are not forced to run. GitHub may take a few minutes to start and finish the check."))}</p><div class="modal-actions"><button class="btn secondary" data-action="close-modal">${e(t("Cancel"))}</button><button class="btn primary" data-action="confirm-run-due">${icon('send')} ${demo?t("Simulate due tasks"):t("Run due tasks")}</button></div>`);
  }
  if(action==='confirm-run-due') {closeModal();await command({action:'run_due'},t("Running due tasks…"),t("Schedule check finished. Review the results in Schedule and Activity."));}
  if(action==='recover-missed') {
    await command({action:'recover_missed',missed_id:button.dataset.id||undefined,schedule_id:button.dataset.scheduleId,slot:button.dataset.slot},t("Preparing the missed draft…"),t("The missed run is ready to review."));
  }
  if(action==='new-source') sourceModal();
  if(action==='edit-source') sourceModal(button.dataset.id);
  if(action==='delete-source') {
    const source=sourceList(state).find(s=>s.id===button.dataset.id);
    if(!source)return;
    const users=schedulesUsing(state,source.id);
    if(users.length) modal(e(t("This source is still in use")),e(inUseMessage(users)),`<div class="modal-actions"><button class="btn primary" data-action="close-modal">${e(t("Got it"))}</button></div>`);
    else modal(e(t("Delete this source?")),e(t('New posts will no longer be picked from “{name}”. The Google Drive folder itself is not changed.',{name:source.name})),`<div class="modal-actions"><button class="btn secondary" data-action="close-modal">${e(t("Keep source"))}</button><button class="btn danger-solid" data-action="confirm-delete-source" data-id="${e(source.id)}">${e(t("Delete source"))}</button></div>`);
  }
  if(action==='confirm-delete-source') {const id=button.dataset.id;closeModal();await command({action:'delete_source',source_id:id},t("Deleting your source…"),t("Source deleted"));}
  if(action==='new-schedule') scheduleModal();
  if(action==='edit-schedule') scheduleModal(button.dataset.id);
  if(action==='toggle-schedule') {const s=state.schedules.find(s=>s.id===button.dataset.id);await command({action:'toggle_schedule',schedule_id:s.id,enabled:!s.enabled},t("Updating your schedule…"),s.enabled?t("Schedule paused"):t("Schedule resumed"));}
  if(action==='delete-schedule') {const id=button.dataset.id;modal(t("Remove this schedule?"),t("Future recurring runs will stop. Drafts already created will stay in your workspace."),`<div class="modal-actions"><button class="btn secondary" data-action="close-modal">${e(t("Keep schedule"))}</button><button class="btn danger-solid" data-action="confirm-delete-schedule" data-id="${e(id)}">${e(t("Delete schedule"))}</button></div>`);}
  if(action==='confirm-delete-schedule') {const id=button.dataset.id;closeModal();await command({action:'delete_schedule',schedule_id:id},t("Removing your schedule…"),t("Schedule removed"));}
  if(action==='close-modal') closeModal();
  if(action==='filter') {activityFilter=button.dataset.filter;render();}
  if(action==='refresh') {if(!demo){await sync();render();if(!signedIn)return;}await command({action:'refresh'},t("Checking publication status…"),t("Publication status refreshed"));}
  if(action==='refresh-stats') {if(!demo){await sync();render();if(!signedIn)return;}await command({action:'refresh_stats'},t("Fetching Instagram stats…"),t("Instagram stats refreshed"));}
  if(action==='watch-video') {
    const draft=state.drafts.find(d=>d.id===button.dataset.id)||currentDraft();
    if(draft?.source.upload_id){await watchUpload(draft);return;}
    const id=draft?.source.id;
    if(/^[\w-]+$/.test(id)) modal(t("Your selected video"),t("Playback uses your Google Drive access."),`<iframe class="drive-player" src="https://drive.google.com/file/d/${e(id)}/preview" title="${e(t("Selected video from Google Drive"))}" allow="fullscreen" referrerpolicy="no-referrer"></iframe>`);
  }
});

window.addEventListener('hashchange',()=> {setMobileNav(false,false);render();window.scrollTo(0,0);if(route()==='settings'&&signedIn&&!demo&&!secretsLoaded)loadSecrets();if(route()==='settings'&&settingsView==='telegram'&&signedIn&&!demo&&!bot)loadBot();});
async function loadSecrets() {
  try {secretNames=await github.secretsStatus();secretsLoaded=true;}catch(error){secretsError=error.message;}
  if(signedIn&&route()==='settings'&&settingsView==='connections') {
    document.querySelectorAll('[data-secret]').forEach(el=> {
      const exists=secretNames.has(el.dataset.secret);el.textContent=exists?t("Configured"):t("Not configured");el.classList.toggle('set',exists);
    });
    document.querySelector('#settings-error').textContent=t(sourceMessage(secretsError));
  }
}
bindLanguagePicker(changeLanguage, () => setMobileNav(false, false));
setInterval(sync,8000);
setInterval(updatePending,1000);
try {config=await fetch('./config.json',{cache:'no-store'}).then(r=>r.json());}catch{/* login reports a missing connection configuration */}
// The home-server build ships the old config.json; off GitHub Pages use the same-origin local settings.
if(!config.backend&&!location.hostname.endsWith('github.io')){try{const c=await fetch('./config.local.json',{cache:'no-store'});if(c.ok)config=await c.json();}catch{/* keep config.json */}}
render();
