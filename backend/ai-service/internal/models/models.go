package models

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

// JSONB is a helper type for storing arbitrary JSON in a PostgreSQL JSONB column.
type JSONB map[string]any

func (j JSONB) Value() (driver.Value, error) {
	return json.Marshal(j)
}

func (j *JSONB) Scan(value any) error {
	bytes, ok := value.([]byte)
	if !ok {
		return fmt.Errorf("failed to scan JSONB: expected []byte, got %T", value)
	}
	return json.Unmarshal(bytes, j)
}

// JSONRaw stores any JSON value (object, array, scalar) verbatim in a JSONB column.
type JSONRaw json.RawMessage

func (j JSONRaw) Value() (driver.Value, error) {
	if len(j) == 0 {
		return nil, nil
	}
	return []byte(j), nil
}

func (j *JSONRaw) Scan(value any) error {
	b, ok := value.([]byte)
	if !ok {
		return fmt.Errorf("failed to scan JSONRaw: expected []byte, got %T", value)
	}
	*j = JSONRaw(b)
	return nil
}

// GeneratedResource holds AI-created content (presentation, activity, quiz) for a class.
type GeneratedResource struct {
	ID        uuid.UUID      `gorm:"type:uuid;primaryKey;default:gen_random_uuid()" json:"id"`
	ClassID   uuid.UUID      `gorm:"type:uuid;not null;index"                       json:"class_id"`
	Type      string         `gorm:"not null"                                       json:"type"` // presentation | activity | quiz
	Topic     string         `gorm:"not null"                                       json:"topic"`
	Content   JSONB          `gorm:"type:jsonb;not null;default:'{}'"               json:"content"`
	CreatedAt time.Time      `                                                       json:"created_at"`
	DeletedAt gorm.DeletedAt `gorm:"index"                                           json:"-"`
}

// AgentConversation is one conversation thread per class.
type AgentConversation struct {
	ID        uuid.UUID      `gorm:"type:uuid;primaryKey;default:gen_random_uuid()" json:"id"`
	ClassID   uuid.UUID      `gorm:"type:uuid;not null;index"                       json:"class_id"`
	Title     string         `gorm:"not null;default:'New Conversation'"             json:"title"`
	CreatedAt time.Time      `                                                       json:"created_at"`
	UpdatedAt time.Time      `                                                       json:"updated_at"`
	DeletedAt gorm.DeletedAt `gorm:"index"                                           json:"-"`

	Messages []AgentMessage `gorm:"foreignKey:ConversationID" json:"messages,omitempty"`
}

// AgentMessage is a single message in a conversation.
type AgentMessage struct {
	ID             uuid.UUID      `gorm:"type:uuid;primaryKey;default:gen_random_uuid()" json:"id"`
	ConversationID uuid.UUID      `gorm:"type:uuid;not null;index"                       json:"conversation_id"`
	Role           string         `gorm:"not null"                                       json:"role"` // user | assistant
	Content        string         `gorm:"not null"                                       json:"content"`
	CreatedAt      time.Time      `                                                       json:"created_at"`
	DeletedAt      gorm.DeletedAt `gorm:"index"                                           json:"-"`
}

// PresentationRating is a 👍/👎 teacher rating for a generated presentation.
// SlidesSnapshot stores the full slide JSON at rating time for future fine-tuning.
type PresentationRating struct {
	ID             uuid.UUID `gorm:"type:uuid;primaryKey;default:gen_random_uuid()" json:"id"`
	ResourceID     uuid.UUID `gorm:"type:uuid;not null;index"                       json:"resource_id"`
	TeacherID      string    `gorm:"not null;index"                                 json:"teacher_id"` // Clerk user ID
	Liked          bool      `gorm:"not null"                                       json:"liked"`
	Comment        string    `                                                       json:"comment,omitempty"`
	SlidesSnapshot JSONRaw   `gorm:"type:jsonb"                                     json:"slides_snapshot,omitempty"`
	CreatedAt      time.Time `                                                       json:"created_at"`
}

func (r *PresentationRating) BeforeCreate(tx *gorm.DB) error {
	if r.ID == uuid.Nil {
		r.ID = uuid.New()
	}
	return nil
}

func (r *GeneratedResource) BeforeCreate(tx *gorm.DB) error {
	if r.ID == uuid.Nil {
		r.ID = uuid.New()
	}
	return nil
}

func (c *AgentConversation) BeforeCreate(tx *gorm.DB) error {
	if c.ID == uuid.Nil {
		c.ID = uuid.New()
	}
	return nil
}

func (m *AgentMessage) BeforeCreate(tx *gorm.DB) error {
	if m.ID == uuid.Nil {
		m.ID = uuid.New()
	}
	return nil
}
