"use client";

import Image from "next/image";
import {
  ArrowDownToLine, ArrowDownRight, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, Check, ChevronRight,
  CircleAlert, FolderOpen, Globe2, Images, LayoutGrid, Link2, LoaderCircle, Maximize2, Menu,
  MousePointer2, Palette, Pencil, Plus, RefreshCw, Smartphone, Sparkles, Trash2, WandSparkles, X,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Conversation, ConversationContent } from "@/components/ai-elements/conversation";
import { demoId, demoUrl, seedCampaign } from "@/lib/demo";
import { stageNames } from "@/lib/presentation";
import { isCreativeAsset, type CampaignSummary, type ClientCampaign, type StudioEvent, type Variant } from "@/lib/types";

type View = "campaigns" | "campaign" | "brands" | "archive";
type Dialog = "new" | "edit" | "preview" | null;
type Workspace = { campaign: ClientCampaign | null; campaigns: CampaignSummary[]; liveEnabled: boolean };
const seed = seedCampaign();
const initial = {
  ...seed, variants: seed.variants.map((item) => ({ ...item, createdAt: "" })), createdAt: "", updatedAt: "",
};
const sample: CampaignSummary = {
  id: demoId, name: "Loopy Cases", stage: "review", status: "ready", domain: initial.domain, url: demoUrl,
  updatedAt: "", mode: "demo", variantCount: 1, image: initial.variants[0].image,
};
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function PloyMark({ size = 22 }: { size?: number }) {
  return <svg aria-hidden="true" viewBox="0 0 32 32" width={size} height={size} fill="none">
    <path d="M5 15.2 15.1 5H27v11.9L16.8 27H5V15.2Z" fill="currentColor" />
    <path d="m16 5 .1 10.9L5 27M27 5 16.1 15.9 27 16" stroke="var(--mark-detail,#6b4bd9)" strokeWidth="2.7" strokeLinejoin="round" />
  </svg>;
}

function Avatar() { return <span className="agent-avatar"><Sparkles size={15} /></span>; }

