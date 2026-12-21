"use client";

import { createContext, useContext, useState } from "react";

type QueryValue = { query: string; setQuery: (value: string) => void };

const QueryContext = createContext<QueryValue>({ query: "", setQuery: () => {} });

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [query, setQuery] = useState("");
  return <QueryContext.Provider value={{ query, setQuery }}>{children}</QueryContext.Provider>;
}

export function useHubQuery() {
  return useContext(QueryContext);
}
