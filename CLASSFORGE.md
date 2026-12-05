# ClassForge

## Overview

ClassForge is a web application for English teachers that automates class planning and resource creation using AI. Teachers can generate presentations, run an AI class agent, transcribe live classes, and score oral exams — all organized around their classes and students.

**Tech Stack:**
- Frontend: React + Vite + TypeScript + Tailwind CSS
- Backend: Go (microservices)
- Auth: Clerk (sign up / sign in)
- AI: Azure Foundry + OpenAI models (GPT-4o)
- Speech AI: Azure AI Speech (Speech-to-Text, Text-to-Speech, Pronunciation Assessment)
- Database: PostgreSQL (Docker Compose for local dev)
- Infrastructure: Docker Compose

---

## Architecture — Microservices

ClassForge follows a microservice architecture. Each service is a standalone Go module with its own responsibility, communicating via REST. All services sit behind an API Gateway that handles auth and routing.

```
┌────────────┐
│  Frontend   │  React + Vite + Tailwind
│ (SPA)       │
└─────┬──────┘
      │
      ▼
┌────────────────┐
│  API Gateway   │  Routing, CORS, Clerk JWT verification
│  :8080         │
└─┬──┬──┬──┬────┘
  │  │  │  │
  ▼  ▼  ▼  ▼
┌──┐┌──┐┌──┐┌──┐
│CS││AI││OE││  │  ...future services
└──┘└──┘└──┘└──┘
```

### Service Definitions

#### 1. API Gateway (`gateway`)
- **Port:** 8080
- **Responsibility:** Single entry point for the frontend. Handles CORS, request routing, and Clerk JWT verification. Proxies requests to internal services.
- **Owns:** No database tables. Stateless.

#### 2. Class Service (`class-service`)
- **Port:** 8081
- **Responsibility:** Core domain service. Manages teachers, classes, and students. Provides all CRUD operations.
- **Owns:** `teachers`, `classes`, `students` tables.
- **Features served:** F2 (Dashboard), F3 (Class Management), F4 (Student Management).

#### 3. AI Content Service (`ai-service`)
- **Port:** 8082
- **Responsibility:** LLM-powered presentation generation and the conversational class agent. Calls Azure Foundry / OpenAI APIs.
- **Owns:** `generated_resources`, `agent_conversations`, `agent_messages` tables.
- **Features served:** F5 (AI Presentation Generator), F6 (AI Class Agent).

#### 4. Speech Practice Service (`speech-service`)
- **Port:** 8084
- **Responsibility:** Student-facing speech practice tools. Handles pronunciation assessment (Azure Speech SDK), dictation exercise generation and scoring, and listening comprehension exercise delivery via Text-to-Speech.
- **Owns:** `pronunciation_attempts`, `dictation_exercises`, `dictation_attempts` tables.
- **Features served:** F8 (Pronunciation Assessment), F9 (Dictation & Listening Exercises).

#### 5. Oral Exam Service (`oral-exam-service`)
- **Port:** 8083
- **Responsibility:** Teacher-facing oral exam tool and live class transcription. Audio upload and real-time STT with speaker diarization, grammar/vocabulary/pronunciation error detection, and per-student performance analysis.
- **Owns:** `oral_exams`, `exam_transcripts`, `exam_results`, `class_transcriptions` tables.
- **Features served:** F7 (Oral Exam Helper), F8 (Live Class Transcription).

### Inter-Service Communication
- Gateway → Services: REST over HTTP (internal network).
- Services do **not** call each other directly. If cross-service data is needed, the gateway orchestrates it.

### Local Development
All services + PostgreSQL run via `docker-compose.yml`. Each service connects to the same PostgreSQL instance but uses its own schema/tables.

---

## Database Schema

See `SCHEMA.md` for full database schema.

---

## Features

- **F1 — Authentication (Clerk)**: Clerk powers teacher sign-up/sign-in and guards every route.
- **F2 — Teacher Dashboard**: The landing page post-login lists all classes and entry points to tools.
- **F3 — Class Management**: Teachers create, edit, and delete class containers that hold students and tools.
- **F4 — Student Management**: Teachers manage each class roster by viewing, adding, editing, or removing students.
- **F5 — AI Presentation Generator**: Generate structured, exportable presentations scoped to a class's level, topic, and description.
- **F6 — AI Class Agent**: A context-aware conversational assistant that answers class-specific questions.
- **F7 — Oral Exam Helper**: Upload oral exams to receive speaker-diarized transcripts, detected errors, and scores.
- **F8 — Live Class Transcription (Teacher-facing)**: Record or upload class audio to get diarized transcripts for review.
- **F9 — Pronunciation Assessment (Student-facing)**: Students record readings and get instant per-word accuracy feedback.
- **F10 — Dictation & Listening Exercises (Student-facing)**: Students listen to TTS passages and type what they hear for automated scoring.
- **F11 — Admin Dashboard (Platform operator)**: Admins monitor platform metrics, user details, feedback, and impersonate teachers securely.
- **F12 — Feedback Widget (Teachers & Students)**: Floating feedback button captures bug reports and feature requests from any logged-in user.
- **F13 — Student Sign-in Differentiation**: Students receive separate Clerk identities, portals, and enrollment flows tied to their classes.

---

## AI Agent Architecture (F6)

