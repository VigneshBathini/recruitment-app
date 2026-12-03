import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";
import { resolveCandidateResume } from "./candidate-resume-storage.js";

const skillAliases = new Map([
  ["JavaScript", ["javascript", "js"]], ["TypeScript", ["typescript", "ts"]],
  ["React", ["react"]], ["React Native", ["react native"]], ["Angular", ["angular"]], ["Vue", ["vue", "vue.js"]],
  ["Node.js", ["node.js", "nodejs"]], ["Express", ["express", "express.js"]], ["Python", ["python"]], ["Java", ["java"]], ["C#", ["c#", "c sharp"]], ["C++", ["c++"]], [".NET", [".net", "dotnet"]],
  ["SQL", ["sql"]], ["MySQL", ["mysql"]], ["PostgreSQL", ["postgresql", "postgres"]], ["MongoDB", ["mongodb"]], ["Redis", ["redis"]],
  ["AWS", ["aws", "amazon web services"]], ["Azure", ["azure"]], ["Google Cloud", ["google cloud", "gcp"]], ["Docker", ["docker"]], ["Kubernetes", ["kubernetes", "k8s"]], ["CI/CD", ["ci/cd", "continuous integration"]],
  ["Git", ["git"]], ["REST APIs", ["rest api", "restful api", "rest apis"]], ["GraphQL", ["graphql"]], ["HTML", ["html"]], ["CSS", ["css"]], ["Sass", ["sass", "scss"]],
  ["Machine Learning", ["machine learning"]], ["Artificial Intelligence", ["artificial intelligence", "\\bai\\b"]], ["Data Analysis", ["data analysis", "data analytics"]], ["Pandas", ["pandas"]], ["TensorFlow", ["tensorflow"]], ["PyTorch", ["pytorch"]],
  ["Agile", ["agile"]], ["Scrum", ["scrum"]], ["Project Management", ["project management"]], ["Communication", ["communication"]], ["Leadership", ["leadership"]], ["Problem Solving", ["problem solving"]],
  ["Selenium", ["selenium"]], ["Jest", ["jest"]], ["Cypress", ["cypress"]], ["Playwright", ["playwright"]], ["Figma", ["figma"]], ["UI/UX", ["ui/ux", "user experience"]],
]);

const cache = new Map();
const MAX_CACHE_ENTRIES = 500;

function containsTerm(text, term) {
  if (term.startsWith("\\b")) return new RegExp(term, "i").test(text);
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9+#])${escaped}($|[^a-z0-9+#])`, "i").test(text);
}

function findSkills(text) {
  const normalized = String(text ?? "").toLowerCase();
  return [...skillAliases].filter(([, aliases]) => aliases.some((alias) => containsTerm(normalized, alias))).map(([name]) => name);
}

async function extractResumeText(storageKey) {
  const filePath = resolveCandidateResume(storageKey);
  const buffer = await readFile(filePath);
  const extension = path.extname(storageKey).toLowerCase();
  if (extension === ".pdf") {
    const parser = new PDFParse({ data: buffer });
    try { return (await parser.getText()).text ?? ""; }
    finally { await parser.destroy(); }
  }
  if (extension === ".docx") return (await mammoth.extractRawText({ buffer })).value ?? "";
  return "";
}

export async function calculateResumeMatch(storageKey, jobDescription) {
  if (!storageKey) return { status: "unavailable", score: null, matched_skills: [], missing_skills: [], message: "No resume was submitted with this application." };
  const key = createHash("sha256").update(`${storageKey}\n${jobDescription ?? ""}`).digest("hex");
  if (cache.has(key)) return cache.get(key);

  let text;
  try { text = await extractResumeText(storageKey); }
  catch { return { status: "unavailable", score: null, matched_skills: [], missing_skills: [], message: "We could not extract readable text from this resume." }; }

  if (!text.trim()) {
    const extension = path.extname(storageKey).toLowerCase();
    const message = extension === ".doc" ? "Legacy DOC files are not supported for matching yet. Ask the candidate to upload PDF or DOCX." : "No readable text was found. This may be a scanned resume.";
    return { status: "unavailable", score: null, matched_skills: [], missing_skills: [], message };
  }

  const required = findSkills(jobDescription);
  if (!required.length) return { status: "insufficient_data", score: null, matched_skills: [], missing_skills: [], message: "No supported skills were detected in this job description." };
  const candidateSkills = new Set(findSkills(text));
  const matched = required.filter((skill) => candidateSkills.has(skill));
  const result = {
    status: "ready",
    score: Math.round((matched.length / required.length) * 100),
    matched_skills: matched,
    missing_skills: required.filter((skill) => !candidateSkills.has(skill)),
    message: "Based on detected skill keywords in the resume and job description. Use as a review aid, not a hiring decision.",
  };
  cache.set(key, result);
  if (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
  return result;
}
