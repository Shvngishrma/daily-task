import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownUp,
  CircleHelp,
  FileText,
  FolderLock,
  LockKeyhole,
  LogOut,
  PenLine,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  UsersRound,
  X,
} from "lucide-react";
import { createVault } from "./vault.js";

const defaultVault = createVault();
const filters = ["All notes", "Personal", "Work", "Shared"];

function Brand() {
  return (
    <div className="brand">
      <span className="brand-icon">
        <LockKeyhole size={18} strokeWidth={2.1} />
      </span>
      <span>
        stillnote<span className="brand-dot">.</span>
      </span>
    </div>
  );
}

function Sidebar({ filter, setFilter, counts, onNew, onLock }) {
  return (
    <aside className="sidebar">
      <Brand />
      <div className="workspace-label">YOUR WORKSPACE</div>
      <nav className="side-nav" aria-label="Note categories">
        {filters.map((item) => (
          <button
            key={item}
            className={`nav-item ${filter === item ? "active" : ""}`}
            onClick={() => setFilter(item)}
            aria-current={filter === item ? "page" : undefined}
          >
            {item === "All notes" ? (
              <FileText size={17} />
            ) : item === "Shared" ? (
              <UsersRound size={17} />
            ) : (
              <FolderLock size={17} />
            )}
            <span>{item}</span>
            <span className="nav-count">{counts[item]}</span>
          </button>
        ))}
      </nav>
      <button className="side-create" onClick={onNew}>
        <Plus size={17} /> New note
      </button>
      <div className="sidebar-bottom">
        <div className="privacy-card">
          <span className="privacy-icon">
            <ShieldCheck size={16} />
          </span>
          <div>
            <strong>A little more private</strong>
            <p>Note bodies are encrypted in this demo session.</p>
          </div>
        </div>
        <button className="side-lock" onClick={onLock}>
          <LogOut size={16} /> Lock this view
        </button>
        <div className="sidebar-footer">
          A little space, just for you. <span>✳</span>
        </div>
      </div>
    </aside>
  );
}

function StateMessage({ icon: Icon, title, children, action }) {
  return (
    <div className="state-message" role="status">
      <span className="state-icon">
        <Icon size={21} />
      </span>
      <strong>{title}</strong>
      <p>{children}</p>
      {action}
    </div>
  );
}

function NoteList({
  notes,
  selectedId,
  onSelect,
  status,
  onRetry,
  query,
  setQuery,
  filter,
}) {
  return (
    <section className="note-column" aria-label="Notes">
      <div className="list-heading">
        <div>
          <div className="eyebrow">YOUR NOTES</div>
          <h1>{filter}</h1>
          <p>A little space for everything.</p>
        </div>
        <span className="note-count">
          {notes.length} {notes.length === 1 ? "note" : "notes"}
        </span>
      </div>
      <div className="search-wrap">
        <Search size={17} />
        <input
          aria-label="Search notes"
          placeholder="Search your notes..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button aria-label="Clear search" onClick={() => setQuery("")}>
            <X size={15} />
          </button>
        )}
        <kbd>⌘ K</kbd>
      </div>
      <div className="list-sort">
        <span>RECENTLY UPDATED</span>
        <ArrowDownUp size={14} aria-hidden="true" />
      </div>
      <div className="note-list" aria-live="polite">
        {status === "loading" && (
          <StateMessage icon={RefreshCw} title="Opening your notes">
            Getting your workspace ready…
          </StateMessage>
        )}
        {status === "error" && (
          <StateMessage
            icon={CircleHelp}
            title="Couldn’t load notes"
            action={
              <button className="text-action" onClick={onRetry}>
                Try again
              </button>
            }
          >
            The demo service is unavailable. Your notes are still here.
          </StateMessage>
        )}
        {status === "ready" && notes.length === 0 && (
          <StateMessage icon={Search} title="Nothing here just yet">
            {query
              ? "Try a different search, or clear your search."
              : "There are no notes in this collection."}
          </StateMessage>
        )}
        {status === "ready" &&
          notes.map((note) => (
            <button
              key={note.id}
              className={`note-card ${selectedId === note.id ? "selected" : ""}`}
              onClick={() => onSelect(note.id)}
              aria-pressed={selectedId === note.id}
            >
              <div className="card-top">
                <span className="card-title">{note.title}</span>
                <span
                  className={`category-dot ${note.category.toLowerCase()}`}
                />
              </div>
              <p>{note.body || "Your next thought starts here..."}</p>
              <div className="card-meta">
                <span>{note.date}</span>
                <span className="meta-sep">·</span>
                <span>{note.category}</span>
                {note.role === "Viewer" && <UsersRound size={13} />}
              </div>
            </button>
          ))}
      </div>
      <div className="list-foot">
        <LockKeyhole size={13} /> Encrypted in this demo session
      </div>
    </section>
  );
}

