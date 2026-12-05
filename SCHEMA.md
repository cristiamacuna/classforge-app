# Database Schema

Each microservice owns its own Postgres tables. All IDs are UUIDs and GORM AutoMigrate is used.

### class-service

#### `teachers`
| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key, auto-generated |
| `clerk_id` | string | Unique, links to Clerk user |
| `email` | string | Unique |
| `full_name` | string | |
| `created_at` | timestamp | |
| `updated_at` | timestamp | |

#### `classes`
| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key, auto-generated |
| `teacher_id` | UUID | FK → teachers.id |
| `name` | string | |
| `subject` | string | Default: `"English"` |
| `level` | string | e.g. A1, B2, Advanced |
| `topic` | string | Optional |
| `description` | string | Optional |
| `created_at` | timestamp | |
| `updated_at` | timestamp | |

#### `students`
| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key, auto-generated |
| `first_name` | string | |
| `last_name` | string | |
| `email` | string | Optional |
| `created_at` | timestamp | |
| `updated_at` | timestamp | |

#### `student_classes` *(join table)*
| Column | Type | Notes |
|---|---|---|
| `student_id` | UUID | PK + FK → students.id |
| `class_id` | UUID | PK + FK → classes.id |
| `joined_at` | timestamp | Auto-set on enrollment |
| `left_at` | timestamp | Nullable — set when student is removed, null = currently enrolled |

> Many-to-many: a student can belong to multiple classes. `left_at` enables transfer history — moving a student adds a new row and soft-removes the old one.

### ai-service

#### `generated_resources`
| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key, auto-generated |
| `class_id` | UUID | FK → classes.id (cross-service ref) |
| `type` | string | `presentation` |
| `topic` | string | |
| `content` | JSONB | Full AI-generated content |
| `created_at` | timestamp | |

#### `agent_conversations`
| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key, auto-generated |
| `class_id` | UUID | FK → classes.id (cross-service ref) |
| `title` | string | Default: `"New Conversation"` |
| `created_at` | timestamp | |
| `updated_at` | timestamp | |

#### `agent_messages`
| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key, auto-generated |
| `conversation_id` | UUID | FK → agent_conversations.id |
| `role` | string | `user` | `assistant` |
| `content` | string | |
| `created_at` | timestamp | |

### speech-service

#### `pronunciation_attempts`
| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key, auto-generated |
| `student_id` | UUID | FK → students.id (cross-service ref) |
| `class_id` | UUID | FK → classes.id (cross-service ref) |
| `reference_text` | string | The target sentence/passage to read |
| `audio_url` | string | Uploaded recording URL |
| `accuracy_score` | float | 0–100, overall pronunciation accuracy |
| `fluency_score` | float | 0–100, speaking fluency |
| `completeness_score` | float | 0–100, words correctly spoken |
| `prosody_score` | float | 0–100, rhythm and intonation |
| `word_scores` | JSONB array | Per-word breakdown `[{ word, accuracy, error_type }]` |
| `created_at` | timestamp | |

#### `dictation_exercises`
| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key, auto-generated |
| `class_id` | UUID | FK → classes.id (cross-service ref) |
| `title` | string | |
| `text` | string | The passage to be read aloud |
| `accent` | string | e.g. `en-US`, `en-GB`, `en-AU` |
| `speed` | string | `slow` | `normal` | `fast` |
| `audio_url` | string | Pre-generated TTS audio URL |
| `created_at` | timestamp | |

#### `dictation_attempts`
| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key, auto-generated |
| `exercise_id` | UUID | FK → dictation_exercises.id |
| `student_id` | UUID | FK → students.id (cross-service ref) |
| `student_answer` | string | What the student typed |
| `score` | float | 0–100, word-level accuracy |
| `errors` | JSONB array | `[{ expected, got, position }]` |
| `created_at` | timestamp | |

### oral-exam-service

#### `oral_exams`
| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key, auto-generated |
| `class_id` | UUID | FK → classes.id (cross-service ref) |
| `title` | string | |
| `audio_url` | string | Optional, uploaded file URL |
| `status` | string | `pending` | `processing` | `completed` | `failed` |
| `created_at` | timestamp | |
| `updated_at` | timestamp | |

#### `exam_transcripts`
| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key, auto-generated |
| `exam_id` | UUID | FK → oral_exams.id |
| `speaker_label` | string | e.g. `Speaker A` |
| `content` | string | Full transcript text |
| `created_at` | timestamp | |

#### `exam_results`
| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key, auto-generated |
| `exam_id` | UUID | FK → oral_exams.id |
| `speaker_label` | string | |
| `score` | float | Optional (0–100) |
| `grammar_errors` | JSONB array | List of error objects |
| `vocabulary_errors` | JSONB array | List of error objects |
| `pronunciation_notes` | JSONB array | List of note objects |
| `overview` | string | Optional summary |
| `created_at` | timestamp | |

#### `class_transcriptions`
| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key, auto-generated |
| `class_id` | UUID | FK → classes.id (cross-service ref) |
| `title` | string | e.g. "Class — Mar 15 2025" |
| `transcript` | JSONB array | `[{ speaker_label, text, start_time, end_time }]` |
| `status` | string | `recording` | `processing` | `completed` | `failed` |
| `created_at` | timestamp | |
| `updated_at` | timestamp | |
