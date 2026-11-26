import { apiRequest } from "./api";

export interface ReviewIssue {
  severity: "critical" | "warning" | "info";
  line: number | null;
  message: string;
  suggestion: string;
}

export interface ReviewResult {
  detectedLanguage: string;
  fixedCode: string;
  overallScore: number;
  summary: string;
  issues: ReviewIssue[];
  improvements: Array<{ title: string; description: string; codeSnippet?: string }>;
  strengths: string[];
}

interface ReviewDocument {
  _id?: { toString?: () => string };
  id?: string;
  title?: string;
  language?: string;
  createdAt?: string;
  status?: string;
  result?: ReviewResult;
}

interface ReviewResponse {
  review?: ReviewDocument;
  data?: ReviewDocument & {
    review?: ReviewDocument;
  };
}

export async function createReview(payload: {
  code: string;
  title?: string;
  context?: string;
  source?: "textarea" | "uploaded" | "marked";
  fileName?: string;
  isMarked?: boolean;
  attachment?: {
    mimeType: string;
    data: string;
    name: string;
  };
}) {
  const response = await apiRequest<ReviewResponse>("/reviews", {
    method: "POST",
    body: JSON.stringify(payload),
  });

  // Support both backend response shapes:
  // - { review: { result: ReviewResult } }
  // - { data: { review: { result: ReviewResult } } }
  const reviewObj = response.review ?? response.data?.review ?? response.data ?? response;

  // If the server returned a created review document, emit an event so UI can update history live.
  try {
    const createdReview = reviewObj && typeof reviewObj === "object" ? reviewObj : null;
    const result = createdReview?.result ?? reviewObj;

    const summary = createdReview
      ? {
          id: createdReview._id?.toString?.() ?? createdReview.id,
          title: createdReview.title,
          language: createdReview.language,
          createdAt: createdReview.createdAt ?? new Date().toISOString(),
          status: createdReview.status ?? "completed",
          overallScore: createdReview.result?.overallScore ?? result?.overallScore ?? null,
          issueCount: createdReview.result?.issues?.length ?? result?.issues?.length ?? 0,
        }
      : null;

    if (typeof window !== "undefined" && summary) {
      window.dispatchEvent(
        new CustomEvent("codesense:review-created", { detail: { review: summary } }),
      );
    }

    return result;
  } catch (e) {
    return reviewObj?.result ?? reviewObj;
  }
}
