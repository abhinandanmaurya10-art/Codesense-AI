import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  Play,
  ShieldAlert,
  Upload,
  Bookmark,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { createReview, ReviewResult } from "@/lib/review";

type DiffLine = { kind: "context" | "removed" | "added"; text: string };

function createCodeDiff(original: string, corrected: string) {
  const originalLines = original.split("\n");
  const correctedLines = corrected.split("\n");
  const diff: DiffLine[] = [];
  const cells = (originalLines.length + 1) * (correctedLines.length + 1);
  const canComputeLcs = cells <= 250_000 && originalLines.length + correctedLines.length <= 2_000;

  if (canComputeLcs) {
    const lcs = Array.from(
      { length: originalLines.length + 1 },
      () => new Uint32Array(correctedLines.length + 1),
    );
    for (let i = originalLines.length - 1; i >= 0; i--) {
      for (let j = correctedLines.length - 1; j >= 0; j--) {
        lcs[i][j] =
          originalLines[i] === correctedLines[j]
            ? lcs[i + 1][j + 1] + 1
            : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
      }
    }

    let i = 0;
    let j = 0;
    while (i < originalLines.length || j < correctedLines.length) {
      if (
        i < originalLines.length &&
        j < correctedLines.length &&
        originalLines[i] === correctedLines[j]
      ) {
        diff.push({ kind: "context", text: originalLines[i] });
        i++;
        j++;
      } else if (
        j < correctedLines.length &&
        (i === originalLines.length || lcs[i][j + 1] >= lcs[i + 1][j])
      ) {
        diff.push({ kind: "added", text: correctedLines[j++] });
      } else {
        diff.push({ kind: "removed", text: originalLines[i++] });
      }
    }
  } else {
    let prefix = 0;
    while (
      prefix < originalLines.length &&
      prefix < correctedLines.length &&
      originalLines[prefix] === correctedLines[prefix]
    ) {
      diff.push({ kind: "context", text: originalLines[prefix] });
      prefix++;
    }

    let originalEnd = originalLines.length;
    let correctedEnd = correctedLines.length;
    while (
      originalEnd > prefix &&
      correctedEnd > prefix &&
      originalLines[originalEnd - 1] === correctedLines[correctedEnd - 1]
    ) {
      originalEnd--;
      correctedEnd--;
    }

    for (let i = prefix; i < originalEnd; i++) {
      diff.push({ kind: "removed", text: originalLines[i] });
    }
    for (let i = prefix; i < correctedEnd; i++) {
      diff.push({ kind: "added", text: correctedLines[i] });
    }
    for (let i = originalEnd; i < originalLines.length; i++) {
      diff.push({ kind: "context", text: originalLines[i] });
    }
  }

  return diff
    .map(({ kind, text }) => `${kind === "context" ? " " : kind === "removed" ? "-" : "+"} ${text}`)
    .join("\n");
}

