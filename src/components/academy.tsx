"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import {
  LayoutDashboard,
  Users,
  Layers,
  CalendarDays,
  ClipboardCheck,
  MessageSquare,
  Code2,
  Package,
  BarChart3,
  Bell,
  LogOut,
  Search,
  Plus,
  ArrowUpRight,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  X,
  Menu,
  GraduationCap,
  ShieldCheck,
  Settings,
  Download,
  CheckCircle2,
  Clock,
  BookOpen,
  RefreshCw,
  KeyRound,
  Eye,
  EyeOff,
} from "lucide-react";
import type { User } from "@/lib/auth";
import { csvCell } from "@/lib/rules";
const Editor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => <p>Loading code editor…</p>,
});
// API records vary by module; the server validates every write with strict schemas.
type Row = Record<string, any>;
type Field = {
  name: string;
  label: string;
  type?: string;
  options?: { value: string; label: string }[];
  required?: boolean;
  value?: any;
  wide?: boolean;
};
type Dialog = {
  title: string;
  description?: string;
  action: string;
  fields: Field[];
  extra?: Row;
  transform?: (v: Row) => Row;
};
const nav = [
  { id: "dashboard", label: "Overview", icon: LayoutDashboard },
  { id: "users", label: "People", icon: Users, admin: true },
  { id: "batches", label: "Batches", icon: Layers },
  { id: "attendance", label: "Attendance", icon: ClipboardCheck },
  { id: "sessions", label: "Sessions", icon: CalendarDays },
  { id: "leaves", label: "Leave requests", icon: Clock },
  { id: "feedback", label: "Feedback", icon: MessageSquare },
  { id: "reports", label: "Reports", icon: BarChart3 },
  { id: "announcements", label: "Announcements", icon: Bell },
  { id: "audit", label: "Audit trail", icon: ShieldCheck, admin: true },
];
const descriptions: Record<string, string> = {
  dashboard: "A clear view of your academy, all in one place.",
  users: "The people at the heart of your academy.",
  batches: "Organize learning. Keep every cohort moving forward.",
  attendance: "Every day counts. Keep participation on track.",
  sessions: "Plan what comes next. Capture what was covered.",
  leaves: "A simpler way to request and manage time away.",
  feedback: "Small insights. Better learning experiences.",
  problems: "A space to practice, experiment and grow.",
  stock: "Keep track of the equipment that powers learning.",
  reports: "Turn your academy’s activity into useful insights.",
  announcements: "Keep everyone informed and connected.",
  audit: "A traceable history of changes across your academy.",
  profile: "Your details and account security.",
};
const nice = (s: unknown) =>
  String(s === "STUDENT" ? "Learner" : (s ?? ""))
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
const dateLabel = (d: unknown) =>
  d
    ? new Date(String(d)).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "—";
const opts = (rows: Row[], label = "name") =>
  rows.map((r) => ({ value: r.id, label: String(r[label]) }));
const select = (
  name: string,
  label: string,
  options: { value: string; label: string }[],
  value?: any,
): Field => ({ name, label, type: "select", options, value });
const text = (
  name: string,
  label: string,
  value?: any,
  type = "text",
): Field => ({ name, label, value, type });
function Badge({ value }: { value: unknown }) {
  return (
    <span className={"badge " + String(value).toLowerCase()}>
      {nice(value)}
    </span>
  );
}
function Empty({
  title = "Nothing here yet",
  body = "New records will appear here as your academy gets started.",
}: {
  title?: string;
  body?: string;
}) {
  return (
    <div className="empty">
      <BookOpen size={30} />
      <h3>{title}</h3>
      <p>{body}</p>
    </div>
  );
}
async function api(
  path: string,
  options?: RequestInit,
  retry = true,
): Promise<any> {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...options?.headers },
  });
  if (response.status === 401 && retry && !path.includes("/auth/")) {
    const r = await fetch("/api/auth/refresh", { method: "POST" });
    if (r.ok) return api(path, options, false);
    window.dispatchEvent(new Event("tams-signed-out"));
  }
  const data = await response.json();
  if (!response.ok) throw Error(data.error?.message || "Something went wrong.");
  return data;
}
const post = (path: string, value: unknown) =>
  api(path, { method: "POST", body: JSON.stringify(value) });
