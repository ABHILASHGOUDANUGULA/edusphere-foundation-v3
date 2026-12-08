
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function handleLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) throw new Error("Supabase is not configured.");

      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) throw error;

      router.replace("/");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Login failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={styles.page}>
      <form onSubmit={handleLogin} style={styles.card}>
        <div style={styles.logo}>EDUSPHERE</div>
        <h1 style={styles.heading}>Welcome back</h1>
        <p style={styles.subheading}>Sign in to your educational workspace.</p>

        <label style={styles.label}>Email address</label>
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Enter your email"
          style={styles.input}
        />

        <label style={styles.label}>Password</label>
        <input
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Enter your password"
          style={styles.input}
        />

        {message && <p style={styles.error}>{message}</p>}

        <button type="submit" disabled={loading} style={styles.button}>
          {loading ? "Signing in..." : "Sign In"}
        </button>

        <p style={styles.footer}>
          New to EDUSPHERE? <Link href="/signup">Create an account</Link>
        </p>
      </form>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    display: "grid",
    placeItems: "center",
    background: "#f1f5f9",
    padding: 24,
  },
  card: {
    width: "100%",
    maxWidth: 430,
    boxSizing: "border-box",
    background: "#fff",
    padding: 36,
    borderRadius: 18,
    boxShadow: "0 12px 40px rgba(15,23,42,.08)",
  },
  logo: { fontSize: 27, fontWeight: 850, color: "#1d4ed8", letterSpacing: 1 },
  heading: { fontSize: 26, color: "#172554", margin: "25px 0 5px" },
  subheading: { color: "#64748b", marginBottom: 28 },
  label: { display: "block", color: "#334155", fontWeight: 600, fontSize: 14 },
  input: {
    display: "block",
    width: "100%",
    boxSizing: "border-box",
    padding: 13,
    margin: "7px 0 19px",
    border: "1px solid #cbd5e1",
    borderRadius: 8,
    color: "#172554",
    background: "#fff",
  },
  button: {
    width: "100%",
    padding: 14,
    border: 0,
    borderRadius: 8,
    background: "#2563eb",
    color: "#fff",
    fontWeight: 700,
    cursor: "pointer",
  },
  error: { color: "#dc2626", fontSize: 14 },
  footer: { textAlign: "center", marginTop: 24, color: "#64748b", fontSize: 14 },
};
