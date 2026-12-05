package models

import (
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

// Teacher represents a registered teacher linked to a Clerk user.
// Uses soft delete. The unique indexes on clerk_id/email are partial
// (WHERE deleted_at IS NULL) so a deleted teacher can re-register.
type Teacher struct {
	ID          uuid.UUID      `gorm:"type:uuid;primaryKey;default:gen_random_uuid()" json:"id"`
	ClerkID     string         `gorm:"not null"                                       json:"clerk_id"`
	Email       string         `gorm:"not null"                                       json:"email"`
	FullName    string         `gorm:"not null"                                       json:"full_name"`
	AdminSeenAt *time.Time     `                                                       json:"admin_seen_at,omitempty"`
	CreatedAt   time.Time      `                                                       json:"created_at"`
	UpdatedAt   time.Time      `                                                       json:"updated_at"`
	DeletedAt   gorm.DeletedAt `gorm:"index"                                           json:"-"`

	Classes []Class `gorm:"foreignKey:TeacherID" json:"classes,omitempty"`
}

// Class belongs to a Teacher and holds students and resources.
type Class struct {
	ID          uuid.UUID      `gorm:"type:uuid;primaryKey;default:gen_random_uuid()" json:"id"`
	TeacherID   uuid.UUID      `gorm:"type:uuid;not null;index"                       json:"teacher_id"`
	Name        string         `gorm:"not null"                                       json:"name"`
	Subject     string         `gorm:"not null;default:'English'"                     json:"subject"`
	Level       string         `gorm:"not null"                                       json:"level"`
	Topic       *string        `                                                       json:"topic,omitempty"`
	Description *string        `                                                       json:"description,omitempty"`
	StartDate   *time.Time     `                                                       json:"start_date,omitempty"`
	EndDate     *time.Time     `                                                       json:"end_date,omitempty"`
	EndedAt     *time.Time     `                                                       json:"ended_at,omitempty"`
	CreatedAt   time.Time      `                                                       json:"created_at"`
	UpdatedAt   time.Time      `                                                       json:"updated_at"`
	DeletedAt   gorm.DeletedAt `gorm:"index"                                           json:"-"`

	Teacher  Teacher   `gorm:"foreignKey:TeacherID"  json:"teacher,omitempty"`
	Students []Student `gorm:"many2many:student_classes;" json:"students,omitempty"`
}

// Student belongs to many classes via the student_classes join table.
type Student struct {
	ID        uuid.UUID      `gorm:"type:uuid;primaryKey;default:gen_random_uuid()" json:"id"`
	FirstName string         `gorm:"not null"                                       json:"first_name"`
	LastName  string         `gorm:"not null"                                       json:"last_name"`
	Email     *string        `                                                       json:"email,omitempty"`
	CreatedAt time.Time      `                                                       json:"created_at"`
	UpdatedAt time.Time      `                                                       json:"updated_at"`
	DeletedAt gorm.DeletedAt `gorm:"index"                                           json:"-"`

	Classes []Class `gorm:"many2many:student_classes;" json:"-"`
}

// StudentClass is the explicit join table between students and classes.
// JoinedAt records when the student was added; LeftAt records when they were removed
// (null means currently enrolled). Used for future transfer/history support.
type StudentClass struct {
	StudentID uuid.UUID  `gorm:"type:uuid;primaryKey"  json:"student_id"`
	ClassID   uuid.UUID  `gorm:"type:uuid;primaryKey"  json:"class_id"`
	JoinedAt  time.Time  `gorm:"autoCreateTime"        json:"joined_at"`
	LeftAt    *time.Time `                             json:"left_at,omitempty"`
}

// BeforeCreate sets a UUID if not already set.
func (t *Teacher) BeforeCreate(tx *gorm.DB) error {
	if t.ID == uuid.Nil {
		t.ID = uuid.New()
	}
	return nil
}

func (c *Class) BeforeCreate(tx *gorm.DB) error {
	if c.ID == uuid.Nil {
		c.ID = uuid.New()
	}
	return nil
}

func (s *Student) BeforeCreate(tx *gorm.DB) error {
	if s.ID == uuid.Nil {
		s.ID = uuid.New()
	}
	return nil
}

// Feedback stores user-submitted feedback messages.
type Feedback struct {
	ID        uuid.UUID `gorm:"type:uuid;primaryKey;default:gen_random_uuid()" json:"id"`
	ClerkID   string    `gorm:"not null;index"                                  json:"clerk_id"`
	Message   string    `gorm:"not null"                                        json:"message"`
	Category  string    `gorm:"not null;default:'general'"                      json:"category"`
	Status    string    `gorm:"not null;default:'open'"                         json:"status"`
	AdminNote *string   `                                                        json:"admin_note,omitempty"`
	CreatedAt time.Time `                                                        json:"created_at"`
	UpdatedAt time.Time `                                                        json:"updated_at"`
}

func (fb *Feedback) BeforeCreate(tx *gorm.DB) error {
	if fb.ID == uuid.Nil {
		fb.ID = uuid.New()
	}
	return nil
}

// ImpersonationSession tracks admin impersonation of teacher accounts.
type ImpersonationSession struct {
	ID            uuid.UUID  `gorm:"type:uuid;primaryKey;default:gen_random_uuid()" json:"id"`
	AdminClerkID  string     `gorm:"not null;index"                                  json:"admin_clerk_id"`
	TargetClerkID string     `gorm:"not null;index"                                  json:"target_clerk_id"`
	TokenHash     string     `gorm:"not null;uniqueIndex"                             json:"token_hash"`
	ExpiresAt     time.Time  `gorm:"not null"                                         json:"expires_at"`
	EndedAt       *time.Time `                                                         json:"ended_at,omitempty"`
	CreatedAt     time.Time  `                                                         json:"created_at"`
}

func (s *ImpersonationSession) BeforeCreate(tx *gorm.DB) error {
	if s.ID == uuid.Nil {
		s.ID = uuid.New()
	}
	return nil
}

// AIUsageEvent records one LLM or Speech API call made on behalf of a teacher.
type AIUsageEvent struct {
	ID               uuid.UUID `gorm:"type:uuid;primaryKey;default:gen_random_uuid()" json:"id"`
	TeacherClerkID   string    `gorm:"not null;index"                                  json:"teacher_clerk_id"`
	Service          string    `gorm:"not null"                                        json:"service"`
	Feature          string    `gorm:"not null"                                        json:"feature"`
	PromptTokens     int       `                                                        json:"prompt_tokens"`
	CompletionTokens int       `                                                        json:"completion_tokens"`
	AudioSeconds     int       `                                                        json:"audio_seconds"`
	CreatedAt        time.Time `                                                        json:"created_at"`
}

func (e *AIUsageEvent) BeforeCreate(tx *gorm.DB) error {
	if e.ID == uuid.Nil {
		e.ID = uuid.New()
	}
	return nil
}

// WhatsNewRelease captures admin-managed release notes for the platform.
type WhatsNewRelease struct {
	ID        uuid.UUID `gorm:"type:uuid;primaryKey;default:gen_random_uuid()" json:"id"`
	Version   string    `gorm:"uniqueIndex;not null"                           json:"version"`
	Content   string    `gorm:"type:text;not null;default:''"                  json:"content"`
	Published bool      `gorm:"default:false"                                  json:"published"`
	CreatedAt time.Time `                                                       json:"created_at"`
}

func (r *WhatsNewRelease) BeforeCreate(tx *gorm.DB) error {
	if r.ID == uuid.Nil {
		r.ID = uuid.New()
	}
	return nil
}