export default function Academy() {
  const [user, setUser] = useState<User | null>(null),
    [checking, setChecking] = useState(true),
    [view, setView] = useState("dashboard"),
    [mobile, setMobile] = useState(false);
  const [rows, setRows] = useState<Row[]>([]),
    [total, setTotal] = useState(0),
    [page, setPage] = useState(1),
    [search, setSearch] = useState(""),
    [batch, setBatch] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const [batches, setBatches] = useState<Row[]>([]),
    [dash, setDash] = useState<Row | null>(null),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [dialog, setDialog] = useState<Dialog | null>(null),
    [busy, setBusy] = useState(false);
  const [report, setReport] = useState("attendanceSummary"),
    [selectedBatch, setSelectedBatch] = useState<Row | null>(null),
    [members, setMembers] = useState<Row[]>([]),
    [attendanceDate, setAttendanceDate] = useState(""),
    [marks, setMarks] = useState<Record<string, string>>({}),
    [reason, setReason] = useState("");
  const [problem, setProblem] = useState<Row | null>(null),
    [language, setLanguage] = useState("python"),
    [source, setSource] = useState("# Write your solution here\n"),
    [stdin, setStdin] = useState(""),
    [output, setOutput] = useState(""),
    [submissions, setSubmissions] = useState(false);
  const [detail, setDetail] = useState<Row | null>(null),
    [importOpen, setImportOpen] = useState(false),
    [importResults, setImportResults] = useState<Row[]>([]);
  const loadSequence = useRef(0);
  const init = useCallback(async () => {
    try {
      const r = await api("/api/auth/me");
      setUser(r.user);
    } catch {
      try {
        await post("/api/auth/refresh", {});
        setUser((await api("/api/auth/me")).user);
      } catch {
        setUser(null);
      }
    } finally {
      setChecking(false);
    }
  }, []);
  useEffect(() => {
    void init();
    const fn = () => setUser(null);
    window.addEventListener("tams-signed-out", fn);
    return () => window.removeEventListener("tams-signed-out", fn);
  }, [init]);
  const all = useCallback(
    async (resource: string, params: Record<string, string> = {}) => {
      let result: Row[] = [];
      for (let p = 1; p <= 100; p++) {
        const r = await api(
          `/api/v1/${resource}?${new URLSearchParams({ ...params, page: String(p), limit: "100" })}`,
        );
        result = result.concat(r.rows);
        if (result.length >= r.total) break;
      }
      return result;
    },
    [],
  );
  const load = useCallback(async () => {
    if (!user || user.must_change_password) return;
    const sequence = ++loadSequence.current;
    setLoading(true);
    setError("");
    try {
      if (view === "dashboard") {
        const result = await api("/api/v1/dashboard");
        if (sequence === loadSequence.current) setDash(result);
      } else if (view !== "profile") {
        const resource =
          view === "reports"
            ? report
            : view === "problems" && submissions
              ? "submissions"
              : view;
        const query = new URLSearchParams({
          page: String(page),
          q: search,
          ...(batch ? { batch } : {}),
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
        });
        const r = await api(`/api/v1/${resource}?${query}`);
        if (sequence === loadSequence.current) {
          setRows(r.rows);
          setTotal(r.total);
        }
      }
    } catch (e) {
      if (sequence === loadSequence.current) setError((e as Error).message);
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  }, [user, view, page, search, batch, from, to, report, submissions, all]);
  useEffect(() => {
    if (!user || user.must_change_password) return;
    let active = true;
    void all("batches")
      .then((r) => {
        if (active) setBatches(r);
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      });
    return () => {
      active = false;
    };
  }, [user, all]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 200);
    return () => clearTimeout(t);
  }, [load]);
  function go(id: string) {
    loadSequence.current++;
    setView(id);
    setPage(1);
    setSearch("");
    setBatch("");
    setFrom("");
    setTo("");
    setSelectedBatch(null);
    setProblem(null);
    setDetail(null);
    setMobile(false);
    setError("");
    setNotice("");
    setRows([]);
    setSubmissions(false);
  }
  async function perform(action: string, value: Row) {
    setBusy(true);
    setError("");
    try {
      const r = await post("/api/v1/" + action, value);
      setNotice(
        r.notification === "failed"
          ? "Saved. The notification email could not be delivered."
          : "Changes saved successfully.",
      );
      setDialog(null);
      if (["batch", "member"].includes(action))
        setBatches(await all("batches"));
      await load();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function showMembers(b: Row, date?: string) {
    setError("");
    try {
      const d =
        date ||
        attendanceDate ||
        dash?.today ||
        new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
          new Date(),
        );
      setAttendanceDate(d);
      setSelectedBatch(b);
      const m = await all("members", { batch: b.id, date: d });
      setMembers(m);
      setMarks(
        Object.fromEntries(
          m
            .filter((u) => u.role === "STUDENT")
            .map((u) => [
              u.id,
              u.on_leave ? "LEAVE" : u.attendance_status || "PRESENT",
            ]),
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function userDialog(r?: Row) {
    setDialog({
      title: r ? "Edit person" : "Add a person",
      action: "user",
      extra: r ? { id: r.id } : {},
      fields: [
        text("name", "Full name", r?.name),
        text("email", "Email address", r?.email, "email"),
        text("phone", "Phone number", r?.phone, "tel"),
        select(
          "role",
          "Role",
          ["STUDENT", "TRAINER"].map((value) => ({
            value,
            label: nice(value),
          })),
          r?.role,
        ),
        {
          ...text("code", "Learner / employee ID (optional)", r?.code),
          required: false,
        },
        {
          ...text("specialization", "Specialization", r?.specialization),
          required: false,
        },
        {
          ...text(
            "password",
            r ? "New temporary password (optional)" : "Temporary password",
            "",
            "password",
          ),
          required: !r,
          wide: true,
        },
        ...(r
          ? [
              select(
                "active",
                "Account status",
                [
                  { value: "true", label: "Active" },
                  { value: "false", label: "Deactivated" },
                ],
                String(r.active),
              ),
            ]
          : []),
      ],
      transform: (v) => ({
        ...v,
        active: v.active !== "false",
        ...(v.password ? {} : { password: undefined }),
      }),
    });
  }
  function batchDialog(r?: Row) {
    setDialog({
      title: r ? "Edit batch" : "Create a batch",
      action: "batch",
      extra: r ? { id: r.id } : {},
      fields: [
        text("name", "Batch name", r?.name),
        text("course", "Course", r?.course),
        text("start_date", "Start date", r?.start_date, "date"),
        text("end_date", "End date", r?.end_date, "date"),
        ...(r
          ? [
              select(
                "status",
                "Status",
                ["ACTIVE", "CLOSED"].map((value) => ({
                  value,
                  label: nice(value),
                })),
                r.status,
              ),
              {
                ...text("reason", "Correction reason"),
                required: r.status === "CLOSED",
              },
            ]
          : []),
      ],
    });
  }
  async function sessionDialog(r?: Row) {
    try {
      const trainers =
        user?.role === "ADMIN"
          ? await all("users", { role: "TRAINER", active: "true" })
          : [user!];
      setDialog({
        title: r ? "Edit session" : "Plan a session",
        action: "session",
        extra: r ? { id: r.id } : {},
        fields: [
          select("batch_id", "Batch", opts(batches), r?.batch_id || batch),
          select(
            "trainer_id",
            "Assigned trainer",
            opts(trainers),
            r?.trainer_id || user?.id,
          ),
          text("topic", "Topic", r?.topic),
          text("session_date", "Session date", r?.session_date, "date"),
          text(
            "start_time",
            "Start time",
            r?.start_time?.slice(0, 5) || "09:30",
            "time",
          ),
          text(
            "end_time",
            "End time",
            r?.end_time?.slice(0, 5) || "10:30",
            "time",
          ),
          {
            ...text("description", "Session plan", r?.description, "textarea"),
            required: false,
            wide: true,
          },
          {
            ...text("reason", "Correction reason (closed batch)"),
            required: false,
          },
        ],
      });
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function memberDialog() {
    if (!selectedBatch) return;
    try {
      const people = await all("users", { active: "true" });
      setDialog({
        title: "Assign a batch member",
        action: "member",
        extra: { batch_id: selectedBatch.id },
        fields: [
          select(
            "user_id",
            "Learner or trainer",
            opts(people.filter((p) => p.role !== "ADMIN")),
          ),
          select("is_primary", "Primary trainer", [
            { value: "false", label: "No" },
            { value: "true", label: "Yes — trainer only" },
          ]),
          {
            ...text("reason", "Correction reason (closed batch)"),
            required: false,
          },
        ],
        transform: (v) => ({ ...v, is_primary: v.is_primary === "true" }),
      });
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function feedbackDialog() {
    try {
      const targets: Row[] = [];
      if (user?.role === "STUDENT") {
        const ss = await all("sessions");
        for (const s of ss.filter((s) => s.status === "COMPLETED"))
          targets.push({ id: "SESSION:" + s.id, name: "Session · " + s.topic });
      }
      for (const b of batches) {
        const ms = await all("members", { batch: b.id });
        for (const m of ms.filter(
          (m) => m.role === (user?.role === "STUDENT" ? "TRAINER" : "STUDENT"),
        ))
          if (!targets.some((t) => t.id.endsWith(m.id)))
            targets.push({
              id: m.role + ":" + m.id,
              name: nice(m.role) + " · " + m.name,
            });
      }
      setDialog({
        title: "Share feedback",
        action: "feedback",
        fields: [
          select("target", "Who or what is this about?", opts(targets)),
          select(
            "rating",
            "Rating",
            [5, 4, 3, 2, 1].map((n) => ({
              value: String(n),
              label: `${n} / 5`,
            })),
          ),
          { ...text("comment", "Your feedback", "", "textarea"), wide: true },
        ],
        transform: ({ target, rating, ...v }) => ({
          ...v,
          target_type: target.split(":")[0],
          target_id: target.split(":")[1],
          rating: Number(rating),
        }),
      });
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function create() {
    if (view === "users") userDialog();
    if (view === "batches") batchDialog();
    if (view === "sessions") void sessionDialog();
    if (view === "leaves")
      setDialog({
        title: "Request leave",
        action: "leave",
        fields: [
          select(
            "leave_type",
            "Leave type",
            ["Personal", "Sick", "Emergency"].map((value) => ({
              value,
              label: value,
            })),
          ),
          text("from_date", "From", "", "date"),
          text("to_date", "To", "", "date"),
          { ...text("reason", "Reason", "", "textarea"), wide: true },
        ],
      });
    if (view === "feedback") void feedbackDialog();
    if (view === "announcements")
      setDialog({
        title: "Post an announcement",
        action: "announcement",
        fields: [
          text("title", "Title"),
          select(
            "audience",
            "Audience",
            ["ALL", "STUDENT", "TRAINER", "ADMIN", "BATCH"].map((value) => ({
              value,
              label: nice(value),
            })),
          ),
          {
            ...select(
              "batch_id",
              "Batch (only for batch audience)",
              opts(batches),
            ),
            required: false,
          },
          { ...text("body", "Message", "", "textarea"), wide: true },
        ],
        transform: (v) => ({
          ...v,
          batch_id: v.audience === "BATCH" ? v.batch_id : null,
        }),
      });
    if (view === "stock")
      setDialog({
        title: "Add stock item",
        action: "stock",
        fields: [
          text("name", "Item name"),
          text("category", "Category"),
          text("unit", "Unit", "pieces"),
          text("opening_qty", "Opening quantity", 0, "number"),
          text("min_level", "Minimum stock level", 0, "number"),
        ],
        transform: (v) => ({
          ...v,
          opening_qty: Number(v.opening_qty),
          min_level: Number(v.min_level),
        }),
      });
    if (view === "problems")
      setDialog({
        title: "Create coding assignment",
        description:
          "Hidden tests stay on the server. Add tests as a JSON array of input and expected_output pairs.",
        action: "problem",
        fields: [
          text("title", "Title"),
          select("batch_id", "Assign to batch", opts(batches)),
          text("due_at", "Due date", "", "datetime-local"),
          text(
            "languages",
            "Allowed languages",
            "python,javascript,c,cpp,java",
          ),
          {
            ...text("statement", "Problem statement", "", "textarea"),
            wide: true,
          },
          text("sample_input", "Sample input", "", "textarea"),
          text("sample_output", "Sample output", "", "textarea"),
          {
            ...text(
              "test_cases",
              "Hidden test cases",
              '[{"input":"1 2","expected_output":"3"}]',
              "textarea",
            ),
            wide: true,
          },
        ],
        transform: (v) => ({
          ...v,
          due_at: new Date(v.due_at).toISOString(),
          languages: v.languages.split(",").map((s: string) => s.trim()),
          test_cases: JSON.parse(v.test_cases),
        }),
      });
  }
  async function exportCSV() {
    setBusy(true);
    try {
      const resource = view === "reports" ? report : view;
      const data = await all(resource, {
        ...(batch ? { batch } : {}),
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
        q: search,
      });
      if (!data.length) {
        setNotice("No records to export.");
        return;
      }
      const keys = Object.keys(data[0]).filter(
        (k) => !["total", "source_code", "old_value", "new_value"].includes(k),
      );
      const csv = [
        keys.map(csvCell).join(","),
        ...data.map((r) =>
          keys
            .map((k) =>
              csvCell(typeof r[k] === "object" ? JSON.stringify(r[k]) : r[k]),
            )
            .join(","),
        ),
      ].join("\r\n");
      const url = URL.createObjectURL(
        new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = `tams-${resource}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (checking)
    return (
      <div className="loading-screen">
        <div className="brand-icon">
          <GraduationCap />
        </div>
        <p>Opening your academy…</p>
      </div>
    );
  if (!user) return <Login onLogin={init} />;
  if (user.must_change_password)
    return (
      <div className="auth-page">
        <div className="auth-card">
          <KeyRound size={32} />
          <h1>Make this account yours</h1>
          <p>Change your temporary password to continue.</p>
          <PasswordForm
            onDone={() => {
              setUser(null);
            }}
          />
          <button
            className="text-button"
            onClick={async () => {
              await post("/api/auth/logout", {});
              setUser(null);
            }}
          >
            Sign out
          </button>
        </div>
      </div>
    );
  const canCreate =
    (user.role === "ADMIN" &&
      ["users", "batches", "sessions", "announcements"].includes(view)) ||
    (user.role === "TRAINER" &&
      ["sessions", "leaves", "feedback"].includes(view)) ||
    (user.role === "STUDENT" && ["leaves", "feedback"].includes(view));
  const createLabels: Record<string, string> = {
    users: "Add person",
    batches: "Create batch",
    sessions: "Plan session",
    leaves: "Request leave",
    feedback: "Give feedback",
    announcements: "New announcement",
  };
  return (
    <div className="app-shell">
      <aside className={"sidebar " + (mobile ? "open" : "")}>
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            go("dashboard");
          }}
        >
          <Image
            className="academy-logo"
            src="/calibo-ai-academy-logo.png"
            width={311}
            height={108}
            alt="Calibo AI Academy"
            priority
          />
        </a>
        <div className="workspace-label">ACADEMY WORKSPACE</div>
        <nav>
          {nav
            .filter((n) => !n.admin || user.role === "ADMIN")
            .map((n) => (
              <button
                key={n.id}
                onClick={() => go(n.id)}
                className={
                  (view === n.id ? "active " : "") +
                  (n.id === "audit" ? "nav-spaced" : "")
                }
              >
                <n.icon size={19} />
                {n.label}
                {view === n.id && <span className="nav-dot" />}
              </button>
            ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="user-menu" onClick={() => go("profile")}>
            <span className="avatar">
              {user.name
                .split(" ")
                .map((n) => n[0])
                .slice(0, 2)
                .join("")}
            </span>
            <span>
              <strong>{user.name}</strong>
              <small>{nice(user.role)}</small>
            </span>
            <Settings size={16} />
          </button>
        </div>
      </aside>
      {mobile && (
        <button
          className="scrim"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <div className="main-wrap">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              aria-label="Open navigation"
              onClick={() => setMobile(true)}
            >
              <Menu size={20} />
            </button>
            <span>Workspace</span>
            <span>/</span>
            <strong>
              {nav.find((n) => n.id === view)?.label || "My profile"}
            </strong>
          </div>
          <div className="topbar-actions">
            <button
              className="icon-button"
              aria-label="Announcements"
              onClick={() => go("announcements")}
            >
              <Bell size={19} />
            </button>
            <button
              className="icon-button"
              aria-label="Sign out"
              onClick={async () => {
                await post("/api/auth/logout", {});
                setUser(null);
              }}
            >
              <LogOut size={19} />
            </button>
          </div>
        </header>
        <main className={"workspace-main view-" + view}>
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                {view === "dashboard"
                  ? "YOUR ACADEMY AT A GLANCE"
                  : "CALIBO AI ACADEMY"}
              </div>
              <h1>
                {view === "dashboard"
                  ? `Welcome back, ${user.name.split(" ")[0]}`
                  : nav.find((n) => n.id === view)?.label || "My profile"}
                {view === "dashboard" && (
                  <span className="greeting-dot">.</span>
                )}
              </h1>
              <p>{descriptions[view]}</p>
            </div>
            <div className="heading-actions">
              {view === "dashboard" ? (
                <span className="date-pill">
                  <CalendarDays size={16} />
                  {dateLabel(dash?.today || new Date())}
                </span>
              ) : canCreate ? (
                <button className="button primary" onClick={create}>
                  <Plus size={17} />
                  {createLabels[view]}
                </button>
              ) : null}
            </div>
          </div>
          {error && (
            <div className="alert error" role="alert">
              {error}
              <button
                className="icon-button"
                aria-label="Dismiss error"
                onClick={() => setError("")}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {notice && (
            <div className="alert success" role="status">
              <CheckCircle2 size={17} />
              {notice}
              <button
                className="icon-button"
                aria-label="Dismiss notification"
                onClick={() => setNotice("")}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {view === "dashboard" && dash && (
            <Dashboard data={dash} user={user} go={go} />
          )}
          {view === "dashboard" && !dash && (
            <div className="card">
              <Empty
                title={
                  loading
                    ? "Loading your overview…"
                    : "Your overview is unavailable"
                }
                body={
                  loading
                    ? "Reading the latest academy activity."
                    : "Check the connection and try refreshing."
                }
              />
            </div>
          )}
          {view === "profile" && (
            <div className="two-columns">
              <section className="card panel">
                <h2>Personal details</h2>
                <p>
                  {user.email} · {nice(user.role)}
                </p>
                <p>
                  User ID: <code>{user.id}</code>
                </p>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    if (
                      await perform("profile", {
                        phone: f.get("phone"),
                        photo_url: f.get("photo_url"),
                      })
                    )
                      await init();
                  }}
                >
                  <label>
                    Phone
                    <input name="phone" defaultValue={user.phone} />
                  </label>
                  <label>
                    Photo URL (HTTPS)
                    <input
                      name="photo_url"
                      type="url"
                      defaultValue={user.photo_url}
                    />
                  </label>
                  <button className="button primary" disabled={busy}>
                    Save profile
                  </button>
                </form>
              </section>
              <section className="card panel">
                <h2>Change password</h2>
                <p>You will sign in again after changing your password.</p>
                <PasswordForm onDone={() => setUser(null)} />
              </section>
            </div>
          )}
          {!["dashboard", "profile"].includes(view) && (
            <>
              <div className="toolbar">
                <div className="search-field">
                  <Search size={17} />
                  <input
                    aria-label="Search records"
                    placeholder={`Search ${view === "problems" ? "assignments" : view}…`}
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                  />
                </div>
                <div className="filters">
                  {!["users", "stock", "announcements", "audit"].includes(
                    view,
                  ) && (
                    <select
                      aria-label="Filter by batch"
                      value={batch}
                      onChange={(e) => {
                        setBatch(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="">All batches</option>
                      {batches.map((b) => (
                        <option value={b.id} key={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  )}
                  {[
                    "attendance",
                    "sessions",
                    "leaves",
                    "feedback",
                    "reports",
                    "audit",
                  ].includes(view) && (
                    <>
                      <input
                        type="date"
                        aria-label="From date"
                        value={from}
                        onChange={(e) => {
                          setFrom(e.target.value);
                          setPage(1);
                        }}
                      />
                      <span className="muted">to</span>
                      <input
                        type="date"
                        aria-label="To date"
                        value={to}
                        onChange={(e) => {
                          setTo(e.target.value);
                          setPage(1);
                        }}
                      />
                    </>
                  )}
                  <button
                    className="icon-button"
                    aria-label="Refresh records"
                    onClick={() => void load()}
                  >
                    <RefreshCw size={17} className={loading ? "spin" : ""} />
                  </button>
                </div>
              </div>
              {view === "users" && (
                <div className="report-tools">
                  <button
                    className="button secondary"
                    onClick={() => {
                      setImportOpen(true);
                      setImportResults([]);
                    }}
                  >
                    Import learners from CSV
                  </button>
                  <button
                    className="button secondary"
                    onClick={() => void exportCSV()}
                  >
                    <Download size={16} />
                    Export people
                  </button>
                </div>
              )}
              {view === "problems" && (
                <div className="tabs">
                  <button
                    className={!submissions ? "selected" : ""}
                    onClick={() => {
                      setSubmissions(false);
                      setPage(1);
                      setProblem(null);
                    }}
                  >
                    Assignments
                  </button>
                  <button
                    className={submissions ? "selected" : ""}
                    onClick={() => {
                      setSubmissions(true);
                      setPage(1);
                      setProblem(null);
                    }}
                  >
                    Submissions & reviews
                  </button>
                </div>
              )}
              {view === "reports" && (
                <div className="report-tools">
                  <select
                    aria-label="Report type"
                    value={report}
                    onChange={(e) => {
                      setReport(e.target.value);
                      setPage(1);
                    }}
                  >
                    {[
                      "attendanceSummary",
                      "attendance",
                      "sessions",
                      "leaves",
                      "feedback",
                    ].map((r) => (
                      <option value={r} key={r}>
                        {r === "attendanceSummary"
                          ? "Attendance percentages"
                          : nice(r.replace(/([A-Z])/g, " $1"))}
                      </option>
                    ))}
                  </select>
                  <button
                    className="button secondary"
                    disabled={busy}
                    onClick={() => void exportCSV()}
                  >
                    <Download size={16} />
                    Export CSV
                  </button>
                  <button
                    className="button secondary"
                    onClick={() => window.print()}
                  >
                    Print / Save PDF
                  </button>
                  <span className="muted">
                    PDF includes the current page. CSV includes all filtered
                    records.
                  </span>
                </div>
              )}
              {view === "attendance" && user.role !== "STUDENT" && (
                <div className="action-strip">
                  <div>
                    <strong>Ready to take attendance?</strong>
                    <p>Choose a batch to mark today’s participation.</p>
                  </div>
                  <select
                    aria-label="Choose batch to mark attendance"
                    value={selectedBatch?.id || ""}
                    onChange={(e) => {
                      const b = batches.find((b) => b.id === e.target.value);
                      if (b) void showMembers(b);
                    }}
                  >
                    <option value="">Select a batch</option>
                    {batches.map((b) => (
                      <option value={b.id} key={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {view === "attendance" &&
                selectedBatch &&
                user.role !== "STUDENT" && (
                  <section className="card panel attendance-panel">
                    <div className="section-heading">
                      <div>
                        <h2>{selectedBatch.name}</h2>
                        <p>
                          {members.filter((m) => m.role === "STUDENT").length}{" "}
                          learners · Default: Present
                        </p>
                      </div>
                      <input
                        aria-label="Attendance date"
                        type="date"
                        value={attendanceDate}
                        onChange={(e) => {
                          setAttendanceDate(e.target.value);
                          void showMembers(selectedBatch, e.target.value);
                        }}
                      />
                    </div>
                    <div className="attendance-tools">
                      {["PRESENT", "ABSENT", "LEAVE"].map((s) => (
                        <button
                          className="button secondary small"
                          key={s}
                          onClick={() =>
                            setMarks(
                              Object.fromEntries(
                                members
                                  .filter((m) => m.role === "STUDENT")
                                  .map((m) => [m.id, m.on_leave ? "LEAVE" : s]),
                              ),
                            )
                          }
                        >
                          Mark all {nice(s)}
                        </button>
                      ))}
                    </div>
                    {members
                      .filter((m) => m.role === "STUDENT")
                      .map((m) => (
                        <div className="attendance-row" key={m.id}>
                          <div>
                            <strong>{m.name}</strong>
                            <small>
                              {m.code}
                              {m.on_leave ? " · Approved leave" : ""}
                            </small>
                          </div>
                          <select
                            aria-label={"Attendance for " + m.name}
                            disabled={m.on_leave}
                            value={marks[m.id] || "PRESENT"}
                            onChange={(e) =>
                              setMarks({ ...marks, [m.id]: e.target.value })
                            }
                          >
                            {["PRESENT", "ABSENT", "LEAVE"].map((s) => (
                              <option key={s}>{s}</option>
                            ))}
                          </select>
                        </div>
                      ))}
                    {user.role === "ADMIN" && (
                      <label>
                        Correction reason (required for previous dates or closed
                        batches)
                        <input
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                        />
                      </label>
                    )}
                    <button
                      className="button primary"
                      disabled={
                        busy || !members.some((m) => m.role === "STUDENT")
                      }
                      onClick={() =>
                        void perform("attendance", {
                          batch_id: selectedBatch.id,
                          date: attendanceDate,
                          reason,
                          records: Object.entries(marks).map(
                            ([student_id, status]) => ({ student_id, status }),
                          ),
                        })
                      }
                    >
                      <ClipboardCheck size={17} />
                      Save attendance
                    </button>
                  </section>
                )}
              {view === "batches" ? (
                <div className="batch-grid">
                  {rows.map((b) => (
                    <article className="card batch-card" key={b.id}>
                      <div className="section-heading">
                        <span className="batch-symbol">
                          <Layers size={23} />
                        </span>
                        <Badge value={b.status} />
                      </div>
                      <h2>{b.name}</h2>
                      <p>{b.course}</p>
                      <div className="batch-meta">
                        <span>
                          <Users size={15} />
                          {b.students} learners
                        </span>
                        <span>
                          <GraduationCap size={15} />
                          {b.trainers || "Trainer not assigned"}
                        </span>
                      </div>
                      <div className="progress-label">
                        <span>Session progress</span>
                        <strong>
                          {b.completed} / {b.planned}
                        </strong>
                      </div>
                      <div className="progress">
                        <i
                          style={{
                            width: `${b.planned ? (b.completed / b.planned) * 100 : 0}%`,
                          }}
                        />
                      </div>
                      <div className="batch-dates">
                        {dateLabel(b.start_date)} — {dateLabel(b.end_date)}
                      </div>
                      <div className="card-actions">
                        <button
                          className="text-button"
                          onClick={() => void showMembers(b)}
                        >
                          View members <ArrowRight size={15} />
                        </button>
                        {user.role === "ADMIN" && (
                          <button
                            className="text-button"
                            onClick={() => batchDialog(b)}
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              ) : view === "announcements" ? (
                <div className="announcement-grid">
                  {rows.map((a) => (
                    <article className="card panel" key={a.id}>
                      <div className="section-heading">
                        <Badge value={a.audience} />
                        <small>{dateLabel(a.created_at)}</small>
                      </div>
                      <h2>{a.title}</h2>
                      <p className="preserve">{a.body}</p>
                      {a.batch_name && <small>{a.batch_name}</small>}
                    </article>
                  ))}
                </div>
              ) : view === "problems" && !submissions && !problem ? (
                <div className="batch-grid">
                  {rows.map((p) => (
                    <article className="card batch-card" key={p.id}>
                      <div className="section-heading">
                        <span className="batch-symbol">
                          <Code2 size={23} />
                        </span>
                        <Badge
                          value={
                            new Date(p.due_at) < new Date()
                              ? "Past due"
                              : "Open"
                          }
                        />
                      </div>
                      <h2>{p.title}</h2>
                      <p>{p.batch_name}</p>
                      <p className="clamp">{p.statement}</p>
                      <div className="language-tags">
                        {p.languages.map((l: string) => (
                          <span key={l}>{l}</span>
                        ))}
                      </div>
                      <div className="card-actions">
                        <small>Due {dateLabel(p.due_at)}</small>
                        <button
                          className="text-button"
                          onClick={() => {
                            setProblem(p);
                            setLanguage(p.languages[0]);
                            setOutput("");
                            setStdin(p.sample_input);
                          }}
                        >
                          Open assignment <ArrowUpRight size={16} />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : view === "problems" && problem ? (
                <section className="card coding-panel">
                  <div className="section-heading">
                    <h2>{problem.title}</h2>
                    <button
                      className="text-button"
                      onClick={() => setProblem(null)}
                    >
                      Back to assignments
                    </button>
                  </div>
                  <div className="coding-columns">
                    <div className="problem-statement">
                      <Badge value={problem.batch_name} />
                      <p className="preserve">{problem.statement}</p>
                      <h3>Sample input</h3>
                      <pre>{problem.sample_input || "(empty)"}</pre>
                      <h3>Sample output</h3>
                      <pre>{problem.sample_output || "(empty)"}</pre>
                      <small>
                        Due {dateLabel(problem.due_at)} · Late submissions are
                        recorded.
                      </small>
                    </div>
                    <div className="editor-pane">
                      <div className="editor-toolbar">
                        <select
                          aria-label="Programming language"
                          value={language}
                          onChange={(e) => setLanguage(e.target.value)}
                        >
                          {problem.languages.map((l: string) => (
                            <option key={l}>{l}</option>
                          ))}
                        </select>
                        <span>5 seconds · 256 MB · sandboxed</span>
                      </div>
                      <Editor
                        height="380px"
                        language={language === "cpp" ? "cpp" : language}
                        value={source}
                        onChange={(v) => setSource(v || "")}
                        theme="vs-dark"
                        options={{
                          minimap: { enabled: false },
                          fontSize: 14,
                          padding: { top: 18 },
                          scrollBeyondLastLine: false,
                          automaticLayout: true,
                        }}
                      />
                      <label>
                        Custom input
                        <textarea
                          value={stdin}
                          onChange={(e) => setStdin(e.target.value)}
                        />
                      </label>
                      <div className="editor-actions">
                        {[false, true].map((submit) => (
                          <button
                            key={String(submit)}
                            className={
                              "button " + (submit ? "primary" : "secondary")
                            }
                            disabled={busy || user.role !== "STUDENT"}
                            onClick={async () => {
                              setBusy(true);
                              setOutput("Running in the sandbox…");
                              try {
                                const r = await post("/api/v1/code", {
                                  problem_id: problem.id,
                                  language,
                                  source_code: source,
                                  input: stdin,
                                  submit,
                                });
                                setOutput(
                                  submit
                                    ? `${r.verdict}\nScore: ${r.score}% · ${r.passed_count}/${r.total_tests} tests passed${r.is_late ? " · Late submission" : ""}`
                                    : `${r.status}\n${r.stdout}\n${r.stderr}`,
                                );
                              } catch (e) {
                                setOutput((e as Error).message);
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            {submit ? "Submit solution" : "Run code"}
                          </button>
                        ))}
                      </div>
                      <pre className="output" aria-live="polite">
                        {output || "Your output will appear here."}
                      </pre>
                      {user.role !== "STUDENT" && (
                        <small>
                          Execution is available to learners. Review work in the
                          Submissions tab.
                        </small>
                      )}
                    </div>
                  </div>
                </section>
              ) : (
                <section className="card table-card">
                  <DataTable
                    rows={rows}
                    resource={
                      view === "reports"
                        ? report
                        : view === "problems"
                          ? "submissions"
                          : view
                    }
                    actions={(r) => {
                      if (view === "users" && r.role !== "ADMIN")
                        return (
                          <button
                            className="text-button"
                            onClick={() => userDialog(r)}
                          >
                            Edit
                          </button>
                        );
                      if (
                        view === "sessions" &&
                        user.role !== "STUDENT" &&
                        r.status === "PLANNED"
                      )
                        return (
                          <div className="row-actions">
                            <button
                              className="text-button"
                              onClick={() => void sessionDialog(r)}
                            >
                              Edit
                            </button>
                            <button
                              className="text-button"
                              onClick={() =>
                                setDialog({
                                  title: "Update session",
                                  action: "sessionStatus",
                                  extra: { id: r.id },
                                  fields: [
                                    select("status", "Status", [
                                      {
                                        value: "COMPLETED",
                                        label: "Completed",
                                      },
                                      {
                                        value: "CANCELLED",
                                        label: "Cancelled",
                                      },
                                    ]),
                                    {
                                      ...text(
                                        "covered_notes",
                                        "Topics covered",
                                        "",
                                        "textarea",
                                      ),
                                      required: false,
                                    },
                                    {
                                      ...text(
                                        "reason",
                                        "Correction reason (closed batch)",
                                      ),
                                      required: false,
                                    },
                                  ],
                                })
                              }
                            >
                              Update status
                            </button>
                          </div>
                        );
                      if (view === "leaves" && r.status === "PENDING")
                        return user.role === "ADMIN" ? (
                          <button
                            className="text-button"
                            onClick={() =>
                              setDialog({
                                title: "Decide leave request",
                                action: "leaveDecision",
                                extra: { id: r.id },
                                fields: [
                                  select("status", "Decision", [
                                    { value: "APPROVED", label: "Approve" },
                                    { value: "REJECTED", label: "Reject" },
                                  ]),
                                  {
                                    ...text(
                                      "comment",
                                      "Decision comment",
                                      "",
                                      "textarea",
                                    ),
                                    required: false,
                                  },
                                ],
                              })
                            }
                          >
                            Review
                          </button>
                        ) : r.user_id === user.id ? (
                          <button
                            className="text-button"
                            onClick={() =>
                              setDialog({
                                title: "Cancel this leave request?",
                                description:
                                  "Only pending requests can be cancelled.",
                                action: "leaveDecision",
                                extra: { id: r.id, status: "CANCELLED" },
                                fields: [],
                              })
                            }
                          >
                            Cancel
                          </button>
                        ) : null;
                      if (view === "stock")
                        return (
                          <div className="row-actions">
                            <button
                              className="text-button"
                              onClick={() =>
                                setDialog({
                                  title: "Record stock movement",
                                  action: "stockTransaction",
                                  extra: { item_id: r.id },
                                  fields: [
                                    select("type", "Movement", [
                                      { value: "RECEIVED", label: "Received" },
                                      { value: "ISSUED", label: "Issued" },
                                    ]),
                                    text("quantity", "Quantity", 1, "number"),
                                    text(
                                      "txn_date",
                                      "Date",
                                      dash?.today ||
                                        new Intl.DateTimeFormat("en-CA", {
                                          timeZone: "Asia/Kolkata",
                                        }).format(new Date()),
                                      "date",
                                    ),
                                    text("party", "Supplier / issued to"),
                                    text("remarks", "Reason / remarks"),
                                  ],
                                  transform: (v) => ({
                                    ...v,
                                    quantity: Number(v.quantity),
                                  }),
                                })
                              }
                            >
                              Receive / issue
                            </button>
                            <button
                              className="text-button"
                              onClick={() =>
                                setDialog({
                                  title: "Edit stock item",
                                  action: "stock",
                                  extra: { id: r.id },
                                  fields: [
                                    text("name", "Name", r.name),
                                    text("category", "Category", r.category),
                                    text("unit", "Unit", r.unit),
                                    text(
                                      "min_level",
                                      "Minimum level",
                                      r.min_level,
                                      "number",
                                    ),
                                  ],
                                  transform: (v) => ({
                                    ...v,
                                    min_level: Number(v.min_level),
                                  }),
                                })
                              }
                            >
                              Edit
                            </button>
                          </div>
                        );
                      if (view === "problems" && submissions)
                        return (
                          <button
                            className="text-button"
                            onClick={() => setDetail(r)}
                          >
                            View {user.role !== "STUDENT" ? "& review" : ""}
                          </button>
                        );
                      if (view === "audit")
                        return (
                          <button
                            className="text-button"
                            onClick={() => setDetail(r)}
                          >
                            Details
                          </button>
                        );
                      return null;
                    }}
                  />
                </section>
              )}
              {!rows.length && !loading && !problem && (
                <div className="card">
                  <Empty
                    title={
                      search || batch || from || to
                        ? "No matching records"
                        : "Your academy starts here"
                    }
                    body={
                      search || batch || from || to
                        ? "Try changing your search or filters."
                        : canCreate
                          ? "Use the button above to add your first record."
                          : "Your records will appear when your academy adds them."
                    }
                  />
                </div>
              )}
              {!problem && (
                <div className="pagination">
                  <span>
                    {total
                      ? `${(page - 1) * 20 + 1}–${Math.min(page * 20, total)} of ${total} records`
                      : "0 records"}
                    {loading ? " · Updating…" : ""}
                  </span>
                  <div>
                    <button
                      className="icon-button"
                      aria-label="Previous page"
                      disabled={page === 1 || loading}
                      onClick={() => setPage((p) => p - 1)}
                    >
                      <ChevronLeft size={18} />
                    </button>
                    <span>Page {page}</span>
                    <button
                      className="icon-button"
                      aria-label="Next page"
                      disabled={page * 20 >= total || loading}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      <ChevronRight size={18} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
          <footer className="footer">
            <span>Calibo AI Academy</span>
            <span>Built for better learning.</span>
          </footer>
        </main>
      </div>
      {selectedBatch && view === "batches" && (
        <Modal
          title={selectedBatch.name + " · Members"}
          close={() => setSelectedBatch(null)}
        >
          <div className="section-heading">
            <p>Learners and trainers assigned to this batch.</p>
            {user.role === "ADMIN" && (
              <button
                className="button primary small"
                onClick={() => void memberDialog()}
              >
                <Plus size={16} />
                Assign member
              </button>
            )}
          </div>
          {members.length ? (
            members.map((m) => (
              <div className="attendance-row" key={m.id}>
                <div>
                  <strong>{m.name}</strong>
                  <small>
                    {nice(m.role)} · {m.code}
                    {m.is_primary ? " · Primary trainer" : ""}
                  </small>
                </div>
                {user.role === "ADMIN" && (
                  <button
                    className="text-button"
                    onClick={() =>
                      setDialog({
                        title: "Remove batch member",
                        action: "member",
                        extra: {
                          batch_id: selectedBatch.id,
                          user_id: m.id,
                          remove: true,
                        },
                        fields: [
                          {
                            ...text(
                              "reason",
                              "Correction reason (closed batch)",
                            ),
                            required: selectedBatch.status === "CLOSED",
                          },
                        ],
                      })
                    }
                  >
                    Remove
                  </button>
                )}
              </div>
            ))
          ) : (
            <Empty title="No members assigned" />
          )}
          <button
            className="button secondary"
            onClick={() => void showMembers(selectedBatch)}
          >
            Refresh members
          </button>
        </Modal>
      )}
      {detail && (
        <Modal
          title={view === "audit" ? "Audit details" : detail.title}
          close={() => setDetail(null)}
        >
          {view === "audit" ? (
            <pre className="detail-json">
              {JSON.stringify(
                { before: detail.old_value, after: detail.new_value },
                null,
                2,
              )}
            </pre>
          ) : (
            <>
              <div className="section-heading">
                <Badge value={detail.verdict} />
                <strong>{detail.score}%</strong>
              </div>
              <p>
                {detail.student_name} · {nice(detail.language)}
                {detail.is_late ? " · Late" : ""}
              </p>
              <pre className="source-preview">{detail.source_code}</pre>
              <p>{detail.reviewer_comment || "No review yet."}</p>
              {user.role !== "STUDENT" && (
                <button
                  className="button primary"
                  onClick={() =>
                    setDialog({
                      title: "Review submission",
                      action: "review",
                      extra: { id: detail.id },
                      fields: [
                        text("score", "Score (0–100)", detail.score, "number"),
                        text(
                          "comment",
                          "Review comment",
                          detail.reviewer_comment,
                          "textarea",
                        ),
                      ],
                      transform: (v) => ({ ...v, score: Number(v.score) }),
                    })
                  }
                >
                  Add review
                </button>
              )}
            </>
          )}
        </Modal>
      )}
      {dialog && (
        <Modal title={dialog.title} close={() => !busy && setDialog(null)}>
          <p>{dialog.description}</p>
          <DynamicForm
            dialog={dialog}
            busy={busy}
            onSubmit={async (values) => {
              try {
                await perform(dialog.action, {
                  ...dialog.extra,
                  ...(dialog.transform ? dialog.transform(values) : values),
                });
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          />
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </Modal>
      )}
      {importOpen && (
        <Modal
          title="Import learners"
          close={() => !busy && setImportOpen(false)}
        >
          <p>
            Upload a CSV under 2 MB with up to 20 learners. Required headers:
            name,email,phone. Optional header: code. Every imported learner must
            change the temporary password at first login.
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget),
                file = f.get("file") as File;
              setError("");
              setBusy(true);
              try {
                if (
                  !file.name.toLowerCase().endsWith(".csv") ||
                  file.size > 2000000
                )
                  throw Error("Choose a CSV file under 2 MB.");
                const r = await post("/api/v1/importUsers", {
                  csv: await file.text(),
                  password: f.get("password"),
                });
                setImportResults(r.results);
                setBusy(false);
                await load();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              CSV file
              <input type="file" name="file" accept=".csv,text/csv" required />
            </label>
            <label>
              Temporary password
              <PasswordInput
                name="password"
                minLength={8}
                maxLength={72}
                required
              />
            </label>
            <button className="button primary" disabled={busy}>
              {busy ? "Importing…" : "Import learners"}
            </button>
          </form>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {importResults.length > 0 && (
            <div className="import-results" aria-live="polite">
              {importResults.map((r) => (
                <p key={r.row}>
                  Row {r.row}: {r.status}
                  {r.message ? " — " + r.message : ""}
                </p>
              ))}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const dialogs = document.querySelectorAll('[role="dialog"]');
      if (dialogs[dialogs.length - 1] !== panel.current) return;
      if (e.key === "Escape") close();
      if (e.key === "Tab") {
        const controls = panel.current?.querySelectorAll<HTMLElement>(
          "button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]",
        );
        if (!controls?.length) return;
        const first = controls[0],
          last = controls[controls.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [close]);
  return (
    <div className="modal-backdrop" onClick={close}>
      <section
        ref={panel}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="section-heading">
          <h2>{title}</h2>
          <button
            autoFocus
            className="icon-button"
            aria-label="Close dialog"
            onClick={close}
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const [visible, setVisible] = useState(false);
  return (
    <span className="password-field">
      <input {...props} type={visible ? "text" : "password"} />
      <button
        type="button"
        className="password-toggle"
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        onClick={() => setVisible((value) => !value)}
      >
        {visible ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </span>
  );
}
function DynamicForm({
  dialog,
  busy,
  onSubmit,
}: {
  dialog: Dialog;
  busy: boolean;
  onSubmit: (v: Row) => void;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const values = Object.fromEntries(new FormData(e.currentTarget));
        onSubmit(values);
      }}
    >
      <div className="form-grid">
        {dialog.fields.map((f) => (
          <label key={f.name} className={f.wide ? "wide" : ""}>
            <span className="field-title">
              {f.label}
              {f.required !== false && (
                <span className="required" aria-label="required">
                  *
                </span>
              )}
            </span>
            {f.type === "select" ? (
              <select
                name={f.name}
                defaultValue={f.value || ""}
                required={f.required !== false}
              >
                <option value="">Select…</option>
                {f.options?.map((o) => (
                  <option value={o.value} key={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : f.type === "textarea" ? (
              <textarea
                name={f.name}
                defaultValue={f.value}
                required={f.required !== false}
                rows={4}
              />
            ) : f.type === "password" ? (
              <PasswordInput
                name={f.name}
                defaultValue={f.value}
                required={f.required !== false}
                maxLength={72}
                autoComplete="new-password"
              />
            ) : (
              <input
                name={f.name}
                type={f.type || "text"}
                defaultValue={f.value}
                required={f.required !== false}
                min={f.type === "number" ? 0 : undefined}
                maxLength={f.type === "password" ? 72 : undefined}
              />
            )}
          </label>
        ))}
      </div>
      <div className="form-footer">
        <button className="button primary" disabled={busy}>
          {busy ? "Saving…" : "Save changes"}
          <ArrowRight size={16} />
        </button>
      </div>
    </form>
  );
}
function DataTable({
  rows,
  resource,
  actions,
}: {
  rows: Row[];
  resource: string;
  actions: (r: Row) => ReactNode;
}) {
  const columns: Record<string, [string, string][]> = {
    users: [
      ["name", "Name"],
      ["code", "Learner / employee ID"],
      ["phone", "Phone"],
      ["email", "Email"],
      ["role", "Role"],
      ["active", "Status"],
    ],
    sessions: [
      ["topic", "Topic"],
      ["batch_name", "Batch"],
      ["session_date", "Date"],
      ["start_time", "Time"],
      ["trainer_name", "Trainer"],
      ["status", "Status"],
    ],
    attendance: [
      ["student_name", "Learner"],
      ["code", "ID"],
      ["batch_name", "Batch"],
      ["session_date", "Date"],
      ["status", "Status"],
    ],
    attendanceSummary: [
      ["student_name", "Learner"],
      ["batch_name", "Batch"],
      ["working_days", "Working days"],
      ["present_days", "Present"],
      ["percentage", "Attendance"],
    ],
    leaves: [
      ["applicant", "Applicant"],
      ["leave_type", "Type"],
      ["from_date", "From"],
      ["to_date", "To"],
      ["reason", "Reason"],
      ["status", "Status"],
      ["decision_comment", "Decision comment"],
    ],
    feedback: [
      ["author", "From"],
      ["target_name", "About"],
      ["target_type", "Type"],
      ["rating", "Rating"],
      ["comment", "Feedback"],
    ],
    stock: [
      ["name", "Item"],
      ["category", "Category"],
      ["available_qty", "Available"],
      ["unit", "Unit"],
      ["min_level", "Minimum"],
    ],
    stockTransactions: [
      ["item_name", "Item"],
      ["type", "Movement"],
      ["quantity", "Quantity"],
      ["txn_date", "Date"],
      ["party", "Supplier / recipient"],
      ["remarks", "Remarks"],
    ],
    submissions: [
      ["title", "Assignment"],
      ["student_name", "Learner"],
      ["language", "Language"],
      ["verdict", "Verdict"],
      ["score", "Score"],
      ["is_late", "Late"],
      ["reviewer_comment", "Review"],
    ],
    audit: [
      ["created_at", "Time"],
      ["actor", "Actor"],
      ["action", "Action"],
      ["entity", "Record type"],
    ],
  };
  const cols = columns[resource] || [];
  if (!rows.length) return null;
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {cols.map(([k, l]) => (
              <th key={k}>{l}</th>
            ))}
            <th>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id || i}>
              {cols.map(([k]) => (
                <td key={k}>
                  {["status", "role", "verdict", "type"].includes(k) ? (
                    <Badge
                      value={r.overdue && k === "status" ? "OVERDUE" : r[k]}
                    />
                  ) : k === "active" ? (
                    <Badge value={r[k] ? "Active" : "Inactive"} />
                  ) : k === "percentage" ? (
                    <span
                      className={
                        Number(r[k]) < 75 ? "low-percentage" : "good-percentage"
                      }
                    >
                      {Number(r[k]).toFixed(2)}%
                      {!r.working_days && <small>No sessions yet</small>}
                    </span>
                  ) : k === "rating" ? (
                    <span className="rating">
                      {"★".repeat(r[k])}
                      <small>{r[k]} / 5</small>
                    </span>
                  ) : k === "is_late" ? (
                    r[k] ? (
                      "Yes"
                    ) : (
                      "No"
                    )
                  ) : k.endsWith("_date") ? (
                    dateLabel(r[k])
                  ) : k === "created_at" ? (
                    new Date(r[k]).toLocaleString("en-IN")
                  ) : k === "available_qty" ? (
                    <span
                      className={
                        r.available_qty < r.min_level ? "low-percentage" : ""
                      }
                    >
                      {r[k]}
                      {r.available_qty < r.min_level ? " · Low stock" : ""}
                    </span>
                  ) : (
                    String(r[k] ?? "—")
                  )}
                </td>
              ))}
              <td>{actions(r)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Dashboard({
  data,
  user,
  go,
}: {
  data: Row;
  user: User;
  go: (id: string) => void;
}) {
  const c = data.counts;
  const present = data.summary.reduce(
      (n: number, r: Row) => n + Number(r.present_days),
      0,
    ),
    working = data.summary.reduce(
      (n: number, r: Row) => n + Number(r.working_days),
      0,
    ),
    attendance = working ? (present / working) * 100 : 0;
  const stats =
    user.role === "STUDENT"
      ? [
          {
            label: "My attendance",
            value: attendance.toFixed(1) + "%",
            hint: working
              ? `${present} present / ${working} working days`
              : "No sessions yet",
            icon: ClipboardCheck,
            color: "purple",
          },
          {
            label: "My batches",
            value: c.batches,
            hint: "Your active learning groups",
            icon: Layers,
            color: "blue",
          },
          {
            label: "Sessions completed",
            value: c.completed,
            hint: `${c.planned} sessions planned`,
            icon: CheckCircle2,
            color: "green",
          },
          {
            label: "Pending leave",
            value: c.pending_leaves,
            hint: "Awaiting a decision",
            icon: Clock,
            color: "orange",
          },
        ]
      : [
          {
            label: "Active learners",
            value: c.students,
            hint: "Across your assigned academy scope",
            icon: Users,
            color: "purple",
          },
          {
            label: "Active batches",
            value: c.batches,
            hint:
              user.role === "ADMIN"
                ? `${c.trainers} trainers in the academy`
                : "Your assigned learning groups",
            icon: Layers,
            color: "blue",
          },
          {
            label: "Sessions completed",
            value: c.completed,
            hint: `${c.planned} sessions still planned`,
            icon: CheckCircle2,
            color: "green",
          },
          {
            label: "Pending leave",
            value: c.pending_leaves,
            hint:
              user.role === "ADMIN"
                ? "Requests waiting for your review"
                : "Your requests awaiting a decision",
            icon: Clock,
            color: "orange",
          },
        ];
  return (
    <>
      {user.role !== "ADMIN" && (
        <section className="welcome-banner">
          <div>
            <span className="banner-kicker">
              LEARNING, WITHOUT THE ADMIN CHAOS
            </span>
            <h2>More time for what matters.</h2>
            <p>Your people, plans and progress. Connected in one workspace.</p>
            <button onClick={() => go("batches")}>
              Explore your batches
              <ArrowUpRight size={17} />
            </button>
          </div>
          <div className="banner-art" aria-hidden="true">
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <div className="art-tile tile-book">
              <BookOpen size={35} />
            </div>
            <div className="art-tile tile-check">
              <CheckCircle2 size={25} />
            </div>
            <div className="art-tile tile-code">
              <Code2 size={25} />
            </div>
            <span className="spark spark-one">✦</span>
            <span className="spark spark-two">✦</span>
          </div>
        </section>
      )}
      <section className="stats-grid">
        {stats.map((s) => (
          <article className="card stat-card" key={s.label}>
            <div className="stat-top">
              <span>{s.label}</span>
              <span className={"stat-icon " + s.color}>
                <s.icon size={19} />
              </span>
            </div>
            <strong>{s.value}</strong>
            <small>{s.hint}</small>
          </article>
        ))}
      </section>
      <div className="dashboard-grid">
        <section className="card panel">
          <div className="section-heading">
            <div>
              <h2>Learning progress</h2>
              <p>A snapshot of participation and delivery</p>
            </div>
            <span className="subtle-tag">All time</span>
          </div>
          <div className="progress-overview">
            <div
              className="donut"
              style={{
                background: `conic-gradient(#096eea ${c.completed + c.planned ? (c.completed / (c.completed + c.planned)) * 360 : 0}deg, #e4eef9 0deg)`,
              }}
            >
              <div>
                <strong>
                  {c.completed + c.planned
                    ? Math.round(
                        (c.completed / (c.completed + c.planned)) * 100,
                      )
                    : 0}
                  %
                </strong>
                <span>completed</span>
              </div>
            </div>
            <div className="progress-legend">
              <div>
                <span>
                  <i className="legend-dot purple-bg" />
                  Completed sessions
                </span>
                <strong>{c.completed}</strong>
              </div>
              <div>
                <span>
                  <i className="legend-dot light-bg" />
                  Planned sessions
                </span>
                <strong>{c.planned}</strong>
              </div>
              <div className="legend-divider" />
              <div>
                <span>
                  Attendance
                  {data.summaryTotal > 100 ? " (first 100 records)" : ""}
                </span>
                <strong>{attendance.toFixed(1)}%</strong>
              </div>
              <small>
                {working
                  ? "Present days / scheduled working days"
                  : "No sessions yet — your progress will appear here."}
              </small>
            </div>
          </div>
          <button className="text-button" onClick={() => go("reports")}>
            View detailed reports
            <ArrowRight size={16} />
          </button>
        </section>
        <section className="card panel">
          <div className="section-heading">
            <div>
              <h2>Quick actions</h2>
              <p>A little less clicking. A little more doing.</p>
            </div>
          </div>
          <div className="quick-grid">
            {(user.role === "ADMIN"
              ? [
                  ["users", "Manage people", Users],
                  ["sessions", "Plan sessions", CalendarDays],
                  ["leaves", "Review leave", ClipboardCheck],
                  ["announcements", "Share an update", Bell],
                ]
              : user.role === "TRAINER"
                ? [
                    ["attendance", "Mark attendance", ClipboardCheck],
                    ["sessions", "Plan sessions", CalendarDays],
                    ["batches", "My batches", Layers],
                    ["feedback", "Share feedback", MessageSquare],
                  ]
                : [
                    ["attendance", "My attendance", ClipboardCheck],
                    ["batches", "My batches", Layers],
                    ["leaves", "Request leave", Clock],
                    ["feedback", "Give feedback", MessageSquare],
                  ]
            ).map(([id, label, Icon]) => {
              const I = Icon as typeof Users;
              return (
                <button key={String(id)} onClick={() => go(String(id))}>
                  <I size={21} />
                  <span>{String(label)}</span>
                  <ArrowUpRight size={15} />
                </button>
              );
            })}
          </div>
        </section>
        <section className="card panel">
          <div className="section-heading">
            <div>
              <h2>Upcoming sessions</h2>
              <p>What’s next on the learning calendar</p>
            </div>
            <button className="text-button" onClick={() => go("sessions")}>
              View all
              <ArrowRight size={15} />
            </button>
          </div>
          {data.upcoming.length ? (
            data.upcoming.map((s: Row) => (
              <div className="session-item" key={s.id}>
                <div className="calendar-tile">
                  <strong>{new Date(s.session_date).getDate()}</strong>
                  <span>
                    {new Date(s.session_date).toLocaleDateString("en-IN", {
                      month: "short",
                    })}
                  </span>
                </div>
                <div>
                  <h3>{s.topic}</h3>
                  <p>
                    {s.batch_name} · {s.trainer_name}
                  </p>
                </div>
                <span className="session-time">{s.start_time.slice(0, 5)}</span>
              </div>
            ))
          ) : (
            <Empty
              title="A fresh calendar"
              body="Planned sessions will appear here. Get your next learning day on the calendar."
            />
          )}
        </section>
        <section className="card panel">
          <div className="section-heading">
            <div>
              <h2>Academy updates</h2>
              <p>The latest from your community</p>
            </div>
            <Bell size={18} />
          </div>
          {data.announcements.length ? (
            data.announcements.map((a: Row) => (
              <div className="update-item" key={a.id}>
                <span className="update-dot" />
                <div>
                  <small>{dateLabel(a.created_at)}</small>
                  <h3>{a.title}</h3>
                  <p className="clamp">{a.body}</p>
                </div>
              </div>
            ))
          ) : (
            <Empty
              title="You’re all caught up"
              body="New academy announcements will appear here."
            />
          )}
          <button className="text-button" onClick={() => go("announcements")}>
            All announcements
            <ArrowRight size={16} />
          </button>
        </section>
      </div>
    </>
  );
}
function PasswordForm({ onDone }: { onDone: () => void }) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        if (f.get("password") !== f.get("confirm")) {
          setError("Passwords do not match.");
          return;
        }
        setBusy(true);
        try {
          await post("/api/auth/password", {
            current: f.get("current"),
            password: f.get("password"),
          });
          onDone();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        Current password
        <PasswordInput
          name="current"
          required
          autoComplete="current-password"
        />
      </label>
      <label>
        New password
        <PasswordInput
          name="password"
          required
          minLength={8}
          maxLength={72}
          autoComplete="new-password"
        />
      </label>
      <label>
        Confirm new password
        <PasswordInput name="confirm" required autoComplete="new-password" />
      </label>
      <small>At least 8 characters with a letter, number and symbol.</small>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button className="button primary" disabled={busy}>
        {busy ? "Updating…" : "Change password"}
      </button>
    </form>
  );
}
function Login({ onLogin }: { onLogin: () => Promise<void> }) {
  const [mode, setMode] = useState("login"),
    [token, setToken] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("reset");
    if (t) {
      setMode("reset");
      setToken(t);
      history.replaceState({}, "", "/workspace");
    }
  }, []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    const f = new FormData(e.currentTarget);
    try {
      if (mode === "login") {
        await post("/api/auth/login", {
          email: f.get("email"),
          password: f.get("password"),
        });
        await onLogin();
      } else if (mode === "forgot") {
        await post("/api/auth/forgot", { email: f.get("email") });
        setMode("login");
        setNotice(
          "If an active account exists, a reset link has been emailed. Check your inbox and spam folder.",
        );
      } else {
        await post("/api/auth/reset", { token, password: f.get("password") });
        setMode("login");
        setNotice("Password reset. Sign in with your new password.");
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="login-page">
      <section className="login-story">
        <div className="brand">
          <a href="/" aria-label="Calibo AI Academy home">
            <Image
              className="academy-logo"
              src="/calibo-ai-academy-logo.png"
              width={311}
              height={108}
              alt="Calibo AI Academy"
              priority
            />
          </a>
        </div>
        <div className="login-story-copy">
          <span className="banner-kicker">ONE CONNECTED ACADEMY</span>
          <h1>
            Great learning.
            <br />
            Thoughtfully
            <br />
            <em>managed.</em>
          </h1>
          <p>
            Bring your people, plans and progress together.
            <br />
            Make room for what comes next.
          </p>
          <div className="login-features">
            <span>
              <ClipboardCheck size={17} />
              Attendance, simplified
            </span>
            <span>
              <Code2 size={17} />
              Practice with purpose
            </span>
            <span>
              <Layers size={17} />
              Every batch, connected
            </span>
          </div>
        </div>
        <div className="login-story-footer">
          Training & Academy Management System{" "}
          <span>© {new Date().getFullYear()} Calibo</span>
        </div>
      </section>
      <section className="login-form-side">
        <div className="auth-card">
          <span className="login-eyebrow">YOUR LEARNING WORKSPACE</span>
          <h1>
            {mode === "login"
              ? "Welcome back."
              : mode === "forgot"
                ? "Forgot your password?"
                : "A fresh start."}
          </h1>
          <p>
            {mode === "login"
              ? "Sign in to your Calibo AI Academy account."
              : mode === "forgot"
                ? "We’ll send you a secure password reset link."
                : "Choose a new password for your account."}
          </p>
          <form onSubmit={submit}>
            {mode !== "reset" && (
              <label>
                Email address
                <input
                  name="email"
                  type="email"
                  placeholder="you@calibo.com"
                  required
                  autoComplete="username"
                />
              </label>
            )}
            {mode !== "forgot" && (
              <label>
                Password
                <PasswordInput
                  name="password"
                  placeholder="Enter your password"
                  required
                  minLength={mode === "reset" ? 8 : undefined}
                  maxLength={72}
                  autoComplete={
                    mode === "reset" ? "new-password" : "current-password"
                  }
                />
              </label>
            )}
            {mode === "login" && (
              <div className="forgot-row">
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    setMode("forgot");
                    setError("");
                  }}
                >
                  Forgot password?
                </button>
              </div>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            {notice && (
              <p className="form-success" role="status">
                {notice}
              </p>
            )}
            <button className="button primary login-submit" disabled={busy}>
              {busy
                ? "Please wait…"
                : mode === "login"
                  ? "Sign in"
                  : mode === "forgot"
                    ? "Send reset link"
                    : "Reset password"}
              <ArrowRight size={18} />
            </button>
          </form>
          {mode !== "login" && (
            <button
              className="text-button back-login"
              onClick={() => {
                setMode("login");
                setError("");
              }}
            >
              Back to sign in
            </button>
          )}
          <div className="login-help">
            <ShieldCheck size={18} />
            <span>
              Your workspace is protected.
              <br />
              Need an account? Contact your academy administrator.
            </span>
          </div>
        </div>
        <p className="login-bottom">
          A little less admin. A lot more learning.
        </p>
      </section>
    </div>
  );
}