function NoteEditor({
  note,
  draft,
  setDraft,
  editing,
  setEditing,
  onSave,
  onCancel,
  saving,
  saveError,
}) {
  if (!note)
    return (
      <section className="editor empty-editor">
        <StateMessage icon={FileText} title="Select a note">
          Choose a note from the list to read it here.
        </StateMessage>
      </section>
    );
  const canEdit = note.role !== "Viewer";
  return (
    <section className="editor" aria-label="Note details">
      <div className="editor-toolbar">
        <div className="breadcrumbs">
          <span>My workspace</span>
          <span>/</span>
          <span>{note.category}</span>
          <span>/</span>
          <strong>Note</strong>
        </div>
        <div className="toolbar-actions">
          <span className="private-badge">
            <LockKeyhole size={13} />{" "}
            {note.role === "Viewer" ? "View only" : "Private"}
          </span>
          {!editing && (
            <button
              className="edit-button"
              disabled={!canEdit}
              title={
                !canEdit ? "Viewer access cannot edit this note" : undefined
              }
              onClick={() => setEditing(true)}
            >
              <PenLine size={15} /> Edit note
            </button>
          )}
        </div>
      </div>
      <div className="editor-body">
        <div className="document-icon">
          <FileText size={22} />
        </div>
        {editing ? (
          <input
            className="title-input"
            aria-label="Note title"
            maxLength={120}
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
        ) : (
          <h2>{note.title}</h2>
        )}
        <div className="document-meta">
          <span>
            <span className="green-dot" /> {note.category}
          </span>
          <span>·</span>
          <span>Updated {note.date}</span>
          <span>·</span>
          <span>{note.role} access</span>
        </div>
        <div className="document-rule" />
        {editing ? (
          <>
            <textarea
              className="body-input"
              aria-label="Note body"
              value={draft.body}
              maxLength={10000}
              onChange={(e) => setDraft({ ...draft, body: e.target.value })}
            />
            <div className="edit-actions">
              <button
                className="secondary-button"
                onClick={onCancel}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                className="primary-button"
                onClick={onSave}
                disabled={saving || !draft.title.trim()}
              >
                {saving ? "Saving…" : "Save note"}
              </button>
            </div>
            {saveError && (
              <p className="inline-error" role="alert">
                {saveError}
              </p>
            )}
          </>
        ) : (
          <div className="document-text">
            {note.body || (
              <span className="placeholder">
                Your next thought starts here...
              </span>
            )}
          </div>
        )}
        {!editing && <div className="end-mark">✳</div>}
      </div>
      <div className="editor-footer">
        <span>
          <LockKeyhole size={13} /> Encrypted note body{" "}
          <span className="footer-sep">·</span> Demo session only
        </span>
        <span>
          Made for quieter moments <span className="tiny-star">✳</span>
        </span>
      </div>
    </section>
  );
}

function LockedView({ onUnlock }) {
  return (
    <main className="locked-view">
      <Brand />
      <div className="lock-card">
        <div className="document-icon">
          <LockKeyhole size={24} />
        </div>
        <div className="eyebrow">A MOMENT OF PRIVACY</div>
        <h1>Your view is locked.</h1>
        <p>
          Your notes are hidden from the screen. This is a demonstration lock,
          not authentication.
        </p>
        <button className="primary-button" onClick={onUnlock}>
          Open demo workspace
        </button>
        <small>This demo resets when you refresh.</small>
      </div>
    </main>
  );
}

