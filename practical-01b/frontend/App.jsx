import React, { useState } from "react";
import { createRoot } from "react-dom/client";

const API_URL = import.meta.env.VITE_API_URL;

function App() {
  const [text, setText] = useState("");
  const [summary, setSummary] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function summarize(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setSummary("");

    try {
      if (!API_URL) throw new Error("API URL is not configured.");

      const response = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || "Could not generate summary.");
      }
      setSummary(data.summary);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main>
      <h1>Business document summarizer</h1>
      <p>Paste business text or meeting notes to extract the main points.</p>
      <form onSubmit={summarize}>
        <label htmlFor="document">Document text</label>
        <textarea
          id="document"
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={10}
          required
          maxLength={8000}
          disabled={loading}
        />
        <p>{text.length.toLocaleString()} / 8,000 characters</p>
        <button disabled={loading || !text.trim()}>
          {loading ? "Summarizing..." : "Generate summary"}
        </button>
      </form>
      {error && <p role="alert" className="error">{error}</p>}
      {summary && (
        <section aria-live="polite">
          <h2>Summary</h2>
          <pre>{summary}</pre>
        </section>
      )}
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);
