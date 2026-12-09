import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  BrowserRouter,
  NavLink,
  Routes,
  Route,
  useLocation,
} from "react-router-dom";
import {
  Database,
  CircleAlert,
  FlaskConical,
  LayoutDashboard,
  Workflow,
} from "lucide-react";
import { client, Run, useData, State } from "./network";
import { type Row } from "./ui";
import { Dashboard } from "./Dashboard";
import { Runs } from "./Runs";
import { Browse } from "./Workbench";
import { Evaluation } from "./Evaluation";
import "@fontsource-variable/geist/wght.css";
import "./style.css";
const pages = [
  ["/", "Dashboard", LayoutDashboard],
  ["/runs", "Reconciliation runs", Workflow],
  ["/transactions", "Transactions", Database],
  ["/exceptions", "Exceptions", CircleAlert],
  ["/evaluation", "Evaluation", FlaskConical],
] as const;
function App() {
  const runs = useData("/reconciliation/runs", true),
    [selected, select] = useState(""),
    loc = useLocation();
  const choices: Row[] = runs.data ?? [],
    id =
      selected ||
      choices.find((r) => r.demo)?.id ||
      choices.find((r) => r.performance)?.id ||
      choices.at(-1)?.id ||
      "";
  const state = choices.find((r) => r.id === id)?.attempts[0]?.status;
  useEffect(() => {
    if (state === "COMPLETED")
      client.invalidateQueries({
        predicate: (q) => q.queryKey[0] !== "/reconciliation/runs",
      });
  }, [id, state]);
  const title = pages.find(([p]) => p === loc.pathname)?.[1] ?? "Dashboard";
  return (
    <Run.Provider value={id}>
      <div className="shell">
        <aside>
          <div className="brand">
            <span>
              <img src="/logo.svg" alt="" width="24" height="24" />
            </span>
            payEcheck
          </div>
          <nav>
            {pages.map(([p, label, Icon]) => (
              <NavLink key={p} to={p} end>
                <Icon size={18} />
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="analyst">
            <b>DA</b>
            <div>Demo Analyst</div>
          </div>
        </aside>
        <main>
          <header>
            <span>
              <strong>{title}</strong>
            </span>
            <label>
              Active run{" "}
              <select value={id} onChange={(e) => select(e.target.value)}>
                <option value="" disabled>
                  Select a run
                </option>
                {choices.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id.slice(0, 8)} ·{" "}
                    {r.cutoff ?? new Date(r.createdAt).toLocaleDateString()}
                  </option>
                ))}
              </select>
            </label>
          </header>
          <article>
            <State q={runs} />
            <Routes>
              <Route path="/" element={<Dashboard key={id} runs={choices} />} />
              <Route
                path="/runs"
                element={<Runs runs={choices} select={select} />}
              />
              <Route
                path="/transactions"
                element={<Browse key={"t" + id} exception={false} />}
              />
              <Route
                path="/exceptions"
                element={<Browse key={"e" + id} exception />}
              />
              <Route path="/evaluation" element={<Evaluation />} />
            </Routes>
          </article>
        </main>
      </div>
    </Run.Provider>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);
