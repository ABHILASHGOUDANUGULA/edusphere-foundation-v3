
"use client";

import { useState } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function SignupPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);

  async function handleSignup(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setMessage("");
    setSuccess(false);

    try {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) throw new Error("Supabase is not configured.");

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: name },
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (error) throw error;

      if (data.session) {
        setSuccess(true);
        setMessage("Your account is ready. You can now sign in.");
      } else {
        setSuccess(true);
        setMessage("Registration successful. Please check your email and confirm your account.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Registration failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={styles.page}>
      <form onSubmit={handleSignup} style={styles.card}>
        <div style={styles.logo}>EDUSPHERE</div>
        <h1 style={styles.heading}>Create your account</h1>
        <p style={styles.subheading}>Join your educational resource workspace.</p>

        <label style={styles.label}>Full name</label>
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Enter your name"
          style={styles.input}
        />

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
          minLength={8}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="At least 8 characters"
          style={styles.input}
        />

        {message && (
          <p style={{ color: success ? "#15803d" : "#dc2626", fontSize: 14 }}>
            {message}
          </p>
        )}

        <button type="submit" disabled={loading} style={styles.button}>
          {loading ? "Creating account..." : "Create Account"}
        </button>

        <p style={styles.footer}>
          Already registered? <Link href="/login">Sign in</Link>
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
  footer: { textAlign: "center", marginTop: 24, color: "#64748b", fontSize: 14 },
};