function Modal({ label, close, children }: { label: string; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="dialog" aria-label={label}
    onCancel={(event) => { event.preventDefault(); close(); }}
    onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
    <div className="dialog-inner">
      <div className="dialog-heading"><h2>{label}</h2><button className="icon-button" type="button" onClick={close} aria-label="Close dialog"><X size={20} /></button></div>
      {children}
    </div>
  </dialog>;
}

function BrandCard({ campaign, expanded = false, onExpand }: {
  campaign: ClientCampaign; expanded?: boolean; onExpand?: () => void;
}) {
  const brand = campaign.brand;
  if (!brand) return null;
  const visuals = campaign.assets.filter(isCreativeAsset);
  const usingScreenshot = visuals.some((item) => item.kind === "screenshot");
  const logo = campaign.assets.find((item) => item.id === brand.logoId);
  return <section className="brand-card" aria-label={brand.name + " brand kit"}>
    <div className="brand-card-top">
      <span className="brand-icon"><Palette size={17} /></span>
      <div><h3>{brand.name}</h3><p>Brand kit · {usingScreenshot ? "Website screenshot" :
        visuals.length + " product " + (visuals.length === 1 ? "photo" : "photos")}</p></div>
      {onExpand && <button className="icon-button brand-open" onClick={onExpand} type="button" aria-label="Open brand kit"><ArrowUpRight size={17} /></button>}
    </div>
    <div className="brand-card-data">
      <div><span className="field-label">Brand voice <span className="inferred">Inferred</span></span><p>{brand.tone || "Gathering brand signals"}</p></div>
      <div><span className="field-label">Palette</span><div className="swatches">{brand.colors.map((color) =>
        <span key={color} style={{ backgroundColor: color }} title={color} aria-label={color} />)}</div></div>
    </div>
    {expanded && <div className="brand-details">
      {logo?.path && <div><span className="field-label">Store logo</span><Image unoptimized width={180} height={48} className="store-logo" src={logo.path} alt={brand.name + " logo"} /></div>}
      <div><span className="field-label">Value proposition</span><p>{brand.value}</p></div>
      <div><span className="field-label">Audience <span className="inferred">Inferred</span></span><p>{brand.audience}</p></div>
      <div><span className="field-label">Source-backed facts</span>
        {brand.facts.length ? <ul>{brand.facts.map((item) =>
          <li key={item.text}><a href={item.url} target="_blank" rel="noreferrer">{item.text} <ArrowUpRight size={13} /></a></li>)}</ul>
          : <p>No source-backed claims were recorded.</p>}</div>
      <div><span className="field-label">Creative assets</span>
        <div className="asset-grid">{visuals.map((visual) => visual.path &&
          <a key={visual.id} href={visual.url} target="_blank" rel="noreferrer" title={visual.label}>
            <Image unoptimized width={150} height={150} src={visual.path} alt={visual.label} /><span>{visual.label}</span>
          </a>)}</div>
      </div>
    </div>}
  </section>;
}

function Stepper({ campaign }: { campaign: ClientCampaign }) {
  const index = campaign.stage === "collect" || campaign.stage === "research" ? 0
    : campaign.stage === "idea" || campaign.stage === "generate" ? 1 : 2;
  const steps = [
    { label: "Research", hint: "Brand & products", icon: Globe2 },
    { label: "Generate", hint: "Creative direction", icon: WandSparkles },
    { label: "Review", hint: "Feedback & approval", icon: MousePointer2 },
  ];
  return <ol className="stepper" aria-label="Campaign progress">{steps.map(({ label, hint, icon: Icon }, step) => {
    const complete = step < index || campaign.stage === "approved";
    const current = step === index && !complete;
    return <li key={label} aria-current={current ? "step" : undefined} className={current ? "current" : ""}>
      <span className={"step-icon " + (complete ? "complete" : "")}>{complete ? <Check size={15} strokeWidth={2.7} /> : <Icon size={17} />}</span>
      <span><strong>{label}</strong><small>{hint}</small></span>
      {step < steps.length - 1 && <ChevronRight className="step-next" size={15} />}
    </li>;
  })}</ol>;
}

function StageMessage({ campaign }: { campaign: ClientCampaign }) {
  if (campaign.stage === "approved") return <p>Your approved creative is saved in the archive. You can download it from the preview.</p>;
  if (campaign.stage === "review") return <p>I drafted a portrait ad around <strong>{campaign.variants.at(-1)?.angle.toLowerCase()}.</strong> Review the draft, edit the copy, or tell me what you’d like to change.</p>;
  if (campaign.brand?.productLine) return <p>{campaign.assets.some((asset) => asset.kind === "screenshot")
    ? "I captured the public website for the creative and pulled together the brand signals."
    : "I’ve pulled together the brand signals and found product photography for the first creative."}</p>;
  return <p>I’ll look for campaign imagery, brand cues, and source-backed selling points.</p>;
}

export function Studio() {
  const [activeCampaign, setCampaign] = useState<ClientCampaign | null>(initial);
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([sample]);
  const [view, setView] = useState<View>("campaign");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [deletion, setDeletion] = useState<Pick<CampaignSummary, "id" | "name"> | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [ready, setReady] = useState(false);
  const [live, setLive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [url, setUrl] = useState("");
  const [headline, setHeadline] = useState("");
  const [cta, setCta] = useState("");
  const [variantId, setVariantId] = useState<string>();
  const locked = useRef(false);

  const campaign = activeCampaign ?? initial;
  const selected = campaign.variants.find((item) => item.id === variantId)
    ?? campaign.variants.find((item) => item.id === campaign.approvedId) ?? campaign.variants.at(-1);
  const screenshotCreative = campaign.assets.some((asset) => asset.id === selected?.photoId && asset.kind === "screenshot");
  const currentMode = campaign.mode === "demo";
  const title = campaign.brand?.name ?? campaign.domain;
  const canReview = ready && !busy && campaign.stage === "review" && Boolean(selected);
  const approved = campaign.stage === "approved";
  const failed = campaign.status === "failed";
  const archive = campaigns.filter((item) => item.variantCount > 0);
  const showChatProgress = busy && !["review", "approved"].includes(campaign.stage);
  const latestFeedback = campaign.pendingFeedback ?? campaign.variants.at(-1)?.feedback;

  function clearCampaign() {
    setCampaign(null);
    setVariantId(undefined);
    localStorage.removeItem("ploy-current-campaign");
  }

  function accept(next: ClientCampaign, resetVariant = true) {
    setCampaign(next);
    if (resetVariant) setVariantId(undefined);
    localStorage.setItem("ploy-current-campaign", next.id);
    const recent: CampaignSummary = {
      id: next.id, domain: next.domain, url: next.url, stage: next.stage, status: next.status, mode: next.mode, updatedAt: next.updatedAt,
      name: next.brand?.name ?? next.domain, variantCount: next.variants.length,
      image: (next.variants.find((variant) => variant.id === next.approvedId) ?? next.variants.at(-1))?.image, approvedId: next.approvedId,
    };
    setCampaigns((items) => {
      const index = items.findIndex((item) => item.id === next.id);
      if (index !== -1 && items[index].updatedAt === next.updatedAt && items[index].stage === next.stage) return items;
      return [recent, ...items.filter((item) => item.id !== next.id)];
    });
  }

  async function workspace(id?: string) {
    const response = await fetch("/api/studio" + (id ? "?id=" + id : ""), { cache: "no-store" });
    const data = await response.json() as Workspace & { error?: string };
    if (!response.ok) throw new Error(data.error ?? "Workspace unavailable.");
    setReady(true);
    setCampaigns(data.campaigns);
    setLive(data.liveEnabled);
    if (data.campaign) accept(data.campaign);
    else {
      clearCampaign();
      setView((current) => current === "campaign" ? "campaigns" : current);
    }
    return data.campaign;
  }

  async function post<T>(body: object): Promise<T> {
    const response = await fetch("/api/studio", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const data = await response.json() as T & { error?: string };
    if (!response.ok) throw new Error(data.error || "Could not save your changes.");
    return data;
  }

  async function mutate(body: object) {
    const data = await post<{ campaign: ClientCampaign }>(body);
    accept(data.campaign);
    return data.campaign;
  }

  async function stream(body: object) {
    const response = await fetch("/api/studio", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    if (!response.ok || !response.body) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.error || "The workflow could not run.");
    }
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    let result: ClientCampaign | undefined;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line) continue;
          const event = JSON.parse(line) as StudioEvent;
          if (event.type === "progress") setProgress(event.message);
          if (event.type === "error") throw new Error(event.message);
          if (event.type === "campaign") { result = event.campaign; accept(result); }
        }
      }
    } finally { reader.releaseLock(); }
    if (!result) throw new Error("The update was interrupted. Resume from the last saved stage.");
    return result;
  }

  async function run(next: ClientCampaign | null, retry = false, fallback = false) {
    let first = true;
    while (next && next.stage !== "review" && next.stage !== "approved") {
      if (next.status === "failed" && !(first && retry)) return;
      setProgress(stageNames[next.stage]);
      const result = await stream({ action: first && fallback ? "fallback" : "step", id: next.id, stage: next.stage });
      first = false;
      if (result.status === "running") await delay(1600);
      next = result;
    }
  }

  async function perform(callback: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try { await callback(); }
    catch (issue) { setError(issue instanceof Error ? issue.message : "Something went wrong."); }
    finally {
      locked.current = false;
      setBusy(false);
      setProgress("");
    }
  }

  useEffect(() => {
    const startup = setTimeout(() => {
      void perform(async () => {
        const saved = localStorage.getItem("ploy-current-campaign") ?? undefined;
        await run(await workspace(saved));
      });
    }, 0);
    return () => clearTimeout(startup);
    // The workspace is hydrated once per page load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openCampaign(id: string) {
    setMobileNav(false);
    void perform(async () => {
      const next = await workspace(id);
      if (next?.id !== id) {
        setView("campaigns");
        throw new Error("This campaign is no longer available.");
      }
      setView("campaign");
      setFeedback("");
      await run(next);
    });
  }

  function navigate(target: View) {
    setView(target);
    setMobileNav(false);
  }

  async function create(event?: FormEvent, demo = false) {
    event?.preventDefault();
    await perform(async () => {
      const next = await mutate({ action: "create", url: demo ? demoUrl : url, demo });
      setDialog(null);
      setUrl("");
      setView("campaign");
      setFeedback("");
      await run(next);
    });
  }

  function showNew() { setError(""); setUrl(""); setDialog("new"); }

  function confirmDeletion(item: Pick<CampaignSummary, "id" | "name">) {
    setError("");
    setDeletion(item);
  }

  function removeCampaign(event: FormEvent) {
    event.preventDefault();
    if (!deletion) return;
    const { id } = deletion;
    void perform(async () => {
      await post({ action: "delete", id });
      setCampaigns((items) => items.filter((item) => item.id !== id));
      if (activeCampaign?.id === id) clearCampaign();
      setDeletion(null);
      setView("campaigns");
    });
  }

  function review(action: "feedback" | "approve" | "reopen", note?: string) {
    if (action === "feedback" && !note?.trim()) return;
    void perform(async () => {
      const next = await mutate({ action, id: campaign.id, variantId: selected?.id, feedback: note });
      if (action === "feedback") { setFeedback(""); await run(next); }
    });
  }

  function openEdit(variant: Variant) {
    setHeadline(variant.headline);
    setCta(variant.cta);
    setDialog("edit");
  }

  async function edit(event: FormEvent) {
    event.preventDefault();
    await perform(async () => {
      await stream({ action: "edit", id: campaign.id, variantId: selected?.id, headline, cta });
      setDialog(null);
    });
  }

  function selectVariant(item: Variant) { setVariantId(item.id); }

  return <div className="studio">
    {mobileNav && <button className="nav-scrim" aria-label="Close navigation" onClick={() => setMobileNav(false)} />}
    <aside className={"sidebar " + (mobileNav ? "sidebar-visible" : "")}>
      <button className="wordmark" onClick={() => navigate("campaigns")} aria-label="Ploy Ad Studio">
        <span className="wordmark-symbol"><PloyMark size={26} /></span><span>Ploy <em>Ad Studio</em></span>
      </button>
      <button className="button sidebar-new" onClick={showNew}><Plus size={17} /> New campaign</button>
      <span className="sidebar-label">Workspace</span>
      <nav aria-label="Workspace">
        <button className={view === "campaign" || view === "campaigns" ? "nav-active" : ""} onClick={() => navigate("campaigns")}><LayoutGrid size={18} /> Campaigns</button>
        <button className={view === "brands" ? "nav-active" : ""} onClick={() => navigate("brands")}><Palette size={18} /> Brand kits</button>
        <button className={view === "archive" ? "nav-active" : ""} onClick={() => navigate("archive")}><FolderOpen size={18} /> Archive</button>
      </nav>
      <span className="sidebar-label recent-label">Recent campaigns</span>
      <div className="recent-campaigns">
        {campaigns.slice(0, 7).map((item) => <button type="button" key={item.id} disabled={busy}
          className={view === "campaign" && campaign.id === item.id ? "recent-active" : ""} onClick={() => openCampaign(item.id)}>
          <span className={"recent-dot " + (item.stage === "approved" ? "recent-approved" : "")} />
          <span>{item.name}</span>
        </button>)}
      </div>
      <div className="sidebar-footer"><span className="workspace-avatar">S</span><div><strong>Studio workspace</strong><small>{live ? "Live research enabled" : "Demo workspace"}</small></div></div>
    </aside>

    <main className="main-shell">
      <header className="topbar">
        <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileNav(true)}><Menu size={21} /></button>
        <div className="breadcrumb"><LayoutGrid size={16} /><span>Workspace</span><ChevronRight size={14} />
          <button onClick={() => navigate(view === "campaign" ? "campaigns" : view)}>{view === "brands" ? "Brand kits" : view === "archive" ? "Archive" : "Campaigns"}</button>
          {view === "campaign" && activeCampaign && <><ChevronRight size={14} /><strong>{title}</strong></>}
        </div>
        <div className="top-status"><span className={busy ? "signal signal-working" : "signal"} />
          <span>{busy ? "Working" : ready ? "Workspace synced" : error ? "Connection unavailable" : "Connecting"}</span></div>
      </header>

      <div className="main-content">
        {error && <div className="alert global-alert" role="alert"><CircleAlert size={18} /><span>{error}</span>
          {!ready && <button className="text-button" onClick={() => perform(async () => { await run(await workspace()); })}>Reconnect</button>}
          {view === "campaign" && activeCampaign && ready && !busy && !failed && campaign.stage !== "review" && campaign.stage !== "approved" &&
            <button className="text-button" onClick={() => perform(() => run(campaign))}>Resume</button>}
          <button className="icon-button" aria-label="Dismiss error" onClick={() => setError("")}><X size={16} /></button></div>}

        {view === "campaigns" && <div className="secondary-page">
          <div className="page-head campaign-list-head">
            <div className="page-heading"><h1>Campaigns</h1><p>{campaigns.length} {campaigns.length === 1 ? "campaign" : "campaigns"}</p></div>
            <button className="button primary" onClick={showNew}><Plus size={16} /> New campaign</button>
          </div>
          {campaigns.length ? <ul className="panel campaign-list" aria-label="All campaigns">
            {campaigns.map((item) => <li className="campaign-row" key={item.id}>
              <button className="campaign-open" onClick={() => openCampaign(item.id)} disabled={busy}>
                <span className="campaign-thumb">
                  {item.image ? <Image unoptimized width={36} height={48} src={item.image} alt="" /> : <LayoutGrid size={17} />}
                </span>
                <span className="campaign-row-title"><strong>{item.name}</strong>
                  <small>{item.mode === "demo" ? "Sample campaign" : item.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</small></span>
                {item.updatedAt && <time dateTime={item.updatedAt}>
                  {new Date(item.updatedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                </time>}
                <span className={"status-badge " + (item.stage === "approved" ? "approved" : "")}>
                  {item.status === "failed" ? "Needs attention" : item.stage === "approved" ? "Approved" : item.stage === "review" ? "In review" : "In progress"}
                </span>
              </button>
              <button className="icon-button delete-icon" onClick={() => confirmDeletion(item)} disabled={!ready || busy}
                aria-label={"Delete " + item.name} title={"Delete " + item.name}><Trash2 size={17} /></button>
            </li>)}
          </ul> : <div className="panel empty-list"><LayoutGrid size={28} /><p>No campaigns yet. Start with a store or product URL.</p></div>}
        </div>}

        {view === "campaign" && activeCampaign && <>
          <div className="page-head">
            <div className="page-heading">
              <div className="eyebrow"><span className="eyebrow-line" /> CREATIVE STUDIO</div>
              <h1>{title}</h1>
              <a href={campaign.url} target="_blank" rel="noreferrer" className="store-link"><Globe2 size={15} /> {campaign.domain} <ArrowUpRight size={14} /></a>
            </div>
            <div className="page-badges">
              {currentMode && <span className="status-badge sample-badge">Sample campaign</span>}
              <span className={"status-badge " + (approved ? "approved" : "")}><span />
                {approved ? "Approved" : campaign.stage === "review" ? "In review" : failed ? "Needs attention" : "In progress"}</span>
              <button className="icon-button delete-icon" onClick={() => confirmDeletion({ id: campaign.id, name: title })}
                disabled={!ready || busy} aria-label={"Delete " + title} title={"Delete " + title}><Trash2 size={17} /></button>
            </div>
          </div>
          <Stepper campaign={campaign} />
          <div className="workspace-grid">
            <section className="panel chat-panel" aria-label="Creative assistant">
              <header className="panel-header">
                <Avatar /><div><h2>Creative assistant</h2><p>Campaign conversation</p></div>
                <span className="panel-status"><span /> {approved ? "Complete" : busy ? "Working" : "Ready"}</span>
              </header>

              <Conversation key={campaign.id} className="chat-scroll" aria-label="Campaign conversation">
                <ConversationContent className="thread">
                  <div className="thread-date"><span /> Campaign started <span /></div>
                  <div className="user-message"><span>Create an ad for my store</span>
                    <a href={campaign.url} target="_blank" rel="noreferrer"><Link2 size={14} /> {campaign.domain} <ArrowUpRight size={13} /></a></div>
                  <div className="agent-message"><Avatar /><div>
                    <span className="message-author">Ploy assistant</span>
                    <StageMessage campaign={campaign} />
                    {campaign.brand?.productLine && <BrandCard campaign={campaign} onExpand={() => navigate("brands")} />}
                  </div></div>

                  {latestFeedback && <div className="user-message feedback-message">{latestFeedback}</div>}
                  {latestFeedback && campaign.stage === "review" &&
                    <div className="agent-message compact-message"><Avatar /><div><span className="message-author">Ploy assistant</span><p>Your revised creative is ready.</p></div></div>}
                  {showChatProgress && <div className="workflow-note" role="status"><LoaderCircle className="spin" size={16} /> {progress || stageNames[campaign.stage]}</div>}
                  {failed && <div className="alert" role="alert"><CircleAlert size={18} /><div><strong>{stageNames[campaign.stage]} paused</strong><p>{campaign.error}</p>
                    <div className="retry-actions">
                      <button className="text-button" disabled={busy} onClick={() => perform(() => run(campaign, true))}>Retry stage</button>
                      {campaign.stage === "generate" && <button className="text-button" disabled={busy} onClick={() => perform(() => run(campaign, true, true))}>Use studio background</button>}
                    </div></div></div>}
                </ConversationContent>
              </Conversation>

              <div className="composer-area">
                {canReview && <div className="suggestions" aria-label="Suggested feedback">
                  {["Try a shorter headline", "Make it more benefit-led", "Use a brighter palette"].map((note) =>
                    <button type="button" onClick={() => setFeedback(note)} key={note}><Sparkles size={12} /> {note}</button>)}
                </div>}
                <form className="composer" onSubmit={(event) => { event.preventDefault(); review("feedback", feedback); }}>
                  <label className="sr-only" htmlFor="feedback">Campaign feedback</label>
                  <textarea id="feedback" placeholder={approved ? "Reopen the draft to give feedback" : "Give feedback or ask for a change…"}
                    value={feedback} maxLength={800} disabled={!canReview} onChange={(event) => setFeedback(event.target.value)}
                    onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); if (canReview) review("feedback", feedback); } }} />
                  <button className="send-button" type="submit" disabled={!canReview || !feedback.trim()} aria-label="Send feedback"><ArrowUp size={19} /></button>
                </form>
                <p className="composer-hint">{approved ? "This campaign is complete." : "Your feedback guides the next variant."}</p>
              </div>
            </section>

            <section className="panel preview-panel" aria-label="Ad preview">
              <header className="panel-header preview-header">
                <span className="preview-icon"><Smartphone size={19} /></span>
                <div><h2>Ad preview</h2><p>{screenshotCreative ? "Uses a website screenshot" : "Portrait interstitial"}</p></div>
                <span className="format-pill">9:16</span>
              </header>
              <div className="preview-canvas">
                {selected ? <>
                  <Image unoptimized priority width={1080} height={1920} className="portrait" src={selected.image} alt={selected.headline.replaceAll("\n", " ") + " · " + selected.cta} />
                  <button className="icon-button expand-preview" onClick={() => setDialog("preview")} aria-label="Expand ad preview"><Maximize2 size={17} /></button>
                </> : <div className="preview-empty"><Images size={31} /><strong>Your creative appears here</strong><p>{failed ? "Resume the workflow to create a draft." : "We’re preparing the first portrait draft."}</p></div>}
              </div>
              <div className="preview-meta">
                <div><strong>{selected ? "Variant " + String(campaign.variants.indexOf(selected) + 1).padStart(2, "0") : "First draft"}</strong>
                  <span>{selected && campaign.approvedId === selected.id ? "Approved" : selected ? "1080 × 1920 px" : "Awaiting creative"}</span></div>
                {selected && <a href={selected.image} download={campaign.domain + "-portrait.jpg"} className="icon-button download" aria-label="Download ad"><ArrowDownToLine size={18} /></a>}
              </div>
              {campaign.variants.length > 1 && <div className="variant-tabs" aria-label="Variant history">
                {campaign.variants.map((item, index) => <button key={item.id} onClick={() => selectVariant(item)}
                  aria-pressed={selected?.id === item.id} className={selected?.id === item.id ? "variant-selected" : ""}>V{index + 1}{campaign.approvedId === item.id && <Check size={12} />}</button>)}
              </div>}
              <div className="preview-actions">
                {approved ? <button className="button secondary grow" onClick={() => review("reopen")} disabled={!ready || busy}><RefreshCw size={15} /> Reopen campaign</button> : <>
                  <button className="button secondary" onClick={() => selected && openEdit(selected)} disabled={!canReview}><Pencil size={15} /> Edit copy</button>
                  <button className="button primary" onClick={() => review("approve")} disabled={!canReview}><Check size={17} /> Approve ad</button>
                </>}
              </div>
            </section>
          </div>
        </>}

        {view === "brands" && <div className="secondary-page">
          <div className="page-heading"><div className="eyebrow"><span className="eyebrow-line" /> RESEARCH</div><h1>Brand kits</h1><p>Brand signals, source-backed claims, and creative assets.</p></div>
          <div className="secondary-grid">
            <div className="panel collection-list"><h2>Campaign brands</h2>
              {campaigns.map((item) => <button className={campaign.id === item.id ? "collection-active" : ""} key={item.id} disabled={busy}
                onClick={() => perform(async () => { await workspace(item.id); })}>
                <span className="brand-icon"><Palette size={16} /></span><span><strong>{item.name}</strong><small>{item.domain}</small></span><ChevronRight size={16} /></button>)}
            </div>
            {activeCampaign?.brand ? <BrandCard campaign={activeCampaign} expanded /> : <div className="panel empty-list"><Palette size={24} />
              <p>{activeCampaign ? "This campaign hasn’t finished researching the brand yet." : "Select a campaign to view its brand kit."}</p></div>}
          </div>
          {activeCampaign && <button className="button secondary return-button" onClick={() => openCampaign(campaign.id)} disabled={busy}><ArrowLeft size={16} /> Back to campaign</button>}
        </div>}

        {view === "archive" && <div className="secondary-page">
          <div className="page-heading"><div className="eyebrow"><span className="eyebrow-line" /> CREATIVE LIBRARY</div><h1>Archive</h1><p>Review draft versions and return to approved creatives.</p></div>
          <div className="archive-grid">{archive.map((item) => <article className="panel archive-card" key={item.id}>
            <button className="archive-preview" onClick={() => openCampaign(item.id)} disabled={busy} aria-label={"Open " + item.name}>
              {item.image && <Image unoptimized width={124} height={220} src={item.image} alt={item.name + " portrait creative"} />}
            </button>
            <div className="archive-info"><div><h2>{item.name}</h2><p>{item.variantCount} {item.variantCount === 1 ? "variant" : "variants"} · {item.stage === "approved" ? "Approved" : "Draft"}</p></div>
              <button className="icon-button" onClick={() => openCampaign(item.id)} disabled={busy} aria-label={"Open " + item.name}><ArrowUpRight size={19} /></button></div>
          </article>)}</div>
          {!archive.length && <div className="panel empty-list"><FolderOpen size={30} /><p>Your ads will appear here once the first draft is ready.</p></div>}
        </div>}
      </div>
    </main>

    {deletion && <Modal label="Delete campaign" close={() => { if (!busy) setDeletion(null); }}>
      <p className="dialog-description">Remove <strong>{deletion.name}</strong> and its ad variants from this workspace?</p>
      <form onSubmit={removeCampaign}>
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button className="button secondary" type="button" autoFocus disabled={busy} onClick={() => setDeletion(null)}>Cancel</button>
          <button className="button danger" disabled={busy}><Trash2 size={16} /> Delete campaign</button>
        </div>
      </form>
    </Modal>}

    {dialog === "new" && <Modal label="New campaign" close={() => setDialog(null)}>
      <p className="dialog-description">Start with a storefront or product page. The assistant will research the brand and draft your first portrait ad.</p>
      <form className="dialog-form" onSubmit={create}>
        <label htmlFor="store-url">Store or product URL</label>
        <div className="url-field"><Globe2 size={17} /><input id="store-url" value={url} onChange={(event) => setUrl(event.target.value)} inputMode="url"
          autoFocus placeholder="www.yourstore.com" required maxLength={500} /></div>
        {error && <p className="field-error" role="alert">{error}</p>}
        {!live && <p className="form-hint">You can explore the workflow with Loopy Cases in this workspace.</p>}
        <div className="dialog-actions"><button className="button secondary" type="button" onClick={() => create(undefined, true)} disabled={busy || !ready}><ArrowDownRight size={16} /> Use Loopy Cases</button>
          <button className="button primary" disabled={busy || !ready || !url.trim()}>{busy ? <LoaderCircle size={16} className="spin" /> : <ArrowRight size={16} />} Start campaign</button></div>
      </form>
    </Modal>}

    {dialog === "edit" && <Modal label="Edit ad copy" close={() => setDialog(null)}>
      <p className="dialog-description">Save a new variant using the current photo and background.</p>
      <form className="dialog-form" onSubmit={edit}>
        <label htmlFor="edit-headline">Headline</label><textarea id="edit-headline" autoFocus required maxLength={72} value={headline} onChange={(event) => setHeadline(event.target.value)} />
        <label htmlFor="edit-cta">Call to action</label><input id="edit-cta" required maxLength={26} value={cta} onChange={(event) => setCta(event.target.value)} />
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="dialog-actions"><button type="button" className="button secondary" onClick={() => setDialog(null)}>Cancel</button>
          <button className="button primary" disabled={busy || !headline.trim() || !cta.trim()}>{busy ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />} Save variant</button></div>
      </form>
    </Modal>}

    {dialog === "preview" && selected && <Modal label="Portrait creative" close={() => setDialog(null)}>
      <div className="full-preview"><Image unoptimized width={1080} height={1920} src={selected.image} alt={selected.headline + " · " + selected.cta} /></div>
      <div className="dialog-actions"><a className="button primary" href={selected.image} download={campaign.domain + "-portrait.jpg"}><ArrowDownToLine size={17} /> Download JPEG</a></div>
    </Modal>}
  </div>;
}