The AI class agent uses a page-signal + tool-calling pattern instead of manual context injection.

### How it works

1. Frontend sends a page_context signal on every chat request containing page_type and optional resource_id. The page_type is auto-derived from the URL; specific resources (e.g. oral exams) set resource_id via AgentContext.
2. Backend builds the system prompt based on page_type: 'general' = generic assistant, 'class' = class-aware with student/presentation tools, 'oral_exam' = instructs model to call get_oral_exam_detail before answering.
3. Model fetches data on demand via function calling: get_my_classes, get_class_presentations(class_id), get_class_students(class_id), get_oral_exam_detail(exam_id).

### Why this approach
The previous design pushed full exam JSON into the system prompt upfront — fragile and token-wasteful. With tool calling the model fetches exactly what it needs when it needs it.

### Page type derivation
- URL / or /dashboard: page_type = general
- URL /classes/:id: page_type = class
- URL /classes/:id with exam panel open: page_type = oral_exam, resource_id = exam UUID

## Requirements

### Technical Requirements
- **TR1**: Clerk handles sign-up, sign-in, and session management for every account.
- **TR2**: All AI content generation routes through Go services calling Azure Foundry / OpenAI.
- **TR3**: Azure AI Speech powers F7 (oral exams), F8 (live transcription), and F9 (pronunciation assessment).
- **TR4**: Presentation export format (PPTX or PDF) must be defined and supported before release.
- **TR5**: Persist classes, students, and generated resources in PostgreSQL.
- **TR6**: Expose RESTful Go endpoints consumed by the React frontend.
- **TR7**: Map Azure AI Speech capabilities to features: STT+diarization → F7 & F8, Pronunciation Assessment → F7+F9, TTS Neural voices → F10, STT real-time → F8.

### UX Requirements
- **UX1**: Dashboard is the landing page after login.
- **UX2**: Navigation follows Dashboard → Class → Tools (Presentation, Agent, Oral Exam, Transcription, Students).
- **UX3**: AI-generated content surfaces loading states and allows regeneration.
- **UX4**: Oral exam results clearly separate each speaker's transcript and errors.

---

## Milestones

### Milestone 1 — Project Foundation & Auth ✅ (complete)
### Milestone 2 — Dashboard & Class Management ✅ (complete)
### Milestone 3 — Student Management ✅ (complete)
### Milestone 4 — AI Presentation Generator ✅ (complete)
### Milestone 5 — AI Class Agent ✅ (complete)
### Milestone 6 — Oral Exam Helper ✅ (complete)
### Milestone 7 — Profile & Settings ✅ (complete)

### Milestone 8 — Speech Practice Tools (Azure AI Speech)
Student-facing pronunciation and dictation tools (F9 + F10).

| # | Task | Status |
|---|------|--------|
| 8.1 | Set up Azure AI Speech SDK in Go backend (speech-service) | ⬜ |
| 8.2 | Build pronunciation assessment endpoint — accept audio, call Azure, return scores | ⬜ |
| 8.3 | Build dictation exercise CRUD (teacher creates exercise, TTS generates audio) | ⬜ |
| 8.4 | Build dictation attempt endpoint — accept student answer, score against original text | ⬜ |
| 8.5 | Build pronunciation assessment UI — record button, per-word score display | ⬜ |
| 8.6 | Build dictation exercise UI — audio player, text input, error highlighting | ⬜ |
| 8.7 | Teacher view — aggregate pronunciation/dictation scores per exercise | ⬜ |

### Milestone 9 — Polish & Launch
Final quality pass before public release.

| # | Task | Status |
|---|------|--------|
| 9.1 | Responsive design pass across all pages | 🔄 Dashboard + Class Detail + Oral Exams tab done |
| 9.2 | Error handling and edge cases | ⬜ |
| 9.3 | Loading states and UX polish | ⬜ |
| 9.4 | End-to-end testing of all workflows | ⬜ |

### Milestone 10 — Admin Dashboard, Feedback System & Impersonation ✅ (complete)

### Milestone 11 — Student Sign-in & Student Portal
Give students their own authenticated identity and a dedicated portal for student-facing tools.

#### Schema changes (class-service)
**`students` table** — add nullable `clerk_id` (unique) that links to Clerk accounts.

**`invite_tokens`** — new table for class enrollment invites.

| # | Task | Status |
|---|------|--------|
| 11.1 | Clerk — configure student role (`publicMetadata.role = "student"`) on sign-up via student flow | ⬜ |
| 11.2 | Student sign-up/sign-in pages at `/student/sign-in` and `/student/sign-up` | ⬜ |
| 11.3 | Invite token generation endpoint (teacher generates a link for their class) | ⬜ |
| 11.4 | Student sign-up flow — redeem invite token to auto-enroll in a class on account creation | ⬜ |
| 11.5 | Link `students.clerk_id` to the Clerk user ID after successful redemption | ⬜ |
| 11.6 | Route guards — teacher routes reject `role = "student"`, student portal rejects `role = "teacher"` | ⬜ |
| 11.7 | Student portal layout — simplified nav showing only enrolled classes and available exercises | ⬜ |
| 11.8 | Student portal — class view showing available pronunciation and dictation exercises | ⬜ |
| 11.9 | Student portal — personal score history (pronunciation attempts, dictation scores) | ⬜ |