export function App({ vault = defaultVault }) {
  const [status, setStatus] = useState("loading");
  const [notes, setNotes] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [filter, setFilterState] = useState("All notes");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ title: "", body: "" });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [locked, setLocked] = useState(false);
  const request = useRef(0);

  async function load(fail = false) {
    const id = ++request.current;
    setStatus("loading");
    try {
      const result = await vault.load({ fail });
      if (id !== request.current) return;
      setNotes(result);
      setSelectedId((previous) =>
        result.some((n) => n.id === previous)
          ? previous
          : (result[0]?.id ?? null),
      );
      setStatus("ready");
    } catch {
      if (id === request.current) setStatus("error");
    }
  }

  useEffect(() => {
    load();
    return () => {
      request.current += 1;
    };
  }, [vault]);
  const selected = notes.find((n) => n.id === selectedId);
  const visible = useMemo(
    () =>
      notes.filter(
        (n) =>
          (filter === "All notes" || n.category === filter) &&
          n.title.toLowerCase().includes(query.toLowerCase().trim()),
      ),
    [notes, filter, query],
  );
  const counts = Object.fromEntries(
    filters.map((f) => [
      f,
      f === "All notes"
        ? notes.length
        : notes.filter((n) => n.category === f).length,
    ]),
  );
  const dirty =
    editing &&
    selected &&
    (draft.title !== selected.title || draft.body !== selected.body);
  const mayLeave = () =>
    !saving && (!dirty || window.confirm("Discard your unsaved changes?"));
  function select(id) {
    if (!mayLeave()) return;
    setEditing(false);
    setSaveError("");
    setSelectedId(id);
  }
  function setFilter(value) {
    if (!mayLeave()) return;
    setEditing(false);
    setFilterState(value);
    setQuery("");
    setSelectedId(
      notes.find((n) => value === "All notes" || n.category === value)?.id ??
        null,
    );
  }
  function beginEdit(value) {
    if (value && selected)
      setDraft({ title: selected.title, body: selected.body });
    setEditing(value);
  }
  async function save() {
    setSaving(true);
    setSaveError("");
    try {
      const updated = await vault.save({
        ...selected,
        title: draft.title.trim(),
        body: draft.body,
      });
      setNotes((current) =>
        current.map((n) => (n.id === updated.id ? updated : n)),
      );
      setEditing(false);
    } catch {
      setSaveError("Couldn’t save this note. Please try again.");
    } finally {
      setSaving(false);
    }
  }
  async function create() {
    if (status !== "ready" || !mayLeave()) return;
    try {
      const note = await vault.create();
      setNotes((current) => [note, ...current]);
      setFilterState("All notes");
      setQuery("");
      setSelectedId(note.id);
      setDraft({ title: note.title, body: note.body });
      setEditing(true);
      setSaveError("");
    } catch {
      setStatus("error");
    }
  }
  function lock() {
    if (!mayLeave()) return;
    request.current += 1;
    setDraft({ title: "", body: "" });
    setNotes([]);
    setSelectedId(null);
    setEditing(false);
    setLocked(true);
  }
  function unlock() {
    setLocked(false);
    setFilterState("All notes");
    setQuery("");
    load();
  }

  useEffect(() => {
    function shortcut(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        document.querySelector('[aria-label="Search notes"]')?.focus();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  if (locked) return <LockedView onUnlock={unlock} />;
  return (
    <div className="app-shell">
      <Sidebar
        filter={filter}
        setFilter={setFilter}
        counts={counts}
        onNew={create}
        onLock={lock}
      />
      <main className="main-area">
        <header className="topbar">
          <div className="welcome">
            <span className="welcome-star">✳</span> Your personal space{" "}
            <span className="topbar-sep">/</span> <strong>Notes</strong>
          </div>
          <div className="topbar-right">
            <button
              className="demo-error"
              onClick={() => {
                if (mayLeave()) {
                  setEditing(false);
                  load(true);
                }
              }}
              disabled={status === "loading"}
            >
              Simulate error
            </button>
            <span className="demo-pill">DEMO WORKSPACE</span>
            <div className="avatar">S</div>
          </div>
        </header>
        <div className="mobile-brand">
          <Brand />
          <div className="mobile-actions">
            <button
              className="icon-button"
              aria-label="New note"
              onClick={create}
            >
              <Plus size={18} />
            </button>
            <button
              className="icon-button"
              aria-label="Lock this view"
              onClick={lock}
            >
              <LockKeyhole size={17} />
            </button>
          </div>
        </div>
        <div className="workspace">
          <NoteList
            notes={visible}
            selectedId={selectedId}
            onSelect={select}
            status={status}
            onRetry={() => load()}
            query={query}
            setQuery={setQuery}
            filter={filter}
          />
          <NoteEditor
            note={
              status === "ready" && visible.some((n) => n.id === selectedId)
                ? selected
                : null
            }
            draft={draft}
            setDraft={setDraft}
            editing={editing}
            setEditing={beginEdit}
            onSave={save}
            onCancel={() => {
              setEditing(false);
              setSaveError("");
            }}
            saving={saving}
            saveError={saveError}
          />
        </div>
        <div className="demo-disclaimer">
          <ShieldCheck size={14} /> Demo only: access is simulated, metadata
          stays visible, and data resets on refresh.{" "}
          <button
            onClick={() =>
              alert(
                "This browser-only demo encrypts note bodies in memory with AES-GCM. It has no server, real sign-in, key recovery, or enforceable access control. Do not use it for sensitive notes.",
              )
            }
          >
            About this demo
          </button>
        </div>
      </main>
    </div>
  );
}
