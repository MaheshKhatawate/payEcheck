import React from "react";
import { QueryClient, useQuery } from "@tanstack/react-query";
export async function api(path: string, opts?: RequestInit) {
  const res = await fetch("/api" + path, opts);
  const data = await res.json();
  if (!res.ok) throw Error(data.error || res.statusText);
  return data;
}
export const client = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});
export const useData = (path: string, poll = false, enabled = true) =>
  useQuery({
    queryKey: [path],
    enabled,
    queryFn: () => api(path),
    refetchInterval: poll ? 2000 : false,
  });
export function State({
  q,
}: {
  q: { isLoading: boolean; error: Error | null };
}) {
  return q.isLoading ? (
    <p role="status">Loading records…</p>
  ) : q.error ? (
    <p role="alert">{q.error.message}</p>
  ) : null;
}
export const Run = React.createContext("");
export const usePath = (path: string) => {
  const id = React.useContext(Run);
  return (
    path + (path.includes("?") ? "&" : "?") + "runId=" + encodeURIComponent(id)
  );
};
export function Heading({
  title,
  sub,
  children,
}: {
  title: string;
  sub: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="heading">
      <div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      {children}
    </section>
  );
}