export function ReviewWorkspace() {
  const [code, setCode] = useState(`async function validateUser(token) {
  if (token == null) {
    eval(token);
  }
  const user = await db.query("SELECT * FROM users WHERE token='\${token}'");
  return user;
}`);
  const [reviewResult, setReviewResult] = useState<ReviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [source, setSource] = useState<"textarea" | "uploaded">("textarea");
  const [fileName, setFileName] = useState("");
  const [isMarked, setIsMarked] = useState(false);
  const [attachment, setAttachment] = useState<{
    mimeType: string;
    data: string;
    name: string;
  } | null>(null);
  const [isReviewingFix, setIsReviewingFix] = useState(false);

  async function handleReview() {
    setError("");
    setIsReviewingFix(false);
    setBusy(true);
    try {
      const result = await createReview({
        code,
        source,
        fileName: fileName || undefined,
        isMarked,
        attachment: attachment || undefined,
      });
      setReviewResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Review failed");
    } finally {
      setBusy(false);
    }
  }

  async function processFile(file: File) {
    setError("");
    if (file.size > 10 * 1024 * 1024) {
      setError("File is too large. Maximum size is 10 MB.");
      return;
    }

    const isTextFile =
      file.type.startsWith("text/") ||
      /\.(js|jsx|ts|tsx|py|go|rs|java|cpp|cc|cxx|cs|rb|php|c|sql|txt|json|md)$/i.test(file.name);
    const isPdf = file.type === "application/pdf";
    const isImage = file.type.startsWith("image/");

    if (!isTextFile && !isPdf && !isImage) {
      setError("Please upload source code, an image, or a PDF.");
      return;
    }

    if (isTextFile) {
      const content = await file.text();
      setCode(content);
      setReviewResult(null);
      setSource("uploaded");
      setFileName(file.name);
      setAttachment(null);
      return;
    }

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Failed to read file"));
      reader.readAsDataURL(file);
    });
    const base64 = dataUrl.split(",")[1];
    setCode(
      `[${isPdf ? "PDF document" : "Screenshot image"}: ${file.name}]\nPlease review the code shown in this attachment.`,
    );
    setReviewResult(null);
    setSource("uploaded");
    setFileName(file.name);
    setAttachment({
      mimeType: file.type || (isPdf ? "application/pdf" : "image/png"),
      data: base64,
      name: file.name,
    });
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    void processFile(file);
  }

  const score = reviewResult?.overallScore;
  const scorePercent = score == null ? 0 : Math.max(0, Math.min(100, score * 10));
  const statusText =
    score == null ? "Not reviewed" : score >= 8 ? "Good work" : "Needs improvement";
  const statusStyle =
    score == null ? "text-muted-foreground" : score >= 8 ? "text-success" : "text-warning";
  const [activeTab, setActiveTab] = useState<"syntax" | "logic" | "security">("syntax");

  function downloadReview() {
    const report = reviewResult
      ? JSON.stringify(
          { language: reviewResult.detectedLanguage, code, result: reviewResult },
          null,
          2,
        )
      : code;
    const blob = new Blob([report], { type: reviewResult ? "application/json" : "text/plain" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = reviewResult ? "codesense-review.json" : "code.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function applyFixedCode() {
    if (!reviewResult?.fixedCode) return;
    setCode(reviewResult.fixedCode);
    setReviewResult(null);
    setIsReviewingFix(false);
    setAttachment(null);
    setSource("textarea");
    setFileName("");
  }

  return (
    <div className="grid min-h-[calc(100vh-1px)] lg:grid-cols-[minmax(0,1fr)_minmax(22rem,0.95fr)]">
      <section className="border-r border-border bg-panel">
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
          <p className="text-sm text-muted-foreground">
            Paste code; AI detects the language and reviews it.
          </p>
          <label>
            <input
              type="file"
              accept=".js,.jsx,.ts,.tsx,.py,.go,.rs,.java,.cpp,.cc,.cxx,.cs,.rb,.php,.c,.sql,.txt,.json,.md,.pdf,image/*"
              onChange={handleFileUpload}
              className="hidden"
            />
            <Button variant="outline" size="lg" asChild className="cursor-pointer">
              <span>
                <Upload className="w-4 h-4" />
                Upload File
              </span>
            </Button>
          </label>
          <Button
            variant={isMarked ? "hero" : "outline"}
            size="lg"
            onClick={() => setIsMarked(!isMarked)}
            title={isMarked ? "Unmark review" : "Mark review for later"}
          >
            <Bookmark className="w-4 h-4" />
            {isMarked ? "Marked" : "Mark"}
          </Button>
          <Button variant="hero" size="lg" disabled={busy} onClick={handleReview}>
            <Play />
            {busy ? "Reviewing…" : "Review Code"}
          </Button>
        </div>
        <div className="p-7">
          {fileName && <p className="mb-2 text-sm text-muted-foreground">File: {fileName}</p>}
          <Textarea
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setReviewResult(null);
              setIsReviewingFix(false);
              setAttachment(null);
              setSource("textarea");
            }}
            onPaste={(event) => {
              const image = Array.from(event.clipboardData.items).find((item) =>
                item.type.startsWith("image/"),
              );
              if (!image) return;
              const file = image.getAsFile();
              if (!file) return;
              event.preventDefault();
              const pasted = new File([file], `pasted-screenshot-${Date.now()}.png`, {
                type: file.type || "image/png",
              });
              void processFile(pasted);
            }}
            spellCheck={false}
            className="min-h-[24rem] w-full resize-none bg-panel border border-border font-mono text-sm leading-[1.75rem] sm:text-base"
          />
          {error && <p className="mt-4 text-sm text-danger">{error}</p>}
        </div>
        <div className="border-t border-border p-6">
          <div className="mb-4 flex items-center justify-between">
            <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              Review Summary
            </p>
            <div className="flex gap-2">
              <Button variant="panel" size="sm" onClick={() => navigator.clipboard.writeText(code)}>
                <Copy />
                Copy
              </Button>
              <Button variant="panel" size="sm" onClick={downloadReview}>
                <Download />
                Download
              </Button>
            </div>
          </div>
          <div className="rounded-xl bg-panel-deep p-5 text-sm leading-6 text-foreground">
            {reviewResult ? (
              <div>
                <p className="mb-3 font-medium">{reviewResult.summary}</p>
                <p className="mb-3 text-sm text-muted-foreground">
                  Detected language: {reviewResult.detectedLanguage}
                </p>
                {reviewResult.fixedCode && (
                  <div className="mb-4 rounded-xl border border-border p-3">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <p className="font-semibold">Suggested corrected code</p>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setIsReviewingFix(!isReviewingFix)}
                      >
                        {isReviewingFix ? "Hide Diff" : "Review Diff"}
                      </Button>
                    </div>
                    {isReviewingFix ? (
                      <>
                        <div className="mb-2 flex gap-3 text-xs text-muted-foreground">
                          <span className="text-danger">- original</span>
                          <span className="text-success">+ proposed</span>
                          <span>unchanged</span>
                        </div>
                        <pre className="max-h-96 overflow-auto rounded-xl bg-[#0f172a] p-3 text-xs text-slate-100">
                          {createCodeDiff(code, reviewResult.fixedCode)}
                        </pre>
                        <div className="mt-3 flex gap-2">
                          <Button size="sm" onClick={applyFixedCode}>
                            Apply Reviewed Fix
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setIsReviewingFix(false)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </>
                    ) : (
                      <pre className="max-h-96 overflow-auto rounded-xl bg-[#0f172a] p-3 text-xs text-slate-100">
                        {reviewResult.fixedCode}
                      </pre>
                    )}
                  </div>
                )}
                {!reviewResult.fixedCode && (
                  <p className="mb-4 text-sm text-muted-foreground">No code changes suggested.</p>
                )}
                {reviewResult.improvements.length > 0 && (
                  <div className="space-y-3">
                    {reviewResult.improvements.map((improvement, index) => (
                      <div key={index} className="rounded-xl border border-border p-3">
                        <p className="font-semibold">{improvement.title}</p>
                        <p className="text-muted-foreground">{improvement.description}</p>
                        {improvement.codeSnippet && (
                          <pre className="mt-3 overflow-x-auto rounded-xl bg-[#0f172a] p-3 text-xs text-slate-100">
                            {improvement.codeSnippet}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-muted-foreground">
                Submit your code to get a review summary, security findings, and improvement
                suggestions.
              </p>
            )}
          </div>
        </div>
      </section>
      <aside className="bg-panel">
        <div className="flex items-center gap-6 border-b border-border p-6">
          <div
            className="grid size-24 place-items-center rounded-full"
            style={{
              background: `conic-gradient(var(--primary) ${scorePercent}%, var(--secondary) 0)`,
            }}
          >
            <div className="grid size-16 place-items-center rounded-full bg-panel text-2xl font-semibold">
              {score ?? "—"}
            </div>
          </div>
          <div>
            <p className="text-xl font-semibold">Quality Score</p>
            <p className={statusStyle}>{statusText}</p>
            <p className="text-sm text-muted-foreground">
              {reviewResult
                ? `${reviewResult.issues.filter((issue) => issue.severity === "critical").length} critical · ${reviewResult.issues.filter((issue) => issue.severity === "warning").length} warning`
                : "Ready for review"}
            </p>
          </div>
        </div>
        <div className="flex gap-2 border-b border-border p-4">
          <button
            onClick={() => setActiveTab("syntax")}
            className={`rounded-lg px-4 py-2 ${activeTab === "syntax" ? "bg-primary/15 text-primary" : "text-muted-foreground"}`}
          >
            Syntax
          </button>
          <button
            onClick={() => setActiveTab("logic")}
            className={`rounded-lg px-4 py-2 ${activeTab === "logic" ? "bg-primary/15 text-primary" : "text-muted-foreground"}`}
          >
            Logic
          </button>
          <button
            onClick={() => setActiveTab("security")}
            className={`rounded-lg px-4 py-2 ${activeTab === "security" ? "bg-primary/15 text-primary" : "text-muted-foreground"}`}
          >
            Security
          </button>
        </div>
        <div className="space-y-3 p-5">
          {reviewResult?.issues.length ? (
            (() => {
              const securityKeywords = [
                "injection",
                "sql",
                "xss",
                "csrf",
                "eval",
                "token",
                "secret",
                "encrypt",
                "password",
                "auth",
                "sanitize",
              ];
              const logicKeywords = [
                "null",
                "undefined",
                "off by",
                "race",
                "concurr",
                "async",
                "await",
                "timeout",
                "performance",
                "leak",
              ];

              const filtered = reviewResult.issues.filter((issue) => {
                const text = `${issue.message} ${issue.suggestion}`.toLowerCase();
                if (activeTab === "security") {
                  return securityKeywords.some((k) => text.includes(k));
                }
                if (activeTab === "logic") {
                  return logicKeywords.some((k) => text.includes(k));
                }
                // syntax tab (default) shows all issues
                return true;
              });

              if (!filtered.length) {
                return (
                  <p className="text-sm text-muted-foreground">No findings in this category.</p>
                );
              }

              return filtered.map((issue, index) => (
                <Finding
                  key={`${issue.severity}-${index}-${issue.line}`}
                  icon={
                    issue.severity === "warning"
                      ? AlertTriangle
                      : issue.severity === "critical"
                        ? ShieldAlert
                        : CheckCircle2
                  }
                  title={issue.message}
                  detail={`Line ${issue.line ?? "?"}: ${issue.suggestion}`}
                  tone={
                    issue.severity === "critical"
                      ? "danger"
                      : issue.severity === "warning"
                        ? "warning"
                        : "success"
                  }
                />
              ));
            })()
          ) : (
            <p className="text-sm text-muted-foreground">
              No review results yet. Click Review Code to start.
            </p>
          )}
        </div>
      </aside>
    </div>
  );
}

function Finding({
  icon: Icon,
  title,
  detail,
  tone,
}: {
  icon: typeof ShieldAlert;
  title: string;
  detail: string;
  tone: "danger" | "warning" | "success";
}) {
  return (
    <div
      className={`flex gap-3 rounded-xl border p-4 ${tone === "danger" ? "border-danger/40 bg-danger/10" : tone === "warning" ? "border-warning/40 bg-warning/10" : "border-success/40 bg-success/10"}`}
    >
      <Icon
        className={`size-5 shrink-0 ${tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-success"}`}
      />
      <div>
        <p className="font-semibold">{title}</p>
        <p className="text-sm leading-relaxed text-muted-foreground">{detail}</p>
      </div>
    </div>
  );
}
